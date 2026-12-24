/*
 * 精简版 RFC 5545 重复规则，覆盖常用重复规则语法：
 *   FREQ=DAILY|WEEKLY|MONTHLY|YEARLY;INTERVAL=n;COUNT=n;UNTIL=...;
 *   BYDAY=MO,TU;BYMONTHDAY=1,-1;BYMONTH=1..12;WKST=MO
 * 不支持 BYSETPOS/BYHOUR 等复杂组合；服务端只负责推进重复任务日期，
 * 完整的重复展开仍以客户端为准。日期按服务器本地时区计算。
 */

const DAY_MS = 24 * 60 * 60_000;
const WEEKDAYS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const WEEKDAY_NAMES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

export function parseRepeat(text) {
  if (!text || typeof text !== "string") return null;
  const body = text.replace(/^RRULE:/i, "").trim();
  if (!body) return null;
  const rule = { freq: "", interval: 1, count: 0, until: null, byDay: [], byMonthDay: [], byMonth: [], wkst: 1 };
  for (const part of body.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim().toUpperCase();
    const value = part.slice(idx + 1).trim();
    switch (key) {
      case "FREQ":
        rule.freq = value.toUpperCase();
        break;
      case "INTERVAL":
        rule.interval = Math.max(1, Math.min(1000, Number(value) || 1));
        break;
      case "COUNT":
        rule.count = Math.max(0, Number(value) || 0);
        break;
      case "UNTIL": {
        const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(value);
        if (m) {
          rule.until = m[4]
            ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
            : new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59).getTime();
        } else {
          const t = Date.parse(value);
          rule.until = Number.isNaN(t) ? null : t;
        }
        break;
      }
      case "BYDAY":
        rule.byDay = value
          .split(",")
          .map((d) => WEEKDAYS[d.replace(/[^A-Z]/g, "").toUpperCase()])
          .filter((n) => n != null);
        break;
      case "BYMONTHDAY":
        rule.byMonthDay = value
          .split(",")
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n !== 0 && Math.abs(n) <= 31);
        break;
      case "BYMONTH":
        rule.byMonth = value
          .split(",")
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);
        break;
      case "WKST":
        rule.wkst = WEEKDAYS[value.toUpperCase()] ?? 1;
        break;
      default:
        break;
    }
  }
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(rule.freq)) return null;
  return rule;
}

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function daysInMonth(year, month /* 0-based */) {
  return new Date(year, month + 1, 0).getDate();
}

function clampDay(year, month, day) {
  return Math.min(day, daysInMonth(year, month));
}

/* 生成锚点之后的第 k 个候选（k 从 1 开始），不应用 COUNT/UNTIL。 */
function candidate(rule, base, k) {
  const start = new Date(base);
  const time = { h: start.getHours(), m: start.getMinutes(), s: start.getSeconds(), ms: start.getMilliseconds() };
  let d;
  if (rule.freq === "DAILY") {
    d = addDays(start, k * rule.interval);
  } else if (rule.freq === "WEEKLY") {
    d = addDays(start, k * rule.interval * 7);
  } else if (rule.freq === "MONTHLY") {
    const monthIndex = start.getMonth() + k * rule.interval;
    d = new Date(start.getFullYear(), monthIndex, 1, time.h, time.m, time.s, time.ms);
    d.setDate(clampDay(d.getFullYear(), d.getMonth(), start.getDate()));
  } else {
    const monthIndex = start.getMonth() + k * rule.interval * 12;
    d = new Date(start.getFullYear(), monthIndex, 1, time.h, time.m, time.s, time.ms);
    d.setDate(clampDay(d.getFullYear(), d.getMonth(), start.getDate()));
  }
  return d;
}

/* 展开重复规则：返回 [fromMs, toMs) 内的发生时间；最多 limit 条。 */
export function expandRepeat(text, baseMs, fromMs, toMs, limit = 200) {
  const rule = parseRepeat(text);
  if (!rule) return [];
  const base = new Date(baseMs);
  if (Number.isNaN(base.getTime()) || toMs <= fromMs) return [];
  const out = [];
  const maxSteps = Math.min(100_000, Math.max(1000, Math.ceil((toMs - baseMs) / DAY_MS / rule.interval) + 1000));

  if (rule.freq === "WEEKLY" && rule.byDay.length === 0) {
    /* 每周与基点同一星期几 */
    rule.byDay = [base.getDay()];
  }

  for (let k = 1; k <= maxSteps; k += 1) {
    const d = candidate(rule, base, k);
    if (d.getTime() > toMs) break;
    if (rule.until && d.getTime() > rule.until) break;

    let occurrences = [d];
    if (rule.freq === "WEEKLY") {
      occurrences = [];
      const weekStart = startOfDay(addDays(d, -(((d.getDay() - rule.wkst) + 7) % 7)));
      for (let i = 0; i < 7; i += 1) {
        const day = addDays(weekStart, i);
        if (!rule.byDay.includes(day.getDay())) continue;
        day.setHours(base.getHours(), base.getMinutes(), base.getSeconds(), base.getMilliseconds());
        occurrences.push(day);
      }
    } else if (rule.freq === "MONTHLY") {
      if (rule.byMonthDay.length) {
        occurrences = [];
        for (const dayNum of rule.byMonthDay) {
          const year = d.getFullYear();
          const month = d.getMonth();
          const actual = dayNum > 0 ? dayNum : daysInMonth(year, month) + dayNum + 1;
          if (actual < 1 || actual > daysInMonth(year, month)) continue;
          occurrences.push(new Date(year, month, actual, base.getHours(), base.getMinutes(), base.getSeconds(), base.getMilliseconds()));
        }
      }
      if (rule.byMonth.length && !rule.byMonth.includes(d.getMonth() + 1)) occurrences = [];
    } else if (rule.byMonth.length && !rule.byMonth.includes(d.getMonth() + 1)) {
      occurrences = [];
    }

    for (const occ of occurrences) {
      if (occ.getTime() <= baseMs) continue;
      if (rule.until && occ.getTime() > rule.until) continue;
      if (occ.getTime() >= fromMs && occ.getTime() < toMs) out.push(occ.getTime());
      if (out.length >= limit) return out.sort((a, b) => a - b);
    }
    if (rule.count && k >= rule.count - 1) break;
  }
  return out.sort((a, b) => a - b);
}

/* 返回严格晚于 afterMs 的下一次发生时间。 */
export function nextRepeat(text, baseMs, afterMs) {
  const rule = parseRepeat(text);
  if (!rule) return null;
  const horizon = Math.max(afterMs, baseMs) + 1000 * DAY_MS;
  const list = expandRepeat(text, baseMs, Math.max(afterMs + 1, baseMs + 1), horizon, 1);
  return list.length ? list[0] : null;
}

/* 完成一次重复任务后，下一次应落在哪个日期（用于服务端推进 dueDate）。 */
export function advanceRepeat(text, baseMs, currentDueMs) {
  const rule = parseRepeat(text);
  if (!rule) return null;
  const from = Math.max(currentDueMs + 1, baseMs + 1);
  const horizon = from + 5 * 365 * DAY_MS;
  const list = expandRepeat(text, baseMs, from, horizon, 1);
  return list.length ? list[0] : null;
}

export function weekdayName(day) {
  return WEEKDAY_NAMES[day] ?? "";
}
