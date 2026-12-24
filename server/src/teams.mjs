import crypto from "node:crypto";
import { getUserById, getUserByName } from "./db.mjs";
import { normalizeEntity } from "./entities.mjs";
import { badRequest, conflict, forbidden, notFound, sha256, uid } from "./util.mjs";

/*
 * 团队（共享清单）：
 * - 每个团队在成员自己的 entities 空间里有一份 project 副本（id = teams.project_id）
 * - 团队任务存在 team_tasks（团队级权威数据），每次变更 fanout 到所有成员的任务副本
 * - 复用现有同步协议：成员各自的 seq/etag/检查点不变，客户端把团队任务当普通任务处理
 * - 权限：owner/admin 可管理团队与任务；can_manage=1 的成员可管理任务；普通成员可查看/完成任务
 */

const COMPLETION_FIELDS = new Set(["status", "completed", "completedTime", "doneAt"]);
const PROTECTED_TASK_FIELDS = new Set([
  "id", "teamId", "teamName", "projectId", "listId", "createdTime", "createdAt", "createdBy",
  "modifiedTime", "etag", "seq", "userId",
  // Client-side aliases that duplicate fields above; not stored on the canonical row.
  "note", "due", "sortOrder",
]);

function comparableValue(value) {
  if (value === undefined || value === null || value === "" || value === false || value === 0) return null;
  if (Array.isArray(value)) return value.length ? value : null;
  if (typeof value === "object") return Object.keys(value).length ? value : null;
  return value;
}

function sameMemberField(a, b) {
  return JSON.stringify(comparableValue(a)) === JSON.stringify(comparableValue(b));
}

function teamRow(db, id) {
  return db.prepare("SELECT * FROM teams WHERE id = ? AND deleted = 0").get(String(id)) || null;
}

function memberRow(db, teamId, userId) {
  return db.prepare("SELECT * FROM team_members WHERE team_id = ? AND user_id = ?").get(teamId, userId) || null;
}

function memberCount(db, teamId) {
  return Number(db.prepare("SELECT COUNT(*) AS n FROM team_members WHERE team_id = ?").get(teamId).n || 0);
}

function inviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

function roleOf(member) {
  return member && member.role ? String(member.role) : "member";
}

export class TeamService {
  constructor(db, store) {
    this.db = db;
    this.store = store;
  }

  _team(id) {
    const team = teamRow(this.db, id);
    if (!team) throw notFound("团队不存在");
    return team;
  }

  _member(teamId, userId) {
    const row = memberRow(this.db, teamId, userId);
    if (!row) throw forbidden("你不是该团队成员");
    return row;
  }

  _canManageTeam(member) {
    return roleOf(member) === "owner" || roleOf(member) === "admin";
  }

  _canManageTasks(member) {
    return this._canManageTeam(member) || Number(member?.can_manage) === 1;
  }

  _projectData(team, member) {
    return {
      id: team.project_id,
      name: team.name,
      color: team.color,
      icon: "team",
      kind: "TASK",
      viewMode: "list",
      closed: false,
      groupId: null,
      sortOrder: -100000 + (Number(team.created_at) % 100000) / 1000,
      createdTime: team.created_at,
      teamId: team.id,
      teamRole: roleOf(member),
      teamCanManage: this._canManageTasks(member) ? 1 : 0,
      teamOwnerId: team.owner_id,
      teamMemberCount: memberCount(this.db, team.id),
      teamIsOwner: roleOf(member) === "owner" ? 1 : 0,
    };
  }

  _ensureProject(userId, team, member, { refresh = false } = {}) {
    const row = this.store.getRow(userId, "project", team.project_id);
    if (row && !refresh && !row.deleted && !row.deleted_forever) return;
    if (row && row.deleted && !refresh) {
      this.store.restore(userId, "project", team.project_id);
      return;
    }
    const inboxId = this.store.ensureInbox(userId);
    this.store.upsert(userId, "project", this._projectData(team, member), {
      op: row ? "update" : "add",
      inboxId,
    });
    if (row && row.deleted) this.store.restore(userId, "project", team.project_id);
  }

  _refreshProjects(team) {
    const rows = this.db.prepare("SELECT * FROM team_members WHERE team_id = ?").all(team.id);
    for (const member of rows) this._ensureProject(member.user_id, team, member, { refresh: true });
  }

  _copyTaskToMember(member, team, data) {
    const userId = member.user_id;
    this._ensureProject(userId, team, member);
    const inboxId = this.store.ensureInbox(userId);
    const row = this.store.getRow(userId, "task", data.id);
    this.store.upsert(userId, "task", data, {
      op: row ? "update" : "add",
      inboxId,
    });
    if (row && row.deleted) this.store.restore(userId, "task", data.id);
  }

  _canonicalRow(taskId) {
    return this.db.prepare("SELECT * FROM team_tasks WHERE id = ?").get(String(taskId)) || null;
  }

  _canonicalData(row) {
    try {
      return JSON.parse(row.data);
    } catch {
      return null;
    }
  }

  _saveCanonical(team, data, createdBy, existing = null) {
    const at = Date.now();
    data.modifiedTime = at;
    data.teamId = team.id;
    data.teamName = team.name;
    data.projectId = team.project_id;
    data.listId = team.project_id;
    const etag = sha256(`${JSON.stringify(data)}:${at}:${Math.random()}`);
    if (existing) {
      this.db
        .prepare("UPDATE team_tasks SET data = ?, etag = ?, modified_at = ?, deleted = 0, deleted_forever = 0 WHERE id = ?")
        .run(JSON.stringify(data), etag, at, data.id);
    } else {
      this.db
        .prepare(
          `INSERT INTO team_tasks(id, team_id, data, etag, created_by, created_at, modified_at, deleted, deleted_forever)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0)`,
        )
        .run(data.id, team.id, JSON.stringify(data), etag, createdBy, at, at);
    }
    return { data, etag };
  }

  _fanoutTask(team, data) {
    const members = this.db.prepare("SELECT * FROM team_members WHERE team_id = ?").all(team.id);
    for (const member of members) this._copyTaskToMember(member, team, data);
  }

  _normalizeTask(team, input, existing = null) {
    const ownerMember = memberRow(this.db, team.id, team.owner_id);
    const ownerInbox = this.store.ensureInbox(team.owner_id);
    this._ensureProject(team.owner_id, team, ownerMember);
    const clean = { ...input };
    delete clean.modifiedTime;
    clean.id = clean.id || existing?.id || uid("tt");
    clean.projectId = team.project_id;
    clean.listId = team.project_id;
    clean.teamId = team.id;
    const normalized = normalizeEntity("task", clean, existing, {
      inboxId: ownerInbox,
      existing,
      get: (type, id) => this.store.get(team.owner_id, type, id),
    });
    delete normalized.remindersFired;
    return normalized;
  }

  _taskForClient(data) {
    return { ...data, teamId: data.teamId, teamName: data.teamName };
  }

  createTeam(ownerId, { name, color } = {}) {
    const display = String(name || "").trim().slice(0, 120);
    if (!display) throw badRequest("团队名称不能为空");
    const id = uid("team");
    const projectId = uid("tproj");
    const at = Date.now();
    const team = {
      id,
      name: display,
      color: /^#[0-9a-f]{6}$/i.test(String(color || "")) ? color : "#4772FA",
      owner_id: ownerId,
      project_id: projectId,
      created_at: at,
      modified_at: at,
      deleted: 0,
    };
    this.db
      .prepare("INSERT INTO teams(id, name, color, owner_id, project_id, created_at, modified_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(team.id, team.name, team.color, team.owner_id, team.project_id, at, at);
    this.db
      .prepare("INSERT INTO team_members(team_id, user_id, role, can_manage, joined_at) VALUES (?, ?, 'owner', 1, ?)")
      .run(team.id, ownerId, at);
    this._ensureProject(ownerId, team, memberRow(this.db, team.id, ownerId), { refresh: true });
    return this.view(team, memberRow(this.db, team.id, ownerId));
  }

  view(team, member) {
    return {
      id: team.id,
      name: team.name,
      color: team.color,
      projectId: team.project_id,
      ownerId: team.owner_id,
      createdTime: team.created_at,
      modifiedTime: team.modified_at,
      role: roleOf(member),
      canManage: this._canManageTasks(member) ? 1 : 0,
      canManageTeam: this._canManageTeam(member) ? 1 : 0,
      isOwner: roleOf(member) === "owner" ? 1 : 0,
      memberCount: memberCount(this.db, team.id),
    };
  }

  listForUser(userId) {
    const rows = this.db
      .prepare(
        `SELECT t.*, m.role, m.can_manage
         FROM teams t JOIN team_members m ON m.team_id = t.id
         WHERE m.user_id = ? AND t.deleted = 0
         ORDER BY t.created_at ASC`,
      )
      .all(userId);
    return rows.map((r) => this.view(r, r));
  }

  detail(userId, teamId) {
    const team = this._team(teamId);
    const member = this._member(team.id, userId);
    const members = this.db
      .prepare(
        `SELECT m.*, u.username, u.display_name, u.email
         FROM team_members m JOIN users u ON u.id = m.user_id
         WHERE m.team_id = ? ORDER BY
           CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
           m.joined_at ASC`,
      )
      .all(team.id)
      .map((m) => ({
        userId: m.user_id,
        username: m.username,
        displayName: m.display_name || m.username,
        email: m.email || "",
        role: m.role,
        canManage: Number(m.can_manage) || 0,
        joinedTime: m.joined_at,
        isOwner: m.user_id === team.owner_id ? 1 : 0,
      }));
    const invites = this._canManageTeam(member)
      ? this.db
          .prepare("SELECT * FROM team_invites WHERE team_id = ? AND expires_at > ? ORDER BY created_at DESC")
          .all(team.id, Date.now())
          .map((i) => ({
            code: i.code,
            role: i.role,
            canManage: Number(i.can_manage) || 0,
            expiresTime: i.expires_at,
            maxUses: i.max_uses,
            uses: i.uses,
            createdTime: i.created_at,
          }))
      : [];
    return { team: this.view(team, member), members, invites };
  }

  updateTeam(userId, teamId, patch = {}) {
    const team = this._team(teamId);
    const member = this._member(team.id, userId);
    if (!this._canManageTeam(member)) throw forbidden("只有管理员可以修改团队");
    const name = patch.name != null ? String(patch.name).trim().slice(0, 120) : team.name;
    if (!name) throw badRequest("团队名称不能为空");
    const color = /^#[0-9a-f]{6}$/i.test(String(patch.color || "")) ? patch.color : team.color;
    this.db.prepare("UPDATE teams SET name = ?, color = ?, modified_at = ? WHERE id = ?").run(name, color, Date.now(), team.id);
    const updated = this._team(team.id);
    this._refreshProjects(updated);
    const canonical = this.db.prepare("SELECT * FROM team_tasks WHERE team_id = ? AND deleted = 0").all(updated.id);
    for (const row of canonical) {
      const data = this._canonicalData(row);
      if (!data) continue;
      data.teamName = updated.name;
      this.db.prepare("UPDATE team_tasks SET data = ? WHERE id = ?").run(JSON.stringify(data), row.id);
      this._fanoutTask(updated, data);
    }
    return this.view(updated, memberRow(this.db, updated.id, userId));
  }

  deleteTeam(userId, teamId) {
    const team = this._team(teamId);
    const member = this._member(team.id, userId);
    if (roleOf(member) !== "owner") throw forbidden("只有团队创建者可以删除团队");
    const members = this.db.prepare("SELECT * FROM team_members WHERE team_id = ?").all(team.id);
    const tasks = this.db.prepare("SELECT * FROM team_tasks WHERE team_id = ? AND deleted = 0").all(team.id);
    for (const m of members) {
      for (const row of tasks) this.store.trash(m.user_id, "task", row.id);
      this.store.trash(m.user_id, "project", team.project_id);
    }
    this.db.prepare("UPDATE team_tasks SET deleted = 1, modified_at = ? WHERE team_id = ? AND deleted = 0").run(Date.now(), team.id);
    this.db.prepare("UPDATE teams SET deleted = 1, modified_at = ? WHERE id = ?").run(Date.now(), team.id);
    this.db.prepare("DELETE FROM team_members WHERE team_id = ?").run(team.id);
    this.db.prepare("DELETE FROM team_invites WHERE team_id = ?").run(team.id);
    return { ok: true, id: team.id };
  }

  addMember(userId, teamId, targetUserId, { role = "member", canManage = 0 } = {}) {
    const team = this._team(teamId);
    const actor = this._member(team.id, userId);
    if (!this._canManageTeam(actor)) throw forbidden("只有管理员可以添加成员");
    if (role === "owner") throw badRequest("不能直接添加创建者");
    if (role === "admin" && roleOf(actor) !== "owner") throw forbidden("只有创建者可以设置管理员");
    const target = getUserById(this.db, targetUserId);
    if (!target) throw notFound("用户不存在");
    if (memberRow(this.db, team.id, targetUserId)) throw conflict("该用户已在团队中");
    const at = Date.now();
    this.db
      .prepare("INSERT INTO team_members(team_id, user_id, role, can_manage, joined_at) VALUES (?, ?, ?, ?, ?)")
      .run(team.id, targetUserId, role === "admin" ? "admin" : "member", canManage ? 1 : 0, at);
    this._addMemberAssets(team, targetUserId);
    this._refreshProjects(team);
    return this.view(team, memberRow(this.db, team.id, targetUserId));
  }

  addMemberByName(userId, teamId, username, options = {}) {
    const user = getUserByName(this.db, String(username || "").trim());
    if (!user) throw notFound("找不到该用户");
    return this.addMember(userId, teamId, user.id, options);
  }

  _addMemberAssets(team, userId) {
    const member = memberRow(this.db, team.id, userId);
    this._ensureProject(userId, team, member, { refresh: true });
    const tasks = this.db.prepare("SELECT * FROM team_tasks WHERE team_id = ? AND deleted = 0 ORDER BY created_at ASC").all(team.id);
    for (const row of tasks) {
      const data = this._canonicalData(row);
      if (data) this._copyTaskToMember(member, team, data);
    }
  }

  joinByCode(userId, code) {
    const raw = String(code || "").trim().toUpperCase();
    const invite = this.db.prepare("SELECT * FROM team_invites WHERE code = ?").get(raw);
    if (!invite) throw notFound("邀请码不存在");
    if (invite.expires_at < Date.now()) throw badRequest("邀请码已过期");
    if (invite.uses >= invite.max_uses) throw badRequest("邀请码使用次数已达上限");
    const team = this._team(invite.team_id);
    if (memberRow(this.db, team.id, userId)) throw conflict("你已经在该团队中");
    const at = Date.now();
    this.db
      .prepare("INSERT INTO team_members(team_id, user_id, role, can_manage, joined_at) VALUES (?, ?, ?, ?, ?)")
      .run(team.id, userId, invite.role === "admin" ? "admin" : "member", invite.can_manage ? 1 : 0, at);
    this.db.prepare("UPDATE team_invites SET uses = uses + 1 WHERE code = ?").run(raw);
    this._addMemberAssets(team, userId);
    this._refreshProjects(team);
    return this.view(team, memberRow(this.db, team.id, userId));
  }

  createInvite(userId, teamId, { role = "member", canManage = 0, expiresInDays = 7, maxUses = 20 } = {}) {
    const team = this._team(teamId);
    const actor = this._member(team.id, userId);
    if (!this._canManageTeam(actor)) throw forbidden("只有管理员可以邀请成员");
    if (role === "owner") throw badRequest("邀请角色不能是创建者");
    if (role === "admin" && roleOf(actor) !== "owner") throw forbidden("只有创建者可以邀请管理员");
    const days = Math.max(1, Math.min(30, Number(expiresInDays) || 7));
    const uses = Math.max(1, Math.min(200, Number(maxUses) || 20));
    let code = inviteCode();
    for (let i = 0; i < 5; i++) {
      if (!this.db.prepare("SELECT 1 FROM team_invites WHERE code = ?").get(code)) break;
      code = inviteCode();
    }
    const expiresTime = Date.now() + days * 86400000;
    this.db
      .prepare(
        `INSERT INTO team_invites(code, team_id, created_by, role, can_manage, expires_at, max_uses, uses, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(code, team.id, userId, role === "admin" ? "admin" : "member", canManage ? 1 : 0, expiresTime, uses, Date.now());
    return { code, role, canManage: canManage ? 1 : 0, expiresTime, maxUses: uses, uses: 0 };
  }

  revokeInvite(userId, teamId, code) {
    const team = this._team(teamId);
    const actor = this._member(team.id, userId);
    if (!this._canManageTeam(actor)) throw forbidden("只有管理员可以撤销邀请");
    const result = this.db.prepare("DELETE FROM team_invites WHERE code = ? AND team_id = ?").run(String(code || "").toUpperCase(), team.id);
    if (!result.changes) throw notFound("邀请码不存在");
    return { ok: true };
  }

  updateMember(userId, teamId, targetUserId, patch = {}) {
    const team = this._team(teamId);
    const actor = this._member(team.id, userId);
    if (!this._canManageTeam(actor)) throw forbidden("只有管理员可以修改成员");
    const target = memberRow(this.db, team.id, targetUserId);
    if (!target) throw notFound("成员不存在");
    if (roleOf(target) === "owner") throw forbidden("不能修改团队创建者");
    if (roleOf(actor) !== "owner" && roleOf(target) === "admin") throw forbidden("管理员不能修改其他管理员");
    let role = roleOf(target);
    if (patch.role != null) {
      if (!["member", "admin"].includes(patch.role)) throw badRequest("角色不合法");
      if (patch.role === "admin" && roleOf(actor) !== "owner") throw forbidden("只有创建者可以设置管理员");
      role = patch.role;
    }
    const canManage = patch.canManage != null ? (patch.canManage ? 1 : 0) : target.can_manage;
    this.db.prepare("UPDATE team_members SET role = ?, can_manage = ? WHERE team_id = ? AND user_id = ?").run(role, canManage, team.id, targetUserId);
    this._refreshProjects(team);
    return this.detail(userId, team.id);
  }

  removeMember(userId, teamId, targetUserId) {
    const team = this._team(teamId);
    const actor = this._member(team.id, userId);
    if (!this._canManageTeam(actor)) throw forbidden("只有管理员可以移除成员");
    const target = memberRow(this.db, team.id, targetUserId);
    if (!target) throw notFound("成员不存在");
    if (roleOf(target) === "owner") throw forbidden("不能移除团队创建者");
    if (roleOf(actor) !== "owner" && roleOf(target) === "admin") throw forbidden("管理员不能移除其他管理员");
    const tasks = this.db.prepare("SELECT * FROM team_tasks WHERE team_id = ? AND deleted = 0").all(team.id);
    for (const row of tasks) this.store.trash(targetUserId, "task", row.id);
    this.store.trash(targetUserId, "project", team.project_id);
    this.db.prepare("DELETE FROM team_members WHERE team_id = ? AND user_id = ?").run(team.id, targetUserId);
    this._refreshProjects(team);
    return { ok: true, userId: targetUserId };
  }

  leaveTeam(userId, teamId) {
    const team = this._team(teamId);
    const member = this._member(team.id, userId);
    if (roleOf(member) === "owner") throw badRequest("创建者不能退出团队，请先删除团队或转让");
    return this._removeMemberSelf(team, userId);
  }

  _removeMemberSelf(team, userId) {
    const tasks = this.db.prepare("SELECT * FROM team_tasks WHERE team_id = ? AND deleted = 0").all(team.id);
    for (const row of tasks) this.store.trash(userId, "task", row.id);
    this.store.trash(userId, "project", team.project_id);
    this.db.prepare("DELETE FROM team_members WHERE team_id = ? AND user_id = ?").run(team.id, userId);
    this._refreshProjects(team);
    return { ok: true };
  }

  transferOwner(userId, teamId, targetUserId) {
    const team = this._team(teamId);
    const actor = this._member(team.id, userId);
    if (roleOf(actor) !== "owner") throw forbidden("只有创建者可以转让团队");
    const target = memberRow(this.db, team.id, targetUserId);
    if (!target) throw notFound("成员不存在");
    this.db.prepare("UPDATE teams SET owner_id = ?, modified_at = ? WHERE id = ?").run(targetUserId, Date.now(), team.id);
    this.db.prepare("UPDATE team_members SET role = 'admin' WHERE team_id = ? AND user_id = ?").run(team.id, userId);
    this.db.prepare("UPDATE team_members SET role = 'owner', can_manage = 1 WHERE team_id = ? AND user_id = ?").run(team.id, targetUserId);
    const updated = this._team(team.id);
    this._refreshProjects(updated);
    return this.detail(userId, team.id);
  }

  /* 客户端通用 batch 进入这里：团队实体的写操作改走团队级 fanout */
  handleClientChange(userId, op) {
    if (!op || !["task", "project"].includes(op.type)) return null;
    const existing = op.id ? this.store.getRow(userId, op.type, op.id) : null;
    let existingData = null;
    if (existing) {
      try { existingData = JSON.parse(existing.data); } catch { existingData = null; }
    }
    let teamId = op.data?.teamId || existingData?.teamId;
    if (!teamId && op.type === "task") {
      /* 客户端新建任务时可能只带 projectId（比如从团队清单里点“添加”），按清单反查团队，
         避免在成员私有空间里留下一条只有自己可见的“团队清单任务”。 */
      const projectId = op.data?.projectId && op.data.projectId !== "inbox"
        ? op.data.projectId
        : (op.data?.listId && op.data.listId !== "inbox" ? op.data.listId : null);
      if (projectId) {
        const row = this.db.prepare("SELECT * FROM teams WHERE project_id = ? AND deleted = 0").get(String(projectId));
        if (row) teamId = row.id;
      }
    }
    if (!teamId) return null;
    const team = this._team(teamId);
    const member = this._member(team.id, userId);

    if (op.type === "project") {
      if (op.op === "trash" || op.op === "delete" || op.op === "deleteForever") {
        throw forbidden("团队清单不能直接删除，请在团队设置中退出或删除团队");
      }
      if (op.op === "restore") return { id: team.project_id, etag: "", op: "restore" };
      if (!this._canManageTeam(member)) throw forbidden("只有管理员可以修改团队信息");
      const patch = op.data || {};
      this.updateTeam(userId, team.id, { name: patch.name, color: patch.color });
      const row = this.store.getRow(userId, "project", team.project_id);
      return { id: team.project_id, etag: row?.etag || "", op: "update" };
    }

    if (op.op === "trash" || op.op === "delete") {
      if (!this._canManageTasks(member)) throw forbidden("没有管理团队任务的权限");
      this.deleteTask(userId, team.id, op.id, { forever: false });
      return { id: op.id, etag: "", op: "trash" };
    }
    if (op.op === "deleteForever") {
      if (!this._canManageTasks(member)) throw forbidden("没有管理团队任务的权限");
      this.deleteTask(userId, team.id, op.id, { forever: true });
      return { id: op.id, etag: "", op: "deleteForever" };
    }
    if (op.op === "restore") {
      if (!this._canManageTasks(member)) throw forbidden("没有管理团队任务的权限");
      this.restoreTask(userId, team.id, op.id);
      return { id: op.id, etag: "", op: "restore" };
    }
    if (!op.data) throw badRequest("任务数据缺失");
    const canonical = this._canonicalRow(op.id);
    if (!canonical || canonical.deleted) {
      const result = this.createTask(userId, team.id, { ...op.data, id: op.id });
      return { id: result.id, etag: result.etag, op: "add" };
    }
    const result = this.updateTask(userId, team.id, op.id, op.data, { client: true });
    return { id: result.id, etag: result.etag, op: "update" };
  }

  createTask(userId, teamId, input = {}) {
    const team = this._team(teamId);
    const member = this._member(team.id, userId);
    if (!this._canManageTasks(member)) throw forbidden("没有添加团队任务的权限");
    const data = this._normalizeTask(team, input);
    if (!data.title || !String(data.title).trim()) throw badRequest("任务标题不能为空");
    const existing = this._canonicalRow(data.id);
    if (existing && !existing.deleted_forever) throw conflict("团队任务 id 已存在");
    const saved = this._saveCanonical(team, data, userId, null);
    this._fanoutTask(team, saved.data);
    return { id: saved.data.id, etag: saved.etag, entity: this._taskForClient(saved.data) };
  }

  updateTask(userId, teamId, taskId, input = {}, { client = false } = {}) {
    const team = this._team(teamId);
    const member = this._member(team.id, userId);
    const row = this._canonicalRow(taskId);
    if (!row || row.team_id !== team.id || row.deleted_forever) throw notFound("团队任务不存在");
    if (row.deleted) throw badRequest("团队任务已在回收站");
    const current = this._canonicalData(row);
    if (!current) throw badRequest("团队任务数据损坏");
    const manager = this._canManageTasks(member);
    let next;
    if (!manager) {
      /* 普通成员只能改完成状态；客户端推的是完整任务，因此比较所有非完成字段 */
      const changed = [];
      for (const [key, value] of Object.entries(input || {})) {
        if (PROTECTED_TASK_FIELDS.has(key) || COMPLETION_FIELDS.has(key) || key === "remindersFired") continue;
        if (!sameMemberField(value, current[key])) changed.push(key);
      }
      if (changed.length) throw forbidden("普通成员只能完成团队任务，修改内容需要管理权限");
      next = { ...current };
      if (input.completed != null || input.status != null) {
        const done = input.completed === true || Number(input.status) === 2;
        next.status = done ? 2 : 0;
        next.completed = done;
        next.completedTime = done ? (input.completedTime || new Date().toISOString()) : null;
      }
    } else {
      const patch = { ...input };
      next = this._normalizeTask(team, { ...current, ...patch, id: current.id }, current);
      next.status = Number(patch.status) === 2 || patch.completed === true
        ? 2
        : (patch.status != null || patch.completed != null ? 0 : current.status);
      if (next.status === 2 && !next.completedTime) next.completedTime = new Date().toISOString();
      if (next.status !== 2) next.completedTime = null;
      next.completed = next.status === 2;
    }
    next.id = current.id;
    next.teamId = team.id;
    next.teamName = team.name;
    next.projectId = team.project_id;
    next.listId = team.project_id;
    delete next.remindersFired;
    const saved = this._saveCanonical(team, next, current.createdBy || row.created_by, row);
    this._fanoutTask(team, saved.data);
    return { id: saved.data.id, etag: saved.etag, entity: this._taskForClient(saved.data) };
  }

  deleteTask(userId, teamId, taskId, { forever = false } = {}) {
    const team = this._team(teamId);
    const member = this._member(team.id, userId);
    if (!this._canManageTasks(member)) throw forbidden("没有删除团队任务的权限");
    const row = this._canonicalRow(taskId);
    if (!row || row.team_id !== team.id) throw notFound("团队任务不存在");
    this.db
      .prepare("UPDATE team_tasks SET deleted = 1, deleted_forever = ?, modified_at = ? WHERE id = ?")
      .run(forever ? 1 : 0, Date.now(), taskId);
    const members = this.db.prepare("SELECT * FROM team_members WHERE team_id = ?").all(team.id);
    for (const m of members) {
      if (forever) this.store.deleteForever(m.user_id, "task", taskId);
      else this.store.trash(m.user_id, "task", taskId);
    }
    return { ok: true, id: taskId };
  }

  restoreTask(userId, teamId, taskId) {
    const team = this._team(teamId);
    const member = this._member(team.id, userId);
    if (!this._canManageTasks(member)) throw forbidden("没有恢复团队任务的权限");
    const row = this._canonicalRow(taskId);
    if (!row || row.team_id !== team.id) throw notFound("团队任务不存在");
    if (row.deleted_forever) throw badRequest("已永久删除，无法恢复");
    const data = this._canonicalData(row);
    if (!data) throw badRequest("团队任务数据损坏");
    this.db.prepare("UPDATE team_tasks SET deleted = 0, modified_at = ? WHERE id = ?").run(Date.now(), taskId);
    const members = this.db.prepare("SELECT * FROM team_members WHERE team_id = ?").all(team.id);
    for (const m of members) {
      this._copyTaskToMember(m, team, data);
      this.store.restore(m.user_id, "task", taskId);
    }
    return { ok: true, id: taskId };
  }

  taskForUser(userId, taskId) {
    const entity = this.store.get(userId, "task", taskId);
    return entity && entity.teamId ? entity : null;
  }

  /* 回收站清理守卫：团队仍存在且用户仍是成员时，副本不能被个人清空永久删除 */
  isActiveTeamEntity(userId, type, id) {
    if (!["task", "project"].includes(type)) return false;
    const row = this.db
      .prepare("SELECT data FROM entities WHERE user_id = ? AND type = ? AND id = ?")
      .get(userId, type, String(id));
    if (!row) return false;
    let data = null;
    try { data = JSON.parse(row.data); } catch { data = null; }
    if (!data || !data.teamId) return false;
    const team = this.db.prepare("SELECT id FROM teams WHERE id = ? AND deleted = 0").get(data.teamId);
    if (!team) return false;
    return !!memberRow(this.db, data.teamId, userId);
  }
}

export function createTeamService(db, store) {
  return new TeamService(db, store);
}
