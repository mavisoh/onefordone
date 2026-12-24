import test from "node:test";
import assert from "node:assert/strict";
import { signup, startTestServer } from "./helpers.mjs";

const ADMIN = "ai-admin-test-token";
const RAW_KEY = "sk-test-secret-do-not-leak-123456";

function jsonResponse(payload) {
  const text = JSON.stringify(payload);
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    text: async () => text,
  };
}

function toolCall(name, args) {
  return jsonResponse({
    model: "mock-model",
    choices: [{
      message: {
        content: "",
        tool_calls: [{
          id: "call_test_1",
          type: "function",
          function: { name, arguments: JSON.stringify(args) },
        }],
      },
    }],
  });
}

function reply(content) {
  return jsonResponse({
    model: "mock-model",
    choices: [{ message: { content } }],
  });
}

test("AI：Provider 管理、故障转移、提案确认与取消", async (t) => {
  const calls = [];
  const aiFetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body });
    if (url.includes("fail.invalid")) throw new Error("network down");
    const system = body.messages.find((m) => m.role === "system")?.content || "";
    if (system.includes("连通性测试助手")) return reply("OK");
    const user = [...body.messages].reverse().find((m) => m.role === "user")?.content || "";
    const hasToolResult = body.messages.some((m) => m.role === "tool");
    if (hasToolResult) {
      if (user.includes("取消")) return reply("这个清单先不创建。");
      return reply("已经准备好操作，请在卡片上确认。");
    }
    if (user.includes("取消")) return toolCall("create_project", { name: "不该创建的清单" });
    return toolCall("create_task", { title: "AI 准备的任务", dueDate: "2026-11-05", priority: 2 });
  };

  const ctx = await startTestServer({ adminToken: ADMIN, aiFetch });
  t.after(() => ctx.close());
  const user = await signup(ctx.client, "ai_user");
  const headers = { "x-admin-token": ADMIN };

  const denied = await ctx.client("GET", "/api/admin/ai/providers");
  assert.equal(denied.status, 401);
  const createdFail = await ctx.client("POST", "/api/admin/ai/providers", {
    headers,
    body: { name: "故障节点", baseUrl: "https://fail.invalid/v1", apiKey: RAW_KEY, model: "broken", priority: 0 },
  });
  assert.equal(createdFail.status, 200);
  const createdOk = await ctx.client("POST", "/api/admin/ai/providers", {
    headers,
    body: { name: "主节点", baseUrl: "https://ai.example.test/v1", apiKey: RAW_KEY, model: "deepseek-flash", priority: 1 },
  });
  assert.equal(createdOk.status, 200);
  assert.ok(!JSON.stringify(createdOk.data).includes(RAW_KEY));
  assert.ok(createdOk.data.provider.keyMask.includes("•"));
  assert.ok(!createdOk.data.provider.keyMask.includes("secret-do-not-leak"));

  const list = await ctx.client("GET", "/api/admin/ai/providers", { headers });
  assert.equal(list.status, 200);
  assert.equal(list.data.providers.length, 2);
  assert.ok(!JSON.stringify(list.data).includes(RAW_KEY));

  const tested = await ctx.client("POST", `/api/admin/ai/providers/${createdOk.data.provider.id}/test`, { headers });
  assert.equal(tested.status, 200);
  assert.equal(tested.data.reply, "OK");

  const status = await ctx.client("GET", "/api/v2/ai/status", { token: user.token });
  assert.equal(status.data.configured, true);
  assert.equal(status.data.providers, 2);

  const chat = await ctx.client("POST", "/api/v2/ai/chat", {
    token: user.token,
    body: { message: "帮我创建一个任务", tzOffset: 0 },
  });
  assert.equal(chat.status, 200);
  assert.equal(chat.data.provider.name, "主节点");
  assert.ok(chat.data.proposal?.id);
  assert.equal(chat.data.proposal.actions.length, 1);
  assert.match(chat.data.proposal.summary, /AI 准备的任务/);
  assert.ok(calls.some((call) => call.url.includes("fail.invalid")));
  assert.ok(calls.some((call) => call.url.includes("ai.example.test")));

  const beforeExecute = await ctx.client("GET", "/api/v2/task?limit=100", { token: user.token });
  assert.ok(!(beforeExecute.data.items || []).some((task) => task.title === "AI 准备的任务"));

  const fetched = await ctx.client("GET", `/api/v2/ai/proposals/${chat.data.proposal.id}`, { token: user.token });
  assert.equal(fetched.status, 200);
  assert.equal(fetched.data.status, "pending");

  const executed = await ctx.client("POST", `/api/v2/ai/proposals/${chat.data.proposal.id}/execute`, { token: user.token });
  assert.equal(executed.status, 200);
  assert.equal(executed.data.status, "executed");
  const afterExecute = await ctx.client("GET", "/api/v2/task?limit=100", { token: user.token });
  assert.ok((afterExecute.data.items || []).some((task) => task.title === "AI 准备的任务" && task.status === 0));

  const again = await ctx.client("POST", `/api/v2/ai/proposals/${chat.data.proposal.id}/execute`, { token: user.token });
  assert.equal(again.status, 409);
  const tasksAfterAgain = await ctx.client("GET", "/api/v2/task?limit=100", { token: user.token });
  assert.equal((tasksAfterAgain.data.items || []).filter((task) => task.title === "AI 准备的任务").length, 1);

  const cancelChat = await ctx.client("POST", "/api/v2/ai/chat", {
    token: user.token,
    body: { message: "取消这个计划", tzOffset: 0 },
  });
  assert.ok(cancelChat.data.proposal?.id);
  const cancelled = await ctx.client("POST", `/api/v2/ai/proposals/${cancelChat.data.proposal.id}/cancel`, { token: user.token });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.status, "cancelled");
  const projects = await ctx.client("GET", "/api/v2/project?limit=100", { token: user.token });
  assert.ok(!(projects.data.items || []).some((project) => project.name === "不该创建的清单"));
  const executeCancelled = await ctx.client("POST", `/api/v2/ai/proposals/${cancelChat.data.proposal.id}/execute`, { token: user.token });
  assert.equal(executeCancelled.status, 400);
});

test("AI：未配置 Provider 时返回提示而不是执行", async (t) => {
  const ctx = await startTestServer({ adminToken: ADMIN });
  t.after(() => ctx.close());
  const user = await signup(ctx.client, "ai_off");
  const chat = await ctx.client("POST", "/api/v2/ai/chat", {
    token: user.token,
    body: { message: "帮我创建任务" },
  });
  assert.equal(chat.status, 200);
  assert.equal(chat.data.proposal, null);
  assert.match(chat.data.reply, /管理员还没有配置 AI 服务/);
  const tasks = await ctx.client("GET", "/api/v2/task?limit=100", { token: user.token });
  assert.equal((tasks.data.items || []).length, 0);
});


test("AI：429 限流提示与团队任务提案执行", async (t) => {
  let teamId = "";
  let limited = false;
  const aiFetch = async (url, init) => {
    if (limited) {
      return { ok: false, status: 429, statusText: "Too Many Requests", text: async () => JSON.stringify({ error: { message: "rate limited" } }) };
    }
    const body = JSON.parse(init.body);
    const hasToolResult = body.messages.some((m) => m.role === "tool");
    const text = JSON.stringify(hasToolResult
      ? { choices: [{ message: { content: "团队任务已准备好。" } }] }
      : {
          choices: [{
            message: {
              content: "",
              tool_calls: [{
                id: "call_team_1",
                type: "function",
                function: { name: "create_task", arguments: JSON.stringify({ title: "AI 团队任务", teamId, dueDate: "2026-11-08" }) },
              }],
            },
          }],
        });
    return { ok: true, status: 200, statusText: "OK", text: async () => text };
  };
  const ctx = await startTestServer({ adminToken: ADMIN, aiFetch });
  t.after(() => ctx.close());
  const owner = await signup(ctx.client, "ai_team_owner");
  const member = await signup(ctx.client, "ai_team_member");
  const team = await ctx.client("POST", "/api/v2/team/create", { token: owner.token, body: { name: "AI 团队" } });
  teamId = team.data.team.id;
  const invite = await ctx.client("POST", `/api/v2/team/${teamId}/invites`, { token: owner.token, body: {} });
  await ctx.client("POST", "/api/v2/team/join", { token: member.token, body: { code: invite.data.invite.code } });
  await ctx.client("POST", "/api/admin/ai/providers", {
    headers: { "x-admin-token": ADMIN },
    body: { name: "Mock", baseUrl: "https://mock.example.test/v1", apiKey: RAW_KEY, model: "mock-model" },
  });

  const chat = await ctx.client("POST", "/api/v2/ai/chat", { token: owner.token, body: { message: "给团队加个任务" } });
  assert.equal(chat.status, 200);
  assert.ok(chat.data.proposal);
  const executed = await ctx.client("POST", `/api/v2/ai/proposals/${chat.data.proposal.id}/execute`, { token: owner.token });
  assert.equal(executed.status, 200);
  const ownerTasks = await ctx.client("GET", "/api/v2/task?limit=100", { token: owner.token });
  const teamTask = (ownerTasks.data.items || []).find((x) => x.title === "AI 团队任务");
  assert.ok(teamTask);
  assert.equal(teamTask.teamId, teamId);
  const memberTasks = await ctx.client("GET", "/api/v2/task?limit=100", { token: member.token });
  assert.ok((memberTasks.data.items || []).some((x) => x.id === teamTask.id));

  /* 普通成员不能通过 AI 提议团队任务：工具报权限错误，最终不生成 proposal */
  const memberChat = await ctx.client("POST", "/api/v2/ai/chat", { token: member.token, body: { message: "再给团队加个任务" } });
  assert.equal(memberChat.status, 200);
  assert.equal(memberChat.data.proposal, null);
  assert.match(memberChat.data.reply, /已准备好|没有生成/);

  limited = true;
  const limitedChat = await ctx.client("POST", "/api/v2/ai/chat", { token: owner.token, body: { message: "还在吗" } });
  assert.equal(limitedChat.status, 200);
  assert.equal(limitedChat.data.error, "ai_unavailable");
  assert.match(limitedChat.data.reply, /限流/);
});
