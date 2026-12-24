import test from "node:test";
import assert from "node:assert/strict";
import { PASSWORD, signup, startTestServer } from "./helpers.mjs";

test("健康检查无需登录", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const res = await ctx.client("GET", "/api/v2/health");
  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.equal(res.data.name, "onefordone-server");
});

test("注册、登录、状态与退出", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  const account = await signup(ctx.client, "alice");
  assert.ok(account.token);
  assert.ok(account.inboxId);
  assert.equal(account.user.username, account.username);
  assert.equal(account.checkPoint, 1);

  const status = await ctx.client("GET", "/api/v2/user/status", { token: account.token });
  assert.equal(status.status, 200);
  assert.equal(status.data.username, account.username);
  assert.equal(status.data.inboxId, account.inboxId);
  assert.equal(status.data.loggedIn, true);

  const noAuth = await ctx.client("GET", "/api/v2/user/status");
  assert.equal(noAuth.status, 401);

  const signon = await ctx.client("POST", "/api/v2/user/signon", {
    body: { username: account.username, password: PASSWORD, deviceId: "second" },
  });
  assert.equal(signon.status, 200);
  assert.ok(signon.data.token);
  assert.notEqual(signon.data.token, account.token);

  const wrong = await ctx.client("POST", "/api/v2/user/signon", {
    body: { username: account.username, password: "wrong-password" },
  });
  assert.equal(wrong.status, 401);

  const emailLogin = await ctx.client("POST", "/api/v2/user/signon", {
    body: { username: account.user.email, password: PASSWORD },
  });
  assert.equal(emailLogin.status, 200);

  const dup = await ctx.client("POST", "/api/v2/user/signup", {
    body: { username: account.username, password: PASSWORD },
  });
  assert.equal(dup.status, 409);

  const out = await ctx.client("POST", "/api/v2/user/signout", { token: account.token });
  assert.equal(out.status, 200);
  const afterOut = await ctx.client("GET", "/api/v2/user/status", { token: account.token });
  assert.equal(afterOut.status, 401);
  const otherSession = await ctx.client("GET", "/api/v2/user/status", { token: signon.data.token });
  assert.equal(otherSession.status, 200, "退出一个设备不应影响其他设备");
});

test("注册校验：密码、邮箱与手机号唯一", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const shortPassword = await ctx.client("POST", "/api/v2/user/signup", {
    body: { username: "shorty", password: "123" },
  });
  assert.equal(shortPassword.status, 400);

  const invalidEmail = await ctx.client("POST", "/api/v2/user/signup", {
    body: { username: "badmail", password: PASSWORD, email: "not-an-email" },
  });
  assert.equal(invalidEmail.status, 400);

  const a = await signup(ctx.client, "bob");
  const sameEmail = await ctx.client("POST", "/api/v2/user/signup", {
    body: { username: "bob_other", password: PASSWORD, email: a.user.email },
  });
  assert.equal(sameEmail.status, 409);

  const phone = await signup(ctx.client, "phone1", { phone: "+8613800000000" });
  const samePhone = await ctx.client("POST", "/api/v2/user/signup", {
    body: { username: "phone2", password: PASSWORD, phone: "+8613800000000" },
  });
  assert.equal(samePhone.status, 409);
  assert.ok(phone.user);
});

test("资料修改、修改密码与会话吊销", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "carol");
  const b = await signup(ctx.client, "dave");

  const profile = await ctx.client("PATCH", "/api/v2/user/profile", {
    token: a.token,
    body: { displayName: "卡罗尔", email: `carol_${Date.now()}@example.com` },
  });
  assert.equal(profile.status, 200);
  assert.equal(profile.data.displayName, "卡罗尔");

  const taken = await ctx.client("PATCH", "/api/v2/user/profile", {
    token: a.token,
    body: { email: b.user.email },
  });
  assert.equal(taken.status, 409);

  const wrongOld = await ctx.client("POST", "/api/v2/user/password", {
    token: a.token,
    body: { oldPassword: "nope", newPassword: "{{SECRET_dvq2rvk4}}" },
  });
  assert.equal(wrongOld.status, 401);

  const changed = await ctx.client("POST", "/api/v2/user/password", {
    token: a.token,
    body: { oldPassword: PASSWORD, newPassword: "{{SECRET_dvq2rvk4}}" },
  });
  assert.equal(changed.status, 200);
  assert.ok(changed.data.token);

  const oldToken = await ctx.client("GET", "/api/v2/user/status", { token: a.token });
  assert.equal(oldToken.status, 401);
  const newToken = await ctx.client("GET", "/api/v2/user/status", { token: changed.data.token });
  assert.equal(newToken.status, 200);

  const signonNew = await ctx.client("POST", "/api/v2/user/signon", {
    body: { username: a.username, password: "{{SECRET_dvq2rvk4}}" },
  });
  assert.equal(signonNew.status, 200);
});

test("令牌刷新会更换令牌", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "erin");
  const refreshed = await ctx.client("POST", "/api/v2/user/token/refresh", { token: a.token });
  assert.equal(refreshed.status, 200);
  assert.ok(refreshed.data.token);
  assert.notEqual(refreshed.data.token, a.token);
  const old = await ctx.client("GET", "/api/v2/user/status", { token: a.token });
  assert.equal(old.status, 401);
  const fresh = await ctx.client("GET", "/api/v2/user/status", { token: refreshed.data.token });
  assert.equal(fresh.status, 200);
});

test("注销账号需要密码并清除数据", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "frank");
  const wrong = await ctx.client("DELETE", "/api/v2/user/account", {
    token: a.token,
    body: { password: "nope" },
  });
  assert.equal(wrong.status, 401);
  const ok = await ctx.client("DELETE", "/api/v2/user/account", {
    token: a.token,
    body: { password: PASSWORD },
  });
  assert.equal(ok.status, 200);
  const gone = await ctx.client("GET", "/api/v2/user/status", { token: a.token });
  assert.equal(gone.status, 401);
  const signon = await ctx.client("POST", "/api/v2/user/signon", {
    body: { username: a.username, password: PASSWORD },
  });
  assert.equal(signon.status, 401);
});
