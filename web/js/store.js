
(function () {
  const KEY = "onefordone.app.v3";
  /* 旧版 Dida 存储键，改名后只读迁移，勿删 */
  const LEGACY = ["dida.app.v3", "dida.replica.v3", "dida.replica.v2"];

  const pad = (n) => String(n).padStart(2, "0");
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => dateKey(new Date());
  const addDays = (key, n) => {
    const d = key ? new Date(key + "T00:00:00") : new Date();
    d.setDate(d.getDate() + n);
    return dateKey(d);
  };
  const diffDays = (a, b) => {
    const da = new Date(a + "T00:00:00");
    const db = new Date(b + "T00:00:00");
    return Math.round((da - db) / 86400000);
  };
  // 距目标星期几还有几天（0=周日 … 6=周六），当天即 0
  const untilWeekday = (key, wd) => (wd - new Date(key + "T00:00:00").getDay() + 7) % 7;
  let _seq = 0;
  const uid = (p = "id") => `${p}_${Date.now().toString(36)}_${(_seq++).toString(36)}`;

  const WEEK_CN = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const WEEK_FULL = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

  /* ---------------- 默认值 ---------------- */
  const DEFAULT_SETTINGS = {
    theme: "system", accent: "#4772FA", sound: true, weekStart: 0, weekStartTouched: false, railCompact: false,
    dateFormat: "cn",          // cn | iso | slash
    smartParse: true,          // 快速添加智能识别
    newTask: { listId: "inbox", priority: 0, due: "none", remind: null },
    features: {
      today: true, calendar: true, matrix: false, habit: true, focus: true,
      search: true, countdown: false, ai: true, kanban: true,
    },
    featuresTouched: false,
    pomo: { pomo: 25, short: 5, long: 15, every: 4, autoNext: false, autoBreak: false, autoTimes: 0 },
    
    pomoSound: "none", pomoVolume: 100, pomoSoundDownloaded: ["none", "Clock"],
    lockPin: "",               // 应用锁 PIN（base64 存储）
    sort: { field: "order", dir: "asc" },
    doneRange: "all",          // today | week | month | all
    
    calendarHourHeight: 84,

    
    language: "zh", timeFormat: "system", weekStartMode: "sunday",
    enableLunar: true, showWeek: false, enableHoliday: true, enableTimeZone: false, recentTz: [],
    alternateCalendar: "none",
    smart: { dateParse: true, removeDateText: false, tagParse: true, removeTagText: false, urlParse: true },
    taskDefault: {
      date: "none", dateMode: "time", duration: "0", remindTime: "none", remindAllDay: "none",
      priority: 0, tags: [], listId: "", addTo: "inbox", overduePos: "top",
    },
    miniCalendar: false,
    
    kbSize: 1, kbShowAdd: false, showSubtasks: true, showCountdown: false,
    autoStart: false, autoStartTray: false,
    lockAfter: false, lockInterval: 5, lockWidget: true, lockMin: false,
    appearance: { interfaceStyle: "card", followSystem: true, themeId: "white", appIcon: "default" },
    
    display: { fontFamily: "system", fontSize: 14, showListColor: true, showCount: true, strikeDone: true, calCheckBox: true },
    
    habitStyle: "list",
    
    sticky: { color: "#FFF2AA", opacity: 100, fontSize: 14, pin: false, hideOnTaskbar: false, resetOnAlign: true, spacing: 8 },
    notification: {
      kind: "system", global: true, ring: "Jingle", completedSound: "none", volume: 60,
      email: "", emailOn: false,
    },
    autoAcceptInvite: false,
    widgets: [],
    about: { checkUpdate: true },
  };

  /* ---------------- 初始数据 ---------------- */
  function seed() {
    const t0 = today();
    const t1 = addDays(t0, 1);
    const t2 = addDays(t0, 2);
    const t3 = addDays(t0, 3);
    const t5 = addDays(t0, 5);
    const t_1 = addDays(t0, -1);

    const lists = [
      { id: "inbox", name: "收集箱", color: "#4772FA", icon: "inbox", order: 0, groupId: null, archived: false, columns: [] },
      { id: "work", name: "工作", color: "#4772FA", icon: "list", order: 1, groupId: "g_work", archived: false,
        columns: [{ id: "c_todo", name: "待办" }, { id: "c_doing", name: "进行中" }, { id: "c_review", name: "待验收" }] },
      { id: "life", name: "生活", color: "#00C598", icon: "list", order: 2, groupId: "g_life", archived: false,
        columns: [{ id: "c_todo", name: "待办" }, { id: "c_doing", name: "进行中" }] },
      { id: "study", name: "学习", color: "#8672D3", icon: "list", order: 3, groupId: "g_life", archived: false, columns: [] },
      { id: "reading", name: "读书清单", color: "#FAA80C", icon: "list", order: 4, groupId: "g_life", archived: false, columns: [] },
    ];
    const groups = [
      { id: "g_work", name: "工作区", order: 0, collapsed: false },
      { id: "g_life", name: "个人区", order: 1, collapsed: false },
    ];

    const tags = [
      { name: "重要", color: "#E13E39" },
      { name: "会议", color: "#4772FA" },
      { name: "阅读", color: "#8672D3" },
      { name: "健身", color: "#00C598" },
      { name: "灵感", color: "#FAA80C" },
    ];

    let o = 0;
    const T = () => (o += 1);
    const base = (extra) => ({
      due: null, dueTime: null, endTime: null, isAllDay: false, priority: 0, tags: [], note: "", subtasks: [],
      completed: false, doneAt: null, createdAt: Date.now(), repeatRule: null, remindOffset: null,
      remindersFired: [], attachments: [], comments: [], activity: [], columnId: null, pinned: false,
      ...extra,
    });

    const tasks = [
      base({
        id: uid("t"), title: "整理本周产品需求评审纪要", listId: "work", due: t0, priority: 1, order: T(),
        tags: ["会议"], note: "把评审结论同步到项目群，并把待确认项拆成子任务。",
        columnId: "c_doing",
        subtasks: [
          { id: uid("s"), title: "补全结论与负责人", done: true },
          { id: uid("s"), title: "拆解 3 个待确认项", done: false },
          { id: uid("s"), title: "同步到项目群", done: false },
        ],
        remindOffset: 30,
      }),
      base({
        id: uid("t"), title: "回复客户关于交付时间的邮件", listId: "work", due: t0, dueTime: "11:00", endTime: "11:30", order: T(),
        tags: ["重要"], columnId: "c_todo", remindOffset: 0,
      }),
      base({
        id: uid("t"), title: "下午 3 点与设计对齐新版首页", listId: "work", due: t0, dueTime: "15:00", endTime: "16:00",
        priority: 2, order: T(), tags: ["会议"], columnId: "c_todo", remindOffset: 15,
      }),
      base({
        id: uid("t"), title: "喝一杯水，起来活动 5 分钟", listId: "life", due: t0, order: T(),
        tags: ["健身"], completed: true, doneAt: Date.now() - 3600000,
      }),
      base({
        id: uid("t"), title: "买牛奶、鸡蛋和全麦面包", listId: "life", due: t0, order: T(),
        completed: true, doneAt: Date.now() - 7200000,
      }),
      base({
        id: uid("t"), title: "跑步 5 公里", listId: "life", due: t1, dueTime: "07:30", endTime: "08:15", order: T(), tags: ["健身"],
        repeatRule: { freq: "daily", interval: 1, weekdays: [], endType: "never", endCount: 0, endDate: null, count: 0 },
      }),
      base({
        id: uid("t"), title: "预约牙医复诊", listId: "life", due: t1, dueTime: "10:30", endTime: "11:15", priority: 2, order: T(), remindOffset: 60,
      }),
      base({
        id: uid("t"), title: "完成《深度工作》第 4 章并做笔记", listId: "reading", due: t2, priority: 2, order: T(),
        tags: ["阅读"], note: "重点：注意力残留、仪式感与深度工作的时间块。\n\n- [ ] 摘录 3 段\n- [ ] 写 200 字复盘",
      }),
      base({
        id: uid("t"), title: "准备季度复盘材料（数据 + 结论）", listId: "work", due: t3, dueTime: "09:30", endTime: "11:00", priority: 1, order: T(),
        tags: ["重要"], columnId: "c_doing",
        subtasks: [
          { id: uid("s"), title: "拉取 3 个月核心指标", done: false },
          { id: uid("s"), title: "整理问题清单", done: false },
        ],
      }),
      base({ id: uid("t"), title: "给爸妈打个电话", listId: "life", due: t3, order: T() }),
      base({
        id: uid("t"), title: "学习 Kotlin 协程基础（第 1-3 节）", listId: "study", due: t5, dueTime: "20:00", endTime: "21:30", priority: 2,
        order: T(), tags: ["阅读"],
      }),
      base({ id: uid("t"), title: "整理书桌与抽屉", listId: "life", order: T() }),
      base({
        id: uid("t"), title: "想法：做一个只记录「今天做成的事」的小工具", listId: "inbox",
        order: T(), tags: ["灵感"],
      }),
      base({
        id: uid("t"), title: "续费域名与云服务器", listId: "work", due: t_1, priority: 1, order: T(),
        tags: ["重要"], columnId: "c_review",
      }),
      base({
        id: uid("t"), title: "把上周的周报归档", listId: "work", due: t_1, order: T(),
        completed: true, doneAt: Date.now() - 86400000,
      }),
      base({
        id: uid("t"), title: "每周五整理收件箱", listId: "work", due: addDays(t0, untilWeekday(t0, 5)), dueTime: "17:00", endTime: "17:30", order: T(),
        repeatRule: { freq: "weekly", interval: 1, weekdays: [5], endType: "never", endCount: 0, endDate: null, count: 0 },
      }),
      base({
        id: uid("t"), title: "缴纳房租", listId: "life", due: today().slice(0, 8) + "01", priority: 1, order: T(),
        repeatRule: { freq: "monthly", interval: 1, weekdays: [], monthDay: 1, endType: "never", endCount: 0, endDate: null, count: 0 },
      }),
    ];

    const filters = [
      {
        id: "f_high", name: "高优先级", color: "#E13E39", match: "all",
        rules: [{ field: "priority", op: "eq", value: "2" }, { field: "completed", op: "eq", value: "false" }],
      },
      {
        id: "f_week", name: "本周重要", color: "#FAA80C", match: "all",
        rules: [{ field: "priority", op: "in", value: "1,2" }, { field: "due", op: "within", value: "7" }],
      },
    ];

    const templates = [
      {
        id: "tp_meeting", name: "会议纪要", title: "【会议】", priority: 1, tags: ["会议"], listId: "work",
        note: "## 结论\n\n## 待办\n\n- [ ] ", subtasks: [{ title: "会前材料" }, { title: "会后跟进" }],
      },
      {
        id: "tp_weekly", name: "周复盘", title: "本周复盘", priority: 1, tags: [], listId: "work",
        note: "### 本周完成\n\n### 问题\n\n### 下周计划\n\n- [ ] ", subtasks: [],
        repeatRule: { freq: "weekly", interval: 1, weekdays: [5], endType: "never", endCount: 0, endDate: null, count: 0 },
      },
    ];

    const SECTION_STEP = 268435456;
    const hsMorning = { id: uid("hs"), name: "_morning", sortOrder: SECTION_STEP, open: true };
    const hsAfternoon = { id: uid("hs"), name: "_afternoon", sortOrder: SECTION_STEP * 2, open: true };
    const hsNight = { id: uid("hs"), name: "_night", sortOrder: SECTION_STEP * 3, open: true };
    const habitSections = [hsMorning, hsAfternoon, hsNight];

    const habits = [
      { id: uid("h"), name: "早起 7:00", icon: "🌅", color: "#FAA80C", goal: 7, type: "boolean",
        sectionId: hsMorning.id, sortOrder: SECTION_STEP,
        createdAt: addDays(t0, -46), log: [t0, addDays(t0, -1), addDays(t0, -2)] },
      { id: uid("h"), name: "阅读 30 分钟", icon: "📖", color: "#8672D3", goal: 7, type: "boolean",
        sectionId: hsNight.id, sortOrder: SECTION_STEP,
        createdAt: addDays(t0, -30), log: [t0, addDays(t0, -1), addDays(t0, -3)] },
      { id: uid("h"), name: "健身", icon: "🏃", color: "#00C598", goal: 4, type: "boolean",
        sortOrder: SECTION_STEP,
        createdAt: addDays(t0, -60), log: [addDays(t0, -2), addDays(t0, -5), addDays(t0, -7)] },
      { id: uid("h"), name: "喝够 8 杯水", icon: "💧", color: "#4772FA", goal: 7, type: "count",
        target: 8, unit: "杯", createdAt: addDays(t0, -21),
        log: [t0, addDays(t0, -1), addDays(t0, -2), addDays(t0, -3)],
        logs: { [t0]: 8, [addDays(t0, -1)]: 6, [addDays(t0, -2)]: 8, [addDays(t0, -3)]: 5 } },
    ];

    const countdowns = [
      { id: uid("c"), name: "项目上线", date: addDays(t0, 18), color: "#4772FA", type: "countdown" },
      { id: uid("c"), name: "春节", date: "2027-02-06", color: "#E13E39", type: "countdown" },
      { id: uid("c"), name: "年假去日本", date: addDays(t0, 63), color: "#00C598", type: "countdown" },
      { id: uid("c"), name: "生日", date: "2026-12-09", color: "#8672D3", type: "birthday", yearly: true },
    ];

    return {
      tasks, lists, groups, tags, filters, templates, habits, habitSections, countdowns,
      calendars: [{
        id: uid("cal"), name: "中国大陆节假日", url: "", kind: "holiday",
        color: "#35D870", showStatus: "show", reminder: false,
        events: [], updatedAt: 0, error: "",
      }],
      
      calArchived: [], calHidden: [],
      matrix: defaultMatrix(),
      account: null,
      settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
      ui: {
        view: "today", listId: null, tag: null, filterId: null, selectedTask: null,
        selectedHabit: null, habitDate: t0, habitDisplayMode: 0, habitPivot: t0.slice(0, 7),
        habitMonth: t0.slice(0, 7), habitStreakBest: false,   // false=当前连续 / true=最高连续（对应 _showCurrentStreak）
        calendarMode: "month", calMode: "month", calCursor: t0, calSelected: t0,
        calMultiDays: 3, calMultiWeeks: 2, calSideOpen: false,   
        calSideBootstrapped: true,
        
        calFilter: { groups: [], lists: [], tags: [], filters: [], cals: [] },
        calFilterOpen: { groups: true, lists: true, tags: true, filters: true, cals: true },
        kanbanMode: "list", kanbanListId: "work",
        sort: { field: "order", dir: "asc" },
        doneRange: "all", selectedIds: [], doneCollapsed: false,
      },
      focus: { preset: 25, remain: 25 * 60, elapsed: 0, running: false, phase: "waiting",
        breakMin: 5, breakRemain: null, todayCount: 0, totalMin: 0, mode: "countdown", taskId: null,
        note: "", log: [
          { id: "fo1", date: t0, start: "09:10", end: "09:35", minutes: 25, taskId: null, note: "", mode: "countdown" },
          { id: "fo2", date: t0, start: "10:02", end: "10:27", minutes: 25, taskId: null, note: "", mode: "countdown" },
          { id: "fo3", date: addDays(t0, -1), start: "14:00", end: "14:50", minutes: 50, taskId: null, note: "", mode: "stopwatch" },
        ] },
      version: 3,
    };
  }

  /* ---------------- 迁移 ---------------- */
  function normalizeTask(t) {
    const d = {
      due: null, dueTime: null, endTime: null, isAllDay: false, priority: 0, tags: [], note: "", subtasks: [],
      completed: false, doneAt: null, createdAt: Date.now(), repeatRule: null, remindOffset: null,
      remindersFired: [], attachments: [], comments: [], activity: [], columnId: null, pinned: false,
    };
    Object.assign(d, t);
    if (typeof t.repeat === "string" && t.repeat && !d.repeatRule) {
      const map = { 每天: "daily", 每周: "weekly", 每月: "monthly", 每年: "yearly", 工作日: "weekday" };
      d.repeatRule = {
        freq: map[t.repeat] || "daily", interval: 1, weekdays: [],
        endType: "never", endCount: 0, endDate: null, count: 0,
      };
    }
    delete d.repeat;
    if (!Array.isArray(d.remindersFired)) d.remindersFired = [];
    if (!Array.isArray(d.attachments)) d.attachments = [];
    if (!Array.isArray(d.comments)) d.comments = [];
    if (!Array.isArray(d.activity)) d.activity = [];
    return d;
  }

  function normalizeHabit(h) {
    /* 先保留全部未知字段（freq / reminders / recordAfter / notes / scores …），再规范化已知项；
       原实现只白名单拷贝，重新加载会把「打卡后记录日志」等设置丢掉 */
    return Object.assign({}, h, {
      id: h.id, name: h.name || "习惯", icon: h.icon || "✅", color: h.color || "#4772FA",
      goal: h.goal || 7, type: h.type || "boolean", target: h.target || 1, unit: h.unit || "次",
      createdAt: h.createdAt || (h.log && h.log[0]) || today(),
      archived: !!h.archived, note: h.note || "",
      sectionId: h.sectionId || null,
      sortOrder: Number(h.sortOrder) || 0,
      log: Array.isArray(h.log) ? [...new Set(h.log)].sort() : [],
      logs: h.logs || {},
      /* HabitRecordModel 的两列：Content 与 Emoji（Score）；日期为 key */
      notes: h.notes || {}, scores: h.scores || {},
      recordAfter: !!h.recordAfter,
    });
  }

  /* 分组归一化：Id / Name / SortOrder / IsOpen（HabitSectionModel） */
  function normalizeSection(s, i) {
    return {
      id: s.id,
      name: s.name || "分组",
      sortOrder: Number(s.sortOrder) || (i + 1) * 268435456,
      open: s.open !== false,
    };
  }

  function migrate(old) {
    const s = seed();
    s.tasks = (old.tasks || []).map(normalizeTask);
    s.lists = (old.lists || s.lists).map((l) => ({ archived: false, groupId: null, columns: [], ...l }));
    if (old.tags) s.tags = old.tags;
    if (old.habits) s.habits = old.habits.map(normalizeHabit);
    if (old.countdowns) s.countdowns = old.countdowns;
    if (old.focus) s.focus = { ...s.focus, ...old.focus };
    if (old.settings) s.settings = { ...s.settings, ...old.settings };
    if (old.ui) s.ui = { ...s.ui, ...old.ui, selectedIds: [] };
    s.filters = old.filters || s.filters;
    s.templates = old.templates || s.templates;
    s.groups = old.groups || s.groups;
    if (old.matrix) s.matrix = old.matrix;
    s.version = 3;
    return s;
  }

  
  function defaultMatrixQuads() {
    const mk = (level, prios) => ({
      level, name: "",
      rule: { lists: [], tags: [], dates: [], prios, assignees: [], types: [] },
    });
    return [mk(1, [2]), mk(2, [1]), mk(3, [3]), mk(4, [0])];
  }
  function defaultMatrix() {
    return { activeId: "mx1", profiles: [{ id: "mx1", name: "", quads: defaultMatrixQuads() }] };
  }

  /* 旧版“完成重复任务→复制下一实例”在反复勾选/取消后会留下同一任务的多个活动副本
     （order 只差 0.001 的克隆链）。把它们收回成历史完成项：保留 due 最新的那条继续重复，
     其余清掉 repeatRule 并标记完成，日历不再每天叠 N 条同色任务。 */
  function dedupeRepeatClones() {
    const groups = new Map();
    state.tasks.forEach((t) => {
      if (t.completed || !t.repeatRule || !t.due) return;
      if ((t.note || "").trim() || (t.subtasks || []).length || (t.comments || []).length || (t.attachments || []).length) return;
      const r = t.repeatRule;
      const sig = JSON.stringify([t.title, t.listId, r.freq, r.interval || 1, r.weekdays || [],
        r.monthDay || "", r.monthMode || "", t.tags || []]);
      if (!groups.has(sig)) groups.set(sig, []);
      groups.get(sig).push(t);
    });
    let changed = false;
    groups.forEach((list) => {
      if (list.length < 2) return;
      /* 只处理 order 紧邻的克隆链，用户手动建的同名任务（order 相差远）不动 */
      const orders = list.map((t) => Number(t.order) || 0);
      if (Math.max(...orders) - Math.min(...orders) > 0.05) return;
      const sorted = [...list].sort((a, b) => String(b.due || "").localeCompare(String(a.due || "")));
      const keep = sorted[0];
      sorted.slice(1).forEach((t) => {
        t.completed = true;
        t.doneAt = t.doneAt || new Date(t.due + "T23:59:00").getTime();
        t.repeatRule = null;
        delete t.repeatChild;
        delete t.repeatParent;
        changed = true;
      });
      delete keep.repeatParent;
    });
    return changed;
  }

  /* ---------------- 持久化 ---------------- */
  let state;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      state = JSON.parse(raw);
      if (!state || state.version !== 3) state = migrate(state || {});
    } else {
      let legacy = null;
      for (const k of LEGACY) {
        const r = localStorage.getItem(k);
        if (r) { try { legacy = JSON.parse(r); } catch (e) {} break; }
      }
      state = legacy ? migrate(legacy) : seed();
    }
    state.tasks = state.tasks.map(normalizeTask);
    /* 一次性清理旧版重复任务完成/取消留下的克隆链 */
    if (!state.repeatDedupe) {
      dedupeRepeatClones();
      state.repeatDedupe = 1;
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    }
    /* 习惯分组表 + 旧数据迁移（早期把分组名直接塞在 habit.section 上） */
    state.habitSections = (state.habitSections || []).map(normalizeSection);
    {
      const legacyNames = [...new Set((state.habits || []).map((h) => String(h.section || "").trim()).filter(Boolean))];
      legacyNames.forEach((name) => {
        if (state.habitSections.some((s) => s.name === name)) return;
        const max = state.habitSections.reduce((m, s) => Math.max(m, s.sortOrder), 0);
        state.habitSections.push({ id: uid("hs"), name, sortOrder: max + 268435456, open: true });
      });
      (state.habits || []).forEach((h) => {
        const nm = String(h.section || "").trim();
        if (nm && !h.sectionId) {
          const sec = state.habitSections.find((s) => s.name === nm);
          if (sec) h.sectionId = sec.id;
        }
        delete h.section;
      });
    }
    state.habits = (state.habits || []).map(normalizeHabit);
    if (state.focus && !state.focus.running) state.focus.fromRelax = false;
    state.settings = { ...JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), ...state.settings };
    
    if (state.settings.weekStartTouched !== true) {
      state.settings.weekStart = 0;
      state.settings.weekStartMode = "sunday";
    }
    state.settings.features = { ...DEFAULT_SETTINGS.features, ...(state.settings.features || {}) };
    
    if (state.settings.featuresTouched !== true) {
      state.settings.features = { ...DEFAULT_SETTINGS.features };
    }
    /* 旧数据即使点过功能开关，也一次性把这三个非默认项关掉；之后再尊重用户设置。 */
    if (state.settings.railAlignedV2 !== true) {
      state.settings.features = {
        ...DEFAULT_SETTINGS.features,
        ...(state.settings.features || {}),
        matrix: false,
        countdown: false,
        ai: false,
      };
      state.settings.railAlignedV2 = true;
    }
    
    if (state.settings.calendarExtendedAlignedV1 !== true) {
      state.settings.enableLunar = true;
      state.settings.enableHoliday = true;
      state.settings.calendarExtendedAlignedV1 = true;
    }
    state.settings.newTask = { ...DEFAULT_SETTINGS.newTask, ...(state.settings.newTask || {}) };
    state.settings.pomo = { ...DEFAULT_SETTINGS.pomo, ...(state.settings.pomo || {}) };
    state.settings.smart = { ...DEFAULT_SETTINGS.smart, ...(state.settings.smart || {}) };
    state.settings.taskDefault = { ...DEFAULT_SETTINGS.taskDefault, ...(state.settings.taskDefault || {}) };
    state.settings.appearance = { ...DEFAULT_SETTINGS.appearance, ...(state.settings.appearance || {}) };
    state.settings.display = { ...DEFAULT_SETTINGS.display, ...(state.settings.display || {}) };
    state.settings.sticky = { ...DEFAULT_SETTINGS.sticky, ...(state.settings.sticky || {}) };
    if (state.settings.sticky.color === "#FFF3A3") state.settings.sticky.color = "#FFF2AA";
    state.settings.notification = { ...DEFAULT_SETTINGS.notification, ...(state.settings.notification || {}) };
    state.settings.about = { ...DEFAULT_SETTINGS.about, ...(state.settings.about || {}) };
    if (!Array.isArray(state.settings.widgets)) state.settings.widgets = [];
    if (!state.filters) state.filters = [];
    if (!state.templates) state.templates = [];
    if (!state.groups) state.groups = [];
    /* 旧版本可能已经把 calSideBootstrapped 写成 true 且 calSideOpen 也展开过；
       V2 强制回正一次，之后用户手动打开保持。 */
    if (!state.ui.calSideBootstrappedV2) {
      state.ui.calSideOpen = false;
      state.ui.calSideBootstrapped = true;
      state.ui.calSideBootstrappedV2 = true;
    }
    if (!state.ui.calSideBootstrapped) {
      state.ui.calSideOpen = false;
      state.ui.calSideBootstrapped = true;
    }
    if (!state.ui.calFilter) state.ui.calFilter = { groups: [], lists: [], tags: [], filters: [], cals: [] };
    ["groups", "lists", "tags", "filters", "cals"].forEach((k) => {
      if (!Array.isArray(state.ui.calFilter[k])) state.ui.calFilter[k] = [];
    });
    if (!state.ui.calFilterOpen) state.ui.calFilterOpen = { groups: true, lists: true, tags: true, filters: true, cals: true };
    ["groups", "lists", "tags", "filters", "cals"].forEach((k) => {
      if (typeof state.ui.calFilterOpen[k] !== "boolean") state.ui.calFilterOpen[k] = true;
    });
    if (!state.ui.selectedIds) state.ui.selectedIds = [];
    if (!state.ui.habitDate) state.ui.habitDate = state.ui.today || today();
    if (state.ui.habitDisplayMode == null) state.ui.habitDisplayMode = 0;
    if (!state.ui.habitMonth) state.ui.habitMonth = today().slice(0, 7);
    if (state.ui.selectedHabit === undefined) state.ui.selectedHabit = null;
    if (!state.matrix || !Array.isArray(state.matrix.profiles) || !state.matrix.profiles.length) {
      state.matrix = defaultMatrix();
    }
    state.matrix.profiles.forEach((p) => {
      if (!Array.isArray(p.quads) || p.quads.length !== 4) p.quads = defaultMatrixQuads();
      p.quads.forEach((q) => { if (!q.rule) q.rule = {}; });
    });
    if (!state.matrix.profiles.some((p) => p.id === state.matrix.activeId)) {
      state.matrix.activeId = state.matrix.profiles[0].id;
    }
    if (state.ui.matrixShowDone === undefined) state.ui.matrixShowDone = false;
    /* 旧版把象限名放在 ui.quadNames（按 level），迁移到默认视图并清掉 */
    if (state.ui.quadNames) {
      const p0 = state.matrix.profiles[0];
      Object.keys(state.ui.quadNames).forEach((k) => {
        const q = p0.quads.find((x) => String(x.level) === String(k));
        if (q && !q.name) q.name = state.ui.quadNames[k];
      });
      delete state.ui.quadNames;
    }
  } catch (e) {
    state = seed();
  }

  const listeners = new Set();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    listeners.forEach((fn) => fn(state));
  }
  function reset() {
    state = seed();
    save();
  }

  /* ---------------- 查询 ---------------- */
  function tasksOf(filter) {
    const t = today();
    return state.tasks.filter((x) => {
      switch (filter) {
        
        case "today": return !!x.due && diffDays(x.due, t) <= 0;
        case "tomorrow": return !!x.due && diffDays(x.due, t) === 1;
        case "next7": return !!x.due && diffDays(x.due, t) <= 6;
        case "inbox": return x.listId === "inbox";
        case "all": return true;
        case "assigned": return false;   /* 本地无共享清单，指派给我恒为空 */
        case "overdue": return x.due && diffDays(x.due, t) < 0 && !x.completed;
        default:
          if (filter && filter.startsWith("list:")) return x.listId === filter.slice(5);
          return true;
      }
    });
  }
  const byOrder = (a, b) => (a.completed - b.completed) || (a.order - b.order) || (a.createdAt - b.createdAt);
  const listById = (id) => state.lists.find((l) => l.id === id) || state.lists[0] || { name: "收集箱", color: "#4772FA", id: "inbox" };
  const groupById = (id) => state.groups.find((g) => g.id === id) || null;

  const PRIO_RANK = { 2: 0, 1: 1, 3: 2, 0: 3 };
  function sortTasks(list, sort) {
    const s = sort || state.ui.sort || { field: "order", dir: "asc" };
    const dir = s.dir === "desc" ? -1 : 1;
    return list.slice().sort((a, b) => {
      if (!!a.completed !== !!b.completed) return a.completed ? 1 : -1;
      let r = 0;
      switch (s.field) {
        case "due":
          r = (a.due || "9999-99-99").localeCompare(b.due || "9999-99-99") ||
              (a.dueTime || "99:99").localeCompare(b.dueTime || "99:99");
          break;
        case "priority": r = PRIO_RANK[a.priority || 0] - PRIO_RANK[b.priority || 0]; break;
        case "title": r = String(a.title).localeCompare(String(b.title), "zh"); break;
        case "created": r = a.createdAt - b.createdAt; break;
        default: r = (a.order - b.order) || (a.createdAt - b.createdAt);
      }
      if (r === 0) r = (a.order - b.order) || (a.createdAt - b.createdAt);
      return r * dir;
    });
  }

  /* ---------------- 智能清单 ---------------- */
  const FILTER_FIELDS = {
    title: { label: "标题", ops: ["contains", "eq", "empty"] },
    listId: { label: "清单", ops: ["eq", "neq"] },
    tag: { label: "标签", ops: ["has", "not"] },
    priority: { label: "优先级", ops: ["eq", "neq", "in"] },
    due: { label: "日期", ops: ["eq", "before", "after", "within", "empty"] },
    completed: { label: "状态", ops: ["eq"] },
    note: { label: "备注", ops: ["contains", "empty"] },
  };
  const OP_LABEL = {
    contains: "包含", eq: "是", neq: "不是", has: "有", not: "没有",
    before: "早于", after: "晚于", within: "在范围内", empty: "为空", in: "属于",
  };
  function matchRule(task, r) {
    const v = r.value;
    switch (r.field) {
      case "title":
        if (r.op === "contains") return String(task.title || "").toLowerCase().includes(String(v || "").toLowerCase());
        if (r.op === "eq") return task.title === v;
        if (r.op === "empty") return !task.title;
        return true;
      case "listId": return r.op === "neq" ? task.listId !== v : task.listId === v;
      case "tag": return r.op === "not" ? !(task.tags || []).includes(v) : (task.tags || []).includes(v);
      case "priority": {
        if (r.op === "in") return String(v).split(",").map((x) => x.trim()).includes(String(task.priority || 0));
        return r.op === "neq" ? String(task.priority || 0) !== String(v) : String(task.priority || 0) === String(v);
      }
      case "due": {
        if (r.op === "empty") return !task.due;
        if (!task.due) return false;
        if (r.op === "eq") return task.due === v;
        if (r.op === "before") return task.due < v;
        if (r.op === "after") return task.due > v;
        if (r.op === "within") {
          const d = diffDays(task.due, today());
          return d >= 0 && d <= Number(v || 7);
        }
        return true;
      }
      case "completed": return String(!!task.completed) === String(v);
      case "note":
        if (r.op === "empty") return !task.note;
        return String(task.note || "").toLowerCase().includes(String(v || "").toLowerCase());
      default: return true;
    }
  }
  function matchNormal(task, n) {
    if (!n) return true;
    if (n.lists && n.lists.length && !n.lists.includes(task.listId)) return false;
    if (n.tags && n.tags.length && !n.tags.some((t) => (task.tags || []).includes(t))) return false;
    if (n.prios && n.prios.length && !n.prios.includes(Number(task.priority || 0))) return false;
    if (n.types && n.types.length && !n.types.includes(task.note ? "note" : "task")) return false;
    if (n.assignees && n.assignees.length && !n.assignees.includes("none")) return false;
    if (n.keyword) {
      const hay = `${task.title || ""} ${task.note || ""}`.toLowerCase();
      if (!hay.includes(String(n.keyword).toLowerCase())) return false;
    }
    if (n.dates && n.dates.length) {
      const ok = n.dates.some((k) => {
        if (k === "none") return !task.due;
        if (k === "overdue") return !!task.due && task.due < today() && !task.completed;
        if (k === "today") return task.due === today();
        if (k === "tomorrow") return task.due === addDays(today(), 1);
        if (k === "week") { const d = diffDays(task.due, today()); return d >= 0 && d <= 7; }
        if (k.indexOf("date:") === 0) return task.due === k.slice(5);
        return true;
      });
      if (!ok) return false;
    }
    return true;
  }
  function matchFilter(task, filter) {
    if (!filter) return true;
    if (filter.mode === "normal") return matchNormal(task, filter.normal);
    if (!filter.rules || !filter.rules.length) return true;
    const results = filter.rules.map((r) => matchRule(task, r));
    return filter.match === "any" ? results.some(Boolean) : results.every(Boolean);
  }

  
  const FREQ_LABEL = { daily: "每天", weekday: "每个工作日", weekly: "每周", monthly: "每月", yearly: "每年" };
  
  const RR_ORD = ["第1个", "第2个", "第3个", "第4个", "第5个", "最后一个"];
  const RR_DOW_CN = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const RR_DOW_ICS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  
  const RR_FLAG = {
    workdays: "RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=WE,MO,TU,TH,FR",
    weekend: "RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=SA,SU",
    officialHolidays: "RRULE:FREQ=DAILY;INTERVAL=1;TT_SKIP=OFFICIAL_WORKDAY",
    officialWorkdays: "RRULE:FREQ=DAILY;INTERVAL=1;TT_SKIP=HOLIDAY,WEEKEND",
  };
  function lunarApi() {
    return typeof window !== "undefined" ? window.Lunar : null;
  }
  function wrkDay(key) {
    const L = lunarApi();
    if (L && L.isWorkday) return L.isWorkday(key);
    const w = new Date(`${key}T00:00:00`).getDay();
    return w >= 1 && w <= 5;
  }
  function holDay(key) {
    const L = lunarApi();
    return !!(L && L.isHoliday && L.isHoliday(key));
  }
  function rrDaysText(days) {
    return days.map((d) => RR_DOW_CN[d]).join(", ");
  }
  function rrMonthDayText(days) {
    /* GetMonthDayString：1日..31日（OneMonthDay 数组），-1 = 最后一天 */
    return days.map((d) => (d === -1 ? "最后一天" : `${d}日`)).join(", ");
  }
  function repeatLabel(rule, showDesc) {
    if (!rule) return "";
    const n = Math.max(1, rule.interval || 1);
    let s = "";
    
    if (rule.lunar) {
      const L = lunarApi();
      const ld = (rule.monthDays || [])[0] || rule.monthDay || 1;
      const dTxt = L ? L.dayName(ld) : `${ld}日`;
      if (rule.freq === "yearly") {
        const lm = (rule.months || [])[0] || 1;
        const mTxt = L ? L.monthName(lm) : `${lm}月`;
        return `农历每年 (${mTxt}${dTxt})`;
      }
      return `农历每月 (${dTxt})`;
    }
    
    if (rule.officialHolidays) return "法定节假日";
    if (rule.skipHoliday && rule.skipWeekend) return "法定工作日";
    if (rule.skipHoliday && rule.freq === "daily" && n === 1) return "跳过法定节假日";
    /* repeatFrom = 完成时间（RepeatFromCompleteTime*） */
    if (rule.from === "done") {
      const u = { daily: "天", weekly: "周", monthly: "月", yearly: "年" }[rule.freq] || "天";
      return `任务完成${n}${u}后`;
    }
    if (rule.freq === "daily") s = n === 1 ? "每天" : `每 ${n} 天`;
    else if (rule.freq === "weekday") s = "每个工作日";
    else if (rule.freq === "weekly") {
      const wd = (rule.weekdays || []).slice().sort((a, b) => a - b);
      if (n > 1) s = `每${n}周 ${rrDaysText(wd)}`;
      else if (!wd.length) s = "每周";
      else s = `每周的${rrDaysText(wd)}`;
    } else if (rule.freq === "monthly") {
      /* CustomRepeatDialog：按日期（可多选，-1 = 最后一天）/ 按星期（第几个周X）/ 按工作日 */
      if (rule.monthMode === "week" && rule.weekOrd) {
        const ord = RR_ORD[rule.weekOrd === -1 ? 5 : rule.weekOrd - 1] || RR_ORD[0];
        s = n === 1 ? `每月的${ord}${RR_DOW_CN[rule.weekday || 0]}` : `每${n}个月的${ord}${RR_DOW_CN[rule.weekday || 0]}`;
      } else if (rule.monthMode === "workday") {
        /* MonthlyFirstWorkday / EveryMonthFirstWorkday / MonthlyLastWorkday / EveryMonthLastWorkday */
        if (rule.workday === -1) s = n === 1 ? "每月最后一个工作日" : `每${n}月最后1个工作日`;
        else s = n === 1 ? "每月第一个工作日" : `每${n}月第1个工作日`;
      } else {
        const days = (rule.monthDays || (rule.monthDay ? [rule.monthDay] : [])).slice().sort((a, b) => a - b);
        const txt = days.length ? rrMonthDayText(days) : "";
        s = n === 1 ? `每月的${txt}` : `每${n}个月的${txt}`;
        if (!txt) s = n === 1 ? "每月" : `每 ${n} 个月`;
      }
    } else if (rule.freq === "yearly") {
      const base = n > 1 ? `每${n}年` : "每年";
      const m = (rule.months || [])[0];
      const mTxt = m ? `${m}月` : "";
      if (m && rule.monthMode === "week" && rule.weekOrd) {
        const ord = RR_ORD[rule.weekOrd === -1 ? 5 : rule.weekOrd - 1] || RR_ORD[0];
        s = `${base}${mTxt}的${ord}${RR_DOW_CN[rule.weekday || 0]}`;
      } else if (m && (rule.monthDays || []).length) {
        const d = (rule.monthDays || [])[0];
        s = `${base}的${mTxt}${d === -1 ? "最后一天" : `${d}日`}`;
      } else s = base;
    }
    if (showDesc && rule.descDate) s += ` (${rule.descDate})`;
    return s;
  }
  /* GetUntilText：COUNT → InCountTimes「重复N次后结束」，UNTIL → Until「直到yyyy/M/d」 */
  function repeatEndLabel(rule) {
    if (!rule) return "";
    if (rule.endType === "count") return `重复${rule.endCount || 1}次后结束`;
    if (rule.endType === "date" && rule.endDate) return `直到${String(rule.endDate).replace(/-/g, "/")}`;
    return "";
  }
  /* ---------------- RRULE 序列化（CustomRepeatDialog.GetRepeatFlag） ---------------- */
  function rruleOf(rule) {
    if (!rule) return "";
    const n0 = Math.max(1, rule.interval || 1);
    
    if (rule.lunar) {
      const lp = [`FREQ=${rule.freq === "yearly" ? "YEARLY" : "MONTHLY"}`, `INTERVAL=${n0}`];
      if (rule.endType === "count" && rule.endCount) lp.push(`COUNT=${rule.endCount}`);
      else if (rule.endType === "date" && rule.endDate) lp.push(`UNTIL=${String(rule.endDate).replace(/-/g, "")}`);
      if (rule.freq === "yearly") lp.push(`BYMONTH=${(rule.months && rule.months[0]) || 1}`);
      lp.push(`BYMONTHDAY=${(rule.monthDays && rule.monthDays[0]) || rule.monthDay || 1}`);
      return "LUNAR:" + lp.join(";");
    }
    /* 内置旗标优先：法定节假日 / 法定工作日 / 工作日 / 周末 */
    if (rule.officialHolidays) return RR_FLAG.officialHolidays;
    if (rule.freq === "weekday") return RR_FLAG.workdays;
    if (rule.skipHoliday && rule.skipWeekend) return RR_FLAG.officialWorkdays;
    if (rule.skipWeekend && !rule.skipHoliday && rule.freq === "weekly" &&
      (rule.weekdays || []).length === 2 && rule.weekdays.includes(0) && rule.weekdays.includes(6)) return RR_FLAG.weekend;
    const n = Math.max(1, rule.interval || 1);
    const freq = { daily: "DAILY", weekly: "WEEKLY", monthly: "MONTHLY", yearly: "YEARLY" }[rule.freq];
    if (!freq) return "";
    
    if (rule.freq === "monthly" && rule.monthMode === "workday") {
      return `RRULE:FREQ=MONTHLY;INTERVAL=${n};BYMONTHDAY=1;TT_WORKDAY=${rule.workday === -1 ? -1 : 1}`;
    }
    const p = [`FREQ=${freq}`, `INTERVAL=${n}`];
    if (rule.endType === "count" && rule.endCount) p.push(`COUNT=${rule.endCount}`);
    else if (rule.endType === "date" && rule.endDate) p.push(`UNTIL=${String(rule.endDate).replace(/-/g, "")}`);
    if (rule.freq === "weekly") {
      const wd = (rule.weekdays || []).slice().sort((a, b) => a - b);
      if (wd.length) p.push(`BYDAY=${wd.map((d) => RR_DOW_ICS[d]).join(",")}`);
    }
    /* 按月第 N 个周X / 按年：BYDAY 带序号（+1MO / -1FR），iCal BYDAY 序号语义 = BYSETPOS */
    const bydayOrd = (rule.monthMode === "week" && rule.weekOrd)
      ? `${rule.weekOrd === -1 ? -1 : Math.max(1, rule.weekOrd)}${RR_DOW_ICS[rule.weekday || 0]}` : "";
    if (bydayOrd && rule.freq !== "weekly") p.push(`BYDAY=${bydayOrd}`);
    if (rule.freq === "yearly") {
      const m = (rule.months || [])[0];
      if (m) p.push(`BYMONTH=${m}`);
    }
    if (rule.freq === "monthly" && rule.monthMode !== "week") {
      const days = (rule.monthDays || (rule.monthDay ? [rule.monthDay] : [])).slice().sort((a, b) => a - b);
      if (days.length) p.push(`BYMONTHDAY=${days.join(",")}`);
    }
    if (rule.freq === "yearly" && rule.monthMode !== "week") {
      const days = (rule.monthDays || (rule.monthDay ? [rule.monthDay] : [])).slice().sort((a, b) => a - b);
      if (days.length) p.push(`BYMONTHDAY=${days.join(",")}`);
    }
    /* 跳过项（GetRepeatFlag：TT_SKIP=HOLIDAY / WEEKEND / HOLIDAY,WEEKEND） */
    if (rule.skipHoliday && rule.skipWeekend) p.push("TT_SKIP=HOLIDAY,WEEKEND");
    else if (rule.skipHoliday) p.push("TT_SKIP=HOLIDAY");
    else if (rule.skipWeekend) p.push("TT_SKIP=WEEKEND");
    return "RRULE:" + p.join(";");
  }
  /* ---------------- RRULE 反解析（RRuleUtils / CustomRepeatDialog.LoadRepeatFlag） ---------------- */
  function ruleOfRRule(flag, from) {
    const s = String(flag || "").trim();
    if (!s || /FREQ\s*=\s*NONE/i.test(s)) return null;
    /* 农历前缀：LUNAR:FREQ=YEARLY;INTERVAL=1;BYMONTH=9;BYMONTHDAY=14（CalendarConverter.GetRepeatFlagType） */
    const lunar = /^LUNAR\s*:/i.test(s);
    const rule = { freq: "daily", interval: 1, weekdays: [], monthDays: [], months: [], monthMode: "day",
      weekOrd: 1, weekday: 0, workday: 1, skipHoliday: false, skipWeekend: false, from: from || "due",
      lunar: lunar, officialHolidays: false,
      endType: "never", endCount: 0, endDate: "", exDates: [] };
    const get = (k) => { const m = new RegExp(`(?:^|[;:])${k}=([^;]*)`, "i").exec(s); return m ? m[1] : ""; };
    
    const upper = s.toUpperCase();
    if (!lunar && /TT_WORKDAY\s*=/.test(upper)) { rule.freq = "monthly"; rule.monthMode = "workday";
      rule.workday = /TT_WORKDAY\s*=\s*-1/.test(upper) ? -1 : 1; }
    else if (!lunar && /TT_SKIP|WEEKEND|OFFICIAL_WORKDAY/.test(upper)) { rule.freq = "daily"; }
    const freq = (get("FREQ") || "").toUpperCase();
    if (lunar || !/TT_WORKDAY/.test(upper)) {
      if (freq === "WEEKLY") rule.freq = "weekly";
      else if (freq === "MONTHLY") rule.freq = "monthly";
      else if (freq === "YEARLY") rule.freq = "yearly";
      else if (freq === "DAILY") rule.freq = "daily";
    }
    rule.interval = Math.max(1, parseInt(get("INTERVAL") || "1", 10) || 1);
    const cnt = parseInt(get("COUNT") || "", 10);
    const until = get("UNTIL");
    if (cnt > 0) { rule.endType = "count"; rule.endCount = cnt; }
    else if (until) {
      const d = /^(\d{4})(\d{2})(\d{2})/.exec(until);
      if (d) { rule.endType = "date"; rule.endDate = `${d[1]}-${d[2]}-${d[3]}`; }
    }
    const byday = get("BYDAY");
    if (byday) {
      const parts = byday.split(",").map((x) => x.trim()).filter(Boolean);
      const plain = [], ord = [];
      parts.forEach((x) => {
        const m = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/i.exec(x);
        if (!m) return;
        const d = RR_DOW_ICS.indexOf(m[2].toUpperCase());
        if (m[1]) ord.push({ n: parseInt(m[1], 10), d });
        else plain.push(d);
      });
      if (rule.freq === "weekly") {
        rule.weekdays = plain.sort((a, b) => a - b);
        /* BYDAY=WE,MO,TU,TH,FR 或 TT_SKIP=WEEKEND 的 DAILY → 工作日 */
        if (upper.includes("RRULE:FREQ=WEEKLY") && plain.length === 5 &&
          [1, 2, 3, 4, 5].every((d) => plain.includes(d))) { rule.freq = "weekday"; rule.weekdays = []; }
        else if (plain.length === 2 && plain.includes(0) && plain.includes(6) && from === "2") { rule.freq = "weekday"; }
      } else if (ord.length) {
        rule.monthMode = "week";
        rule.weekOrd = ord[0].n === -1 ? -1 : Math.min(5, Math.max(1, ord[0].n));
        rule.weekday = ord[0].d;
      } else if (plain.length) {
        /* 无序号 BYDAY 在月/年规则里 = 这些星期几全部命中（BYDAY=MO,WE） */
        rule.weekdays = plain.sort((a, b) => a - b);
        if (rule.freq === "monthly" || rule.freq === "yearly") rule.byDayAll = true;
      }
    }
    const bmd = get("BYMONTHDAY");
    if (bmd && !(rule.freq === "monthly" && rule.monthMode === "workday")) {
      rule.monthDays = bmd.split(",").map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x));
      if (rule.freq === "monthly" || rule.freq === "yearly") rule.monthMode = rule.monthMode === "week" ? "week" : "day";
    }
    const bm = get("BYMONTH");
    if (bm) rule.months = bm.split(",").map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x));
    /* 标准 BYSETPOS（外部 ICS 才有）：与 BYDAY 组合时取第 N 个 */
    const bsp = get("BYSETPOS");
    if (bsp) {
      const v = parseInt(bsp.split(",")[0], 10);
      if (Number.isFinite(v)) {
        const ord = v === -1 ? -1 : Math.min(5, Math.max(1, v));
        if (rule.byDayAll && rule.weekdays.length === 5 && [1, 2, 3, 4, 5].every((d) => rule.weekdays.includes(d))) {
          /* BYDAY=MO..FR + BYSETPOS=±1 就是「第/最后一个工作日」（TT_WORKDAY 的 ICS 等价写法） */
          rule.monthMode = "workday"; rule.workday = ord === -1 ? -1 : 1; rule.weekdays = []; delete rule.byDayAll;
        } else {
          rule.monthMode = "week";
          rule.weekOrd = ord;
          if (rule.weekdays.length === 1) { rule.weekday = rule.weekdays[0]; rule.weekdays = []; }
          delete rule.byDayAll;
        }
      }
    }
    /* TT_SKIP：HOLIDAY / WEEKEND / HOLIDAY,WEEKEND */
    const skip = (get("TT_SKIP") || "").toUpperCase();
    if (skip) {
      rule.skipHoliday = skip.includes("HOLIDAY") && !skip.includes("OFFICIAL");
      rule.skipWeekend = skip.includes("WEEKEND");
      if (skip.includes("OFFICIAL_WORKDAY")) { rule.freq = "daily"; rule.skipHoliday = true; rule.officialHolidays = true; }
    }
    if (from === "2" && rule.freq === "daily" && rule.skipWeekend) rule.freq = "weekday";
    return rule;
  }
  /* 第 ord 个（-1 = 最后一个）周 wd 的日期（CustomRepeatDialog 的「按星期」） */
  function dowOfMonth(y, m, ord, wd) {
    if (ord === -1) {
      const last = new Date(y, m + 1, 0);
      return new Date(y, m, last.getDate() - ((last.getDay() - wd + 7) % 7));
    }
    const first = new Date(y, m, 1);
    return new Date(y, m, 1 + ((wd - first.getDay() + 7) % 7) + (Math.max(1, ord) - 1) * 7);
  }
  
  function edgeWorkday(y, m, last) {
    const d = last ? new Date(y, m + 1, 0) : new Date(y, m, 1);
    let guard = 0;
    while (!wrkDay(dateKey(d)) && guard++ < 45) d.setDate(d.getDate() + (last ? -1 : 1));
    return d;
  }
  /* 纯 pattern 步进：只按 FREQ/INTERVAL/BY* 求下一个候选日，不处理 TT_SKIP */
  function nextPatternDate(due, rule) {
    if (!due || !rule) return null;
    const d = new Date(due + "T00:00:00");
    const n = rule.interval || 1;
    const y = d.getFullYear(), m = d.getMonth();
    const dim = (yy, mm) => new Date(yy, mm + 1, 0).getDate();
    
    if (rule.lunar) {
      const L = lunarApi();
      if (!L || !L.lunar2solar || !L.solar2lunar) return null;
      const ld = (rule.monthDays || [])[0] || rule.monthDay || 1;
      const cur = L.solar2lunar(d);
      if (rule.freq === "yearly") {
        const lm = (rule.months || [])[0] || cur.m;
        let ly = cur.y;
        for (let guard = 0; guard < 60; guard++) {
          ly += n;
          const dt = L.lunar2solar(ly, lm, ld, false);
          if (dt && dateKey(dt) > due) return dateKey(dt);
        }
        return null;
      }
      const nx = L.addLunarMonths(cur.y, cur.m, cur.isLeap, n);
      const dt = nx && L.lunar2solar(nx.y, nx.m, ld, nx.isLeap);
      if (!dt || dateKey(dt) <= due) {
        const nx2 = nx && L.addLunarMonths(nx.y, nx.m, nx.isLeap, 1);
        const dt2 = nx2 && L.lunar2solar(nx2.y, nx2.m, ld, nx2.isLeap);
        return dt2 ? dateKey(dt2) : null;
      }
      return dateKey(dt);
    }
    if (rule.freq === "daily") d.setDate(d.getDate() + n);
    else if (rule.freq === "weekday") {
      /* 工作日旗标是纯 BYDAY=WE,MO,TU,TH,FR（不含 TT_SKIP），只跳周末；法定节假日由 skipAllowed 处理 */
      do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6);
    } else if (rule.freq === "weekly") {
      const wd = (rule.weekdays && rule.weekdays.length) ? rule.weekdays : [d.getDay()];
      for (let i = 1; i <= 7 * n + 7; i++) {
        const nd = new Date(d);
        nd.setDate(d.getDate() + i);
        if (wd.includes(nd.getDay())) return dateKey(nd);
      }
      return null;
    } else if (rule.freq === "monthly") {
      
      if (rule.monthMode === "week" && rule.weekOrd) {
        const sameM = dowOfMonth(y, m, rule.weekOrd, rule.weekday || 0);
        if (dateKey(sameM) > due) return dateKey(sameM);
        const nm = new Date(y, m + n, 1);
        return dateKey(dowOfMonth(nm.getFullYear(), nm.getMonth(), rule.weekOrd, rule.weekday || 0));
      }
      if (rule.monthMode === "workday") {
        const last = rule.workday === -1;
        const sameM = edgeWorkday(y, m, last);
        if (dateKey(sameM) > due) return dateKey(sameM);
        return dateKey(edgeWorkday(y, m + n, last));
      }
      /* 按日期：可多选（-1 = 最后一天）。同月还有更晚的日期就取它，否则跳到 +n 月 */
      const raw = (rule.monthDays && rule.monthDays.length) ? rule.monthDays
        : [rule.monthDay || d.getDate()];
      const norm = (mm) => raw.map((x) => (x === -1 ? dim(y, mm) : Math.min(x, dim(y, mm))))
        .sort((a, b) => a - b);
      const cur = d.getDate();
      const same = norm(m).find((x) => x > cur);
      if (same) return dateKey(new Date(y, m, same));
      const next = norm(m + n)[0];
      d.setTime(new Date(y, m + n, next).getTime());
    } else if (rule.freq === "yearly") {
      const mo = ((rule.months && rule.months[0]) || (m + 1)) - 1;
      const ny = y + n;
      if (rule.monthMode === "week" && rule.weekOrd) {
        const sameY = dowOfMonth(y, mo, rule.weekOrd, rule.weekday || 0);
        if (dateKey(sameY) > due) return dateKey(sameY);
        return dateKey(dowOfMonth(ny, mo, rule.weekOrd, rule.weekday || 0));
      }
      const raw = (rule.monthDays && rule.monthDays.length) ? rule.monthDays : [d.getDate()];
      const dayOf = (yy) => raw.map((x) => (x === -1 ? dim(yy, mo) : Math.min(x, dim(yy, mo)))).sort((a, b) => a - b)[0];
      const sameY = new Date(y, mo, dayOf(y));
      if (dateKey(sameY) > due) return dateKey(sameY);
      d.setTime(new Date(ny, mo, dayOf(ny)).getTime());
    }
    return dateKey(d);
  }
  
  function skipAllowed(key, rule) {
    if (rule.officialHolidays) return !wrkDay(key);
    if (rule.skipHoliday && rule.skipWeekend) return wrkDay(key);
    if (rule.skipWeekend) {
      const w = new Date(`${key}T00:00:00`).getDay();
      if (w === 0 || w === 6) return false;
    }
    if (rule.skipHoliday && holDay(key)) return false;
    return true;
  }
  function nextDueDate(due, rule) {
    if (!due || !rule) return null;
    const filtered = !!(rule.officialHolidays || rule.skipHoliday || rule.skipWeekend);
    let d = due, guard = 0;
    do {
      const nx = nextPatternDate(d, rule);
      if (!nx || nx <= d) return null;
      d = nx;
      if (!filtered || skipAllowed(d, rule)) return d;
    } while (guard++ < 400);
    return null;
  }
  function repeatEnded(task) {
    const r = task.repeatRule;
    if (!r) return true;
    if (r.endType === "count") return (r.count || 0) >= (r.endCount || 1);
    if (r.endType === "date") return task.due && r.endDate && task.due >= r.endDate;
    return false;
  }

  /* ---------------- 提醒 ---------------- */
  function reminderAt(task) {
    if (!task || task.remindOffset == null || !task.due) return null;
    const time = task.dueTime || "09:00";
    const base = new Date(`${task.due}T${time}:00`);
    return new Date(base.getTime() - Number(task.remindOffset) * 60000);
  }
  function fireKey(task) {
    return `${task.due}|${task.dueTime || ""}|${task.remindOffset}`;
  }

  /* ---------------- 修改 ---------------- */
  function logActivity(t, field, from, to) {
    if (!t) return;
    if (!Array.isArray(t.activity)) t.activity = [];
    t.activity.unshift({ at: Date.now(), field, from: from == null ? "" : String(from), to: to == null ? "" : String(to) });
    if (t.activity.length > 40) t.activity.length = 40;
  }

  function addTask(fields) {
    const defaults = state.settings.newTask || {};
    const t = normalizeTask({
      id: uid("t"), title: "未命名任务",
      listId: fields && fields.listId ? fields.listId : (defaults.listId || "inbox"),
      priority: defaults.priority || 0,
      due: defaults.due === "today" ? today() : defaults.due === "tomorrow" ? addDays(today(), 1) : null,
      order: -Date.now() / 1e6,
      ...(fields || {}),
    });
    t.createdAt = Date.now();
    if (!t.due && fields && fields.due === undefined && defaults.due === "today") t.due = today();
    if (t.remindOffset == null && defaults.remind != null) t.remindOffset = defaults.remind;
    state.tasks.unshift(t);
    save();
    return t;
  }

  function updateTask(id, patch) {
    const t = state.tasks.find((x) => x.id === id);
    if (!t) return;
    const watched = ["title", "due", "dueTime", "priority", "listId", "note", "completed"];
    watched.forEach((k) => {
      if (k in patch && String(t[k] == null ? "" : t[k]) !== String(patch[k] == null ? "" : patch[k])) {
        logActivity(t, k, t[k], patch[k]);
      }
    });
    Object.assign(t, patch);
    if (patch.due !== undefined || patch.dueTime !== undefined) t.remindersFired = [];
    save();
    return t;
  }

  function removeTask(id) {
    const i = state.tasks.findIndex((x) => x.id === id);
    if (i < 0) return null;
    const [t] = state.tasks.splice(i, 1);
    save();
    return t;
  }
  function removeMany(ids) {
    const set = new Set(ids);
    const removed = state.tasks.filter((t) => set.has(t.id));
    state.tasks = state.tasks.filter((t) => !set.has(t.id));
    save();
    return removed;
  }
  function updateMany(ids, patch) {
    const set = new Set(ids);
    state.tasks.forEach((t) => { if (set.has(t.id)) Object.assign(t, patch); });
    save();
  }

  function setDone(id, done) {
    const t = state.tasks.find((x) => x.id === id);
    if (!t) return;
    t.completed = done;
    t.doneAt = done ? Date.now() : null;
    logActivity(t, "completed", !done, done);
    // 重复任务：完成后滚动到下一次
    if (done && t.repeatRule && t.due) {
      const r = t.repeatRule;
      r.count = (r.count || 0) + 1;
      if (!repeatEnded(t) || (r.endType === "never")) {
        const nextDue = nextDueSkipping(t.due, r);
        if (nextDue) {
          /* 已有未完成的下一实例时不再复制（旧版反复勾选/取消会堆出多份每日重复） */
          const existing = t.repeatChild && state.tasks.find((x) => x.id === t.repeatChild && !x.completed);
          if (!existing) {
            const clone = JSON.parse(JSON.stringify(t));
            clone.id = uid("t");
            clone.completed = false;
            clone.doneAt = null;
            clone.due = nextDue;
            clone.createdAt = Date.now();
            clone.subtasks = (clone.subtasks || []).map((s) => ({ ...s, done: false }));
            clone.remindersFired = [];
            clone.activity = [];
            clone.comments = [];
            clone.order = t.order - 0.001;
            clone.repeatRule = { ...r, count: r.count };
            clone.repeatParent = t.id;
            delete clone.repeatChild;
            t.repeatChild = clone.id;
            state.tasks.push(clone);
          }
        }
      }
    }
    /* 取消完成：若下一实例是本次完成生成的、且还没被改动过，一并撤回，避免出现两个活动实例 */
    if (!done && t.repeatChild) {
      const child = state.tasks.find((x) => x.id === t.repeatChild);
      if (child && !child.completed && child.repeatParent === t.id) {
        state.tasks = state.tasks.filter((x) => x.id !== child.id);
      }
      t.repeatChild = null;
    }
    save();
  }
  function setDoneMany(ids, done) { ids.forEach((id) => setDone(id, done)); }

  function toggleSub(taskId, subId) {
    const t = state.tasks.find((x) => x.id === taskId);
    if (!t) return;
    const s = t.subtasks.find((x) => x.id === subId);
    if (s) s.done = !s.done;
    save();
  }
  function addSub(taskId, title) {
    const t = state.tasks.find((x) => x.id === taskId);
    if (!t || !title.trim()) return;
    t.subtasks.push({ id: uid("s"), title: title.trim(), done: false });
    save();
  }
  function removeSub(taskId, subId) {
    const t = state.tasks.find((x) => x.id === taskId);
    if (!t) return;
    t.subtasks = t.subtasks.filter((s) => s.id !== subId);
    save();
  }
  function setSubDate(taskId, subId, due, dueTime, remindOffset) {
    const t = state.tasks.find((x) => x.id === taskId);
    if (!t) return;
    const s = (t.subtasks || []).find((x) => x.id === subId);
    if (!s) return;
    s.due = due || null;
    s.dueTime = due ? (dueTime || null) : null;
    s.remindOffset = due ? (remindOffset == null ? null : remindOffset) : null;
    save();
  }

  
  function delayTask(taskId, mins) {
    const t = state.tasks.find((x) => x.id === taskId);
    if (!t || !t.due || !mins) return false;
    if (Math.abs(mins) < 1440 && !t.dueTime) return false;
    const [Y, M, D] = t.due.split("-").map(Number);
    const [h, mi] = (t.dueTime || "00:00").split(":").map(Number);
    const d = new Date(Y, M - 1, D, h, mi + mins);
    t.due = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if (t.dueTime) t.dueTime = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    t.remindersFired = [];
    save();
    return true;
  }

  /* ---------------- 四象限多视图 ---------------- */
  function matrixActive() {
    const m = state.matrix;
    if (!m) return null;
    return m.profiles.find((p) => p.id === m.activeId) || m.profiles[0];
  }
  function matrixQuads() {
    const p = matrixActive();
    return (p && Array.isArray(p.quads)) ? p.quads : [];
  }
  function matrixQuad(level) {
    return matrixQuads().find((q) => q.level === level) || { level, name: "", rule: {} };
  }

  function addList(name, color, groupId) {
    const l = {
      id: uid("l"), name, color: color || "#4772FA", icon: "list",
      order: state.lists.length, groupId: groupId || null, archived: false,
      columns: [{ id: uid("c"), name: "待办" }, { id: uid("c"), name: "进行中" }],
    };
    state.lists.push(l); save(); return l;
  }
  function updateList(id, patch) {
    const l = state.lists.find((x) => x.id === id);
    if (!l) return;
    Object.assign(l, patch); save(); return l;
  }
  function addGroup(name) {
    const g = { id: uid("g"), name, order: state.groups.length, collapsed: false };
    state.groups.push(g); save(); return g;
  }
  function addTag(name, parent = null, color = null) {
    if (!name) return name;
    if (!state.tags.find((t) => t.name === name)) {
      const palette = ["#E13E39", "#4772FA", "#00C598", "#8672D3", "#FAA80C", "#FF739F", "#59AFB2"];
      state.tags.push({
        name, color: color || palette[state.tags.length % palette.length],
        parent: parent || null,
      });
      save();
    }
    return name;
  }
  function tagFamily(name) {
    const out = [name];
    state.tags.filter((t) => t.parent === name).forEach((t) => out.push(t.name));
    return out;
  }
  function renameTag(from, to) {
    if (!to || from === to) return;
    state.tags.forEach((t) => { if (t.name === from) t.name = to; });
    state.tasks.forEach((t) => {
      if ((t.tags || []).includes(from)) t.tags = t.tags.map((x) => (x === from ? to : x));
    });
    addTag(to);
    save();
  }
  function removeTag(name) {
    state.tags = state.tags.filter((t) => t.name !== name);
    state.tasks.forEach((t) => { t.tags = (t.tags || []).filter((x) => x !== name); });
    save();
  }
  function mergeTags(from, to) {
    if (!to) return;
    state.tasks.forEach((t) => {
      if ((t.tags || []).includes(from)) {
        t.tags = [...new Set(t.tags.map((x) => (x === from ? to : x)))];
      }
    });
    state.tags = state.tags.filter((t) => t.name !== from);
    addTag(to);
    save();
  }
  function toggleHabit(id, day) {
    const h = state.habits.find((x) => x.id === id);
    if (!h) return false;
    h.log = h.log || [];
    const i = h.log.indexOf(day);
    if (i >= 0) { h.log.splice(i, 1); save(); return false; }
    h.log.push(day);
    h.log.sort();
    save();
    return true;
  }
  function habitSetDay(id, day, on) {
    const h = state.habits.find((x) => x.id === id);
    if (!h) return;
    h.log = h.log || [];
    if (on && !h.log.includes(day)) { h.log.push(day); h.log.sort(); }
    if (!on) h.log = h.log.filter((d) => d !== day);
    save();
  }
  function habitDayChecked(h, day) { return (h.log || []).includes(day); }
  /* 打卡增量（HabitService.CheckInHabit）：amount 累加到 logs[day]，布尔型恒为 1 */
  function habitAdd(id, day, amount) {
    const h = state.habits.find((x) => x.id === id);
    if (!h) return 0;
    h.log = h.log || []; h.logs = h.logs || {};
    const add = Number(amount);
    h.logs[day] = Math.max(0, Number(h.logs[day] || 0) + (isFinite(add) ? add : 0));
    if (!h.log.includes(day)) { h.log.push(day); h.log.sort(); }
    save();
    return h.logs[day];
  }
  /* 重置（HabitService.ResetCheckInHabit）：清掉当天记录 */
  function habitReset(id, day) {
    const h = state.habits.find((x) => x.id === id);
    if (!h) return;
    h.log = (h.log || []).filter((d) => d !== day);
    if (h.logs) delete h.logs[day];
    save();
  }
  function habitDayValue(h, day) {
    if (!(h.log || []).includes(day)) return 0;
    return Number((h.logs || {})[day] || 1);
  }
  /* ---------------- 打卡日志（HabitRecordModel：Stamp / Content / Emoji） ----------------
     Date 由 Stamp 还原；Content 是「记录日志」里的正文，Emoji 是 5 档心情 10/20/30/40/50。 */
  function habitRecordOf(h, day) {
    return {
      on: (h.log || []).includes(day),
      value: Number((h.logs || {})[day] || 0),
      content: (h.notes || {})[day] || "",
      score: Number((h.scores || {})[day] || 0),
    };
  }
  /* 保存（HabitService.SaveHabitCheckinRecord / AddCheckInRecord）：
     正文与心情都清空时等价于删除该条记录（EditHabitLogWindow.OnSaveClick 的 else 分支） */
  function habitSetRecord(id, day, patch) {
    const h = state.habits.find((x) => x.id === id);
    if (!h) return;
    h.notes = h.notes || {}; h.scores = h.scores || {};
    const content = String((patch && patch.content) || "").trim();
    const score = Number((patch && patch.score) || 0);
    if (content) h.notes[day] = content; else delete h.notes[day];
    if (score > 0) h.scores[day] = score; else delete h.scores[day];
    if (!content && !score) {
      h.log = (h.log || []).filter((d) => d !== day);
      if (h.logs) delete h.logs[day];
    } else if (!(h.log || []).includes(day)) {
      h.log = h.log || []; h.log.push(day); h.log.sort();
    }
    save();
  }
  function habitLogDays(h, ym) {
    const all = new Set([...(h.log || []), ...Object.keys(h.notes || {}), ...Object.keys(h.scores || {})]);
    return [...all].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && (!ym || d.startsWith(ym))).sort().reverse();
  }

  const SECTION_STEP = 268435456;
  const SECTION_OTHERS = "-1";
  const SECTION_NAMES = { _morning: "上午", _afternoon: "下午", _night: "晚上" };
  function sectionDisplay(s) { return s ? (SECTION_NAMES[s.name] || s.name) : "其他"; }
  function sectionList() { return [...(state.habitSections || [])].sort((a, b) => a.sortOrder - b.sortOrder); }
  function sectionById(id) {
    if (!id || id === SECTION_OTHERS) return null;
    return (state.habitSections || []).find((s) => s.id === id) || null;
  }
  function sectionNextOrder() {
    return (state.habitSections || []).reduce((m, s) => Math.max(m, s.sortOrder), 0) + SECTION_STEP;
  }
  /* HabitService.CheckSectionName：空名 / 重名 / 叫「其他」都拒绝；非法字符见 NameUtils.IsValidColumnName */
  function sectionCheckName(name, exceptId) {
    const n = String(name || "").trim();
    if (!n) return "分组名称不能为空";
    if ((state.habitSections || []).some((s) => s.id !== exceptId && (s.name === n || sectionDisplay(s) === n))) {
      return "分组名称已存在";
    }
    if (n === "其他" || n.toLowerCase() === "other") return "分组名称已存在";
    if (/["#:*?<>|/\\]/.test(n)) return '分组名称不能包含 \\ / " ： * ? <> 和 |';
    return "";
  }
  function sectionAdd(name, order) {
    const s = {
      id: uid("hs"), name: String(name || "").trim(),
      sortOrder: order == null ? sectionNextOrder() : Number(order), open: true,
    };
    state.habitSections.push(s);
    save();
    return s;
  }
  function sectionRename(id, name) {
    const s = (state.habitSections || []).find((x) => x.id === id);
    if (!s) return;
    s.name = String(name || "").trim();
    save();
  }
  function sectionSetOpen(id, open) {
    const s = (state.habitSections || []).find((x) => x.id === id);
    if (!s) return;
    s.open = !!open;
    save();
  }
  function sectionSetOrder(id, order) {
    const s = (state.habitSections || []).find((x) => x.id === id);
    if (!s) return;
    s.sortOrder = Number(order);
    save();
  }
  /* 删除分组：组内习惯全部移到「其他」（sectionId 置空） */
  function sectionDelete(id) {
    state.habits.forEach((h) => { if (h.sectionId === id) h.sectionId = null; });
    state.habitSections = (state.habitSections || []).filter((s) => s.id !== id);
    save();
  }
  function sectionHabits(id, list) {
    const arr = (list || state.habits).filter((h) => (id === SECTION_OTHERS
      ? !h.sectionId || h.sectionId === SECTION_OTHERS || !sectionById(h.sectionId)
      : h.sectionId === id));
    return arr.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  }
  function sectionSortBetween(front, next) {
    if (front == null && next == null) return null;
    if (front == null) return next - SECTION_STEP;
    if (next == null) return front + SECTION_STEP;
    return front + Math.floor((next - front) / 2);
  }

  /* 连续天数：从今天（今天未打卡则从昨天）向前数 */
  function habitStreak(h) {
    const log = new Set(h.log || []);
    let cur = today();
    if (!log.has(cur)) cur = addDays(cur, -1);
    let n = 0;
    while (log.has(cur)) { n++; cur = addDays(cur, -1); }
    return n;
  }
  function habitBestStreak(h) {
    const days = [...new Set(h.log || [])].sort();
    let best = 0, run = 0, prev = null;
    for (const d of days) {
      if (prev && diffDays(d, prev) === 1) run++;
      else run = 1;
      if (run > best) best = run;
      prev = d;
    }
    return best;
  }
  
  function weekStartOf(key) {
    const ws = (state && state.settings && state.settings.weekStart) || 0; // 0 = 周日（SettingsModel 默认 Sunday）
    const dow = new Date(key + "T00:00:00").getDay();
    return addDays(key, -(((dow - ws + 7) % 7)));
  }
  function habitPlanDays(h, ym) {
    const start = ym + "-01";
    const end = addDays(ym + "-01", new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate() - 1);
    const count = Math.max(1, h.goal || 1);
    const ws = weekStartOf(start), ws2 = weekStartOf(end);
    const sunday = addDays(ws, 6), sunday2 = addDays(ws2, 6);
    const weeks = Math.trunc(diffDays(ws2, sunday) / 7);
    let first = count, last = count;
    if (ws !== start || sunday2 !== end) {
      (h.log || []).forEach((d) => {
        if (first > 0 && d >= ws && d < start) first--;
        if (last > 0 && d <= sunday2 && d > end) last--;
      });
    }
    first = (ws !== ws2 || ws.slice(5, 7) !== start.slice(5, 7)) ? Math.min(first, diffDays(sunday, start) + 1) : 0;
    last = (ws !== ws2 || sunday2.slice(5, 7) !== end.slice(5, 7)) ? Math.min(last, diffDays(end, ws2) + 1) : 0;
    return Math.min(diffDays(end, start) + 1, weeks * count + first + last);
  }
  function habitStats(h) {
    const log = [...new Set(h.log || [])].sort();
    const ym = today().slice(0, 7);
    const monthLog = log.filter((d) => d.startsWith(ym));
    const val = (d) => (h.logs && h.logs[d]) || 1;
    const goal = h.type === "count" ? Math.max(1, h.target || 1) : 1;
    const round2 = (n) => Math.round(n * 100) / 100;
    const monthCheck = monthLog.filter((d) => val(d) >= goal).length;
    const plan = habitPlanDays(h, ym);
    return {
      monthCheck,
      totalCheck: log.length,
      monthGoal: round2(monthLog.reduce((a, d) => a + val(d), 0)),
      totalGoal: round2(log.reduce((a, d) => a + val(d), 0)),
      monthRate: plan <= 0 ? (monthCheck > 0 ? 100 : 0) : Math.round((monthCheck / plan) * 100),
      plan,
      streak: habitStreak(h),
      best: habitBestStreak(h),
      totalDays: log.length,
    };
  }
  function habitMonthly(h, ym) {
    // 返回某月每天的打卡次数（count 型取 value，boolean 取 1）
    const out = {};
    (h.log || []).forEach((d) => {
      if (!d.startsWith(ym)) return;
      const v = (h.logs && h.logs[d]) || 1;
      out[d] = v;
    });
    return out;
  }

  /* ---------------- 模板 ---------------- */
  function templateFromTask(taskId, name) {
    const t = state.tasks.find((x) => x.id === taskId);
    if (!t) return null;
    const tpl = {
      id: uid("tp"), name: name || t.title.slice(0, 12),
      title: t.title, priority: t.priority, tags: [...(t.tags || [])], listId: t.listId,
      note: t.note || "", subtasks: (t.subtasks || []).map((s) => ({ title: s.title })),
      repeatRule: t.repeatRule ? { ...t.repeatRule, count: 0 } : null,
    };
    state.templates.push(tpl); save(); return tpl;
  }
  function applyTemplate(tplId, listId) {
    const tp = state.templates.find((x) => x.id === tplId);
    if (!tp) return null;
    return addTask({
      title: tp.title, priority: tp.priority, tags: [...tp.tags], listId: listId || tp.listId,
      note: tp.note, repeatRule: tp.repeatRule ? { ...tp.repeatRule, count: 0 } : null,
      subtasks: (tp.subtasks || []).map((s) => ({ id: uid("s"), title: s.title, done: false })),
    });
  }
  function removeTemplate(id) {
    state.templates = state.templates.filter((x) => x.id !== id); save();
  }

  /* ---------------- 附件 / 评论 ---------------- */
  const MAX_ATTACH = 1.5 * 1024 * 1024;
  function addAttachment(taskId, file) {
    const t = state.tasks.find((x) => x.id === taskId);
    if (!t) return Promise.reject(new Error("任务不存在"));
    if (file.size > MAX_ATTACH) return Promise.reject(new Error("单个附件不能超过 1.5 MB（本地存储限制）"));
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const att = { id: uid("a"), name: file.name, size: file.size, type: file.type || "", data: fr.result, at: Date.now() };
        t.attachments = t.attachments || [];
        t.attachments.push(att);
        logActivity(t, "attachment", "", file.name);
        save();
        try { if (window.Cloud && window.Cloud.uploadAttachment) window.Cloud.uploadAttachment(taskId, att); } catch (e) {}
        resolve(att);
      };
      fr.onerror = () => reject(new Error("读取文件失败"));
      fr.readAsDataURL(file);
    });
  }
  function removeAttachment(taskId, attId) {
    const t = state.tasks.find((x) => x.id === taskId);
    if (!t) return;
    const removed = (t.attachments || []).find((a) => a.id === attId);
    t.attachments = (t.attachments || []).filter((a) => a.id !== attId);
    save();
    try { if (removed && window.Cloud && window.Cloud.deleteAttachment) window.Cloud.deleteAttachment(removed); } catch (e) {}
  }
  function addComment(taskId, text) {
    const t = state.tasks.find((x) => x.id === taskId);
    if (!t || !text.trim()) return;
    t.comments = t.comments || [];
    t.comments.push({ id: uid("cm"), text: text.trim(), at: Date.now() });
    save();
  }
  function removeComment(taskId, cmId) {
    const t = state.tasks.find((x) => x.id === taskId);
    if (!t) return;
    t.comments = (t.comments || []).filter((c) => c.id !== cmId);
    save();
  }

  /* ---------------- 快速添加解析 ---------------- */
  function parseQuickAdd(text) {
    let s = " " + text + " ";
    const out = {
      title: text.trim(), due: null, dueTime: null, priority: 0, tags: [], listId: null,
      repeatRule: null, remindOffset: null, isAllDay: true,
    };

    // #标签
    out.tags = [...s.matchAll(/#([^\s#]+)/g)].map((m) => m[1]);
    s = s.replace(/#[^\s#]+/g, " ");
    // ~清单
    const lm = s.match(/~([^\s~]+)/);
    if (lm) {
      const l = state.lists.find((x) => x.name === lm[1]);
      if (l) out.listId = l.id;
      s = s.replace(/~[^\s~]+/g, " ");
    }
    // 优先级
    if (/!(高|1)|!!!|!!/.test(s)) out.priority = 2;
    else if (/!(中|2)/.test(s)) out.priority = 1;
    else if (/!(低|3)/.test(s)) out.priority = 3;
    else if (/!\s*$/.test(s)) out.priority = 1;
    s = s.replace(/!\s*[高中低123]?/g, " ");

    // 提醒（提前 N 分钟 / 提醒）
    const rm = s.match(/提前\s*(\d+)\s*(分钟|分|小时|天)/);
    if (rm) {
      const n = +rm[1];
      out.remindOffset = rm[2].startsWith("小时") ? n * 60 : rm[2].startsWith("天") ? n * 1440 : n;
      s = s.replace(rm[0], " ");
    }

    // 时间
    const tm = s.match(/(\d{1,2})[:：](\d{2})/);
    if (tm) {
      out.dueTime = `${pad(+tm[1])}:${tm[2]}`;
      out.isAllDay = false;
      s = s.replace(tm[0], " ");
    }
    const tm2 = s.match(/(上午|中午|下午|晚上)\s*(\d{1,2})\s*[点时]/);
    if (tm2) {
      let h = +tm2[2];
      if (tm2[1] === "下午" || tm2[1] === "晚上") h = h < 12 ? h + 12 : h;
      out.dueTime = `${pad(h)}:00`;
      out.isAllDay = false;
      s = s.replace(tm2[0], " ");
    }

    // 日期
    const now = new Date();
    const dayMap = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };

    if (/大后天/.test(s)) { out.due = addDays(today(), 3); s = s.replace(/大后天/, " "); }
    else if (/后天/.test(s)) { out.due = addDays(today(), 2); s = s.replace(/后天/, " "); }
    else if (/明天|明日/.test(s)) { out.due = addDays(today(), 1); s = s.replace(/明天|明日/, " "); }
    else if (/今天|今日/.test(s)) { out.due = today(); s = s.replace(/今天|今日/, " "); }
    else if (/(\d+)\s*天后/.test(s)) {
      const m = s.match(/(\d+)\s*天后/);
      out.due = addDays(today(), +m[1]); s = s.replace(m[0], " ");
    } else if (/下周([一二三四五六日天])/.test(s)) {
      const m = s.match(/下周([一二三四五六日天])/);
      const delta = ((dayMap[m[1]] - now.getDay() + 7) % 7) + 7;
      out.due = addDays(today(), delta);
      s = s.replace(m[0], " ");
    } else if (/(本周|这周|周|星期|礼拜)([一二三四五六日天])/.test(s)) {
      const m = s.match(/(本周|这周|周|星期|礼拜)([一二三四五六日天])/);
      const delta = (dayMap[m[2]] - now.getDay() + 7) % 7;
      out.due = addDays(today(), delta);
      s = s.replace(m[0], " ");
    } else if (/(\d{1,2})月(\d{1,2})[日号]?/.test(s)) {
      const m = s.match(/(\d{1,2})月(\d{1,2})[日号]?/);
      const y = now.getFullYear();
      out.due = `${y}-${pad(+m[1])}-${pad(+m[2])}`;
      if (out.due < today()) out.due = `${y + 1}-${pad(+m[1])}-${pad(+m[2])}`;
      s = s.replace(m[0], " ");
    } else if (/(\d{4})-(\d{1,2})-(\d{1,2})/.test(s)) {
      const m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
      out.due = `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
      s = s.replace(m[0], " ");
    } else if (/月底/.test(s)) {
      const d = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      out.due = dateKey(d); s = s.replace(/月底/, " ");
    }

    // 重复
    const mkRule = (freq, extra) => ({ freq, interval: 1, weekdays: [], endType: "never", endCount: 0, endDate: null, count: 0, ...extra });
    if (/每个工作日|每工作日/.test(s)) { out.repeatRule = mkRule("weekday"); s = s.replace(/每个工作日|每工作日/, " "); }
    else if (/每天|每日/.test(s)) { out.repeatRule = mkRule("daily"); s = s.replace(/每天|每日/, " "); }
    else if (/每周([一二三四五六日天])/.test(s)) {
      const m = s.match(/每周([一二三四五六日天])/);
      out.repeatRule = mkRule("weekly", { weekdays: [dayMap[m[1]]] });
      s = s.replace(m[0], " ");
    } else if (/每周|每星期/.test(s)) { out.repeatRule = mkRule("weekly"); s = s.replace(/每周|每星期/, " "); }
    else if (/每月/.test(s)) { out.repeatRule = mkRule("monthly"); s = s.replace(/每月/, " "); }
    else if (/每年/.test(s)) { out.repeatRule = mkRule("yearly"); s = s.replace(/每年/, " "); }

    out.title = s.replace(/\s+/g, " ").trim() || text.trim();
    if (!out.repeatRule) delete out.repeatRule;
    return out;
  }

  /* ---------------- 展示辅助 ---------------- */
  function fmtDate(due, dueTime, fmt) {
    if (!due) return "";
    const dt = new Date(due + "T00:00:00");
    const f = fmt || (state.settings && state.settings.dateFormat) || "cn";
    const y = dt.getFullYear(), m = dt.getMonth() + 1, d = dt.getDate();
    let base;
    if (f === "iso") base = `${y}-${pad(m)}-${pad(d)}`;
    else if (f === "slash") base = `${y}/${m}/${d}`;
    else base = `${m}月${d}日`;
    if (dueTime) base += " " + dueTime;
    return base;
  }

  function dueLabel(due, dueTime) {
    if (!due) return "";
    const d = diffDays(due, today());
    let base;
    if (d === 0) base = "今天";
    else if (d === 1) base = "明天";
    else if (d === 2) base = "后天";
    else if (d === -1) base = "昨天";
    else if (d < 0) base = `${-d} 天前`;
    else if (d < 7) base = WEEK_CN[new Date(due + "T00:00:00").getDay()];
    else {
      const dt = new Date(due + "T00:00:00");
      const f = (state.settings && state.settings.dateFormat) || "cn";
      if (f === "iso") base = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
      else if (f === "slash") base = `${dt.getFullYear()}/${dt.getMonth() + 1}/${dt.getDate()}`;
      else {
        base = `${dt.getMonth() + 1}月${dt.getDate()}日`;
        if (dt.getFullYear() !== new Date().getFullYear()) base = `${dt.getFullYear()}/${dt.getMonth() + 1}/${dt.getDate()}`;
      }
    }
    if (dueTime) base += " " + dueTime;
    return base;
  }

  /* ---------------- 导入导出 ---------------- */
  function exportJSON() {
    return JSON.stringify({ app: "onefordone", version: 3, exportedAt: new Date().toISOString(), data: state }, null, 2);
  }
  function importJSON(text) {
    let obj;
    try { obj = JSON.parse(text); } catch (e) { throw new Error("不是合法的 JSON"); }
    const data = obj && obj.data ? obj.data : obj;
    if (!data || !Array.isArray(data.tasks)) throw new Error("缺少 tasks 字段，无法导入");
    state.tasks = data.tasks.map(normalizeTask);
    if (Array.isArray(data.lists) && data.lists.length) state.lists = data.lists;
    if (Array.isArray(data.tags)) state.tags = data.tags;
    if (Array.isArray(data.groups)) state.groups = data.groups;
    if (Array.isArray(data.filters)) state.filters = data.filters;
    if (Array.isArray(data.templates)) state.templates = data.templates;
    if (Array.isArray(data.habits)) state.habits = data.habits;
    if (Array.isArray(data.countdowns)) state.countdowns = data.countdowns;
    if (Array.isArray(data.calendars)) {
      state.calendars = data.calendars.map((c) => ({ showStatus: "show", reminder: false, ...c }));
    }
    if (Array.isArray(data.calArchived)) state.calArchived = data.calArchived;
    if (Array.isArray(data.calHidden)) state.calHidden = data.calHidden;
    if (data.account && typeof data.account === "object") state.account = data.account;
    if (data.settings) state.settings = { ...state.settings, ...data.settings };
    save();
    return state.tasks.length;
  }
  function exportMarkdown(ids) {
    const set = ids && ids.length ? new Set(ids) : null;
    const rows = state.tasks.filter((t) => !set || set.has(t.id));
    const byList = {};
    rows.forEach((t) => { (byList[t.listId] = byList[t.listId] || []).push(t); });
    let out = `# OneForDone 导出\n\n> ${new Date().toLocaleString("zh-CN")} · 共 ${rows.length} 条\n`;
    Object.keys(byList).forEach((lid) => {
      out += `\n## ${listById(lid).name}\n\n`;
      sortTasks(byList[lid], { field: "due", dir: "asc" }).forEach((t) => {
        out += `- [${t.completed ? "x" : " "}] ${t.title}`;
        const bits = [];
        if (t.due) bits.push(fmtDate(t.due, t.dueTime));
        if (t.priority) bits.push({ 2: "高", 1: "中", 3: "低" }[t.priority]);
        if (t.repeatRule) bits.push(repeatLabel(t.repeatRule));
        (t.tags || []).forEach((x) => bits.push("#" + x));
        if (bits.length) out += `  · ${bits.join(" ")}`;
        out += "\n";
        if (t.note) out += `  > ${t.note.split("\n").join("\n  > ")}\n`;
      });
    });
    return out;
  }
  function exportCSV(ids) {
    const set = ids && ids.length ? new Set(ids) : null;
    const rows = state.tasks.filter((t) => !set || set.has(t.id));
    const q = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const head = ["标题", "清单", "标签", "优先级", "日期", "时间", "重复", "完成", "备注", "创建时间"].join(",");
    const body = rows.map((t) => [
      t.title, listById(t.listId).name, (t.tags || []).join("|"),
      { 2: "高", 1: "中", 3: "低" }[t.priority] || "无",
      t.due || "", t.dueTime || "", t.repeatRule ? repeatLabel(t.repeatRule) : "",
      t.completed ? "是" : "否", t.note || "", new Date(t.createdAt).toLocaleString("zh-CN"),
    ].map(q).join(","));
    return "\ufeff" + head + "\n" + body.join("\n");
  }

  /* ---------------- 清单管理：复制 / 归档 / 删除 ---------------- */
  function archiveList(id, on) {
    const l = state.lists.find((x) => x.id === id);
    if (!l) return;
    l.archived = on !== false; save();
  }
  function duplicateList(id, withTasks = true) {
    const src = state.lists.find((x) => x.id === id);
    if (!src) return null;
    const copy = {
      id: uid("l"), name: src.name + " 副本", color: src.color, icon: src.icon || "list",
      order: state.lists.length, groupId: src.groupId || null, archived: false,
      columns: (src.columns || []).map((c) => ({ id: uid("c"), name: c.name })),
    };
    state.lists.push(copy);
    if (withTasks) {
      const colMap = {};
      (src.columns || []).forEach((c, i) => { if (copy.columns[i]) colMap[c.id] = copy.columns[i].id; });
      state.tasks.filter((t) => t.listId === id).forEach((t) => {
        state.tasks.push({
          ...JSON.parse(JSON.stringify(t)),
          id: uid("t"), listId: copy.id, order: -Date.now() / 1e6,
          columnId: t.columnId ? (colMap[t.columnId] || null) : null,
          completed: false, doneAt: null, createdAt: Date.now(),
          subtasks: (t.subtasks || []).map((s) => ({ ...s, id: uid("s"), done: false })),
        });
      });
    }
    save(); return copy;
  }
  function removeList(id, mode = "delete", moveTo = null) {
    const l = state.lists.find((x) => x.id === id);
    if (!l) return 0;
    const affected = state.tasks.filter((t) => t.listId === id);
    if (mode === "move") {
      affected.forEach((t) => { t.listId = moveTo || "inbox"; t.columnId = null; });
    } else if (mode === "inbox") {
      affected.forEach((t) => { t.listId = "inbox"; t.columnId = null; });
    } else {
      const ids = new Set(affected.map((t) => t.id));
      state.tasks = state.tasks.filter((t) => !ids.has(t.id));
    }
    state.lists = state.lists.filter((x) => x.id !== id);
    save(); return affected.length;
  }

  /* ---------------- 重复：跳过某一次 ---------------- */
  // 连续推进，跳过被排除的日期（exDates）
  function nextDueSkipping(from, rule) {
    if (!from || !rule) return null;
    const ex = rule.exDates || [];
    let next = nextDueDate(from, rule);
    let guard = 0;
    while (next && ex.includes(next) && guard++ < 500) next = nextDueDate(next, rule);
    return next;
  }
  /* 规则是否命中某一天（iCal 语义：DTSTART 不满足规则时不成为实例） */
  function ruleMatches(rule, key) {
    if (!rule) return false;
    const d = new Date(`${key}T00:00:00`);
    const y = d.getFullYear(), m = d.getMonth(), day = d.getDate(), dow = d.getDay();
    const lastDay = new Date(y, m + 1, 0).getDate();
    /* 农历重复：按农历月日匹配（LUNAR:FREQ=YEARLY;BYMONTH=9;BYMONTHDAY=14） */
    if (rule.lunar) {
      const L = lunarApi();
      if (!L || !L.solar2lunar) return false;
      const cur = L.solar2lunar(d);
      const ld = (rule.monthDays || [])[0] || rule.monthDay || 1;
      if (cur.d !== ld) return false;
      if (rule.freq === "yearly") return cur.m === ((rule.months || [])[0] || cur.m);
      return true;
    }
    if (rule.freq === "daily") return true;
    if (rule.freq === "weekday") return dow >= 1 && dow <= 5;
    if (rule.freq === "weekly") return (rule.weekdays || []).includes(dow);
    if (rule.freq === "monthly") {
      if (rule.monthMode === "week" && rule.weekOrd) {
        return dateKey(dowOfMonth(y, m, rule.weekOrd, rule.weekday || 0)) === key;
      }
      if (rule.monthMode === "workday") return dateKey(edgeWorkday(y, m, rule.workday === -1)) === key;
      const days = rule.monthDays || (rule.monthDay ? [rule.monthDay] : []);
      return days.some((x) => (x === -1 ? day === lastDay : Math.min(x, lastDay) === day));
    }
    if (rule.freq === "yearly") {
      const mo = ((rule.months && rule.months[0]) || (m + 1)) - 1;
      if (m !== mo) return false;
      if (rule.monthMode === "week" && rule.weekOrd) {
        return dateKey(dowOfMonth(y, m, rule.weekOrd, rule.weekday || 0)) === key;
      }
      const days = rule.monthDays || (rule.monthDay ? [rule.monthDay] : []);
      if (!days.length) return day === d.getDate();
      return days.some((x) => (x === -1 ? day === lastDay : Math.min(x, lastDay) === day));
    }
    return true;
  }
  function occurrences(rule, due, spanDays, cap) {
    const out = [];
    if (!rule || !due) return out;
    const span = spanDays || 420;
    const limit = cap || 800;
    const stop = dateKey(new Date(new Date(`${due}T00:00:00`).getTime() + span * 86400000));
    const maxCount = rule.endType === "count" ? Math.max(1, rule.endCount || 1) : 0;
    let d = (ruleMatches(rule, due) && skipAllowed(due, rule)) ? due : nextDueSkipping(due, rule);
    let i = 0;
    while (d && d <= stop && i < limit) {
      if (maxCount && i >= maxCount) break;
      if (rule.endType === "date" && rule.endDate && d > rule.endDate) break;
      out.push(d);
      i += 1;
      const nx = nextDueSkipping(d, rule);
      if (!nx || nx <= d) break;
      d = nx;
    }
    return out;
  }
  /* 单点判定（供非日历场景使用） */
  function occursOn(rule, due, key) {
    if (!rule || !due || !key || key < due) return false;
    if (key === due) return skipAllowed(key, rule);
    if (rule.endType === "date" && rule.endDate && key > rule.endDate) return false;
    const days = Math.round((new Date(`${key}T00:00:00`) - new Date(`${due}T00:00:00`)) / 86400000);
    return occurrences(rule, due, days + 1).includes(key);
  }
  function skipOccurrence(taskId) {
    const t = state.tasks.find((x) => x.id === taskId);
    if (!t || !t.repeatRule) return false;
    const from = t.due || today();
    const next = nextDueSkipping(from, t.repeatRule);
    if (!next) return false;
    t.repeatRule.exDates = [...new Set([...(t.repeatRule.exDates || []), from])].slice(-120);
    t.due = next;
    save(); return true;
  }

  /* ---------------- 导入：CSV / Markdown ---------------- */
  function parseCSV(text) {
    const s = String(text).replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
    const rows = []; let row = [], cell = "", q = false, i = 0;
    while (i < s.length) {
      const c = s[i];
      if (q) {
        if (c === '"') {
          if (s[i + 1] === '"') { cell += '"'; i += 2; continue; }
          q = false; i++; continue;
        }
        cell += c; i++; continue;
      }
      if (c === '"') { q = true; i++; continue; }
      if (c === ",") { row.push(cell); cell = ""; i++; continue; }
      if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; i++; continue; }
      cell += c; i++;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((x) => String(x).trim() !== ""));
  }

  const PRIO_FROM = { 高: 2, 中: 1, 低: 3, 无: 0, high: 2, medium: 1, normal: 1, low: 3 };
  function parseDateCell(v) {
    const s = String(v || "").trim();
    if (!s) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
    if (s === "今天") return today();
    if (s === "明天") return addDays(today(), 1);
    if (s === "后天") return addDays(today(), 2);
    const md = s.match(/^(\d{1,2})[-/月](\d{1,2})/);
    if (md) return `${new Date().getFullYear()}-${pad(+md[1])}-${pad(+md[2])}`;
    return null;
  }
  function ensureListByName(name) {
    const n = String(name || "").trim();
    if (!n) return "inbox";
    const hit = state.lists.find((l) => l.name === n);
    if (hit) return hit.id;
    const palette = ["#4772FA", "#00C598", "#8672D3", "#FAA80C", "#FF739F", "#59AFB2", "#E13E39"];
    return addList(n, palette[state.lists.length % palette.length]).id;
  }
  function importCSV(text) {
    const rows = parseCSV(text);
    if (!rows.length) return 0;
    const head = rows[0].map((h) => String(h).trim());
    const idx = (names) => head.findIndex((h) => names.includes(h));
    const cTitle = idx(["标题", "title", "任务"]);
    const cList = idx(["清单", "list", "列表"]);
    const cTags = idx(["标签", "tags", "tag"]);
    const cPrio = idx(["优先级", "priority"]);
    const cDate = idx(["日期", "due", "date"]);
    const cTime = idx(["时间", "time"]);
    const cDone = idx(["完成", "completed", "done"]);
    const cNote = idx(["备注", "note", "notes"]);
    const hasHeader = cTitle >= 0;
    const body = hasHeader ? rows.slice(1) : rows;
    const t0 = hasHeader ? -1 : 0;
    let n = 0;
    body.forEach((r) => {
      const title = String(r[cTitle >= 0 ? cTitle : 0] || "").trim();
      if (!title) return;
      const task = {
        title, listId: cList >= 0 ? ensureListByName(r[cList]) : "inbox",
        priority: cPrio >= 0 ? (PRIO_FROM[String(r[cPrio]).trim()] || 0) : 0,
        due: cDate >= 0 ? parseDateCell(r[cDate]) : null,
        dueTime: cTime >= 0 && /^\d{1,2}:\d{2}$/.test(String(r[cTime]).trim()) ? String(r[cTime]).trim() : null,
        tags: cTags >= 0 ? String(r[cTags] || "").split(/[|,;，、]/).map((x) => x.trim()).filter(Boolean) : [],
        completed: cDone >= 0 ? /^(是|true|1|yes|完成)$/i.test(String(r[cDone]).trim()) : false,
        note: cNote >= 0 ? String(r[cNote] || "") : "",
      };
      task.tags.forEach(addTag);
      if (task.completed) task.doneAt = Date.now();
      addTask(task); n++;
    });
    return n;
  }
  function parseRepeatText(s) {
    const x = String(s || "").trim();
    if (!x) return null;
    if (/每个工作日/.test(x)) return { freq: "weekday", interval: 1 };
    if (/每天|每日/.test(x)) return { freq: "daily", interval: 1 };
    const wd = x.match(/每周([日一二三四五六、]+)/);
    if (wd) {
      const map = { 日: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };
      return { freq: "weekly", interval: 1, weekdays: wd[1].split("").map((c) => map[c]).filter((v) => v != null) };
    }
    if (/每周/.test(x)) return { freq: "weekly", interval: 1, weekdays: [] };
    const md = x.match(/每月\s*(\d{1,2})/);
    if (md) return { freq: "monthly", interval: 1, monthDay: +md[1] };
    if (/每月/.test(x)) return { freq: "monthly", interval: 1, monthDay: new Date().getDate() };
    if (/每年/.test(x)) return { freq: "yearly", interval: 1 };
    return null;
  }
  function importMarkdown(text) {
    const lines = String(text).replace(/\r\n?/g, "\n").split("\n");
    let listId = "inbox", n = 0, last = null;
    lines.forEach((raw) => {
      const h = raw.match(/^##\s+(.+?)\s*$/);
      if (h) { listId = ensureListByName(h[1]); return; }
      const li = raw.match(/^\s*-\s+\[([ xX])\]\s+(.*)$/);
      if (li) {
        const parts = li[2].split(/\s+·\s+/);
        const title = parts.shift().trim();
        if (!title) return;
        const task = { title, listId, completed: /[xX]/.test(li[1]), priority: 0, tags: [] };
        // 元信息按空白与「·」一起拆成 token，避免「日期 时间 优先级 标签」挤在同一段时只识别第一个
        const bits = parts.join(" · ").split(/[\s·]+/).filter(Boolean);
        bits.forEach((b) => {
          if (/^#\S+$/.test(b)) { task.tags.push(b.slice(1)); return; }
          if (PRIO_FROM[b] != null) { task.priority = PRIO_FROM[b]; return; }
          if (/^\d{4}-\d{2}-\d{2}$/.test(b)) { task.due = b; return; }
          if (/^\d{1,2}:\d{2}$/.test(b) && task.due) { task.dueTime = b; return; }
          const rp = parseRepeatText(b);
          if (rp) task.repeatRule = { ...rp, endType: "never", endCount: 0, endDate: null, count: 0, exDates: [] };
        });
        task.tags.forEach(addTag);
        if (task.completed) task.doneAt = Date.now();
        last = addTask(task); n++;
        return;
      }
      const q = raw.match(/^\s*>\s?(.*)$/);
      if (q && last) { last.note = (last.note ? last.note + "\n" : "") + q[1]; return; }
    });
    save();
    return n;
  }
  function importAny(text, filename) {
    const name = String(filename || "").toLowerCase();
    if (name.endsWith(".csv") || /^"?标题"?\s*,/.test(text)) return { kind: "CSV", n: importCSV(text) };
    if (name.endsWith(".md") || name.endsWith(".markdown") || /^\s*(#|- \[)/.test(text)) {
      return { kind: "Markdown", n: importMarkdown(text) };
    }
    return { kind: "JSON", n: importJSON(text) };
  }

  window.Store = {
    get state() { return state; },
    save, reset, listeners,
    uid, dateKey, today, addDays, diffDays, WEEK_CN, WEEK_FULL, pad,
    tasksOf, byOrder, listById, groupById, sortTasks,
    addTask, updateTask, removeTask, removeMany, updateMany, setDone, setDoneMany,
    toggleSub, addSub, removeSub, setSubDate, delayTask,
    matrixActive, matrixQuads, matrixQuad, defaultMatrix, defaultMatrixQuads,
    addList, updateList, addGroup, addTag, tagFamily, renameTag, removeTag, mergeTags,
    archiveList, duplicateList, removeList,
    toggleHabit, habitSetDay, habitDayChecked, habitStreak, habitBestStreak, habitStats, habitMonthly, habitPlanDays,
    habitAdd, habitReset, habitDayValue, habitRecordOf, habitSetRecord, habitLogDays,
    sectionDisplay, sectionList, sectionById, sectionNextOrder, sectionCheckName,
    sectionAdd, sectionRename, sectionSetOpen, sectionSetOrder, sectionDelete, sectionHabits,
    sectionSortBetween, SECTION_OTHERS, SECTION_STEP,
    parseQuickAdd, dueLabel, fmtDate,
    FILTER_FIELDS, OP_LABEL, matchFilter, matchNormal, matchRule,
    repeatLabel, repeatEndLabel, nextDueDate, nextDueSkipping, skipOccurrence,
    rruleOf, ruleOfRRule, occurrences, occursOn,
    reminderAt, fireKey,
    templateFromTask, applyTemplate, removeTemplate,
    addAttachment, removeAttachment, addComment, removeComment, logActivity,
    exportJSON, importJSON, exportMarkdown, exportCSV,
    importCSV, importMarkdown, importAny,
  };
})();
