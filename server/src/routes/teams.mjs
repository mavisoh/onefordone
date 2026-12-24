import { tx } from "../db.mjs";
import { readJson } from "../http.mjs";
import { badRequest, notFound } from "../util.mjs";

export function registerTeamRoutes(router, { db, teams }) {
  router.get("/api/v2/team/list", (ctx) => ({ teams: teams.listForUser(ctx.user.id) }));

  router.post("/api/v2/team/create", async (ctx) => {
    const body = (await readJson(ctx.req)) || {};
    return tx(db, () => ({ team: teams.createTeam(ctx.user.id, body) }));
  });

  router.post("/api/v2/team/join", async (ctx) => {
    const body = (await readJson(ctx.req)) || {};
    if (!body.code) throw badRequest("请输入邀请码");
    return tx(db, () => ({ team: teams.joinByCode(ctx.user.id, body.code) }));
  });

  router.get("/api/v2/team/invite/:code", (ctx) => {
    const row = db.prepare("SELECT * FROM team_invites WHERE code = ?").get(String(ctx.params.code || "").toUpperCase());
    if (!row || row.expires_at < Date.now() || row.uses >= row.max_uses) throw notFound("邀请码无效或已过期");
    const team = db.prepare("SELECT * FROM teams WHERE id = ? AND deleted = 0").get(row.team_id);
    if (!team) throw notFound("团队不存在");
    const members = Number(db.prepare("SELECT COUNT(*) AS n FROM team_members WHERE team_id = ?").get(team.id).n || 0);
    return { team: { id: team.id, name: team.name, color: team.color, memberCount: members }, code: row.code };
  });

  router.get("/api/v2/team/:id", (ctx) => teams.detail(ctx.user.id, ctx.params.id));

  router.patch("/api/v2/team/:id", async (ctx) => {
    const body = (await readJson(ctx.req)) || {};
    return tx(db, () => ({ team: teams.updateTeam(ctx.user.id, ctx.params.id, body) }));
  });

  router.delete("/api/v2/team/:id", (ctx) => tx(db, () => teams.deleteTeam(ctx.user.id, ctx.params.id)));

  router.get("/api/v2/team/:id/invites", (ctx) => ({ invites: teams.detail(ctx.user.id, ctx.params.id).invites }));

  router.post("/api/v2/team/:id/invites", async (ctx) => {
    const body = (await readJson(ctx.req)) || {};
    return { invite: teams.createInvite(ctx.user.id, ctx.params.id, body) };
  });

  router.delete("/api/v2/team/:id/invites/:code", (ctx) => teams.revokeInvite(ctx.user.id, ctx.params.id, ctx.params.code));

  router.post("/api/v2/team/:id/members", async (ctx) => {
    const body = (await readJson(ctx.req)) || {};
    return tx(db, () => {
      if (body.userId) return { member: teams.addMember(ctx.user.id, ctx.params.id, String(body.userId), body) };
      if (body.username) return { member: teams.addMemberByName(ctx.user.id, ctx.params.id, body.username, body) };
      throw badRequest("请输入用户名或用户 ID");
    });
  });

  router.patch("/api/v2/team/:id/members/:userId", async (ctx) => {
    const body = (await readJson(ctx.req)) || {};
    return tx(db, () => teams.updateMember(ctx.user.id, ctx.params.id, ctx.params.userId, body));
  });

  router.delete("/api/v2/team/:id/members/:userId", (ctx) =>
    tx(db, () => teams.removeMember(ctx.user.id, ctx.params.id, ctx.params.userId)));

  router.post("/api/v2/team/:id/leave", (ctx) =>
    tx(db, () => teams.leaveTeam(ctx.user.id, ctx.params.id)));

  router.post("/api/v2/team/:id/transfer", async (ctx) => {
    const body = (await readJson(ctx.req)) || {};
    if (!body.userId) throw badRequest("缺少新创建者");
    return tx(db, () => teams.transferOwner(ctx.user.id, ctx.params.id, body.userId));
  });

  return router;
}
