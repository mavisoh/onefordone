import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

function int(name, fallback) {
  const raw = process.env[name];
  if (raw == null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function bool(name, fallback) {
  const raw = process.env[name];
  if (raw == null || raw === "") return fallback;
  return /^(1|true|yes|on)$/i.test(raw);
}

export const config = {
  root,
  host: process.env.HOST || "0.0.0.0",
  port: int("PORT", 8787),
  dataDir: path.resolve(process.env.DATA_DIR || path.join(root, "data")),

  /* 账号与令牌 */
  tokenTtlDays: int("TOKEN_TTL_DAYS", 30),
  allowSignup: bool("ALLOW_SIGNUP", true),
  passwordMinLength: int("PASSWORD_MIN_LENGTH", 6),
  passwordMaxLength: int("PASSWORD_MAX_LENGTH", 128),

  /* 请求体与附件 */
  maxBodyBytes: int("MAX_BODY_BYTES", 10 * 1024 * 1024),
  attachmentMaxBytes: int("ATTACHMENT_MAX_BYTES", 25 * 1024 * 1024),
  attachmentDailyLimit: int("ATTACHMENT_DAILY_LIMIT", 1000),

  /* 跨域：桌面/移动客户端不需要；Web 调试可设成具体源 */
  corsOrigin: process.env.CORS_ORIGIN || "*",
  trustProxy: bool("TRUST_PROXY", false),

  /* 提醒调度 */
  reminderIntervalMs: int("REMINDER_INTERVAL_MS", 30_000),
  reminderWindowMs: int("REMINDER_WINDOW_MS", 10 * 60_000),
  reminderHorizonMs: int("REMINDER_HORIZON_MS", 8 * 24 * 60 * 60_000),

  /* 同步 */
  checkDefaultLimit: int("CHECK_DEFAULT_LIMIT", 5000),
  trashRetentionDays: int("TRASH_RETENTION_DAYS", 30),

  /* 管理后台：为空时 /admin 与 /api/admin 全部关闭 */
  adminToken: process.env.ADMIN_TOKEN || "",

  /* AI：首次启动没有数据库 Provider 时用环境变量引导建一个；API Key 会加密入库 */
  aiBaseUrl: process.env.AI_BASE_URL || "https://token.sensenova.cn/v1",
  aiApiKey: process.env.AI_API_KEY || "",
  aiModel: process.env.AI_MODEL || "deepseek-flash",
  aiProviderName: process.env.AI_PROVIDER_NAME || "默认 AI",
  aiTimeoutMs: int("AI_TIMEOUT_MS", 60_000),
  aiMaxActions: int("AI_MAX_ACTIONS", 12),
  aiMaxTokens: int("AI_MAX_TOKENS", 1200),

  logLevel: process.env.LOG_LEVEL || "info",
  version: "0.1.0",
};

export const paths = {
  db: path.join(config.dataDir, "onefordone.db"),
  attachments: path.join(config.dataDir, "attachments"),
};
