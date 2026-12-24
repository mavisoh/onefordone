import test from "node:test";
import assert from "node:assert/strict";
import { signup, startTestServer } from "./helpers.mjs";

test("两台设备通过检查点和 etag 协作", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "md-a");
  const login = await ctx.client("POST", "/api/v2/user/signon", {
    body: { username: a.username, password: a.password, deviceId: "phone", platform: "android" },
  });
  assert.equal(login.status, 200);
  const tokenB = login.data.token;
  const cp0 = login.data.checkPoint;

  const deviceA = await ctx.client("POST", "/api/v2/batch/task", {
    token: a.token,
    body: { add: [{ id: "shared_1", title: "设备 A 创建" }] },
  });
  assert.deepEqual(deviceA.data.id2error, {});

  const pullB = await ctx.client("GET", `/api/v3/batch/check/all?lastVersion=${cp0}`, { token: tokenB });
  const taskB = pullB.data.syncTaskBean.update.find((x) => x.id === "shared_1");
  assert.ok(taskB, "设备 B 应拉到 A 的变更");
  assert.equal(taskB.title, "设备 A 创建");

  const updateB = await ctx.client("POST", "/api/v2/batch/task", {
    token: tokenB,
    body: { update: [{ id: "shared_1", title: "设备 B 修改", etag: taskB.etag }] },
  });
  assert.deepEqual(updateB.data.id2error, {});

  const pullA = await ctx.client(
    "GET",
    `/api/v3/batch/check/all?lastVersion=${deviceA.data.checkPoint}`,
    { token: a.token },
  );
  const taskA = pullA.data.syncTaskBean.update.find((x) => x.id === "shared_1");
  assert.ok(taskA);
  assert.equal(taskA.title, "设备 B 修改");

  const staleA = await ctx.client("POST", "/api/v2/batch/task", {
    token: a.token,
    body: { update: [{ id: "shared_1", title: "A 的旧修改", etag: taskB.etag }] },
  });
  assert.equal(staleA.data.id2error.shared_1.code, "conflict");
  const final = await ctx.client("GET", "/api/v2/task/shared_1", { token: a.token });
  assert.equal(final.data.title, "设备 B 修改");
});

test("同一账号的另一个设备退出不影响当前设备", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "md2");
  const login = await ctx.client("POST", "/api/v2/user/signon", {
    body: { username: a.username, password: a.password, deviceId: "tablet" },
  });
  await ctx.client("POST", "/api/v2/user/signout", { token: login.data.token });
  const stillIn = await ctx.client("GET", "/api/v2/user/status", { token: a.token });
  assert.equal(stillIn.status, 200);
  const out = await ctx.client("GET", "/api/v2/user/status", { token: login.data.token });
  assert.equal(out.status, 401);
});
