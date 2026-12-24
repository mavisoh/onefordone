import test from "node:test";
import assert from "node:assert/strict";
import { PASSWORD, startTestServer } from "./helpers.mjs";

const ADMIN = "admin-test-token";

test("管理后台：令牌鉴权、用户列表与启停删", async (t) => {
  const ctx = await startTestServer({ adminToken: ADMIN });
  t.after(() => ctx.close());

  const page = await ctx.client("GET", "/admin");
  assert.equal(page.status, 200);
  assert.match(String(page.headers.get("content-type")), /text\/html/);
  assert.match(page.data.toString("utf8"), /管理后台/);

  const denied = await ctx.client("GET", "/api/admin/overview");
  assert.equal(denied.status, 401);
  const wrong = await ctx.client("GET", "/api/admin/overview", { headers: { "x-admin-token": "wrong" } });
  assert.equal(wrong.status, 401);

  const empty = await ctx.client("GET", "/api/admin/overview", { headers: { "x-admin-token": ADMIN } });
  assert.equal(empty.status, 200);
  assert.equal(empty.data.users.total, 0);

  const created = await ctx.client("POST", "/api/admin/users", {
    headers: { "x-admin-token": ADMIN },
    body: { username: "managed", password: PASSWORD, email: "managed@example.com", displayName: "被管理的用户" },
  });
  assert.equal(created.status, 200);
  assert.equal(created.data.user.username, "managed");
  assert.equal(created.data.user.displayName, "被管理的用户");
  const userId = created.data.user.id;

  const signon = await ctx.client("POST", "/api/v2/user/signon", {
    body: { username: "managed", password: PASSWORD, deviceId: "admin-test-pc", platform: "windows" },
  });
  assert.equal(signon.status, 200);
  const token = signon.data.token;

  await ctx.client("POST", "/api/v2/task", {
    token,
    body: { id: "t_managed", title: "管理员创建的任务" },
  });

  const list = await ctx.client("GET", "/api/admin/users?q=managed", { headers: { "x-admin-token": ADMIN } });
  assert.equal(list.status, 200);
  assert.equal(list.data.total, 1);
  assert.equal(list.data.users[0].taskCount, 1);
  assert.equal(list.data.users[0].projectCount, 1);

  const detail = await ctx.client("GET", `/api/admin/users/${userId}`, { headers: { "x-admin-token": ADMIN } });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.counts.tasks, 1);
  assert.ok(detail.data.sessions.length >= 1);

  const disabled = await ctx.client("PATCH", `/api/admin/users/${userId}`, {
    headers: { "x-admin-token": ADMIN },
    body: { disabled: true },
  });
  assert.equal(disabled.status, 200);
  assert.equal(disabled.data.user.disabled, true);
  const signonDisabled = await ctx.client("POST", "/api/v2/user/signon", {
    body: { username: "managed", password: PASSWORD },
  });
  assert.equal(signonDisabled.status, 401);

  const enabled = await ctx.client("PATCH", `/api/admin/users/${userId}`, {
    headers: { "x-admin-token": ADMIN },
    body: { disabled: false, pro: true },
  });
  assert.equal(enabled.status, 200);
  assert.equal(enabled.data.user.disabled, false);
  assert.equal(enabled.data.user.pro, true);

  const reset = await ctx.client("PATCH", `/api/admin/users/${userId}`, {
    headers: { "x-admin-token": ADMIN },
    body: { password: "newpass123" },
  });
  assert.equal(reset.status, 200);
  const oldLogin = await ctx.client("POST", "/api/v2/user/signon", {
    body: { username: "managed", password: PASSWORD },
  });
  assert.equal(oldLogin.status, 401);
  const newLogin = await ctx.client("POST", "/api/v2/user/signon", {
    body: { username: "managed", password: "newpass123" },
  });
  assert.equal(newLogin.status, 200);

  const deleted = await ctx.client("DELETE", `/api/admin/users/${userId}`, { headers: { "x-admin-token": ADMIN } });
  assert.equal(deleted.status, 200);
  const gone = await ctx.client("GET", `/api/admin/users/${userId}`, { headers: { "x-admin-token": ADMIN } });
  assert.equal(gone.status, 404);
});

test("管理后台未配置 ADMIN_TOKEN 时关闭", async (t) => {
  const ctx = await startTestServer({ adminToken: "" });
  t.after(() => ctx.close());
  const page = await ctx.client("GET", "/admin");
  assert.equal(page.status, 404);
  const config = await ctx.client("GET", "/api/admin/config");
  assert.equal(config.status, 200);
  assert.equal(config.data.enabled, false);
  const overview = await ctx.client("GET", "/api/admin/overview");
  assert.equal(overview.status, 404);
});
