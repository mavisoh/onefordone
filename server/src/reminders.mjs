import { config } from "./config.mjs";
import { parseDateValue, log } from "./util.mjs";

/*
 * 提醒调度：每 30 秒扫描任务/倒数日，按 remindTime、reminder 触发器和默认到期时间
 * 生成提醒。提醒会广播到 WebSocket，同时写入 reminder_log，离线端可在重连后
 * 调 /api/v2/reminder/pending 补拉。推送通道（APNs/FCM/邮件）通过 onDeliver 接入。
 */

const DURATION_RE = /^(-)?P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

export function parseTriggerOffset(raw) {
  if (raw == null) return null;
  const text = String(raw).trim().replace(/^TRIGGER:/i, "");
  if (!text) return null;
  const m = DURATION_RE.exec(text);
  if (!m) return null;
  const sign = m[1] ? -1 : 1;
  const days = Number(m[2] || 0);
  const hours = Number(m[3] || 0);
  const minutes = Number(m[4] || 0);
  const seconds = Number(m[5] || 0);
  let ms = sign * (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
  /* 嘀嗒清单全天任务使用 P0DT9H0M0S 表示“当天 9 点” */
  if (!m[1] && days === 0 && hours === 9 && minutes === 0 && seconds === 0) ms = 0;
  return ms;
}

function toMs(value) {
  const d = parseDateValue(value);
  return d ? d.getTime() : null;
}

function triggerList(data, dueAt) {
  const out = new Set();
  if (data.remindTime != null) {
    const raw = Array.isArray(data.remindTime) ? data.remindTime : [data.remindTime];
    for (const value of raw) {
      const t = toMs(value);
      if (t != null) out.add(t);
    }
  }
  if (Array.isArray(data.reminder)) {
    for (const item of data.reminder) {
      const offset = parseTriggerOffset(item);
      if (offset != null) out.add(dueAt + offset);
    }
  }
  if (!out.size) out.add(dueAt);
  return [...out].sort((a, b) => a - b);
}

export class ReminderScheduler {
  constructor(db, { store = null, hub = null, onDeliver = null, intervalMs = config.reminderIntervalMs } = {}) {
    this.db = db;
    this.store = store;
    this.hub = hub;
    this.onDeliver = onDeliver;
    this.intervalMs = intervalMs;
    this.windowMs = config.reminderWindowMs;
    this.horizonMs = config.reminderHorizonMs;
    this.timer = null;
    this.cleanupAt = 0;
  }

  start() {
    if (this.timer) return this;
    this.timer = setInterval(() => {
      this.tick().catch((err) => log("error", "reminder tick failed", err));
    }, this.intervalMs);
    this.timer.unref?.();
    setTimeout(() => this.tick().catch((err) => log("warn", "initial reminder tick failed", err)), 2000).unref?.();
    return this;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(now = Date.now()) {
    const lookbackMs = this.windowMs;
    const rows = this.db
      .prepare(
        `SELECT id, user_id, type, data, due_at FROM entities
         WHERE type IN ('task', 'countdown')
           AND deleted = 0 AND deleted_forever = 0
           AND due_at IS NOT NULL
           AND due_at >= ? AND due_at <= ?
         LIMIT 20000`,
      )
      .all(now - lookbackMs - 60 * 60_000, now + this.horizonMs);
    let delivered = 0;
    for (const row of rows) {
      let data;
      try {
        data = JSON.parse(row.data);
      } catch {
        continue;
      }
      if (row.type === "task" && (data.status === 2 || data.completedTime)) continue;
      if (data.reminderMuted) continue;
      const triggers = triggerList(data, Number(row.due_at));
      for (const trigger of triggers) {
        if (trigger > now + 30_000) continue;
        if (trigger < now - lookbackMs) continue;
        const title = String(data.title || data.name || "提醒").slice(0, 200);
        const result = this.db
          .prepare(
            `INSERT OR IGNORE INTO reminder_log(user_id, entity_type, entity_id, occurrence, title, channel, created_at, delivered_at)
             VALUES (?, ?, ?, ?, ?, 'push', ?, ?)`,
          )
          .run(row.user_id, row.type, row.id, trigger, title, now, now);
        if (!result.changes) continue;
        delivered += 1;
        const reminder = {
          id: `${row.type}:${row.id}:${trigger}`,
          type: row.type,
          entityId: row.id,
          occurrence: trigger,
          title,
          body: String(data.content || data.remark || "").slice(0, 300),
          data: { ...data, id: row.id },
          time: now,
        };
        if (this.hub) {
          try {
            this.hub.broadcastReminder(row.user_id, reminder);
          } catch (err) {
            log("warn", "reminder broadcast failed", err.message);
          }
        }
        if (this.onDeliver) {
          try {
            await this.onDeliver(row.user_id, reminder);
          } catch (err) {
            log("warn", "reminder deliver hook failed", err.message);
          }
        }
      }
    }

    if (now - this.cleanupAt > 24 * 60 * 60_000) {
      this.cleanupAt = now;
      try {
        this.db.prepare("DELETE FROM reminder_log WHERE created_at < ?").run(now - 90 * 24 * 60 * 60_000);
      } catch {
        /* noop */
      }
    }
    if (delivered) log("debug", `reminders delivered ${delivered}`);
    return delivered;
  }
}

export function createReminderScheduler(db, options) {
  return new ReminderScheduler(db, options);
}
