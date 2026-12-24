import test from "node:test";
import assert from "node:assert/strict";
import { parseTriggerOffset } from "../src/reminders.mjs";
import { openWebSocket, signup, startTestServer, waitForMessage } from "./helpers.mjs";

test("提醒触发器解析", () => {
  assert.equal(parseTriggerOffset("TRIGGER:-PT15M"), -15 * 60_000);
  assert.equal(parseTriggerOffset("TRIGGER:PT0S"), 0);
  assert.equal(parseTriggerOffset("TRIGGER:P0DT9H0M0S"), 0);
  assert.equal(parseTriggerOffset("TRIGGER:P1DT0H0M0S"), 24 * 60 * 60_000);
  assert.equal(parseTriggerOffset("TRIGGER:-P0DT1H30M0S"), -90 * 60_000);
  assert.equal(parseTriggerOffset("not-a-trigger"), null);
  assert.equal(parseTriggerOffset(""), null);
});

test("到期任务只提醒一次，并可离线补拉", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "remind");
  const at = Date.now() - 1000;
  await ctx.client("POST", "/api/v2/task", {
    token: a.token,
    body: { id: "t_remind", title: "喝水", dueDate: new Date(at).toISOString(), content: "记得喝水" },
  });
  const delivered = await ctx.app.scheduler.tick(Date.now());
  assert.equal(delivered, 1);
  const again = await ctx.app.scheduler.tick(Date.now());
  assert.equal(again, 0, "同一次提醒不应重复发送");

  const pending = await ctx.client("GET", `/api/v2/reminder/pending?since=${Date.now() - 60 * 60_000}`, {
    token: a.token,
  });
  assert.equal(pending.status, 200);
  assert.equal(pending.data.count, 1);
  assert.equal(pending.data.reminders[0].entityId, "t_remind");
  assert.equal(pending.data.reminders[0].title, "喝水");
  assert.equal(pending.data.reminders[0].task.content, "记得喝水");
});

test("已完成任务和已删除任务不会提醒", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "remind-skip");
  const now = Date.now();
  await ctx.client("POST", "/api/v2/task", {
    token: a.token,
    body: { id: "t_done", title: "已完成", dueDate: new Date(now).toISOString(), status: 2, completedTime: new Date(now).toISOString() },
  });
  await ctx.client("POST", "/api/v2/task", {
    token: a.token,
    body: { id: "t_deleted", title: "已删除", dueDate: new Date(now).toISOString() },
  });
  await ctx.client("DELETE", "/api/v2/task/t_deleted", { token: a.token });
  const delivered = await ctx.app.scheduler.tick(now + 1000);
  assert.equal(delivered, 0);
});

test("提前提醒按 TRIGGER 偏移触发", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "remind-offset");
  const due = Date.now() + 30 * 60_000;
  await ctx.client("POST", "/api/v2/task", {
    token: a.token,
    body: {
      id: "t_offset",
      title: "开会",
      dueDate: new Date(due).toISOString(),
      reminder: ["TRIGGER:-PT15M"],
    },
  });
  assert.equal(await ctx.app.scheduler.tick(Date.now()), 0, "还没到提前提醒时间");
  const triggerAt = due - 15 * 60_000;
  assert.equal(await ctx.app.scheduler.tick(triggerAt + 1000), 1);
  assert.equal(await ctx.app.scheduler.tick(triggerAt + 2000), 0);
});

test("WebSocket 推送同步与提醒", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "ws");
  const ws = await openWebSocket(ctx.wsUrl(a.token, `deviceId=ws-test`));
  t.after(() => ws.close());

  const syncPromise = waitForMessage(ws, (m) => m.type === "sync" && (m.changes || []).some((c) => c.id === "t_ws"));
  const task = await ctx.client("POST", "/api/v2/task", {
    token: a.token,
    body: { id: "t_ws", title: "WebSocket 任务", dueDate: new Date(Date.now() - 500).toISOString() },
  });
  assert.equal(task.status, 201);
  const sync = await syncPromise;
  assert.ok(sync.checkPoint >= 2);
  assert.ok(sync.changes.some((c) => c.id === "t_ws" && c.type === "task"));

  const reminderPromise = waitForMessage(ws, (m) => m.type === "reminder" && m.reminder?.entityId === "t_ws");
  await ctx.app.scheduler.tick(Date.now());
  const reminder = await reminderPromise;
  assert.equal(reminder.reminder.title, "WebSocket 任务");
  assert.equal(reminder.reminder.type, "task");
});

test("WebSocket 无令牌连接被拒绝", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const url = `${ctx.app.url.replace(/^http/, "ws")}/pc`;
  await assert.rejects(
    () =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket(url);
        ws.addEventListener("open", () => {
          ws.close();
          resolve();
        });
        ws.addEventListener("error", () => reject(new Error("rejected")));
        ws.addEventListener("close", () => reject(new Error("closed")));
      }),
    /rejected|closed/,
  );
});
