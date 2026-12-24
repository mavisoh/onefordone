import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createServer } from "../src/server.mjs";

export const PASSWORD = "secret123";

export async function startTestServer(options = {}) {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), "onefordone-test-"));
  const app = await createServer({
    dataDir,
    host: "127.0.0.1",
    port: 0,
    startScheduler: false,
    logger: false,
    ...options,
  });
  const client = createClient(app.url);
  return {
    app,
    client,
    dataDir,
    wsUrl: (token, extra = "") =>
      `${app.url.replace(/^http/, "ws")}/pc?token=${encodeURIComponent(token)}${extra ? `&${extra}` : ""}`,
    async close() {
      await app.close();
      await rm(dataDir, { recursive: true, force: true }).catch(() => {});
    },
  };
}

export function createClient(baseUrl) {
  return async function request(method, pathname, { body, token, headers = {}, raw = null } = {}) {
    const h = { ...headers };
    let payload;
    if (raw !== null && raw !== undefined) {
      payload = raw;
    } else if (body !== undefined) {
      h["content-type"] = h["content-type"] || "application/json";
      payload = JSON.stringify(body);
    }
    if (token) h.authorization = `Bearer ${token}`;
    const res = await fetch(baseUrl + pathname, { method, headers: h, body: payload });
    const buffer = Buffer.from(await res.arrayBuffer());
    const ct = res.headers.get("content-type") || "";
    let data;
    if (ct.includes("application/json")) {
      try {
        data = JSON.parse(buffer.toString("utf8"));
      } catch {
        data = null;
      }
    } else {
      data = buffer;
    }
    return { status: res.status, headers: res.headers, data, buffer };
  };
}

let seq = 0;
export async function signup(client, prefix = "user", extra = {}) {
  seq += 1;
  const username = `${prefix}_${Date.now().toString(36)}_${seq}`;
  const body = {
    username,
    password: PASSWORD,
    email: `${username}@example.com`,
    deviceId: `device_${seq}`,
    platform: "test",
    ...extra,
  };
  const res = await client("POST", "/api/v2/user/signup", { body });
  if (res.status !== 200) {
    throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.data)}`);
  }
  return { username, password: PASSWORD, ...res.data };
}

export function waitForMessage(ws, predicate = () => true, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.removeEventListener("message", onMessage);
      reject(new Error("websocket message timeout"));
    }, timeoutMs);
    const onMessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!predicate(msg)) return;
      clearTimeout(timer);
      ws.removeEventListener("message", onMessage);
      resolve(msg);
    };
    ws.addEventListener("message", onMessage);
  });
}

export function openWebSocket(url, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        /* noop */
      }
      reject(new Error("websocket connect timeout"));
    }, timeoutMs);
    ws.addEventListener("open", () => {
      clearTimeout(timer);
      resolve(ws);
    });
    ws.addEventListener("error", (event) => {
      clearTimeout(timer);
      reject(new Error(`websocket error: ${event?.message || "unknown"}`));
    });
  });
}

export function todayString(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function localDayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
