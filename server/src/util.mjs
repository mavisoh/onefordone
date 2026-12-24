import crypto from "node:crypto";

export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details) => new HttpError(400, "bad_request", message, details);
export const unauthorized = (message = "未登录或登录已过期") => new HttpError(401, "unauthorized", message);
export const forbidden = (message = "没有权限") => new HttpError(403, "forbidden", message);
export const notFound = (message = "资源不存在") => new HttpError(404, "not_found", message);
export const conflict = (message = "冲突", details) => new HttpError(409, "conflict", message, details);

export function uid(prefix = "id") {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`;
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function now() {
  return Date.now();
}

export function clampString(value, name, min, max) {
  if (typeof value !== "string") throw badRequest(`${name} 必须是字符串`);
  const s = value.trim();
  if (s.length < min || s.length > max) throw badRequest(`${name} 长度需在 ${min}-${max} 之间`);
  return s;
}

export function asObject(value, name = "body") {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw badRequest(`${name} 必须是 JSON 对象`);
  }
  return value;
}

export function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

export function toInt(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function safeJsonParse(text, fallback = null) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function parseDateValue(value, allDayTime = "09:00") {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value < 1e12 ? value * 1000 : value);
  }
  if (typeof value !== "string") return null;
  const s = value.trim();
  if (/^\d{10,13}$/.test(s)) {
    const n = Number(s);
    return new Date(n < 1e12 ? n * 1000 : n);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [h, m] = allDayTime.split(":").map(Number);
    const d = new Date(`${s}T00:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    d.setHours(h || 0, m || 0, 0, 0);
    return d;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function isoNow() {
  return new Date().toISOString();
}

/* 任务日期输出：全天用 YYYY-MM-DD，定时用 ISO（UTC），客户端可直接解析。 */
export function formatDateValue(ms, allDay = false) {
  if (ms == null) return null;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  if (allDay) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  return d.toISOString();
}

/* 解析查询区间；date-only 默认是当天 00:00，endOfDay 时为 23:59:59.999。 */
export function queryDate(value, endOfDay = false) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    if (endOfDay) d.setHours(23, 59, 59, 999);
    return d.getTime();
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export function localDateKey(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function log(level, ...args) {
  const order = { error: 0, warn: 1, info: 2, debug: 3 };
  const min = order[process.env.LOG_LEVEL || "info"] ?? 2;
  if ((order[level] ?? 2) <= min) {
    const tag = level.toUpperCase().padEnd(5);
    console.log(`[${new Date().toISOString()}] ${tag}`, ...args);
  }
}

/* 固定窗口限流：仅用于登录/注册等低流量入口，进程内即可。 */
const buckets = new Map();
export function rateLimit(key, max, windowMs) {
  const nowMs = Date.now();
  let b = buckets.get(key);
  if (!b || nowMs - b.start >= windowMs) {
    b = { start: nowMs, count: 0 };
    buckets.set(key, b);
  }
  b.count += 1;
  if (b.count > max) {
    const retry = Math.ceil((b.start + windowMs - nowMs) / 1000);
    throw new HttpError(429, "too_many_requests", `请求过于频繁，请 ${retry} 秒后再试`, { retryAfter: retry });
  }
}

export function cleanupRateLimits() {
  const nowMs = Date.now();
  for (const [key, b] of buckets) {
    if (nowMs - b.start > 60 * 60_000) buckets.delete(key);
  }
}
