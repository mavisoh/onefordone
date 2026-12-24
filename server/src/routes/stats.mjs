import { currentSeq } from "../db.mjs";
import { localDateKey, parseDateValue, queryDate } from "../util.mjs";

function ms(value) {
  const d = parseDateValue(value);
  return d ? d.getTime() : null;
}

function overlap(aStart, aEnd, bStart, bEnd) {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

function splitByLocalDay(start, end) {
  const out = [];
  let cursor = start;
  let guard = 0;
  while (cursor < end && guard < 800) {
    const dayEnd = new Date(cursor);
    dayEnd.setHours(24, 0, 0, 0);
    const next = Math.min(end, dayEnd.getTime());
    out.push({ date: localDateKey(cursor), start: cursor, end: next });
    cursor = next;
    guard += 1;
  }
  return out;
}

/* 与客户端 PomoService.GetFocusDurationInRange 一致：
   有 tasks 时按各专注片段累计（排除 StartPause），否则用起止时间并扣除 pauseDuration（秒）。 */
function pomoIntervals(record) {
  const tasks = Array.isArray(record.tasks) ? record.tasks : [];
  const focused = tasks.filter((t) => t && t.taskId !== "StartPause" && t.startTime && t.endTime);
  if (focused.length) {
    return focused
      .map((t) => ({
        start: ms(t.startTime),
        end: ms(t.endTime),
        pauseSeconds: 0,
        taskId: t.taskId || "",
        projectId: t.projectId || record.projectId || "",
      }))
      .filter((x) => x.start != null && x.end != null && x.end > x.start);
  }
  const start = ms(record.startTime);
  const end = ms(record.endTime);
  if (start == null || end == null || end <= start) return [];
  return [
    {
      start,
      end,
      pauseSeconds: Math.max(0, Number(record.pauseDuration) || 0),
      taskId: record.taskSid || record.taskId || "",
      projectId: record.projectId || "",
    },
  ];
}

function addRecord(record, from, to, acc) {
  const intervals = pomoIntervals(record);
  if (!intervals.length) return false;
  let touched = false;
  for (const interval of intervals) {
    const clippedStart = Math.max(interval.start, from);
    const clippedEnd = Math.min(interval.end, to);
    if (clippedEnd <= clippedStart) continue;
    touched = true;
    const totalSeconds = (interval.end - interval.start) / 1000;
    for (const slice of splitByLocalDay(interval.start, interval.end)) {
      if (slice.end <= from || slice.start >= to) continue;
      const s = Math.max(slice.start, from);
      const e = Math.min(slice.end, to);
      if (e <= s) continue;
      const seconds = (e - s) / 1000;
      const pause = totalSeconds > 0 ? interval.pauseSeconds * ((e - s) / (interval.end - interval.start)) : 0;
      const value = Math.max(0, seconds - pause);
      const day = localDateKey(s);
      acc.byDay[day] = (acc.byDay[day] || 0) + value;
      acc.total += value;
      const project = interval.projectId || record.projectId || "unassigned";
      acc.byProject[project] = (acc.byProject[project] || 0) + value;
    }
  }
  return touched;
}

export function registerStatsRoutes(router, { db, store }) {
  router.get("/api/v2/stats/pomodoro", (ctx) => {
    const q = ctx.url.searchParams;
    const to = queryDate(q.get("to"), true) || Date.now();
    const from = queryDate(q.get("from"), false) || to - 30 * 24 * 60 * 60_000;
    const records = store.list(ctx.user.id, "pomodoro", { limit: 10_000, order: "modified" });
    const acc = { total: 0, byDay: {}, byProject: {} };
    let count = 0;
    for (const record of records) {
      if (addRecord(record, from, to, acc)) count += 1;
    }
    const byDay = Object.entries(acc.byDay)
      .map(([date, seconds]) => ({ date, seconds: Math.round(seconds), minutes: Math.round(seconds / 60) }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const byProject = Object.entries(acc.byProject)
      .map(([projectId, seconds]) => ({ projectId, seconds: Math.round(seconds), minutes: Math.round(seconds / 60) }))
      .sort((a, b) => b.seconds - a.seconds);
    return {
      from,
      to,
      count,
      totalSeconds: Math.round(acc.total),
      totalMinutes: Math.round(acc.total / 60),
      byDay,
      byProject,
      serverTime: Date.now(),
    };
  });

  router.get("/api/v2/stats/habits", (ctx) => {
    const q = ctx.url.searchParams;
    const to = queryDate(q.get("to"), true) || Date.now();
    const from = queryDate(q.get("from"), false) || to - 30 * 24 * 60 * 60_000;
    const fromKey = localDateKey(from);
    const toKey = localDateKey(to);
    const habits = store.list(ctx.user.id, "habit", { limit: 2000 });
    const records = store.list(ctx.user.id, "habitRecord", { limit: 20_000, order: "modified" });
    const habitMap = new Map(habits.map((h) => [h.id, h]));
    const byHabit = new Map();
    const byDate = {};
    let total = 0;
    for (const record of records) {
      const date = String(record.checkinDate || "").slice(0, 10);
      if (!date || date < fromKey || date > toKey) continue;
      total += 1;
      byDate[date] = (byDate[date] || 0) + 1;
      const key = record.habitId || "";
      if (!byHabit.has(key)) byHabit.set(key, { habitId: key, count: 0, dates: [] });
      const entry = byHabit.get(key);
      entry.count += 1;
      if (!entry.dates.includes(date)) entry.dates.push(date);
    }
    const out = [];
    for (const entry of byHabit.values()) {
      entry.dates.sort();
      let streak = 0;
      const set = new Set(entry.dates);
      const cursor = new Date();
      const today = localDateKey(cursor.getTime());
      /* 今天未打卡时从昨天开始算连续，符合常见的“连续天数”习惯 */
      if (!set.has(today)) cursor.setDate(cursor.getDate() - 1);
      for (let i = 0; i < 3660; i += 1) {
        const key = localDateKey(cursor.getTime());
        if (!set.has(key)) break;
        streak += 1;
        cursor.setDate(cursor.getDate() - 1);
      }
      out.push({
        ...entry,
        streak,
        name: habitMap.get(entry.habitId)?.name || "",
        color: habitMap.get(entry.habitId)?.color || "",
      });
    }
    out.sort((a, b) => b.count - a.count);
    return {
      from,
      to,
      total,
      habitCount: habits.length,
      byHabit: out,
      byDate: Object.entries(byDate)
        .map(([date, count]) => ({ date, count }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      checkPoint: currentSeq(db, ctx.user.id),
      serverTime: Date.now(),
    };
  });

  router.get("/api/v2/stats/overview", (ctx) => {
    const now = Date.now();
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    const start = dayStart.getTime();
    const end = dayEnd.getTime();
    const count = (sql, ...params) => Number(db.prepare(sql).get(...params)?.n || 0);

    const activeTasks = count(
      "SELECT COUNT(*) AS n FROM entities WHERE user_id = ? AND type = 'task' AND deleted = 0 AND deleted_forever = 0 AND COALESCE(completed_at, 0) = 0",
      ctx.user.id,
    );
    const completedToday = count(
      "SELECT COUNT(*) AS n FROM entities WHERE user_id = ? AND type = 'task' AND deleted = 0 AND deleted_forever = 0 AND completed_at >= ? AND completed_at < ?",
      ctx.user.id,
      start,
      end,
    );
    const overdue = count(
      "SELECT COUNT(*) AS n FROM entities WHERE user_id = ? AND type = 'task' AND deleted = 0 AND deleted_forever = 0 AND COALESCE(completed_at, 0) = 0 AND due_at IS NOT NULL AND due_at < ?",
      ctx.user.id,
      now,
    );
    const habitTotal = count(
      "SELECT COUNT(*) AS n FROM entities WHERE user_id = ? AND type = 'habit' AND deleted = 0 AND deleted_forever = 0",
      ctx.user.id,
    );
    const habitCheckedToday = count(
      "SELECT COUNT(DISTINCT json_extract(data, '$.habitId')) AS n FROM entities WHERE user_id = ? AND type = 'habitRecord' AND deleted = 0 AND deleted_forever = 0 AND json_extract(data, '$.checkinDate') = ?",
      ctx.user.id,
      localDateKey(now),
    );

    const records = store.list(ctx.user.id, "pomodoro", { limit: 2000, order: "modified" });
    const acc = { total: 0, byDay: {}, byProject: {} };
    for (const record of records) addRecord(record, start, end, acc);

    const countdowns = store
      .list(ctx.user.id, "countdown", { limit: 2000 })
      .filter((c) => ms(c.date) != null && ms(c.date) >= now - 24 * 60 * 60_000)
      .sort((a, b) => ms(a.date) - ms(b.date))
      .slice(0, 3);

    return {
      tasks: { active: activeTasks, completedToday, overdue },
      habits: { total: habitTotal, checkedToday: habitCheckedToday },
      pomodoro: { todaySeconds: Math.round(acc.total), todayMinutes: Math.round(acc.total / 60) },
      countdowns,
      checkPoint: currentSeq(db, ctx.user.id),
      serverTime: now,
    };
  });

  return router;
}
