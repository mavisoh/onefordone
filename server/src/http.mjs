import { config } from "./config.mjs";
import { HttpError, badRequest } from "./util.mjs";

export function clientIp(req) {
  const fwd = req.headers?.["x-forwarded-for"];
  if (fwd && config.trustProxy) return String(fwd).split(",")[0].trim();
  return req.socket?.remoteAddress || req.ip || "";
}

export function readBodyBuffer(req, maxBytes = config.maxBodyBytes) {
  if (req.rawBody) return Promise.resolve(Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from(req.rawBody));
  if (req.bodyParsedByFastify) {
    const body = req.body;
    if (Buffer.isBuffer(body)) return Promise.resolve(body);
    if (body == null) return Promise.resolve(Buffer.alloc(0));
    return Promise.resolve(Buffer.from(typeof body === "string" ? body : JSON.stringify(body)));
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    const fail = (err) => {
      if (done) return;
      done = true;
      /* 不销毁 socket，让 4xx 响应能正常写回；剩余字节直接丢弃 */
      req.removeAllListeners("data");
      req.on("error", () => {});
      req.resume();
      reject(err);
    };
    req.on("data", (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > maxBytes) {
        fail(new HttpError(413, "payload_too_large", `请求体超过 ${Math.round(maxBytes / 1024 / 1024)}MB`));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (done) return;
      done = true;
      resolve(Buffer.concat(chunks));
    });
    req.on("error", (err) => fail(err));
    req.on("aborted", () => fail(badRequest("请求已中止")));
  });
}

export async function readJson(req, { maxBytes = config.maxBodyBytes } = {}) {
  if (req.bodyParsedByFastify) return req.body == null ? {} : req.body;
  const buf = await readBodyBuffer(req, maxBytes);
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString("utf8"));
  } catch {
    throw badRequest("请求体不是合法 JSON");
  }
}

function compile(pattern) {
  const parts = pattern.split("/").filter(Boolean);
  return {
    parts,
    match(pathname) {
      const segs = pathname.split("/").filter(Boolean);
      if (segs.length !== parts.length) return null;
      const params = {};
      for (let i = 0; i < parts.length; i += 1) {
        const p = parts[i];
        if (p.startsWith(":")) {
          params[p.slice(1)] = decodeURIComponent(segs[i]);
        } else if (p !== segs[i]) {
          return null;
        }
      }
      return params;
    },
  };
}

/* 路由表：各 routes/*.mjs 只描述路径与处理函数，
   HTTP 服务器（Fastify）在 fastify.mjs 中统一挂载。 */
export class Router {
  constructor() {
    this.routes = [];
  }

  add(method, path, handler, options = {}) {
    const compiled = compile(path);
    this.routes.push({
      method: method.toUpperCase(),
      path,
      compiled,
      handler,
      public: !!options.public,
      optionalAuth: !!options.optionalAuth,
    });
    return this;
  }

  get(path, handler, opts) {
    return this.add("GET", path, handler, opts);
  }

  post(path, handler, opts) {
    return this.add("POST", path, handler, opts);
  }

  put(path, handler, opts) {
    return this.add("PUT", path, handler, opts);
  }

  patch(path, handler, opts) {
    return this.add("PATCH", path, handler, opts);
  }

  delete(path, handler, opts) {
    return this.add("DELETE", path, handler, opts);
  }

  match(method, pathname) {
    for (const route of this.routes) {
      const params = route.compiled.match(pathname);
      if (!params) continue;
      if (route.method === method) return { route, params };
    }
    return { route: null, params: null };
  }
}

export const response = (body, status = 200, headers = {}) => ({ __response: true, status, body, headers });
