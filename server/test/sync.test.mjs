import test from "node:test";
import assert from "node:assert/strict";
import { signup, startTestServer, todayString } from "./helpers.mjs";

async function initialCheck(ctx, token) {
  const res = await ctx.client("GET", "/api/v3/batch/check/inbox?lastVersion=0", { token });
  assert.equal(res.status, 200);
  return res.data;
}

test("注册后初始化收集箱与检查点", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "syncinit");
  const data = await initialCheck(ctx, a.token);
  assert.equal(data.full, true);
  assert.equal(data.inboxId, a.inboxId);
  const inbox = data.projectProfiles.find((p) => p.id === a.inboxId);
  assert.ok(inbox);
  assert.equal(inbox.name, "收集箱");
  assert.ok(data.checkPoint >= 1);
  assert.deepEqual(data.syncTaskBean.add, []);
  assert.deepEqual(data.trash, {});
});

test("批量添加清单与任务，增量检查", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "syncbatch");
  const base = await initialCheck(ctx, a.token);

  const res = await ctx.client("POST", "/api/v2/batch/task", {
    token: a.token,
    body: {
      add: [
        { id: "p_work", type: "project", name: "工作", color: "#FF7043" },
        { id: "t_report", title: "写周报", projectId: "p_work", dueDate: todayString(1), priority: 3, tags: ["工作"] },
        { id: "t_milk", title: "买牛奶", projectId: a.inboxId, dueDate: todayString() },
      ],
    },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.id2error, {});
  assert.ok(res.data.id2etag.p_work);
  assert.ok(res.data.id2etag.t_report);
  assert.ok(res.data.id2etag.t_milk);
  assert.equal(res.data.checkPoint, base.checkPoint + 3);

  const delta = await ctx.client("GET", `/api/v3/batch/check/inbox?lastVersion=${base.checkPoint}`, { token: a.token });
  assert.equal(delta.status, 200);
  assert.equal(delta.data.full, false);
  assert.equal(delta.data.projectProfiles.length, 1);
  assert.equal(delta.data.projectProfiles[0].id, "p_work");
  const ids = delta.data.syncTaskBean.update.map((x) => x.id).sort();
  assert.deepEqual(ids, ["t_milk", "t_report"]);
  assert.equal(delta.data.syncTaskBean.add.length, 0);

  const full = await initialCheck(ctx, a.token);
  assert.equal(full.projectProfiles.length, 2, "收集箱 + 工作");
  assert.equal(full.syncTaskBean.add.length, 2);
  assert.deepEqual(full.syncTaskOrderBean.p_work, ["t_report"]);
  assert.deepEqual(full.syncTaskOrderBean[a.inboxId], ["t_milk"]);

  const task = await ctx.client("GET", "/api/v2/task/t_report", { token: a.token });
  assert.equal(task.status, 200);
  assert.equal(task.data.title, "写周报");
  assert.equal(task.data.projectId, "p_work");
  assert.equal(task.data.priority, 3);
  assert.deepEqual(task.data.tags, ["工作"]);
  assert.ok(task.data.etag);
});

test("etag 冲突逐条报错，不覆盖其他设备的数据", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "syncetag");
  await ctx.client("POST", "/api/v2/batch/task", {
    token: a.token,
    body: { add: [{ id: "t_etag", title: "原始标题" }] },
  });
  const task = await ctx.client("GET", "/api/v2/task/t_etag", { token: a.token });
  const etag = task.data.etag;

  const good = await ctx.client("POST", "/api/v2/batch/task", {
    token: a.token,
    body: { update: [{ id: "t_etag", title: "新标题", etag }] },
  });
  assert.deepEqual(good.data.id2error, {});
  assert.ok(good.data.id2etag.t_etag);

  const stale = await ctx.client("POST", "/api/v2/batch/task", {
    token: a.token,
    body: { update: [{ id: "t_etag", title: "旧设备标题", etag }, { id: "t_etag2", title: "另一个任务" }] },
  });
  assert.equal(stale.status, 200);
  assert.equal(stale.data.id2error.t_etag.code, "conflict");
  assert.ok(stale.data.id2error.t_etag.details.currentEtag);
  assert.ok(stale.data.id2etag.t_etag2, "同一批里的其他实体不受影响");

  const current = await ctx.client("GET", "/api/v2/task/t_etag", { token: a.token });
  assert.equal(current.data.title, "新标题");
});

test("删除、回收站、恢复与永久删除", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "synctrash");
  await ctx.client("POST", "/api/v2/batch/task", {
    token: a.token,
    body: { add: [{ id: "t_trash", title: "会被删除" }] },
  });
  const before = await ctx.client("GET", "/api/v3/batch/check/inbox?lastVersion=0", { token: a.token });

  const del = await ctx.client("DELETE", "/api/v2/task/t_trash", { token: a.token });
  assert.equal(del.status, 200);
  assert.equal(del.data.ok, true);
  const gone = await ctx.client("GET", "/api/v2/task/t_trash", { token: a.token });
  assert.equal(gone.status, 404);

  const trash = await ctx.client("GET", "/api/v2/trash", { token: a.token });
  assert.equal(trash.data.count, 1);
  assert.equal(trash.data.items[0].id, "t_trash");

  const delta = await ctx.client(
    "GET",
    `/api/v3/batch/check/inbox?lastVersion=${before.checkPoint}`,
    { token: a.token },
  );
  assert.deepEqual(delta.data.syncTaskBean.deletedInTrash, ["t_trash"]);
  assert.deepEqual(delta.data.trash.task, ["t_trash"]);

  const restore = await ctx.client("POST", "/api/v2/trash/restore", {
    token: a.token,
    body: { type: "task", id: "t_trash" },
  });
  assert.equal(restore.status, 200);
  assert.deepEqual(restore.data.restored, [{ type: "task", id: "t_trash" }]);
  const back = await ctx.client("GET", "/api/v2/task/t_trash", { token: a.token });
  assert.equal(back.status, 200);

  const mid = await ctx.client("GET", "/api/v3/batch/check/inbox?lastVersion=0", { token: a.token });
  const forever = await ctx.client("DELETE", "/api/v2/task/t_trash?forever=1", { token: a.token });
  assert.equal(forever.status, 200);
  const purgedDelta = await ctx.client(
    "GET",
    `/api/v3/batch/check/inbox?lastVersion=${mid.checkPoint}`,
    { token: a.token },
  );
  assert.ok(purgedDelta.data.syncTaskBean.deletedForever.includes("t_trash"));
  assert.ok(purgedDelta.data.purged.task.includes("t_trash"));
  const cannotRestore = await ctx.client("POST", "/api/v2/trash/restore", {
    token: a.token,
    body: { type: "task", id: "t_trash" },
  });
  assert.equal(cannotRestore.data.errors.length, 1);
});

test("删除清单会级联任务，恢复时一并恢复", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "synccascade");
  await ctx.client("POST", "/api/v2/batch/task", {
    token: a.token,
    body: {
      add: [
        { id: "p_cascade", type: "project", name: "旅行" },
        { id: "t_pack", title: "收拾行李", projectId: "p_cascade" },
        { id: "t_ticket", title: "订机票", projectId: "p_cascade" },
      ],
    },
  });
  const before = await ctx.client("GET", "/api/v3/batch/check/inbox?lastVersion=0", { token: a.token });
  const del = await ctx.client("DELETE", "/api/v2/project/p_cascade", { token: a.token });
  assert.equal(del.status, 200);
  assert.equal((await ctx.client("GET", "/api/v2/task/t_pack", { token: a.token })).status, 404);

  const trash = await ctx.client("GET", "/api/v2/trash", { token: a.token });
  assert.equal(trash.data.count, 3);

  await ctx.client("POST", "/api/v2/trash/restore", {
    token: a.token,
    body: { type: "project", id: "p_cascade" },
  });
  assert.equal((await ctx.client("GET", "/api/v2/project/p_cascade", { token: a.token })).status, 200);
  assert.equal((await ctx.client("GET", "/api/v2/task/t_pack", { token: a.token })).status, 200);
  const order = await ctx.client("GET", "/api/v2/project/p_cascade/order", { token: a.token });
  assert.deepEqual(order.data.order, ["t_pack", "t_ticket"]);
  const delta = await ctx.client(
    "GET",
    `/api/v3/batch/check/inbox?lastVersion=${before.data.checkPoint}`,
    { token: a.token },
  );
  assert.equal(delta.data.syncTaskBean.update.length, 2);
});

test("收集箱不能被删除", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "syncinbox");
  const del = await ctx.client("DELETE", `/api/v2/project/${a.inboxId}`, { token: a.token });
  assert.equal(del.status, 400);
  const inbox = await ctx.client("GET", `/api/v2/project/${a.inboxId}`, { token: a.token });
  assert.equal(inbox.status, 200);
});

test("用户数据互相隔离", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "isoa");
  const b = await signup(ctx.client, "isob");
  await ctx.client("POST", "/api/v2/batch/task", {
    token: a.token,
    body: { add: [{ id: "private_task", title: "A 的私密任务" }] },
  });
  const bTask = await ctx.client("GET", "/api/v2/task/private_task", { token: b.token });
  assert.equal(bTask.status, 404);
  const bCheck = await initialCheck(ctx, b.token);
  assert.equal(bCheck.syncTaskBean.add.length, 0);
  const allIds = bCheck.changes.map((c) => c.id);
  assert.ok(!allIds.includes("private_task"));
  const bUpdate = await ctx.client("POST", "/api/v2/batch/task", {
    token: b.token,
    body: { update: [{ id: "private_task", title: "篡改" }] },
  });
  assert.equal(bUpdate.status, 200);
  const aTask = await ctx.client("GET", "/api/v2/task/private_task", { token: a.token });
  assert.equal(aTask.data.title, "A 的私密任务", "B 不能通过 batch update 改到 A 的任务");
});

test("无效实体逐条报错，其余实体正常写入", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "syncinvalid");
  const res = await ctx.client("POST", "/api/v2/batch/task", {
    token: a.token,
    body: {
      add: [
        { id: "t_bad", title: "没有清单", projectId: "missing_project" },
        { id: "t_ok", title: "正常任务" },
      ],
    },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.id2error.t_bad.code, "bad_request");
  assert.ok(res.data.id2etag.t_ok);
  assert.equal((await ctx.client("GET", "/api/v2/task/t_ok", { token: a.token })).status, 200);
});

test("检查点分页不会漏数据", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "syncpage");
  const base = await initialCheck(ctx, a.token);
  const add = [];
  for (let i = 0; i < 7; i += 1) add.push({ id: `page_task_${i}`, title: `分页任务 ${i}` });
  const write = await ctx.client("POST", "/api/v2/batch/task", { token: a.token, body: { add } });
  assert.deepEqual(write.data.id2error, {});

  const seen = new Set();
  let last = base.checkPoint;
  let guard = 0;
  while (guard < 20) {
    guard += 1;
    const res = await ctx.client("GET", `/api/v3/batch/check/inbox?lastVersion=${last}&limit=2`, { token: a.token });
    assert.equal(res.status, 200);
    for (const item of [...res.data.syncTaskBean.add, ...res.data.syncTaskBean.update]) seen.add(item.id);
    if (!res.data.hasMore) break;
    assert.ok(res.data.nextLastVersion >= last);
    last = res.data.nextLastVersion;
  }
  for (let i = 0; i < 7; i += 1) assert.ok(seen.has(`page_task_${i}`), `缺少 page_task_${i}`);
});

test("设置项随账号同步", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "syncsettings");
  const base = await initialCheck(ctx, a.token);
  const put = await ctx.client("PUT", "/api/v2/user/settings", {
    token: a.token,
    body: { theme: "dark", appearance: { followSystem: false }, focus: { duration: 25 } },
  });
  assert.equal(put.status, 200);
  assert.ok(put.data.etag);

  const get = await ctx.client("GET", "/api/v2/user/settings", { token: a.token });
  assert.equal(get.data.settings.theme, "dark");
  assert.equal(get.data.settings.focus.duration, 25);

  const status = await ctx.client("GET", "/api/v2/user/status", { token: a.token });
  assert.equal(status.data.settings.theme, "dark");

  const delta = await ctx.client(
    "GET",
    `/api/v3/batch/check/inbox?lastVersion=${base.checkPoint}`,
    { token: a.token },
  );
  assert.equal(delta.data.settings.theme, "dark");
  const change = delta.data.changes.find((c) => c.type === "settings");
  assert.ok(change);
});

test("清单/标签/过滤器/列/矩阵等实体均可同步", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "syncentities");
  const base = await initialCheck(ctx, a.token);
  const body = {
    add: [
      { id: "pg1", type: "projectGroup", name: "生活" },
      { id: "p1", type: "project", name: "家里", groupId: "pg1" },
      { id: "col1", type: "column", name: "待办", projectId: "p1" },
      { id: "tag1", type: "tag", name: "重要", color: "#EF5350" },
      { id: "f1", type: "filter", name: "今天", rule: "dueDate = today" },
      { id: "m1", type: "matrix", name: "四象限" },
      { id: "cd1", type: "countdown", name: "生日", date: todayString(30) },
      { id: "hbsec1", type: "habitSection", name: "健康" },
      { id: "h1", type: "habit", name: "喝水", sectionId: "hbsec1", goal: 8 },
      { id: "hr1", type: "habitRecord", habitId: "h1", checkinDate: todayString(), value: 1 },
      { id: "pomo1", entityType: "pomodoro", startTime: new Date(Date.now() - 25 * 60_000).toISOString(), endTime: new Date().toISOString(), type: 0 },
    ],
  };
  const res = await ctx.client("POST", "/api/v2/batch", { token: a.token, body });
  assert.deepEqual(res.data.id2error, {});
  for (const item of body.add) assert.ok(res.data.id2etag[item.id], `未写入 ${item.id}`);

  const delta = await ctx.client("GET", `/api/v3/batch/check/inbox?lastVersion=${base.checkPoint}`, { token: a.token });
  assert.equal(delta.data.projectGroups.length, 1);
  assert.equal(delta.data.columns.length, 1);
  assert.equal(delta.data.tags.length, 1);
  assert.equal(delta.data.filters.length, 1);
  assert.equal(delta.data.matrixProfiles.length, 1);
  assert.equal(delta.data.countdowns.length, 1);
  assert.equal(delta.data.habitSections.length, 1);
  assert.equal(delta.data.habits.length, 1);
  assert.equal(delta.data.habitRecords.length, 1);
  assert.equal(delta.data.pomodoros.length, 1);
});
