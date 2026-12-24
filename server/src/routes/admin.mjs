import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "../config.mjs";
import {
  hashPassword,
  normalizeEmail,
  normalizePhone,
  normalizeUsername,
  revokeAllTokens,
  validatePassword,
} from "../auth.mjs";
import { getUserById, getUserByName, tx, userPublic } from "../db.mjs";
import { readJson, response } from "../http.mjs";
import { badRequest, conflict, notFound, toInt, unauthorized, uid } from "../util.mjs";

/*
 * 轻量管理后台。
 * 启用方式：启动服务时设置 ADMIN_TOKEN。为空时 /admin 与 /api/admin/* 全部 404。
 * 鉴权使用 X-Admin-Token（页面也可通过 ?token= 传入，便于运维脚本）。
 * 这里是单管理员令牌模式，不引入用户角色表；适合小企业单机/少数管理员部署。
 */

const ADMIN_HTML = path.join(config.root, "src", "admin.html");

export function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function requireAdmin(ctx, adminToken) {
  if (!adminToken) throw notFound("管理后台未启用");
  const supplied = ctx.req.headers["x-admin-token"] || ctx.url.searchParams.get("token") || "";
  if (!safeEqual(supplied, adminToken)) throw unauthorized("管理员令牌不正确");
}

function userRow(row, counts = null) {
  return {
    ...userPublic(row),
    username: row.username,
    disabled: !!row.disabled,
    taskCount: Number(counts?.tasks ?? row.task_count ?? 0),
    projectCount: Number(counts?.projects ?? row.project_count ?? 0),
    habitCount: Number(counts?.habits ?? row.habit_count ?? 0),
    countdownCount: Number(counts?.countdowns ?? row.countdown_count ?? 0),
    entityCount: Number(counts?.entities ?? row.entity_count ?? 0),
    lastSeenAt: Number(row.last_seen_at || 0),
  };
}

function findUser(db, idOrName) {
  const id = String(idOrName || "");
  return getUserById(db, id) || getUserByName(db, id) || null;
}

function userCounts(db, userId) {
  const one = (type) =>
    Number(
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM entities
           WHERE user_id = ? AND type = ? AND deleted = 0 AND deleted_forever = 0`,
        )
        .get(userId, type)?.n || 0,
    );
  return {
    tasks: one("task"),
    projects: one("project"),
    habits: one("habit"),
    countdowns: one("countdown"),
    entities: Number(
      db
        .prepare("SELECT COUNT(*) AS n FROM entities WHERE user_id = ? AND deleted = 0 AND deleted_forever = 0")
        .get(userId)?.n || 0,
    ),
  };
}

const USER_SELECT = `
  SELECT u.*,
    (SELECT COUNT(*) FROM entities e WHERE e.user_id = u.id AND e.type = 'task' AND e.deleted = 0 AND e.deleted_forever = 0) AS task_count,
    (SELECT COUNT(*) FROM entities e WHERE e.user_id = u.id AND e.type = 'project' AND e.deleted = 0 AND e.deleted_forever = 0) AS project_count,
    (SELECT COUNT(*) FROM entities e WHERE e.user_id = u.id AND e.type = 'habit' AND e.deleted = 0 AND e.deleted_forever = 0) AS habit_count,
    (SELECT COUNT(*) FROM entities e WHERE e.user_id = u.id AND e.type = 'countdown' AND e.deleted = 0 AND e.deleted_forever = 0) AS countdown_count,
    (SELECT COUNT(*) FROM entities e WHERE e.user_id = u.id AND e.deleted = 0 AND e.deleted_forever = 0) AS entity_count,
    (SELECT MAX(t.last_seen_at) FROM tokens t WHERE t.user_id = u.id AND t.revoked = 0) AS last_seen_at
  FROM users u
`;

export function registerAdminRoutes(router, { db, store, hub, adminToken, dataDir }) {
  router.get(
    "/admin",
    () => {
      if (!adminToken) throw notFound("管理后台未启用");
      let html;
      try {
        html = fs.readFileSync(ADMIN_HTML, "utf8");
      } catch (err) {
        throw new Error(`管理后台页面缺失：${err.message}`);
      }
      return response(html, 200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-frame-options": "DENY",
      });
    },
    { public: true },
  );

  router.get(
    "/api/admin/config",
    () => ({
      enabled: !!adminToken,
      version: config.version,
      allowSignup: config.allowSignup,
    }),
    { public: true },
  );

  router.get("/api/admin/overview", (ctx) => {
    requireAdmin(ctx, adminToken);

    const now = Date.now();
    const users = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
    const disabled = db.prepare("SELECT COUNT(*) AS n FROM users WHERE disabled = 1").get().n;
    const pro = db.prepare("SELECT COUNT(*) AS n FROM users WHERE pro = 1").get().n;
    const new7d = db.prepare("SELECT COUNT(*) AS n FROM users WHERE created_at >= ?").get(now - 7 * 24 * 60 * 60_000).n;
    const sessions = db
      .prepare("SELECT COUNT(*) AS n FROM tokens WHERE revoked = 0 AND expires_at > ?")
      .get(now).n;
    const entities = db
      .prepare(
        `SELECT type, COUNT(*) AS n FROM entities
         WHERE deleted = 0 AND deleted_forever = 0 GROUP BY type ORDER BY n DESC`,
      )
      .all()
      .map((r) => ({ type: r.type, count: Number(r.n) }));
    const attachments = db
      .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM attachments WHERE deleted = 0")
      .get();
    let databaseBytes = 0;
    try {
      databaseBytes = fs.statSync(path.join(dataDir, "onefordone.db")).size;
    } catch {
      /* 内存库或尚未落盘 */
    }
    const online = hub ? [...hub.clients.values()].reduce((n, set) => n + set.size, 0) : 0;
    return {
      version: config.version,
      now,
      uptimeSeconds: Math.round(process.uptime()),
      users: { total: Number(users), disabled: Number(disabled), pro: Number(pro), new7d: Number(new7d) },
      sessions: Number(sessions),
      online,
      entities,
      attachments: { count: Number(attachments.n), bytes: Number(attachments.bytes) },
      database: { bytes: databaseBytes },
      allowSignup: config.allowSignup,
    };
  }, { public: true });

  router.get("/api/admin/users", (ctx) => {
    requireAdmin(ctx, adminToken);
    const q = String(ctx.url.searchParams.get("q") || "").trim().slice(0, 120);
    const limit = Math.max(1, Math.min(200, toInt(ctx.url.searchParams.get("limit"), 50)));
    const offset = Math.max(0, toInt(ctx.url.searchParams.get("offset"), 0));
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    const where = q
      ? "WHERE (u.username LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR u.display_name LIKE ? ESCAPE '\\')"
      : "";
    const params = q ? [like, like, like] : [];
    const total = Number(db.prepare(`SELECT COUNT(*) AS n FROM users u ${where}`).get(...params).n);
    const rows = db
      .prepare(`${USER_SELECT} ${where} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    return { users: rows.map(userRow), total, limit, offset, serverTime: Date.now() };
  }, { public: true });

  router.get("/api/admin/users/:id", (ctx) => {
    requireAdmin(ctx, adminToken);
    const user = findUser(db, ctx.params.id);
    if (!user) throw notFound("用户不存在");
    const sessions = db
      .prepare(
        `SELECT device, platform, device_id, created_at, last_seen_at, expires_at
         FROM tokens WHERE user_id = ? AND revoked = 0 AND expires_at > ? ORDER BY last_seen_at DESC`,
      )
      .all(user.id, Date.now());
    const devices = db
      .prepare(
        `SELECT device_id, platform, name, push_provider, last_seen_at, created_at
         FROM devices WHERE user_id = ? ORDER BY last_seen_at DESC`,
      )
      .all(user.id);
    const counts = userCounts(db, user.id);
    return {
      user: userRow(user, counts),
      counts,
      sessions: sessions.map((s) => ({
        device: s.device,
        platform: s.platform,
        deviceId: s.device_id,
        createdTime: s.created_at,
        lastSeenAt: s.last_seen_at,
        expiresAt: s.expires_at,
      })),
      devices: devices.map((d) => ({
        deviceId: d.device_id,
        platform: d.platform,
        name: d.name,
        pushProvider: d.push_provider,
        lastSeenAt: d.last_seen_at,
        createdTime: d.created_at,
      })),
    };
  }, { public: true });

  router.post("/api/admin/users", async (ctx) => {
    requireAdmin(ctx, adminToken);
    const body = (await readJson(ctx.req)) || {};
    const username = normalizeUsername(body.username || body.email);
    const email = normalizeEmail(body.email);
    const phone = normalizePhone(body.phone);
    validatePassword(body.password);
    if (getUserByName(db, username) || (email && getUserByName(db, email)) || (phone && getUserByName(db, phone))) {
      throw conflict("用户名、邮箱或手机号已存在");
    }
    const id = uid("user");
    const at = Date.now();
    const displayName = String(body.displayName || username).trim().slice(0, 80) || username;
    const passwordHash = await hashPassword(body.password);
    tx(db, () => {
      db.prepare(
        `INSERT INTO users(id, username, email, phone, display_name, password_hash, pro, settings, created_at, modified_at, disabled)
         VALUES (?, ?, ?, ?, ?, ?, ?, '{}', ?, ?, ?)`,
      ).run(
        id,
        username,
        email || null,
        phone || null,
        displayName,
        passwordHash,
        body.pro ? 1 : 0,
        at,
        at,
        body.disabled ? 1 : 0,
      );
      store.ensureInbox(id);
    });
    return { user: userRow(getUserById(db, id), userCounts(db, id)) };
  }, { public: true });

  router.patch("/api/admin/users/:id", async (ctx) => {
    requireAdmin(ctx, adminToken);
    const user = findUser(db, ctx.params.id);
    if (!user) throw notFound("用户不存在");
    const body = (await readJson(ctx.req)) || {};
    const sets = [];
    const params = [];
    let revoke = false;

    if (body.displayName != null) {
      const name = String(body.displayName).trim().slice(0, 80);
      sets.push("display_name = ?");
      params.push(name || user.username);
    }
    if (body.email != null) {
      const email = normalizeEmail(body.email);
      if (email) {
        const taken = db.prepare("SELECT id FROM users WHERE email = ? COLLATE NOCASE AND id <> ?").get(email, user.id);
        if (taken) throw conflict("邮箱已被使用");
      }
      sets.push("email = ?");
      params.push(email || null);
    }
    if (body.phone != null) {
      const phone = normalizePhone(body.phone);
      if (phone) {
        const taken = db.prepare("SELECT id FROM users WHERE phone = ? AND id <> ?").get(phone, user.id);
        if (taken) throw conflict("手机号已被使用");
      }
      sets.push("phone = ?");
      params.push(phone || null);
    }
    if (body.pro != null) {
      sets.push("pro = ?");
      params.push(body.pro ? 1 : 0);
    }
    if (body.disabled != null) {
      sets.push("disabled = ?");
      params.push(body.disabled ? 1 : 0);
      if (body.disabled) revoke = true;
    }
    if (body.password) {
      validatePassword(body.password);
      sets.push("password_hash = ?");
      params.push(await hashPassword(body.password));
      revoke = true;
    }
    if (!sets.length) throw badRequest("没有可修改的字段");
    sets.push("modified_at = ?");
    params.push(Date.now(), user.id);
    try {
      db.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).run(...params);
    } catch (err) {
      if (/UNIQUE constraint failed/i.test(err.message)) throw conflict("邮箱或手机号已被使用");
      throw err;
    }
    if (revoke) revokeAllTokens(db, user.id);
    return { user: userRow(getUserById(db, user.id), userCounts(db, user.id)) };
  }, { public: true });

  router.post("/api/admin/users/:id/revoke", (ctx) => {
    requireAdmin(ctx, adminToken);
    const user = findUser(db, ctx.params.id);
    if (!user) throw notFound("用户不存在");
    revokeAllTokens(db, user.id);
    return { ok: true, userId: user.id };
  }, { public: true });

  router.delete("/api/admin/users/:id", (ctx) => {
    requireAdmin(ctx, adminToken);
    const user = findUser(db, ctx.params.id);
    if (!user) throw notFound("用户不存在");
    const files = db.prepare("SELECT storage_path FROM attachments WHERE user_id = ?").all(user.id);
    db.prepare("DELETE FROM users WHERE id = ?").run(user.id);
    for (const row of files) {
      try {
        fs.unlinkSync(row.storage_path);
      } catch {
        /* 文件可能已被手动清理 */
      }
    }
    return { ok: true, userId: user.id, deletedFiles: files.length };
  }, { public: true });

  return router;
}
