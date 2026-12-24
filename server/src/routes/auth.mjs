import fs from "node:fs/promises";
import {
  createSession,
  hashPassword,
  normalizeEmail,
  normalizePhone,
  normalizeUsername,
  revokeAllTokens,
  revokeToken,
  validatePassword,
  verifyPassword,
} from "../auth.mjs";
import { config } from "../config.mjs";
import { currentSeq, getUserById, getUserByName, tx, userPublic } from "../db.mjs";
import { readJson } from "../http.mjs";
import {
  HttpError,
  badRequest,
  clampString,
  conflict,
  rateLimit,
  safeJsonParse,
  unauthorized,
  uid,
} from "../util.mjs";

function sessionPayload(db, user, tokens) {
  const settingsRow = db
    .prepare("SELECT data FROM entities WHERE user_id = ? AND type = 'settings' AND id = 'settings'")
    .get(user.id);
  let settings = {};
  if (settingsRow) {
    const data = safeJsonParse(settingsRow.data, {});
    delete data.id;
    settings = data;
  } else {
    settings = safeJsonParse(user.settings, {});
  }
  return {
    token: tokens.token,
    expiresAt: tokens.expiresAt,
    expiresIn: Math.floor((tokens.expiresAt - Date.now()) / 1000),
    user: { ...userPublic(user), settings },
    userId: user.id,
    username: user.username,
    email: user.email || "",
    inboxId: user.inbox_id || "",
    pro: !!user.pro,
    settings,
  };
}

function sessionMeta(ctx, body) {
  return {
    device: clampString(body.device || ctx.req.headers["x-device-name"] || "", "device", 0, 120),
    platform: clampString(body.platform || ctx.req.headers["x-platform"] || "", "platform", 0, 60),
    deviceId: clampString(body.deviceId || ctx.req.headers["x-device-id"] || "", "deviceId", 0, 120),
  };
}

function metaOrEmpty(ctx, body) {
  try {
    return sessionMeta(ctx, body);
  } catch {
    return {};
  }
}

export function registerAuthRoutes(router, { db, store }) {
  router.post(
    "/api/v2/health",
    () => ({
      ok: true,
      name: "onefordone-server",
      version: config.version,
      time: Date.now(),
    }),
    { public: true },
  );

  router.get("/api/v2/health", () => ({
    ok: true,
    name: "onefordone-server",
    version: config.version,
    time: Date.now(),
  }), { public: true });

  router.get(
    "/api/v2/version",
    () => ({
      version: config.version,
      api: "v3",
      minClient: "0.1.0",
      features: ["batch-check", "batch-sync", "websocket", "attachments", "reminders", "habits", "pomodoro", "countdown"],
    }),
    { public: true },
  );

  router.post(
    "/api/v2/user/signup",
    async (ctx) => {
      if (!config.allowSignup) throw new HttpError(403, "signup_disabled", "当前服务器未开放注册");
      rateLimit(`signup:${ctx.ip}`, 20, 60 * 60_000);
      const body = await readJson(ctx.req);
      const username = normalizeUsername(body.username || body.email);
      let email = normalizeEmail(body.email);
      const phone = normalizePhone(body.phone);
      validatePassword(body.password);
      if (!email && username.includes("@")) email = normalizeEmail(username);

      const existing = getUserByName(db, username) || (email ? getUserByName(db, email) : null) || (phone ? getUserByName(db, phone) : null);
      if (existing) throw conflict("该用户名、邮箱或手机号已被注册", { field: existing.username === username ? "username" : "account" });

      const id = uid("user");
      const at = Date.now();
      const displayName = clampString(body.displayName || username, "displayName", 0, 80) || username;
      const passwordHash = await hashPassword(body.password);
      const meta = metaOrEmpty(ctx, body);

      let tokens;
      try {
        tokens = tx(db, () => {
          db.prepare(
            `INSERT INTO users(id, username, email, phone, display_name, password_hash, pro, settings, created_at, modified_at)
             VALUES (?, ?, ?, ?, ?, ?, 0, '{}', ?, ?)`,
          ).run(id, username, email || null, phone || null, displayName, passwordHash, at, at);
          store.ensureInbox(id);
          const tokens = createSession(db, id, meta);
          return tokens;
        });
      } catch (err) {
        if (/UNIQUE constraint failed/i.test(err.message)) {
          throw conflict("该用户名、邮箱或手机号已被注册");
        }
        throw err;
      }
      const user = getUserById(db, id);
      return {
        ...sessionPayload(db, user, tokens),
        checkPoint: currentSeq(db, id),
        serverTime: Date.now(),
      };
    },
    { public: true },
  );

  router.post(
    "/api/v2/user/signon",
    async (ctx) => {
      const body = await readJson(ctx.req);
      const name = String(body.username || body.email || body.phone || "").trim();
      if (!name) throw badRequest("请输入用户名或邮箱");
      rateLimit(`signon:${ctx.ip}`, 50, 15 * 60_000);
      rateLimit(`signon:user:${name.toLowerCase()}`, 20, 15 * 60_000);
      const user = getUserByName(db, name);
      if (!user || user.disabled || !(await verifyPassword(String(body.password || ""), user.password_hash))) {
        throw unauthorized("用户名或密码错误");
      }
      const tokens = createSession(db, user.id, metaOrEmpty(ctx, body));
      const fresh = getUserById(db, user.id);
      return {
        ...sessionPayload(db, fresh, tokens),
        checkPoint: currentSeq(db, user.id),
        serverTime: Date.now(),
      };
    },
    { public: true },
  );

  router.post("/api/v2/user/signout", (ctx) => {
    revokeToken(db, ctx.req);
    return { ok: true };
  });

  router.get("/api/v2/user/status", (ctx) => {
    const user = getUserById(db, ctx.user.id);
    const settingsRow = db
      .prepare("SELECT data FROM entities WHERE user_id = ? AND type = 'settings' AND id = 'settings'")
      .get(user.id);
    const settings = settingsRow ? (() => {
      const data = safeJsonParse(settingsRow.data, {});
      delete data.id;
      return data;
    })() : safeJsonParse(user.settings, {});
    return {
      loggedIn: true,
      ...userPublic(user),
      userId: user.id,
      username: user.username,
      pro: !!user.pro,
      settings,
      inboxId: user.inbox_id || "",
      checkPoint: currentSeq(db, user.id),
      serverTime: Date.now(),
    };
  });

  router.patch("/api/v2/user/profile", async (ctx) => {
    const body = await readJson(ctx.req);
    const user = getUserById(db, ctx.user.id);
    const sets = [];
    const params = [];
    if (body.displayName != null) {
      const displayName = clampString(body.displayName, "displayName", 0, 80);
      sets.push("display_name = ?");
      params.push(displayName || user.username);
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
    if (!sets.length) throw badRequest("没有可修改的字段");
    sets.push("modified_at = ?");
    params.push(Date.now(), user.id);
    try {
      db.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).run(...params);
    } catch (err) {
      if (/UNIQUE constraint failed/i.test(err.message)) throw conflict("邮箱或手机号已被使用");
      throw err;
    }
    return userPublic(getUserById(db, user.id));
  });

  router.post("/api/v2/user/password", async (ctx) => {
    const body = await readJson(ctx.req);
    const user = getUserById(db, ctx.user.id);
    if (!(await verifyPassword(String(body.oldPassword || body.password || ""), user.password_hash))) {
      throw unauthorized("原密码不正确");
    }
    const next = validatePassword(body.newPassword);
    const hash = await hashPassword(next);
    tx(db, () => {
      db.prepare("UPDATE users SET password_hash = ?, modified_at = ? WHERE id = ?").run(hash, Date.now(), user.id);
      revokeAllTokens(db, user.id);
    });
    const tokens = createSession(db, user.id, metaOrEmpty(ctx, body));
    return {
      token: tokens.token,
      expiresAt: tokens.expiresAt,
      ok: true,
    };
  });

  router.post("/api/v2/user/token/refresh", (ctx) => {
    const user = getUserById(db, ctx.user.id);
    const tokens = createSession(db, user.id, {});
    revokeToken(db, ctx.req);
    return { token: tokens.token, expiresAt: tokens.expiresAt };
  });

  router.get("/api/v2/user/settings", (ctx) => {
    const row = db
      .prepare("SELECT * FROM entities WHERE user_id = ? AND type = 'settings' AND id = 'settings'")
      .get(ctx.user.id);
    if (!row) return { settings: safeJsonParse(getUserById(db, ctx.user.id).settings, {}) };
    const data = safeJsonParse(row.data, {});
    delete data.id;
    return { settings: data, etag: row.etag, checkPoint: Number(row.seq) };
  });

  router.put("/api/v2/user/settings", async (ctx) => {
    const body = await readJson(ctx.req);
    const settings = body.settings && typeof body.settings === "object" ? body.settings : body;
    const result = store.upsert(ctx.user.id, "settings", { ...settings, id: "settings" });
    return { settings, etag: result.etag, checkPoint: result.seq };
  });

  router.get("/api/v2/user/devices", (ctx) => {
    const rows = db
      .prepare("SELECT device_id, platform, name, push_provider, last_seen_at, created_at FROM devices WHERE user_id = ? ORDER BY last_seen_at DESC")
      .all(ctx.user.id);
    const sessions = db
      .prepare("SELECT device, platform, device_id, created_at, last_seen_at, expires_at FROM tokens WHERE user_id = ? AND revoked = 0 ORDER BY last_seen_at DESC")
      .all(ctx.user.id);
    return {
      devices: rows.map((r) => ({
        deviceId: r.device_id,
        platform: r.platform,
        name: r.name,
        pushProvider: r.push_provider,
        lastSeenAt: r.last_seen_at,
        createdTime: r.created_at,
      })),
      sessions: sessions.map((r) => ({
        device: r.device,
        platform: r.platform,
        deviceId: r.device_id,
        createdTime: r.created_at,
        lastSeenAt: r.last_seen_at,
        expiresAt: r.expires_at,
      })),
    };
  });

  router.post("/api/v2/user/device", async (ctx) => {
    const body = await readJson(ctx.req);
    const deviceId = clampString(body.deviceId, "deviceId", 1, 120);
    const at = Date.now();
    db.prepare(
      `INSERT INTO devices(user_id, device_id, platform, name, push_provider, push_token, last_seen_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, device_id) DO UPDATE SET
         platform = excluded.platform,
         name = excluded.name,
         push_provider = excluded.push_provider,
         push_token = excluded.push_token,
         last_seen_at = excluded.last_seen_at`,
    ).run(
      ctx.user.id,
      deviceId,
      String(body.platform || "").slice(0, 60),
      String(body.name || "").slice(0, 120),
      String(body.pushProvider || "").slice(0, 30),
      String(body.pushToken || "").slice(0, 4096),
      at,
      at,
    );
    return { ok: true, deviceId, lastSeenAt: at };
  });

  router.delete("/api/v2/user/device/:deviceId", (ctx) => {
    db.prepare("DELETE FROM devices WHERE user_id = ? AND device_id = ?").run(ctx.user.id, ctx.params.deviceId);
    return { ok: true };
  });

  router.delete("/api/v2/user/account", async (ctx) => {
    const body = await readJson(ctx.req);
    const user = getUserById(db, ctx.user.id);
    if (!(await verifyPassword(String(body.password || ""), user.password_hash))) {
      throw unauthorized("密码不正确");
    }
    const list = db.prepare("SELECT storage_path FROM attachments WHERE user_id = ?").all(user.id);
    db.prepare("DELETE FROM users WHERE id = ?").run(user.id);
    for (const row of list) {
      fs.unlink(row.storage_path).catch(() => {});
    }
    return { ok: true };
  });

  /* 找回密码：v1 不做邮件发送，由管理员用 CLI 重置；这里给出明确提示 */
  router.post(
    "/api/v2/user/password/reset",
    () => {
      throw new HttpError(501, "not_implemented", "当前部署未配置邮件服务，请联系管理员重置密码");
    },
    { public: true },
  );

  return router;
}
