import crypto from "node:crypto";
import { promisify } from "node:util";
import { config } from "./config.mjs";
import { badRequest, forbidden, randomToken, sha256, unauthorized } from "./util.mjs";

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32, maxmem: 64 * 1024 * 1024 };

/* 异步 scrypt：登录/注册不再阻塞事件循环；线程池大小决定并发哈希上限。 */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: SCRYPT.maxmem,
  });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export async function verifyPassword(password, stored) {
  try {
    const parts = String(stored).split("$");
    if (parts.length !== 6 || parts[0] !== "scrypt") return false;
    const [, N, r, p, saltB64, hashB64] = parts;
    const salt = Buffer.from(saltB64, "base64url");
    const expected = Buffer.from(hashB64, "base64url");
    const actual = await scrypt(password, salt, expected.length, {
      N: Number(N),
      r: Number(r),
      p: Number(p),
      maxmem: SCRYPT.maxmem,
    });
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function validatePassword(password) {
  if (typeof password !== "string") throw badRequest("密码必须是字符串");
  if (password.length < config.passwordMinLength) {
    throw badRequest(`密码至少 ${config.passwordMinLength} 位`);
  }
  if (password.length > config.passwordMaxLength) {
    throw badRequest(`密码最多 ${config.passwordMaxLength} 位`);
  }
  return password;
}

export function normalizeUsername(value) {
  if (typeof value !== "string") throw badRequest("用户名不能为空");
  const username = value.trim();
  if (!/^[^\s@]{2,40}$/u.test(username)) throw badRequest("用户名需为 2-40 个非空白字符");
  return username;
}

export function normalizeEmail(value) {
  if (value == null || value === "") return "";
  if (typeof value !== "string") throw badRequest("邮箱格式不正确");
  const email = value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
    throw badRequest("邮箱格式不正确");
  }
  return email;
}

export function normalizePhone(value) {
  if (value == null || value === "") return "";
  if (typeof value !== "string") throw badRequest("手机号格式不正确");
  const phone = value.trim();
  if (!/^\+?[0-9][0-9\s-]{4,19}$/.test(phone)) throw badRequest("手机号格式不正确");
  return phone.replace(/[\s-]/g, "");
}

export function createSession(db, userId, meta = {}) {
  const token = randomToken(32);
  const at = Date.now();
  const expiresAt = at + config.tokenTtlDays * 24 * 60 * 60_000;
  db.prepare(
    `INSERT INTO tokens(token_hash, user_id, device, platform, device_id, created_at, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    sha256(token),
    userId,
    String(meta.device || "").slice(0, 120),
    String(meta.platform || "").slice(0, 60),
    String(meta.deviceId || "").slice(0, 120),
    at,
    at,
    expiresAt,
  );
  if (meta.deviceId) {
    db.prepare(
      `INSERT INTO devices(user_id, device_id, platform, name, last_seen_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, device_id) DO UPDATE SET
         platform = excluded.platform, name = excluded.name, last_seen_at = excluded.last_seen_at`,
    ).run(
      userId,
      String(meta.deviceId).slice(0, 120),
      String(meta.platform || "").slice(0, 60),
      String(meta.device || "").slice(0, 120),
      at,
      at,
    );
  }
  return { token, expiresAt };
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (key) out[key] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export function tokenFromRequest(req) {
  const auth = req.headers["authorization"];
  if (auth && /^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, "").trim();
  if (req.headers["x-auth-token"]) return String(req.headers["x-auth-token"]).trim();
  if (req.headers["x-access-token"]) return String(req.headers["x-access-token"]).trim();
  const cookies = parseCookies(req.headers["cookie"]);
  if (cookies.t) return cookies.t;
  if (cookies.token) return cookies.token;
  const url = new URL(req.url, "http://localhost");
  return url.searchParams.get("token") || "";
}

export function authenticate(db, req) {
  const token = tokenFromRequest(req);
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT t.token_hash, t.expires_at, t.revoked, u.*
       FROM tokens t JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = ?`,
    )
    .get(sha256(token));
  if (!row || row.revoked || row.disabled) return null;
  if (Number(row.expires_at) <= Date.now()) return null;
  if (Date.now() - Number(row.last_seen_at ?? 0) > 5 * 60_000) {
    db.prepare("UPDATE tokens SET last_seen_at = ? WHERE token_hash = ?").run(Date.now(), row.token_hash);
  }
  return row;
}

export function requireUser(db, req) {
  const user = authenticate(db, req);
  if (!user) throw unauthorized();
  return user;
}

export function revokeToken(db, req) {
  const token = tokenFromRequest(req);
  if (token) db.prepare("UPDATE tokens SET revoked = 1 WHERE token_hash = ?").run(sha256(token));
}

export function revokeAllTokens(db, userId) {
  db.prepare("UPDATE tokens SET revoked = 1 WHERE user_id = ?").run(userId);
}

export function cleanupTokens(db) {
  db.prepare("DELETE FROM tokens WHERE expires_at < ? OR (revoked = 1 AND last_seen_at < ?)").run(
    Date.now() - 7 * 24 * 60 * 60_000,
    Date.now() - 30 * 24 * 60 * 60_000,
  );
}

export function assertSelf(user, targetUserId) {
  if (!user || user.id !== targetUserId) throw forbidden();
}
