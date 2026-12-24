import test from "node:test";
import assert from "node:assert/strict";
import { signup, startTestServer } from "./helpers.mjs";

async function tasks(ctx, token) {
  const r = await ctx.client("GET", "/api/v2/task?limit=5000", { token });
  return r.data.items || [];
}

async function projects(ctx, token) {
  const r = await ctx.client("GET", "/api/v2/project?limit=1000", { token });
  return r.data.items || [];
}

async function batch(ctx, token, changes) {
  return ctx.client("POST", "/api/v2/batch", { token, body: { changes } });
}

test("团队：创建、邀请、权限、扇出与删除", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const owner = await signup(ctx.client, "team_owner");
  const member = await signup(ctx.client, "team_member");
  const guest = await signup(ctx.client, "team_guest");

  const created = await ctx.client("POST", "/api/v2/team/create", {
    token: owner.token,
    body: { name: "产品组", color: "#4772FA" },
  });
  assert.equal(created.status, 200);
  const team = created.data.team;
  assert.equal(team.role, "owner");
  assert.equal(team.canManageTeam, 1);

  const ownerProject = (await projects(ctx, owner.token)).find((p) => p.teamId === team.id);
  assert.ok(ownerProject);
  assert.equal(ownerProject.id, team.projectId);
  assert.equal(ownerProject.teamMemberCount, 1);

  const taskId = "team_task_main";
  const createTask = await batch(ctx, owner.token, [{
    type: "task", op: "add", id: taskId,
    data: {
      id: taskId, title: "团队周会", teamId: team.id, projectId: team.projectId,
      dueDate: "2026-11-02T10:00:00", dueTime: "10:00", endTime: "11:00", status: 0,
    },
  }]);
  assert.equal(createTask.status, 200);
  assert.equal(createTask.data.id2error?.[taskId], undefined);
  assert.ok((await tasks(ctx, owner.token)).some((task) => task.id === taskId));

  const invite = await ctx.client("POST", `/api/v2/team/${team.id}/invites`, {
    token: owner.token,
    body: { role: "member", canManage: 0 },
  });
  assert.equal(invite.status, 200);
  const joined = await ctx.client("POST", "/api/v2/team/join", {
    token: member.token,
    body: { code: invite.data.invite.code },
  });
  assert.equal(joined.status, 200);
  assert.equal(joined.data.team.role, "member");
  assert.ok((await tasks(ctx, member.token)).some((task) => task.id === taskId));
  assert.ok((await projects(ctx, member.token)).some((p) => p.id === team.projectId));

  const memberCreate = await batch(ctx, member.token, [{
    type: "task", op: "add", id: "team_task_forbidden",
    data: { id: "team_task_forbidden", title: "越权任务", teamId: team.id, projectId: team.projectId },
  }]);
  assert.ok(memberCreate.data.id2error?.team_task_forbidden);

  const memberEdit = await ctx.client("PATCH", `/api/v2/task/${taskId}`, {
    token: member.token,
    body: { title: "普通成员改标题" },
  });
  assert.equal(memberEdit.status, 403);

  const memberComplete = await ctx.client("POST", `/api/v2/task/${taskId}/complete`, {
    token: member.token,
    body: {},
  });
  assert.equal(memberComplete.status, 200);
  assert.equal(memberComplete.data.status, 2);
  assert.equal((await tasks(ctx, owner.token)).find((task) => task.id === taskId).status, 2);

  const detail = await ctx.client("GET", `/api/v2/team/${team.id}`, { token: owner.token });
  const memberInfo = detail.data.members.find((m) => m.username === member.username);
  assert.ok(memberInfo);
  const granted = await ctx.client("PATCH", `/api/v2/team/${team.id}/members/${memberInfo.userId}`, {
    token: owner.token,
    body: { canManage: 1 },
  });
  assert.equal(granted.status, 200);
  const managerCreate = await batch(ctx, member.token, [{
    type: "task", op: "add", id: "team_task_by_manager",
    data: { id: "team_task_by_manager", title: "成员创建的任务", teamId: team.id, projectId: team.projectId, dueDate: "2026-11-03" },
  }]);
  assert.equal(managerCreate.data.id2error?.team_task_by_manager, undefined);
  assert.ok((await tasks(ctx, owner.token)).some((task) => task.id === "team_task_by_manager"));

  const ownerRename = await ctx.client("PATCH", "/api/v2/task/team_task_by_manager", {
    token: owner.token,
    body: { title: "管理员改的任务" },
  });
  assert.equal(ownerRename.status, 200);
  assert.equal((await tasks(ctx, member.token)).find((task) => task.id === "team_task_by_manager").title, "管理员改的任务");

  const move = await ctx.client("POST", "/api/v2/task/team_task_by_manager/move", {
    token: owner.token,
    body: { projectId: "inbox" },
  });
  assert.equal(move.status, 400);

  const added = await ctx.client("POST", `/api/v2/team/${team.id}/members`, {
    token: owner.token,
    body: { username: guest.username, canManage: 0 },
  });
  assert.equal(added.status, 200);
  assert.equal((await tasks(ctx, guest.token)).filter((task) => task.teamId === team.id).length, 2);

  const renamedTeam = await ctx.client("PATCH", `/api/v2/team/${team.id}`, {
    token: owner.token,
    body: { name: "产品协作组" },
  });
  assert.equal(renamedTeam.status, 200);
  assert.equal((await projects(ctx, guest.token)).find((p) => p.id === team.projectId).name, "产品协作组");

  const memberLeave = await ctx.client("POST", `/api/v2/team/${team.id}/leave`, { token: member.token });
  assert.equal(memberLeave.status, 200);
  assert.ok(!(await tasks(ctx, member.token)).some((task) => task.teamId === team.id));
  assert.ok(!(await projects(ctx, member.token)).some((p) => p.id === team.projectId));

  const guestDelete = await ctx.client("DELETE", `/api/v2/team/${team.id}`, { token: guest.token });
  assert.equal(guestDelete.status, 403);
  const deleted = await ctx.client("DELETE", `/api/v2/team/${team.id}`, { token: owner.token });
  assert.equal(deleted.status, 200);
  assert.ok(!(await tasks(ctx, guest.token)).some((task) => task.teamId === team.id));
  assert.ok(!(await projects(ctx, guest.token)).some((p) => p.id === team.projectId));
});

test("团队：任务回收站恢复与成员移除", async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());
  const owner = await signup(ctx.client, "trash_owner");
  const member = await signup(ctx.client, "trash_member");
  const created = await ctx.client("POST", "/api/v2/team/create", { token: owner.token, body: { name: "回收站团队" } });
  const team = created.data.team;
  const invite = await ctx.client("POST", `/api/v2/team/${team.id}/invites`, { token: owner.token, body: {} });
  await ctx.client("POST", "/api/v2/team/join", { token: member.token, body: { code: invite.data.invite.code } });
  await batch(ctx, owner.token, [{
    type: "task", op: "add", id: "team_task_trash",
    data: { id: "team_task_trash", title: "将被删除", teamId: team.id, projectId: team.projectId },
  }]);

  const trashed = await ctx.client("DELETE", "/api/v2/task/team_task_trash", { token: owner.token });
  assert.equal(trashed.status, 200);
  assert.ok(!(await tasks(ctx, member.token)).some((task) => task.id === "team_task_trash"));
  const trash = await ctx.client("GET", "/api/v2/trash", { token: member.token });
  assert.ok((trash.data.items || []).some((item) => item.id === "team_task_trash"));
  const memberForever = await ctx.client("DELETE", "/api/v2/task/team_task_trash?forever=1", { token: member.token });
  assert.equal(memberForever.status, 403);
  const emptied = await ctx.client("POST", "/api/v2/trash/empty", { token: owner.token, body: {} });
  assert.equal(emptied.status, 200);
  assert.equal(emptied.data.count, 0);
  const stillThere = await ctx.client("GET", "/api/v2/trash", { token: owner.token });
  assert.ok((stillThere.data.items || []).some((item) => item.id === "team_task_trash"));
  const restored = await ctx.client("POST", "/api/v2/trash/restore", {
    token: owner.token,
    body: { items: [{ type: "task", id: "team_task_trash" }] },
  });
  assert.equal(restored.status, 200);
  assert.ok((await tasks(ctx, member.token)).some((task) => task.id === "team_task_trash"));

  const detail = await ctx.client("GET", `/api/v2/team/${team.id}`, { token: owner.token });
  const memberInfo = detail.data.members.find((m) => m.username === member.username);
  const removed = await ctx.client("DELETE", `/api/v2/team/${team.id}/members/${memberInfo.userId}`, { token: owner.token });
  assert.equal(removed.status, 200);
  assert.ok(!(await tasks(ctx, member.token)).some((task) => task.teamId === team.id));
  assert.ok(!(await projects(ctx, member.token)).some((p) => p.id === team.projectId));
});
