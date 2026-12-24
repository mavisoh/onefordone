import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.mjs";

/*
 * 服务端小秘密（目前是 AI Provider 的 API Key）的静态加密。
 * - 优先使用环境变量 AI_SECRET_KEY（任意长字符串，SHA-256 派生 32 字节）
 * - 否则在数据目录生成 secret.key（0600），首次启动自动创建
 * - AES-256-GCM；数据库里只存 enc:v1:<iv>:<tag>:<ciphertext>
 */
let cachedKey = null;
let secretDir = "";

export function configureSecrets(dataDir) {
  secretDir = dataDir || "";
  cachedKey = null;
}

function loadKey(dataDir = secretDir || config.dataDir) {
  if (cachedKey) return cachedKey;
  const env = process.env.AI_SECRET_KEY || "";
  if (env) {
    cachedKey = crypto.createHash("sha256").update(env).digest();
    return cachedKey;
  }
  const file = path.join(dataDir, "secret.key");
  try {
    const raw = fs.readFileSync(file);
    if (raw.length === 32) {
      cachedKey = raw;
      return cachedKey;
    }
  } catch {
    /* 首次启动：创建 */
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const key = crypto.randomBytes(32);
  fs.writeFileSync(file, key, { mode: 0o600 });
  cachedKey = key;
  return key;
}

export function resetSecretCache() {
  cachedKey = null;
}

export function encryptSecret(value) {
  const text = String(value ?? "");
  if (!text) return "";
  const key = loadKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
}

export function decryptSecret(value) {
  const raw = String(value || "");
  if (!raw) return "";
  if (!raw.startsWith("enc:v1:")) return raw; /* 兼容手工写入的明文，后续保存会自动加密 */
  const parts = raw.split(":");
  if (parts.length !== 5) throw new Error("API Key 密文格式不正确");
  const iv = Buffer.from(parts[2], "base64");
  const tag = Buffer.from(parts[3], "base64");
  const data = Buffer.from(parts[4], "base64");
  const key = loadKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export function maskSecret(value, head = 4, tail = 4) {
  const s = String(value || "");
  if (!s) return "";
  if (s.length <= head + tail) return "•".repeat(Math.max(4, s.length));
  return `${s.slice(0, head)}${"•".repeat(Math.min(16, Math.max(4, s.length - head - tail)))}${s.slice(-tail)}`;
}
