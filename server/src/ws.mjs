import { WebSocket, WebSocketServer } from "ws";
import { authenticate } from "./auth.mjs";
import { currentSeq } from "./db.mjs";
import { log } from "./util.mjs";

const MAX_MESSAGE_BYTES = 2 * 1024 * 1024;
const HEARTBEAT_MS = 30_000;
const WS_PATHS = new Set(["/pc", "/ws", "/api/v3/ws"]);

export class WsHub {
  constructor() {
    this.clients = new Map(); // userId -> Set<client>
    this.heartbeat = null;
  }

  add(userId, client) {
    if (!this.clients.has(userId)) this.clients.set(userId, new Set());
    this.clients.get(userId).add(client);
  }

  remove(userId, client) {
    const set = this.clients.get(userId);
    if (!set) return;
    set.delete(client);
    if (!set.size) this.clients.delete(userId);
  }

  broadcast(userId, message, { exceptDeviceId = null } = {}) {
    const set = this.clients.get(userId);
    if (!set || !set.size) return 0;
    const text = typeof message === "string" ? message : JSON.stringify(message);
    let sent = 0;
    for (const client of set) {
      if (exceptDeviceId && client.deviceId === exceptDeviceId) continue;
      if (client.closed || client.ws.readyState !== WebSocket.OPEN) continue;
      client.ws.send(text, (err) => {
        if (err) this.drop(client);
      });
      sent += 1;
    }
    return sent;
  }

  broadcastSync(userId, changes, checkPoint, originDeviceId) {
    const compact = (changes || []).slice(0, 500).map((c) => ({ type: c.type, id: c.id, op: c.op }));
    return this.broadcast(userId, {
      type: "sync",
      checkPoint,
      changes: compact,
      truncated: (changes || []).length > compact.length,
      serverTime: Date.now(),
    });
  }

  broadcastReminder(userId, reminder) {
    return this.broadcast(userId, { type: "reminder", reminder, serverTime: Date.now() });
  }

  drop(client, { terminate = false } = {}) {
    if (client.closed) return;
    client.closed = true;
    this.remove(client.userId, client);
    try {
      if (terminate) client.ws.terminate();
      else client.ws.close(1000, "");
    } catch {
      /* already closed */
    }
  }

  startHeartbeat() {
    if (this.heartbeat) return;
    this.heartbeat = setInterval(() => {
      for (const set of this.clients.values()) {
        for (const client of set) {
          if (client.closed || client.ws.readyState !== WebSocket.OPEN) {
            this.remove(client.userId, client);
            continue;
          }
          if (client.alive === false) {
            this.drop(client, { terminate: true });
            continue;
          }
          client.alive = false;
          try {
            client.ws.ping();
          } catch {
            this.drop(client, { terminate: true });
          }
        }
      }
    }, HEARTBEAT_MS);
    this.heartbeat.unref?.();
  }

  stop() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    for (const set of this.clients.values()) {
      for (const client of set) {
        try {
          client.ws.close(1001, "server shutdown");
        } catch {
          /* noop */
        }
      }
    }
    this.clients.clear();
  }
}

export function attachWebSocket(server, { db, store, hub = new WsHub() } = {}) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
    perMessageDeflate: false,
  });

  const onUpgrade = (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch {
      socket.destroy();
      return;
    }
    if (!WS_PATHS.has(url.pathname)) {
      socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    if (String(req.headers.upgrade || "").toLowerCase() !== "websocket" || !req.headers["sec-websocket-key"]) {
      socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    const user = authenticate(db, { headers: {}, url: req.url });
    if (!user) {
      socket.write(
        "HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Type: application/json\r\n\r\n{\"error\":\"unauthorized\"}",
      );
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req, user);
    });
  };

  server.on("upgrade", onUpgrade);

  wss.on("connection", (ws, req, user) => {
    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch {
      ws.close(1008, "bad request");
      return;
    }
    const client = {
      ws,
      userId: user.id,
      deviceId: url.searchParams.get("deviceId") || "",
      device: url.searchParams.get("device") || "",
      platform: url.searchParams.get("platform") || "",
      alive: true,
      closed: false,
    };
    hub.add(user.id, client);
    hub.startHeartbeat();
    log("debug", `ws connected user=${user.id} device=${client.deviceId} total=${hub.clients.get(user.id).size}`);

    const send = (obj) => {
      if (client.closed || ws.readyState !== WebSocket.OPEN) return;
      try {
        ws.send(JSON.stringify(obj));
      } catch {
        hub.drop(client);
      }
    };

    send({ type: "hello", userId: user.id, checkPoint: currentSeq(db, user.id), serverTime: Date.now() });

    ws.on("message", (data, isBinary) => {
      client.alive = true;
      if (isBinary) return;
      let msg;
      try {
        msg = JSON.parse(data.toString("utf8"));
      } catch {
        send({ type: "error", code: "bad_message", message: "消息不是合法 JSON" });
        return;
      }
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "ping") {
        send({ type: "pong", serverTime: Date.now() });
      } else if (msg.type === "check" && store) {
        try {
          const check = store.check(user.id, Math.max(0, Number(msg.lastVersion) || 0), {
            limit: Math.min(5000, Number(msg.limit) || 5000),
          });
          send({ type: "check", data: check });
        } catch (err) {
          send({ type: "error", code: err.code || "check_failed", message: err.message });
        }
      } else if (msg.type === "subscribe") {
        send({ type: "subscribed", serverTime: Date.now() });
      }
    });

    ws.on("pong", () => {
      client.alive = true;
    });
    ws.on("close", () => {
      client.closed = true;
      hub.remove(user.id, client);
    });
    ws.on("error", () => {
      client.closed = true;
      hub.remove(user.id, client);
    });
  });

  return {
    hub,
    wss,
    close() {
      server.off("upgrade", onUpgrade);
      hub.stop();
      try {
        wss.close();
      } catch {
        /* noop */
      }
    },
  };
}
