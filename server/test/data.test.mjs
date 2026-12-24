import test from "node:test";
import assert from "node:assert/strict";
import { signup, startTestServer, todayString } from "./helpers.mjs";

test("任务搜索、完成、子任务与 PATCH 合并", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "data1");
  const project = await ctx.client("POST", "/api/v2/project", {
    token: a.token,
    body: { id: "p_data", name: "项目 A", color: "#26A69A" },
  });
  assert.equal(project.status, 201);
  assert.equal(project.data.name, "项目 A");

  const write = await ctx.client("POST", "/api/v2/batch/task", {
    token: a.token,
    body: {
      add: [
        { id: "t_parent", projectId: "p_data", title: "准备周会", content: "整理本周进展", dueDate: todayString() },
        { id: "t_child", projectId: "p_data", parentId: "t_parent", title: "汇总数据" },
        { id: "t_other", projectId: a.inboxId, title: "买牛奶" },
      ],
    },
  });
  assert.deepEqual(write.data.id2error, {});

  const search = await ctx.client("GET", "/api/v2/task/search?q=%E5%91%A8%E4%BC%9A", { token: a.token });
  assert.equal(search.status, 200);
  assert.equal(search.data.count, 1);
  assert.equal(search.data.items[0].id, "t_parent");

  const detail = await ctx.client("GET", "/api/v2/task/t_parent", { token: a.token });
  assert.equal(detail.data.children.length, 1);
  assert.equal(detail.data.children[0].id, "t_child");

  const patched = await ctx.client("PATCH", "/api/v2/task/t_parent", {
    token: a.token,
    body: { title: "准备周会（改）" },
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.data.title, "准备周会（改）");
  assert.equal(patched.data.dueDate, todayString(), "PATCH 不应清掉未提交的截止日期");

  const done = await ctx.client("POST", "/api/v2/task/t_parent/complete", { token: a.token });
  assert.equal(done.status, 200);
  assert.equal(done.data.status, 2);
  assert.ok(done.data.completedTime);
  assert.equal(done.data.repeated, false);

  const completed = await ctx.client(
    "GET",
    `/api/v2/task/completed?from=${todayString()}&to=${todayString()}`,
    { token: a.token },
  );
  assert.equal(completed.status, 200);
  assert.ok(completed.data.items.some((x) => x.id === "t_parent"));

  const reopened = await ctx.client("POST", "/api/v2/task/t_parent/uncomplete", { token: a.token });
  assert.equal(reopened.data.status, 0);
  assert.equal(reopened.data.completedTime, null);

  const all = await ctx.client("GET", "/api/v2/task?limit=100", { token: a.token });
  assert.equal(all.status, 200);
  assert.ok(all.data.items.length >= 3);
});

test("移动任务会更新清单与排序", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "move");
  await ctx.client("POST", "/api/v2/project", { token: a.token, body: { id: "p_move", name: "目标" } });
  await ctx.client("POST", "/api/v2/batch/task", {
    token: a.token,
    body: {
      add: [
        { id: "m_a", title: "A" },
        { id: "m_b", title: "B" },
        { id: "m_c", title: "C" },
      ],
    },
  });
  const initial = await ctx.client("GET", "/api/v2/project/" + a.inboxId + "/order", { token: a.token });
  assert.deepEqual(initial.data.order, ["m_a", "m_b", "m_c"]);

  const move = await ctx.client("POST", "/api/v2/task/m_c/move", {
    token: a.token,
    body: { projectId: "p_move", beforeId: "m_a" },
  });
  assert.equal(move.status, 200);
  const target = await ctx.client("GET", "/api/v2/project/p_move/order", { token: a.token });
  assert.deepEqual(target.data.order, ["m_c"]);
  const inboxOrder = await ctx.client("GET", "/api/v2/project/" + a.inboxId + "/order", { token: a.token });
  assert.deepEqual(inboxOrder.data.order, ["m_a", "m_b"]);
  const moved = await ctx.client("GET", "/api/v2/task/m_c", { token: a.token });
  assert.equal(moved.data.projectId, "p_move");
});

test("重复任务完成后推进到下一次", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "repeat");
  await ctx.client("POST", "/api/v2/task", {
    token: a.token,
    body: {
      id: "t_repeat",
      title: "每日站会",
      dueDate: todayString(),
      repeatFlag: "FREQ=DAILY;INTERVAL=1",
    },
  });
  const before = await ctx.client("GET", "/api/v2/task/t_repeat", { token: a.token });
  assert.equal(before.data.isAllDay, true);
  const done = await ctx.client("POST", "/api/v2/task/t_repeat/complete", { token: a.token });
  assert.equal(done.status, 200);
  assert.equal(done.data.repeated, true);
  assert.equal(done.data.status, 0);
  assert.equal(done.data.dueDate, todayString(1));
  assert.equal(done.data.completedCount, 1);

  const weekly = await ctx.client("POST", "/api/v2/task", {
    token: a.token,
    body: {
      id: "t_weekly",
      title: "每周复盘",
      dueDate: todayString(),
      repeatFlag: "FREQ=WEEKLY;BYDAY=MO,FR",
    },
  });
  assert.equal(weekly.status, 201);
  const weeklyDone = await ctx.client("POST", "/api/v2/task/t_weekly/complete", { token: a.token });
  assert.equal(weeklyDone.data.repeated, true);
  assert.ok(weeklyDone.data.dueDate);
  assert.notEqual(weeklyDone.data.dueDate, todayString());
});

test("习惯打卡、倒数日与统计", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "habits");
  await ctx.client("POST", "/api/v2/habitSection", { token: a.token, body: { id: "hs1", name: "健康" } });
  const habit = await ctx.client("POST", "/api/v2/habit", {
    token: a.token,
    body: { id: "h_water", name: "喝水", sectionId: "hs1", color: "#26A69A", goal: 8 },
  });
  assert.equal(habit.status, 201);
  const record = await ctx.client("POST", "/api/v2/habitRecord", {
    token: a.token,
    body: { id: "hr_today", habitId: "h_water", checkinDate: todayString(), value: 1, status: 1 },
  });
  assert.equal(record.status, 201);

  const stats = await ctx.client("GET", `/api/v2/stats/habits?from=${todayString()}&to=${todayString()}`, {
    token: a.token,
  });
  assert.equal(stats.status, 200);
  assert.equal(stats.data.total, 1);
  assert.equal(stats.data.byHabit.length, 1);
  assert.equal(stats.data.byHabit[0].habitId, "h_water");
  assert.equal(stats.data.byHabit[0].count, 1);
  assert.equal(stats.data.byHabit[0].streak, 1);
  assert.equal(stats.data.byHabit[0].name, "喝水");

  const countdown = await ctx.client("POST", "/api/v2/countdown", {
    token: a.token,
    body: { id: "cd_birthday", name: "生日", date: todayString(30), repeat: "YEARLY" },
  });
  assert.equal(countdown.status, 201);
  const overview = await ctx.client("GET", "/api/v2/stats/overview", { token: a.token });
  assert.equal(overview.status, 200);
  assert.equal(overview.data.habits.total, 1);
  assert.equal(overview.data.habits.checkedToday, 1);
  assert.ok(overview.data.countdowns.some((x) => x.id === "cd_birthday"));
});

test("番茄统计按专注片段与暂停时间计算", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "pomo");
  /* 固定到今天中午，避免在午夜前后运行时 25 分钟记录被日期边界截断 */
  const endDate = new Date();
  endDate.setHours(12, 0, 0, 0);
  const end = endDate.getTime();
  const start = end - 25 * 60_000;
  await ctx.client("POST", "/api/v2/pomodoro", {
    token: a.token,
    body: { id: "pomo_a", startTime: start, endTime: end, pauseDuration: 300, type: 0 },
  });
  await ctx.client("POST", "/api/v2/pomodoro", {
    token: a.token,
    body: {
      id: "pomo_b",
      startTime: start,
      endTime: end,
      type: 0,
      tasks: [
        { taskId: "t1", startTime: start, endTime: start + 10 * 60_000 },
        { taskId: "StartPause", startTime: start + 10 * 60_000, endTime: start + 15 * 60_000 },
        { taskId: "t1", startTime: start + 15 * 60_000, endTime: end },
      ],
    },
  });
  const stats = await ctx.client(
    "GET",
    `/api/v2/stats/pomodoro?from=${todayString()}&to=${todayString()}`,
    { token: a.token },
  );
  assert.equal(stats.status, 200);
  assert.equal(stats.data.count, 2);
  assert.ok(Math.abs(stats.data.totalSeconds - 2400) <= 2, `totalSeconds=${stats.data.totalSeconds}`);
  assert.equal(stats.data.byDay.length, 1);
  assert.equal(stats.data.byDay[0].date, todayString());

  const overview = await ctx.client("GET", "/api/v2/stats/overview", { token: a.token });
  assert.ok(Math.abs(overview.data.pomodoro.todaySeconds - 2400) <= 2);
});

test("清空回收站后同步会下发永久删除标记", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "emptytrash");
  await ctx.client("POST", "/api/v2/batch/task", {
    token: a.token,
    body: {
      add: [
        { id: "p_trash", type: "project", name: "待清理" },
        { id: "t_gone", title: "删除我", projectId: "p_trash" },
      ],
    },
  });
  const base = await ctx.client("GET", "/api/v3/batch/check/inbox?lastVersion=0", { token: a.token });
  await ctx.client("DELETE", "/api/v2/project/p_trash", { token: a.token });
  const empty = await ctx.client("POST", "/api/v2/trash/empty", { token: a.token });
  assert.equal(empty.status, 200);
  assert.equal(empty.data.count, 2);
  const trash = await ctx.client("GET", "/api/v2/trash", { token: a.token });
  assert.equal(trash.data.count, 0);

  const delta = await ctx.client(
    "GET",
    `/api/v3/batch/check/inbox?lastVersion=${base.data.checkPoint}`,
    { token: a.token },
  );
  assert.ok(delta.data.syncTaskBean.deletedForever.includes("t_gone"));
  assert.ok(delta.data.purged.project.includes("p_trash"));
  const task = await ctx.client("GET", "/api/v2/task/t_gone", { token: a.token });
  assert.equal(task.status, 404);
});

test("逾期任务与今日概览", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "overview");
  await ctx.client("POST", "/api/v2/task", {
    token: a.token,
    body: { id: "t_overdue", title: "逾期任务", dueDate: new Date(Date.now() - 2 * 60 * 60_000).toISOString() },
  });
  const overview = await ctx.client("GET", "/api/v2/stats/overview", { token: a.token });
  assert.equal(overview.status, 200);
  assert.equal(overview.data.tasks.overdue, 1);
  assert.equal(overview.data.tasks.active, 1);
  assert.equal(overview.data.tasks.completedToday, 0);
});

test("日期区间校验与非法类型", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "validation");
  const unknown = await ctx.client("GET", "/api/v2/unknownthing", { token: a.token });
  assert.equal(unknown.status, 404);
  const badTaskDate = await ctx.client("POST", "/api/v2/countdown", {
    token: a.token,
    body: { id: "cd_bad", name: "没有日期" },
  });
  assert.equal(badTaskDate.status, 400);
  const badSettings = await ctx.client("GET", "/api/v2/settings", { token: a.token });
  assert.equal(badSettings.status, 200);
});
