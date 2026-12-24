import { tx } from "./db.mjs";
import { config } from "./config.mjs";
import { decryptSecret, encryptSecret, maskSecret } from "./secretbox.mjs";
import { badRequest, conflict, forbidden, notFound, rateLimit, sha256, toInt, uid } from "./util.mjs";

/* AI 助手：OpenAI 兼容 /chat/completions，支持多 Provider 顺序故障转移。
   写操作不直接执行：先存成 proposal，由用户在客户端卡片上确认后再执行。 */

const READ_TOOLS = new Set(["get_overview", "list_projects", "search_tasks", "get_agenda", "list_habits", "list_countdowns", "list_teams"]);
const WRITE_TOOLS = new Set(["create_task", "update_task", "delete_task", "complete_task", "create_project", "create_habit", "create_countdown"]);
const MAX_TOOL_ROUNDS = 6;
const PROPOSAL_TTL_MS = 15 * 60_000;

function tool(name, description, properties, required = []) {
  return {
    type: "function",
    function: {
      name,
      description,
      parameters: {
        type: "object",
        properties,
        required,
        additionalProperties: false,
      },
    },
  };
}

const STR = { type: "string" };
const NUM = { type: "number" };
const BOOL = { type: "boolean" };

const TOOLS = [
  tool("get_overview", "获取当前用户的待办概览：未完成/逾期/今日任务数、清单和习惯数量。", {}),
  tool("list_projects", "列出当前用户的清单和团队清单。返回 id、name、teamId，创建/移动任务时用 id。", {}),
  tool("search_tasks", "搜索或列出任务。修改/删除任务前先用它拿到准确的 taskId。", {
    query: { ...STR, description: "标题关键词，可为空" },
    from: { ...STR, description: "截止日期下限 YYYY-MM-DD，可为空" },
    to: { ...STR, description: "截止日期上限 YYYY-MM-DD，可为空" },
    includeCompleted: { ...BOOL, description: "是否包含已完成任务，默认 false" },
    includeTeam: { ...BOOL, description: "是否包含团队任务，默认 true" },
    limit: { ...NUM, description: "最多返回条数，默认 30，最大 100" },
  }),
  tool("get_agenda", "按日期查看日程，返回带时间的任务、团队任务和冲突信息。", {
    date: { ...STR, description: "日期 YYYY-MM-DD，默认今天" },
  }),
  tool("list_habits", "列出习惯及最近打卡概览。", {}),
  tool("list_countdowns", "列出倒数日。", {}),
  tool("list_teams", "列出当前用户加入的团队、角色和成员数。", {}),
  tool("create_task", "提议创建一个任务。不会立即执行，用户确认后才创建。", {
    title: { ...STR, description: "任务标题" },
    notes: { ...STR, description: "备注，可为空" },
    projectId: { ...STR, description: "清单 id；缺省为收集箱" },
    teamId: { ...STR, description: "团队 id；创建团队任务时必填，且需要管理权限" },
    dueDate: { ...STR, description: "截止日期 YYYY-MM-DD" },
    dueTime: { ...STR, description: "开始时间 HH:mm；不填为全天" },
    endTime: { ...STR, description: "结束时间 HH:mm，可为空" },
    priority: { ...NUM, description: "优先级 0 无 / 1 低 / 2 中 / 3 高" },
    tags: { type: "array", items: STR, description: "标签名数组" },
    remindOffset: { ...NUM, description: "提前提醒分钟数，可为空" },
  }, ["title"]),
  tool("update_task", "提议修改一个已有任务。只传要改的字段。", {
    taskId: { ...STR, description: "任务 id" },
    title: STR,
    notes: STR,
    projectId: STR,
    dueDate: STR,
    dueTime: STR,
    endTime: STR,
    priority: NUM,
    tags: { type: "array", items: STR },
    remindOffset: NUM,
    completed: BOOL,
  }, ["taskId"]),
  tool("delete_task", "提议删除一个任务（移入回收站）。", {
    taskId: { ...STR, description: "任务 id" },
  }, ["taskId"]),
  tool("complete_task", "提议完成或重新打开一个任务。", {
    taskId: { ...STR, description: "任务 id" },
    completed: { ...BOOL, description: "true 完成，false 重新打开" },
  }, ["taskId", "completed"]),
  tool("create_project", "提议创建一个清单。", {
    name: { ...STR, description: "清单名称" },
    color: { ...STR, description: "颜色 #RRGGBB，可为空" },
  }, ["name"]),
  tool("create_habit", "提议创建一个习惯。", {
    name: { ...STR, description: "习惯名称" },
    goal: { ...NUM, description: "每周目标次数，默认 7" },
    target: { ...NUM, description: "每次目标值，默认 1" },
    unit: { ...STR, description: "单位，默认 次" },
  }, ["name"]),
  tool("create_countdown", "提议创建一个倒数日。", {
    name: { ...STR, description: "名称" },
    date: { ...STR, description: "日期 YYYY-MM-DD" },
  }, ["name", "date"]),
];

function nowLocal(tzOffset) {
  // getOffset() minutes east of UTC; shift the epoch and render it in UTC so the
  // result matches the caller's local clock regardless of the server timezone.
  const raw = Number(tzOffset);
  const offset = Number.isFinite(raw) ? raw : -new Date().getTimezoneOffset();
  const d = new Date(Date.now() + offset * 60000);
  const pad = (n) => String(n).padStart(2, "0");
  const days = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
    week: days[d.getUTCDay()],
  };
}

function cleanInputText(value, max = 500) {
  if (value == null) return "";
  return String(value).trim().slice(0, max);
}

function classError(err) {
  return err instanceof Error ? err.message : String(err);
}

export class AiService {
  constructor(db, store, teams, { fetchImpl = globalThis.fetch, timeoutMs = config.aiTimeoutMs } = {}) {
    this.db = db;
    this.store = store;
    this.teams = teams;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  ensureBootstrapProvider() {
    if (!config.aiApiKey) return;
    const count = Number(this.db.prepare("SELECT COUNT(*) AS n FROM ai_providers").get().n || 0);
    if (count) return;
    const at = Date.now();
    this.db
      .prepare(
        `INSERT INTO ai_providers(id, name, base_url, api_key, model, priority, enabled, created_at, modified_at)
         VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?)`,
      )
      .run(
        uid("aip"),
        config.aiProviderName,
        this._normalizeBaseUrl(config.aiBaseUrl),
        encryptSecret(config.aiApiKey),
        config.aiModel,
        at,
        at,
      );
  }

  _normalizeBaseUrl(raw) {
    const s = String(raw || "").trim().replace(/\/+$/, "");
    if (!/^https?:\/\//i.test(s)) throw badRequest("AI Base URL 必须以 http:// 或 https:// 开头");
    return s;
  }

  providers() {
    return this.db
      .prepare("SELECT * FROM ai_providers WHERE enabled = 1 ORDER BY priority ASC, created_at ASC")
      .all();
  }

  listProviders() {
    return this.db
      .prepare("SELECT * FROM ai_providers ORDER BY priority ASC, created_at ASC")
      .all()
      .map((p) => ({
        id: p.id,
        name: p.name,
        baseUrl: p.base_url,
        model: p.model,
        priority: p.priority,
        enabled: Number(p.enabled) ? 1 : 0,
        keyMask: maskSecret(decryptSecret(p.api_key)),
        hasKey: !!p.api_key,
        createdTime: p.created_at,
        updatedTime: p.modified_at,
      }));
  }

  createProvider(body = {}) {
    const name = cleanInputText(body.name, 80) || "AI Provider";
    const baseUrl = this._normalizeBaseUrl(body.baseUrl);
    const apiKey = String(body.apiKey || "").trim();
    if (!apiKey) throw badRequest("API Key 不能为空");
    const model = cleanInputText(body.model, 100) || "deepseek-flash";
    const at = Date.now();
    const id = uid("aip");
    this.db
      .prepare(
        `INSERT INTO ai_providers(id, name, base_url, api_key, model, priority, enabled, created_at, modified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, name, baseUrl, encryptSecret(apiKey), model, toInt(body.priority, 0), body.enabled === false ? 0 : 1, at, at);
    return this.listProviders().find((p) => p.id === id);
  }

  updateProvider(id, body = {}) {
    const row = this.db.prepare("SELECT * FROM ai_providers WHERE id = ?").get(String(id));
    if (!row) throw notFound("AI Provider 不存在");
    const name = body.name != null ? cleanInputText(body.name, 80) || row.name : row.name;
    const baseUrl = body.baseUrl != null ? this._normalizeBaseUrl(body.baseUrl) : row.base_url;
    const apiKey = body.apiKey != null && String(body.apiKey).trim() ? encryptSecret(String(body.apiKey).trim()) : row.api_key;
    const model = body.model != null ? cleanInputText(body.model, 100) || row.model : row.model;
    const priority = body.priority != null ? toInt(body.priority, row.priority) : row.priority;
    const enabled = body.enabled != null ? (body.enabled ? 1 : 0) : row.enabled;
    this.db
      .prepare("UPDATE ai_providers SET name = ?, base_url = ?, api_key = ?, model = ?, priority = ?, enabled = ?, modified_at = ? WHERE id = ?")
      .run(name, baseUrl, apiKey, model, priority, enabled, Date.now(), row.id);
    return this.listProviders().find((p) => p.id === row.id);
  }

  deleteProvider(id) {
    const result = this.db.prepare("DELETE FROM ai_providers WHERE id = ?").run(String(id));
    if (!result.changes) throw notFound("AI Provider 不存在");
    return { ok: true };
  }

  async testProvider(id) {
    const row = this.db.prepare("SELECT * FROM ai_providers WHERE id = ?").get(String(id));
    if (!row) throw notFound("AI Provider 不存在");
    const started = Date.now();
    const data = await this._callProvider(row, [
      { role: "system", content: "你是一个连通性测试助手，只回复 OK。" },
      { role: "user", content: "请回复 OK" },
    ], [], { maxTokens: 32 });
    const msg = data?.choices?.[0]?.message || {};
    return {
      ok: true,
      latencyMs: Date.now() - started,
      model: data?.model || row.model,
      reply: String(msg.content || "").slice(0, 200),
    };
  }

  async _callProvider(provider, messages, tools, { maxTokens = config.aiMaxTokens } = {}) {
    const base = String(provider.base_url || "").replace(/\/+$/, "");
    const url = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let res;
    try {
      res = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${decryptSecret(provider.api_key)}`,
        },
        body: JSON.stringify({
          model: provider.model,
          messages,
          ...(tools.length ? { tools, tool_choice: "auto" } : {}),
          temperature: 0.2,
          max_tokens: maxTokens,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!res.ok) {
      const detail = data?.error?.message || data?.message || text.slice(0, 300) || res.statusText;
      if (res.status === 429) throw new Error(`${provider.name || provider.id}: 请求过于频繁，服务商限流（429），请稍后重试`);
      if (res.status === 401 || res.status === 403) throw new Error(`${provider.name || provider.id}: API Key 无效或没有访问权限`);
      throw new Error(`${provider.name || provider.id}: ${res.status} ${detail}`);
    }
    if (!data || !Array.isArray(data.choices) || !data.choices.length) {
      throw new Error(`${provider.name || provider.id}: AI 返回格式不正确`);
    }
    return data;
  }

  _systemPrompt(userId, tzOffset) {
    const now = nowLocal(tzOffset);
    const user = this.db.prepare("SELECT username, display_name FROM users WHERE id = ?").get(userId);
    const name = user?.display_name || user?.username || "用户";
    const teams = this.teams ? this.teams.listForUser(userId) : [];
    const teamContext = teams.length
      ? `
当前团队（名称 → teamId，可直接用于 create_task.teamId）：${teams.map((t) => `${t.name} → ${t.id}${t.canManage ? "" : "（只读）"}`).join("；")}`
      : "";
    const projects = this.store.list(userId, "project", { limit: 60 })
      .filter((p) => p && p.id)
      .slice(0, 30);
    const projectContext = projects.length
      ? `
当前清单（名称 → projectId）：${projects.map((p) => `${p.name || "未命名"} → ${p.id}`).join("；")}`
      : "";
    return `你是「OneForDone」的 AI 助手，服务对象是 ${name}。
当前本地日期：${now.date} ${now.week}，时间：${now.time}。${teamContext}${projectContext}

规则：
1. 你可以调用只读工具查询任务、清单、日程、习惯、倒数日、团队；回答要基于工具结果，不要编造。
2. 任何新增、修改、删除都必须调用写工具生成“待确认操作”，不要声称已经完成；用户会在卡片上点确认后才执行。
3. 修改/删除任务前先用 search_tasks 找到准确的 taskId；不要猜测 id。
4. 日期使用 YYYY-MM-DD，时间使用 HH:mm；用户说“明天/后天/下周”时按当前日期计算。
5. 团队任务带 teamId；创建团队任务时直接使用上方“当前团队”里的 teamId，不要为了拿 id 再调用 list_teams；没有管理权限时向用户说明。
6. 默认用简体中文，回答简洁、可执行；一次最多提议 ${config.aiMaxActions} 个操作。
7. 不要向用户展示工具 JSON 或内部 id 列表，除非用户明确要求。
8. 创建个人任务时如果目标清单已在上方“当前清单”中，直接使用对应 projectId，不必为了拿 id 再调用 list_projects。`;
  }

  _taskBrief(entity, userId) {
    return {
      id: entity.id,
      title: entity.title || "",
      notes: entity.content || entity.note || "",
      dueDate: entity.dueDate || entity.due || null,
      dueTime: entity.dueTime || null,
      endTime: entity.endTime || null,
      priority: Number(entity.priority) || 0,
      completed: entity.status === 2 || !!entity.completedTime,
      projectId: entity.projectId || "",
      teamId: entity.teamId || "",
      tags: Array.isArray(entity.tags) ? entity.tags.slice(0, 20) : [],
      remindOffset: entity.remindOffset != null ? Number(entity.remindOffset) : null,
    };
  }

  _tasks(userId) {
    return this.store.list(userId, "task", { limit: 10000, includeDeleted: false });
  }

  _projectName(userId, projectId) {
    if (!projectId) return "";
    const p = this.store.get(userId, "project", projectId);
    return p?.name || "";
  }

  _readTool(userId, name, args = {}) {
    if (name === "get_overview") {
      const tasks = this._tasks(userId);
      const today = nowLocal(0).date;
      const open = tasks.filter((t) => Number(t.status) !== 2);
      const overdue = open.filter((t) => t.dueDate && String(t.dueDate).slice(0, 10) < today);
      const dueToday = open.filter((t) => String(t.dueDate || "").slice(0, 10) === today);
      const inboxId = this.db.prepare("SELECT inbox_id FROM users WHERE id = ?").get(userId)?.inbox_id || "";
      return {
        open: open.length,
        overdue: overdue.length,
        today: dueToday.length,
        completed: tasks.length - open.length,
        projects: this.store.list(userId, "project", { limit: 1000 }).filter((p) => p.id !== inboxId).length,
        habits: this.store.list(userId, "habit", { limit: 1000 }).length,
      };
    }
    if (name === "list_projects") {
      const inboxId = this.db.prepare("SELECT inbox_id FROM users WHERE id = ?").get(userId)?.inbox_id || "";
      return {
        projects: this.store.list(userId, "project", { limit: 1000 }).map((p) => ({
          id: p.id,
          name: p.name || "",
          color: p.color || "",
          isInbox: p.id === inboxId ? 1 : 0,
          teamId: p.teamId || "",
          teamRole: p.teamRole || "",
        })),
      };
    }
    if (name === "search_tasks") {
      const q = cleanInputText(args.query, 100).toLowerCase();
      const from = cleanInputText(args.from, 10);
      const to = cleanInputText(args.to, 10);
      const includeCompleted = !!args.includeCompleted;
      const includeTeam = args.includeTeam !== false;
      const limit = Math.max(1, Math.min(100, Number(args.limit) || 30));
      let tasks = this._tasks(userId);
      if (!includeCompleted) tasks = tasks.filter((t) => Number(t.status) !== 2);
      if (!includeTeam) tasks = tasks.filter((t) => !t.teamId);
      if (q) tasks = tasks.filter((t) => `${t.title || ""} ${t.content || ""}`.toLowerCase().includes(q));
      if (from) tasks = tasks.filter((t) => String(t.dueDate || "").slice(0, 10) >= from);
      if (to) tasks = tasks.filter((t) => String(t.dueDate || "").slice(0, 10) <= to);
      tasks.sort((a, b) => String(a.dueDate || "9999").localeCompare(String(b.dueDate || "9999")) || (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
      return {
        tasks: tasks.slice(0, limit).map((t) => ({ ...this._taskBrief(t, userId), projectName: this._projectName(userId, t.projectId) })),
        total: tasks.length,
      };
    }
    if (name === "get_agenda") {
      const date = cleanInputText(args.date, 10) || nowLocal(0).date;
      const tasks = this._tasks(userId)
        .filter((t) => String(t.dueDate || "").slice(0, 10) === date && Number(t.status) !== 2)
        .sort((a, b) => String(a.dueTime || "99:99").localeCompare(String(b.dueTime || "99:99")));
      return {
        date,
        tasks: tasks.slice(0, 100).map((t) => ({ ...this._taskBrief(t, userId), projectName: this._projectName(userId, t.projectId) })),
      };
    }
    if (name === "list_habits") {
      return {
        habits: this.store.list(userId, "habit", { limit: 1000 }).map((h) => ({
          id: h.id,
          name: h.name || "",
          goal: Number(h.goal) || 7,
          target: Number(h.target) || 1,
          unit: h.unit || "次",
          archived: !!h.archived,
          recent: Array.isArray(h.log) ? h.log.slice(-7) : [],
        })),
      };
    }
    if (name === "list_countdowns") {
      return {
        countdowns: this.store.list(userId, "countdown", { limit: 1000 }).map((c) => ({
          id: c.id,
          name: c.name || "",
          date: c.date || "",
          repeat: c.repeat || "",
        })),
      };
    }
    if (name === "list_teams") {
      return { teams: this.teams ? this.teams.listForUser(userId) : [] };
    }
    throw badRequest(`未知的只读工具：${name}`);
  }

  _taskById(userId, id) {
    const task = this.store.get(userId, "task", String(id || ""));
    if (!task) throw notFound("任务不存在，请先用 search_tasks 查找");
    return task;
  }

  _dueLabel(data) {
    if (!data.dueDate) return "无日期";
    const date = String(data.dueDate).slice(0, 10);
    return data.dueTime ? `${date} ${data.dueTime}` : date;
  }

  _teamByProject(userId, projectId) {
    if (!this.teams || !projectId) return null;
    return this.teams.listForUser(userId).find((t) => t.projectId === projectId) || null;
  }

  _assertTaskManageable(userId, task) {
    if (!task.teamId || !this.teams) return;
    const team = this.teams.listForUser(userId).find((t) => t.id === task.teamId);
    if (!team || !team.canManage) throw forbidden("你在该团队没有修改任务的权限");
  }

  _propose(userId, name, args = {}) {
    const actionId = uid("act");
    if (name === "create_task") {
      const title = cleanInputText(args.title, 200);
      if (!title) throw badRequest("任务标题不能为空");
      let teamId = cleanInputText(args.teamId, 128);
      if (!teamId && args.projectId) {
        const inferred = this._teamByProject(userId, cleanInputText(args.projectId, 128));
        if (inferred) teamId = inferred.id;
      }
      if (teamId && this.teams) {
        const team = this.teams.listForUser(userId).find((t) => t.id === teamId);
        if (!team) throw forbidden("你不是该团队成员");
        if (!team.canManage) throw forbidden("你在该团队没有添加任务的权限");
      }
      const data = {
        title,
        notes: cleanInputText(args.notes, 4000),
        projectId: cleanInputText(args.projectId, 128) || undefined,
        teamId: teamId || undefined,
        dueDate: cleanInputText(args.dueDate, 10) || undefined,
        dueTime: cleanInputText(args.dueTime, 5) || undefined,
        endTime: cleanInputText(args.endTime, 5) || undefined,
        priority: Math.max(0, Math.min(3, Number(args.priority) || 0)),
        tags: Array.isArray(args.tags) ? args.tags.map((x) => cleanInputText(x, 30)).filter(Boolean).slice(0, 20) : [],
        remindOffset: args.remindOffset != null ? Math.max(0, Math.min(10080, Number(args.remindOffset) || 0)) : null,
      };
      return {
        id: actionId,
        kind: name,
        entityType: "task",
        data,
        summary: `创建${teamId ? "团队" : ""}任务「${title}」 · ${this._dueLabel(data)}`,
      };
    }
    if (name === "update_task") {
      const task = this._taskById(userId, args.taskId);
      this._assertTaskManageable(userId, task);
      if (args.projectId && !task.teamId && this._teamByProject(userId, args.projectId)) {
        throw badRequest("个人任务不能直接移动到团队清单，请改为在团队清单中新建任务");
      }
      const data = { taskId: task.id };
      for (const key of ["title", "notes", "projectId", "dueDate", "dueTime", "endTime", "priority", "tags", "remindOffset", "completed"]) {
        if (args[key] !== undefined) data[key] = args[key];
      }
      return {
        id: actionId,
        kind: name,
        entityType: "task",
        entityId: task.id,
        data,
        summary: `修改任务「${task.title || task.id}」${data.dueDate ? " · " + data.dueDate : ""}${data.completed != null ? (data.completed ? " · 完成" : " · 重新打开") : ""}`,
      };
    }
    if (name === "delete_task") {
      const task = this._taskById(userId, args.taskId);
      this._assertTaskManageable(userId, task);
      return {
        id: actionId,
        kind: name,
        entityType: "task",
        entityId: task.id,
        data: { taskId: task.id },
        summary: `删除任务「${task.title || task.id}」（移入回收站）`,
      };
    }
    if (name === "complete_task") {
      const task = this._taskById(userId, args.taskId);
      return {
        id: actionId,
        kind: name,
        entityType: "task",
        entityId: task.id,
        data: { taskId: task.id, completed: !!args.completed },
        summary: `${args.completed ? "完成" : "重新打开"}任务「${task.title || task.id}」`,
      };
    }
    if (name === "create_project") {
      const projectName = cleanInputText(args.name, 120);
      if (!projectName) throw badRequest("清单名称不能为空");
      return {
        id: actionId,
        kind: name,
        entityType: "project",
        data: { name: projectName, color: cleanInputText(args.color, 7) || undefined },
        summary: `新建清单「${projectName}」`,
      };
    }
    if (name === "create_habit") {
      const habitName = cleanInputText(args.name, 120);
      if (!habitName) throw badRequest("习惯名称不能为空");
      return {
        id: actionId,
        kind: name,
        entityType: "habit",
        data: {
          name: habitName,
          goal: Math.max(1, Math.min(7, Number(args.goal) || 7)),
          target: Math.max(1, Math.min(1000, Number(args.target) || 1)),
          unit: cleanInputText(args.unit, 20) || "次",
        },
        summary: `新建习惯「${habitName}」`,
      };
    }
    if (name === "create_countdown") {
      const countdownName = cleanInputText(args.name, 120);
      const date = cleanInputText(args.date, 10);
      if (!countdownName || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw badRequest("倒数日需要名称和 YYYY-MM-DD 日期");
      return {
        id: actionId,
        kind: name,
        entityType: "countdown",
        data: { name: countdownName, date },
        summary: `新建倒数日「${countdownName}」 · ${date}`,
      };
    }
    throw badRequest(`未知的写工具：${name}`);
  }

  _mergeTaskData(userId, task, patch) {
    const data = { ...task };
    if (patch.title != null) data.title = cleanInputText(patch.title, 200);
    if (patch.notes != null) data.content = cleanInputText(patch.notes, 4000);
    if (patch.projectId != null && !task.teamId) {
      data.projectId = cleanInputText(patch.projectId, 128);
      data.listId = data.projectId;
    }
    if (patch.dueDate !== undefined) data.dueDate = cleanInputText(patch.dueDate, 10) || null;
    if (patch.dueTime !== undefined) data.dueTime = cleanInputText(patch.dueTime, 5) || null;
    if (patch.endTime !== undefined) data.endTime = cleanInputText(patch.endTime, 5) || null;
    if (patch.priority != null) data.priority = Math.max(0, Math.min(3, Number(patch.priority) || 0));
    if (patch.tags != null) data.tags = Array.isArray(patch.tags) ? patch.tags.map((x) => cleanInputText(x, 30)).filter(Boolean).slice(0, 20) : [];
    if (patch.remindOffset !== undefined) {
      data.remindOffset = patch.remindOffset == null ? null : Math.max(0, Math.min(10080, Number(patch.remindOffset) || 0));
      data.reminder = data.remindOffset == null ? [] : [`TRIGGER:-PT${data.remindOffset}M`];
    }
    if (patch.completed != null) {
      data.status = patch.completed ? 2 : 0;
      data.completed = !!patch.completed;
      data.completedTime = patch.completed ? new Date().toISOString() : null;
    }
    if (patch.dueDate && patch.dueTime) data.dueDate = `${patch.dueDate}T${patch.dueTime}:00`;
    else if (patch.dueDate) data.dueDate = patch.dueDate;
    data.isAllDay = !data.dueTime;
    data.due = data.dueDate ? String(data.dueDate).slice(0, 10) : null;
    data.listId = task.teamId ? data.projectId : (data.listId || data.projectId || "inbox");
    return data;
  }

  _createTask(userId, data) {
    if (data.teamId && this.teams) {
      return this.teams.createTask(userId, data.teamId, {
        title: data.title,
        content: data.notes || "",
        dueDate: data.dueDate,
        dueTime: data.dueTime,
        endTime: data.endTime,
        priority: data.priority,
        tags: data.tags,
        remindOffset: data.remindOffset,
      });
    }
    const inboxId = this.store.ensureInbox(userId);
    let projectId = data.projectId || inboxId;
    if (projectId === "inbox") projectId = inboxId;
    if (projectId !== inboxId && !this.store.get(userId, "project", projectId)) throw badRequest("清单不存在");
    const dueDate = data.dueDate
      ? (data.dueTime ? `${data.dueDate}T${data.dueTime}:00` : data.dueDate)
      : null;
    const entity = {
      title: data.title,
      content: data.notes || "",
      projectId,
      dueDate,
      isAllDay: !data.dueTime,
      priority: data.priority || 0,
      tags: data.tags || [],
      status: 0,
      due: data.dueDate || null,
      dueTime: data.dueTime || null,
      endTime: data.endTime || null,
      listId: projectId === inboxId ? "inbox" : projectId,
      remindOffset: data.remindOffset == null ? null : data.remindOffset,
      reminder: data.remindOffset == null ? [] : [`TRIGGER:-PT${data.remindOffset}M`],
      createdAt: Date.now(),
    };
    const result = this.store.upsert(userId, "task", entity, { op: "add", inboxId });
    return { id: result.id, etag: result.etag };
  }

  _updateTask(userId, patch) {
    const task = this._taskById(userId, patch.taskId);
    if (task.teamId && this.teams) {
      return this.teams.updateTask(userId, task.teamId, task.id, this._mergeTaskData(userId, task, patch));
    }
    const merged = this._mergeTaskData(userId, task, patch);
    const result = this.store.upsert(userId, "task", merged, { op: "update" });
    return { id: result.id, etag: result.etag };
  }

  _executeAction(userId, action) {
    switch (action.kind) {
      case "create_task":
        return this._createTask(userId, action.data || {});
      case "update_task":
        return this._updateTask(userId, action.data || {});
      case "delete_task": {
        const task = this._taskById(userId, action.data?.taskId);
        if (task.teamId && this.teams) return this.teams.deleteTask(userId, task.teamId, task.id);
        return this.store.trash(userId, "task", task.id);
      }
      case "complete_task": {
        const task = this._taskById(userId, action.data?.taskId);
        const completed = !!action.data?.completed;
        if (task.teamId && this.teams) return this.teams.updateTask(userId, task.teamId, task.id, { completed });
        return this.store.upsert(userId, "task", {
          ...task,
          status: completed ? 2 : 0,
          completed,
          completedTime: completed ? new Date().toISOString() : null,
        }, { op: "update" });
      }
      case "create_project":
        return this.store.upsert(userId, "project", {
          name: action.data?.name,
          color: action.data?.color,
        }, { op: "add" });
      case "create_habit":
        return this.store.upsert(userId, "habit", {
          name: action.data?.name,
          goal: action.data?.goal || 7,
          target: action.data?.target || 1,
          unit: action.data?.unit || "次",
        }, { op: "add" });
      case "create_countdown":
        return this.store.upsert(userId, "countdown", {
          name: action.data?.name,
          date: action.data?.date,
        }, { op: "add" });
      default:
        throw badRequest(`不支持的操作：${action.kind}`);
    }
  }

  _saveProposal(userId, actions) {
    const id = uid("aipr");
    const summary = actions.map((a) => a.summary).join("；").slice(0, 500);
    const at = Date.now();
    this.db
      .prepare("INSERT INTO ai_proposals(id, user_id, actions, summary, status, created_at, expires_at) VALUES (?, ?, ?, ?, 'pending', ?, ?)")
      .run(id, userId, JSON.stringify(actions), summary, at, at + PROPOSAL_TTL_MS);
    return {
      id,
      actions,
      summary,
      status: "pending",
      expiresAt: at + PROPOSAL_TTL_MS,
    };
  }

  getProposal(userId, id) {
    const row = this.db.prepare("SELECT * FROM ai_proposals WHERE id = ? AND user_id = ?").get(String(id), userId);
    if (!row) throw notFound("待确认操作不存在");
    return {
      id: row.id,
      status: row.status,
      summary: row.summary,
      actions: (() => { try { return JSON.parse(row.actions); } catch { return []; } })(),
      result: row.result ? (() => { try { return JSON.parse(row.result); } catch { return null; } })() : null,
      createdTime: row.created_at,
      expiresTime: row.expires_at,
    };
  }

  executeProposal(userId, id) {
    const row = this.db.prepare("SELECT * FROM ai_proposals WHERE id = ? AND user_id = ?").get(String(id), userId);
    if (!row) throw notFound("待确认操作不存在");
    if (row.status === "executed") throw conflict("这组操作已经执行过");
    if (row.status === "cancelled") throw badRequest("这组操作已取消");
    if (row.expires_at < Date.now()) {
      this.db.prepare("UPDATE ai_proposals SET status = 'expired' WHERE id = ?").run(row.id);
      throw badRequest("待确认操作已过期，请重新让 AI 生成");
    }
    const actions = JSON.parse(row.actions || "[]");
    const results = [];
    tx(this.db, () => {
      for (const action of actions) {
        const result = this._executeAction(userId, action);
        results.push({ actionId: action.id, kind: action.kind, summary: action.summary, result });
      }
      this.db
        .prepare("UPDATE ai_proposals SET status = 'executed', result = ? WHERE id = ?")
        .run(JSON.stringify(results), row.id);
    });
    return { ok: true, id: row.id, status: "executed", results };
  }

  cancelProposal(userId, id) {
    const row = this.db.prepare("SELECT * FROM ai_proposals WHERE id = ? AND user_id = ?").get(String(id), userId);
    if (!row) throw notFound("待确认操作不存在");
    if (row.status !== "pending") return { ok: true, status: row.status };
    this.db.prepare("UPDATE ai_proposals SET status = 'cancelled' WHERE id = ?").run(row.id);
    return { ok: true, status: "cancelled" };
  }

  async chat(userId, { message, history = [], tzOffset = 0 } = {}) {
    const text = cleanInputText(message, 8000);
    if (!text) throw badRequest("请输入内容");
    rateLimit(`ai:${userId}`, 30, 60_000);
    const providers = this.providers();
    if (!providers.length) {
      return {
        reply: "管理员还没有配置 AI 服务。请到后端管理后台的「AI 服务」里添加 Base URL、API Key 和模型。",
        proposal: null,
        provider: null,
      };
    }
    const prior = (Array.isArray(history) ? history : [])
      .filter((m) => m && (m.role === "user" || m.role === "assistant") && m.content)
      .slice(-20)
      .map((m) => ({ role: m.role, content: String(m.content).slice(0, 4000) }));
    let lastError = null;
    for (const provider of providers) {
      try {
        return await this._chatWithProvider(userId, provider, text, prior, tzOffset);
      } catch (err) {
        lastError = err;
      }
    }
    return {
      reply: `AI 服务暂时不可用：${classError(lastError) || "未知错误"}`,
      proposal: null,
      provider: null,
      error: "ai_unavailable",
    };
  }

  async _chatWithProvider(userId, provider, text, prior, tzOffset) {
    const messages = [
      { role: "system", content: this._systemPrompt(userId, tzOffset) },
      ...prior,
      { role: "user", content: text },
    ];
    const actions = [];
    let finalContent = "";
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const data = await this._callProvider(provider, messages, TOOLS);
      const choice = data.choices[0] || {};
      const msg = choice.message || {};
      const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
      if (!toolCalls.length) {
        finalContent = String(msg.content || "").trim();
        break;
      }
      messages.push({
        role: "assistant",
        content: msg.content || "",
        tool_calls: toolCalls,
      });
      for (const call of toolCalls) {
        const name = call.function?.name || "";
        let args = {};
        try {
          args = call.function?.arguments ? JSON.parse(call.function.arguments) : {};
        } catch {
          messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ error: "参数不是合法 JSON" }) });
          continue;
        }
        try {
          if (READ_TOOLS.has(name)) {
            const result = this._readTool(userId, name, args);
            messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result).slice(0, 12000) });
          } else if (WRITE_TOOLS.has(name)) {
            if (actions.length >= config.aiMaxActions) throw badRequest(`一次最多提议 ${config.aiMaxActions} 个操作`);
            const action = this._propose(userId, name, args);
            actions.push(action);
            messages.push({
              role: "tool",
              tool_call_id: call.id,
              content: JSON.stringify({ ok: true, status: "pending_confirmation", actionId: action.id, summary: action.summary }),
            });
          } else {
            messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ error: `未知工具 ${name}` }) });
          }
        } catch (err) {
          messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ error: classError(err) }) });
        }
      }
    }
    if (!finalContent) {
      finalContent = actions.length
        ? `我准备了 ${actions.length} 个操作，请确认后执行。`
        : "我暂时没有生成有效回复，请换一种说法再试。";
    }
    const proposal = actions.length ? this._saveProposal(userId, actions) : null;
    return {
      reply: finalContent.slice(0, 8000),
      proposal,
      provider: { id: provider.id, name: provider.name, model: provider.model },
    };
  }
}

export function createAiService(db, store, teams, options) {
  return new AiService(db, store, teams, options);
}
