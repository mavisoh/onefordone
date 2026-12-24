/* =====================================================================
   cloud.js — 账号与云端同步层
   ---------------------------------------------------------------------
   本地优先：界面和 store.js 仍然先写 localStorage，云端层在后台把
   domain 数据映射成服务端实体并推送。没有登录时所有逻辑自动跳过，
   原有离线行为和 UI 回归不受影响。

   同步协议：
     GET  /api/v3/batch/check/{point}?lastVersion=seq
     POST /api/v2/batch                 { changes: [{type,op,id,data,etag}] }
     WS   /pc?token=...&deviceId=...
   ===================================================================== */
(function () {
  const Store = window.Store;
  if (!Store) return;

  const CFG_KEY = "onefordone.cloud.v1";
  const KNOWN_KEY = "onefordone.cloud.known.v1";
  const DEVICE_KEY = "onefordone.device.v1";
  /* 旧版 Dida 存储键，改名后只读迁移，勿删 */
  const LEGACY_KEYS = { [CFG_KEY]: "dida.cloud.v1", [KNOWN_KEY]: "dida.cloud.known.v1", [DEVICE_KEY]: "dida.device.v1" };
  const readKey = (k) => localStorage.getItem(k) ?? localStorage.getItem(LEGACY_KEYS[k]);
  const DEFAULT_SERVER = "http://127.0.0.1:8787";
  const MAPPED_TYPES = new Set([
    "project", "projectGroup", "task", "habit", "habitSection",
    "countdown", "filter", "template", "matrix", "pomodoro", "settings",
  ]);
  const SERVER_META = new Set(["etag", "seq", "modifiedTime", "deleted", "deletedForever", "_seq"]);
  const PUSH_CHUNK = 60;

  let cfg = loadConfig();
  let known = loadKnown();
  let ui = {};
  let attached = false;
  let applying = false;
  let syncing = false;
  let syncAgain = false;
  let pushTimer = null;
  let retryTimer = null;
  let ws = null;
  let wsWanted = false;
  let wsRetry = 0;
  let wsTimer = null;
  let heartbeatTimer = null;
  let online = typeof navigator === "undefined" ? true : navigator.onLine !== false;
  let lastError = "";
  let lastSyncAt = 0;
  let lastReminderPullAt = 0;
  let toastOnce = Object.create(null);
  let pendingRender = false;

  const deviceId = ensureDeviceId();

  /* ------------------------------ 基础工具 ------------------------------ */
  function loadConfig() {
    let saved = {};
    try {
      saved = JSON.parse(readKey(CFG_KEY) || "{}") || {};
    } catch {
      saved = {};
    }
    return {
      server: normalizeServer(saved.server || DEFAULT_SERVER),
      token: String(saved.token || ""),
      userId: String(saved.userId || ""),
      username: String(saved.username || ""),
      displayName: String(saved.displayName || ""),
      email: String(saved.email || ""),
      inboxId: String(saved.inboxId || ""),
      lastVersion: Number(saved.lastVersion) || 0,
      checkPoint: Number(saved.checkPoint) || 0,
      reminderSince: Number(saved.reminderSince) || 0,
      initialized: !!saved.initialized,
    };
  }

  function saveConfig() {
    try {
      localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
    } catch {
      /* 配额满时保持内存状态 */
    }
  }

  function loadKnown() {
    try {
      const raw = JSON.parse(readKey(KNOWN_KEY) || "{}");
      return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    } catch {
      return {};
    }
  }

  function saveKnown() {
    try {
      localStorage.setItem(KNOWN_KEY, JSON.stringify(known));
    } catch {
      /* 大账号可能超过 localStorage 配额，内存里仍然可用 */
    }
  }

  function ensureDeviceId() {
    try {
      let id = readKey(DEVICE_KEY);
      if (!id) {
        id = "pc_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem(DEVICE_KEY, id);
      }
      return id;
    } catch {
      return "pc_" + Math.random().toString(36).slice(2);
    }
  }

  function normalizeServer(raw) {
    let s = String(raw || "").trim();
    if (!s) return DEFAULT_SERVER;
    if (!/^https?:\/\//i.test(s)) s = "http://" + s;
    return s.replace(/\/+$/, "");
  }

  function serverUrl(path) {
    return cfg.server + (path.startsWith("/") ? path : "/" + path);
  }

  function wsUrl() {
    const base = cfg.server.replace(/^http/i, "ws");
    return `${base}/pc?token=${encodeURIComponent(cfg.token)}&deviceId=${encodeURIComponent(deviceId)}&platform=windows`;
  }

  function hashString(text) {
    let h = 0x811c9dc5;
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16);
  }

  function stable(value) {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
    return "{" + Object.keys(value).sort()
      .filter((k) => value[k] !== undefined)
      .map((k) => JSON.stringify(k) + ":" + stable(value[k]))
      .join(",") + "}";
  }

  function entityHash(data) {
    return hashString(stable(data));
  }

  /* 服务端维护的元数据不能进入客户端实体，否则 modifiedTime 每次更新都会
     让 hash 变化，形成“推送 → 拉回 → 再推送”的死循环。 */
  function stripServerMeta(obj) {
    const out = { ...(obj || {}) };
    for (const key of SERVER_META) delete out[key];
    return out;
  }

  function isActive() {
    return !!cfg.token && !!cfg.userId;
  }

  function isOnline() {
    return online && (typeof navigator === "undefined" || navigator.onLine !== false);
  }

  function isMapped(type) {
    return MAPPED_TYPES.has(type);
  }

  function status() {
    return {
      active: isActive(),
      online: isOnline(),
      syncing,
      initialized: cfg.initialized,
      server: cfg.server,
      username: cfg.username,
      displayName: cfg.displayName || cfg.username,
      email: cfg.email,
      userId: cfg.userId,
      checkPoint: cfg.checkPoint,
      lastVersion: cfg.lastVersion,
      lastSyncAt,
      lastError,
      ws: !!ws,
      deviceId,
    };
  }

  function notifyStatus() {
    try {
      if (ui.onStatus) ui.onStatus(status());
    } catch {
      /* UI 不能影响同步 */
    }
  }

  function rerender() {
    if (!ui.render) return;
    const el = document.activeElement;
    const typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    if (typing) {
      pendingRender = true;
      return;
    }
    pendingRender = false;
    try {
      ui.render();
    } catch (e) {
      /* 渲染失败留给页面自己的错误计数 */
    }
  }

  function flushRender() {
    if (!pendingRender) return;
    const el = document.activeElement;
    if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
    pendingRender = false;
    try { ui.render && ui.render(); } catch { /* noop */ }
  }

  function toastOnceMessage(key, message, bad = false) {
    if (toastOnce[key]) return;
    toastOnce[key] = 1;
    setTimeout(() => { delete toastOnce[key]; }, 8000);
    if (ui.toast) ui.toast(message);
  }

  /* ------------------------------ HTTP ------------------------------ */
  class CloudError extends Error {
    constructor(status, code, message, details) {
      super(message || code || "网络错误");
      this.status = status;
      this.code = code;
      this.details = details;
    }
  }

  async function api(path, opts = {}) {
    const method = opts.method || "GET";
    const headers = { ...(opts.headers || {}) };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    else if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`;
    headers["X-Device-Id"] = deviceId;
    headers["X-Platform"] = "windows";
    headers["X-Device-Name"] = "OneForDone";
    let body = opts.body;
    if (body !== undefined && body !== null && !(body instanceof Blob) && !(body instanceof ArrayBuffer) && !(body instanceof Uint8Array)) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(serverUrl(path), { method, headers, body });
    } catch (err) {
      online = false;
      notifyStatus();
      throw new CloudError(0, "network", "无法连接服务器，请检查网络和服务器地址");
    }
    online = true;
    let data = null;
    const ct = res.headers.get("content-type") || "";
    try {
      data = ct.includes("application/json") ? await res.json() : await res.text();
    } catch {
      data = null;
    }
    if (!res.ok) {
      const code = (data && (data.code || data.error)) || "http_error";
      const message = (data && (data.message || data.error)) || `服务器返回 ${res.status}`;
      if (res.status === 401 && opts.token !== undefined) {
        /* 登录接口自己处理密码错误，不在这里清 token */
      } else if (res.status === 401 && !opts.keepToken) {
        clearSession({ silent: true });
      }
      throw new CloudError(res.status, code, message, data && data.details);
    }
    return data;
  }

  /* ------------------------------ 映射：客户端 -> 服务端 ------------------------------ */
  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function dateTimeParts(value) {
    if (value == null || value === "") return { date: null, time: null };
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return { date: value, time: null };
    }
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return { date: null, time: null };
    return {
      date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
      time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}`,
    };
  }

  function serverDue(task) {
    if (!task.due) return null;
    if (task.dueTime && !task.isAllDay) return `${task.due}T${task.dueTime}:00`;
    return task.due;
  }

  function serverReminder(task) {
    const m = task.remindOffset;
    if (m == null || m === "" || !Number.isFinite(Number(m))) return [];
    return [`TRIGGER:-PT${Math.max(0, Number(m))}M`];
  }

  function parseTriggerOffset(value) {
    const s = String(value || "");
    if (!/^TRIGGER:/i.test(s)) return null;
    const m = /^TRIGGER:-P(?:(\d+)D)?(?:T)?(?:(\d+)H)?(?:(\d+)M)?/i.exec(s);
    if (!m) return null;
    const days = Number(m[1] || 0);
    const hours = Number(m[2] || 0);
    const mins = Number(m[3] || 0);
    return days * 1440 + hours * 60 + mins;
  }

  function repeatFlag(task) {
    if (!task.repeatRule) return "";
    try {
      return Store.rruleOf(task.repeatRule) || "";
    } catch {
      return "";
    }
  }

  function cleanAttachment(a) {
    if (!a) return null;
    return {
      id: a.serverId || a.id,
      serverId: a.serverId || null,
      name: a.name || a.fileName || "附件",
      fileName: a.fileName || a.name || "附件",
      size: Number(a.size) || 0,
      type: a.type || a.contentType || "",
      contentType: a.contentType || a.type || "",
      kind: a.kind || "file",
      createdTime: a.createdTime || a.at || 0,
      url: a.url || null,
    };
  }

  function taskToServer(t) {
    const data = { ...t };
    delete data.etag;
    delete data._cloud;
    data.id = t.id;
    data.projectId = !t.listId || t.listId === "inbox" ? cfg.inboxId || "inbox" : t.listId;
    data.parentId = t.parentId || null;
    data.title = t.title || "";
    data.content = t.note != null ? t.note : t.content || "";
    data.desc = t.desc != null ? t.desc : "";
    data.priority = Number(t.priority) || 0;
    data.status = t.completed ? 2 : 0;
    data.completedTime = t.doneAt ? new Date(t.doneAt).toISOString() : null;
    data.dueDate = serverDue(t);
    data.isAllDay = !!(t.isAllDay || !t.dueTime);
    data.tags = Array.isArray(t.tags) ? t.tags : [];
    data.repeatFlag = repeatFlag(t);
    data.repeatFirstDate = t.repeatFirstDate || t.due || null;
    data.reminder = serverReminder(t);
    data.sortOrder = Number(t.order) || 0;
    data.columnId = t.columnId || null;
    data.tags = Array.isArray(t.tags) ? t.tags : [];
    data.attachments = (t.attachments || []).map(cleanAttachment).filter(Boolean);
    data.subtasks = Array.isArray(t.subtasks) ? t.subtasks : [];
    data.comments = Array.isArray(t.comments) ? t.comments : [];
    data.activity = Array.isArray(t.activity) ? t.activity : [];
    data.createdTime = Number(t.createdAt) || Date.now();
    /* 保留客户端字段，服务端原样存储；另一个端拉取时能恢复同样的界面状态 */
    data.listId = t.listId || "inbox";
    data.due = t.due || null;
    data.dueTime = t.dueTime || null;
    data.doneAt = t.doneAt || null;
    data.createdAt = Number(t.createdAt) || data.createdTime;
    data.repeatRule = t.repeatRule || null;
    data.remindOffset = t.remindOffset == null ? null : Number(t.remindOffset);
    data.remindersFired = Array.isArray(t.remindersFired) ? t.remindersFired : [];
    data.pinned = !!t.pinned;
    return data;
  }

  function listToServer(l) {
    return {
      ...l,
      id: l.id,
      name: l.name || "未命名清单",
      color: l.color || "#4772FA",
      groupId: l.groupId || null,
      closed: !!l.archived,
      archived: !!l.archived,
      sortOrder: Number(l.order) || 0,
      icon: l.icon || "list",
      columns: Array.isArray(l.columns) ? l.columns : [],
    };
  }

  function groupToServer(g) {
    return {
      ...g,
      id: g.id,
      name: g.name || "未命名分组",
      sortOrder: Number(g.order) || 0,
      collapsed: !!g.collapsed,
    };
  }

  function habitToServer(h) {
    return {
      ...h,
      id: h.id,
      name: h.name || "习惯",
      icon: h.icon || "✅",
      color: h.color || "#4772FA",
      sectionId: h.sectionId || null,
      archived: !!h.archived,
      type: h.type || "boolean",
      goal: Number(h.goal) || 7,
      target: Number(h.target) || 1,
      unit: h.unit || "次",
      sortOrder: Number(h.sortOrder) || 0,
      createdTime: h.createdAt ? new Date(`${h.createdAt}T00:00:00`).getTime() : Date.now(),
      log: Array.isArray(h.log) ? h.log : [],
      logs: h.logs && typeof h.logs === "object" ? h.logs : {},
      notes: h.notes && typeof h.notes === "object" ? h.notes : {},
      scores: h.scores && typeof h.scores === "object" ? h.scores : {},
    };
  }

  function sectionToServer(s) {
    return { ...s, id: s.id, name: s.name || "未命名分组", sortOrder: Number(s.sortOrder) || 0, open: !!s.open };
  }

  function countdownToServer(c) {
    return {
      ...c,
      id: c.id,
      name: c.name || "倒数日",
      date: c.date,
      repeat: c.repeat || "",
      color: c.color || "#4772FA",
      sortOrder: Number(c.sortOrder) || 0,
    };
  }

  function filterToServer(f) {
    const rules = Array.isArray(f.rules) ? f.rules : [];
    return {
      ...f,
      id: f.id,
      name: f.name || "未命名过滤器",
      color: f.color || "#4772FA",
      match: f.match || "all",
      rules,
      rule: typeof f.rule === "string" ? f.rule : JSON.stringify({ match: f.match || "all", rules }),
    };
  }

  function templateToServer(t) {
    return {
      ...t,
      id: t.id,
      name: t.name || "未命名模板",
      content: t.note != null ? t.note : t.content || "",
      note: t.note || "",
    };
  }

  function matrixToServer(p, index) {
    return { ...p, id: p.id, name: p.name || "", quads: Array.isArray(p.quads) ? p.quads : [], sortOrder: index * 1000 };
  }

  function focusEntryToServer(e) {
    if (!e || !e.date || !e.start || !e.end) return null;
    const start = new Date(`${e.date}T${e.start}:00`);
    let end = new Date(`${e.date}T${e.end}:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    if (end <= start) end = new Date(end.getTime() + 24 * 60 * 60_000);
    const minutes = Math.max(0, Number(e.minutes) || Math.round((end - start) / 60_000));
    return {
      id: e.id,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      pauseDuration: 0,
      focusDuration: minutes * 60,
      note: e.note || "",
      taskSid: e.taskId || "",
      mode: e.mode || "countdown",
      type: "Focus",
      date: e.date,
      start: e.start,
      end: e.end,
      minutes,
    };
  }

  function settingsToServer() {
    const s = Store.state;
    const settings = { ...(s.settings || {}) };
    delete settings.widgets;
    delete settings.lockPin;
    delete settings.id;
    delete settings.createdTime;
    delete settings.modifiedTime;
    return {
      ...settings,
      id: "settings",
      tags: Array.isArray(s.tags) ? s.tags : [],
      calendars: (s.calendars || []).map((c) => {
        const { events, updatedAt, error, ...meta } = c;
        return meta;
      }),
      calArchived: Array.isArray(s.calArchived) ? s.calArchived : [],
      calHidden: Array.isArray(s.calHidden) ? s.calHidden : [],
      matrixActiveId: (s.matrix && s.matrix.activeId) || "",
      clientVersion: 3,
    };
  }

  function buildEntities() {
    const s = Store.state;
    const map = new Map();
    const put = (type, id, data) => {
      if (!id) return;
      map.set(`${type}:${id}`, { type, id: String(id), data: stripServerMeta(data) });
    };
    for (const l of s.lists || []) {
      if (l.id === "inbox" || l.id === cfg.inboxId) continue;
      put("project", l.id, listToServer(l));
    }
    for (const g of s.groups || []) put("projectGroup", g.id, groupToServer(g));
    for (const t of s.tasks || []) put("task", t.id, taskToServer(t));
    for (const h of s.habits || []) put("habit", h.id, habitToServer(h));
    for (const sec of s.habitSections || []) put("habitSection", sec.id, sectionToServer(sec));
    for (const c of s.countdowns || []) put("countdown", c.id, countdownToServer(c));
    for (const f of s.filters || []) put("filter", f.id, filterToServer(f));
    for (const t of s.templates || []) put("template", t.id, templateToServer(t));
    for (const [i, p] of ((s.matrix && s.matrix.profiles) || []).entries()) put("matrix", p.id, matrixToServer(p, i));
    for (const e of ((s.focus && s.focus.log) || [])) {
      const data = focusEntryToServer(e);
      if (data) put("pomodoro", e.id, data);
    }
    put("settings", "settings", settingsToServer());
    return map;
  }

  /* ------------------------------ 映射：服务端 -> 客户端 ------------------------------ */
  function fromServerTask(data) {
    if (!data || !data.id) return null;
    const dueInfo = dateTimeParts(data.dueDate);
    const due = data.due || dueInfo.date;
    let dueTime = data.dueTime || dueInfo.time;
    if (data.isAllDay && !data.dueTime) dueTime = null;
    let completedTime = data.completedTime || data.doneAt || null;
    if (typeof completedTime === "string") {
      const ms = Date.parse(completedTime);
      completedTime = Number.isNaN(ms) ? null : ms;
    }
    let repeat = data.repeatRule && typeof data.repeatRule === "object" ? data.repeatRule : null;
    if (!repeat && data.repeatFlag) {
      try { repeat = Store.ruleOfRRule(data.repeatFlag); } catch { repeat = null; }
    }
    let remindOffset = data.remindOffset;
    if (remindOffset == null && Array.isArray(data.reminder)) {
      for (const r of data.reminder) {
        const off = parseTriggerOffset(r);
        if (off != null) { remindOffset = off; break; }
      }
    }
    const attachments = (data.attachments || []).map((a) => ({
      ...a,
      id: a.id || a.serverId,
      serverId: a.serverId || a.id || null,
      name: a.name || a.fileName || "附件",
      type: a.type || a.contentType || "",
      size: Number(a.size) || 0,
      data: a.data || "",
    })).filter((a) => a.id || a.serverId);
    return {
      ...data,
      id: data.id,
      title: data.title || "",
      listId: data.projectId === cfg.inboxId ? "inbox" : (data.listId || data.projectId || "inbox"),
      note: data.note != null ? data.note : (data.content || ""),
      due: due || null,
      dueTime: dueTime || null,
      isAllDay: data.isAllDay != null ? !!data.isAllDay : !dueTime,
      priority: Number(data.priority) || 0,
      completed: data.status === 2 || !!data.completed,
      doneAt: completedTime,
      createdAt: Number(data.createdTime || data.createdAt) || Date.now(),
      repeatRule: repeat,
      remindOffset: remindOffset == null ? null : Number(remindOffset),
      remindersFired: Array.isArray(data.remindersFired) ? data.remindersFired : [],
      attachments,
      subtasks: Array.isArray(data.subtasks) ? data.subtasks : [],
      comments: Array.isArray(data.comments) ? data.comments : [],
      activity: Array.isArray(data.activity) ? data.activity : [],
      columnId: data.columnId || null,
      pinned: !!data.pinned,
      order: Number(data.sortOrder != null ? data.sortOrder : data.order) || 0,
      tags: Array.isArray(data.tags) ? data.tags : [],
    };
  }

  function fromServerList(data) {
    if (!data || !data.id) return null;
    return {
      ...data,
      id: data.id === cfg.inboxId ? "inbox" : data.id,
      name: data.name || "未命名清单",
      color: data.color || "#4772FA",
      icon: data.icon || "list",
      order: Number(data.sortOrder != null ? data.sortOrder : data.order) || 0,
      groupId: data.groupId || null,
      archived: !!(data.archived || data.closed),
      columns: Array.isArray(data.columns) ? data.columns : [],
    };
  }

  function fromServerGroup(data) {
    return {
      ...data,
      id: data.id,
      name: data.name || "未命名分组",
      order: Number(data.sortOrder != null ? data.sortOrder : data.order) || 0,
      collapsed: !!data.collapsed,
    };
  }

  function fromServerHabit(data) {
    return {
      ...data,
      id: data.id,
      name: data.name || "习惯",
      icon: data.icon || "✅",
      color: data.color || "#4772FA",
      goal: Number(data.goal) || 7,
      target: Number(data.target) || 1,
      unit: data.unit || "次",
      type: data.type || "boolean",
      sectionId: data.sectionId || null,
      archived: !!data.archived,
      sortOrder: Number(data.sortOrder) || 0,
      createdAt: data.createdAt || (data.createdTime ? Store.dateKey(new Date(data.createdTime)) : Store.today()),
      log: Array.isArray(data.log) ? [...new Set(data.log)].sort() : [],
      logs: data.logs && typeof data.logs === "object" ? data.logs : {},
      notes: data.notes && typeof data.notes === "object" ? data.notes : {},
      scores: data.scores && typeof data.scores === "object" ? data.scores : {},
    };
  }

  function fromServerSection(data) {
    return {
      ...data,
      id: data.id,
      name: data.name || "未命名分组",
      sortOrder: Number(data.sortOrder) || 0,
      open: data.open !== false,
    };
  }

  function fromServerCountdown(data) {
    return {
      ...data,
      id: data.id,
      name: data.name || "倒数日",
      date: typeof data.date === "string" ? data.date.slice(0, 10) : (data.date ? Store.dateKey(new Date(data.date)) : ""),
      repeat: data.repeat || "",
      color: data.color || "#4772FA",
      sortOrder: Number(data.sortOrder) || 0,
    };
  }

  function fromServerFilter(data) {
    let rules = Array.isArray(data.rules) ? data.rules : [];
    let match = data.match || "all";
    if (!rules.length && typeof data.rule === "string") {
      try {
        const parsed = JSON.parse(data.rule);
        if (Array.isArray(parsed)) rules = parsed;
        else if (parsed && Array.isArray(parsed.rules)) { rules = parsed.rules; match = parsed.match || match; }
      } catch {
        /* 旧格式规则串留给原界面 */
      }
    }
    return { ...data, id: data.id, name: data.name || "未命名过滤器", color: data.color || "#4772FA", match, rules };
  }

  function fromServerTemplate(data) {
    return {
      ...data,
      id: data.id,
      name: data.name || "未命名模板",
      note: data.note != null ? data.note : (data.content || ""),
    };
  }

  function fromServerMatrix(data, index) {
    return { ...data, id: data.id, name: data.name || "", quads: Array.isArray(data.quads) ? data.quads : [], _order: index };
  }

  function fromServerPomodoro(data) {
    const start = new Date(data.startTime);
    const end = new Date(data.endTime);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    const minutes = data.focusDuration != null
      ? Math.max(0, Math.round(Number(data.focusDuration) / 60))
      : Math.max(0, Math.round((end - start) / 60_000));
    return {
      id: data.id,
      date: data.date || Store.dateKey(start),
      start: data.start || `${pad2(start.getHours())}:${pad2(start.getMinutes())}`,
      end: data.end || `${pad2(end.getHours())}:${pad2(end.getMinutes())}`,
      minutes,
      taskId: data.taskSid || data.taskId || null,
      note: data.note || "",
      mode: data.mode || "countdown",
    };
  }

  function settingsFromServer(data) {
    const raw = { ...(data || {}) };
    delete raw.id;
    delete raw.createdTime;
    delete raw.modifiedTime;
    delete raw.seq;
    delete raw.etag;
    delete raw.deleted;
    delete raw.deletedForever;
    const tags = Array.isArray(raw.tags) ? raw.tags : null;
    const calendars = Array.isArray(raw.calendars) ? raw.calendars : null;
    const calArchived = Array.isArray(raw.calArchived) ? raw.calArchived : null;
    const calHidden = Array.isArray(raw.calHidden) ? raw.calHidden : null;
    const matrixActiveId = raw.matrixActiveId || "";
    delete raw.tags;
    delete raw.calendars;
    delete raw.calArchived;
    delete raw.calHidden;
    delete raw.matrixActiveId;
    delete raw.clientVersion;
    /* 服务端不保存的本地项：用户自己的窗口/便签布局和本机 PIN */
    delete raw.widgets;
    delete raw.lockPin;
    return { settings: raw, tags, calendars, calArchived, calHidden, matrixActiveId };
  }

  function serverEntityToClient(type, data, index = 0) {
    let value = null;
    switch (type) {
      case "project": value = fromServerList(data); break;
      case "projectGroup": value = fromServerGroup(data); break;
      case "task": value = fromServerTask(data); break;
      case "habit": value = fromServerHabit(data); break;
      case "habitSection": value = fromServerSection(data); break;
      case "countdown": value = fromServerCountdown(data); break;
      case "filter": value = fromServerFilter(data); break;
      case "template": value = fromServerTemplate(data); break;
      case "matrix": value = fromServerMatrix(data, index); break;
      case "pomodoro": value = fromServerPomodoro(data); break;
      default: return null;
    }
    return value ? stripServerMeta(value) : null;
  }

  /* ------------------------------ 从检查响应构建快照 ------------------------------ */
  function checkEntity(data) {
    const id = data && data.id;
    if (!id) return null;
    const copy = { ...data, etag: data.etag || "" };
    return copy;
  }

  function collectCheckEntities(data, into) {
    if (!data || typeof data !== "object") return;
    const put = (type, raw) => {
      const entity = checkEntity(raw);
      if (!entity) return;
      into.set(`${type}:${entity.id}`, { type, id: entity.id, data: entity, etag: entity.etag || "" });
    };
    if (Array.isArray(data.changes)) {
      for (const c of data.changes) {
        if (!c || !c.type) continue;
        if (c.op === "trash" || c.op === "deleteForever" || c.op === "delete") continue;
        put(c.type, c.entity || c.data || { id: c.id });
      }
    }
    const bean = data.syncTaskBean;
    if (bean) {
      for (const t of [...(bean.add || []), ...(bean.update || [])]) put("task", t);
    }
    const arrays = {
      projectProfiles: "project",
      projectGroups: "projectGroup",
      filters: "filter",
      columns: "column",
      matrixProfiles: "matrix",
      tags: "tag",
      habits: "habit",
      habitRecords: "habitRecord",
      habitSections: "habitSection",
      countdowns: "countdown",
      pomodoros: "pomodoro",
      templates: "template",
      comments: "comment",
      activities: "activity",
    };
    for (const [key, type] of Object.entries(arrays)) {
      if (Array.isArray(data[key])) for (const item of data[key]) put(type, item);
    }
    if (data.settings && typeof data.settings === "object") put("settings", { ...data.settings, id: "settings" });
  }

  async function fetchFullSnapshot() {
    let last = 0;
    let checkPoint = 0;
    const entities = new Map();
    for (let page = 0; page < 200; page++) {
      const data = await api(`/api/v3/batch/check/all?lastVersion=${encodeURIComponent(last)}&limit=5000`);
      collectCheckEntities(data, entities);
      checkPoint = Number(data.checkPoint) || checkPoint;
      if (data.hasMore && data.nextLastVersion != null) {
        const next = Number(data.nextLastVersion);
        if (!Number.isFinite(next) || next <= last) break;
        last = next;
        continue;
      }
      last = Number(data.checkPoint) || last;
      break;
    }
    return { entities, checkPoint: last || checkPoint };
  }

  /* ------------------------------ 快照 -> 客户端状态 ------------------------------ */
  function emptyRemote() {
    return {
      tasks: [], lists: [], groups: [], habits: [], habitSections: [], countdowns: [],
      filters: [], templates: [], matrixProfiles: [], focusLog: [],
      settings: null, tags: null, calendars: null, calArchived: null, calHidden: null,
      matrixActiveId: "",
    };
  }

  function stateFromSnapshot(entities) {
    const out = emptyRemote();
    const matrix = [];
    for (const item of entities.values()) {
      const { type, data } = item;
      if (!isMapped(type)) continue;
      if (type === "settings") {
        Object.assign(out, settingsFromServer(data));
        continue;
      }
      if (type === "matrix") {
        const m = serverEntityToClient(type, data, matrix.length);
        if (m) matrix.push(m);
        continue;
      }
      const value = serverEntityToClient(type, data);
      if (!value) continue;
      if (type === "project") out.lists.push(value);
      else if (type === "projectGroup") out.groups.push(value);
      else if (type === "task") out.tasks.push(value);
      else if (type === "habit") out.habits.push(value);
      else if (type === "habitSection") out.habitSections.push(value);
      else if (type === "countdown") out.countdowns.push(value);
      else if (type === "filter") out.filters.push(value);
      else if (type === "template") out.templates.push(value);
      else if (type === "pomodoro") out.focusLog.push(value);
    }
    out.matrixProfiles = matrix.sort((a, b) => (a._order || 0) - (b._order || 0)).map(({ _order, ...p }) => p);
    ensureInbox(out);
    out.lists.sort((a, b) => (a.order || 0) - (b.order || 0));
    out.groups.sort((a, b) => (a.order || 0) - (b.order || 0));
    out.habitSections.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    out.tasks.sort((a, b) => (a.order || 0) - (b.order || 0));
    out.focusLog.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return out;
  }

  function ensureInbox(target) {
    const lists = Array.isArray(target) ? target : target && target.lists;
    if (!lists) return null;
    let inbox = lists.find((l) => l.id === "inbox");
    if (inbox) return inbox;
    const local = (Store.state.lists || []).find((l) => l.id === "inbox");
    inbox = {
      ...(local || {}),
      id: "inbox",
      name: (local && local.name) || "收集箱",
      color: (local && local.color) || "#4772FA",
      icon: "inbox",
      order: -1,
      groupId: null,
      archived: false,
      columns: (local && local.columns) || [],
    };
    lists.unshift(inbox);
    return inbox;
  }

  function meaningful(st) {
    return {
      tasks: (st.tasks || []).length,
      habits: (st.habits || []).length,
      countdowns: (st.countdowns || []).length,
      lists: Math.max(0, (st.lists || []).length - 1),
      focus: ((st.focus && st.focus.log) || st.focusLog || []).length,
    };
  }

  function hasMeaningful(counts) {
    return counts.tasks + counts.habits + counts.countdowns + counts.lists + counts.focus > 0;
  }

  function mergeSettings(localSettings, remoteSettings) {
    const next = { ...(localSettings || {}), ...(remoteSettings || {}) };
    /* 本地设备级偏好不因为另一台设备而丢失 */
    if (localSettings && localSettings.widgets) next.widgets = localSettings.widgets;
    if (localSettings && localSettings.lockPin) next.lockPin = localSettings.lockPin;
    return next;
  }

  function mergeCalendars(local, remote) {
    const localMap = new Map((local || []).map((c) => [c.id, c]));
    const out = [];
    for (const meta of remote || []) {
      const prev = localMap.get(meta.id);
      out.push({ ...(prev || {}), ...meta, events: (prev && prev.events) || [], updatedAt: (prev && prev.updatedAt) || 0, error: (prev && prev.error) || "" });
      localMap.delete(meta.id);
    }
    for (const c of local || []) if (localMap.has(c.id)) out.push(c);
    if (!out.some((c) => c.kind === "holiday")) {
      const holiday = (local || []).find((c) => c.kind === "holiday");
      if (holiday) out.unshift(holiday);
    }
    return out;
  }

  function mergeById(local, remote, key = "id") {
    const out = [...(remote || [])];
    const seen = new Set(out.map((x) => x[key]));
    for (const item of local || []) if (!seen.has(item[key])) out.push(item);
    return out;
  }

  function mergeStates(local, remote) {
    return {
      tasks: mergeById(local.tasks, remote.tasks),
      lists: mergeById(local.lists, remote.lists),
      groups: mergeById(local.groups, remote.groups),
      habits: mergeById(local.habits, remote.habits),
      habitSections: mergeById(local.habitSections, remote.habitSections),
      countdowns: mergeById(local.countdowns, remote.countdowns),
      filters: mergeById(local.filters, remote.filters),
      templates: mergeById(local.templates, remote.templates),
      matrixProfiles: mergeById((local.matrix && local.matrix.profiles) || [], remote.matrixProfiles),
      focusLog: mergeById((local.focus && local.focus.log) || [], remote.focusLog),
      settings: mergeSettings(local.settings, remote.settings),
      tags: mergeById((local.tags || []).map((t) => ({ ...t, id: t.name })), (remote.tags || []).map((t) => ({ ...t, id: t.name })))
        .map(({ id, ...t }) => t),
      calendars: mergeCalendars(local.calendars, remote.calendars),
      calArchived: remote.calArchived != null ? remote.calArchived : local.calArchived,
      calHidden: remote.calHidden != null ? remote.calHidden : local.calHidden,
      matrixActiveId: remote.matrixActiveId || (local.matrix && local.matrix.activeId) || "",
    };
  }

  function applyStateFromRemote(remote, mode = "cloud") {
    const s = Store.state;
    const local = {
      tasks: s.tasks || [],
      lists: s.lists || [],
      groups: s.groups || [],
      habits: s.habits || [],
      habitSections: s.habitSections || [],
      countdowns: s.countdowns || [],
      filters: s.filters || [],
      templates: s.templates || [],
      matrix: s.matrix || {},
      focus: s.focus || {},
      settings: s.settings || {},
      tags: s.tags || [],
      calendars: s.calendars || [],
      calArchived: s.calArchived || [],
      calHidden: s.calHidden || [],
    };
    let next;
    if (mode === "merge") {
      next = mergeStates(local, remote);
    } else {
      next = {
        tasks: remote.tasks,
        lists: remote.lists,
        groups: remote.groups,
        habits: remote.habits,
        habitSections: remote.habitSections,
        countdowns: remote.countdowns,
        filters: remote.filters,
        templates: remote.templates,
        matrixProfiles: remote.matrixProfiles,
        focusLog: remote.focusLog,
        settings: mergeSettings(local.settings, remote.settings),
        tags: remote.tags != null ? remote.tags : local.tags,
        calendars: remote.calendars != null ? mergeCalendars(local.calendars, remote.calendars) : local.calendars,
        calArchived: remote.calArchived != null ? remote.calArchived : local.calArchived,
        calHidden: remote.calHidden != null ? remote.calHidden : local.calHidden,
        matrixActiveId: remote.matrixActiveId || (local.matrix && local.matrix.activeId) || "",
      };
    }
    applying = true;
    try {
      s.tasks = next.tasks;
      s.lists = next.lists;
      s.groups = next.groups;
      s.habits = next.habits;
      s.habitSections = next.habitSections;
      s.countdowns = next.countdowns;
      s.filters = next.filters;
      s.templates = next.templates;
      s.tags = next.tags;
      s.calendars = next.calendars;
      s.calArchived = next.calArchived;
      s.calHidden = next.calHidden;
      s.settings = next.settings;
      s.matrix = {
        ...(s.matrix || {}),
        profiles: next.matrixProfiles.length ? next.matrixProfiles : (s.matrix && s.matrix.profiles) || [],
        activeId: next.matrixActiveId || (s.matrix && s.matrix.activeId) || "mx1",
      };
      if (!s.matrix.profiles.length) s.matrix = Store.defaultMatrix ? Store.defaultMatrix() : s.matrix;
      s.focus = { ...(s.focus || {}), log: next.focusLog };
      if (!s.ui) s.ui = {};
      Store.save();
    } finally {
      applying = false;
    }
    rerender();
  }

  function removeClientEntity(type, id) {
    const s = Store.state;
    if (type === "task") {
      s.tasks = (s.tasks || []).filter((t) => t.id !== id);
      if (s.ui && s.ui.selectedTask === id) s.ui.selectedTask = null;
    } else if (type === "project") {
      const listId = id === cfg.inboxId ? "inbox" : id;
      s.lists = (s.lists || []).filter((l) => l.id !== listId);
      s.tasks = (s.tasks || []).filter((t) => t.listId !== listId);
      if (s.ui && s.ui.listId === listId) s.ui.listId = null;
    } else if (type === "habit") {
      s.habits = (s.habits || []).filter((h) => h.id !== id);
      if (s.ui && s.ui.selectedHabit === id) s.ui.selectedHabit = null;
    } else if (type === "countdown") {
      s.countdowns = (s.countdowns || []).filter((c) => c.id !== id);
    } else if (type === "filter") {
      s.filters = (s.filters || []).filter((f) => f.id !== id);
    } else if (type === "template") {
      s.templates = (s.templates || []).filter((t) => t.id !== id);
    } else if (type === "habitSection") {
      s.habitSections = (s.habitSections || []).filter((x) => x.id !== id);
      (s.habits || []).forEach((h) => { if (h.sectionId === id) h.sectionId = null; });
    } else if (type === "projectGroup") {
      s.groups = (s.groups || []).filter((g) => g.id !== id);
      (s.lists || []).forEach((l) => { if (l.groupId === id) l.groupId = null; });
    } else if (type === "matrix") {
      if (s.matrix && Array.isArray(s.matrix.profiles)) {
        s.matrix.profiles = s.matrix.profiles.filter((p) => p.id !== id);
        if (!s.matrix.profiles.length) s.matrix = Store.defaultMatrix ? Store.defaultMatrix() : s.matrix;
        else if (!s.matrix.profiles.some((p) => p.id === s.matrix.activeId)) s.matrix.activeId = s.matrix.profiles[0].id;
      }
    } else if (type === "pomodoro") {
      if (s.focus) s.focus.log = (s.focus.log || []).filter((x) => x.id !== id);
    }
  }

  function mergeTaskAttachments(local, remote) {
    const out = new Map();
    for (const a of Array.isArray(remote) ? remote : []) {
      const key = a && (a.serverId || a.id);
      if (key) out.set(key, { ...a });
    }
    for (const a of Array.isArray(local) ? local : []) {
      const key = a && (a.serverId || a.id);
      if (!key) continue;
      const hit = out.get(key);
      if (hit) {
        /* 保留本机缓存的 data: URL，离线时图片/下载仍可用 */
        out.set(key, { ...hit, ...a, serverId: hit.serverId || a.serverId || null });
      } else if (!a.serverId) {
        /* 尚未上传完成的本地附件，等上传成功后自然并入 */
        out.set(key, a);
      }
      /* 有 serverId 却不在云端列表中：说明已被其他设备删除，跟随删除 */
    }
    return [...out.values()];
  }

  function applyEntityToState(type, data, index = 0) {
    if (!isMapped(type) || !data) return false;
    const s = Store.state;
    if (type === "settings") {
      const parsed = settingsFromServer(data);
      s.settings = mergeSettings(s.settings, parsed.settings);
      if (parsed.tags) s.tags = parsed.tags;
      if (parsed.calendars) s.calendars = mergeCalendars(s.calendars, parsed.calendars);
      if (parsed.calArchived) s.calArchived = parsed.calArchived;
      if (parsed.calHidden) s.calHidden = parsed.calHidden;
      if (parsed.matrixActiveId && s.matrix) s.matrix.activeId = parsed.matrixActiveId;
      return true;
    }
    const value = serverEntityToClient(type, data, index);
    if (!value) return false;
    if (type === "project") {
      const idx = (s.lists || []).findIndex((l) => l.id === value.id);
      if (idx >= 0) s.lists[idx] = { ...s.lists[idx], ...value };
      else s.lists.push(value);
      ensureInbox(s.lists);
      if (s.ui && s.ui.listId === value.id) { /* 选中保持不变 */ }
    } else if (type === "projectGroup") {
      const idx = (s.groups || []).findIndex((g) => g.id === value.id);
      if (idx >= 0) s.groups[idx] = { ...s.groups[idx], ...value };
      else s.groups.push(value);
    } else if (type === "task") {
      const idx = (s.tasks || []).findIndex((t) => t.id === value.id);
      if (idx >= 0) {
        const prev = s.tasks[idx];
        s.tasks[idx] = {
          ...prev,
          ...value,
          attachments: mergeTaskAttachments(prev.attachments, value.attachments),
          /* 已弹提醒是追加型本地标记：并集可避免“服务端旧快照覆盖 → 再弹一次” */
          remindersFired: [...new Set([...(prev.remindersFired || []), ...(value.remindersFired || [])])],
        };
      } else s.tasks.push(value);
    } else if (type === "habit") {
      const idx = (s.habits || []).findIndex((h) => h.id === value.id);
      if (idx >= 0) s.habits[idx] = { ...s.habits[idx], ...value };
      else s.habits.push(value);
    } else if (type === "habitSection") {
      const idx = (s.habitSections || []).findIndex((x) => x.id === value.id);
      if (idx >= 0) s.habitSections[idx] = { ...s.habitSections[idx], ...value };
      else s.habitSections.push(value);
    } else if (type === "countdown") {
      const idx = (s.countdowns || []).findIndex((x) => x.id === value.id);
      if (idx >= 0) s.countdowns[idx] = { ...s.countdowns[idx], ...value };
      else s.countdowns.push(value);
    } else if (type === "filter") {
      const idx = (s.filters || []).findIndex((x) => x.id === value.id);
      if (idx >= 0) s.filters[idx] = { ...s.filters[idx], ...value };
      else s.filters.push(value);
    } else if (type === "template") {
      const idx = (s.templates || []).findIndex((x) => x.id === value.id);
      if (idx >= 0) s.templates[idx] = { ...s.templates[idx], ...value };
      else s.templates.push(value);
    } else if (type === "matrix") {
      if (!s.matrix) s.matrix = { activeId: "mx1", profiles: [] };
      const idx = (s.matrix.profiles || []).findIndex((x) => x.id === value.id);
      if (idx >= 0) s.matrix.profiles[idx] = { ...s.matrix.profiles[idx], ...value };
      else s.matrix.profiles.push(value);
      if (!s.matrix.profiles.some((p) => p.id === s.matrix.activeId)) s.matrix.activeId = s.matrix.profiles[0].id;
    } else if (type === "pomodoro") {
      if (!s.focus) s.focus = { log: [] };
      s.focus.log = s.focus.log || [];
      const idx = s.focus.log.findIndex((x) => x.id === value.id);
      if (idx >= 0) s.focus.log[idx] = { ...s.focus.log[idx], ...value };
      else s.focus.log.push(value);
      s.focus.log.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    }
    return true;
  }

  function applyCheckData(data) {
    if (!data || typeof data !== "object") return;
    let changed = false;
    const touched = [];
    const apply = (type, raw) => {
      if (!raw || !raw.id) return;
      if (applyEntityToState(type, raw)) {
        changed = true;
        touched.push({ type, id: raw.id, etag: raw.etag || "" });
      }
    };
    if (Array.isArray(data.changes)) {
      for (const c of data.changes) {
        if (!c || !c.type) continue;
        if (c.op === "trash" || c.op === "deleteForever" || c.op === "delete") {
          removeClientEntity(c.type, String(c.id || (c.entity && c.entity.id) || ""));
          delete known[`${c.type}:${c.id}`];
          changed = true;
          continue;
        }
        apply(c.type, c.entity || c.data || { id: c.id });
      }
    }
    const bean = data.syncTaskBean;
    if (bean) {
      for (const t of [...(bean.add || []), ...(bean.update || [])]) apply("task", t);
      for (const id of [...(bean.delete || []), ...(bean.deletedInTrash || []), ...(bean.deletedForever || [])]) {
        removeClientEntity("task", String(id));
        delete known[`task:${id}`];
        changed = true;
      }
    }
    const arrays = {
      projectProfiles: "project",
      projectGroups: "projectGroup",
      filters: "filter",
      columns: "column",
      matrixProfiles: "matrix",
      tags: "tag",
      habits: "habit",
      habitRecords: "habitRecord",
      habitSections: "habitSection",
      countdowns: "countdown",
      pomodoros: "pomodoro",
      templates: "template",
      comments: "comment",
      activities: "activity",
    };
    for (const [key, type] of Object.entries(arrays)) {
      if (Array.isArray(data[key])) for (const item of data[key]) apply(type, item);
    }
    if (data.settings && typeof data.settings === "object") apply("settings", { ...data.settings, id: "settings" });
    for (const [type, ids] of Object.entries(data.trash || {})) {
      for (const id of ids || []) { removeClientEntity(type, String(id)); delete known[`${type}:${id}`]; changed = true; }
    }
    for (const [type, ids] of Object.entries(data.purged || {})) {
      for (const id of ids || []) { removeClientEntity(type, String(id)); delete known[`${type}:${id}`]; changed = true; }
    }
    if (changed) {
      applying = true;
      try { Store.save(); } finally { applying = false; }
      rerender();
      refreshKnownFor(touched);
    }
  }

  function refreshKnownFor(items) {
    if (!items || !items.length) return;
    const local = buildEntities();
    for (const item of items) {
      const key = `${item.type}:${item.id}`;
      const ent = local.get(key);
      if (!ent) { delete known[key]; continue; }
      if (isMapped(item.type)) known[key] = { e: item.etag || (known[key] && known[key].e) || "", h: entityHash(ent.data) };
    }
    saveKnown();
  }

  function rebuildKnown(entities) {
    const local = buildEntities();
    const next = {};
    for (const item of entities.values()) {
      const key = `${item.type}:${item.id}`;
      if (!isMapped(item.type)) continue;
      const ent = local.get(key);
      if (!ent) continue;
      next[key] = { e: item.etag || "", h: entityHash(ent.data) };
    }
    known = next;
    saveKnown();
  }

  /* ------------------------------ 初始同步 ------------------------------ */
  async function initialSync() {
    const snapshot = await fetchFullSnapshot();
    const remote = stateFromSnapshot(snapshot.entities);
    const localCounts = meaningful(Store.state);
    const remoteCounts = meaningful(remote);
    let mode = "cloud";
    if (!hasMeaningful(remoteCounts)) {
      await uploadEverything(snapshot);
      return;
    }
    if (!hasMeaningful(localCounts)) {
      mode = "cloud";
    } else if (ui.chooseInitialSync) {
      mode = await ui.chooseInitialSync({ local: localCounts, remote: remoteCounts });
    }
    if (mode === "local") {
      await uploadEverything(snapshot);
      return;
    }
    applyStateFromRemote(remote, mode === "merge" ? "merge" : "cloud");
    cfg.lastVersion = snapshot.checkPoint;
    cfg.checkPoint = snapshot.checkPoint;
    cfg.initialized = true;
    saveConfig();
    rebuildKnown(snapshot.entities);
    if (mode === "merge") {
      await pushChanges();
      await pullChanges();
    }
    notifyStatus();
  }

  async function uploadEverything(snapshot) {
    /* 本地优先：把当前全部实体作为 update 推上去，并清掉云端多出来、本机没有的实体。 */
    known = {};
    saveKnown();
    const local = buildEntities();
    const changes = [];
    for (const [, ent] of local) changes.push({ type: ent.type, id: ent.id, op: "update", data: ent.data });
    if (snapshot && snapshot.entities) {
      for (const item of snapshot.entities.values()) {
        if (!isMapped(item.type)) continue;
        if (item.type === "settings") continue;
        if (item.type === "project" && item.id === cfg.inboxId) continue;
        if (!local.has(`${item.type}:${item.id}`)) changes.push({ type: item.type, id: item.id, op: "trash" });
      }
    }
    const result = await pushChangeList(changes);
    cfg.lastVersion = Math.max(cfg.lastVersion, Number(result.checkPoint) || 0);
    cfg.checkPoint = Number(result.checkPoint) || cfg.checkPoint;
    cfg.initialized = true;
    saveConfig();
    notifyStatus();
  }

  /* ------------------------------ 推送 / 拉取 ------------------------------ */
  async function pushChangeList(changes) {
    let lastResult = null;
    for (let i = 0; i < changes.length; i += PUSH_CHUNK) {
      const chunk = changes.slice(i, i + PUSH_CHUNK);
      const result = await api("/api/v2/batch", { method: "POST", body: { changes: chunk } });
      lastResult = result;
      const etags = (result && result.id2etag) || {};
      const errors = (result && result.id2error) || {};
      const local = buildEntities();
      for (const c of chunk) {
        const key = `${c.type}:${c.id}`;
        if (errors[c.id]) {
          await resolveConflict(c, errors[c.id]);
          continue;
        }
        if (c.op === "trash" || c.op === "deleteForever") {
          delete known[key];
          continue;
        }
        const ent = local.get(key);
        if (ent) known[key] = { e: etags[c.id] || (known[key] && known[key].e) || "", h: entityHash(ent.data) };
      }
      saveKnown();
    }
    return lastResult || { checkPoint: cfg.checkPoint };
  }

  async function resolveConflict(change, error) {
    const code = error && (error.code || error.error);
    if (code === "forbidden" || code === "bad_request" || code === "not_found") {
      /* 团队任务被普通成员误改、或团队已被移除：提示真实原因并把本地状态拉回服务端版本，
         不把被拒绝的改动留在“永远重试”的队列里。 */
      toastOnceMessage("rejected:" + code, (error && error.message) || "这个操作没有权限");
      try {
        const current = await api(`/api/v2/${encodeURIComponent(change.type)}/${encodeURIComponent(change.id)}`);
        applying = true;
        try {
          applyEntityToState(change.type, current);
          Store.save();
        } finally {
          applying = false;
        }
        const local = buildEntities();
        const ent = local.get(`${change.type}:${change.id}`);
        known[`${change.type}:${change.id}`] = { e: current.etag || "", h: ent ? entityHash(ent.data) : "" };
      } catch {
        if (change.op === "add") {
          removeClientEntity(change.type, String(change.id));
          delete known[`${change.type}:${change.id}`];
          Store.save();
        }
      }
      saveKnown();
      rerender();
      return;
    }
    toastOnceMessage("conflict", "有数据在其他设备更新，已采用最新云端版本");
    if (code !== "conflict") {
      lastError = (error && error.message) || "同步失败";
      return;
    }
    try {
      const current = await api(`/api/v2/${encodeURIComponent(change.type)}/${encodeURIComponent(change.id)}`);
      applying = true;
      try {
        applyEntityToState(change.type, current);
        Store.save();
      } finally {
        applying = false;
      }
      rerender();
      const local = buildEntities();
      const ent = local.get(`${change.type}:${change.id}`);
      if (ent) known[`${change.type}:${change.id}`] = { e: current.etag || "", h: entityHash(ent.data) };
      saveKnown();
    } catch {
      /* 冲突拉取失败时保留本地，下次再试 */
    }
  }

  async function pushChanges() {
    const local = buildEntities();
    const changes = [];
    for (const [key, ent] of local) {
      const prev = known[key];
      const h = entityHash(ent.data);
      if (!prev || prev.h !== h) {
        changes.push({
          type: ent.type,
          id: ent.id,
          op: prev ? "update" : "add",
          data: ent.data,
          ...(prev && prev.e ? { etag: prev.e } : {}),
        });
      }
    }
    for (const key of Object.keys(known)) {
      if (local.has(key)) continue;
      const [type, ...rest] = key.split(":");
      const id = rest.join(":");
      if (type === "settings") continue;
      changes.push({ type, id, op: "trash" });
    }
    if (!changes.length) return { checkPoint: cfg.checkPoint };
    return pushChangeList(changes);
  }

  async function pullChanges() {
    let last = Number(cfg.lastVersion) || 0;
    let checkPoint = Number(cfg.checkPoint) || last;
    for (let page = 0; page < 200; page++) {
      const data = await api(`/api/v3/batch/check/all?lastVersion=${encodeURIComponent(last)}&limit=5000`);
      applyCheckData(data);
      checkPoint = Number(data.checkPoint) || checkPoint;
      if (data.hasMore && data.nextLastVersion != null) {
        const next = Number(data.nextLastVersion);
        if (!Number.isFinite(next) || next <= last) break;
        last = next;
        continue;
      }
      last = Number(data.checkPoint) || last;
      break;
    }
    cfg.lastVersion = last;
    cfg.checkPoint = checkPoint;
    cfg.initialized = true;
    saveConfig();
    notifyStatus();
  }

  async function runSync({ initial = false, manual = false } = {}) {
    if (!isActive()) {
      if (manual && ui.toast) ui.toast("请先登录账号");
      return false;
    }
    if (!isOnline()) {
      lastError = "当前离线";
      notifyStatus();
      if (manual && ui.toast) ui.toast("当前离线，数据会在联网后同步");
      scheduleRetry();
      return false;
    }
    if (syncing) { syncAgain = true; return false; }
    syncing = true;
    lastError = "";
    notifyStatus();
    try {
      if (initial || !cfg.initialized) {
        await initialSync();
      } else {
        await pushChanges();
        await pullChanges();
      }
      /* 重连/首次同步后补拉离线提醒；平时最多每分钟一次，避免每次心跳都多一个请求 */
      if (initial || Date.now() - lastReminderPullAt > 60000) {
        lastReminderPullAt = Date.now();
        try { await pullPendingReminders(); } catch { /* 补拉失败不影响数据同步 */ }
      }
      lastSyncAt = Date.now();
      lastError = "";
      if (manual && ui.toast) ui.toast("已是最新");
      return true;
    } catch (err) {
      lastError = err && err.message ? err.message : String(err);
      if (err && err.status === 0) online = false;
      if (manual && ui.toast) ui.toast(lastError);
      scheduleRetry();
      return false;
    } finally {
      syncing = false;
      notifyStatus();
      if (syncAgain) {
        syncAgain = false;
        setTimeout(() => runSync({}), 250);
      }
    }
  }

  function scheduleRetry() {
    if (retryTimer || !isActive()) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (!isActive()) return;
      if (isOnline()) runSync({});
      else scheduleRetry();
    }, 15000);
  }

  /* ------------------------------ WebSocket ------------------------------ */
  function connectWS() {
    if (!isActive() || !isOnline()) return;
    if (typeof WebSocket === "undefined") return;
    wsWanted = true;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    try {
      const socket = new WebSocket(wsUrl());
      ws = socket;
      socket.onopen = () => {
        wsRetry = 0;
        notifyStatus();
        try { socket.send(JSON.stringify({ type: "subscribe" })); } catch { /* noop */ }
      };
      socket.onmessage = (event) => {
        let msg;
        try { msg = JSON.parse(event.data); } catch { return; }
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "sync") {
          if (msg.checkPoint == null || Number(msg.checkPoint) > Number(cfg.lastVersion || 0)) {
            runSync({});
          }
        } else if (msg.type === "reminder") {
          handleReminder(msg.reminder);
        } else if (msg.type === "hello" || msg.type === "check") {
          const cp = msg.type === "check" ? (msg.data && msg.data.checkPoint) : msg.checkPoint;
          if (cp != null && Number(cp) > Number(cfg.lastVersion || 0)) runSync({});
        }
      };
      socket.onclose = () => {
        if (ws === socket) ws = null;
        notifyStatus();
        if (wsWanted && isActive()) {
          const delay = Math.min(30000, 1000 * Math.pow(1.7, Math.min(wsRetry++, 6)));
          clearTimeout(wsTimer);
          wsTimer = setTimeout(() => { if (wsWanted) connectWS(); }, delay);
        }
      };
      socket.onerror = () => { try { socket.close(); } catch { /* noop */ } };
    } catch {
      ws = null;
    }
  }

  function disconnectWS() {
    wsWanted = false;
    clearTimeout(wsTimer);
    if (ws) {
      const socket = ws;
      ws = null;
      try { socket.close(); } catch { /* noop */ }
    }
    notifyStatus();
  }

  function handleReminder(reminder) {
    if (!reminder) return;
    if (reminder.type && reminder.type !== "task") {
      if (ui.flash && reminder.title) ui.flash(reminder.title);
      return;
    }
    const id = reminder.entityId || (reminder.data && reminder.data.id) || (reminder.task && reminder.task.id);
    if (!id) return;
    let task = (Store.state.tasks || []).find((t) => t.id === id);
    const payload = reminder.data || reminder.task;
    if (!task && payload) {
      task = fromServerTask(payload);
      if (task) {
        Store.state.tasks.push(task);
        applying = true;
        try { Store.save(); } finally { applying = false; }
      }
    }
    if (!task || task.completed) return;
    /* 同一次提醒（到期时间 + 提前量）只弹一次：服务端 WS、离线补拉、本机轮询共用这个键 */
    const key = Store.fireKey ? Store.fireKey(task) : "";
    if (key && (task.remindersFired || []).includes(key)) return;
    if (key) {
      task.remindersFired = [...(task.remindersFired || []), key];
      Store.save();
    }
    if (ui.showReminder) ui.showReminder(task);
  }

  /* 离线期间错过的提醒：登录/重连后用 reminder/pending 补拉一次 */
  async function pullPendingReminders() {
    if (!isActive() || !isOnline()) return;
    const since = Number(cfg.reminderSince) || Date.now();
    const data = await api(`/api/v2/reminder/pending?since=${encodeURIComponent(since)}`);
    cfg.reminderSince = Number(data && data.serverTime) || Date.now();
    saveConfig();
    for (const reminder of (data && data.reminders) || []) {
      if (!reminder || (reminder.type && reminder.type !== "task")) continue;
      handleReminder(reminder);
    }
  }

  /* ------------------------------ 本地变更 -> 推送 ------------------------------ */
  function onLocalChange() {
    if (applying || !isActive()) return;
    flushRender();
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      if (!isActive()) return;
      if (syncing) { syncAgain = true; return; }
      runSync({});
    }, 700);
  }

  /* ------------------------------ 附件 ------------------------------ */
  function dataUrlToBlob(dataUrl) {
    const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(String(dataUrl || ""));
    if (!m) return null;
    const mime = m[1] || "application/octet-stream";
    if (m[2]) {
      const binary = atob(m[3]);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(m[3])], { type: mime });
  }

  function attachmentUrl(id) {
    if (!id) return "";
    return `${serverUrl(`/api/v2/attachment/${encodeURIComponent(id)}`)}?token=${encodeURIComponent(cfg.token)}`;
  }

  async function uploadAttachment(taskId, att) {
    if (!isActive() || !att || att.serverId) return;
    const blob = dataUrlToBlob(att.data);
    if (!blob) return;
    try {
      const url = `/api/v2/attachment?name=${encodeURIComponent(att.name || "file")}&entityType=task&entityId=${encodeURIComponent(taskId)}`;
      const info = await api(url, {
        method: "POST",
        body: blob,
        headers: { "Content-Type": att.type || blob.type || "application/octet-stream" },
      });
      att.serverId = info.id;
      att.name = info.fileName || att.name;
      att.type = info.contentType || att.type;
      att.size = Number(info.size) || att.size;
      att.kind = info.kind || att.kind;
      applying = true;
      try { Store.save(); } finally { applying = false; }
      runSync({});
    } catch (err) {
      toastOnceMessage("attachment", "附件已保存在本机，云端上传失败：" + (err.message || "网络错误"));
    }
  }

  async function deleteAttachment(att) {
    if (!isActive() || !att || !att.serverId) return;
    try {
      await api(`/api/v2/attachment/${encodeURIComponent(att.serverId)}`, { method: "DELETE" });
    } catch {
      /* 服务器上不存在时忽略 */
    }
  }

  /* ------------------------------ 账号 ------------------------------ */
  async function refreshSession() {
    if (!cfg.token) return false;
    try {
      const info = await api("/api/v2/user/status");
      cfg.userId = info.userId || info.user?.id || cfg.userId;
      cfg.username = info.username || info.user?.username || cfg.username;
      cfg.displayName = info.displayName || info.user?.displayName || cfg.displayName || cfg.username;
      cfg.email = info.email || info.user?.email || "";
      cfg.inboxId = info.inboxId || cfg.inboxId;
      cfg.checkPoint = Number(info.checkPoint) || cfg.checkPoint;
      saveConfig();
      syncAccount();
      notifyStatus();
      return true;
    } catch (err) {
      if (err.status === 401) clearSession({ silent: true });
      else online = false;
      return false;
    }
  }

  function syncAccount() {
    if (!isActive()) return;
    const prev = Store.state.account;
    const sameUser = !!(prev && prev.cloud && prev.userId === cfg.userId);
    Store.state.account = {
      name: cfg.displayName || cfg.username,
      email: cfg.email || "",
      since: sameUser && prev.since ? prev.since : Date.now(),
      cloud: true,
      userId: cfg.userId,
      server: cfg.server,
    };
    applying = true;
    try { Store.save(); } finally { applying = false; }
  }

  async function signIn(server, username, password) {
    cfg.server = normalizeServer(server || cfg.server);
    saveConfig();
    const data = await api("/api/v2/user/signon", {
      method: "POST",
      token: "",
      keepToken: true,
      body: { username, password, deviceId, platform: "windows", device: "OneForDone" },
    });
    adoptSession(data);
    setTimeout(() => { runSync({ initial: true }); }, 0);
    connectWS();
    return data;
  }

  async function signUp(server, username, password, email) {
    cfg.server = normalizeServer(server || cfg.server);
    saveConfig();
    const data = await api("/api/v2/user/signup", {
      method: "POST",
      token: "",
      keepToken: true,
      body: { username, password, email: email || "", deviceId, platform: "windows", device: "OneForDone" },
    });
    adoptSession(data);
    setTimeout(() => { runSync({ initial: true }); }, 0);
    connectWS();
    return data;
  }

  function adoptSession(data) {
    cfg.token = data.token || "";
    cfg.userId = data.userId || (data.user && data.user.id) || "";
    cfg.username = data.username || (data.user && data.user.username) || cfg.username;
    cfg.displayName = (data.user && data.user.displayName) || cfg.displayName || cfg.username;
    cfg.email = (data.user && data.user.email) || "";
    cfg.inboxId = data.inboxId || (data.user && data.user.inboxId) || "";
    cfg.checkPoint = Number(data.checkPoint) || 0;
    cfg.lastVersion = 0;
    cfg.initialized = false;
    known = {};
    saveKnown();
    saveConfig();
    syncAccount();
    notifyStatus();
  }

  async function signOut() {
    if (cfg.token) {
      try { await api("/api/v2/user/signout", { method: "POST", keepToken: true }); } catch { /* offline */ }
    }
    clearSession({ silent: false });
    if (ui.render) ui.render();
  }

  function clearSession({ silent = false } = {}) {
    cfg = { ...cfg, token: "", userId: "", username: "", displayName: "", email: "", inboxId: "", lastVersion: 0, checkPoint: 0, initialized: false };
    known = {};
    saveKnown();
    saveConfig();
    disconnectWS();
    clearTimeout(pushTimer);
    clearTimeout(retryTimer);
    pushTimer = null;
    retryTimer = null;
    if (Store.state.account && Store.state.account.cloud) {
      Store.state.account = null;
      applying = true;
      try { Store.save(); } finally { applying = false; }
    }
    notifyStatus();
    if (!silent && ui.toast) ui.toast("已退出登录，本机数据仍保留");
  }

  async function updateProfile(patch) {
    const info = await api("/api/v2/user/profile", { method: "PATCH", body: patch });
    cfg.displayName = info.displayName || cfg.displayName;
    cfg.email = info.email || "";
    saveConfig();
    syncAccount();
    notifyStatus();
    return info;
  }

  /* ------------------------------ 启动 ------------------------------ */
  function attach(options = {}) {
    ui = options.ui || {};
    if (!attached) {
      attached = true;
      try { Store.listeners.add(onLocalChange); } catch { /* noop */ }
      window.addEventListener("online", () => {
        online = true;
        notifyStatus();
        if (isActive()) { runSync({}); connectWS(); }
      });
      window.addEventListener("offline", () => {
        online = false;
        notifyStatus();
        disconnectWS();
      });
      window.addEventListener("focus", () => {
        flushRender();
        if (isActive() && isOnline()) {
          const age = Date.now() - lastSyncAt;
          if (age > 60000) runSync({});
          connectWS();
        }
      });
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
          flushRender();
          if (isActive() && isOnline()) runSync({});
        }
      });
      /* WebSocket 掉线/服务端未广播时的兜底：前台每 45 秒拉一次增量 */
      if (!heartbeatTimer) {
        heartbeatTimer = setInterval(() => {
          if (!document.hidden && isActive() && isOnline() && Date.now() - lastSyncAt > 45000) runSync({});
        }, 45000);
      }
    }
    notifyStatus();
    if (!isActive()) {
      /* 未登录时保持纯本地模式，不发起任何网络请求 */
      return;
    }
    (async () => {
      const ok = await refreshSession();
      if (!ok && !cfg.token) return;
      await runSync({ initial: !cfg.initialized });
      connectWS();
    })();
  }

  /* 团队 / AI：都是账号级能力，统一走 Cloud.api，401 与离线状态由同一层处理 */
  const teamApi = {
    list: () => api("/api/v2/team/list").then((r) => (r && r.teams) || []),
    create: (body) => api("/api/v2/team/create", { method: "POST", body }).then((r) => r.team),
    join: (code) => api("/api/v2/team/join", { method: "POST", body: { code } }).then((r) => r.team),
    inviteInfo: (code) => api(`/api/v2/team/invite/${encodeURIComponent(code)}`),
    detail: (id) => api(`/api/v2/team/${encodeURIComponent(id)}`),
    update: (id, body) => api(`/api/v2/team/${encodeURIComponent(id)}`, { method: "PATCH", body }).then((r) => r.team),
    remove: (id) => api(`/api/v2/team/${encodeURIComponent(id)}`, { method: "DELETE" }),
    createInvite: (id, body) => api(`/api/v2/team/${encodeURIComponent(id)}/invites`, { method: "POST", body }).then((r) => r.invite),
    revokeInvite: (id, code) => api(`/api/v2/team/${encodeURIComponent(id)}/invites/${encodeURIComponent(code)}`, { method: "DELETE" }),
    addMember: (id, body) => api(`/api/v2/team/${encodeURIComponent(id)}/members`, { method: "POST", body }),
    updateMember: (id, userId, body) => api(`/api/v2/team/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`, { method: "PATCH", body }),
    removeMember: (id, userId) => api(`/api/v2/team/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`, { method: "DELETE" }),
    leave: (id) => api(`/api/v2/team/${encodeURIComponent(id)}/leave`, { method: "POST", body: {} }),
    transfer: (id, userId) => api(`/api/v2/team/${encodeURIComponent(id)}/transfer`, { method: "POST", body: { userId } }),
  };

  const aiApi = {
    status: () => api("/api/v2/ai/status"),
    chat: (body) => api("/api/v2/ai/chat", { method: "POST", body }),
    proposal: (id) => api(`/api/v2/ai/proposals/${encodeURIComponent(id)}`),
    execute: (id) => api(`/api/v2/ai/proposals/${encodeURIComponent(id)}/execute`, { method: "POST", body: {} }),
    cancel: (id) => api(`/api/v2/ai/proposals/${encodeURIComponent(id)}/cancel`, { method: "POST", body: {} }),
  };

  window.Cloud = {
    attach,
    status,
    profile: () => ({ ...status() }),
    isActive,
    isOnline,
    signIn,
    signUp,
    signOut,
    syncNow: (opts = {}) => runSync({ ...opts, manual: true }),
    updateProfile,
    getServer: () => cfg.server,
    setServer: (server) => { cfg.server = normalizeServer(server); saveConfig(); notifyStatus(); },
    serverUrl,
    attachmentUrl,
    uploadAttachment,
    deleteAttachment,
    buildEntities,
    stateFromSnapshot,
    fetchFullSnapshot,
    get known() { return known; },
    team: teamApi,
    ai: aiApi,
    _mapping: { taskToServer, fromServerTask, listToServer, fromServerList, settingsToServer, settingsFromServer },
  };
})();
