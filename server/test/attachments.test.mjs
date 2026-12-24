import test from "node:test";
import assert from "node:assert/strict";
import { signup, startTestServer } from "./helpers.mjs";

test("附件上传、下载、任务关联与删除", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "attach");
  await ctx.client("POST", "/api/v2/task", { token: a.token, body: { id: "t_att", title: "带附件的任务" } });

  const content = Buffer.from("hello onefordone attachment 你好", "utf8");
  const upload = await ctx.client(
    "POST",
    "/api/v2/attachment?name=hello.txt&entityType=task&entityId=t_att",
    { token: a.token, raw: content, headers: { "content-type": "text/plain" } },
  );
  assert.equal(upload.status, 200);
  assert.ok(upload.data.id);
  assert.equal(upload.data.fileName, "hello.txt");
  assert.equal(upload.data.size, content.length);
  assert.equal(upload.data.kind, "file");
  const id = upload.data.id;

  const download = await ctx.client("GET", `/api/v2/attachment/${id}?token=${encodeURIComponent(a.token)}`);
  assert.equal(download.status, 200);
  assert.deepEqual(download.buffer, content);
  assert.match(String(download.headers.get("content-disposition")), /hello\.txt/);

  const task = await ctx.client("GET", "/api/v2/task/t_att", { token: a.token });
  assert.ok(Array.isArray(task.data.attachments));
  assert.equal(task.data.attachments.length, 1);
  assert.equal(task.data.attachments[0].id, id);
  assert.equal(task.data.attachments[0].fileName, "hello.txt");

  const list = await ctx.client("GET", "/api/v2/attachment?entityType=task&entityId=t_att", { token: a.token });
  assert.equal(list.data.count, 1);
  assert.equal(list.data.items[0].id, id);

  const del = await ctx.client("DELETE", `/api/v2/attachment/${id}`, { token: a.token });
  assert.equal(del.status, 200);
  const gone = await ctx.client("GET", `/api/v2/attachment/${id}`, { token: a.token });
  assert.equal(gone.status, 404);
  const taskAfter = await ctx.client("GET", "/api/v2/task/t_att", { token: a.token });
  assert.equal(taskAfter.data.attachments.length, 0);
});

test("附件按原始字节保存，不做文本解码", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "attach-binary");
  const content = Buffer.from([0x00, 0xff, 0x80, 0x41, 0x0a, 0xc3, 0x28]);
  const upload = await ctx.client(
    "POST",
    "/api/v2/attachment?name=raw.txt",
    { token: a.token, raw: content, headers: { "content-type": "text/plain" } },
  );
  assert.equal(upload.status, 200);
  const download = await ctx.client("GET", `/api/v2/attachment/${upload.data.id}`, { token: a.token });
  assert.equal(download.status, 200);
  assert.deepEqual(download.buffer, content);
});

test("附件权限：未登录不能上传，其他用户不能下载", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "attach-a");
  const b = await signup(ctx.client, "attach-b");
  const unauth = await ctx.client("POST", "/api/v2/attachment?name=x.txt", {
    raw: Buffer.from("x"),
    headers: { "content-type": "text/plain" },
  });
  assert.equal(unauth.status, 401);

  const upload = await ctx.client("POST", "/api/v2/attachment?name=x.txt", {
    token: a.token,
    raw: Buffer.from("secret"),
    headers: { "content-type": "text/plain" },
  });
  assert.equal(upload.status, 200);
  const stolen = await ctx.client("GET", `/api/v2/attachment/${upload.data.id}`, { token: b.token });
  assert.equal(stolen.status, 404);
  const empty = await ctx.client("POST", "/api/v2/attachment?name=empty.txt", {
    token: a.token,
    raw: Buffer.alloc(0),
    headers: { "content-type": "text/plain" },
  });
  assert.equal(empty.status, 400);
});

test("附件文件名中的路径与控制字符会被清理", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const a = await signup(ctx.client, "attach-name");
  const upload = await ctx.client(
    "POST",
    `/api/v2/attachment?name=${encodeURIComponent("../../秘密\r\nX: y.txt")}`,
    { token: a.token, raw: Buffer.from("data"), headers: { "content-type": "text/plain" } },
  );
  assert.equal(upload.status, 200);
  assert.ok(!upload.data.fileName.includes("/"));
  assert.ok(!upload.data.fileName.includes("\\"));
  assert.ok(!upload.data.fileName.includes("\r"));
  assert.ok(!upload.data.fileName.includes("\n"));
});
