/* =====================================================================
   app.js — 视图层与交互（v3）
   ===================================================================== */
(function () {
  window.__errCount = 0;
  window.addEventListener("error", () => { window.__errCount++; });
  window.addEventListener("unhandledrejection", () => { window.__errCount++; });
  const S = Store;
  const st = S.state;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  
  let qaDue = null, qaPrio = 0, qaTime = null;

  /* 日历里的农历行（DateUtils.GetChineseLunarText 的等价物）。
     enableLunar / enableHoliday 两个开关独立生效：
       只开节假日 → 仅显示公历节日与清明；只开农历 → 显示传统节日/节气/农历日；
       都关 → 整行不渲染。 */
  function lunarLine(d) {
    if (!window.Lunar) return "";
    const s = st.settings || {};
    const lunar = s.enableLunar !== false;
    const holiday = s.enableHoliday !== false;
    if (!lunar && !holiday) return "";
    try { return window.Lunar.text(d, { lunar, holiday }) || ""; } catch (e) { return ""; }
  }

  /* ------------------------------ 图标 ------------------------------ */
  const ICONS = window.ICONS || {};
  function icon(name, size = 16) {
    const it = ICONS[name];
    if (!it) return "";
    if (it.s) return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-icon="${name}">${it.s}</svg>`;
    const [x, y, w, h] = it.bb || [0, 0, 24, 24];
    /* data-icon 只是给回归断言与调试用的标记（不参与样式），
       例：qa.mjs 校验月视图勾选框确实取 Ic.CalendarType.Uncompleted */
    return `<svg viewBox="${x} ${y} ${w || 24} ${h || 24}" width="${size}" height="${size}" fill="currentColor" aria-hidden="true" data-icon="${name}"><path d="${it.d}" fill-rule="${it.fr || "evenodd"}"/></svg>`;
  }

  
  function calCheckOn() {
    return !(st.settings.display && st.settings.display.calCheckBox === false);
  }
  function calIco(t, cls) {
    if (!calCheckOn()) return "";
    return `<span class="${cls}" data-calcheck="${t.id}" title="${t.completed ? "标记为未完成" : "标记为完成"}">${
      icon(t.completed ? "Ic.CalendarType.Completed" : "Ic.CalendarType.Uncompleted", 15)}</span>`;
  }

  
  const P = (d, size = 16, extra = "") =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" ${extra}>${d}</svg>`;
  
  const LD_CELLS = [[6.5, 0.1], [11.3, 1.7], [12.9, 6.5], [11.3, 11.3],
    [6.5, 12.9], [1.7, 11.3], [0.1, 6.5], [1.7, 1.7]];
  function loadingRing(cls = "") {
    return `<span class="loading-ring ${cls}">${LD_CELLS.map(([x, y], i) =>
      `<i style="left:${x}px;top:${y}px;animation-delay:${(i * 0.1).toFixed(1)}s"></i>`).join("")}</span>`;
  }
  
  function playSyncSpin(el) {
    if (!el) return;
    el.classList.remove("spin");
    void el.offsetWidth;
    el.classList.add("spin");
    setTimeout(() => el.classList.remove("spin"), 2000);
  }
  
  function doSync(btn) {
    playSyncSpin(btn);
    toast("已是最新");
  }

  const svgCheck = (size = 11) =>
    `<svg viewBox="0 0 12 12" width="${size}" height="${size}" fill="none"><path d="M2 6.2 4.6 8.7 10 3.4" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const svgPlus = (s = 14) => P(`<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`, s);
  const svgClose = (s = 14) => P(`<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`, s);
  const svgChevronDown = (s = 12) => P(`<path d="m6 9.5 6 6 6-6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`, s);
  const svgCalendar = (s = 13) => P(`<rect x="3.5" y="5" width="17" height="15" rx="3" stroke="currentColor" stroke-width="1.5"/><path d="M8 3.5v3M16 3.5v3M3.5 10h17" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>`, s);
  const svgFlag = (s = 13) => P(`<path d="M6 21V4.2c3.6-1.2 6.4 1.2 10 0v8.4c-3.6 1.2-6.4-1.2-10 0" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`, s);
  const svgTag = (s = 13) => P(`<path d="M4 10.6V5a1 1 0 0 1 1-1h5.6a2 2 0 0 1 1.4.6l7 7a2 2 0 0 1 0 2.8l-4.6 4.6a2 2 0 0 1-2.8 0l-7-7a2 2 0 0 1-.6-1.4Z" stroke="currentColor" stroke-width="1.5"/><circle cx="8.2" cy="8.2" r="1.2" fill="currentColor"/>`, s);
  const svgNote = (s = 13) => P(`<path d="M5 4.5h14M5 9h14M5 13.5h9M5 18h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>`, s);
  const svgRepeat = (s = 13) => P(`<path d="M4 9a5 5 0 0 1 5-5h9m0 0-3-3m3 3-3 3M20 15a5 5 0 0 1-5 5H6m0 0 3 3m-3-3 3-3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`, s);
  const svgSort = (s = 15) => P(`<path d="M4 7h16M6 12h12M9 17h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`, s);
  const svgSearch = (s = 15) => P(`<circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="1.6"/><path d="m16 16 4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`, s);
  const svgMore = (s = 15) => P(`<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>`, s);
  const svgChevron = (s = 12) => P(`<path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`, s);
  const svgChevronLeft = (s = 14) => P(`<path d="m15 6-6 6 6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`, s);
  const svgChevronRight = (s = 14) => P(`<path d="m9 6 6 6-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`, s);
  const svgTrash = (s = 14) => P(`<path d="M5 7h14M9 7V4.6h6V7M7 7l.8 12.4h8.4L17 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`, s);
  const svgClock = (s = 13) => P(`<circle cx="12" cy="12" r="8.2" stroke="currentColor" stroke-width="1.5"/><path d="M12 7.6V12l3 2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>`, s);
  const svgList = (s = 14) => P(`<path d="M8 7h12M8 12h12M8 17h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="4.4" cy="7" r="1.1" fill="currentColor"/><circle cx="4.4" cy="12" r="1.1" fill="currentColor"/><circle cx="4.4" cy="17" r="1.1" fill="currentColor"/>`, s);
  const svgInbox = (s = 14) => P(`<path d="M4 13.5 6.2 5.2A2 2 0 0 1 8.1 3.8h7.8a2 2 0 0 1 1.9 1.4L20 13.5M4 13.5h4.2l1 2.4h5.6l1-2.4H20v5.1a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>`, s);
  const svgPaperclip = (s = 15) => P(`<path d="M20 11.4 12.6 19a4.3 4.3 0 0 1-6-6.1l7.6-7.6a2.9 2.9 0 0 1 4.1 4.1l-7.4 7.4a1.5 1.5 0 0 1-2.1-2.1l6.8-6.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`, s);
  function attachmentSrc(a) {
    if (!a) return "";
    if (a.data) return a.data;
    if (a.serverId && window.Cloud && Cloud.attachmentUrl) return Cloud.attachmentUrl(a.serverId);
    return "";
  }
  const svgFilter = (s = 14) => P(`<path d="M3.5 5.5h17l-6.6 8v5.2l-3.8 1.6V13.5Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>`, s);
  const svgTemplate = (s = 14) => P(`<rect x="4" y="3.5" width="16" height="17" rx="2.5" stroke="currentColor" stroke-width="1.5"/><path d="M8 8h8M8 12h8M8 16h5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>`, s);
  const svgPrint = (s = 14) => P(`<path d="M7 9V4h10v5M7 17h10v3H7zM5 9h14a2 2 0 0 1 2 2v4h-4M5 15H3v-4a2 2 0 0 1 2-2" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>`, s);
  const svgLock = (s = 14) => P(`<rect x="4.5" y="10" width="15" height="10" rx="2.5" stroke="currentColor" stroke-width="1.5"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10" stroke="currentColor" stroke-width="1.5"/>`, s);

  /* ------------------------------ 导航 ------------------------------ */
  
  const RAIL = [
    { key: "today", icon: "Ic.Tabbar.List", title: "清单" },
    { key: "calendar", icon: "Ic.Tabbar.Calendar", title: "日历" },
    { key: "matrix", icon: "Ic.Tabbar.Martix", title: "四象限" },
    { key: "focus", icon: "Ic.Tabbar.Focus", title: "专注" },
    { key: "habits", icon: "Ic.Tabbar.Habit", title: "习惯" },
    { key: "countdown", icon: "Ic.Tabbar.Countdown", title: "倒数日" },
    { key: "ai", icon: "Ic.Tabbar.AI", title: "AI 助手" },
    { key: "search", icon: "Ic.Tabbar.Search", title: "搜索" },
  ];
  
  const RAIL_BOTTOM = [
    { key: "sync", icon: "Ic.Tabbar.Sync", title: "同步" },
    { key: "notification", icon: "Ic.Tabbar.Notification", title: "通知" },
    { key: "more", icon: "Ic.Tabbar.Help", title: "更多" },
  ];

  const VIEW_TITLES = {
    today: "今天", tomorrow: "明天", next7: "最近7天", inbox: "收集箱", all: "所有任务",
    assigned: "指派给我", summary: "摘要", completed: "已完成", abandoned: "已放弃", trash: "垃圾桶",
    calendar: "日历", focus: "专注", habits: "习惯", matrix: "四象限", countdown: "倒数日",
    settings: "设置", search: "搜索", kanban: "看板", archive: "已归档", filter: "过滤器",
  };
  
  const QUADS = [
    { p: 2, level: 1, title: "重要且紧急", sub: "马上去做", color: "#FF5F68" },
    { p: 1, level: 2, title: "重要不紧急", sub: "计划去做", color: "#FFB000" },
    { p: 3, level: 3, title: "不重要但紧急", sub: "交给别人做", color: "#4772FA" },
    { p: 0, level: 4, title: "不重要不紧急", sub: "尽量少做", color: "#0CCE9C" },
  ];
  const ACCENTS = ["#4772FA", "#4B6EDE", "#00C598", "#1DC19D", "#FAA80C", "#F1A350", "#FFA14D", "#E13E39", "#FA85A0", "#FF739F", "#8672D3", "#95477E", "#59AFB2", "#718C67", "#282B35"];
  const REMIND_OPTS = [
    { v: 0, label: "准时提醒" },
    { v: 5, label: "提前 5 分钟" },
    { v: 15, label: "提前 15 分钟" },
    { v: 30, label: "提前 30 分钟" },
    { v: 60, label: "提前 1 小时" },
    { v: 120, label: "提前 2 小时" },
    { v: 1440, label: "提前 1 天" },
  ];
  const PRIO_LABEL = { 2: "高", 1: "中", 3: "低", 0: "无" };

  /* ------------------------------ 工具 ------------------------------ */
  function playSound(file, vol = 0.5) {
    if (!st.settings.sound) return;
    try {
      const a = new Audio(`assets/sounds/${file}`);
      a.volume = vol;
      a.play().catch(() => {});
    } catch (e) {}
  }
  /* rAF 在 document.hidden（后台标签 / 无头验收）下会被完全冻结，动画停在首帧。
     逐帧驱动统一走 tick()：可见时用 rAF，隐藏时退回 16ms 定时器。 */
  function tick(fn) {
    if (!document.hidden) return requestAnimationFrame(fn);
    return setTimeout(() => fn(performance.now()), 16);
  }
  function untick(id) { clearTimeout(id); cancelAnimationFrame(id); }
  function toast(msg, action) {
    const root = $("#toastRoot");
    if (!root) return;
    const d = document.createElement("div");
    d.className = "toast";
    d.innerHTML = `<span>${esc(msg)}</span>${action ? `<button data-toast-action>${esc(action.label)}</button>` : ""}`;
    if (action) d.querySelector("[data-toast-action]").addEventListener("click", () => { action.fn(); d.remove(); });
    root.appendChild(d);
    setTimeout(() => { d.classList.add("hide"); setTimeout(() => d.remove(), 220); }, 3600);
  }
  /* 轻提示：1.5s 自动消失，0.15s 淡入/淡出（与 toast 的 0.4s·长驻区分） */
  function flash(msg) {
    let root = $("#flashRoot");
    if (!root) { root = document.createElement("div"); root.id = "flashRoot"; root.className = "flash-root"; document.body.appendChild(root); }
    const d = document.createElement("div");
    d.className = "flash-tip";
    d.textContent = msg;
    root.appendChild(d);
    requestAnimationFrame(() => d.classList.add("in"));
    setTimeout(() => { d.classList.remove("in"); setTimeout(() => d.remove(), 160); }, 1500);
  }
  function hexA(hex, a) {
    const n = parseInt(String(hex).slice(1), 16);
    return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  
  const SB_DUR = 500, SB_HOLD = 1000;
  const sbState = new WeakMap();   // el -> { a, to, raf }
  const sbHold = new WeakMap();    // el -> 淡出定时器
  const sbHover = new WeakMap();   // el -> bool
  function sbFade(el, to) {
    if (!el || el.nodeType !== 1) return;
    let s = sbState.get(el);
    if (!s) { s = { a: 0, to: 0, raf: 0 }; sbState.set(el, s); }
    if (s.to === to) return;
    s.to = to;
    untick(s.raf);
    const from = s.a, t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / SB_DUR);
      s.a = from + (to - from) * p;
      el.style.setProperty("--sb-a", s.a.toFixed(3));
      if (p < 1) s.raf = tick(step);
    };
    s.raf = tick(step);
  }
  function sbScheduleOut(el) {
    clearTimeout(sbHold.get(el));
    sbHold.set(el, setTimeout(() => { if (!sbHover.get(el)) sbFade(el, 0); }, SB_HOLD));
  }
  document.addEventListener("scroll", (e) => {
    const el = e.target === document || e.target === window ? document.documentElement : e.target;
    if (!el || el.nodeType !== 1) return;
    sbFade(el, 1);
    sbScheduleOut(el);
  }, true);
  /* 悬停在滚动条本身（CSS 里 ScrollBar 的 MouseEnter/MouseLeave）：
     滚动条位于 padding box 之外，因此 offsetX/offsetY 会越界，可据此判定。 */
  let sbHoverEl = null;
  document.addEventListener("mousemove", (e) => {
    const el = e.target;
    let cand = null;
    if (el && el.nodeType === 1 && typeof el.clientWidth === "number" &&
        (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) {
      if (e.offsetX >= el.clientWidth || e.offsetY >= el.clientHeight) cand = el;
    }
    if (cand === sbHoverEl) return;
    if (sbHoverEl) { sbHover.set(sbHoverEl, false); sbScheduleOut(sbHoverEl); }
    sbHoverEl = cand;
    if (cand) { sbHover.set(cand, true); clearTimeout(sbHold.get(cand)); sbFade(cand, 1); }
  }, true);
  function shade(hex, amt) {
    const n = parseInt(String(hex).slice(1), 16);
    const r = Math.max(0, Math.min(255, (n >> 16) + amt));
    const g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amt));
    const b = Math.max(0, Math.min(255, (n & 0xff) + amt));
    return "#" + ((r << 16) | (g << 8) | b).toString(16).padStart(6, "0");
  }
  function download(filename, content, type) {
    const blob = new Blob([content], { type: type || "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function fmtAt(ts) {
    const d = new Date(ts);
    const now = new Date();
    const sameDay = S.dateKey(d) === S.dateKey(now);
    const hm = `${S.pad(d.getHours())}:${S.pad(d.getMinutes())}`;
    return sameDay ? `今天 ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
  }

  /* ------------------------------ Markdown ------------------------------ */
  function md(src) {
    const lines = String(src || "").replace(/\r/g, "").split("\n");
    const out = [];
    let inCode = false, code = [], listType = null;
    const closeList = () => { if (listType) { out.push(`</${listType}>`); listType = null; } };
    const inline = (t) => esc(t)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
      .replace(/~~([^~]+)~~/g, "<del>$1</del>")
      .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
    lines.forEach((line) => {
      if (/^```/.test(line.trim())) {
        if (inCode) { out.push(`<pre class="md-code"><code>${esc(code.join("\n"))}</code></pre>`); code = []; inCode = false; }
        else { closeList(); inCode = true; }
        return;
      }
      if (inCode) { code.push(line); return; }
      let m;
      if ((m = line.match(/^(#{1,6})\s+(.*)$/))) { closeList(); const lv = m[1].length; out.push(`<h${lv}>${inline(m[2])}</h${lv}>`); return; }
      if (/^\s*(---|\*\*\*)\s*$/.test(line)) { closeList(); out.push("<hr/>"); return; }
      if ((m = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/))) {
        if (listType !== "ul") { closeList(); out.push('<ul class="md-todo">'); listType = "ul"; }
        const on = !!m[1].trim();
        out.push(`<li class="md-task ${on ? "done" : ""}"><span class="md-box">${on ? "✓" : ""}</span>${inline(m[2])}</li>`);
        return;
      }
      if ((m = line.match(/^\s*[-*]\s+(.*)$/))) {
        if (listType !== "ul") { closeList(); out.push("<ul>"); listType = "ul"; }
        out.push(`<li>${inline(m[1])}</li>`);
        return;
      }
      if ((m = line.match(/^\s*\d+\.\s+(.*)$/))) {
        if (listType !== "ol") { closeList(); out.push("<ol>"); listType = "ol"; }
        out.push(`<li>${inline(m[1])}</li>`);
        return;
      }
      if ((m = line.match(/^>\s?(.*)$/))) { closeList(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); return; }
      if (!line.trim()) { closeList(); return; }
      closeList();
      out.push(`<p>${inline(line)}</p>`);
    });
    closeList();
    if (inCode) out.push(`<pre class="md-code"><code>${esc(code.join("\n"))}</code></pre>`);
    return out.join("");
  }

  /* ------------------------------ 视图辅助 ------------------------------ */
  const isArchived = (listId) => !!S.listById(listId).archived;
  /* 团队：团队清单是同步下来的 project 副本，teamId/teamRole/teamCanManage 由服务端注入 */
  const teamListOf = (listId) => {
    const l = st.lists.find((x) => x.id === listId && x.teamId);
    return l || null;
  };
  const teamOfTask = (task) => (task && task.teamId ? (teamListOf(task.listId) || { id: task.teamId, name: task.teamName || "团队", teamCanManage: 0 }) : null);
  const teamTaskCanManage = (task) => {
    const l = teamOfTask(task);
    return !!(l && Number(l.teamCanManage) === 1);
  };
  const teamRoleLabel = (role) => ({ owner: "创建者", admin: "管理员", member: "成员" }[role] || "成员");
  const visibleLists = () => st.lists.filter((l) => !l.archived);

  function currentFilter() {
    const v = st.ui.view;
    if (v === "list") return "list:" + st.ui.listId;
    return v;
  }
  function viewTitle() {
    const v = st.ui.view;
    if (v === "list") return S.listById(st.ui.listId).name;
    if (v === "filter") {
      const f = st.filters.find((x) => x.id === st.ui.filterId);
      return f ? f.name : "智能清单";
    }
    return VIEW_TITLES[v] || "今天";
  }
  function activeFilterKey() {
    const v = st.ui.view;
    return v === "list" ? "list:" + st.ui.listId : v;
  }
  function inDoneRange(t) {
    const r = st.ui.doneRange || "all";
    if (r === "all") return true;
    const ts = t.doneAt || 0;
    const now = new Date();
    if (r === "today") return S.dateKey(new Date(ts)) === S.today();
    if (r === "week") {
      const dow = (now.getDay() + 6) % 7;
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow).getTime();
      return ts >= start;
    }
    if (r === "month") return ts >= new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    return true;
  }

  /* ------------------------------ 左侧图标栏 ------------------------------ */
  function renderRail() {
    
    const feats = st.settings.features || {};
    const items = RAIL.filter((r) => r.key === "search" || feats[r.key === "habits" ? "habit" : r.key] !== false).map((r) => {
      const active = st.ui.view === r.key;
      return `<button class="rail-item ${active ? "active" : ""}" data-nav="${r.key}" title="${r.title}">
        ${icon(r.icon, 28)}
      </button>`;
    }).join("");

    const bottom = RAIL_BOTTOM.map((r) => `
      <button class="rail-item" data-railaction="${r.key}" title="${r.title}">
        ${icon(r.icon, 28)}
      </button>`).join("");

    $("#rail").innerHTML = `
      <div class="rail-avatar" title="本地账户"><img class="rail-avatar-img" src="assets/${resolvedTheme() === "dark" ? "avatar-dark.svg" : "avatar.svg"}" alt="" /><span class="rail-crown" aria-hidden="true">
        <svg viewBox="0 0 12 12"><path d="M1.4 3.1 3.6 4.9 6 2.3l2.4 2.6 2.2-1.8-.8 5.1H2.2z" fill="currentColor"/></svg>
      </span></div>
      ${items}
      <div class="rail-spacer"></div>
      <div class="rail-bottom">${bottom}</div>`;
  }

  
  function railAction(k) {
    if (k === "sync") {
      const btn = document.querySelector('[data-railaction="sync"]');
      if (btn) {
        btn.classList.add("is-syncing");
        setTimeout(() => btn.classList.remove("is-syncing"), 1500);
      }
      toast("已同步");
      return;
    }
    if (k === "notification") {
      openNotificationPanel(document.querySelector('[data-railaction="notification"]'));
      return;
    }
    if (k === "more") {
      const btn = document.querySelector('[data-railaction="more"]');
      const row = (icon_, label, act) =>
        `<div class="pitem" data-railmore="${act}">${icon(icon_, 18)}<span>${label}</span></div>`;
      popover(btn, `<div>
        ${row("Ic.Tabbar.Home", "网页版", "web")}
        ${row("Ic.Tabbar.CheckUpdate", "检查更新", "update")}
        ${row("Ic.Tabbar.HotKey", "快捷键", "hotkey")}
        ${row("Ic.Tabbar.UserGuide", "帮助中心", "help")}
        ${row("Ic.Tabbar.FeedBack", "反馈", "feedback")}
        ${row("Ic.Tabbar.UpgradeLog", "更新日志", "changelog")}
        <div class="psep"></div>
        ${row("Ic.Tabbar.SettingLinear", "设置", "settings")}
        ${row("Ic.Tabbar.Statistics", "统计", "stats")}
        ${row("Ic.Tabbar.VIP", "会员", "vip")}
        ${row("Ic.Tabbar.Logout", "退出", "logout")}
      </div>`, { cls: "pop-right" });
      return;
    }
  }

  /* ------------------------------ 侧边栏 ------------------------------ */
  
  let calPivot = null;
  let calSideShown = null;   // 侧栏上一次的开合状态，用于触发 240ms 过渡
  function miniCalendarHTML() {
    const base = calPivot || new Date();
    const y = base.getFullYear(), m = base.getMonth();
    const lead = calWeekIndex(new Date(y, m, 1));
    const tKey = S.today();
    const sKey = st.ui.calSelected || tKey;
    const WK = calDowNames(false);
    let cells = "";
    for (let i = 0; i < 42; i++) {
      const cur = new Date(y, m, i - lead + 1);
      const key = S.dateKey(cur);
      const out = cur.getMonth() !== m;
      const cls = ["mc-day"];
      if (out) cls.push("out");
      if (key === tKey) cls.push("today");
      if (key === sKey) cls.push("sel");
      cells += `<button class="${cls.join(" ")}" data-mcday="${key}"><span>${cur.getDate()}</span></button>`;
    }
    return `<div class="minical">
      <div class="mc-handle"></div>
      <div class="mc-top">
        <span class="mc-ym">${y}年${m + 1}月</span>
        <span class="mc-nav">
          <button data-mcnav="-1" title="上一月">${icon("Ic.Common.LeftArrow", 12)}</button>
          <button data-mcnav="0" title="回到本月"><i></i></button>
          <button data-mcnav="1" title="下一月">${icon("Ic.Common.RightArrow", 12)}</button>
        </span>
      </div>
      <div class="mc-week">${WK.map((w) => `<span>${w}</span>`).join("")}</div>
      <div class="mc-grid">${cells}</div>
    </div>`;
  }

  function bindMiniCalendar() {
    st.ui.sideCollapsed = st.ui.sideCollapsed || {};
    document.querySelectorAll("[data-section]").forEach((el) => {
      el.addEventListener("click", () => {
        const k = el.dataset.section;
        st.ui.sideCollapsed[k] = !st.ui.sideCollapsed[k];
        S.save(); renderSidebar();
      });
    });
    document.querySelectorAll("[data-mcnav]").forEach((b) => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const k = Number(b.dataset.mcnav);
        const base = calPivot || new Date();
        calPivot = k === 0 ? new Date() : new Date(base.getFullYear(), base.getMonth() + k, 1);
        renderSidebar();
      });
    });
    document.querySelectorAll("[data-mcday]").forEach((b) => {
      b.addEventListener("click", () => {
        st.ui.calSelected = b.dataset.mcday;
        st.ui.calCursor = b.dataset.mcday;
        st.ui.view = "calendar";
        S.save(); render();
      });
    });
  }

  function renderSidebar() {
    
    const t0 = S.today();
    const openCount = (arr) => arr.filter((t) => !t.completed && !isArchived(t.listId)).length;
    const counts = {
      all: openCount(st.tasks),
      today: openCount(S.tasksOf("today")),
      tomorrow: openCount(S.tasksOf("tomorrow")),
      next7: openCount(S.tasksOf("next7")),
      inbox: openCount(S.tasksOf("inbox")),
    };
    const f = activeFilterKey();

    
    const now = new Date();
    const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const todayIco = "Ic.ProjectList.Date" + now.getDate();
    const weekIco = "Ic.ProjectList." + DOW[now.getDay()];

    const row = (key, label, icoName, count, attrs = "") => `
      <div class="nav-item ${f === key ? "active" : ""}" data-nav="${key}" ${attrs}>
        <span class="pback"></span>
        <span class="ico">${icon(icoName, 20)}</span>
        <span class="label">${esc(label)}</span>
        ${count ? `<span class="count">${count}</span>` : ""}
        <span class="pmore">${icon("Ic.TaskList.More", 16)}</span>
      </div>`;

    
    const listRow = (l) => {
      const n = st.tasks.filter((t) => t.listId === l.id && !t.completed).length;
      const active = st.ui.view === "list" && st.ui.listId === l.id;
      const inGroup = l.groupId && st.groups.some((g) => g.id === l.groupId);
      return `<div class="nav-item ${inGroup ? "sublist" : ""} ${active ? "active" : ""}" data-nav="list" data-list="${l.id}">
        <span class="pback"></span>
        ${l.icon && l.icon !== "list"
          ? `<span class="ico emoji">${esc(l.icon)}</span>`
          : `<span class="ico">${icon("Ic.ProjectList.List", 20)}</span>`}
        <span class="label">${esc(l.name)}</span>
        ${l.color ? `<span class="dot" style="background:${l.color}"></span>` : ""}
        ${n ? `<span class="count">${n}</span>` : ""}
        <span class="pmore" data-listmore="${l.id}">${icon("Ic.TaskList.More", 16)}</span>
      </div>`;
    };

    const section = (key, name, acts, inner, collapsed) => `
      <div class="psection ${collapsed ? "collapsed" : ""}" data-section="${key}">
        <span class="pback"></span>
        <span class="pchev">${icon("Ic.Common.DownArrow", 12)}</span>
        <span class="plabel">${esc(name)}</span>
        <span class="pacts">${acts}</span>
      </div>
      ${collapsed ? "" : inner}`;

    const addBtn = (act, title) => `<button data-action="${act}" title="${title}">${icon("Ic.ProjectList.Add", 16)}</button>`;

    /* 团队清单单独成区：不混进个人清单，避免本地“所有任务”语义混淆；
       每个成员看到的是同一份团队清单副本，右侧成员数是服务端扇出时写入的。 */
    const teams = st.lists.filter((l) => l.teamId && !l.archived);
    const teamRow = (l) => {
      const active = st.ui.view === "list" && st.ui.listId === l.id;
      const n = st.tasks.filter((t) => t.listId === l.id && !t.completed).length;
      return `<div class="nav-item teamrow ${active ? "active" : ""}" data-nav="list" data-list="${l.id}">
        <span class="pback"></span>
        <span class="ico team-ico" style="color:${l.color}">${icon("Ic.Sharing.Team", 20)}</span>
        <span class="label">${esc(l.name)}</span>
        ${Number(l.teamMemberCount) ? `<span class="team-members">${icon("Ic.Sharing.AddMember", 12)}${Number(l.teamMemberCount)}</span>` : ""}
        ${n ? `<span class="count">${n}</span>` : ""}
        <span class="pmore" data-teammore="${l.teamId}" title="团队管理">${icon("Ic.Sharing.TeamSetting", 16)}</span>
      </div>`;
    };
    const teamInner = teams.length
      ? teams.map(teamRow).join("")
      : `<div class="team-empty">创建或加入团队，与成员共享任务与日程</div>`;

    const lists = visibleLists().filter((l) => l.id !== "inbox" && !l.teamId);
    const groupsHtml = st.groups.map((g) => {
      const inner = lists.filter((l) => l.groupId === g.id).map(listRow).join("");
      if (!inner) return "";
      
      const n = st.tasks.filter((t) => !t.completed && !t.deleted
        && lists.some((l) => l.groupId === g.id && l.id === t.listId)).length;
      return `<div class="nav-item grouprow ${g.collapsed ? "collapsed" : ""}" data-group="${g.id}">
          <span class="pback"></span>
          <span class="pchev">${icon("Ic.Common.DownArrow", 12)}</span>
          <span class="ico">${icon(g.collapsed ? "Ic.ProjectList.Folder" : "Ic.ProjectList.ExpandFolder", 20)}</span>
          <span class="label">${esc(g.name)}</span>
          ${n ? `<span class="count">${n}</span>` : ""}
        </div>
        ${g.collapsed ? "" : inner}`;
    }).join("");
    const ungrouped = lists.filter((l) => !l.groupId || !st.groups.find((g) => g.id === l.groupId)).map(listRow).join("");

    
    const tagRow = (t, sub) => {
      const fam = S.tagFamily(t.name);
      const n = st.tasks.filter((x) => !x.completed && (x.tags || []).some((g) => fam.includes(g))).length;
      const active = st.ui.view === "tag" && st.ui.tag === t.name;
      const [temj, ttxt] = splitTagEmoji(t.name);
      return `<div class="nav-item tagitem ${sub ? "sub" : ""} ${active ? "active" : ""}" data-nav="tag" data-tag="${esc(t.name)}">
        <span class="pback"></span>
        <span class="ico">${temj ? `<em class="tagemj">${esc(temj)}</em>` : icon("Ic.ProjectList.Tag", sub ? 18 : 20)}</span>
        <span class="label">${esc(ttxt)}</span>
        ${n ? `<span class="count">${n}</span>` : ""}
        <span class="pmore" data-tagmore="${esc(t.name)}">${icon("Ic.TaskList.More", 16)}</span>
      </div>`;
    };
    const tagRoots = st.tags.filter((t) => !t.parent || !st.tags.find((p) => p.name === t.parent));
    const tags = tagRoots.map((t) =>
      tagRow(t, false) + st.tags.filter((c) => c.parent === t.name).map((c) => tagRow(c, true)).join("")
    ).join("");

    const filters = st.filters.map((x) => {
      const active = st.ui.view === "filter" && st.ui.filterId === x.id;
      const n = st.tasks.filter((t) => !t.completed && S.matchFilter(t, x)).length;
      return `<div class="nav-item ${active ? "active" : ""}" data-nav="filter" data-filter="${x.id}">
        <span class="pback"></span>
        <span class="ico">${icon("Ic.ProjectList.Filter", 20)}</span>
        <span class="label">${esc(x.name)}</span>
        ${n ? `<span class="count">${n}</span>` : ""}
        <span class="pmore" data-filtermore="${x.id}">${icon("Ic.TaskList.More", 16)}</span>
      </div>`;
    }).join("");

    $("#sidebarScroll").innerHTML = `
      ${row("all", "所有", "Ic.ProjectList.All", counts.all)}
      ${row("today", "今天", todayIco, counts.today)}
      ${row("tomorrow", "明天", "Ic.ProjectList.Tomorrow", counts.tomorrow)}
      ${row("next7", "最近7天", weekIco, counts.next7)}
      ${row("assigned", "指派给我", "Ic.ProjectList.AssignToMe", 0)}
      ${row("inbox", "收集箱", "Ic.ProjectList.Inbox", counts.inbox)}
      ${row("summary", "摘要", "Ic.ProjectList.Summary", 0)}
      <div class="psplit"></div>
      ${section("lists", "清单", addBtn("add-menu", "新建清单或分组"),
        `${groupsHtml}${ungrouped}
         <div class="nav-item ${f === "archive" ? "active" : ""}" data-nav="archive">
           <span class="pback"></span>
           <span class="ico">${icon("Ic.ProjectList.List", 20)}</span>
           <span class="label">已归档</span>
           ${st.lists.filter((l) => l.archived).length ? `<span class="count">${st.lists.filter((l) => l.archived).length}</span>` : ""}
         </div>`,
        st.ui.sideCollapsed && st.ui.sideCollapsed.lists)}
      ${section("teams", "团队", addBtn("team-hub", "创建或加入团队"), teamInner, st.ui.sideCollapsed && st.ui.sideCollapsed.teams)}
      ${section("tags", "标签", addBtn("add-tag", "新建标签"), tags, st.ui.sideCollapsed && st.ui.sideCollapsed.tags)}
      ${section("filters", "过滤器", addBtn("add-filter", "新建过滤器"), filters, st.ui.sideCollapsed && st.ui.sideCollapsed.filters)}
      <div class="psplit"></div>
      ${row("completed", "已完成", "Ic.ProjectList.Completed", 0)}
      ${row("abandoned", "已放弃", "Ic.ProjectList.Abandon", 0)}
      ${row("trash", "垃圾桶", "Ic.ProjectList.Delete", 0)}`;

    
    $("#sidebarFoot").innerHTML = (st.settings && st.settings.miniCalendar) ? miniCalendarHTML() : "";
    if (st.settings && st.settings.miniCalendar) bindMiniCalendar();
  }

  /* ------------------------------ 视图路由 ------------------------------ */
  function renderView() {
    if (WIDGET_MODE) return renderWidget();
    const v = st.ui.view;
    if (["today", "tomorrow", "next7", "inbox", "all", "assigned", "completed", "abandoned", "trash", "list", "tag", "filter"].includes(v)) return renderListView();
    if (v === "calendar") return renderCalendar();
    if (v === "focus") return renderFocus();
    if (v === "habits") return renderHabits();
    if (v === "matrix") return renderMatrix();
    if (v === "countdown") return renderCountdown();
    if (v === "kanban") return renderKanban();
    if (v === "timeline") return renderTimeline();
    if (v === "archive") return renderArchive();
    if (v === "settings") return renderSettings();
    if (v === "stats" || v === "summary") return renderSummary();
    if (v === "ai") return renderAI();
    renderListView();
  }

  /* ------------------------------ AI 助手 ------------------------------
     AI 的写操作不会直接落库：服务端返回 proposal，客户端用确认卡片展示，
     用户点“确认执行”后才调用 execute。读操作（查任务/日程/团队）直接执行。 */
  let aiState = { userKey: null, status: null, statusFor: null, statusLoading: false, statusError: "", messages: [], loading: false, busyProposal: "" };
  const AI_SUGGESTIONS = [
    "今天还有什么没完成？",
    "帮我安排明天上午 10 点写周报",
    "创建一个团队任务：周五下午评审",
    "我这周有哪些时间冲突？",
  ];
  function aiCurrentUserKey() {
    return window.Cloud && Cloud.isActive() ? (Cloud.profile().userId || Cloud.profile().username || "online") : "local";
  }
  function aiResetIfUserChanged() {
    const key = aiCurrentUserKey();
    if (aiState.userKey === key) return;
    aiState = { userKey: key, status: null, statusFor: null, statusLoading: false, statusError: "", messages: [], loading: false, busyProposal: "" };
  }
  function aiEnsureStatus(force = false) {
    aiResetIfUserChanged();
    if (!(window.Cloud && Cloud.isActive())) { aiState.status = null; aiState.statusError = ""; return; }
    const key = aiCurrentUserKey();
    if (!force && (aiState.statusFor === key || aiState.statusLoading)) return;
    aiState.statusLoading = true;
    aiState.statusError = "";
    Cloud.ai.status()
      .then((s) => { aiState.status = s; aiState.statusFor = key; })
      .catch((e) => { aiState.status = null; aiState.statusError = e.message || "无法连接 AI 服务"; aiState.statusFor = key; })
      .finally(() => {
        aiState.statusLoading = false;
        if (st.ui.view === "ai") renderAI();
      });
  }
  const aiEscape = (s) => esc(String(s || "")).replace(/\n/g, "<br>");
  function aiProposalCard(m) {
    const p = m.proposal;
    if (!p) return "";
    const state = p.state || p.status || "pending";
    const expired = state === "pending" && p.expiresAt && p.expiresAt < Date.now();
    const shown = expired ? "expired" : state;
    const kindIcon = { create_task: "Ic.ProjectList.Add", update_task: "Ic.TaskDetail.Markdown", delete_task: "Ic.ProjectList.Delete", complete_task: "Ic.TaskType.Completed", create_project: "Ic.ProjectList.List", create_habit: "Ic.Tabbar.Habit", create_countdown: "Ic.Tabbar.Countdown" };
    const statusText = { pending: "等待确认", executed: "已执行", cancelled: "已取消", expired: "已过期" }[shown] || "等待确认";
    return `<div class="ai-proposal ${shown}">
      <div class="ai-proposal-head">
        <span class="ai-proposal-ico">${icon("Ic.AI.Floating", 16)}</span>
        <span><b>需要你确认</b><small>${esc(p.summary || `${(p.actions || []).length} 个操作`)}</small></span>
        <span class="ai-proposal-state">${statusText}</span>
      </div>
      <div class="ai-proposal-list">
        ${(p.actions || []).map((a, i) => `<div class="ai-action-row">
          <span class="ai-action-index">${i + 1}</span>
          <span class="ai-action-ico">${icon(kindIcon[a.kind] || "Ic.AI.Floating", 14)}</span>
          <span class="ai-action-summary">${esc(a.summary || a.kind)}</span>
        </div>`).join("")}
      </div>
      ${shown === "pending" ? `<div class="ai-proposal-foot">
        <span class="ai-proposal-note">${svgLock(11)}确认后才会写入你的账号</span>
        <button class="btn-ghost ai-cancel-btn" data-ai-cancel="${esc(p.id)}" ${aiState.busyProposal === p.id ? "disabled" : ""}>取消</button>
        <button class="btn-primary ai-exec-btn" data-ai-exec="${esc(p.id)}" ${aiState.busyProposal === p.id ? "disabled" : ""}>${aiState.busyProposal === p.id ? "执行中…" : "确认执行"}</button>
      </div>` : ""}
      ${shown === "executed" ? `<div class="ai-proposal-result">${icon("Ic.Common.CheckedInside", 13)}已按确认内容写入，相关页面已同步刷新</div>` : ""}
    </div>`;
  }
  function aiMessageHTML(m) {
    if (m.role === "user") {
      return `<div class="ai-msg user"><div class="ai-user-bubble">${aiEscape(m.content)}</div></div>`;
    }
    return `<div class="ai-msg assistant">
      <span class="ai-avatar">${icon("Ic.Tabbar.AI", 18)}</span>
      <div class="ai-msg-main">
        <div class="ai-md ${m.error ? "ai-error-text" : ""}">${m.content ? md(m.content) : ""}</div>
        ${m.proposal ? aiProposalCard(m) : ""}
        ${m.provider ? `<div class="ai-provider">${esc(m.provider.name || "AI")} · ${esc(m.provider.model || "")}</div>` : ""}
      </div>
    </div>`;
  }
  function renderAI() {
    aiEnsureStatus();
    const online = window.Cloud && Cloud.isActive();
    if (!online) {
      $("#view").innerHTML = `<div class="ai-view"><div class="ai-shell">
        <div class="ai-head"><span class="ai-head-title"><span class="ai-brand">${icon("Ic.Tabbar.AI", 20)}</span><b>AI 助手</b></span></div>
        <div class="ai-empty ai-login-state">
          <div class="ai-orbit"><span>${icon("Ic.Tabbar.AI", 34)}</span></div>
          <h3>登录后，让 AI 帮你打理清单</h3>
          <p>AI 可以读取你账号里的任务、清单、习惯、倒数日和团队日程，并用确认卡片帮你创建、修改或完成任务。</p>
          <button class="btn-primary" data-ai-login>登录账号</button>
        </div>
      </div></div>`;
      const login = $("[data-ai-login]");
      if (login) login.onclick = () => openLogin();
      return;
    }
    const status = aiState.status;
    const configured = !!(status && status.configured);
    const disabled = !configured;
    const headStatus = aiState.statusError
      ? `<span class="ai-status bad"><i></i>AI 连接异常</span>`
      : configured
        ? `<span class="ai-status ok"><i></i>${status.providers > 1 ? `${status.providers} 个 AI 服务已就绪` : "AI 已就绪"}</span>`
        : `<span class="ai-status off"><i></i>${aiState.statusLoading ? "正在连接…" : "未配置 AI 服务"}</span>`;
    const welcome = `<div class="ai-welcome">
      <div class="ai-orbit small"><span>${icon("Ic.Tabbar.AI", 28)}</span></div>
      <h3>今天想先处理什么？</h3>
      <p>我可以查看你的任务和日程，也能帮你创建、调整任务。所有修改都会先给你一张确认卡片。</p>
      <div class="ai-suggestions">${AI_SUGGESTIONS.map((s) => `<button data-ai-suggest="${esc(s)}">${esc(s)}</button>`).join("")}</div>
    </div>`;
    const setupState = !configured && !aiState.statusLoading ? `<div class="ai-setup-state">
      <span class="ai-setup-ico">${icon("Ic.Setting.TeamMember", 24)}</span>
      <div><b>管理员还没有配置 AI 服务</b><p>在服务端管理后台的「AI 服务」里添加 Base URL、API Key 和模型，即可启用助手与多服务故障转移。</p>
      <button class="btn-ghost" data-ai-refresh>重新检查</button></div>
    </div>` : "";
    $("#view").innerHTML = `<div class="ai-view"><div class="ai-shell">
      <div class="ai-head">
        <span class="ai-head-title"><span class="ai-brand">${icon("Ic.Tabbar.AI", 20)}</span><b>AI 助手</b>${headStatus}</span>
        <span class="ai-head-actions">
          <button class="ai-head-btn" data-ai-refresh title="刷新 AI 状态">${icon("Ic.Tabbar.Sync", 16)}</button>
          <button class="ai-head-btn" data-ai-clear title="新对话" ${aiState.messages.length ? "" : "disabled"}>${icon("Ic.TaskOM.AddGroupTop", 16)}新对话</button>
        </span>
      </div>
      <div class="ai-scroll" id="aiScroll">
        ${aiState.messages.length ? aiState.messages.map(aiMessageHTML).join("") : welcome}
        ${aiState.statusError ? `<div class="ai-setup-state bad"><span class="ai-setup-ico">${icon("Ic.Common.LargeWarning", 22)}</span><div><b>暂时无法连接 AI 服务</b><p>${esc(aiState.statusError)}</p><button class="btn-ghost" data-ai-refresh>重试</button></div></div>` : ""}
        ${aiState.loading ? `<div class="ai-msg assistant"><span class="ai-avatar">${icon("Ic.Tabbar.AI", 18)}</span><div class="ai-msg-main"><div class="ai-thinking"><i></i><i></i><i></i><span>正在整理你的任务…</span></div></div></div>` : ""}
        ${setupState}
      </div>
      <div class="ai-composer ${disabled ? "disabled" : ""}">
        <textarea id="aiInput" rows="1" maxlength="4000" placeholder="${disabled ? "配置 AI 服务后即可对话" : "告诉 AI 你想做什么，例如：明天上午 10 点提醒我写周报"}" ${disabled ? "disabled" : ""}></textarea>
        <button class="ai-send" data-ai-send title="发送" ${disabled || aiState.loading ? "disabled" : ""}>${icon("Ic.Common.RightArrow", 18)}</button>
        <div class="ai-composer-hint">Enter 发送 · Shift + Enter 换行 · 写操作需要你确认</div>
      </div>
    </div></div>`;
    const input = $("#aiInput");
    const send = () => aiSend(input ? input.value : "");
    const sendBtn = $("[data-ai-send]");
    if (sendBtn) sendBtn.onclick = send;
    if (input) {
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
        if (e.key === "Escape") input.blur();
      });
      input.addEventListener("input", () => {
        input.style.height = "auto";
        input.style.height = Math.min(140, input.scrollHeight) + "px";
      });
      setTimeout(() => input.focus(), 30);
    }
    $("[data-ai-clear]") && ($("[data-ai-clear]").onclick = () => {
      aiState.messages = [];
      aiState.busyProposal = "";
      renderAI();
    });
    $$("[data-ai-refresh]").forEach((b) => b.onclick = () => aiEnsureStatus(true));
    $$("[data-ai-suggest]").forEach((b) => b.onclick = () => aiSend(b.dataset.aiSuggest));
    $$("[data-ai-exec]").forEach((b) => b.onclick = () => aiExecuteProposal(b.dataset.aiExec));
    $$("[data-ai-cancel]").forEach((b) => b.onclick = () => aiCancelProposal(b.dataset.aiCancel));
    const scroll = $("#aiScroll");
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }
  async function aiSend(text) {
    const message = String(text || "").trim();
    if (!message || aiState.loading) return;
    if (!(window.Cloud && Cloud.isActive())) { openLogin(); return; }
    if (aiState.status && aiState.status.configured === false) { toast("管理员还没有配置 AI 服务"); return; }
    const input = $("#aiInput");
    if (input) input.value = "";
    aiState.messages.push({ role: "user", content: message, at: Date.now() });
    aiState.loading = true;
    renderAI();
    try {
      const history = aiState.messages
        .filter((m) => (m.role === "user" || m.role === "assistant") && m.content && !m.error)
        .slice(0, -1)
        .slice(-20)
        .map((m) => ({ role: m.role, content: m.content }));
      const res = await Cloud.ai.chat({ message, history, tzOffset: new Date().getTimezoneOffset() });
      aiState.messages.push({
        role: "assistant",
        content: res.reply || (res.proposal ? "我准备好了操作，请确认后执行。" : "我没有生成有效回复，请换一种说法再试。"),
        proposal: res.proposal ? { ...res.proposal, state: res.proposal.status || "pending" } : null,
        provider: res.provider || null,
        error: res.error || "",
        at: Date.now(),
      });
    } catch (e) {
      aiState.messages.push({ role: "assistant", content: `连接 AI 失败：${e.message || "请稍后再试"}`, error: "network", at: Date.now() });
    } finally {
      aiState.loading = false;
      renderAI();
    }
  }
  async function aiExecuteProposal(id) {
    if (!id || aiState.busyProposal) return;
    aiState.busyProposal = id;
    renderAI();
    try {
      const res = await Cloud.ai.execute(id);
      const msg = aiState.messages.find((m) => m.proposal && m.proposal.id === id);
      if (msg) {
        msg.proposal.state = "executed";
        msg.proposal.result = res.results || [];
      }
      toast(`已执行 ${res.results ? res.results.length : 0} 个操作`);
      try { await Cloud.syncNow(); } catch (e) { /* 离线时下一次自动同步 */ }
    } catch (e) {
      const msg = aiState.messages.find((m) => m.proposal && m.proposal.id === id);
      if (msg && /过期/.test(e.message || "")) { msg.proposal.state = "expired"; toast("操作已过期，请让 AI 重新生成"); }
      else toast(e.message || "执行失败");
    } finally {
      aiState.busyProposal = "";
      renderAI();
    }
  }
  async function aiCancelProposal(id) {
    if (!id || aiState.busyProposal) return;
    aiState.busyProposal = id;
    try {
      await Cloud.ai.cancel(id);
      const msg = aiState.messages.find((m) => m.proposal && m.proposal.id === id);
      if (msg) msg.proposal.state = "cancelled";
      toast("已取消这组操作");
    } catch (e) { toast(e.message || "取消失败"); }
    finally { aiState.busyProposal = ""; renderAI(); }
  }

  /* ------------------------------ 列表 ------------------------------ */
  function filteredTasks() {
    const v = st.ui.view;
    let list;
    if (v === "tag") { const fam = S.tagFamily(st.ui.tag); list = st.tasks.filter((t) => (t.tags || []).some((g) => fam.includes(g))); }
    else if (v === "filter") {
      const f = st.filters.find((x) => x.id === st.ui.filterId);
      list = f ? st.tasks.filter((t) => S.matchFilter(t, f)) : [];
    } else if (v === "completed") list = st.tasks.filter((t) => t.completed && !isArchived(t.listId) && inDoneRange(t));
    else if (v === "abandoned") list = st.tasks.filter((t) => t.abandoned);
    else if (v === "trash") list = st.tasks.filter((t) => t.deleted);
    else if (v === "all") list = st.tasks.filter((t) => !isArchived(t.listId));
    else list = S.tasksOf(currentFilter()).filter((t) => !isArchived(t.listId));
    return S.sortTasks(list, st.ui.sort);
  }

  function taskMeta(t) {
    const out = [];
    if (t.due) {
      const d = S.diffDays(t.due, S.today());
      const cls = d < 0 && !t.completed ? "overdue" : d === 0 ? "today" : "";
      out.push(`<span class="m ${cls}">${svgCalendar(12)}${esc(S.dueLabel(t.due, t.dueTime))}</span>`);
    }
    if (t.repeatRule) out.push(`<span class="m">${svgRepeat(12)}${esc(S.repeatLabel(t.repeatRule))}</span>`);
    if (t.remindOffset != null) out.push(`<span class="m">${svgClock(12)}</span>`);
    if (t.subtasks && t.subtasks.length) {
      const done = t.subtasks.filter((s) => s.done).length;
      out.push(`<span class="m sub-count">${svgList(12)}${done}/${t.subtasks.length}</span>`);
    }
    if (t.note && t.note.trim()) out.push(`<span class="m">${svgNote(12)}</span>`);
    if (t.attachments && t.attachments.length) out.push(`<span class="m">${svgPaperclip(12)}${t.attachments.length}</span>`);
    if (t.comments && t.comments.length) out.push(`<span class="m">💬 ${t.comments.length}</span>`);
    (t.tags || []).forEach((tag) => out.push(`<span class="tag-chip">#${esc(tag)}</span>`));
    if (v_isListless()) {
      const l = S.listById(t.listId);
      out.push(`<span class="m">${esc(l.name)}</span>`);
    }
    return out.join("");
  }
  function v_isListless() {
    return ["today", "next7", "all", "completed", "filter", "tag"].includes(st.ui.view);
  }

  
  const WEEK_CN = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  function dayStart(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function isOverdue(t) {
    if (!t.due || t.completed) return false;
    const today = dayStart(new Date());
    const d = new Date(t.due + "T00:00:00");
    if (d < today) return true;
    if (d > today) return false;
    if (!t.dueTime) return false;
    const n = new Date();
    const hm = String(n.getHours()).padStart(2, "0") + ":" + String(n.getMinutes()).padStart(2, "0");
    return t.dueTime < hm;
  }
  function taskDateLabel(t) {
    if (!t.due) return "";
    const today = dayStart(new Date());
    const d = new Date(t.due + "T00:00:00");
    if (isNaN(d.getTime())) return "";
    const diff = Math.round((d - today) / 864e5);
    
    if (st.settings.showCountdown) {
      if (diff === 0) return "今天";
      return diff > 0 ? `${diff} 天后` : `${-diff} 天前`;
    }
    const allDay = !t.dueTime;
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const totalDays = Math.round((weekStart - today) / 864e5);
    const md = `${d.getMonth() + 1}月${d.getDate()}日`;
    const short = d.getFullYear() !== today.getFullYear() ? `${d.getFullYear()}年${md}` : md;
    if (diff === 0) return allDay ? "今天" : t.dueTime;
    if (diff === 1) return "明天";
    if (diff === 2) return "后天";
    if (diff === -1) return "昨天";
    if (diff >= 2 && diff < totalDays + 7) return WEEK_CN[d.getDay()];
    if (diff >= totalDays + 7 && diff < totalDays + 14) return "下" + WEEK_CN[d.getDay()];
    return short;
  }

  /* -------------------- 时间冲突 --------------------
     同一天内带开始时间的未完成任务，区间重叠即视为冲突；没填结束时间时按 30 分钟估算。
     团队任务和普通任务共用一套时间字段，所以会一起参与检测。 */
  const CONFLICT_DEFAULT_MINUTES = 30;
  let conflictCache = { sig: null, primed: false, ids: new Set(), pairs: [], byTask: new Map(), announced: new Set() };
  function hhmmMinute(v) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || ""));
    if (!m) return null;
    const h = Number(m[1]), mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }
  function conflictScan() {
    const relevant = st.tasks.filter((t) => t && !t.completed && !t.deleted && t.due && t.dueTime && !t.isAllDay);
    const sig = relevant.map((t) => `${t.id}:${t.due}:${t.dueTime}:${t.endTime || ""}`).sort().join("|");
    if (sig === conflictCache.sig) return conflictCache;
    const byDate = new Map();
    for (const t of relevant) {
      const start = hhmmMinute(t.dueTime);
      if (start == null) continue;
      let end = t.endTime ? hhmmMinute(t.endTime) : start + CONFLICT_DEFAULT_MINUTES;
      if (end == null || end <= start) end = Math.min(24 * 60, start + CONFLICT_DEFAULT_MINUTES);
      const key = String(t.due).slice(0, 10);
      if (!byDate.has(key)) byDate.set(key, []);
      byDate.get(key).push({ t, start, end });
    }
    const pairs = [];
    const byTask = new Map();
    for (const [date, arr] of byDate) {
      arr.sort((a, b) => a.start - b.start || a.end - b.end);
      for (let i = 0; i < arr.length; i++) {
        for (let j = i + 1; j < arr.length && arr[j].start < arr[i].end; j++) {
          const a = arr[i].t, b = arr[j].t;
          if (a.id === b.id) continue;
          const overlapStart = Math.max(arr[i].start, arr[j].start);
          const overlapEnd = Math.min(arr[i].end, arr[j].end);
          if (overlapEnd <= overlapStart) continue;
          pairs.push({ key: `${date}:${a.id}:${b.id}`, date, a, b, start: overlapStart, end: overlapEnd });
          if (!byTask.has(a.id)) byTask.set(a.id, []);
          if (!byTask.has(b.id)) byTask.set(b.id, []);
          byTask.get(a.id).push(b);
          byTask.get(b.id).push(a);
        }
      }
    }
    pairs.sort((x, y) => x.date.localeCompare(y.date) || x.start - y.start);
    const ids = new Set(byTask.keys());
    const next = { sig, primed: conflictCache.primed, ids, pairs, byTask, announced: conflictCache.announced || new Set() };
    const quiet = !next.primed || (window.Cloud && window.Cloud.status && window.Cloud.status().syncing);
    const fresh = pairs.find((p) => !next.announced.has(p.key));
    pairs.forEach((p) => next.announced.add(p.key));
    next.primed = true;
    conflictCache = next;
    if (fresh && !quiet) {
      const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      toast(`时间冲突：「${fresh.a.title || "未命名"}」与「${fresh.b.title || "未命名"}」在 ${fmt(fresh.start)}-${fmt(fresh.end)} 重叠`);
    }
    return conflictCache;
  }
  const conflictLabel = (t) => {
    const others = conflictCache.byTask.get(t.id) || [];
    return others.length ? `与「${others.map((x) => x.title || "未命名").slice(0, 2).join("」「")}」时间重叠` : "";
  };
  function fmtMinute(v) {
    return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
  }
  function openConflictDialog(pairs) {
    const ids = new Set(filteredTasks().map((t) => t.id));
    const rows = (pairs || conflictCache.pairs).filter((p) => ids.has(p.a.id) || ids.has(p.b.id));
    if (!rows.length) { toast("当前视图没有时间冲突"); return; }
    const taskRowHtml = (t, side) => {
      const tm = teamOfTask(t);
      return `<button class="conflict-task ${side}" data-conflict-task="${t.id}">
        <span class="conflict-task-time">${t.dueTime || ""}${t.endTime ? "-" + t.endTime : ""}</span>
        <span class="conflict-task-main"><b>${esc(t.title || "未命名")}</b><small>${esc((S.listById(t.listId) || {}).name || "")}${tm ? " · 团队" : ""}</small></span>
        ${icon("Ic.Common.RightArrow", 12)}
      </button>`;
    };
    const m = openModal(`
      <div class="conflict-modal-intro">${icon("Ic.Common.LargeWarning", 20)}<span>同一时段安排了多个任务。可以调整时间，或先把当前时段的任务完成。</span></div>
      <div class="conflict-list">${rows.map((p) => `
        <div class="conflict-card">
          <div class="conflict-card-date">${esc(p.date)} · ${fmtMinute(p.start)}-${fmtMinute(p.end)} 重叠</div>
          ${taskRowHtml(p.a, "a")}
          ${taskRowHtml(p.b, "b")}
        </div>`).join("")}</div>`, { title: "时间冲突", cls: "conflict-modal", footer: `<button class="btn-ghost" data-modal-close>知道了</button>` });
    m.body.querySelectorAll("[data-conflict-task]").forEach((b) => b.onclick = () => {
      const id = b.dataset.conflictTask;
      m.close();
      openDetail(id);
    });
  }

  function taskRow(t, opts = {}) {
    const sel = st.ui.selectedTask === t.id;
    const picked = (st.ui.selectedIds || []).includes(t.id);
    const prioCls = t.priority === 2 ? "high" : t.priority === 1 ? "mid" : t.priority === 3 ? "low" : "none";
    const label = taskDateLabel(t);
    const dcls = isOverdue(t) ? "overdue" : "";
    const chk = t.completed ? "Ic.TaskType.Completed" : "Ic.TaskType.Uncompleted";
    const l = S.listById(t.listId);
    const multiList = ["today", "all", "filter", "tag", "search", "summary"].includes(st.ui.view);
    const showProj = opts.showProject !== false && multiList;
    const ico = [];
    if ((t.subtasks || []).length) ico.push("Ic.TaskList.SubTask");
    if ((t.attachments || []).length) ico.push("Ic.TaskList.Attachment");
    if (t.note) ico.push("Ic.ScheduleDetail.Detail");
    if (t.repeatRule) ico.push("Ic.ScheduleDetail.Repeat");
    if (t.remindOffset != null) ico.push("Ic.ScheduleDetail.Remind");
    const chips = (t.tags || []).slice(0, 2).map((g) => {
      const tc = (st.tags || []).find((x) => x.name === g);
      return `<span class="tag-chip" style="background:${(tc ? tc.color : "#4772FA") + "66"}">${esc(g)}</span>`;
    }).join("");
    const tm = teamOfTask(t);
    const teamChip = tm && st.ui.listId !== t.listId
      ? `<span class="team-chip" title="${esc(tm.name || "团队")}">${icon("Ic.Sharing.Team", 11)}${esc(tm.name || "团队")}</span>`
      : "";
    const teamLocked = !!(t.teamId && !teamTaskCanManage(t));
    const conflict = conflictCache.ids.has(t.id);
    return `<div class="task ${t.completed ? "done" : ""} ${sel ? "selected" : ""} ${picked ? "picked" : ""} prio-${prioCls} ${opts.selectable ? "batch" : ""} ${conflict ? "has-conflict" : ""}"
      data-task="${t.id}" draggable="${teamLocked ? "false" : "true"}">
      <div class="task-back"></div>
      ${t.color ? `<span class="task-color" style="background:${t.color}"></span>` : ""}
      <div class="task-flow">
        <span class="task-span"></span>
        ${opts.selectable ? `<button class="sel-box ${picked ? "on" : ""}" data-sel="${t.id}" aria-label="选择">${svgCheck(9)}</button>` : ""}
        <button class="check" data-check="${t.id}" aria-label="完成">${icon(chk, 17)}</button>
        <div class="task-main">
          <div class="task-title${t.title ? "" : " empty"}">${t.title ? esc(t.title) : "无标题"}</div>
        </div>
        <div class="task-tail">
          ${teamChip}
          ${conflict ? `<span class="conflict-chip" title="${esc(conflictLabel(t))}">${icon("Ic.Common.LargeWarning", 11)}冲突</span>` : ""}
          ${chips}
          ${l && showProj ? `<span class="proj-chip" data-projlist="${l.id}" title="${esc(l.name)}"><i style="background:${l.color}"></i><span>${esc(l.name)}</span></span>` : ""}
          <div class="task-icons">
            ${ico.map((n) => `<span class="ti${n === "Ic.TaskList.SubTask" ? " ti-sub" : ""}">${icon(n, 14)}</span>`).join("")}
            ${label ? `<span class="task-time ${dcls}">${esc(label)}</span>` : ""}
          </div>
        </div>
        <div class="task-line"></div>
      </div>
      <div class="task-drag" title="拖动排序">${icon("DragBarIcon", 12)}</div>
      <button class="task-more" data-more="${t.id}" aria-label="更多" ${teamLocked ? "hidden" : ""}>${icon("Ic.TaskList.More", 8)}</button>
    </div>`;
  }

  
  function outSection(list, rowHtml, atTop) {
    const open = !st.ui.odCollapsed;
    return `<div class="sec-out${open ? " open" : ""}${atTop ? " top" : ""}">
      <div class="sec-out-h" data-action="toggle-overdue">
        <span class="chev${open ? "" : " off"}">${svgChevron(12)}</span>
        <span class="t">已过期</span><span class="n">${list.length}</span>
        <span class="sp"></span>
        <span class="post" data-action="postpone-overdue" title="顺延至今天">顺延</span>
      </div>
      ${open ? list.map(rowHtml).join("") : ""}
    </div>`;
  }

  function renderListView() {
    const conflictIndex = conflictScan();
    const list = filteredTasks();
    const open = list.filter((t) => !t.completed);
    const done = st.settings.hideComplete ? [] : list.filter((t) => t.completed);
    const teamList = st.ui.view === "list" ? teamListOf(st.ui.listId) : null;
    const teamLocked = !!(teamList && Number(teamList.teamCanManage) !== 1);
    const showQuickAdd = !["completed", "archive", "abandoned", "trash"].includes(st.ui.view) && !teamLocked;
    const selected = st.ui.selectedIds || [];
    const sort = st.ui.sort || { field: "order", dir: "asc" };
    const sortName = { order: "手动", due: "日期", priority: "优先级", title: "标题", created: "创建时间" }[sort.field] || "手动";

    const grouped = st.ui.view === "all" && st.ui.groupByList;
    
    const odOn = st.ui.view === "today" || st.ui.view === "next7";
    const odSet = odOn ? new Set(open.filter((t) => t.due && t.due < S.today())) : new Set();
    const odList = odOn ? open.filter((t) => odSet.has(t)) : [];
    const bodyList = odSet.size ? open.filter((t) => !odSet.has(t)) : open;
    const odAtBottom = ((st.settings.taskDefault || {}).overduePos || "top") === "bottom";
    const rowHtml = (t) => taskRow(t, { selectable: !!st.ui.selectMode });
    /* 已完成页按清单分组：分组头 = 清单色点 8 + 名称 13 + 条数 12（CompletedListView 的 GroupStyle） */
    const doneHtml = () => {
      if (st.ui.view !== "completed") return done.map((t) => taskRow(t, { selectable: !!st.ui.selectMode })).join("");
      const groups = new Map();
      done.forEach((t) => {
        const k = t.listId || "";
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(t);
      });
      return [...groups.entries()].map(([k, arr]) => {
        const l = S.listById(k) || { name: "收件箱", color: "#4772FA" };
        return `<div class="done-grp"><i style="background:${l.color}"></i><span>${esc(l.name)}</span><b>${arr.length}</b><span class="line"></span></div>`
          + arr.map((t) => taskRow(t, { selectable: !!st.ui.selectMode })).join("");
      }).join("");
    };
    const odHtml = odList.length ? outSection(odList, rowHtml, !odAtBottom) : "";
    let openHtml;
    if (!open.length) {
      openHtml = `
          <div class="empty">
            <div class="art">${svgCheck(38)}</div>
            <h3>${st.ui.view === "today" ? "今天的事情都完成了" : "这里还没有任务"}</h3>
            <p>${showQuickAdd ? "在上方输入框添加一个任务吧" : "完成的任何任务都会出现在这里"}</p>
          </div>`;
    } else if (!grouped) {
      const body = bodyList.map(rowHtml).join("");
      openHtml = odAtBottom ? body + odHtml : odHtml + body;
    } else {
      const by = {};
      open.forEach((t) => { (by[t.listId] = by[t.listId] || []).push(t); });
      openHtml = Object.keys(by).map((lid) => {
        const l = S.listById(lid);
        return `<div class="group-head"><span class="dot" style="background:${l.color}"></span>${esc(l.name)}<span class="g-n">${by[lid].length}</span><span class="g-line"></span></div>`
          + by[lid].map((t) => taskRow(t, { selectable: !!st.ui.selectMode })).join("");
      }).join("");
    }

    $("#view").innerHTML = `
      <div class="view-head">
        <div class="view-title-row">
          <span class="view-title">${esc(viewTitle())}</span>
          <div class="view-tools">
            ${st.ui.view === "today" ? `<button class="icon-btn" data-action="ai-suggest" title="推荐任务">${icon("Ic.TaskOM.RecommendTask", 20)}</button>` : ""}
            <button class="icon-btn" data-action="sort" title="分组排序">${icon("Ic.TaskOM.Sort", 20)}</button>
            <button class="icon-btn" data-action="view-more" title="更多">${icon("Ic.TaskList.More", 20)}</button>
          </div>
        </div>
        ${teamList ? `
        <div class="team-view-bar ${teamLocked ? "locked" : ""}">
          <span class="team-view-badge" style="background:${teamList.color}">${icon("Ic.Sharing.Team", 18)}</span>
          <span class="team-view-copy"><b>${esc(teamList.name)}</b><small>${teamRoleLabel(teamList.teamRole)} · ${Number(teamList.teamMemberCount) || 1} 位成员 · 任务实时同步</small></span>
          <button class="team-view-manage" data-teammanage="${teamList.teamId}">${icon("Ic.Sharing.TeamSetting", 14)}团队管理</button>
        </div>` : ""}
        ${st.ui.view === "completed" || st.ui.view === "filter" ? `
        <div class="view-meta-row">
          ${st.ui.view === "completed" ? `
            <div class="seg seg-sm">
              ${[["today", "今天"], ["week", "本周"], ["month", "本月"], ["all", "全部"]].map(([k, l]) =>
                `<button class="${(st.ui.doneRange || "all") === k ? "on" : ""}" data-donerange="${k}">${l}</button>`).join("")}
            </div>` : ""}
          ${st.ui.view === "filter" ? `<button class="btn-ghost" style="height:24px;margin-left:8px" data-action="edit-filter">编辑条件</button>` : ""}
        </div>` : ""}
        ${showQuickAdd ? `<div class="quick-add" data-quickadd>
          <span class="qa-plus">${icon("Ic.ProjectList.Add", 16)}</span>
          <input id="qaInput" placeholder="${teamList ? "添加团队任务" : "添加任务"}" autocomplete="off" />
          <span class="qa-parsed" id="qaHint" hidden></span>
          <span class="qa-ops">
            <button class="qa-op qa-date" data-action="qa-date" title="日期与提醒">${icon("Ic.TaskOM.DateRemind", 18)}</button>
            <button class="qa-op qa-more" data-action="qa-more" title="更多">${icon("Ic.Common.DownArrow", 16)}</button>
          </span>
        </div>` : ""}
        ${teamLocked ? `<div class="team-readonly-note">${svgLock(14)}<span>你可以查看并完成任务；添加或修改团队任务需要管理员授予「可管理任务」权限。</span></div>` : ""}
      </div>
      ${(() => {
        const ids = new Set(list.map((t) => t.id));
        const pairs = conflictIndex.pairs.filter((p) => ids.has(p.a.id) || ids.has(p.b.id));
        if (!pairs.length) return "";
        const n = new Set(pairs.flatMap((p) => [p.a.id, p.b.id])).size;
        return `<div class="conflict-banner" data-conflict-open>
          <span class="conflict-banner-ico">${icon("Ic.Common.LargeWarning", 18)}</span>
          <span class="conflict-banner-copy"><b>${n} 个任务时间重叠</b><small>${pairs.length} 处冲突 · 点击查看并调整日程</small></span>
          <button class="conflict-banner-btn">查看冲突</button>
        </div>`;
      })()}
      <div class="task-scroll ${selected.length ? "has-batch" : ""} ${st.settings.showDetails === false ? "no-detail" : ""} ${st.settings.showSubtasks === false ? "no-sub" : ""}" id="taskScroll">
        ${openHtml}
        ${done.length ? `
          <div class="section-head ${st.ui.doneCollapsed ? "collapsed" : ""}" data-action="toggle-done">
            <span class="chev">${svgChevron(12)}</span>
            <span>已完成</span><span class="n">${done.length}</span><span class="line"></span>
          </div>
          ${st.ui.doneCollapsed ? "" : doneHtml()}
        ` : ""}
        ${open.length ? `<div class="list-foot">${svgCheck(13)} 干得不错，继续保持</div>` : ""}
      </div>
      ${selected.length ? `
        <div class="batch-bar">
          <span class="bb-count">已选 ${selected.length}</span>
          <button data-batch="done">${svgCheck(12)} 完成</button>
          <button data-batch="move">${svgInbox(13)} 移动</button>
          <button data-batch="prio">${svgFlag(13)} 优先级</button>
          <button data-batch="tag">${svgTag(13)} 标签</button>
          <button data-batch="del" class="danger">${svgTrash(13)} 删除</button>
          <button data-batch="clear" class="bb-x">取消</button>
        </div>` : ""}`;

    const conflictBanner = $("[data-conflict-open]");
    if (conflictBanner) conflictBanner.addEventListener("click", () => openConflictDialog());
    const input = $("#qaInput");
    if (input) {
      input.addEventListener("input", () => updateQaHint(input));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && input.value.trim()) {
          const parsed = S.parseQuickAdd(input.value);
          const extra = {};
          if (["today", "next7"].includes(st.ui.view)) extra.due = parsed.due || S.today();
          if (st.ui.view === "list") extra.listId = st.ui.listId;
          if (st.ui.view === "tag") extra.tags = [st.ui.tag];
          const finalList = parsed.listId || extra.listId || st.settings.newTask.listId || "inbox";
          S.addTask({
            title: parsed.title, due: parsed.due || qaDue || extra.due || null,
            dueTime: parsed.dueTime || qaTime || null,
            isAllDay: !(parsed.dueTime || qaTime), priority: parsed.priority || qaPrio, tags: parsed.tags,
            listId: finalList,
            teamId: teamList && finalList === teamList.id ? teamList.teamId : undefined,
            repeatRule: parsed.repeatRule || null, remindOffset: parsed.remindOffset,
          });
          input.value = "";
          qaDue = null; qaPrio = 0; qaTime = null;
          updateQaHint(input);
          playSound("pop.wav", 0.35);
          render();
          const ni = $("#qaInput");
          if (ni) ni.focus();
        }
        if (e.key === "Escape") input.blur();
      });
    }
    
    const qaDateBtn = $(".qa-date");
    if (qaDateBtn) qaDateBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      
      openSetDateDialog(qaDateBtn, {
        due: qaDue, dueTime: qaTime, alignRight: true,
        onSave: (v) => { qaDue = v.due; qaTime = v.dueTime; updateQaHint($("#qaInput")); },
      });
    });
    const qaMoreBtn = $(".qa-more");
    if (qaMoreBtn) qaMoreBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const p = popover(qaMoreBtn, `
        <button class="mi" data-qap="2">高优先级</button>
        <button class="mi" data-qap="1">中优先级</button>
        <button class="mi" data-qap="3">低优先级</button>
        <button class="mi" data-qap="0">无优先级</button>`, { alignRight: true });
      p.addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-qap]");
        if (!b) return;
        qaPrio = Number(b.dataset.qap);
        closePopover();
        updateQaHint($("#qaInput"));
      });
    });
  }

  function updateQaHint(input) {
    const hint = $("#qaHint");
    if (!hint) return;
    const v = input.value.trim();
    const bits = [];
    
    if (qaDue) bits.push(S.dueLabel(qaDue, qaTime));
    if (qaPrio) bits.push(PRIO_LABEL[qaPrio] + "优先级");
    if (v && st.settings.smartParse !== false) {
      const p = S.parseQuickAdd(v);
      if (p.due) bits.push(S.dueLabel(p.due, p.dueTime));
      else if (p.dueTime) bits.push(p.dueTime);
      if (p.priority) bits.push(PRIO_LABEL[p.priority] + "优先级");
      if (p.repeatRule) bits.push(S.repeatLabel(p.repeatRule));
      if (p.remindOffset != null) bits.push(`提醒 ${p.remindOffset} 分钟前`);
      p.tags.forEach((t) => bits.push("#" + t));
    }
    if (bits.length) { hint.hidden = false; hint.textContent = bits.join(" · "); }
    else hint.hidden = true;
  }

  function subTitle() {
    const v = st.ui.view;
    const d = new Date();
    const dateStr = `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${S.WEEK_FULL[d.getDay()]}`;
    if (v === "today") return dateStr;
    if (v === "next7") return "未来一周的任务都在这里";
    if (v === "inbox") return "没有归类的想法先放这里";
    if (v === "all") return `共 ${filteredTasks().length} 个任务（不含归档清单）`;
    if (v === "completed") {
      const r = { today: "今天", week: "本周", month: "本月", all: "全部" }[st.ui.doneRange || "all"];
      return `${r}完成 · ${filteredTasks().length} 个`;
    }
    if (v === "list") return `${filteredTasks().length} 个任务`;
    if (v === "tag") return `标签 · ${st.ui.tag}`;
    if (v === "filter") {
      const f = st.filters.find((x) => x.id === st.ui.filterId);
      if (!f) return "";
      return `${f.match === "any" ? "满足任一" : "满足全部"} ${f.rules.length} 个条件 · ${filteredTasks().length} 个任务`;
    }
    return "";
  }

  /* ------------------------------ 详情 ------------------------------ */
  function renderDetail() {
    const d = $("#detail");
    if (st.ui.selectedHabit && st.ui.view === "habits") {
      if (renderHabitDetail()) return;
    }
    const t = st.tasks.find((x) => x.id === st.ui.selectedTask);
    if (!t) {
      d.hidden = true;
      d.classList.remove("is-popup");
      $("#app").classList.remove("detail-open");
      document.body.classList.remove("detail-popup");
      return;
    }
    d.hidden = false;
    /* TaskListViewOptionsDialog「任务详情样式」：Side = 右侧栏（默认） / Popup = 居中浮层 */
    const isPopup = (st.settings.detailLayout || "Side") === "Popup";
    d.classList.toggle("is-popup", isPopup);
    document.body.classList.toggle("detail-popup", isPopup);
    if (isPopup) $("#app").classList.remove("detail-open");
    else $("#app").classList.add("detail-open");
    const l = S.listById(t.listId);
    const detailTeam = teamOfTask(t);
    const teamReadOnly = !!(t.teamId && !teamTaskCanManage(t));
    const prioColor = { 2: "var(--prio-high)", 1: "var(--prio-mid)", 3: "var(--prio-low)", 0: "var(--text-3)" }[t.priority];
    const remindLabel = t.remindOffset == null ? "不提醒"
      : t.remindOffset === 0 ? "准时提醒"
      : t.remindOffset % 1440 === 0 ? `提前 ${t.remindOffset / 1440} 天`
      : t.remindOffset % 60 === 0 ? `提前 ${t.remindOffset / 60} 小时`
      : `提前 ${t.remindOffset} 分钟`;

    d.innerHTML = `
      <div class="detail-head">
        <button class="dh-back" data-action="close-detail" title="返回">${icon("Ic.Common.LeftArrow", 16)}</button>
        <button class="dh-chk ${t.completed ? "on" : ""}" data-check="${t.id}" title="完成">${t.completed ? icon("Ic.Common.CheckedInside", 11) : ""}</button>
        <span class="dh-split"></span>
        <button class="dh-date" data-setdate="${t.id}" ${teamReadOnly ? "disabled" : ""}>
          ${icon("Ic.TaskOM.DateRemind", 20)}
          <span class="${t.due || t.dueTime ? "" : "empty"}">${t.due ? esc(S.dueLabel(t.due, t.dueTime)) : (t.dueTime ? esc(t.dueTime) : "添加日期")}</span>
        </button>
        <div class="dh-right">
          <button class="icon-btn ${t.completed ? "on" : ""}" data-check="${t.id}" title="完成">${svgCheck(14)}</button>
          ${teamReadOnly ? "" : `<button class="icon-btn" data-more="${t.id}" title="更多">${svgMore(14)}</button>`}
        </div>
      </div>
      ${detailTeam ? `<div class="detail-team-bar ${teamReadOnly ? "locked" : ""}">
        ${icon(teamReadOnly ? "Ic.Sharing.Team" : "Ic.Sharing.Team", 14)}
        <span>${esc(detailTeam.name || t.teamName || "团队")} · ${teamRoleLabel(detailTeam.teamRole)}</span>
        ${teamReadOnly ? `<em>${svgLock(11)}只有管理员可以编辑任务内容</em>` : `<em>团队任务会同步给所有成员</em>`}
      </div>` : ""}
      <div class="detail-body ${teamReadOnly ? "detail-team-locked" : ""}">
        <div class="detail-title" contenteditable="${teamReadOnly ? "false" : "true"}" spellcheck="false" data-title-edit="${t.id}">${esc(t.title)}</div>

        <div class="detail-attr">
          <div class="attr-row" data-setlist="${t.id}">
            <span class="k">清单</span>
            <span class="v"><span class="dot" style="width:8px;height:8px;border-radius:50%;background:${l.color}"></span>${esc(l.name)}</span>
          </div>
          <div class="attr-row" data-setdate="${t.id}">
            <span class="k">日期</span>
            <span class="v ${t.due ? "" : "empty-v"}">${svgCalendar(14)}${t.due ? esc(S.dueLabel(t.due, t.dueTime)) : "设置日期"}</span>
          </div>
          <div class="attr-row" data-setremind="${t.id}">
            <span class="k">提醒</span>
            <span class="v ${t.remindOffset != null ? "" : "empty-v"}">${svgClock(14)}${remindLabel}</span>
          </div>
          <div class="attr-row" data-setprio="${t.id}">
            <span class="k">优先级</span>
            <span class="v" style="color:${prioColor}">${t.priority ? `<span class="flag ${t.priority === 2 ? "high" : t.priority === 1 ? "mid" : "low"}">${svgFlag(13)}</span>` : ""}${PRIO_LABEL[t.priority]}</span>
          </div>
          <div class="attr-row" data-settags="${t.id}">
            <span class="k">标签</span>
            <span class="v ${t.tags.length ? "" : "empty-v"}">${t.tags.length ? t.tags.map((x) => `<span class="tag-chip">#${esc(x)}</span>`).join(" ") : "添加标签"}</span>
          </div>
          <div class="attr-row" data-setrepeat="${t.id}">
            <span class="k">重复</span>
            <span class="v ${t.repeatRule ? "" : "empty-v"}">${svgRepeat(14)}${t.repeatRule ? esc(S.repeatLabel(t.repeatRule)) : "不重复"}${t.repeatRule && S.repeatEndLabel(t.repeatRule) ? `<span style="color:var(--text-3);font-size:11px">· ${esc(S.repeatEndLabel(t.repeatRule))}</span>` : ""}</span>
          </div>
        </div>

        <div class="detail-divider"></div>
        <div class="sub-list">
          <div class="side-title" style="padding-left:2px">子任务 ${t.subtasks.length ? `<span style="color:var(--text-3);font-weight:400">${t.subtasks.filter((s) => s.done).length}/${t.subtasks.length}</span>` : ""}</div>
          ${t.subtasks.map((s) => `
            <div class="sub-item ${s.done ? "done" : ""}" draggable="true" data-subrow="${t.id}|${s.id}">
              <div class="sub-drag"><span class="sub-handle">${icon("Ic.Common.Drag", 12)}</span></div>
              <button class="check" data-subcheck="${t.id}|${s.id}">${svgCheck(10)}</button>
              <span class="sub-title">${esc(s.title)}</span>
              ${!s.done && s.due && s.dueTime ? `<span class="sub-ico">${icon("Ic.ScheduleDetail.Remind", 14)}</span>` : ""}
              <span class="sub-date" data-subdate="${t.id}|${s.id}">${s.due ? esc(S.dueLabel(s.due, s.dueTime)) : ""}</span>
              <button class="sub-del" data-subdel="${t.id}|${s.id}" title="删除">${icon("Ic.ProjectList.Delete", 15)}</button>
            </div>`).join("")}
          <div class="sub-add" data-subadd="${t.id}">
            <span style="width:16px;height:16px;display:grid;place-items:center;color:var(--accent)">${svgPlus(12)}</span>
            <input placeholder="回车添加下一项" />
          </div>
        </div>

        <div class="detail-divider"></div>
        <div class="section-head" style="padding:6px 2px 8px" data-action="toggle-md">
          <span class="side-title" style="padding:0">备注</span>
          <span class="line"></span>
          <span class="md-toggle">${st.ui.mdPreview ? "编辑" : "预览"}</span>
        </div>
        ${st.ui.mdPreview
          ? `<div class="md-body">${t.noteHtml ? t.noteHtml : (t.note ? md(t.note) : '<p style="color:var(--text-3)">暂无备注</p>')}</div>`
          : `<div class="md-editor-wrap">
              <div class="md-toolbar">
                <button class="md-tb" data-mdcmd="h1" title="标题">${icon("Ic.MarkdownEditor.Header", 18)}</button>
                <button class="md-tb" data-mdcmd="bold" title="加粗"><b>B</b></button>
                <button class="md-tb" data-mdcmd="highlight" title="高亮">${icon("Ic.MarkdownEditor.Highlight", 18)}</button>
                <button class="md-tb" data-mdcmd="underline" title="下划线"><u>U</u></button>
                <button class="md-tb" data-mdcmd="italic" title="斜体"><i>I</i></button>
                <button class="md-tb" data-mdcmd="strike" title="删除线"><s>S</s></button>
                <span class="md-sep"></span>
                <button class="md-tb" data-mdcmd="quote" title="引用">${icon("Ic.MarkdownEditor.Refer", 18)}</button>
                <button class="md-tb" data-mdcmd="ul" title="无序列表">${icon("Ic.MarkdownEditor.UnorderedList", 18)}</button>
                <button class="md-tb" data-mdcmd="ol" title="有序列表">${icon("Ic.MarkdownEditor.OrderedList", 18)}</button>
                <button class="md-tb" data-mdcmd="task" title="任务列表">${icon("Ic.MarkdownOM.Checked", 18)}</button>
                <button class="md-tb" data-mdcmd="code" title="代码">${icon("Ic.MarkdownEditor.Code", 18)}</button>
                <button class="md-tb" data-mdcmd="hr" title="分割线">${icon("Ic.MarkdownEditor.Divider", 18)}</button>
                <button class="md-tb" data-mdcmd="link" title="链接">${icon("Ic.MarkdownEditor.Link", 18)}</button>
                <button class="md-tb" data-mdcmd="image" title="图片">${icon("Ic.TaskDetail.Picture", 18)}</button>
                <button class="md-tb" data-mdcmd="file" title="附件">${icon("Ic.MarkdownEditor.Attachment", 18)}</button>
                <button class="md-tb" data-mdcmd="table" title="表格">${icon("Ic.MarkdownOM.Tag", 18)}</button>
              </div>
              <div class="md-editor" contenteditable="${teamReadOnly ? "false" : "true"}" spellcheck="false" data-note-editor="${t.id}"
                data-placeholder="添加备注，支持 Markdown…">${t.noteHtml || (t.note ? md(t.note) : "")}</div>
            </div>`}

        <div class="detail-divider"></div>
        <div class="attach-block">
          <div class="side-title" style="padding-left:2px">附件 ${t.attachments.length ? `<span style="color:var(--text-3);font-weight:400">${t.attachments.length}</span>` : ""}
            <button class="mini-btn" data-attach="${t.id}">${svgPlus(11)} 添加</button>
          </div>
          ${t.attachments.map((a) => `
            <div class="att-item">
              ${String(a.type).startsWith("image/") ? `<img src="${esc(attachmentSrc(a))}" alt="" />` : `<span class="att-ico">${svgPaperclip(14)}</span>`}
              <a href="${esc(attachmentSrc(a))}" download="${esc(a.name)}" class="att-name">${esc(a.name)}</a>
              <span class="att-size">${(a.size / 1024).toFixed(0)} KB</span>
              <button class="sub-del" data-attdel="${t.id}|${a.id}">×</button>
            </div>`).join("")}
        </div>

        <div class="detail-divider"></div>
        <div class="comment-block">
          <div class="side-title" style="padding-left:2px">评论 ${t.comments.length ? `<span style="color:var(--text-3);font-weight:400">${t.comments.length}</span>` : ""}</div>
          ${t.comments.map((c) => `
            <div class="cmi">
              <div class="cmi-av">我</div>
              <div class="cmi-main">
                <div class="cmi-head">
                  <b>我</b><span>${fmtAt(c.at)}</span>
                  <div class="cmi-ops">
                    <button class="cmi-op" data-cmdel="${t.id}|${c.id}" title="删除">${icon("Ic.ProjectList.Delete", 18)}</button>
                  </div>
                </div>
                <div class="cmi-body">${md(c.text)}</div>
              </div>
            </div>`).join("")}
          <div class="cm-add" data-cmadd="${t.id}">
            <input placeholder="写一条评论，回车发送" />
          </div>
        </div>

        ${t.activity && t.activity.length ? `
        <div class="detail-divider"></div>
        <details class="activity-block">
          <summary>活动记录（${t.activity.length}）</summary>
          ${t.activity.slice(0, 12).map((a) => `
            <div class="act-item"><span>${fmtAt(a.at)}</span>
              <b>${esc({ title: "标题", due: "日期", dueTime: "时间", priority: "优先级", listId: "清单", note: "备注", completed: "完成", attachment: "附件" }[a.field] || a.field)}</b>
              <span class="act-diff">${esc(String(a.from).slice(0, 18))} → ${esc(String(a.to).slice(0, 18))}</span>
            </div>`).join("")}
        </details>` : ""}
      </div>
      
      <div class="detail-foot">
        ${teamReadOnly ? `<span class="df-team-note">${svgLock(12)}团队任务 · 仅可完成</span>` : `<button class="df-move" data-setlist="${t.id}" title="移动到">
          ${icon("Ic.ProjectList.MoveTo", 16)}<span>${esc(l.name)}</span>
        </button>`}
        <div class="df-acts">
          <button class="df-ico" data-action="toggle-md" title="文字样式">${icon("Ic.TaskDetail.Markdown", 18)}</button>
          <button class="df-ico" data-detail-cm title="评论">${icon("Ic.TaskDetail.Comment", 18)}</button>
          ${teamReadOnly ? "" : `<button class="df-ico" data-del="${t.id}" title="删除">${svgTrash(16)}</button>
          <button class="df-ico df-more" data-more="${t.id}" title="更多">${icon("Ic.TaskDetail.More", 18)}</button>`}
        </div>
      </div>`;

    
    const ed = $("[data-note-editor]");
    if (ed) {
      let saveT = null;
      const persist = () => S.updateTask(t.id, { noteHtml: ed.innerHTML, note: ed.innerText });
      ed.addEventListener("input", () => {
        if (ed.innerHTML === "<br>") ed.innerHTML = "";
        clearTimeout(saveT);
        saveT = setTimeout(persist, 400);
      });
      ed.addEventListener("blur", () => { clearTimeout(saveT); persist(); });
      ed.addEventListener("paste", (e) => {
        const txt = (e.clipboardData || window.clipboardData).getData("text/plain");
        if (txt) { e.preventDefault(); document.execCommand("insertText", false, txt); }
      });
      $$("[data-mdcmd]").forEach((btn) => btn.onmousedown = (e) => e.preventDefault());
      $$("[data-mdcmd]").forEach((btn) => btn.onclick = () => {
        ed.focus();
        const cmd = btn.dataset.mdcmd;
        const sel = window.getSelection();
        if (cmd === "bold") document.execCommand("bold");
        else if (cmd === "italic") document.execCommand("italic");
        else if (cmd === "underline") document.execCommand("underline");
        else if (cmd === "strike") document.execCommand("strikeThrough");
        else if (cmd === "highlight") document.execCommand("hiliteColor", false, "#FFF3A3");
        else if (cmd === "h1") document.execCommand("formatBlock", false, "<h3>");
        else if (cmd === "quote") document.execCommand("formatBlock", false, "<blockquote>");
        else if (cmd === "ul") document.execCommand("insertUnorderedList");
        else if (cmd === "ol") document.execCommand("insertOrderedList");
        else if (cmd === "task") document.execCommand("insertHTML", false, '<div class="md-task"><input type="checkbox" /> 待办事项</div>');
        else if (cmd === "code") {
          const text = sel && !sel.isCollapsed ? sel.toString() : "代码";
          document.execCommand("insertHTML", false, `<code>${text.replace(/</g, "&lt;")}</code>`);
        } else if (cmd === "hr") document.execCommand("insertHorizontalRule");
        else if (cmd === "link") {
          const url = prompt("链接地址", "https://");
          if (url) document.execCommand("createLink", false, url);
        } else if (cmd === "table") {
          document.execCommand("insertHTML", false,
            '<table class="md-table"><tbody><tr><td>列 1</td><td>列 2</td></tr><tr><td>　</td><td>　</td></tr></tbody></table><p><br></p>');
        } else if (cmd === "image" || cmd === "file") {
          const inp = document.createElement("input");
          inp.type = "file";
          inp.accept = cmd === "image" ? "image/*" : "";
          inp.onchange = () => {
            const f = inp.files && inp.files[0];
            if (!f) return;
            if (cmd === "image") {
              const r = new FileReader();
              r.onload = () => {
                document.execCommand("insertHTML", false, `<img src="${r.result}" alt="${esc(f.name)}" />`);
                persist();
              };
              r.readAsDataURL(f);
              return;
            }
            S.addAttachment(t.id, f).then(() => { persist(); renderDetail(); })
              .catch((err) => toast(err.message));
          };
          inp.click();
        }
        persist();
      });
    }
    const titleEl = $("[data-title-edit]");
    if (titleEl) {
      titleEl.addEventListener("blur", () => {
        const v = titleEl.textContent.trim();
        if (v) S.updateTask(t.id, { title: v }); else titleEl.textContent = t.title;
        render();
      });
      titleEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); titleEl.blur(); }
      });
    }
    const subInput = $("[data-subadd] input");
    if (subInput) {
      subInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && subInput.value.trim()) {
          S.addSub(t.id, subInput.value);
          render();
          setTimeout(() => { const i = $("[data-subadd] input"); if (i) i.focus(); }, 0);
        }
      });
    }
    const cmInput = $("[data-cmadd] input");
    if (cmInput) {
      cmInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && cmInput.value.trim()) {
          S.addComment(t.id, cmInput.value);
          render();
        }
      });
    }
  }

  const CAL_LABEL = { day: "日", week: "周", month: "月", year: "年", agenda: "日程", multiday: "多日", multiweek: "多周" };
  const CAL_KEYCAP = { day: "D/1", week: "W/2", month: "M/3", year: "Y/4", agenda: "A/5" };
  const CAL_ICON = {
    day: "Ic.CalendarOM.DayView", week: "Ic.CalendarOM.WeekView",
    month: "Ic.CalendarOM.MonthView", year: "Ic.CalendarOM.YearView",
    agenda: "AgendaIconEmpty",
  };

  const calMode = () => {
    const m = st.ui.calMode || "month";
    return CAL_LABEL[m] ? m : "month";
  };
  const calMultiDays = () => Math.min(14, Math.max(1, st.ui.calMultiDays || 3));
  const calMultiWeeks = () => Math.min(6, Math.max(2, st.ui.calMultiWeeks || 2));
  
  const calWeekStart = () => (st.settings.weekStart === 1 ? 1 : 0);
  const calWeekIndex = (date) => (date.getDay() - calWeekStart() + 7) % 7;
  const calDowNames = (full) => {
    const base = full
      ? ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]
      : ["日", "一", "二", "三", "四", "五", "六"];
    return Array.from({ length: 7 }, (_, i) => base[(i + calWeekStart()) % 7]);
  };
  const calPillText = () => {
    const m = calMode();
    if (m === "multiday") return `${calMultiDays()} 天`;
    if (m === "multiweek") return `${calMultiWeeks()} 周`;
    return CAL_LABEL[m];
  };

  /* 时间格：日 / 周 / 多日 / 多周 共用，源自 calendarheadweek + alldaysection + timelineblock */
  
  const calHourH = () => Math.min(212, Math.max(44, Number(st.settings.calendarHourHeight) || 84));
  const CAL_FOLD_H = 32;
  const CAL_FOLD_START = 7;
  function calDayCols(n) {
    const m = calMode();
    if (m === "day") return 1;
    if (m === "week") return 7;
    if (m === "multiday") return calMultiDays();
    return n;
  }

  function calTimeGrid(days) {
    const gutter = 56;   
    const HOUR_H = calHourH();
    const topOf = (hh, mm = 0) => CAL_FOLD_H + (hh - CAL_FOLD_START) * HOUR_H + (mm / 60) * HOUR_H;
    const weekNames = calDowNames(true);
    const cols = days.length;
    const conflictIndex = conflictScan();
    const gridStyle = `grid-template-columns:${gutter}px repeat(${cols}, minmax(0,1fr))`;
    const live = (key, withTimeOnly) => calTasksOn(key)
      .filter((t) => !withTimeOnly || t.dueTime)
      .sort((a, b) => (a.completed - b.completed) || (a.dueTime || "99:99").localeCompare(b.dueTime || "99:99"));
    const allday = (key) => calTasksOn(key).filter((t) => !t.dueTime);
    
    const evAllDay = (key) => calEventsOn(key).filter((e) => e.allDay || !e.time);
    const evTimed = (key) => calEventsOn(key).filter((e) => !e.allDay && e.time);
    const evTop = (e) => {
      const [hh, mm] = e.time.split(":").map(Number);
      return topOf(hh, mm);
    };
    const evHeight = (e) => {
      if (!e.endTime) return HOUR_H;
      const [eh, em] = e.endTime.split(":").map(Number);
      return Math.max(11, topOf(eh, em) - evTop(e));
    };
    const cellMetrics = (h) => {
      const fs = h >= 10 ? Math.min(13, Math.max(9, h * 0.8)) : 13;
      const lh = Math.floor(fs * 1.4);
      const ts = Math.min(11, fs);
      const ttp = Math.min(3, (h - lh - 1) / 2);
      const num4 = (h - 11 * 1.3 - 2 - ttp) / lh;
      const mh = Math.max(h > lh + 1 ? lh + 1 : lh, Math.floor(num4) * lh + 1);
      const ico = fs + 2;
      return {
        fs, lh, ts, ttp, mh, wrap: num4 > 1,
        showTime: h >= lh + Math.floor(11 * 1.3) + 3,
        tlh: Math.floor(ts * 1.4),
        ico, ict: h > ico + 8 ? 4 : (h - ico) / 2 - 0.5,
      };
    };

    return `
      <div class="cv-time" style="--gutter:${gutter}px;--hour:${HOUR_H}px;--fold:${CAL_FOLD_H}px">
        <div class="cv-wkhead" style="${gridStyle}">
          <div></div>
          ${days.map((d) => {
            const dt = new Date(d + "T00:00:00");
            const isToday = d === S.today();
            return `<div class="cv-wkday ${isToday ? "today" : ""}" data-calday="${d}">
              <span class="cv-wkname">${weekNames[calWeekIndex(dt)]}</span>
            </div>`;
          }).join("")}
        </div>
        <div class="cv-body">
          <div class="cv-allday" style="${gridStyle}">
            <div class="cv-adlabel"></div>
            ${days.map((d) => {
              
              const merged = [
                ...allday(d).map((t) => `<div class="cv-chip ${t.completed ? "done" : ""}"
                  style="--c:${S.listById(t.listId).color}" draggable="true" data-task="${t.id}" title="${esc(t.title)}"
                  >${calIco(t, "cv-cico")}<span class="cv-cit">${esc(t.title)}</span></div>`),
                ...evAllDay(d).map((e) => `<div class="cv-chip ev" style="--c:${e.color}"
                  data-calev="${encodeURIComponent(e.key)}" title="${esc(e.calName)}"
                  ><span class="cv-cico">${icon("Ic.CalendarType.Schedule", 15)}</span><span class="cv-cit">${esc(e.title)}</span></div>`),
              ];
              const dt = new Date(d + "T00:00:00");
              const isToday = d === S.today();
              return `<div class="cv-adcol" data-calday="${d}" data-dropdate="${d}">
              <div class="cv-adhead ${isToday ? "today" : ""}">
                <span class="cv-adnum">${dt.getDate()}</span>
                <span class="cv-adlunar">${lunarLine(d)}</span>
              </div>
              ${merged.join("")}
            </div>`;
            }).join("")}
          </div>
          <div class="cv-hgrid" style="${gridStyle}">
            <div class="cv-hlabels">
              <div class="cv-hfold"><span>00:00</span><span>- 07:00</span></div>
              <div class="cv-hfoldgap"></div>
              ${Array.from({ length: 24 - CAL_FOLD_START - 1 }, (_, i) => {
                /* TimePointTextConverter：12:00 整点固定显示「正午」（与 24/12 小时制无关）；
                   当前时间指针附近 12px 内的整点标签隐藏，避免和 18 高时间气泡重叠 */
                const hr = i + CAL_FOLD_START + 1;
                const nd2 = new Date();
                const nearNow = days.includes(S.today()) &&
                  Math.abs(hr * 60 - (nd2.getHours() * 60 + nd2.getMinutes())) / 60 * HOUR_H < 12;
                return `<div class="cv-hlabel">${nearNow ? "" : (hr === 12 ? "正午" : String(hr).padStart(2, "0") + ":00")}</div>`;
              }).join("")}
            </div>
            ${days.map((d) => `<div class="cv-hcol ${d === S.today() ? "today" : ""}" data-calday="${d}" data-dropdate="${d}">
              <div class="cv-hfoldsp"></div>
              ${Array.from({ length: 24 - CAL_FOLD_START }, () => `<div class="cv-hline"></div>`).join("")}
              ${live(d, true).map((t) => {
                const [hh, mm] = t.dueTime.split(":").map(Number);
                const top = hh * 60 + mm < CAL_FOLD_START * 60 ? CAL_FOLD_H : topOf(hh, mm);
                const end = t.endTime ? (() => { const [eh, em] = t.endTime.split(":").map(Number); return topOf(eh, em); })() : top + HOUR_H;
                const h = Math.max(11, end - top);   /* TaskCellMinHeights[2] = 11 */
                const ic = cellMetrics(h);
                return `<div class="cv-ev ${calCheckOn() ? "has-ico" : ""} ${t.completed ? "done" : ""} ${conflictIndex.ids.has(t.id) ? "conflict" : ""}" draggable="true" data-task="${t.id}"
                  style="--c:${S.listById(t.listId).color};top:${top}px;height:${h}px;--fs:${ic.fs}px;--lh:${ic.lh}px;--mh:${ic.mh}px;--tlh:${ic.tlh}px;--tsz:${ic.ts}px;--ico:${ic.ico}px;--ict:${ic.ict}px;--ttp:${ic.ttp}px">
                  ${calIco(t, "cv-eico")}
                  <b class="${ic.wrap ? "" : "nw"}">${esc(t.title)}</b>${conflictIndex.ids.has(t.id) ? `<span class="cv-cw" title="${esc(conflictLabel(t))}">${icon("Ic.Common.LargeWarning", 11)}</span>` : ""}${ic.showTime ? `<em>${t.endTime ? `${t.dueTime} - ${t.endTime}` : t.dueTime}</em>` : ""}
                </div>`;
              }).join("")}
              ${evTimed(d).map((e) => {
                const eh = evHeight(e), ic = cellMetrics(eh);
                return `<div class="cv-ev ev has-ico" data-calev="${encodeURIComponent(e.key)}"
                title="${esc(e.calName)}"
                style="--c:${e.color};top:${evTop(e)}px;height:${eh}px;--fs:${ic.fs}px;--lh:${ic.lh}px;--mh:${ic.mh}px;--tlh:${ic.tlh}px;--tsz:${ic.ts}px;--ico:${ic.ico}px;--ict:${ic.ict}px;--ttp:${ic.ttp}px">
                <span class="cv-eico">${icon("Ic.CalendarType.Schedule", 15)}</span>
                <b class="${ic.wrap ? "" : "nw"}">${esc(e.title)}</b>${ic.showTime ? `<em>${e.endTime ? `${e.time} - ${e.endTime}` : e.time}</em>` : ""}
              </div>`;
              }).join("")}
              ${d === S.today() && new Date().getHours() >= CAL_FOLD_START ? `<div class="cv-now" style="top:${topOf(new Date().getHours(), new Date().getMinutes())}px"></div>` : ""}
            </div>`).join("")}
            ${(() => {
              /* CalendarTimelineView.SetTimePointer：时间轴左侧 18 高的当前时间气泡
                 （底 #1AE03131、字 #E03131 / 10px、圆角 4、MinWidth 36）+ 右侧 4×10 三角 */
              const nd = new Date(), nh = nd.getHours(), nm = nd.getMinutes();
              if (!days.includes(S.today()) || nh < CAL_FOLD_START) return "";
              const t = st.settings.timeFormat === "12"
                ? `${(nh % 12) || 12}:${String(nm).padStart(2, "0")}`
                : `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
              return `<div class="cv-nowtag" style="top:${topOf(nh, nm) - 9}px">${t}</div>`;
            })()}
          </div>
        </div>
      </div>`;
  }

  
  function calPillPop() {
    const m = calMode();
    const item = (key) => {
      const on = m === key;
      return `<div class="cv-mi ${on ? "on" : ""}" data-calmode="${key}">
        <span class="cv-mick">${icon("Ic.Common.Completed", 14)}</span>
        <span class="cv-milabel">${CAL_LABEL[key]}</span>
        <span class="cv-mikey">${CAL_KEYCAP[key] || ""}</span>
      </div>`;
    };
    /* 加减器：Path 16×16 Fill=BaseColorOpacity60（hover TextAccentColor），
       数字 12px BaseColorOpacity90，间距 多日 8 / 多周 6；越界时 Opacity 0.4 且禁用 */
    const stepper = (kind, val, min, max) => `
      <span class="cv-stepwrap">
        <button class="cv-step ${val <= min ? "off" : ""}" data-calstep="${kind}:-1" ${val <= min ? "disabled" : ""}>${icon("Ic.Common.Minus", 16)}</button>
        <span class="cv-stepn">${val}</span>
        <button class="cv-step ${val >= max ? "off" : ""}" data-calstep="${kind}:1" ${val >= max ? "disabled" : ""}>${icon("Ic.Common.Plus", 16)}</button>
      </span>`;
    const multi = (key, kind, val, min, max, unit) => {
      const on = m === key;
      return `<div class="cv-mi cv-mimi ${on ? "on" : ""}" data-calmode="${key}" data-cvk="${kind}">
        <span class="cv-mick">${icon("Ic.Common.Completed", 14)}</span>
        <span class="cv-milabel">${CAL_LABEL[key]}</span>
        <span class="cv-mitext">${val} ${unit}</span>
        ${stepper(kind, val, min, max)}
      </div>`;
    };

    return `<div class="cv-pop" role="menu">
      ${item("day")}${item("week")}${item("month")}${item("year")}${item("agenda")}
      <div class="cv-misep"></div>
      ${multi("multiday", "day", calMultiDays(), 1, 14, "天")}
      ${multi("multiweek", "week", calMultiWeeks(), 2, 6, "周")}
    </div>`;
  }

  
  function calHead(title) {
    return `<div class="cv-head">
      <div class="cv-head-left">
        <button class="cv-sidebtn" data-action="cal-side" title="显示/隐藏侧栏">${icon("Ic.CalendarOM.HideLeft", 24)}</button>
        <button class="cv-datebtn" data-action="cal-pick">${esc(title)}<span class="cv-caretdown">${icon("Ic.Common.DownArrow", 12)}</span></button>
      </div>
      <div class="cv-head-right">
        <button class="cv-add" data-action="cal-add" title="新建任务">${icon("Ic.ProjectList.Add", 14)}</button>
        <button class="cv-switch" data-cal-switch>${calPillText()}<span class="cv-caret">${icon("Ic.Common.DownArrow", 10)}</span></button>
        
        <div class="cv-minidate">
          <button class="cv-md-btn" data-cal="prev" title="上一页">${icon("Ic.Common.LeftArrow", 18)}</button>
          <button class="cv-md-today" data-cal="today" title="今天">${icon("IcTodayEll", 20)}</button>
          <button class="cv-md-btn" data-cal="next" title="下一页">${icon("Ic.Common.RightArrow", 18)}</button>
        </div>
        <div class="cv-dateswitch">
          <button class="cv-ds-arrow" data-cal="prev" title="上一页">${icon("Ic.Common.DownArrow", 14)}</button>
          <button class="cv-ds-today" data-cal="today">今天</button>
          <button class="cv-ds-arrow next" data-cal="next" title="下一页">${icon("Ic.Common.DownArrow", 14)}</button>
        </div>
        <button class="cv-more" data-action="view-more" title="更多">${icon("Ic.CalendarOM.More", 20)}</button>
        
        <button class="sync-ico cv-sync" data-action="sync" title="同步" aria-hidden="true">${icon("Ic.Tabbar.Sync", 16)}</button>
      </div>
    </div>`;
  }

  
  const CAL_DOCK_TABS = [
    ["year", "年视图"], ["month", "月视图"], ["week", "周视图"], ["day", "日视图"],
    ["agenda", "日程视图"], ["multiday", "多日视图"], ["multiweek", "多周视图"],
  ];
  function calProDock() {
    const m = calMode();
    return `<div class="cal-pro">
      <div class="cal-dock" role="tablist" aria-label="日历视图">
        <span class="cal-dock-sel" aria-hidden="true"></span>
        <div class="cal-dock-tabs">
          ${CAL_DOCK_TABS.map(([k, t]) => `<button class="cal-dock-tab${m === k ? " is-on" : ""}"
            role="tab" aria-selected="${m === k ? "true" : "false"}" data-calmode="${k}">${t}</button>`).join("")}
        </div>
      </div>
    </div>`;
  }

  function calTitle() {
    const m = calMode();
    const cursor = new Date(st.ui.calCursor + "T00:00:00");
    const sel = st.ui.calSelected || S.today();
    const d = new Date(sel + "T00:00:00");
    
    if (m === "year") return `${cursor.getFullYear()}年`;
    if (m === "month") return `${cursor.getFullYear()}年${cursor.getMonth() + 1}月`;
    return `${d.getMonth() + 1}月`;
  }

  /* 当前要显示的一组日期 */
  function calRange(count) {
    const m = calMode();
    const sel = st.ui.calSelected || S.today();
    if (m === "day") return [sel];
    if (m === "multiweek") {
      const dow = calWeekIndex(new Date(sel + "T00:00:00"));
      const start = S.addDays(sel, -dow);
      return Array.from({ length: count }, (_, i) => S.addDays(start, i));
    }
    if (m === "week" || m === "multiday") {
      const dow = calWeekIndex(new Date(sel + "T00:00:00"));
      const start = S.addDays(sel, -dow);
      return Array.from({ length: count }, (_, i) => S.addDays(start, i));
    }
    return [sel];
  }

  
  function openCalAdd() {
    const anchor = $("[data-action=\"cal-add\"]");
    if (!anchor) return;
    const date = st.ui.calSelected || S.today();
    const p = popover(anchor, `<div class="cv-addpop">
      <input class="cv-addinput" placeholder="添加任务，Enter 保存" autocomplete="off" />
      <div class="cv-adddate">${esc(S.dueLabel(date))}</div>
    </div>`, { cls: "cv-addwrap" });
    const inp = p.querySelector(".cv-addinput");
    inp.focus();
    inp.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      const v = inp.value.trim();
      if (!v) return closePopover();
      S.addTask({ title: v, due: date, listId: st.ui.listId && st.ui.view === "list" ? st.ui.listId : "inbox" });
      closePopover();
      render();
      toast("已添加");
    });
  }

  
  function calSidebarHTML() {
    const base = calPivot || new Date(st.ui.calCursor + "T00:00:00");
    const y = base.getFullYear(), m = base.getMonth();
    const lead = calWeekIndex(new Date(y, m, 1));
    const tKey = S.today();
    const sKey = st.ui.calSelected || tKey;
    const WK = calDowNames(false);
    const hasTask = {};
    (st.tasks || []).forEach((t) => { if (t.due && !t.completed) hasTask[t.due] = true; });
    let cells = "";
    for (let i = 0; i < 42; i++) {
      const cur = new Date(y, m, i - lead + 1);
      const key = S.dateKey(cur);
      const cls = ["cv-pk-day"];
      if (cur.getMonth() !== m) cls.push("out");
      if (key === tKey) cls.push("today");
      if (key === sKey) cls.push("sel");
      let lr = "";
      if (st.settings.enableLunar !== false || st.settings.enableHoliday !== false) lr = lunarLine(cur);
      cells += `<button class="${cls.join(" ")}" data-csday="${key}">
        <span class="cv-pk-d">${cur.getDate()}</span>
        ${lr ? `<span class="cv-pk-l">${esc(lr)}</span>` : ""}
        ${hasTask[key] ? `<i class="cv-pk-dot"></i>` : ""}
      </button>`;
    }
    
    const f = calFilter();
    const open = st.ui.calFilterOpen || (st.ui.calFilterOpen = { groups: true, lists: true, tags: true, filters: true, cals: true });
    const groups = [];
    groups.push({ key: "all", title: null });
    const groupRows = (st.groups || []).map((g) => {
      const ids = (st.lists || []).filter((l) => l.groupId === g.id).map((l) => l.id);
      return {
        id: g.id, name: g.name,
        n: (st.tasks || []).filter((t) => ids.includes(t.listId) && !t.completed && !t.deleted).length,
      };
    });
    if (groupRows.length) groups.push({ key: "groups", title: "分组", rows: groupRows });
    const listRows = (st.lists || []).filter((l) => !l.archived).map((l) => ({
      id: l.id, name: l.name, color: l.color,
      n: (st.tasks || []).filter((t) => t.listId === l.id && !t.completed && !t.deleted).length,
    }));
    if (listRows.length) groups.push({ key: "lists", title: "清单", rows: listRows });
    const tagRows = [...new Set((st.tasks || []).flatMap((t) => t.tags || []))]
      .map((name) => ({ id: name, name, n: (st.tasks || []).filter((t) => (t.tags || []).includes(name) && !t.completed).length }));
    if (tagRows.length) groups.push({ key: "tags", title: "标签", rows: tagRows });
    const filterRows = (st.filters || []).map((x) => ({
      id: x.id, name: x.name,
      n: (st.tasks || []).filter((t) => !t.completed && S.matchFilter(t, x)).length,
    }));
    if (filterRows.length) groups.push({ key: "filters", title: "过滤器", rows: filterRows });
    const calRows = (st.calendars || []).map((c) => ({
      id: c.id, name: c.name, color: c.color,
      n: (c.events || []).filter((e) => e.date === S.today()).length,
    }));
    if (calRows.length) groups.push({ key: "cals", title: "订阅日历", rows: calRows });

    const check = (on) => `<span class="cv-sf-check ${on ? "on" : ""}">${on ? icon("Ic.Common.CheckedInside", 11) : ""}</span>`;
    const rowHTML = (g, r) => {
      const on = (f[g] || []).includes(r.id);
      return `<button class="cv-sf-row ${on ? "on" : ""}" data-csfilter="${g}:${esc(r.id)}">
        <span class="cv-sf-ind"></span>
        <span class="cv-sf-dot" style="background:${r.color || "var(--text-4)"}"></span>
        <span class="cv-sf-name">${esc(r.name)}</span>
        <span class="cv-sf-count">${r.n || ""}</span>
        ${check(on)}
      </button>`;
    };
    const allOn = !f.groups.length && !f.lists.length && !f.tags.length && !f.filters.length && !f.cals.length;
    const filterHTML = `
      <button class="cv-sf-row cv-sf-all ${allOn ? "on" : ""}" data-csfilter="all">
        <span class="cv-sf-ind"></span>
        <span class="cv-sf-name">全部</span>
        ${check(allOn)}
      </button>
      ${groups.slice(1).map((g) => `
        <div class="cv-sf-group ${open[g.key] ? "" : "closed"}" data-csgroup="${g.key}">
          <span class="cv-sf-arrow">${icon("Ic.Common.DownArrow", 12)}</span>
          <span class="cv-sf-gtitle">${g.title}</span>
        </div>
        ${open[g.key] ? g.rows.map((r) => rowHTML(g.key, r)).join("") : ""}
      `).join("")}`;
    return `<aside class="cv-side"><div class="cv-side-in">
      <div class="cv-pk">
        <div class="cv-pk-top">
          <span class="cv-pk-ym">${y}年${m + 1}月</span>
          <span class="cv-pk-nav">
            <button data-csnav="-1" title="上一月">${icon("Ic.Common.LeftArrow", 12)}</button>
            <button data-csnav="0" title="回到本月"><i></i></button>
            <button data-csnav="1" title="下一月">${icon("Ic.Common.RightArrow", 12)}</button>
          </span>
        </div>
        <div class="cv-pk-week">${WK.map((w) => `<span>${w}</span>`).join("")}</div>
        <div class="cv-pk-grid">${cells}</div>
      </div>
      <div class="cv-side-split"></div>
      <div class="cv-side-filter">${filterHTML}</div>
      </div></aside>`;
  }

  function renderCalendar(retry) {
    const m = calMode();    let body = "";
    if (m === "month") body = calMonthBody();
    else if (m === "year") body = calYearBody();
    else if (m === "agenda") body = calAgendaBody();
    else if (m === "multiweek") body = calMultiWeekBody();
    else body = calTimeGrid(calRange(m === "day" ? 1 : (m === "week" ? 7 : calMultiDays())));

    /* 各视图统一带头部（Agenda 的标题栏也在父容器里，CalendarAgendaView 本身只是内容网格） */
    const inner = `<div class="cv-root">${calHead(calTitle())}${body}${calProDock()}</div>`;
    
    const host = $("#view").clientWidth || window.innerWidth;
    const sideOn = !!st.ui.calSideOpen && host >= 544;
    /* 重绘时保一下侧栏滚动位置 */
    const prevSide = $("#view .cv-side-in");
    const prevScroll = prevSide ? prevSide.scrollTop : 0;
    
    $("#view").innerHTML = `<div class="cv-wrap">${calSidebarHTML()}${inner}</div>`;
    const wrap = $("#view .cv-wrap");
    if (wrap) {
      if (calSideShown === null || calSideShown === sideOn) wrap.classList.toggle("has-side", sideOn);
      else {
        wrap.classList.toggle("has-side", calSideShown);
        requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.toggle("has-side", sideOn)));
      }
    }
    calSideShown = sideOn;
    if (prevScroll) { const s = $("#view .cv-side-in"); if (s) s.scrollTop = prevScroll; }

    if (m === "month" && !retry) {
      const cell = $("#view .cv-mcell");
      const h = cell ? cell.getBoundingClientRect().height : 0;
      if (h > 0 && Math.abs(h - _calMonthCellH) > 0.5) {
        _calMonthCellH = h;
        return renderCalendar(true);
      }
    }
    if (m === "multiweek") {
      requestAnimationFrame(mwClamp);
      setTimeout(mwClamp, 80);
    }
    if (m === "day" || m === "week" || m === "multiday") {
      const body = $("#view .cv-body");
      if (body) {
        if (calTimeScroll == null) {
          /* 首次进入：ScrollToCurrentTime()（当前时刻居中）。
             首帧布局可能还没完成（scrollHeight == clientHeight），下一帧再校准一次；
             只有用户真正滚动后才写入 calTimeScroll（TimeScrollVerticalOffset）。 */
          const now = new Date();
          const hour = now.getHours() + now.getMinutes() / 60;
          /* ScrollToCurrentTime 的基准是时间轴视口（不含吸顶的全天区） */
          const allDay = body.querySelector(".cv-allday");
          const viewH = Math.max(120, body.clientHeight - (allDay ? allDay.offsetHeight : 0));
          const want = Math.max(0, CAL_FOLD_H + Math.max(0, hour - CAL_FOLD_START) * calHourH() - viewH * 0.5);
          const apply = () => {
            if (calTimeScroll == null && Math.abs(body.scrollTop - want) > 1) body.scrollTop = want;
          };
          body.scrollTop = want;
          requestAnimationFrame(() => requestAnimationFrame(apply));
        } else {
          body.scrollTop = calTimeScroll;
        }
        /* 程序化赋值也会触发 scroll；只在用户真正滚动后记住位置 */
        calIgnoreScroll = true;
        setTimeout(() => { calIgnoreScroll = false; }, 120);
        body.addEventListener("scroll", () => {
          if (!calIgnoreScroll) calTimeScroll = body.scrollTop;
        }, { passive: true });
      }
    }
  }
  let calTimeScroll = null;
  let calIgnoreScroll = false;

  
  let _calMonthCellH = 0;
  function calMonthRows(cellH) {
    const max = (cellH || 132) - 28;
    let i = 1;
    for (; i < 100; i++) if (i * 22 + 1 > max) break;
    return Math.max(1, i - 2);
  }

  function calMonthBody() {
    const cursor = new Date(st.ui.calCursor + "T00:00:00");
    const y = cursor.getFullYear(), mo = cursor.getMonth();
    const startDow = calWeekIndex(new Date(y, mo, 1));
    const dim = new Date(y, mo + 1, 0).getDate();
    const prevDim = new Date(y, mo, 0).getDate();
    const cells = [];
    for (let i = 0; i < startDow; i++) cells.push({ n: prevDim - startDow + i + 1, key: S.dateKey(new Date(y, mo - 1, prevDim - startDow + i + 1)), out: true });
    for (let d = 1; d <= dim; d++) cells.push({ n: d, key: S.dateKey(new Date(y, mo, d)), out: false });
    while (cells.length % 7) {
      const d = cells.length - startDow - dim + 1;
      cells.push({ n: d, key: S.dateKey(new Date(y, mo + 1, d)), out: true });
    }
    const sel = st.ui.calSelected || S.today();
    /* 月视图表头是单字星期（日/一/二…），与格内日期左对齐；周视图才用「周一」这种全称 */
    const dows = calDowNames(false);
    const weeks = startDow + dim > 35 ? 6 : 5;
    while (cells.length < weeks * 7) {
      const d = cells.length - startDow - dim + 1;
      cells.push({ n: d, key: S.dateKey(new Date(y, mo + 1, d)), out: true });
    }
    const rows = calMonthRows(_calMonthCellH);
    return `<div class="cv-month">
      <div class="cv-dow">${dows.map((d) => `<div>${d}</div>`).join("")}</div>
      <div class="cv-mgrid" style="--rows:${weeks}">
        ${cells.map((c, ci) => {
          const items = calTasksOn(c.key).sort(S.byOrder);
          /* 订阅日历的日程排在任务之后 */
          const evs = calEventsOn(c.key);
          const all = items.length + evs.length;
          
          const over = all > rows;
          const showN = over ? rows - 1 : all;
          const showItems = items.slice(0, showN);
          const showEvs = evs.slice(0, Math.max(0, showN - showItems.length));
          
          const mn = c.n === 1 ? `${mo + 1}月1日` : c.n;
          const dow = new Date(c.key + "T00:00:00").getDay();
          const weekend = dow === 0 || dow === 6;
          return `<div class="cv-mcell ${c.out ? "out" : ""} ${weekend ? "weekend" : ""} ${c.key === S.today() ? "today" : ""} ${c.key === sel ? "sel" : ""}"
            data-calday="${c.key}" data-dropdate="${c.key}">
            <div class="cv-mhead">
              <span class="cv-mnum">${mn}</span>
              <span class="cv-mlunar">${lunarLine(c.key)}</span>
            </div>
            <div class="cv-mlist ${over ? "has-more" : ""}">
              ${showItems.map((t) => {
                const col = S.listById(t.listId).color;
                return `<div class="cv-mitem ${t.completed ? "done" : ""}" style="--c:${col}"
                  draggable="true" data-task="${t.id}" title="${esc(t.title)}">
                  ${calIco(t, "cv-mico")}
                  <span class="cv-mt">${esc(t.title)}</span>
                  ${t.dueTime ? `<span class="cv-mtime">${t.dueTime}</span>` : ""}
                </div>`;
              }).join("")}
              ${showEvs.map((e) => `<div class="cv-mitem sub" style="--c:${e.color}"
                data-calev="${encodeURIComponent(e.key)}" title="${esc(e.calName)}">
                <span class="cv-mico">${icon("Ic.CalendarType.Schedule", 15)}</span>
                <span class="cv-mt">${esc(e.title)}</span>
                ${e.time ? `<span class="cv-mtime">${e.time}</span>` : ""}
              </div>`).join("")}
              ${over ? `<div class="cv-mmore" data-calmore="${c.key}" style="top:${(rows - 1) * 22}px">+${all - rows}</div>` : ""}
            </div>
          </div>`;
        }).join("")}
      </div>
    </div>`;
  }

  function calMultiWeekBody() {
    const days = calRange(calMultiWeeks() * 7);
    const weeks = [];
    for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
    const dows = calDowNames(false);
    const itemsFor = (d) => [
      ...calTasksOn(d).map((t) => ({
        kind: "task", id: t.id, src: t, title: t.title, color: S.listById(t.listId).color,
        done: !!t.completed, time: t.dueTime || "",
      })),
      ...calEventsOn(d).map((e) => ({
        kind: "ev", key: e.key, title: e.title, color: e.color,
        done: false, time: e.time || "",
      })),
    ];
    const line = (it) => {
      const attrs = it.kind === "ev"
        ? `data-calev="${encodeURIComponent(it.key)}" title="${esc(it.title)}"`
        : `draggable="true" data-task="${it.id}" title="${esc(it.title)}"`;
      return `<div class="cv-mitem ${it.done ? "done" : ""} ${it.kind === "ev" ? "sub" : ""}" style="--c:${it.color}" ${attrs}>
        ${it.kind === "task" ? calIco(it.src, "cv-mico") : `<span class="cv-mico">${icon("Ic.CalendarType.Schedule", 15)}</span>`}
        <span class="cv-mt">${esc(it.title)}</span>
        ${it.time ? `<span class="cv-mtime">${esc(it.time)}</span>` : ""}
      </div>`;
    };
    return `<div class="cv-mweek">
      <div class="cv-dow">${dows.map((d) => `<div>${d}</div>`).join("")}</div>
      <div class="cv-mwgrid">
        ${weeks.map((w) => w.map((d, di) => {
          const items = itemsFor(d);
          const num = new Date(d + "T00:00:00").getDate();
          return `<div class="cv-mwcell ${d === S.today() ? "today" : ""} ${di === 0 || di === 6 ? "weekend" : ""}" data-calday="${d}" data-dropdate="${d}">
            <div class="cv-mwhead"><span class="cv-mwnum">${num}</span></div>
            <div class="cv-mwlist">
              ${items.map(line).join("")}
              <div class="cv-mmore" data-calmore="${d}" hidden></div>
            </div>
          </div>`;
        }).join("")).join("")}
      </div>
    </div>`;
  }
  function mwClamp() {
    document.querySelectorAll(".cv-mwlist").forEach((list) => {
      const cell = list.parentElement;
      const max = cell.clientHeight - 28;
      let n = 0;
      for (let i = 1; i < 100; i++) { if (i * 22 + 1 > max) { n = i - 1; break; } }
      if (n < 1) n = 1;
      const rows = [...list.children].filter((el) => !el.classList.contains("cv-mmore"));
      const more = list.querySelector(".cv-mmore");
      const total = rows.length;
      const vis = total > n ? Math.max(1, n - 1) : n;
      rows.forEach((el, i) => {
        el.hidden = i >= vis;
        el.classList.remove("has-more-last");
      });
      if (more) {
        const rest = Math.max(0, total - vis);
        more.hidden = rest <= 0;
        more.textContent = "+" + rest;
        more.style.top = ((vis - 1) * 22 + 2) + "px";
        list.classList.toggle("has-more", rest > 0);
        if (rest > 0 && rows[vis - 1]) rows[vis - 1].classList.add("has-more-last");
      }
    });
  }

  
  
  const YEAR_SIZES = [
    { xy: 22, year: 18, month: 13, day: 9, mLine: 16, dLine: 13, mSpace: 8, dSpace: 4 },
    { xy: 26, year: 21, month: 16, day: 11, mLine: 19, dLine: 15, mSpace: 12, dSpace: 6 },
    { xy: 32, year: 24, month: 19, day: 13, mLine: 23, dLine: 18, mSpace: 16, dSpace: 8 },
    { xy: 40, year: 28, month: 22, day: 15, mLine: 26, dLine: 21, mSpace: 20, dSpace: 10 },
    { xy: Infinity, year: 30, month: 25, day: 17, mLine: 30, dLine: 24, mSpace: 24, dSpace: 12 },
  ];
  const CN_MONTH = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"];
  const CN_DOW = ["一", "二", "三", "四", "五", "六", "日"];

  
  function yrHeatAlpha(n) {
    if (n <= 0) return 0;
    if (n <= 3) return 0.16;
    if (n <= 6) return 0.30;
    if (n <= 9) return 0.50;
    return 0.70;
  }
  let _accentCache = "", _accentCacheAt = 0;
  function accentHex() {
    const now = Date.now();
    if (!_accentCache || now - _accentCacheAt > 2000) {
      const v = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      _accentCache = /^#[0-9a-fA-F]{6}$/.test(v) ? v : "#4772FA";
      _accentCacheAt = now;
    }
    return _accentCache;
  }

  function yearMetrics() {
    const root = document.querySelector(".cv-root") || $("#view");
    const W = Math.max(320, (root ? root.clientWidth : 900));
    
    
    const H = Math.max(240, (root ? root.clientHeight : 640) - 84);
    const rows = W > H ? 3 : 4;
    const perRow = 12 / rows;
    const rowH = H / rows;
    const cells = 7 * perRow + (perRow + 1);
    const cw = Math.max(2, W / cells);
    const sizes = [
      { xy: 22, year: 18, yearLine: 25, month: 13, mLine: 16, day: 9, dLine: 13, mSpace: 8, dSpace: 4 },
      { xy: 26, year: 21, yearLine: 29, month: 16, mLine: 19, day: 11, dLine: 15, mSpace: 12, dSpace: 6 },
      { xy: 32, year: 24, yearLine: 34, month: 19, mLine: 23, day: 13, dLine: 18, mSpace: 16, dSpace: 8 },
      { xy: 40, year: 28, yearLine: 39, month: 22, mLine: 26, day: 15, dLine: 21, mSpace: 20, dSpace: 10 },
      { xy: Infinity, year: 30, yearLine: 42, month: 25, mLine: 30, day: 17, dLine: 24, mSpace: 24, dSpace: 12 },
    ];
    let sol = sizes[sizes.length - 1];
    let cellH = 2;
    for (const cand of sizes) {
      const fit = (rowH * 0.85 - cand.mLine - cand.mSpace - cand.dSpace) / 7;
      if (cw <= cand.xy || fit <= cand.xy) {
        sol = cand;
        cellH = Math.max(2, fit);
        break;
      }
    }
    const gap = Math.max(0, (W - 7 * cw * perRow) / perRow);
    const mLeft = cw / 2 - sol.day + 0.22 * sol.year;
    return { W, H, rows, perRow, rowH, cw, ch: cellH, sol, gap, mLeft, top: 20 };
  }

  function calYearBody() {
    const y = new Date(st.ui.calCursor + "T00:00:00").getFullYear();
    const mm = yearMetrics();
    const today = S.today();
    return `<div class="cv-year" style="--yr-cw:${mm.cw.toFixed(2)}px;--yr-gap:${mm.gap.toFixed(2)}px;--yr-rowh:${mm.rowH.toFixed(2)}px;--yr-perrow:${mm.perRow};--yr-cellh:${mm.ch.toFixed(2)}px;--yr-mfont:${mm.sol.month}px;--yr-dfont:${mm.sol.day}px;--yr-dline:${mm.sol.dLine}px;--yr-mline:${mm.sol.mLine}px;--yr-mspace:${mm.sol.mSpace}px;--yr-dspace:${mm.sol.dSpace}px;--yr-mleft:${mm.mLeft.toFixed(2)}px">
      ${Array.from({ length: 12 }, (_, m) => {
        const startDow = (new Date(y, m, 1).getDay() + 6) % 7;
        const first = new Date(y, m, 1 - startDow);
        const monthDays = new Date(y, m + 1, 0).getDate();
        const weekRows = Math.ceil((startDow + monthDays) / 7);
        const cells = Array.from({ length: weekRows * 7 }, (_, k) => {
          const dt = new Date(first.getFullYear(), first.getMonth(), first.getDate() + k);
          const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
          const cur = dt.getMonth() === m;
          return { key, day: dt.getDate(), cur, today: key === today };
        });
        return `<div class="cv-ym" data-ymonth="${m}">
          <div class="cv-ymtitle">${m + 1} 月</div>
          <div class="cv-ymdows" style="height:${mm.ch.toFixed(2)}px;margin-bottom:${mm.sol.dSpace}px">${CN_DOW.map((d) => `<span>${d}</span>`).join("")}</div>
          <div class="cv-ymcells" style="grid-auto-rows:${mm.ch.toFixed(2)}px">
            ${cells.map((c) => {
              
              const cnt = c.cur ? calTasksOn(c.key).filter((t) => !t.completed).length : 0;
              const hb = c.today ? "" : (cnt > 0 ? hexA(accentHex(), yrHeatAlpha(cnt)) : "");
              return `<button class="cv-ymday ${c.cur ? "" : "out"} ${c.today ? "today" : ""}"
                style="${hb ? `--hb:${hb}` : ""}" data-calday="${c.key}" title="${cnt ? `${c.key} · ${cnt} 个任务` : c.key}">${c.day}</button>`;
            }).join("")}
          </div>
        </div>`;
      }).join("")}
    </div>`;
  }

  
  const TL_DAY_W = { day: 108, week: 44, month: 20, year: 14 };
  const TL_RANGE_NAME = { day: "日", week: "周", month: "月", year: "年" };
  const TL_SPAN = { day: 14, week: 35, month: 120, year: 365 };

  function tlAnchor() {
    return st.ui.tlAnchor || st.ui.calSelected || S.today();
  }
  function tlRange() {
    return st.ui.tlRange || "day";
  }
  function tlDays() {
    const n = TL_SPAN[tlRange()] || 14;
    const a = tlAnchor();
    return Array.from({ length: n }, (_, i) => S.addDays(a, i));
  }
  function tlBarColor(t) {
    const l = S.listById(t.listId);
    return t.completed ? hexA(l.color, 0.2) : hexA(l.color, 0.6);
  }

  
  function calAgendaBody() {
    const today = S.today();
    const byDay = {};
    for (let i = 0; i < 60; i++) byDay[S.addDays(today, i)] = [];
    Object.keys(byDay).forEach((d) => {
      calTasksOn(d).forEach((t) => byDay[d].push({ kind: "task", t }));
      calEventsOn(d).forEach((e) => byDay[d].push({ kind: "ev", e }));
    });
    const row = (it, d, first) => {
      const isTask = it.kind === "task";
      const t = isTask ? it.t : null, e = isTask ? null : it.e;
      const color = isTask ? S.listById(t.listId).color : e.color;
      const title = isTask ? t.title : e.title;
      const time = isTask ? (t.dueTime || "") : (e.time || "");
      const done = isTask && t.completed;
      const draggable = isTask ? `draggable="true" data-task="${t.id}"` : `data-calev="${encodeURIComponent(e.key)}"`;
      const dt = new Date(d + "T00:00:00");
      return `<div class="cv-ag-row ${done ? "done" : ""}" ${draggable} title="${esc(title)}">
        <div class="cv-ag-dt ${first && d === today ? "today" : ""}">${first ? `
          <b class="cv-ag-dnum">${dt.getDate()}</b>
          <span class="cv-ag-dside"><span class="cv-ag-wd">${S.WEEK_FULL[dt.getDay()]}</span><span class="cv-ag-lunar">${lunarLine(d)}</span></span>` : ""}</div>
        <div class="cv-ag-time">
          <span class="cv-ag-t">${esc(time)}</span>
          ${isTask ? `<span class="cv-ag-chk ${done ? "on" : ""}" data-calcheck="${t.id}" title="${done ? "标记为未完成" : "标记为完成"}">${done ? icon("Ic.Common.CheckedInside", 14) : ""}</span>` : ""}
        </div>
        <div class="cv-ag-card" style="--c:${color}">
          <i class="cv-ag-bar"></i>
          <div class="cv-ag-title">${esc(title)}</div>
        </div>
      </div>`;
    };
    let html = "", lastYear = null;
    Object.keys(byDay).forEach((d) => {
      const items = byDay[d];
      if (!items.length) return;
      const dt = new Date(d + "T00:00:00");
      if (dt.getFullYear() !== lastYear) {
        lastYear = dt.getFullYear();
        html += `<div class="cv-ag-year">${lastYear}</div>`;
      }
      html += `<div class="cv-ag-day">${items.map((it, i) => row(it, d, i === 0)).join("")}</div>`;
    });
    if (!html) html = `<div class="cv-ag-empty">未来 60 天没有安排</div>`;
    return `<div class="cv-ag-wrap"><div class="cv-ag-main"><div class="cv-ag-canvas">${html}</div></div></div>`;
  }
  function openTimelineRange(anchorEl) {
    const el = anchorEl || document.querySelector("[data-tlrange]");
    if (!el) return;
    const cur = tlRange();
    const p = popover(el, `<div class="menu">
      ${["day", "week", "month"].map((k) => `<button class="mi ${k === cur ? "on" : ""}" data-tlr="${k}">
        <span class="mi-check">${k === cur ? icon("Ic.Common.Completed", 14) : ""}</span>${TL_RANGE_NAME[k]}</button>`).join("")}
    </div>`, { alignRight: true });
    p.querySelectorAll("[data-tlr]").forEach((b) => b.onclick = () => {
      st.ui.tlRange = b.dataset.tlr;
      st.ui.calSelected = tlAnchor();
      S.save(); closePopover(); render();
    });
  }

  
  const FOCUS_STAT_TMPL = "今日专注：{0} 番茄 · {1}";
  let focusTimer = null;

  function focusPhase() {
    const f = st.focus;
    if (f.phase) return f.phase;
    return f.running ? "running" : "waiting";
  }
  function setFocusPhase(p) {
    st.focus.phase = p;
    st.focus.running = p === "running" || p === "break";
    S.save();
  }
  function focusLinked() {
    const id = st.focus.taskId;
    if (!id) return null;
    return st.tasks.find((x) => x.id === id && !x.completed)
      || st.habits.find((h) => h.id === id)
      || null;
  }
  function focusButtons() {
    const ph = focusPhase();
    const fill = (k, t) => ({ k, t, fill: true, rest: false });
    const line = (k, t, rest) => ({ k, t, fill: false, rest: !!rest });
    /* FocusOptionButtons.SetButtons：Working→Pause(非填充) / Relaxing→StopRelax+Exit(绿)
       WaitingWork→Start(继续专注+Exit 当 FromRelax) / WaitingRelax→BeginRelax+SkipRelax+Exit(绿)
       Pause→Continue(填充)+End(非填充) */
    if (ph === "running") return [line("pause", "暂停")];
    if (ph === "paused") return [fill("continue", "继续"), line("stop", "结束")];
    if (ph === "waitingBreak") return [{ k: "break", t: "开始休息", fill: true, rest: true }, line("skip", "跳过休息", true), line("exit", "退出", true)];
    if (ph === "break") return [{ k: "endbreak", t: "结束休息", fill: true, rest: true }, line("exit", "退出", true)];
    if (st.focus.fromRelax) return [fill("start", "继续专注"), line("exit", "退出")];
    return [fill("start", "开始")];
  }
  function focusShownSeconds() {
    const f = st.focus, ph = focusPhase();
    if (ph === "break") return Math.max(0, f.breakRemain == null ? (f.breakMin || 5) * 60 : f.breakRemain);
    return (f.mode || "countdown") === "countdown" ? f.remain : (f.elapsed || 0);
  }
  function focusStatText() {
    const s = focusStats();
    const dur = s.todayMin >= 60
      ? `${Math.floor(s.todayMin / 60)} 小时 ${s.todayMin % 60} 分钟`
      : `${s.todayMin} 分钟`;
    return FOCUS_STAT_TMPL.replace("{0}", s.todayCount).replace("{1}", dur);
  }

  /* 专注状态机动作（FocusOptionButtons.OnOptionClick）
     Start→开始 / Pause→暂停 / Continue→继续 / StartBreak→开始休息 /
     SkipBreak→跳过休息（休息中则结束休息）/ Stop→结束 / Exit→重置 */
  function focusAction(k) {
    const f = st.focus;
    if (k === "start" || k === "continue") {
      f.fromRelax = false;
      setFocusPhase("running"); startFocusTicker();
    } else if (k === "pause") {
      setFocusPhase("paused"); stopFocusTicker();
    } else if (k === "stop" || k === "exit") {
      stopFocusTicker();
      if ((f.mode || "countdown") === "stopwatch" && (f.elapsed || 0) >= 60) {
        const mins = Math.round(f.elapsed / 60);
        f.todayCount += 1; f.totalMin += mins;
        focusLogAdd(mins, "stopwatch");
      }
      f.remain = f.preset * 60; f.elapsed = 0; f.breakRemain = null;
      f.fromRelax = false;
      setFocusPhase("waiting");
    } else if (k === "break") {
      f.breakRemain = (f.breakMin || 5) * 60;
      setFocusPhase("break"); startFocusTicker();
    } else if (k === "skip") {
      stopFocusTicker();
      f.remain = f.preset * 60; f.elapsed = 0; f.breakRemain = null;
      f.fromRelax = true;
      setFocusPhase("waiting");
    } else if (k === "endbreak") {
      stopFocusTicker();
      f.breakRemain = null; f.remain = f.preset * 60; f.elapsed = 0;
      f.fromRelax = true;
      setFocusPhase("waiting");
    }
  }

  
  const fi = { turn: true, fade: 1, hide: null, downX: null, dx: 0, busy: false };

  function fiOpen() { return !!document.getElementById("fi-root"); }
  function fiPomo() { return (st.focus.mode || "countdown") === "countdown"; }
  function fiLongBreak() {
    const every = (st.settings.pomo && st.settings.pomo.every) || 4;
    const n = st.focus.pomoCount || 0;
    return every <= 1 || (n >= 1 && n % every === 0);
  }
  function fiSubText() {
    const f = st.focus, ph = focusPhase();
    const linked = focusLinked();
    if (ph === "running") return linked ? (linked.title || linked.name) : "专注中";
    if (ph === "break") return "休息一下，喝杯水，或者起来走走";
    if (ph === "paused") return "已暂停" + (fiPomo() ? "，处理完突发情况就赶快回来吧" : "");
    if (ph === "waitingBreak") {
      return fiLongBreak()
        ? `你连续收获了 ${(st.settings.pomo && st.settings.pomo.every) || 4} 个番茄,可以多休息会儿`
        : "你完成了一个番茄，休息一下吧。";
    }
    if (f.fromRelax) return "继续下一个番茄吧";
    return fiPomo() ? "准备好开始专注吧" : "准备好开始计时吧";
  }
  function fiClockHtml(sec) {
    const p = (n) => String(n).padStart(2, "0");
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
    const colon = `<span class="fi-colon">:</span>`;
    return (h > 0 ? `<span class="fi-t">${p(h)}</span>${colon}` : "") +
      `<span class="fi-t">${p(m)}</span>${colon}<span class="fi-t">${p(s)}</span>`;
  }
  function fiBreakHtml() {
    const f = st.focus;
    const dur = f.lastPomoSec != null ? f.lastPomoSec : (f.preset || 25) * 60;
    const dm = `${String(Math.floor(dur / 60)).padStart(2, "0")}:${String(dur % 60).padStart(2, "0")}`;
    const relax = f.breakMin || 5;
    return `<div class="fi-break">
      <div class="fi-breakpic"><img src="assets/img/tomato.svg" alt=""/><span class="fi-breakdur">${dm}</span></div>
      <div class="fi-breakt1">你刚收获了一个番茄</div>
      <div class="fi-breakt2">休息 ${relax} 分钟吧</div>
    </div>`;
  }
  function fiCards(sec) {
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
    const pad = (n) => String(n).padStart(2, "0");
    const list = [];
    if (h > 0) list.push(pad(h));
    list.push(pad(m), pad(s));
    return list.map((v) => `<div class="fi-col"><div class="fi-card" data-v="${v}">${fiCardFace(v)}</div></div>`).join("");
  }
  function fiCardFace(v) {
    const dg = `<span class="fi-dg">${String(v).split("").map((c) => `<i>${c}</i>`).join("")}</span>`;
    return `<div class="fi-face fi-top">${dg}</div>
      <div class="fi-face fi-bot">${dg}</div>`;
  }
  function fiButtonsHtml() {
    return focusButtons().filter((b) => b.k !== "exit").map((b) =>
      `<button class="fi-btn${b.fill ? " fill" : ""}${b.rest ? " rest" : ""}" data-focus-act="${b.k}">${b.t}</button>`).join("");
  }
  function fiNumsHtml() {
    const ph = focusPhase();
    if (ph === "waitingBreak") return fiBreakHtml();
    const sec = focusShownSeconds();
    return `<div class="fi-clocknums">${fiClockHtml(sec)}</div>
      <div class="fi-sub">${esc(fiSubText())}</div>`;
  }
  function fiTurnNumsHtml() {
    const ph = focusPhase();
    if (ph === "waitingBreak") return fiBreakHtml();
    return `<div class="fi-cards">${fiCards(focusShownSeconds())}</div>
      <div class="fi-sub">${esc(fiSubText())}</div>`;
  }
  function openFocusImmerse() {
    if (fiOpen()) return;
    const el = document.createElement("div");
    el.id = "fi-root";
    el.className = "fi-root";
    el.innerHTML = `
      <div class="fi-stage fi-clock">
        <div class="fi-inner">
          <div class="fi-nums">${fiNumsHtml()}</div>
          <div class="fi-btns">${fiButtonsHtml()}</div>
        </div>
      </div>
      <div class="fi-stage fi-turn">
        <div class="fi-inner">
          <div class="fi-nums">${fiTurnNumsHtml()}</div>
          <div class="fi-btns">${fiButtonsHtml()}</div>
        </div>
      </div>
      <div class="fi-dots"><button class="fi-dot" data-fi-dot="0"></button><button class="fi-dot" data-fi-dot="1"></button></div>
      <div class="fi-close">${icon("Ic.MarkdownEditor.CancelImmerse", 24)}</div>`;
    document.body.appendChild(el);
    document.body.classList.add("fi-open");
    fi.turn = true; fi.fade = 1; fi.dx = 0; fi.busy = false;
    bindFocusImmerse(el);
    fiLayout(el);
    fiSyncDigits();
    fiSyncSub();
    fiDots(el);
  }
  function closeFocusImmerse() {
    const el = document.getElementById("fi-root");
    if (!el) return;
    clearTimeout(fi.hide);
    window.removeEventListener("mousemove", fiMove);
    window.removeEventListener("mouseup", fiUp);
    document.removeEventListener("keydown", fiKey);
    document.body.classList.remove("fi-open");
    el.remove();
  }
  function fiLayout(el) {
    const W = el.clientWidth || window.innerWidth;
    const H = el.clientHeight || window.innerHeight;
    const cw = Math.min(W / 4, H / 3);
    el.style.setProperty("--fi-w", W + "px");
    el.style.setProperty("--fi-cw", cw + "px");
    el.querySelector(".fi-clock").style.fontSize = H / 8 + "px";
    fiPlace(el, false);
  }
  function fiPlace(el, anim, dx) {
    const W = el.clientWidth || window.innerWidth;
    const clockEl = el.querySelector(".fi-clock");
    const turnEl = el.querySelector(".fi-turn");
    const off = dx || 0;
    const base = fi.turn ? { t: 0, c: W } : { t: -W, c: 0 };
    let tX = base.t + off, cX = base.c + off;
    if (off) {
      // 拖动中的非活动视图从最近的边进入
      if (fi.turn) cX = off > 0 ? off - W : W + off;
      else tX = off > 0 ? off - W : W + off;
    }
    const ease = "cubic-bezier(0.215,0.61,0.355,1)";
    [clockEl, turnEl].forEach((n) => { n.style.transition = anim ? `transform ${anim === "dot" ? 800 : 400}ms ${ease}` : "none"; });
    turnEl.style.transform = `translateX(${tX}px)`;
    clockEl.style.transform = `translateX(${cX}px)`;
  }
  function fiSwitch(anim) {
    const el = document.getElementById("fi-root");
    if (!el || fi.busy) return;
    fi.busy = true;
    fi.turn = !fi.turn;
    fiLayout(el);
    fiPlace(el, anim || true);
    fiDots(el);
    setTimeout(() => { fi.busy = false; }, 820);
  }
  function fiDots(el) {
    const dots = el.querySelectorAll("[data-fi-dot]");
    dots.forEach((d, i) => {
      const on = (i === 1) === fi.turn;
      d.classList.toggle("on", on);
    });
  }
  function fiSyncDigits() {
    const el = document.getElementById("fi-root");
    if (!el) return;
    const ph = focusPhase();
    const clockNums = el.querySelector(".fi-clock .fi-nums");
    const turnNums = el.querySelector(".fi-turn .fi-nums");
    if (ph === "waitingBreak") {
      if (!clockNums.querySelector(".fi-break")) clockNums.innerHTML = fiBreakHtml();
      if (!turnNums.querySelector(".fi-break")) turnNums.innerHTML = fiBreakHtml();
      return;
    }
    if (clockNums.querySelector(".fi-break")) clockNums.innerHTML = fiNumsHtml();
    if (turnNums.querySelector(".fi-break")) turnNums.innerHTML = fiTurnNumsHtml();
    const sec = focusShownSeconds();
    const c = clockNums.querySelector(".fi-clocknums");
    if (c) c.innerHTML = fiClockHtml(sec);
    // 翻页卡片：值变化时叠加旧卡 0°→180° 翻转（PageTurn.SetText）
    const cards = turnNums.querySelectorAll(".fi-card");
    const next = fiCards(sec);
    const tmp = document.createElement("div");
    tmp.innerHTML = next;
    const nextVals = [...tmp.querySelectorAll(".fi-card")].map((n) => n.dataset.v);
    if (cards.length !== nextVals.length) {
      turnNums.querySelector(".fi-cards").innerHTML = next;
      return;
    }
    cards.forEach((card, i) => {
      const v = nextVals[i];
      const old = card.dataset.v;
      if (v === old) return;
      const flap = document.createElement("div");
      flap.className = "fi-flap";
      flap.innerHTML = fiCardFace(old);
      card.appendChild(flap);
      card.dataset.v = v;
      const chars = String(v).split("");
      card.querySelectorAll(".fi-face .fi-dg").forEach((dg) => {
        dg.querySelectorAll("i").forEach((n, idx) => { n.textContent = chars[idx] || ""; });
      });
      setTimeout(() => flap.remove(), 1000);
    });
  }
  function fiSyncSub() {
    const el = document.getElementById("fi-root");
    if (!el) return;
    const txt = fiSubText();
    el.querySelectorAll(".fi-sub").forEach((n) => { n.textContent = txt; });
    el.querySelectorAll(".fi-btns").forEach((n) => { n.innerHTML = fiButtonsHtml(); });
  }
  function fiSync() { if (!fiOpen()) return; fiSyncDigits(); fiSyncSub(); }
  function bindFocusImmerse(el) {
    const W = () => el.clientWidth || window.innerWidth;
    el.querySelector(".fi-close").addEventListener("click", closeFocusImmerse);
    el.querySelectorAll("[data-fi-dot]").forEach((d) => d.addEventListener("click", (e) => {
      e.stopPropagation();
      const wantTurn = d.dataset.fiDot === "1";
      if (wantTurn !== fi.turn) fiSwitch("dot");
    }));
    el.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      fi.downX = e.clientX; fi.dx = 0;
      fiPlace(el, false);
    });
    window.addEventListener("mousemove", fiMove);
    window.addEventListener("mouseup", fiUp);
    el._fiMove = fiMove; el._fiUp = fiUp;
    el.addEventListener("mousemove", () => fiShow());
    el.querySelectorAll(".fi-btns").forEach((n) => n.addEventListener("mouseenter", () => clearTimeout(fi.hide)));
    el.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaX) > 30) { fiSwitch(true); }
    }, { passive: true });
    document.addEventListener("keydown", fiKey);
    fiShow();
  }
  function fiMove(e) {
    const el = document.getElementById("fi-root");
    if (!el || fi.downX == null) return;
    fi.dx = e.clientX - fi.downX;
    if (Math.abs(fi.dx) > 2) fiPlace(el, false, fi.dx);
  }
  function fiUp() {
    const el = document.getElementById("fi-root");
    if (!el || fi.downX == null) return;
    const W = el.clientWidth || window.innerWidth;
    const dx = fi.dx;
    fi.downX = null; fi.dx = 0;
    if (Math.abs(dx) <= 2) return;
    if (Math.abs(dx) > W / 4) {
      fi.busy = true;
      fi.turn = !fi.turn;
      fiLayout(el);
      fiPlace(el, true);
      fiDots(el);
      setTimeout(() => { fi.busy = false; }, 420);
    } else {
      fiPlace(el, true);
    }
  }
  function fiKey(e) {
    if (!fiOpen()) return;
    if (e.key === "Escape") { e.stopPropagation(); closeFocusImmerse(); }
  }
  function fiShow() {
    if (!fiOpen()) return;
    fi.fade = 1;
    const el = document.getElementById("fi-root");
    if (el) el.classList.remove("fi-hidden");
    clearTimeout(fi.hide);
    if (st.focus.running) fi.hide = setTimeout(fiHide, 4000);
  }
  function fiHide() {
    const el = document.getElementById("fi-root");
    if (!el) return;
    fi.fade = 0;
    el.classList.add("fi-hidden");
    clearTimeout(fi.hide);
  }

  
  function openMiniFocus() {
    if (window.__desk) return window.__desk.widget("mini");
    const win = window.open("index.html?widget=mini", "onefordone-mini",
      "width=70,height=36,menubar=no,toolbar=no,location=no,status=no,resizable=no");
    if (!win) toast("浏览器拦截了弹出窗口，请允许后重试");
  }

  
  function openEditFocusDuration() {
    const f = st.focus;
    const rawMin = Math.round((f.lastPomoSec != null ? f.lastPomoSec : (f.preset || 25) * 60) / 60);
    const max = Math.max(5, Math.min(180, rawMin));
    const opts = [];
    for (let i = 5; i <= max; i++) opts.push(i);
    const endAt = new Date();
    const hm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const m = openModal(`
      <div class="efd-row">
        <select class="efd-sel" data-efdsel>${opts.map((n) => `<option value="${n}"${n === rawMin ? " selected" : ""}>${n}</option>`).join("")}</select>
        <span>分钟</span>
      </div>
      <div class="efd-desc" data-efddesc>专注时长：${hm(new Date(endAt.getTime() - rawMin * 60000))} - ${hm(endAt)}</div>`, {
      cls: "efdmodal",
      footer: `<button class="btn-primary" data-efdsave>保存</button><button class="btn-ghost" data-efdcancel>取消</button>`,
    });
    const sel = m.body.querySelector("[data-efdsel]");
    const desc = m.body.querySelector("[data-efddesc]");
    const paint = () => {
      const mins = Number(sel.value);
      desc.textContent = `专注时长：${hm(new Date(endAt.getTime() - mins * 60000))} - ${hm(endAt)}`;
    };
    sel.onchange = paint;
    m.foot.querySelector("[data-efdcancel]").onclick = () => m.close();
    m.foot.querySelector("[data-efdsave]").onclick = () => {
      const mins = Number(sel.value);
      f.lastPomoSec = mins * 60;
      const log = (f.log || []).find((x) => x.date === S.today() && x.mode === "countdown");
      if (log) log.minutes = mins;
      S.save(); m.close(); fiSync();
      toast(`专注时长已改为 ${mins} 分钟`);
    };
  }

  /* 专注记录：完成后写入 focus.log，供时间线与统计使用 */
  function focusLogAdd(minutes, mode) {
    const f = st.focus;
    f.log = f.log || [];
    const end = new Date();
    const start = new Date(end.getTime() - minutes * 60000);
    const hm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    f.log.unshift({
      id: S.uid("fo"), date: S.today(), start: hm(start), end: hm(end),
      minutes, taskId: f.taskId, note: f.note || "", mode: mode || f.mode || "countdown",
    });
    S.save();
  }
  function focusStats() {
    const log = st.focus.log || [];
    const t = S.today();
    const weekStart = S.addDays(t, -((new Date(t + "T00:00:00").getDay() + 6) % 7));
    const todayLog = log.filter((x) => x.date === t);
    const weekLog = log.filter((x) => x.date >= weekStart);
    return {
      todayCount: todayLog.length,
      todayMin: todayLog.reduce((a, x) => a + x.minutes, 0),
      weekCount: weekLog.length,
      weekMin: weekLog.reduce((a, x) => a + x.minutes, 0),
      totalCount: log.length,
      totalMin: log.reduce((a, x) => a + x.minutes, 0),
      todayLog,
    };
  }

  function fpUnit(min) {
    const h = Math.floor(min / 60), m = min % 60;
    return `${h > 0 ? `${h}<i> h </i>` : ""}${m}<i> m</i>`;
  }
  function fpShortDur(min) {
    const h = Math.floor(min / 60), m = min % 60;
    return `${h > 0 ? `${h}h` : ""}${m !== 0 || h === 0 ? `${m}m` : ""}`;
  }
  function fpDateText(key) {
    const d = new Date(`${key}T00:00:00`);
    const md = `${d.getMonth() + 1}月${d.getDate()}日`;
    return d.getFullYear() === new Date().getFullYear() ? md : `${d.getFullYear()}年${md}`;
  }
  function focusRecHtml() {
    const log = st.focus.log || [];
    const s = focusStats();
    const limit = st.ui.focusRecLimit || 30;
    const groups = [];
    log.slice(0, limit).forEach((x) => {
      const g = groups[groups.length - 1];
      if (g && g.date === x.date) g.items.push(x);
      else groups.push({ date: x.date, items: [x] });
    });
    return `<div class="fp-rec">
      <div class="fp-ov-title"><span>概览</span></div>
      <div class="fp-ov">
        <!-- FocusStatisticsOverview：todayPomo(0,0)、todayDuration(1,0)、
             totalPomo(0,1)、totalDuration(1,1)，即按行先「今日」后「总」 -->
        <div class="fp-ov-c"><span>今日番茄</span><b>${s.todayCount}</b></div>
        <div class="fp-ov-c"><span>今日专注时长</span><b>${fpUnit(s.todayMin)}</b></div>
        <div class="fp-ov-c"><span>总番茄</span><b>${s.totalCount}</b></div>
        <div class="fp-ov-c"><span>总专注时长</span><b>${fpUnit(s.totalMin)}</b></div>
      </div>
      <div class="fp-rec-head">
        <span class="fp-rec-title">专注记录</span>
        <span class="fp-rec-btns">
          <button class="icon-btn" data-action="focus-add" title="新增专注记录">${icon("Ic.ProjectList.Add", 18)}</button>
          <button class="icon-btn" data-action="focus-rec-more" title="更多">${icon("Ic.ProjectList.More", 18)}</button>
        </span>
      </div>
      ${log.length ? groups.map((g) => `<div class="fp-recg">${fpDateText(g.date)}</div>` + g.items.map((x) => {
        const t = st.tasks.find((y) => y.id === x.taskId);
        return `<div class="fp-recrow" data-frec="${x.id}">
          <span class="fp-recico">${icon(x.mode === "stopwatch" ? "IcPomoTimer" : "IcPomo", 14)}</span>
          <span class="fp-rectime">${x.start} - ${x.end}</span>
          <span class="fp-recdur">${fpShortDur(x.minutes)}</span>
          <div class="fp-recbody">
            ${t ? `<div class="fp-rectt">${esc(t.title)}</div>` : ""}
            ${x.note ? `<div class="fp-recn">${esc(x.note)}</div>` : ""}
          </div>
        </div>`;
      }).join("")).join("") : `<div class="fp-recempty">${icon("IcPomo", 90)}<span>还没有专注记录</span></div>`}
      ${log.length > limit ? `<button class="fp-recmore" data-frecmore>查看更多</button>` : ""}
    </div>`;
  }

  
  function applyFocusSize() {
    const main = document.querySelector(".fp-main");
    if (!main) return;
    const W = main.clientWidth, H = main.clientHeight;
    const val = Math.min(360, Math.max(240, W / 2.1));
    const val2 = Math.min(360, Math.max(240, H - 460));
    let tw = Math.round(Math.min(val, val2));
    let num = tw - (tw % 4);
    if (tw - num > 2) num += 4;
    const tf = num / 6;
    const subTop = (72 + tf - 44 - 18) / 2;
    const cmb = Math.min(100, Math.max(36, (H - num - 380) / 2));
    const bw = Math.round(140 + (num - 300) / 2);
    let bh = Math.round(Math.min(48, 48 + (bw - 140) / 2.5));
    let bhh = bh - (bh % 4);
    if (bh - bhh > 2) bhh += 4;
    const bf = 16 - (48 - bhh) / 4;
    main.style.setProperty("--fp-tw", `${num}px`);
    main.style.setProperty("--fp-tf", `${tf}px`);
    main.style.setProperty("--fp-subtop", `${subTop}px`);
    main.style.setProperty("--fp-cmb", `${cmb}px`);
    main.style.setProperty("--fp-bw", `${bw}px`);
    main.style.setProperty("--fp-bh", `${bhh}px`);
    main.style.setProperty("--fp-bf", `${bf}px`);
    main.style.setProperty("--fp-bmt", `${bf}px`);
    const ring = main.querySelector(".fp-ring");
    const svg = ring && ring.querySelector("svg");
    if (ring && svg) {
      const r = num / 2 - 2, C2 = 2 * Math.PI * r;
      svg.setAttribute("viewBox", `0 0 ${num} ${num}`);
      svg.querySelectorAll("circle").forEach((c) => {
        c.setAttribute("cx", num / 2); c.setAttribute("cy", num / 2); c.setAttribute("r", r);
      });
      const pbar = svg.querySelector(".fp-bar");
      if (pbar) {
        /* 新圆环先按固定 260 视图写入 804.25 的 dashoffset，applyFocusSize 再改成实际
           尺寸的 C2；若不禁用过渡，计算样式会从 804.25 动画到 C2，刚切到番茄计时时
           会闪出一段蓝弧再缩回去。首帧/改尺寸时直接跳变，下一帧恢复过渡供秒针动画。 */
        pbar.style.transition = "none";
        const pct = Number(ring.dataset.pct) || 0;
        pbar.setAttribute("stroke-dasharray", C2.toFixed(2));
        pbar.setAttribute("stroke-dashoffset", (C2 * (1 - pct)).toFixed(2));
        void pbar.getBoundingClientRect();
        requestAnimationFrame(() => { pbar.style.transition = ""; });
      }
      const ticks = svg.querySelector(".fp-ticks");
      if (ticks) ticks.innerHTML = focusTicks(num, Number(ring.dataset.sweep) || 0);
    }
  }

  
  function focusTicks(size, sweep) {
    const c = size / 2, oR = c, iR = c - 12;
    let out = "";
    for (let i = 0; i < 120; i++) {
      const a = i * Math.PI * 2 / 120;
      const sx = Math.sin(a), cy = Math.cos(a);
      const on = i * 3 < sweep;
      out += `<line class="fp-tick${on ? " on" : ""}" x1="${(c + sx * oR).toFixed(2)}" y1="${(c - cy * oR).toFixed(2)}"`
        + ` x2="${(c + sx * iR).toFixed(2)}" y2="${(c - cy * iR).toFixed(2)}" stroke-width="1.5"/>`;
    }
    return out;
  }

  function renderFocus() {
    const f = st.focus;
    const ph = focusPhase();
    if (f.running && !focusTimer) startFocusTicker();
    const isCountdown = (f.mode || "countdown") === "countdown";
    const total = f.preset * 60;
    const shown = ph === "break" ? Math.max(0, f.breakRemain == null ? (f.breakMin || 5) * 60 : f.breakRemain)
      : (isCountdown ? f.remain : (f.elapsed || 0));
    const pct = ph === "break" ? 1 - shown / ((f.breakMin || 5) * 60)
      : (isCountdown ? 1 - f.remain / total : 0);
    const sweep = (f.elapsed || 0) % 60 * 6;
    const R = 128, C = 2 * Math.PI * R;
    const mm = String(Math.floor(shown / 60)).padStart(2, "0");
    const ss = String(shown % 60).padStart(2, "0");
    const linked = focusLinked();
    const linkName = linked ? (linked.title || linked.name) : "";
    const subText = ph === "break" ? "休息中" : ph === "running" ? "专注中" : ph === "paused" ? "已暂停" : "";
    const stats = focusStats();
    const modeName = isCountdown ? "番茄计时" : "正计时";

    $("#view").innerHTML = `
      <div class="fp-root" data-phase="${ph}">
        ${ph === "break" ? `<svg class="fp-ants" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <rect x="0.25" y="0.25" width="99.5" height="99.5" rx="10" ry="10" fill="none"
            stroke="#FFFFFF" stroke-width="0.5" stroke-dasharray="4,2.1"/></svg>` : ""}
        <div class="fp-main">
          <div class="fp-title">番茄专注</div>
          <div class="fp-tools">
            ${ph === "break" ? "" : ph === "waiting"
              ? `<button class="icon-btn" data-action="focus-add" title="新增专注记录">${icon("Ic.ProjectList.Add", 20)}</button>`
              : `<button class="icon-btn" data-action="focus-sound" title="背景音">${icon(pomoSoundIcon(), 20)}</button>`}
            <button class="icon-btn" data-action="focus-more" title="更多">${icon("Ic.ProjectList.More", 20)}</button>
          </div>
          <!-- AnimateGroupTitle：PomoTimer2|Timing，高 34、距顶 30、居中的外层胶囊 -->
          <div class="fp-switch">
            <button class="${isCountdown ? "on" : ""}" data-focus-mode="countdown">番茄计时</button>
            <button class="${!isCountdown ? "on" : ""}" data-focus-mode="stopwatch">正计时</button>
          </div>
          <div class="fp-stage">
            <!-- FocusTitlePanel：关联任务/「专注」，位于圆环上方居中，底距 40 -->
            <button class="fp-tasklink ${linked ? "" : "ph"}" data-action="focus-task">
              ${esc(linkName || "专注")}${icon("Ic.Common.DownArrow", 14)}
            </button>
            <div class="fp-clock">
              <button class="fp-adj" data-focus="shorter" title="缩短">${icon("Ic.Common.LeftArrow", 18)}</button>
              <div class="fp-ring" data-pct="${pct}" data-sweep="${sweep}">
                <svg width="260" height="260" viewBox="0 0 260 260">
                  ${isCountdown ? `
                  <circle class="fp-track" cx="130" cy="130" r="${R}" fill="none" stroke-width="4"/>
                  <circle class="fp-bar" cx="130" cy="130" r="${R}" fill="none" stroke-width="4"
                    stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - pct)).toFixed(2)}"
                    transform="rotate(-90 130 130)"/>` : `
                  <g class="fp-ticks">${focusTicks(260, sweep)}</g>`}
                </svg>
                <div class="fp-center">
                  <div class="fp-time">${mm}:${ss}</div>
                  <div class="fp-sub">${subText}</div>
                </div>
              </div>
              <button class="fp-adj" data-focus="longer" title="延长">${icon("Ic.Common.RightArrow", 18)}</button>
            </div>
            <div class="fp-btns">
              ${focusButtons().map((b) => `<button class="fp-btn ${b.fill ? "fill" : "line"} ${b.rest ? "rest" : ""}"
                data-focus-act="${b.k}">${b.t}</button>`).join("")}
            </div>
            <!-- FocusOptionButtons.AddTodayStatistic：紧跟在按钮下方（高18、上下距 16/30） -->
            <div class="fp-stat">${focusStatText()}</div>
          </div>
          <div class="fp-bottombar"></div>
        </div>

        <div class="fp-split"></div>

        <div class="fp-detail ${(ph === "waiting" || ph === "waitingBreak") ? "stats" : ""}">
          ${(ph === "waiting" || ph === "waitingBreak") ? "" : `
          <div class="fp-dtitle">
            <div class="fp-dtitle-l">
              <span>${modeName}</span>
            </div>
            <button class="icon-btn" data-action="focus-more" title="更多">${icon("Ic.ProjectList.More", 18)}</button>
          </div>

          <div class="fp-timeline">
            ${stats.todayLog.length ? stats.todayLog.map((x) => `
              <div class="fp-tl-item">
                <span class="fp-tl-dot" ${x.taskId ? `style="background:${S.listById((st.tasks.find((t) => t.id === x.taskId) || {}).listId || "").color}"` : ""}></span>
                <div class="fp-tl-body">
                  <div class="fp-tl-range">${x.start} – ${x.end}</div>
                  <div class="fp-tl-task">${esc((st.tasks.find((t) => t.id === x.taskId) || {}).title || "未关联任务")}</div>
                </div>
                <span class="fp-tl-min">${x.minutes} 分钟</span>
              </div>`).join("")
              : `<div class="fp-tl-empty">今天还没有专注记录</div>`}
          </div>

          <div class="fp-notelabel">专注备注</div>
          <textarea class="fp-note" placeholder="记录这次专注的目标或想法…" maxlength="500">${esc(f.note || "")}</textarea>`}

          ${focusRecHtml()}
        </div>
      </div>`;

    applyFocusSize();
    const bar = $(".fp-bar");
    if (bar) bar.dataset.len = C.toFixed(2);
    const note = $(".fp-note");
    if (note) {
      note.addEventListener("input", () => { st.focus.note = note.value; S.save(); });
    }
    const frecMore = $(".fp-recmore");
    if (frecMore) frecMore.onclick = () => {
      st.ui.focusRecLimit = (st.ui.focusRecLimit || 30) + 30;
      renderFocus();
    };
    if (fiOpen()) fiSync();
  }

  function startFocusTicker() {
    stopFocusTicker();
    focusTimer = setInterval(() => {
      const f = st.focus;
      const ph = focusPhase();
      if (!f.running) return;
      if (ph === "break") {
        f.breakRemain = (f.breakRemain == null ? (f.breakMin || 5) * 60 : f.breakRemain) - 1;
        if (f.breakRemain <= 0) {
          f.breakRemain = null;
          setFocusPhase("waiting");
          stopFocusTicker();
          playSound("chime.wav", 0.7);
          toast("休息结束，可以开始下一轮专注");
        }
      } else if ((f.mode || "countdown") === "countdown") {
        f.remain -= 1;
        if (f.remain <= 0) {
          f.remain = 0;
          f.todayCount += 1;
          f.totalMin += f.preset;
          f.pomoCount = (f.pomoCount || 0) + 1;
          f.lastPomoSec = f.preset * 60;
          focusLogAdd(f.preset, "countdown");
          setFocusPhase("waitingBreak");
          stopFocusTicker();
          playSound("chime.wav", 0.7);
          toast(`完成一个 ${f.preset} 分钟专注`);
          renderFocus();
          return;
        }
      } else {
        f.elapsed = (f.elapsed || 0) + 1;
        if (f.elapsed % 60 === 0) S.save();
      }
      updateFocusDigits();
      if (fiOpen()) fiSyncDigits();
    }, 1000);
  }

  function updateFocusDigits() {
    const f = st.focus;
    const ph = focusPhase();
    const isCountdown = (f.mode || "countdown") === "countdown";
    const total = f.preset * 60;
    const shown = ph === "break" ? Math.max(0, f.breakRemain || 0) : (isCountdown ? f.remain : (f.elapsed || 0));
    const pct = ph === "break" ? 1 - shown / ((f.breakMin || 5) * 60)
      : (isCountdown ? 1 - f.remain / total : 0);
    const bar = $(".fp-bar");
    if (bar) bar.style.strokeDashoffset = (Number(bar.dataset.len) * (1 - pct)).toFixed(2);
    
    const ring = $(".fp-ring");
    if (ring && !isCountdown) {
      const sweep = (f.elapsed || 0) % 60 * 6;
      ring.dataset.sweep = sweep;
      ring.querySelectorAll(".fp-tick").forEach((el, i) => el.classList.toggle("on", i * 3 < sweep));
    }
    const t = $(".fp-time");
    if (t) t.textContent = `${String(Math.floor(shown / 60)).padStart(2, "0")}:${String(shown % 60).padStart(2, "0")}`;
    focusBroadcast();
  }
  function stopFocusTicker() { if (focusTimer) { clearInterval(focusTimer); focusTimer = null; } }

  
  const H_DOW_FULL = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

  /* 某天全习惯聚合：need=需打卡数，pct=完成百分比 */
  function habitDayAgg(d) {
    let need = 0, done = 0;
    st.habits.forEach((h) => {
      if (h.archived) return;
      if (d < (h.createdAt || d).slice(0, 10)) return;
      need++;
      if ((h.log || []).includes(d)) done += 1;
      else if (h.type === "count") done += Math.min(1, ((h.logs && h.logs[d]) || 0) / (h.target || 1));
    });
    return { need, done, pct: need ? Math.min(100, Math.round((done / need) * 100)) : 0 };
  }

  /* 周筛选条的一天（60×60：周几 / 日期 / 24px 聚合圆） */
  function habitDayCol(d) {
    const t = S.today();
    const dt = new Date(d + "T00:00:00");
    const a = habitDayAgg(d);
    let ck;
    if (!a.need) {
      ck = `<span class="hb-ck" style="color:#1919190C">${icon("IcNoHabitNeedCheck", 24)}</span>`;
    } else if (a.pct >= 100) {
      ck = `<span class="hb-ck on">${svgCheck(12)}</span>`;
    } else {
      ck = `<span class="hb-ck pct"><span class="ring"></span><span class="arc" style="--p:${a.pct}"></span></span>`;
    }
    return `<div class="hb-daycol ${d === t ? "today" : ""} ${d === (st.ui.habitDate || t) ? "sel" : ""}" data-habitdate="${d}">
      <div class="inner">
        <div class="hb-dnum">${dt.getDate()}</div>
        ${ck}
      </div>
    </div>`;
  }

  /* 行内打卡圆（20×20） */
  function habitRowCircle(h, d) {
    const t = S.today();
    const checked = (h.log || []).includes(d);
    if (checked) return `<button class="hb-ck on" data-habitck="${h.id}|${d}" title="${d}">${svgCheck(10)}</button>`;
    if (d > t) return `<button class="hb-ck future" data-habitck="${h.id}|${d}" title="${d}"></button>`;
    if (h.type === "count") {
      const v = (h.logs && h.logs[d]) || 0;
      const p = Math.min(100, Math.round((v / (h.target || 1)) * 100));
      if (!p) return `<button class="hb-ck todo" data-habitck="${h.id}|${d}" title="${d}"></button>`;
      return `<button class="hb-ck pct" data-habitck="${h.id}|${d}" title="${d} · ${v}/${h.target || 1}${h.unit || ""}">
        <span class="ring"></span><span class="arc" style="--p:${p}"></span></button>`;
    }
    return `<button class="hb-ck todo" data-habitck="${h.id}|${d}" title="${d}"></button>`;
  }

  function habitStatsPair(h) {
    const s = S.habitStats(h);
    return `<div class="hb-stats">
      <span class="hb-stat" style="color:${s.totalCheck ? "#6C8EFB" : "#19191933"}" title="累计打卡">${icon("IcHabitTotalKeep", 12)}<b>${s.totalCheck}</b></span>
      <span class="hb-stat" style="color:${s.streak ? "#FF5F5E" : "#19191933"}" title="当前连续">${icon("IcHabitFire", 12)}<b>${s.streak}</b></span>
    </div>`;
  }

  function hbCardW() {
    const v = $("#view");
    const W = (v ? v.clientWidth : window.innerWidth) - 2;
    let total = 236;
    if ((st.settings.habitStyle === "card") && W > 28) {
      const n = W - 28;
      total = n >= 1400 ? n / 5 : n >= 1120 ? n / 4 : n >= 840 ? n / 3 : n / 2;
    }
    return Math.round(total - 16);
  }

  
  /* 默认分组「其他」的折叠状态只在内存里：HabitService.UpdateSection 对默认组只改静态模型，不落库 */
  let hbOtherOpen = true;
  
  const SECTION_OTHER_ORDER = 9223372036854775807;

  
  function habitGroups(list) {
    const out = [];
    S.sectionList().forEach((s) => {
      const items = S.sectionHabits(s.id, list);
      if (items.length) {
        out.push({ id: s.id, title: S.sectionDisplay(s), items, open: s.open !== false, other: false, sortOrder: s.sortOrder, header: true });
      }
    });
    const rest = S.sectionHabits(S.SECTION_OTHERS, list);
    if (!rest.length) return out;
    const def = { id: S.SECTION_OTHERS, title: "其他", items: rest, open: hbOtherOpen, other: true, sortOrder: SECTION_OTHER_ORDER, header: true };
    if (!out.length) return [{ ...def, open: true, header: false }];
    let idx = 0;
    out.forEach((g, i) => { if (g.sortOrder < SECTION_OTHER_ORDER) idx = i + 1; });
    out.splice(idx, 0, def);
    return out;
  }

  function habitSecHeader(g) {
    return `<div class="hb-sec${g.other ? " other" : ""}${g.open ? " open" : ""}" data-secid="${g.id}">
      <span class="hb-sec-drag" draggable="true" data-secdrag="${g.id}">${icon("DragBarIcon", 12)}</span>
      <span class="hb-sec-arrow" data-sectoggle="${g.id}">${icon("Ic.Common.DownArrow", 12)}</span>
      <span class="hb-sec-name" data-sectoggle="${g.id}" title="${esc(g.title)}">${esc(g.title)}</span>
      <span class="hb-sec-num">${g.items.length}</span>
      <span class="hb-sec-opt">
        <button class="hb-sec-btn" data-secadd="${g.id}" title="新建习惯">${icon("Ic.ProjectList.Add", 16)}</button>
        ${g.other ? "" : `<button class="hb-sec-btn" data-secmore="${g.id}" title="更多">${icon("Ic.ProjectList.More", 16)}</button>`}
      </span>
    </div>`;
  }

  function habitCards(items) {
    return `<div class="hb-wrap" style="--hb-card-w:${hbCardW()}px">${items.map((h) => `
      <div class="hb-card ${st.ui.selectedHabit === h.id ? "sel" : ""}" data-habitrow="${h.id}" data-hdrag="${h.id}" draggable="true">
        <div class="hb-icon" style="background:${hexA(h.color, 0.12)}">
          <span class="halo"></span>${h.icon || "✅"}
        </div>
        <div class="hb-main">
          <div class="hb-name">${esc(h.name)}</div>
          ${habitStatsPair(h)}
        </div>
        <div class="hb-checkin">${habitRowCircle(h, st.ui.habitDate || S.today())}</div>
      </div>`).join("")}</div>`;
  }

  function renderHabits() {
    const t = S.today();
    const days = Array.from({ length: 7 }, (_, i) => S.addDays(t, i - 6));
    const archMode = !!st.ui.habitArchive;
    const list = st.habits.filter((h) => (archMode ? h.archived : !h.archived));
    const cardMode = !st.ui.habitDisplayMode;
    /* 归档页不取分组（IsArchive 时 GetHabitSections 返回空表）：所有归档习惯一律落到默认组，
       没有分组头，直接平铺 */
    const groups = archMode
      ? [{ id: S.SECTION_OTHERS, title: "其他", open: true, other: true, header: false,
           items: [...list].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)) }]
      : habitGroups(list);

    $("#view").innerHTML = `
      <div class="habit-page">
        <div class="hb-head">
          <div class="hb-title" data-habitmenu="1"><b>${archMode ? "已归档" : "习惯"}</b>${icon("Ic.Common.DownArrow", 12)}</div>
          <div class="hb-tools">
            ${archMode ? "" : `<button class="icon-btn" data-habitlistmode="1" title="${cardMode ? "列表视图" : "卡片视图"}">
              ${icon(cardMode ? "Ic.Habit.UnorderedList" : "Ic.Habit.CardStyle", 20)}
            </button>
            <button class="icon-btn" data-action="add-habit" title="新建习惯">${icon("Ic.Habit.Add", 20)}</button>`}
            <button class="icon-btn" data-action="habit-more" title="更多">${icon("Ic.Habit.More", 20)}</button>
          </div>
        </div>
        ${archMode ? "" : `<div class="hb-days">${days.map(habitDayCol).join("")}</div>`}
        ${list.length ? `<div class="hb-list">${groups.map((g, i) => `
          <div class="hb-grp${g.open ? " open" : ""}${i === 0 ? " first" : ""}">
            ${g.header ? habitSecHeader(g) : ""}
            ${g.open ? habitCards(g.items) : ""}
          </div>`).join("")}</div>`
        : `<div class="hb-empty"><div class="art">🌱</div>
            <div class="t">${archMode ? "还没有已归档的习惯" : "来一起养成习惯吧"}</div>
            <div class="d">${archMode ? "你可以将暂时不再打卡的习惯归档到这儿" : "坚持让我们闪闪发光"}</div>
          </div>`}
      </div>`;
  }

  /* 折叠 / 展开分组（HabitListSectionItem.OnSectionClick → UpdateSection） */
  function toggleHabitSection(id) {
    if (id === S.SECTION_OTHERS) { hbOtherOpen = !hbOtherOpen; return renderHabits(); }
    const s = S.sectionById(id);
    if (!s) return;
    S.sectionSetOpen(id, !(s.open !== false));
    renderHabits();
  }

  function openSectionMenu(anchor, id) {
    const sec = S.sectionById(id);
    if (!sec) return;
    const p = popover(anchor, `<div class="menu">
      <button class="mi" data-smo="rename">${icon("Ic.TaskOM.Edit", 16)}重命名</button>
      <button class="mi danger" data-smo="delete">${icon("Ic.ProjectList.Delete", 16)}删除</button>
    </div>`);
    p.querySelector("[data-smo='rename']").onclick = () => { closePopover(); startSectionRename(id); };
    p.querySelector("[data-smo='delete']").onclick = () => {
      closePopover();
      const doDelete = () => {
        S.sectionDelete(id);
        renderHabits();
        toast("已删除");
      };
      /* HabitSectionDeleteInfo 只在组里有习惯时才确认 */
      if (S.sectionHabits(id).length) {
        confirmDialog(`删除 ${S.sectionDisplay(sec)}`, "此分组中所有习惯将移动至“其他”分组。确认删除吗？", "删除", doDelete);
      } else doDelete();
    };
  }

  /* 重命名：HabitListSectionItem.Rename → SetEditing(true) + 全选，回车保存 / Esc 取消 / 失焦保存
     EditBox Margin 8,0,20,0、字 12、高 24；下面 1px 主色线 Margin 20,0,20,2 */
  function startSectionRename(id) {
    const row = document.querySelector(`.hb-sec[data-secid="${id}"]`);
    const sec = S.sectionById(id);
    if (!row || !sec) return;
    row.classList.add("editing");
    row.innerHTML = `<span class="hb-sec-edit">
        <input class="hb-sec-input" maxlength="64" spellcheck="false" value="${esc(S.sectionDisplay(sec))}" />
        <i class="hb-sec-underline"></i>
        <span class="hb-sec-err" hidden>分组名称不能包含 \\ / " ： * ? &lt;&gt; 和 |</span>
      </span>`;
    const input = row.querySelector(".hb-sec-input");
    input.focus();
    input.select();
    let closed = false;
    const done = (save) => {
      if (closed) return;
      closed = true;
      const v = input.value.trim();
      
      if (save && v !== S.sectionDisplay(sec)) {
        const err = S.sectionCheckName(v, id);
        if (err) { closed = false; toast(err); input.focus(); input.select(); return; }
        S.sectionRename(id, v);
      }
      renderHabits();
    };
    input.onkeydown = (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); done(true); }
      else if (ev.key === "Escape") { ev.preventDefault(); done(false); }
    };
    const errBox = row.querySelector(".hb-sec-err");
    input.addEventListener("input", () => {
      const bad = /["#:*?<>|/\\]/.test(input.value.trim());
      errBox.hidden = !bad;
      if (bad) input.select();
    });
    input.onblur = () => done(true);
  }

  
  function habitSectionDrop(secId, targetId, after) {
    if (!secId || secId === S.SECTION_OTHERS || secId === targetId) return;
    const groups = habitGroups(st.habits.filter((h) => !h.archived)).filter((g) => g.id !== secId);
    const idx = groups.findIndex((g) => g.id === targetId);
    if (idx < 0) return;
    const tgt = groups[idx];
    /* 落到「其他」下面等于落到最后：C# 里 front=long.MaxValue 会溢出成负数，这里按语义夹住 */
    const pos = after && !tgt.other ? idx + 1 : idx;
    const front = pos > 0 ? groups[pos - 1].sortOrder : null;
    const next = pos < groups.length ? groups[pos].sortOrder : null;
    const order = S.sectionSortBetween(front, next);
    if (order != null) S.sectionSetOrder(secId, order);
    renderHabits();
  }

  /* 拖习惯卡片：落点分组 + 前后邻居算出新 SortOrder（HabitDao.SaveSortOrderAndSection） */
  function habitCardDrop(habitId, groupId, targetHabitId, after) {
    const h = st.habits.find((x) => x.id === habitId);
    if (!h) return;
    const section = groupId === S.SECTION_OTHERS ? null : groupId;
    const items = S.sectionHabits(section || S.SECTION_OTHERS).filter((x) => x.id !== habitId);
    let idx = targetHabitId ? items.findIndex((x) => x.id === targetHabitId) : items.length;
    if (idx < 0) idx = items.length;
    if (targetHabitId && after) idx += 1;
    const front = idx > 0 ? (items[idx - 1].sortOrder || 0) : null;
    const next = idx < items.length ? (items[idx].sortOrder || 0) : null;
    const order = S.sectionSortBetween(front, next);
    h.sectionId = section;
    if (order != null) h.sortOrder = order;
    S.save();
    renderHabits();
  }

  
  

  function habitStatSvg(key, size = 16) {
    const it = (window.HABIT_STAT_ICONS || {})[key];
    if (!it) return "";
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${it.c || "currentColor"}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${it.s}</svg>`;
  }

  
  function habitStatCards(h, s) {
    const real = h.type === "count";
    const best = !!st.ui.habitStreakBest;
    const unit = h.unit || "次";
    const card = (o) => `
      <div class="hd-card${o.r6 ? " hd-card-streak" : ""}"${o.click ? ' data-habitstreak="1" title="点击切换当前连续 / 最高连续"' : ""}>
        <div class="hd-ico">${habitStatSvg(o.icon)}</div>
        <div class="hd-lab">${o.label}${o.click ? `<span class="hd-swap">${icon("Ic.Common.ExpandUpdown", 14)}</span>` : ""}</div>
        <div class="hd-num"><b>${o.num}</b><span>${o.unit}</span></div>
      </div>`;
    return `<div class="hd-stats${real ? " hd-stats-3" : ""}">
      ${card({ icon: "MonthCheckCount", label: "月打卡", num: s.monthCheck, unit: "天" })}
      ${card({ icon: "TotalCheckCount", label: "总打卡", num: s.totalCheck, unit: "天" })}
      ${card({ icon: "MonthRatio", label: "月完成率", num: s.monthRate, unit: "%" })}
      ${card({ icon: "CurrentStreak", label: best ? "最高连续" : "当前连续", num: best ? s.best : s.streak, unit: "天", r6: true, click: true })}
      ${real ? card({ icon: "MonthCount", label: "月完成量", num: s.monthGoal, unit }) : ""}
      ${real ? card({ icon: "TotalCount", label: "总完成量", num: s.totalGoal, unit }) : ""}
    </div>`;
  }

  function habitMonthMatrix(ym) {
    const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
    const first = new Date(y, m - 1, 1);
    const startDow = (first.getDay() + 6) % 7; // 周一为首列
    const daysInMonth = new Date(y, m, 0).getDate();
    const rows = Math.ceil((startDow + daysInMonth) / 7);
    const cells = [];
    for (let i = 0; i < rows * 7; i++) cells.push(S.addDays(`${ym}-01`, i - startDow));
    return cells;
  }

  function renderHabitDetail() {
    const h = st.habits.find((x) => x.id === st.ui.selectedHabit);
    if (!h) return false;
    const d = $("#detail");
    d.hidden = false;
    $("#app").classList.add("detail-open");
    const s = S.habitStats(h);
    const ym = st.ui.habitMonth || S.today().slice(0, 7);
    const month = S.habitMonthly(h, ym);
    const cells = habitMonthMatrix(ym);
    const t = S.today();

    
    const goalV = Math.max(1, Number(h.target) || 1);
    const days = cells.filter((c) => c.slice(0, 7) === ym);
    const maxCheck = Math.max(0, ...days.map((c) => Number(month[c] || 0)));
    let axisMax = Math.max(Math.round(maxCheck), Math.round(goalV));
    let step = Math.max(Math.round(axisMax / 5), 1);
    axisMax = step * 5;
    if (axisMax < maxCheck) { step += 1; axisMax = step * 5; }
    const yLabels = [0, 1, 2, 3, 4, 5].map((i) => axisMax - step * i);

    d.innerHTML = `
      <div class="hd-head">
        <button class="icon-btn" data-action="close-habit" title="返回">${svgChevronLeft(16)}</button>
        <div class="hd-avatar" style="background:${hexA(h.color, 0.12)}">${h.icon || "✅"}</div>
        <div class="hd-titlebox">
          <div class="hd-name">${esc(h.name)}</div>
          ${h.archived ? `<div class="hd-archived">已归档</div>` : ""}
        </div>
        <button class="icon-btn" data-action="habit-more" title="更多">${icon("Ic.Habit.More", 20)}</button>
      </div>
      <div class="hd-body">
        ${habitStatCards(h, s)}

        <div class="hd-sec hd-month">
          <div class="hd-monthhead">
            <button class="icon-btn xs" data-habitmonth="-1">${svgChevronLeft(16)}</button>
            <span>${ym.slice(0, 4)} 年 ${Number(ym.slice(5, 7))} 月</span>
            <button class="icon-btn xs" data-habitmonth="1">${svgChevronRight(16)}</button>
          </div>
          <div class="hd-dowrow">${["一", "二", "三", "四", "五", "六", "日"].map((x) => `<span>${x}</span>`).join("")}</div>
          <div class="hd-grid">
            ${cells.map((c) => {
              const inMonth = c.slice(0, 7) === ym;
              const on = (h.log || []).includes(c);
              const v = month[c] || 0;
              const p = Math.min(100, Math.round((v / (h.target || 1)) * 100));
              let mark = "";
              if (on) mark = `<span class="c on">${svgCheck(12)}</span>`;
              else if (inMonth && c <= t) mark = `<span class="c todo"></span>`;
              else mark = `<span class="c none"></span>`;
              
              const clickable = inMonth && c <= t;
              return `<div class="hd-cell ${inMonth ? "" : "out"} ${c === t ? "today" : ""} ${clickable ? "hit" : ""}"
                ${clickable ? `data-hdday="${c}"` : ""}>
                <span class="dt">${inMonth ? Number(c.slice(8, 10)) : ""}</span>${mark}
              </div>`;
            }).join("")}
          </div>
        </div>

        <div class="hd-sec hd-chart">
          <div class="hd-charttitle"><b>每日完成量</b><span>（${esc(h.unit || "次")}）</span></div>
          <div class="hd-chartgrid" data-hdchart>
            <div class="hd-ylines">${yLabels.map((v) => `<div class="hd-yline"><span>${v}</span><i></i></div>`).join("")}</div>
            <div class="hd-scroll" data-hdscroll>
              <div class="hd-cols">
                <div class="hd-goalline" style="bottom:${28 + (goalV / step) * 24}px"></div>
                ${days.map((c) => {
                  const v = Number(month[c] || 0);
                  const n = Number(c.slice(8, 10));
                  return `<div class="hd-col" title="${c} · ${v} ${esc(h.unit || "次")}">
                    <i style="height:${(v / step) * 24}px;opacity:${v >= goalV ? 1 : 0.36}"></i>
                    ${c === t ? `<span>${n}</span>` : ""}
                  </div>`;
                }).join("")}
              </div>
            </div>
            <button class="hd-arrow left" data-hdnav="-1" title="向前">${svgChevronLeft(12)}</button>
            <button class="hd-arrow right" data-hdnav="1" title="向后">${svgChevronRight(12)}</button>
          </div>
        </div>

        <div class="hd-sec hd-log">
          <div class="hd-logtitle">${Number(ym.slice(5, 7))}月打卡日志</div>
          ${(() => {
            
            const rows = S.habitLogDays(h, ym);
            if (!rows.length) return `<div class="hd-logempty">这个月没有写打卡日志哦</div>`;
            return `<div class="hd-logs">${rows.map((d) => {
              const rec = S.habitRecordOf(h, d);
              const dt = new Date(d + "T00:00:00");
              const label = `${Number(d.slice(5, 7))}月${Number(d.slice(8, 10))}日 周${"日一二三四五六"[dt.getDay()]}`;
              return `<div class="hd-lg" data-hlgrow="${d}">
                <span class="hd-lgdot">${svgCheck(10)}</span>
                <i class="hd-lgline"></i>
                <div class="hd-lgb">
                  <div class="hd-lgtop">
                    <span class="hd-lgdate">${label}</span>
                    ${rec.score ? `<img class="hd-lgscore" src="assets/img/habit-record/score${rec.score / 10}_selected.svg" alt="" />` : ""}
                    <span class="hd-lgsp"></span>
                    <span class="hd-lgacts">
                      <button class="hd-lgbtn" data-hlogedit="${d}" title="编辑">${icon("Ic.TaskOM.Edit", 18)}</button>
                      <button class="hd-lgbtn" data-hlogdel="${d}" title="删除">${icon("Ic.Habit.Delete", 18)}</button>
                    </span>
                  </div>
                  <div class="hd-lgbody">
                    ${rec.content ? `<div class="hd-lgtext">${esc(rec.content)}</div>` : ""}
                    <div class="hd-lgexp" data-hlogexp="${d}" hidden><span>展开</span>${icon("Ic.Common.LeftArrow", 12)}</div>
                  </div>
                </div>
              </div>`;
            }).join("")}</div>`;
          })()}
        </div>
      </div>`;
    hdLogClamp();
    hdChartInit();
    return true;
  }

  function hdChartInit() {
    const grid = document.querySelector("[data-hdchart]");
    if (!grid) return;
    const sc = grid.querySelector("[data-hdscroll]");
    const left = grid.querySelector(".hd-arrow.left");
    const right = grid.querySelector(".hd-arrow.right");
    if (!sc || !left || !right) return;
    const sync = () => {
      const max = sc.scrollWidth - sc.clientWidth;
      left.classList.toggle("off", sc.scrollLeft <= 0);
      right.classList.toggle("off", sc.scrollLeft >= max - 0.5);
    };
    const t = S.today();
    if (t.slice(0, 7) === (st.ui.habitMonth || t.slice(0, 7))) {
      const day = Number(t.slice(8, 10));
      const want = day * 32 - sc.clientWidth + sc.clientWidth * 0.6;
      if (day * 32 > sc.clientWidth) sc.scrollLeft = Math.max(0, want);
    }
    grid.querySelectorAll("[data-hdnav]").forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        sc.scrollLeft += Number(b.dataset.hdnav) * sc.clientWidth * 0.6;
      };
    });
    sc.onscroll = sync;
    sync();
  }

  function hdLogClamp() {
    document.querySelectorAll(".hd-lgtext").forEach((el) => {
      const exp = el.parentElement.querySelector(".hd-lgexp");
      if (!exp) return;
      const over = el.scrollHeight > el.clientHeight + 1;
      exp.hidden = !over;
    });
  }

  
  /* 打卡成功后的连锁：RecordEnable（h.recordAfter）开着且当天没有日志 → 弹记录窗 */
  function habitAfterCheckIn(h, day, on) {
    if (!on || !h.recordAfter) return false;
    const rec = S.habitRecordOf(h, day);
    if (rec.content || rec.score) return false;
    openHabitLogEditor(h.id, day, { isNew: true });
    return true;
  }

  const HABIT_SCORE_IMG = (n, sel) => `assets/img/habit-record/score${n}_${sel ? "selected" : "unselected"}.svg`;
  function openHabitLogEditor(id, day, opts) {
    const h = st.habits.find((x) => x.id === id);
    if (!h) return null;
    const o = opts || {};
    const rec = S.habitRecordOf(h, day);
    const isNew = o.isNew != null ? !!o.isNew : !rec.content && !rec.score;
    const unCompleted = !!o.unCompleted;
    /* 新建时默认分：未完成 10，否则 50（EditHabitLogWindow 构造函数） */
    const st0 = { content: rec.content, score: rec.score || (isNew ? (unCompleted ? 10 : 50) : 0) };
    const dt = new Date(day + "T00:00:00");
    const dateTxt = `${dt.getFullYear()}年${Number(day.slice(5, 7))}月${Number(day.slice(8, 10))}日 周${"日一二三四五六"[dt.getDay()]}`;
    const hint = unCompleted ? "记录一下心得吧" : (h.type === "count" ? "目标达成！记录一下心得吧" : "打卡成功！记录一下心得吧");
    const icoRes = String(h.icon || "");
    const ico = /^txt[_]/i.test(icoRes)
      ? `<span class="hlg-ico" style="background:${h.color ? hexA(h.color, 1) : "var(--accent)"};color:#fff">${icoRes.split("_").pop()}</span>`
      : `<span class="hlg-ico"><img src="assets/img/habit-record/habit-check-in.svg" alt="" /></span>`;

    const mask = document.createElement("div");
    mask.className = "hlg-mask";
    mask.innerHTML = `<div class="hlg-win">
      <div class="hlg-head">${ico}<span class="hlg-title">${esc(h.name)}</span></div>
      <div class="hlg-date">${dateTxt}</div>
      <div class="hlg-scores">${[1, 2, 3, 4, 5].map((n) => `<span class="hlg-score" data-hlgscore="${n * 10}" title="">
        <img src="${HABIT_SCORE_IMG(n, st0.score === n * 10)}" alt="" /></span>`).join("")}</div>
      <div class="hlg-body">
        <textarea class="hlg-text" maxlength="1024" spellcheck="false"></textarea>
        <span class="hlg-ph">${hint}</span>
        <span class="hlg-count"></span>
      </div>
      <div class="hlg-foot">
        ${isNew ? `<span class="hlg-noshow" data-hlgnoshow>不再显示</span>` : ""}
        <span class="hlg-btns">
          <button class="hlg-btn hlg-ok" data-hlgok>确定</button>
          <button class="hlg-btn hlg-cancel" data-hlgcancel>取消</button>
        </span>
      </div>
    </div>`;
    document.body.appendChild(mask);
    const ta = mask.querySelector(".hlg-text");
    const cnt = mask.querySelector(".hlg-count");
    const ph = mask.querySelector(".hlg-ph");
    const paint = () => {
      cnt.textContent = `${ta.value.length}/1024`;
      ph.hidden = ta.value.length > 0;
      ta.style.background = "";
    };
    ta.value = st0.content;
    paint();
    let score = st0.score;
    mask.querySelectorAll("[data-hlgscore]").forEach((b) => b.onclick = () => {
      const v = Number(b.dataset.hlgscore);
      score = score === v ? 0 : v;   /* 再点同一档归 0（OnScoreClick） */
      mask.querySelectorAll("[data-hlgscore] img").forEach((img, i) => {
        img.src = HABIT_SCORE_IMG(i + 1, score === (i + 1) * 10);
      });
    });
    ta.addEventListener("input", paint);
    const close = () => { mask.remove(); document.removeEventListener("keydown", onKey, true); };
    const save = () => {
      /* 正文与心情都空 → 删记录（OnSaveClick 的 else 分支） */
      S.habitSetRecord(h.id, day, { content: ta.value, score });
      close(); render();
    };
    const askDiscard = () => {
      if (!ta.value.trim()) { close(); return; }
      if (confirmDialog) {
        confirmDialog("确认放弃更改？", "放弃更改后，当前日志内容将不会保存，是否确认放弃？", "放弃", close, "继续编辑");
      } else close();
    };
    const onKey = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); askDiscard(); }
      else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.stopPropagation(); e.preventDefault(); save(); }
    };
    document.addEventListener("keydown", onKey, true);
    mask.querySelector("[data-hlgok]").onclick = save;
    mask.querySelector("[data-hlgcancel]").onclick = askDiscard;
    const ns = mask.querySelector("[data-hlgnoshow]");
    /* 「不再显示」= HabitDao.HabitUnableRecord：关掉该习惯的「打卡后记录日志」 */
    if (ns) ns.onclick = () => {
      h.recordAfter = false; S.save(); close(); render();
      toast("已为你关闭“打卡后记录日志”功能，如需启用此功能，可在习惯编辑中再次开启。");
    };
    setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 0);
    return mask;
  }

  
  function openKanbanMore(anchorEl) {
    const el = anchorEl || document.querySelector("[data-action='kanban-more']");
    if (!el) return;
    const p = popover(el, `
      <div class="menu">
        <button class="mi" data-kbm="display">看板显示设置</button>
        <button class="mi" data-kbm="activity">项目动态</button>
        <div class="sep"></div>
        <button class="mi" data-kbm="list">切换为列表视图</button>
      </div>`, { alignRight: true });
    p.querySelectorAll("[data-kbm]").forEach((b) => b.onclick = () => {
      closePopover();
      const k = b.dataset.kbm;
      if (k === "list") { st.ui.kanbanMode = "list"; S.save(); return navigate("kanban"); }
      if (k === "display") return openKanbanDisplay();
      toast("项目动态需要登录账号");
    });
  }

  
  function openKanbanDisplay() {
    const S_ = st.settings;
    const m = openModal(`
      <div class="kbds">
        <div class="kbds-title">显示设置</div>
        <div class="kbds-card">
          <div class="kbds-row" style="height:36px"><span>显示依据日期</span>
            <select class="mini-select" data-kbdate>
              <option value="0" ${S_.showCountdown ? "" : "selected"}>任务时间</option>
              <option value="1" ${S_.showCountdown ? "selected" : ""}>倒数日</option>
            </select>
          </div>
        </div>
        <div class="kbds-card">
          <div class="kbds-row" style="height:40px"><span>看板尺寸</span>
            <select class="mini-select" data-kbsize>
              <option value="0" ${S_.kbSize === 0 ? "selected" : ""}>小</option>
              <option value="1" ${(S_.kbSize ?? 1) === 1 ? "selected" : ""}>中</option>
              <option value="2" ${S_.kbSize === 2 ? "selected" : ""}>大</option>
            </select>
          </div>
        </div>
        <div class="kbds-card">
          <div class="kbds-row" style="height:40px"><span>显示输入框</span>
            <input type="checkbox" class="sw" data-kbadd ${S_.kbShowAdd ? "checked" : ""} />
          </div>
          <div class="kbds-row" style="height:40px"><span>显示子任务</span>
            <input type="checkbox" class="sw" data-kbsub ${S_.showSubtasks ? "checked" : ""} />
          </div>
        </div>
      </div>`, { cls: "kbds-modal" });
    
    const apply = () => {
      S_.showCountdown = m.body.querySelector("[data-kbdate]").value === "1";
      S_.kbSize = Number(m.body.querySelector("[data-kbsize]").value);
      S_.kbShowAdd = m.body.querySelector("[data-kbadd]").checked;
      S_.showSubtasks = m.body.querySelector("[data-kbsub]").checked;
      S.save();
      renderKanban();
    };
    m.body.querySelectorAll("[data-kbdate],[data-kbsize],[data-kbadd],[data-kbsub]")
      .forEach((el) => { el.onchange = apply; });
  }

  
  function openMatrixTask(prio) {
    const m = openModal(`
      <div class="form-row"><label>任务</label><input class="mini-input wide" data-mxname placeholder="要做什么？" /></div>
      <div class="form-row"><label>象限</label>
        <select class="mini-select" data-mxquad>
          ${QUADS.map((q) => `<option value="${q.p}" ${q.p === prio ? "selected" : ""}>${esc(quadName(q))}</option>`).join("")}
        </select>
      </div>`, {
      title: "新增任务",
      footer: `<button class="btn-ghost" data-mxcancel>取消</button><button class="btn-primary" data-mxsave>添加</button>`,
    });
    m.body.querySelector("[data-mxname]").focus();
    m.foot.querySelector("[data-mxcancel]").onclick = () => m.close();
    m.foot.querySelector("[data-mxsave]").onclick = () => {
      const title = m.body.querySelector("[data-mxname]").value.trim();
      if (!title) { toast("请输入任务标题"); return; }
      S.addTask({ title, priority: +m.body.querySelector("[data-mxquad]").value, due: S.today(),
        listId: st.lists[0] ? st.lists[0].id : "inbox" });
      m.close(); render();
    };
  }

  /* 四象限「更多」（MatrixContainer.OnMoreClick:832-900）
     多视图时才有「编辑」；其余固定三项：管理视图 / 显示·隐藏已完成 / 使用说明。 */
  function openMatrixMore(anchorEl) {
    const el = anchorEl || document.querySelector("[data-action='matrix-more']");
    if (!el) return;
    const multi = st.matrix.profiles.length > 1;
    const done = !!st.ui.matrixShowDone;
    const p = popover(el, `<div class="menu">
      ${multi ? `<button class="mi" data-mxm="edit">${icon("Ic.TaskOM.Edit", 16)}编辑</button>` : ""}
      <button class="mi" data-mxm="manage">${icon("Ic.TaskOM.ManageGroup", 16)}管理视图</button>
      <button class="mi" data-mxm="showComplete">${icon(done ? "Ic.TaskOM.HideCompleted" : "Ic.TaskOM.ShowCompleted", 16)}${done ? "隐藏已完成" : "显示已完成"}</button>
      <button class="mi" data-mxm="guide">${icon("Ic.Matrix.UserGuide", 16)}使用说明</button>
    </div>`, { cls: "matrixmore", alignRight: true });
    p.querySelectorAll("[data-mxm]").forEach((b) => b.onclick = () => {
      const k = b.dataset.mxm;
      if (k === "showComplete") {
        st.ui.matrixShowDone = !st.ui.matrixShowDone;
        S.save(); closePopover(); render();
        return toast(st.ui.matrixShowDone ? "显示已完成任务" : "隐藏已完成任务");
      }
      closePopover();
      if (k === "edit") { openMatrixViewEdit(st.matrix.activeId); return; }
      if (k === "manage") { openMatrixViews(); return; }
      openMatrixGuide();
    });
  }

  /* OkCancelWindowsStyle 的内容区：圆角 16、1px DarkBorderColor、无系统标题栏 */
  function openMatrixWin(cls, w, minH, html) {
    const wrap = document.createElement("div");
    wrap.className = "modal-overlay mxw-overlay";
    wrap.innerHTML = `<div class="mxw ${cls}" style="width:${w}px${minH ? `;min-height:${minH}px` : ""}">${html}</div>`;
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.addEventListener("mousedown", (e) => { if (e.target === wrap) close(); });
    return { el: wrap, win: wrap.firstElementChild, close };
  }

  
  function openMatrixViews() {
    const w = openMatrixWin("mxw-mgr", 460, 332, "");
    let dragId = null;
    const paint = () => {
      const ps = st.matrix.profiles;
      w.win.innerHTML = `<div class="mxw-head">管理视图</div>
        <div class="mxw-body">
          <div class="mxw-list">
            ${ps.map((p) => `<div class="mxw-row" data-mxrow="${p.id}" ${ps.length > 1 ? 'draggable="true"' : ""}>
              <span class="mxw-drag">${icon("Ic.Common.Drag", 16)}</span>
              <div class="mxw-hit"><span class="mxw-name">${esc(p.name || "四象限")}</span></div>
              <button class="mxw-del" data-mxdel="${p.id}" title="删除">${icon("Ic.ProjectList.Delete", 16)}</button>
              <span class="mxw-line"></span>
            </div>`).join("") || ""}
          </div>
          <button class="mxw-add" data-mxadd>${icon("Ic.ProjectList.Add", 20)}<span>添加视图</span></button>
        </div>
        <button class="mxw-close" data-mxclose>${icon("Ic.Common.Close", 16)}</button>`;
      bind();
    };
    const bind = () => {
      w.win.querySelector("[data-mxclose]").onclick = w.close;
      w.win.querySelector("[data-mxadd]").onclick = () => {
        w.close();
        openMatrixViewEdit(null);
      };
      w.win.querySelectorAll("[data-mxdel]").forEach((b) => b.onclick = (e) => {
        e.stopPropagation();
        const id = b.dataset.mxdel;
        if (st.matrix.profiles.length <= 1) return;
        confirmDialog("删除视图", "确认删除视图？", "删除", () => {
          st.matrix.profiles = st.matrix.profiles.filter((p) => p.id !== id);
          if (!st.matrix.profiles.some((p) => p.id === st.matrix.activeId)) {
            st.matrix.activeId = st.matrix.profiles[0].id;
          }
          S.save(); paint(); render();
        });
      });
      w.win.querySelectorAll("[data-mxrow]").forEach((row) => {
        const hit = row.querySelector(".mxw-hit");
        if (hit) hit.onclick = () => { w.close(); openMatrixViewEdit(row.dataset.mxrow); };
        row.addEventListener("dragstart", (e) => {
          dragId = row.dataset.mxrow;
          row.classList.add("dragging");
          e.dataTransfer.effectAllowed = "move";
        });
        row.addEventListener("dragend", () => { row.classList.remove("dragging"); dragId = null; clearOver(); });
        row.addEventListener("dragover", (e) => {
          if (!dragId || dragId === row.dataset.mxrow) return;
          e.preventDefault();
          clearOver();
          const r = row.getBoundingClientRect();
          row.classList.add(e.clientY < r.top + r.height / 2 ? "over-top" : "over-bottom");
        });
        row.addEventListener("drop", (e) => {
          if (!dragId || dragId === row.dataset.mxrow) return;
          e.preventDefault();
          const arr = st.matrix.profiles;
          const from = arr.findIndex((p) => p.id === dragId);
          let to = arr.findIndex((p) => p.id === row.dataset.mxrow);
          const r = row.getBoundingClientRect();
          if (from < 0 || to < 0) return;
          const item = arr.splice(from, 1)[0];
          if (from < to) to -= 1;
          if (e.clientY >= r.top + r.height / 2) to += 1;
          arr.splice(to, 0, item);
          S.save(); dragId = null; paint(); render();
        });
      });
      const clearOver = () => w.win.querySelectorAll(".mxw-row")
        .forEach((n) => n.classList.remove("over-top", "over-bottom"));
      w.win._clearOver = clearOver;
    };
    paint();
  }

  
  function openMatrixViewEdit(pid, draftName, draftQuads) {
    const isAdd = !pid;
    const prof = isAdd ? null : st.matrix.profiles.find((p) => p.id === pid);
    let quads = JSON.parse(JSON.stringify(draftQuads || (prof ? prof.quads : S.defaultMatrixQuads())));
    const w = openMatrixWin("mxw-edit", 578, 466, "");
    const multi = st.matrix.profiles.length > 1;
    const initName = draftName != null ? draftName : (prof && prof.name) || "";
    w.win.innerHTML = `<div class="mxw-head">${isAdd ? "添加视图" : "编辑视图"}</div>
      <div class="mxw-content">
        <div class="mxw-namebox"><input class="mxw-input" maxlength="64" placeholder="视图名称" value="${esc(initName)}" /></div>
        <div class="mxw-quads">${quads.map((q) => `
          <button class="mxw-qrow" data-mxq="${q.level}">
            <span class="mxw-qico" style="color:${(QUADS.find((x) => x.level === q.level) || {}).color}">${icon("MatrixIconQuadrant" + q.level, 16)}</span>
            <span class="mxw-qmain">
              <span class="mxw-qtitle">${esc(q.name || (QUADS.find((x) => x.level === q.level) || {}).title)}</span>
              <span class="mxw-qsum">${esc(matrixRuleSummary(q.rule))}</span>
            </span>
            <span class="mxw-qarrow">${icon("Ic.Common.RightArrow", 14)}</span>
          </button>`).join("")}
        </div>
        <div class="mxw-foot">
          ${multi && !isAdd ? `<span class="mxw-delview" data-mxdelview>删除视图</span>` : ""}
          <div class="mxw-footbtns">
            <button class="mxw-btn primary" data-mxsave>保存</button>
            <button class="mxw-btn" data-mxcancel>取消</button>
          </div>
        </div>
      </div>
      <button class="mxw-close" data-mxclose>${icon("Ic.Common.Close", 16)}</button>`;
    const nameIn = w.win.querySelector(".mxw-input");
    const saveBtn = w.win.querySelector("[data-mxsave]");
    const refreshSave = () => {
      const ok = !!nameIn.value.trim();
      saveBtn.disabled = !ok;
      saveBtn.style.opacity = ok ? "1" : "0.45";
    };
    refreshSave();
    nameIn.oninput = refreshSave;
    setTimeout(() => { nameIn.focus(); nameIn.setSelectionRange(nameIn.value.length, nameIn.value.length); }, 30);
    w.win.querySelector("[data-mxclose]").onclick = w.close;
    w.win.querySelector("[data-mxcancel]").onclick = w.close;
    w.win.querySelectorAll("[data-mxq]").forEach((b) => b.onclick = () => {
      const curName = nameIn.value;
      const pidNow = prof ? prof.id : st.matrix.profiles[0].id;
      w.close();
      openQuadrantEdit(isAdd ? pidNow : prof.id, +b.dataset.mxq, (updated) => {
        const i = quads.findIndex((q) => q.level === updated.level);
        if (i >= 0) quads[i] = updated; else quads.push(updated);
        openMatrixViewEdit(isAdd ? null : pid, curName, quads);
      }, quads);
    });
    const delView = w.win.querySelector("[data-mxdelview]");
    if (delView) delView.onclick = () => {
      if (st.matrix.profiles.length <= 1) return;
      confirmDialog("删除视图", "确认删除视图？", "删除", () => {
        st.matrix.profiles = st.matrix.profiles.filter((p) => p.id !== prof.id);
        if (!st.matrix.profiles.some((p) => p.id === st.matrix.activeId)) {
          st.matrix.activeId = st.matrix.profiles[0].id;
        }
        S.save(); w.close(); render();
      });
    };
    const save = () => {
      const n = nameIn.value.trim();
      if (!n) return;
      if (isAdd) {
        const np = { id: S.uid("mx"), name: n, quads: JSON.parse(JSON.stringify(quads)) };
        st.matrix.profiles.push(np);
        st.matrix.activeId = np.id;
      } else {
        prof.name = n;
        prof.quads = JSON.parse(JSON.stringify(quads));
      }
      S.save(); w.close(); render();
    };
    saveBtn.onclick = save;
    w.win.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); save(); }
      else if (e.key === "Escape") { e.preventDefault(); w.close(); }
    });
  }

  
  function openQuadrantEdit(pid, level, onSave, draftQuads) {
    const prof = st.matrix.profiles.find((p) => p.id === pid) || st.matrix.profiles[0];
    const src = (draftQuads || prof.quads).find((q) => q.level === level) || { level, name: "", rule: {} };
    let rule = JSON.parse(JSON.stringify(src.rule || {}));
    let curName = src.name || "";
    const def = QUADS.find((x) => x.level === level) || QUADS[0];
    const w = openMatrixWin("mxw-quad", 578, 466, "");
    const blank = { lists: [], tags: [], dates: [], prios: [], assignees: [], types: [] };
    const rn = () => ({ ...blank, ...rule });
    const textOf = (k) => {
      const n = rn();
      if (k === "lists") return n.lists.length ? (n.lists.length === 1 ? (S.listById(n.lists[0]) || {}).name : `${n.lists.length} 个清单`) : "所有";
      if (k === "tags") return n.tags.length ? n.tags.join("、") : "所有";
      if (k === "dates") return n.dates.length ? n.dates.map((x) => (FD_DATE_OPTS.find((o) => o[0] === x) || [, x])[1]).join("、") : "所有";
      if (k === "prios") return n.prios.length ? n.prios.map((p) => ({ 2: "高", 1: "中", 3: "低", 0: "无" }[p] || "")).filter(Boolean).join("、") : "所有";
      if (k === "assignees") return n.assignees.length ? "未指派" : "所有";
      if (k === "types") return n.types.length ? n.types.map((x) => (x === "note" ? "笔记" : "任务")).join("、") : "所有";
      return "所有";
    };
    const emojiOf = (s) => {
      const m = (s || "").match(/^(\p{Extended_Pictographic}\uFE0F?)/u);
      return m ? m[1] : "";
    };
    const paint = () => {
      w.win.innerHTML = `<div class="mxw-head">编辑象限</div>
        <div class="mxw-qname">
          <button class="mxw-emoji" data-mxemoji>${emojiOf(curName) ? `<span class="mxw-emj">${emojiOf(curName)}</span>` : icon("Ic.TaskDetail.Emoji", 24)}</button>
          <input class="mxw-input" maxlength="64" placeholder="名称" value="${esc(curName)}" />
        </div>
        <div class="mxw-qrule">
          ${["lists", "tags", "dates"].map((k) => `<button class="mxw-frow" data-mxfrow="${k}">
            <span class="mxw-flabel">${{ lists: "清单", tags: "标签", dates: "日期" }[k]}</span>
            <span class="mxw-fval">${esc(textOf(k))}</span>
            <span class="mxw-farrow">${icon("Ic.Common.DownArrow", 12)}</span>
          </button>`).join("")}
          <button class="mxw-frow" data-mxfrow="prios">
            <span class="mxw-flabel">优先级</span>
            <span class="mxw-fval">${esc(textOf("prios"))}</span>
            <span class="mxw-farrow">${icon("Ic.Common.DownArrow", 12)}</span>
          </button>
          <button class="mxw-frow" data-mxfrow="assignees">
            <span class="mxw-flabel">指派人</span>
            <span class="mxw-fval">${esc(textOf("assignees"))}</span>
            <span class="mxw-farrow">${icon("Ic.Common.DownArrow", 12)}</span>
          </button>
          <button class="mxw-frow" data-mxfrow="types">
            <span class="mxw-flabel">任务类型</span>
            <span class="mxw-fval">${esc(textOf("types"))}</span>
            <span class="mxw-farrow">${icon("Ic.Common.DownArrow", 12)}</span>
          </button>
        </div>
        <div class="mxw-qfoot">
          <span class="mxw-reset" data-mxreset>恢复默认</span>
          <div class="mxw-footbtns">
            <button class="mxw-btn primary" data-mxqsave>保存</button>
            <button class="mxw-btn" data-mxqcancel>取消</button>
          </div>
        </div>
        <button class="mxw-close" data-mxclose>${icon("Ic.Common.Close", 16)}</button>`;
      bind();
    };
    const bind = () => {
      const nameIn = w.win.querySelector(".mxw-input");
      nameIn.oninput = () => { curName = nameIn.value; };
      
      w.win.querySelector("[data-mxemoji]").onclick = (ev) => {
        openTagEmojiPicker(ev.currentTarget, (em) => {
          const rest = curName.replace(/^(\p{Extended_Pictographic}\uFE0F?\s*)/u, "");
          curName = em ? em + rest : rest;
          paint();
          const inp = w.win.querySelector(".mxw-input");
          if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
        });
      };
      w.win.querySelector("[data-mxclose]").onclick = w.close;
      w.win.querySelector("[data-mxqcancel]").onclick = w.close;
      w.win.querySelector("[data-mxreset]").onclick = () => {
        const d = S.defaultMatrixQuads().find((q) => q.level === level);
        rule = JSON.parse(JSON.stringify(d.rule));
        paint();
      };
      w.win.querySelector("[data-mxqsave]").onclick = () => {
        const updated = { level, name: curName.trim(), rule: JSON.parse(JSON.stringify(rn())) };
        if (onSave) { w.close(); onSave(updated); return; }
        prof.quads = prof.quads.map((q) => (q.level === level ? updated : q));
        S.save(); w.close(); render();
      };
      w.win.querySelectorAll("[data-mxfrow]").forEach((b) => b.onclick = () => {
        openQuadrantRulePicker(b, b.dataset.mxfrow, rn(), (next) => { rule = next; paint(); });
      });
      w.win.addEventListener("keydown", (e) => {
        if (e.key === "Escape") { e.preventDefault(); w.close(); }
      });
    };
    paint();
  }

  const QUAD_PICK = {
    lists: () => visibleLists().map((l) => [l.id, l.name]),
    tags: () => st.tags.map((t) => [t.name, t.name]),
    dates: () => FD_DATE_OPTS.map(([v, t]) => [v, t]),
    prios: () => [[2, "高"], [1, "中"], [3, "低"], [0, "无"]],
    assignees: () => [["none", "未指派"]],
    types: () => [["task", "任务"], ["note", "笔记"]],
  };
  function openQuadrantRulePicker(anchor, key, rule, apply) {
    const opts = QUAD_PICK[key]();
    const p = popover(anchor, `<div class="menu fdmenu">
      <div class="phead">选择${{ lists: "清单", tags: "标签", dates: "日期", prios: "优先级", assignees: "指派人", types: "任务类型" }[key]}</div>
      ${opts.map(([v, t]) => `<button class="mi" data-qpv="${esc(v)}">
        <span class="mi-check">${(rule[key] || []).map(String).includes(String(v)) ? icon("Ic.Common.Completed", 14) : ""}</span>${esc(t)}</button>`).join("")}
    </div>`, { alignRight: true });
    p.querySelectorAll("[data-qpv]").forEach((b) => b.onclick = () => {
      const raw = b.dataset.qpv;
      const v = key === "prios" ? +raw : raw;
      const arr = (rule[key] || []).slice();
      const i = arr.findIndex((x) => String(x) === String(v));
      if (i >= 0) arr.splice(i, 1); else arr.push(v);
      rule[key] = arr;
      closePopover(); apply(rule);
    });
  }

  /* 使用说明（MatrixContainer guide） */
  function openMatrixGuide() {
    toast("拖动任务可在四个象限间切换优先级；点击标题旁的箭头可切换视图。");
  }

  
  function openFocusRecordDialog() {
    const tasks = st.tasks.filter((t) => !t.completed && !t.deleted).slice(0, 40);
    const m = openModal(`
      <div class="form-row"><label>专注任务</label>
        <select class="mini-select wide" data-frtask>
          <option value="">不关联任务</option>
          ${tasks.map((t) => `<option value="${t.id}">${esc(t.title)}</option>`).join("")}
        </select>
      </div>
      <div class="form-row"><label>开始时间</label><input class="mini-input" type="datetime-local" data-frstart /></div>
      <div class="form-row"><label>结束时间</label><input class="mini-input" type="datetime-local" data-frend /></div>
      <div class="form-note">补记的专注会计入今日统计。</div>`, {
      title: "新增专注记录",
      footer: `<button class="btn-ghost" data-frcancel>取消</button><button class="btn-primary" data-frsave>保存</button>`,
    });
    const now = new Date();
    const fmt = (d) => `${d.getFullYear()}-${S.pad(d.getMonth() + 1)}-${S.pad(d.getDate())}T${S.pad(d.getHours())}:${S.pad(d.getMinutes())}`;
    m.body.querySelector("[data-frend]").value = fmt(now);
    m.body.querySelector("[data-frstart]").value = fmt(new Date(now.getTime() - 25 * 60000));
    m.foot.querySelector("[data-frcancel]").onclick = () => m.close();
    m.foot.querySelector("[data-frsave]").onclick = () => {
      const a = m.body.querySelector("[data-frstart]").value;
      const b = m.body.querySelector("[data-frend]").value;
      if (!a || !b) { toast("请填写起止时间"); return; }
      const mins = Math.round((new Date(b) - new Date(a)) / 60000);
      if (mins <= 0) { toast("结束时间要晚于开始时间"); return; }
      const f = st.focus;
      f.log = f.log || [];
      f.log.unshift({
        id: S.uid("fo"), date: b.slice(0, 10), start: a.slice(11, 16), end: b.slice(11, 16),
        minutes: mins, taskId: m.body.querySelector("[data-frtask]").value || null, note: "", mode: "countdown",
      });
      if (b.slice(0, 10) === S.today()) { f.todayCount += 1; f.totalMin += mins; }
      S.save(); m.close(); render();
    };
  }

  
  function openPomoSettings() {
    const p = st.settings.pomo || { pomo: 25, short: 5, long: 15, every: 4, autoNext: false, autoBreak: false, autoTimes: 0 };
    const numRow = (label, key, unit, val, min, max) => `
      <div class="set-grid-row"><span>${label}</span>
        <div class="set-num"><input type="number" min="${min}" max="${max}" value="${val}" data-pomo="${key}" /><i>${unit}</i></div>
      </div>`;
    const m = openModal(`
      <div class="pomo-sec">
        <div class="pomo-sectitle">计时选项</div>
        <div class="pomo-card">
          ${numRow("番茄时长", "pomo", "分钟", p.pomo, 1, 180)}
          ${numRow("短休息时长", "short", "分钟", p.short, 1, 60)}
          ${numRow("长休息时长", "long", "分钟", p.long, 1, 120)}
          ${numRow("长休息间隔番茄数", "every", "个", p.every, 1, 12)}
        </div>
      </div>
      <div class="pomo-sec">
        <div class="pomo-sectitle">自动选项</div>
        <div class="pomo-card">
          <div class="set-grid-row"><span>自动开始下个番茄</span>
            <div class="switch ${p.autoNext ? "on" : ""}" data-pomotoggle="autoNext"></div></div>
          <div class="set-grid-row"><span>自动休息</span>
            <div class="switch ${p.autoBreak ? "on" : ""}" data-pomotoggle="autoBreak"></div></div>
          ${numRow("自动番茄专注次数", "autoTimes", "次", p.autoTimes, 0, 20)}
        </div>
      </div>`, {
      title: "专注设置", cls: "pomo-setmodal",
      footer: `<button class="btn-ghost" data-pomocancel>取消</button><button class="btn-primary" data-pomosave>保存</button>`,
    });
    const state = { ...p };
    m.body.querySelectorAll("[data-pomo]").forEach((inp) => inp.oninput = () => {
      state[inp.dataset.pomo] = Math.max(0, Number(inp.value) || 0);
    });
    m.body.querySelectorAll("[data-pomotoggle]").forEach((sw) => sw.onclick = () => {
      const k = sw.dataset.pomotoggle;
      state[k] = !state[k];
      sw.classList.toggle("on", state[k]);
    });
    m.foot.querySelector("[data-pomocancel]").onclick = () => m.close();
    m.foot.querySelector("[data-pomosave]").onclick = () => {
      st.settings.pomo = state;
      st.focus.preset = state.pomo || 25;
      st.focus.breakMin = state.short || 5;
      if (!st.focus.running) st.focus.remain = st.focus.preset * 60;
      S.save(); m.close(); render();
    };
  }

  
  const POMO_SOUNDS = [
    { k: "none", n: "无声音", ic: "Ic.Focus.Mute" },
    { k: "Clock", n: "时钟", ic: "Ic.Focus.Clock" },
    { k: "Stove", n: "篝火", ic: "Ic.Focus.Stove" },
    { k: "Boiling", n: "煮沸", ic: "Ic.Focus.Boiling" },
    { k: "TempleBlock", n: "木鱼", ic: "Ic.Focus.TempleBlock" },
    { k: "Storm", n: "雷雨", ic: "Ic.Focus.Storm" },
    { k: "Rain", n: "雨天", ic: "Ic.Focus.Rain" },
    { k: "Cafe", n: "咖啡馆", ic: "Ic.Focus.Cafe" },
    { k: "MusicBox", n: "音乐盒", ic: "Ic.Focus.MusicBox" },
    { k: "Morning", n: "晨间", ic: "Ic.Focus.Morning" },
    { k: "Summer", n: "夏日", ic: "Ic.Focus.SummerDay" },
    { k: "Chirp", n: "夏夜", ic: "Ic.Focus.Chirp" },
    { k: "Forest", n: "森林", ic: "Ic.Focus.Forest" },
    { k: "Stream", n: "溪流", ic: "Ic.Focus.Stream" },
    { k: "DeepSea", n: "深海", ic: "Ic.Focus.DeepSea" },
    { k: "Wave", n: "海浪", ic: "Ic.Focus.Wave" },
    { k: "Desert", n: "沙漠", ic: "Ic.Focus.DesertSound" },
    { k: "StreetTraffic", n: "车流", ic: "Ic.Focus.StreetTraffic" },
  ];

  const PomoAudio = (() => {
    let ctx = null, master = null, live = [], timers = [], trialTimer = null, isTrial = false;
    const volGain = () => {
      const v = Number(st.settings.pomoVolume);
      
      return v > 0 ? (0.7 + (v / 100) * 0.3) * 0.5 : 0;
    };
    const kill = () => {
      timers.forEach((t) => clearInterval(t));
      timers = [];
      live.forEach((n) => {
        try { n.stop(); } catch (e) { /* 已停 */ }
        try { n.disconnect(); } catch (e) { /* 已断 */ }
      });
      live = [];
    };
    const every = (ms, fn) => { const id = setInterval(fn, ms); timers.push(id); return id; };
    const boot = () => {
      kill();
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) {
        ctx = new AC();
        master = ctx.createGain();
        master.connect(ctx.destination);
      }
      if (ctx.state === "suspended") ctx.resume();
      master.gain.value = volGain();
      return ctx;
    };
    /* 4 秒循环噪声底：white / pink / brown（Paul Kellet 粉噪、一阶积分棕噪） */
    let bufs = {};
    const noiseBuf = (kind) => {
      if (bufs[kind]) return bufs[kind];
      const len = Math.floor(ctx.sampleRate * 4);
      const b = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = b.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, last = 0;
      for (let i = 0; i < len; i += 1) {
        const w = Math.random() * 2 - 1;
        if (kind === "white") d[i] = w * 0.55;
        else if (kind === "pink") {
          b0 = 0.99765 * b0 + w * 0.099046;
          b1 = 0.963 * b1 + w * 0.2965164;
          b2 = 0.57 * b2 + w * 1.0526913;
          d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.35;
        } else {
          last = (last + 0.02 * w) / 1.02;
          d[i] = last * 6;
        }
      }
      bufs[kind] = b;
      return b;
    };
    const src = (kind, rate) => {
      const s = ctx.createBufferSource();
      s.buffer = noiseBuf(kind);
      s.loop = true;
      if (rate) s.playbackRate.value = rate;
      s.start(0, Math.random() * 3);
      live.push(s);
      return s;
    };
    const flt = (type, f, q) => {
      const n = ctx.createBiquadFilter();
      n.type = type;
      n.frequency.value = f;
      if (q != null) n.Q.value = q;
      return n;
    };
    const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    /* 慢速摆动：osc → gain(depth) → AudioParam */
    const sway = (rate, depth, param, base) => {
      if (base != null) param.value = base;
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = rate;
      const g = ctx.createGain();
      g.gain.value = depth;
      o.connect(g);
      g.connect(param);
      o.start();
      live.push(o);
    };
    /* 单次振荡音符（木鱼/音乐盒/鸟鸣） */
    const tone = ({ f = 800, type = "sine", dur = 0.15, vol = 0.2, to = 0 }) => {
      const t0 = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f, t0);
      if (to) o.frequency.exponentialRampToValueAtTime(Math.max(30, to), t0 + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(0.012, dur / 3));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(master);
      o.start(t0);
      o.stop(t0 + dur + 0.03);
    };
    
    const burst = ({ dur = 0.06, vol = 0.15, hp = 1200, lp = 9000, q = 1 }) => {
      const t0 = ctx.currentTime;
      const s = ctx.createBufferSource();
      s.buffer = noiseBuf("white");
      s.loop = true;
      s.playbackRate.value = 0.8 + Math.random() * 0.6;
      const h = flt("highpass", hp);
      const l = flt("lowpass", lp, q);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      s.connect(h);
      h.connect(l);
      l.connect(g);
      g.connect(master);
      s.start(t0, Math.random() * 3);
      s.stop(t0 + dur + 0.03);
    };
    /* 噪声底 + 滤波链，返回末端增益 */
    const bed = (kind, type, freq, q, level, rate) => {
      const s = src(kind, rate);
      const f = flt(type, freq, q);
      const g = gain(level);
      s.connect(f);
      f.connect(g);
      g.connect(master);
      return { s, f, g };
    };

    const RECIPES = {
      none: () => {},
      /* 时钟：每秒一次秒针，tick/tock 交替 */
      Clock: () => {
        let i = 0;
        every(1000, () => {
          burst({ dur: 0.032, vol: 0.2, hp: 2400, lp: 9500 });
          tone({ f: i++ % 2 ? 1120 : 1480, type: "square", dur: 0.028, vol: 0.045 });
        });
      },
      /* 篝火：棕噪低通底 + 随机爆裂 */
      Stove: () => {
        const b = bed("brown", "lowpass", 720, 1, 0.3);
        sway(0.22, 0.12, b.g.gain, 0.3);
        every(210, () => {
          if (Math.random() < 0.58) burst({ dur: 0.018 + Math.random() * 0.055, vol: 0.05 + Math.random() * 0.13, hp: 700, lp: 7200 });
        });
      },
      /* 煮沸：中频噪声 + 密集小气泡 */
      Boiling: () => {
        const b = bed("brown", "bandpass", 880, 0.9, 0.42);
        sway(0.6, 0.1, b.g.gain, 0.42);
        every(95, () => {
          if (Math.random() < 0.8) burst({ dur: 0.012 + Math.random() * 0.03, vol: 0.035 + Math.random() * 0.07, hp: 1400, lp: 6500 });
        });
      },
      /* 木鱼：每 1.2 秒一记（正弦 420Hz 快速衰减 + 敲击噪声） */
      TempleBlock: () => {
        every(1200, () => {
          tone({ f: 420, type: "sine", dur: 0.13, vol: 0.28, to: 300 });
          burst({ dur: 0.02, vol: 0.09, hp: 1200, lp: 5000 });
        });
      },
      /* 雷雨：高频雨噪 + 低频雷声（11 秒一次，开场先来一记） */
      Storm: () => {
        const s = src("white", 1);
        const hp = flt("highpass", 700);
        const lp = flt("lowpass", 6200, 0.7);
        const g = gain(0.13);
        s.connect(hp);
        hp.connect(lp);
        lp.connect(g);
        g.connect(master);
        const thunder = () => {
          const ts = ctx.createBufferSource();
          ts.buffer = noiseBuf("brown");
          ts.loop = true;
          ts.playbackRate.value = 0.45;
          const tf = flt("lowpass", 180, 0.8);
          const tg = ctx.createGain();
          ts.connect(tf);
          tf.connect(tg);
          tg.connect(master);
          const t0 = ctx.currentTime;
          tg.gain.setValueAtTime(0.0001, t0);
          tg.gain.exponentialRampToValueAtTime(0.55, t0 + 0.25);
          tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.4);
          ts.start(t0, Math.random() * 2);
          ts.stop(t0 + 3.6);
          live.push({ stop: () => { try { ts.stop(); } catch (e) { /* 已停 */ } }, disconnect: () => { try { tg.disconnect(); } catch (e) { /* noop */ } } });
        };
        every(11000, thunder);
        timers.push(setTimeout(thunder, 2400));
      },
      /* 雨天：白噪高通 + 低通塑形，轻微起伏 */
      Rain: () => {
        const s = src("white", 1);
        const hp = flt("highpass", 620);
        const lp = flt("lowpass", 7200, 0.6);
        const g = gain(0.16);
        s.connect(hp);
        hp.connect(lp);
        lp.connect(g);
        g.connect(master);
        sway(0.08, 0.03, g.gain, 0.16);
      },
      /* 咖啡馆：棕噪模糊人声 + 偶发杯碟 */
      Cafe: () => {
        const b = bed("brown", "lowpass", 820, 0.7, 0.34);
        sway(0.14, 0.07, b.g.gain, 0.34);
        every(2600, () => {
          if (Math.random() < 0.62) burst({ dur: 0.06, vol: 0.08, hp: 2600, lp: 9000, q: 6 });
        });
      },
      /* 音乐盒：五声音阶琶音 */
      MusicBox: () => {
        const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 880, 783.99, 659.25, 587.33];
        let i = 0;
        every(420, () => {
          const f = scale[i++ % scale.length];
          tone({ f, type: "triangle", dur: 0.9, vol: 0.13 });
          tone({ f: f * 2, type: "sine", dur: 0.5, vol: 0.045 });
        });
      },
      /* 晨间：轻风 + 偶发鸟鸣 */
      Morning: () => {
        const b = bed("brown", "lowpass", 460, 0.7, 0.24);
        sway(0.09, 0.08, b.g.gain, 0.24);
        every(4200, () => {
          if (Math.random() < 0.75) {
            const f = 2400 + Math.random() * 1500;
            tone({ f, type: "sine", dur: 0.16, vol: 0.09, to: f * 1.6 });
          }
        });
      },
      /* 夏日：蝉鸣（高频载波 + 快速调幅）+ 热噪 */
      Summer: () => {
        const b = bed("pink", "bandpass", 4200, 0.8, 0.07);
        sway(38, 0.05, b.g.gain, 0.07);
        const b2 = bed("pink", "bandpass", 5600, 1.2, 0.04);
        sway(53, 0.03, b2.g.gain, 0.04);
      },
      /* 夏夜：规律虫鸣（短促脉冲串） */
      Chirp: () => {
        bed("pink", "lowpass", 900, 0.7, 0.05);
        every(520, () => {
          const f = 4200 + Math.random() * 600;
          tone({ f, type: "sine", dur: 0.045, vol: 0.075 });
          tone({ f, type: "sine", dur: 0.045, vol: 0.075 });
        });
        every(1300, () => {
          if (Math.random() < 0.5) tone({ f: 3200 + Math.random() * 900, type: "sine", dur: 0.07, vol: 0.05 });
        });
      },
      /* 森林：风 + 偶发鸟鸣 */
      Forest: () => {
        const b = bed("brown", "lowpass", 520, 0.7, 0.26);
        sway(0.06, 0.1, b.g.gain, 0.26);
        every(5200, () => {
          if (Math.random() < 0.7) {
            const f = 1900 + Math.random() * 1200;
            tone({ f, type: "sine", dur: 0.12, vol: 0.07, to: f * 1.45 });
          }
        });
      },
      /* 溪流：中高频水声 + 快速起伏 */
      Stream: () => {
        const s = src("white", 1);
        const bp = flt("bandpass", 1300, 0.6);
        const g = gain(0.17);
        s.connect(bp);
        bp.connect(g);
        g.connect(master);
        sway(1.7, 0.06, g.gain, 0.17);
        sway(0.31, 0.04, bp.frequency, 1300);
      },
      /* 深海：极低频轰鸣 + 极慢起伏 */
      DeepSea: () => {
        const b = bed("brown", "lowpass", 210, 0.8, 0.42);
        sway(0.05, 0.12, b.g.gain, 0.42);
        const b2 = bed("brown", "lowpass", 90, 0.7, 0.2);
        sway(0.03, 0.08, b2.g.gain, 0.2);
      },
      /* 海浪：噪声 + 慢速涨落（0.08Hz） */
      Wave: () => {
        const s = src("white", 1);
        const lp = flt("lowpass", 950, 0.7);
        const g = gain(0.1);
        s.connect(lp);
        lp.connect(g);
        g.connect(master);
        sway(0.085, 0.09, g.gain, 0.16);
        sway(0.085, 380, lp.frequency, 1150);
      },
      /* 沙漠：低频风 + 极慢摆动 */
      Desert: () => {
        const b = bed("brown", "lowpass", 360, 0.7, 0.3);
        sway(0.045, 0.13, b.g.gain, 0.3);
        sway(0.02, 0.05, b.f.frequency, 360);
      },
      /* 车流：低频底噪 + 偶发经过（带通扫频） */
      StreetTraffic: () => {
        const b = bed("brown", "lowpass", 520, 0.7, 0.3);
        sway(0.11, 0.06, b.g.gain, 0.3);
        every(3400, () => {
          if (Math.random() > 0.45) {
            const s = src("white", 1);
            const bp = flt("bandpass", 420, 1.6);
            const g = gain(0.0001);
            s.connect(bp);
            bp.connect(g);
            g.connect(master);
            const t0 = ctx.currentTime;
            bp.frequency.setValueAtTime(360, t0);
            bp.frequency.linearRampToValueAtTime(900, t0 + 1.4);
            g.gain.exponentialRampToValueAtTime(0.14, t0 + 0.5);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.6);
            const one = { stop: () => s.stop(t0 + 2.8), disconnect: () => { try { g.disconnect(); } catch (e) { /* noop */ } } };
            live.push(one);
          }
        });
      },
    };

    const api = {
      play(k, trial) {
        if (!boot()) return false;
        if (!k || k === "none") { isTrial = false; return true; }
        const run = RECIPES[k];
        if (run) run();
        isTrial = !!trial;
        if (trialTimer) clearTimeout(trialTimer);
        /* PomoSoundPlayer.StopInSeconds：试听 5 秒 */
        trialTimer = isTrial ? setTimeout(() => { api.stop(); isTrial = false; }, 5000) : null;
        return true;
      },
      stop() {
        kill();
        if (trialTimer) { clearTimeout(trialTimer); trialTimer = null; }
      },
      /* 弹层关闭时调用：只在试听态才真正停（TryStopSound） */
      tryStop() {
        if (isTrial) api.stop();
        isTrial = false;
      },
      setVolume() { if (master) master.gain.value = volGain(); },
      playing() { return live.length > 0; },
      debug() {
        return ctx ? { state: ctx.state, gain: +master.gain.value.toFixed(3), nodes: live.length, timers: timers.length, trial: isTrial } : null;
      },
    };
    return api;
  })();

  function pomoSoundIcon() {
    const cur = POMO_SOUNDS.find((s) => s.k === (st.settings.pomoSound || "none"));
    return cur ? cur.ic : "Ic.Focus.Mute";
  }

  function openSoundPicker(anchor) {
    if (!anchor) return;
    const dl = () => new Set(Array.isArray(st.settings.pomoSoundDownloaded) ? st.settings.pomoSoundDownloaded : ["none", "Clock"]);
    const body = () => `
      <div class="sd-title">背景音</div>
      <div class="sd-scroll"><div class="sd-grid">
        ${POMO_SOUNDS.map((s) => {
          const got = dl().has(s.k);
          return `<button class="sd-i${s.k === (st.settings.pomoSound || "none") ? " on" : ""}${got ? " dl" : ""}" data-snd="${s.k}">
            <span class="sd-bub">${icon(s.ic, 22)}</span>
            <span class="sd-n">${esc(s.n)}</span>
            ${s.k === "none" || s.k === "Clock" ? "" : `<span class="sd-pro">${icon("Ic.Tabbar.VIP", 15)}</span>`}
          </button>`;
        }).join("")}
      </div></div>
      <div class="sd-vol"><span>音量</span><input type="range" min="0" max="10" step="0.1" value="${(Number(st.settings.pomoVolume) || 0) / 10}" /></div>`;
    const p = popover(anchor, body(), { cls: "sdpick", alignRight: true });
    /* 关闭弹层 → TryStopSound（试听态停止，正式播放继续） */
    const rawRemove = p.remove.bind(p);
    p.remove = () => { PomoAudio.tryStop(); rawRemove(); };
    p.addEventListener("click", (e) => {
      const b = e.target.closest("[data-snd]");
      if (!b) return;
      const k = b.dataset.snd;
      const set = dl();
      set.add(k);
      st.settings.pomoSoundDownloaded = [...set];
      st.settings.pomoSound = k;
      S.save();
      PomoAudio.play(k, focusPhase() !== "running");
      p.querySelectorAll("[data-snd]").forEach((x) => {
        x.classList.toggle("on", x.dataset.snd === k);
        x.classList.add("dl");
      });
      const fi = document.querySelector("[data-action='focus-sound']");
      if (fi) fi.innerHTML = icon(pomoSoundIcon(), 20);
    });
    const sl = p.querySelector(".sd-vol input");
    sl.addEventListener("input", () => {
      st.settings.pomoVolume = Math.round(Number(sl.value) * 10);
      PomoAudio.setVolume();
      S.save();
    });
    return p;
  }

  function openFocusMore(anchorEl) {
    const el = anchorEl || document.querySelector("[data-action='focus-more']");
    if (!el) return;
    const ph = focusPhase();
    const items = [
      { k: "immerse", t: "沉浸模式", ic: "Ic.MarkdownEditor.FullScreen" },
      { k: "mini", t: "Mini 模式", ic: "Ic.Focus.PopupWindow" },
    ];
    if (ph === "waitingBreak") items.push({ k: "editTime", t: "编辑专注时长", ic: "Ic.ProjectList.Edit" });
    items.push({ k: "stats", t: "统计", ic: "Ic.ProjectList.Statistics" });
    items.push({ k: "setting", t: "专注设置", ic: "Ic.Focus.Setting" });
    const p = popover(el, `
      <div class="menu">
        ${items.map((it) => `<button class="mi" data-fm="${it.k}">${icon(it.ic, 16)}${it.t}</button>`).join("")}
      </div>`, { alignRight: true });
    p.querySelectorAll("[data-fm]").forEach((b) => b.onclick = () => {
      closePopover();
      const k = b.dataset.fm;
      if (k === "immerse") return openFocusImmerse();
      if (k === "mini") return openMiniFocus();
      if (k === "stats") return openFocusStats();
      if (k === "setting") return openPomoSettings();
      if (k === "editTime") return openEditFocusDuration();
    });
  }

  
  function openListViewOptions() {
    const cur = st.settings.detailLayout || "Side";
    const pick = (k) => `<span class="lvo-pick ${cur === k ? "" : "off"}">${icon("Ic.Common.CheckedInside", 16)}</span>`;
    const m = openModal(`
      <div class="lvo-card">
        <div class="lvo-row">
          <span>日期显示为</span>
          <select class="lvo-sel" data-lvodate>
            <option value="time" ${st.settings.showCountdown ? "" : "selected"}>时间</option>
            <option value="countdown" ${st.settings.showCountdown ? "selected" : ""}>倒计时</option>
          </select>
        </div>
      </div>
      <div class="lvo-card lvo-card2">
        <div class="lvo-t">任务详情样式</div>
        <div class="lvo-d">当窗口宽度不足时，任务详情将根据你的选择显示。</div>
        <div class="lvo-pics">
          <div class="lvo-col">
            <div class="lvo-pic" data-lvolayout="Side"><img src="assets/img/layout-side.svg" alt="" />${pick("Side")}</div>
            <div class="lvo-cap">侧边栏</div>
          </div>
          <div class="lvo-col">
            <div class="lvo-pic" data-lvolayout="Popup"><img src="assets/img/layout-popup.svg" alt="" />${pick("Popup")}</div>
            <div class="lvo-cap">弹窗</div>
          </div>
        </div>
      </div>`, { cls: "lvomodal", title: "显示设置" });
    m.body.querySelector("[data-lvodate]").onchange = (e) => {
      st.settings.showCountdown = e.target.value === "countdown";
      S.save();
    };
    m.body.querySelectorAll("[data-lvolayout]").forEach((el) => el.onclick = () => {
      st.settings.detailLayout = el.dataset.lvolayout;
      S.save();
      m.body.querySelectorAll(".lvo-pick").forEach((n) => n.classList.add("off"));
      el.querySelector(".lvo-pick").classList.remove("off");
    });
  }

  function openFocusRecMore(anchor) {
    const p = popover(anchor, `<div class="menu">
      <button class="mi" data-frm="batch">${icon("Ic.TaskOM.BatchEdit", 16)}批量管理</button>
      <button class="mi" data-frm="clear">${icon("Ic.ProjectList.DeleteForever", 16)}清空所有</button>
    </div>`, { alignRight: true });
    p.querySelectorAll("[data-frm]").forEach((b) => b.onclick = () => {
      closePopover();
      if (b.dataset.frm === "clear") return openFocusRecClear();
      openFocusRecBatch();
    });
  }
  function openFocusRecClear() {
    const log = st.focus.log || [];
    if (!log.length) return toast("还没有专注记录");
    const m = openModal(`<div class="fp-clearbody">清空所有专注记录（共 ${log.length} 条）？此操作不可恢复。</div>`,
      { title: "清空所有", footer: `<button class="btn-ghost" data-frcancel>取消</button><button class="btn-ghost danger" data-frclear>清空</button>` });
    m.el.querySelector("[data-frcancel]").onclick = () => m.close();
    m.el.querySelector("[data-frclear]").onclick = () => {
      st.focus.log = []; S.save(); m.close(); renderFocus(); toast("已清空专注记录");
    };
  }
  /* 批量管理（BatchFocusRecWindow）：勾选后批量删除 */
  function openFocusRecBatch() {
    const log = st.focus.log || [];
    if (!log.length) return toast("还没有专注记录");
    const sel = new Set();
    const rowsHtml = () => log.map((x) => `<label class="fp-brow">
      <input type="checkbox" data-frb="${x.id}" ${sel.has(x.id) ? "checked" : ""} />
      <span class="fp-bd">${fpDateText(x.date)}</span>
      <span class="fp-bt">${x.start} - ${x.end}</span>
      <span class="fp-bm">${fpShortDur(x.minutes)}</span></label>`).join("");
    const m = openModal(`<div class="fp-batch">${rowsHtml()}</div>`,
      { title: "批量管理", footer: `<button class="btn-ghost" data-fbcancel>取消</button><button class="btn-ghost danger" data-fbdel>删除</button>` });
    m.el.querySelectorAll("[data-frb]").forEach((c) => c.onchange = () => {
      if (c.checked) sel.add(c.dataset.frb); else sel.delete(c.dataset.frb);
    });
    m.el.querySelector("[data-fbcancel]").onclick = () => m.close();
    m.el.querySelector("[data-fbdel]").onclick = () => {
      if (!sel.size) return toast("请选择要删除的记录");
      st.focus.log = log.filter((x) => !sel.has(x.id)); S.save(); m.close(); renderFocus(); toast(`已删除 ${sel.size} 条`);
    };
  }

  function openFocusStats() {
    const el = document.querySelector(".fp-rec");
    if (!el) return;
    st.ui.focusRecLimit = 30;
    el.scrollIntoView({ block: "start", behavior: "smooth" });
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 720);
  }

  
  const HABIT_ICONS = ["✅", "🌅", "📖", "🏃", "💧", "🧘", "💊", "🛏️", "🎯", "🎸", "🥗", "✍️"];
  const HABIT_DURATIONS = [0, 7, 21, 30, 100, 365];
  const WD_CN = ["一", "二", "三", "四", "五", "六", "日"];

  function habitDefaults(h) {
    return Object.assign({
      name: "", icon: HABIT_ICONS[0], color: ACCENTS[0], type: "boolean",
      goal: 1, target: 1, unit: "次", step: 0,
      freq: { kind: "day", days: [1, 2, 3, 4, 5, 6, 7], times: 3, interval: 2 },
      startDate: S.today(), durationDays: 0, sectionId: null, sortOrder: 0,
      reminders: [], annoying: false,
      recordAfter: false, note: "", log: [], logs: {}, style: 1,
    }, h ? JSON.parse(JSON.stringify(h)) : {});
  }

  function openHabitDialog(id, sectionId) {
    const src = id ? st.habits.find((x) => x.id === id) : null;
    const h = habitDefaults(src);
    if (!src) h.sectionId = sectionId || null;
    const m = openModal(`
      <div class="hf-rows">
        <div class="hf-r hf-r-name">
          <button class="hf-icon" data-hfo="icon" title="选择图标"><em class="hf-ico-e">${h.icon}</em><i class="hf-ico-p">${icon("Ic.TaskOM.Edit", 9)}</i></button>
          <input class="hf-name" data-hfname maxlength="64" placeholder="每天进步一点点" value="${esc(h.name)}" />
        </div>
        <div class="hf-r"><span class="hf-lab">频率</span>
          <button class="hf-sel" data-hfo="freq"><span data-hffreq></span>${icon("Ic.Common.DownArrow", 12)}</button></div>
        <div class="hf-r"><span class="hf-lab">目标</span>
          <button class="hf-sel" data-hfo="goal"><span data-hfgoal></span>${icon("Ic.Common.DownArrow", 12)}</button></div>
        <div class="hf-r"><span class="hf-lab">开始日期</span>
          <button class="hf-sel" data-hfo="start"><span data-hfstart></span>${icon("Ic.Common.DownArrow", 12)}</button></div>
        <div class="hf-r"><span class="hf-lab">坚持天数</span>
          <button class="hf-sel" data-hfo="days"><span data-hfdays></span>${icon("Ic.Common.DownArrow", 12)}</button></div>
        <div class="hf-r"><span class="hf-lab">所属分组</span>
          <button class="hf-sel" data-hfo="section"><span data-hfsection></span>${icon("Ic.Common.DownArrow", 12)}</button></div>
        <div class="hf-r"><span class="hf-lab">提醒</span>
          <div class="hf-rem" data-hfrem></div></div>
        <div class="hf-r hf-r-annoy" data-hfannoyrow hidden><span class="hf-lab">持续提醒</span>
          <button class="hf-sw" data-hfannoy></button></div>
      </div>
      <div class="hf-line"></div>
      <label class="hf-chk"><i class="cb ${h.recordAfter ? "on" : ""}" data-hfrecord></i><span>自动弹出打卡日志</span></label>`,
      { cls: "hf-modal", title: h.name && src ? "编辑习惯" : "新建习惯",
        footer: `<button class="btn-ghost hf-fbtn" data-hfcancel>取消</button><button class="btn-primary hf-fbtn" data-hfsave>保存</button>` });

    const q = (s) => m.body.querySelector(s);
    const paint = () => {
      const f = h.freq;
      let ftxt = "每天";
      if (f.kind === "day") {
        const ds = [...(f.days || [])].sort();
        ftxt = ds.length === 7 ? "每天" : ds.length ? `每周${ds.map((d) => WD_CN[d - 1]).join("、")}` : "在这些天";
      } else if (f.kind === "week") ftxt = `每周 ${f.times} 天`;
      else ftxt = `每 ${f.interval} 天`;
      q("[data-hffreq]").textContent = ftxt;
      q("[data-hfgoal]").textContent = h.type === "boolean"
        ? "当天完成打卡"
        : `每天 ${h.target || 1} ${h.unit || "次"}`;
      q("[data-hfstart]").textContent = h.startDate || S.today();
      q("[data-hfdays]").textContent = h.durationDays ? `${h.durationDays} 天` : "永远";
      q("[data-hfsection]").textContent = S.sectionDisplay(S.sectionById(h.sectionId));
      q("[data-hfrem]").innerHTML = (h.reminders || []).length
        ? h.reminders.map((t, i) => `<span class="hf-chip">${t}<i data-hfremdel="${i}">✕</i></span>`).join("")
          + `<button class="hf-add" data-hfremadd>添加</button>`
        : `<button class="hf-add" data-hfremadd>添加</button>`;
      q("[data-hfannoyrow]").hidden = !(h.reminders || []).length;
      q("[data-hfannoy]").classList.toggle("on", !!h.annoying);
      q("[data-hfrecord]").classList.toggle("on", !!h.recordAfter);
      m.body.querySelectorAll("[data-hfremadd]").forEach((b) => b.onclick = () => {
        h.reminders = h.reminders || [];
        h.reminders.push("09:00");
        paint();
      });
      m.body.querySelectorAll("[data-hfremdel]").forEach((b) => b.onclick = () => {
        h.reminders.splice(Number(b.dataset.hfremdel), 1);
        paint();
      });
      const an = q("[data-hfannoy]");
      if (an) an.onclick = () => { h.annoying = !h.annoying; paint(); };
      const rc = q("[data-hfrecord]");
      if (rc) rc.onclick = () => { h.recordAfter = !h.recordAfter; paint(); };
      q(".hf-icon .hf-ico-e").textContent = h.icon;
      q(".hf-icon").style.color = "#191919";
    };

    /* 图标 + 颜色 */
    m.body.querySelector(".hf-icon").onclick = (e) => {
      const p = popover(e.currentTarget, `
        <div class="hf-iconpop">
          <div class="hf-icogrid">${HABIT_ICONS.map((x) => `<button class="hf-ico ${h.icon === x ? "on" : ""}" data-ico="${x}">${x}</button>`).join("")}</div>
          <div class="hf-colorgrid">${ACCENTS.slice(0, 10).map((c) => `<button class="hf-col ${h.color === c ? "on" : ""}" data-col="${c}" style="background:${c}"></button>`).join("")}</div>
        </div>`, { cls: "hf-iconpop-wrap" });
      p.querySelectorAll("[data-ico]").forEach((b) => b.onclick = () => {
        h.icon = b.dataset.ico; closePopover(); paint();
      });
      p.querySelectorAll("[data-col]").forEach((b) => b.onclick = () => {
        h.color = b.dataset.col; closePopover(); paint();
      });
    };

    
    m.body.querySelector("[data-hfo='freq']").onclick = (e) => {
      const f = h.freq;
      const body = () => {
        if (f.kind === "day") {
          return `<div class="hf-fsub">在这些天</div>
            <div class="hf-week">${WD_CN.map((n, i) => `<button class="hf-wd ${(f.days || []).includes(i + 1) ? "on" : ""}" data-wd="${i + 1}">${n}</button>`).join("")}</div>`;
        }
        if (f.kind === "week") {
          return `<div class="hf-frow"><span>每周</span>${numSel("fwk", f.times, 1, 7)}<span>天</span></div>`;
        }
        return `<div class="hf-frow"><span>每</span><input class="hf-num" type="number" min="1" max="365" value="${f.interval}" data-fspan /><span>天</span></div>`;
      };
      const p = popover(e.currentTarget, `
        <div class="hf-freqpop">
          <select class="hf-fsel" data-fkind>
            <option value="day" ${f.kind === "day" ? "selected" : ""}>按天</option>
            <option value="week" ${f.kind === "week" ? "selected" : ""}>按周</option>
            <option value="span" ${f.kind === "span" ? "selected" : ""}>按时间间隔</option>
          </select>
          <div data-fbody>${body()}</div>
          <div class="hf-fbtns"><button class="hc-btn save" data-fok>确定</button><button class="hc-btn line" data-fno>取消</button></div>
        </div>`, { cls: "hf-freqpop-wrap" });
      const bind = () => {
        p.querySelectorAll("[data-wd]").forEach((b) => b.onclick = () => {
          const d = Number(b.dataset.wd);
          f.days = f.days || [];
          const i = f.days.indexOf(d);
          if (i >= 0) { if (f.days.length > 1) f.days.splice(i, 1); } else f.days.push(d);
          bind();
        });
        const sel = p.querySelector("[data-fwk]");
        if (sel) sel.onchange = () => { f.times = Number(sel.value); };
        const sp = p.querySelector("[data-fspan]");
        if (sp) sp.oninput = () => { f.interval = Math.max(1, Math.min(365, Number(sp.value) || 1)); };
      };
      const repaint = () => { p.querySelector("[data-fbody]").innerHTML = body(); bind(); };
      p.querySelector("[data-fkind]").onchange = (ev) => { f.kind = ev.target.value; repaint(); };
      bind();
      p.querySelector("[data-fok]").onclick = () => { h.freq = f; closePopover(); paint(); };
      p.querySelector("[data-fno]").onclick = () => closePopover();
    };

    
    m.body.querySelector("[data-hfo='goal']").onclick = (e) => {
      const p = popover(e.currentTarget, `
        <div class="hf-goalpop">
          <label class="hf-grow"><i class="cb ${h.type === "boolean" ? "on" : ""}" data-gtype="boolean"></i><span>当天完成打卡</span></label>
          <label class="hf-grow"><i class="cb ${h.type === "count" ? "on" : ""}" data-gtype="count"></i><span>当天完成一定量</span></label>
          <div class="hf-gdet" ${h.type === "count" ? "" : "hidden"}>
            <button class="hf-gsel" data-gopen>每天 ${h.target || 1} ${esc(h.unit || "次")}</button>
          </div>
          <div class="hf-fbtns"><button class="hc-btn save" data-gok>确定</button><button class="hc-btn line" data-gno>取消</button></div>
        </div>`, { cls: "hf-goalpop-wrap" });
      const gsel = () => {
        const btn = p.querySelector("[data-gopen]");
        if (btn) btn.textContent = `每天 ${h.target || 1} ${h.unit || "次"}`;
      };
      p.querySelectorAll("[data-gtype]").forEach((b) => b.onclick = () => {
        h.type = b.dataset.gtype;
        p.querySelectorAll("[data-gtype]").forEach((x) => x.classList.toggle("on", x === b));
        p.querySelector(".hf-gdet").hidden = h.type !== "count";
        if (h.type === "count" && h.step == null) h.step = 0;
      });
      const gopen = p.querySelector("[data-gopen]");
      if (gopen) gopen.onclick = (ev) => {
        ev.stopPropagation();
        const p2 = popover(ev.currentTarget, `
          <div class="hf-timespop">
            <div class="hf-frow"><span>每天</span>
              <input class="hf-num" type="number" min="1" value="${h.target || 1}" data-gt />
              <input class="hf-unit" maxlength="8" value="${esc(h.unit || "次")}" data-gu /></div>
            <div class="hf-frow"><span>打卡时</span>
              <select class="hf-fsel sm" data-gk>
                <option value="auto">自动记录</option>
                <option value="manual">手动记录</option>
                <option value="all">完成全部</option>
              </select></div>
            <div class="hf-frow"><span>每次记录（${esc(h.unit || "次")}）</span>
              <input class="hf-num" type="number" min="0" value="${h.step || 1}" data-gs /></div>
            <div class="hf-fbtns"><button class="hc-btn save" data-gtok>确定</button><button class="hc-btn line" data-gtno>取消</button></div>
          </div>`, { cls: "hf-timespop-wrap" });
        p2.querySelector("[data-gk]").value = habitRealType(h) === "manual" ? "manual" : habitRealType(h) === "all" ? "all" : "auto";
        p2.querySelector("[data-gtok]").onclick = () => {
          h.target = Math.max(1, Number(p2.querySelector("[data-gt]").value) || 1);
          h.unit = p2.querySelector("[data-gu]").value.trim() || "次";
          const k = p2.querySelector("[data-gk]").value;
          h.step = k === "auto" ? Math.max(1, Number(p2.querySelector("[data-gs]").value) || 1)
            : k === "all" ? 0 : -1;
          closePopover(); gsel();
        };
        p2.querySelector("[data-gtno]").onclick = () => closePopover();
      };
      p.querySelector("[data-gok]").onclick = () => { closePopover(); paint(); };
      p.querySelector("[data-gno]").onclick = () => closePopover();
    };

    /* 开始日期 */
    m.body.querySelector("[data-hfo='start']").onclick = (e) => {
      const p = popover(e.currentTarget, `
        <div class="hf-datepop">
          <input class="hf-date" type="date" value="${h.startDate || S.today()}" data-hfdate />
          <div class="hf-fbtns"><button class="hc-btn save" data-dok>确定</button><button class="hc-btn line" data-dno>取消</button></div>
        </div>`, { cls: "hf-datepop-wrap" });
      p.querySelector("[data-dok]").onclick = () => {
        const v = p.querySelector("[data-hfdate]").value;
        if (v) h.startDate = v;
        closePopover(); paint();
      };
      p.querySelector("[data-dno]").onclick = () => closePopover();
    };

    /* 坚持天数（宽 182 的选项列表） */
    m.body.querySelector("[data-hfo='days']").onclick = (e) => {
      const p = popover(e.currentTarget, `
        <div class="hf-dayspop">${HABIT_DURATIONS.map((d) => `
          <button class="hf-opt ${h.durationDays === d ? "on" : ""}" data-dur="${d}">${d ? `${d} 天` : "永远"}</button>`).join("")}
          <button class="hf-opt" data-dur="-1">自定义</button>
        </div>`, { cls: "hf-dayspop-wrap" });
      p.querySelectorAll("[data-dur]").forEach((b) => b.onclick = () => {
        const d = Number(b.dataset.dur);
        if (d === -1) {
          const input = prompt("1~999", String(h.durationDays || 7));
          if (input != null) h.durationDays = Math.max(0, Math.min(999, Number(input) || 0));
        } else h.durationDays = d;
        closePopover(); paint();
      });
    };

    
    const sectionRow = (idv, title, on) => `<button class="hf-secopt${on ? " on" : ""}" data-sec="${idv}">
        <span class="hf-secopt-t">${esc(title)}</span>
        ${on ? `<span class="hf-secopt-ck">${icon("Ic.Common.Completed", 12)}</span>` : ""}
      </button>`;
    /* 新建分组小弹层（AddSectionPopup）：确认后新组建好，习惯直接挂过去 */
    const openAddSection = (host) => {
      host.querySelectorAll(".hf-secnew").forEach((n) => n.remove());
      const box = document.createElement("div");
      box.className = "hf-secnew";
      box.innerHTML = `<div class="hf-secnew-in">
          <input class="hf-secnew-input" maxlength="64" spellcheck="false" placeholder="新分组" />
          <div class="hf-secnew-err" hidden></div>
          <div class="hf-secnew-btns">
            <button class="hf-secnew-btn primary" data-secnewok>确定</button>
            <button class="hf-secnew-btn" data-secnewcancel>取消</button>
          </div>
        </div>`;
      host.appendChild(box);
      const input = box.querySelector("input");
      const err = box.querySelector(".hf-secnew-err");
      input.focus();
      box.querySelector("[data-secnewcancel]").onclick = (ev) => { ev.stopPropagation(); box.remove(); };
      box.querySelector("[data-secnewok]").onclick = (ev) => {
        ev.stopPropagation();
        const msg = S.sectionCheckName(input.value);
        if (msg) { err.textContent = msg; err.hidden = false; return; }
        const sec = S.sectionAdd(input.value);
        h.sectionId = sec.id;
        closePopover();
        paint();
      };
      input.onkeydown = (ev) => {
        ev.stopPropagation();
        if (ev.key === "Enter") box.querySelector("[data-secnewok]").click();
      };
    };
    m.body.querySelector("[data-hfo='section']").onclick = (e) => {
      const cur = h.sectionId || S.SECTION_OTHERS;
      const btn = e.currentTarget;
      const p = popover(btn, `<div class="hf-seclist">
          ${S.sectionList().map((s) => sectionRow(s.id, S.sectionDisplay(s), cur === s.id)).join("")}
          ${sectionRow(S.SECTION_OTHERS, "其他", cur === S.SECTION_OTHERS)}
          <button class="hf-secopt hf-secopt-add" data-secnew>添加分组</button>
        </div>`, { cls: "hf-seclist-wrap" });
      btn.classList.add("pop");
      p.addEventListener("mousedown", (ev) => ev.stopPropagation());
      p.querySelectorAll("[data-sec]").forEach((b) => b.onclick = () => {
        h.sectionId = b.dataset.sec === S.SECTION_OTHERS ? null : b.dataset.sec;
        closePopover();
        paint();
      });
      p.querySelector("[data-secnew]").onclick = () => openAddSection(p);
    };

    m.foot.querySelector("[data-hfcancel]").onclick = () => m.close();
    m.foot.querySelector("[data-hfsave]").onclick = () => {
      const name = m.body.querySelector("[data-hfname]").value.trim();
      if (!name) { toast("习惯名称不能为空"); return; }
      h.name = name;
      if (src) Object.assign(src, h);
      else {
        const first = S.sectionHabits(h.sectionId || S.SECTION_OTHERS)[0];
        const sortOrder = first ? (first.sortOrder || 0) - S.SECTION_STEP : 0;
        st.habits.push({ ...h, id: S.uid("h"), createdAt: S.today(), archived: false, sortOrder });
      }
      S.save(); m.close(); render();
    };
    paint();
  }
  function numSel(attr, v, a, b) {
    let out = `<select class="hf-fsel sm" data-${attr}>`;
    for (let i = a; i <= b; i++) out += `<option value="${i}" ${i === v ? "selected" : ""}>${i}</option>`;
    return out + "</select>";
  }

  function openHabitMore(anchorEl) {
    const el = anchorEl || document.querySelector("[data-action='habit-more']");
    if (!el) return;
    const p = popover(el, `
      <div class="menu">
        <button class="mi" data-hbm="setting">${h_icon("Ic.Tabbar.SettingLinear")}打卡设置</button>
        <button class="mi" data-hbm="export">${h_icon("Ic.Habit.Share")}导出</button>
      </div>`, { alignRight: true, cls: "hb-more" });
    p.querySelectorAll("[data-hbm]").forEach((b) => b.onclick = () => {
      const k = b.dataset.hbm;
      closePopover();
      if (k === "setting") return openHabitSetting();
      if (k === "export") return exportHabits();
    });
  }
  
  function openHabitSetting() {
    const m = openModal(`
      <label class="hf-chk hb-setrow"><i class="cb ${st.settings.habitInToday ? "on" : ""}" data-hsin></i>
        <span>在“今天”、“最近7天”中显示</span></label>`, {
      cls: "hb-setmodal", title: "打卡设置",
      footer: `<button class="btn-ghost hf-fbtn" data-hscancel>取消</button><button class="btn-primary hf-fbtn" data-hsok>确定</button>`,
    });
    let on = !!st.settings.habitInToday;
    const box = m.body.querySelector("[data-hsin]");
    box.onclick = () => { on = !on; box.classList.toggle("on", on); };
    m.foot.querySelector("[data-hscancel]").onclick = () => m.close();
    m.foot.querySelector("[data-hsok]").onclick = () => {
      st.settings.habitInToday = on; S.save(); m.close(); render();
    };
  }
  
  function openHabitDetailMore(anchorEl, habitId) {
    const h = st.habits.find((x) => x.id === habitId);
    if (!h) return;
    const el = anchorEl || document.querySelector("[data-action='habit-more']");
    const item = (act, ic, txt, cls) => `<button class="mi ${cls || ""}" data-hdm="${act}">${ic ? h_icon(ic) : ""}${txt}</button>`;
    const html = h.archived
      ? `<div class="menu">${item("recover", "Ic.Habit.Recover", "恢复习惯")}${item("delete", "Ic.ProjectList.Delete", "删除", "danger")}</div>`
      : `<div class="menu">
          ${item("edit", "Ic.Habit.Edit", "编辑")}
          ${item("focus", "Ic.Habit.Focus", "开始专注")}
          ${item("style", "Ic.Habit.CardStyle", "打卡样式")}
          ${item("archive", "Ic.Habit.Archive", "归档")}
          ${item("delete", "Ic.ProjectList.Delete", "删除", "danger")}
        </div>`;
    const p = popover(el, html, { alignRight: true, cls: "hb-more" });
    p.querySelectorAll("[data-hdm]").forEach((b) => b.onclick = () => {
      const k = b.dataset.hdm;
      closePopover();
      if (k === "edit") return openHabitDialog(h.id);
      if (k === "focus") {
        navigate("focus");
        st.focus.habitId = h.id; st.focus.habitName = h.name; S.save();
        return setTimeout(() => renderFocus(), 20);
      }
      if (k === "style") {
        const p2 = popover(el, `<div class="menu">
          <button class="mi ${h.style !== 2 ? "on" : ""}" data-hst="1">对勾</button>
          <button class="mi ${h.style === 2 ? "on" : ""}" data-hst="2">习惯图标</button>
        </div>`, { alignRight: true, cls: "hb-more" });
        p2.querySelectorAll("[data-hst]").forEach((x) => x.onclick = () => {
          h.style = Number(x.dataset.hst); S.save(); closePopover(); render();
        });
        return;
      }
      if (k === "archive") { h.archived = true; S.save(); st.ui.selectedHabit = null; S.save(); toast("已归档"); return render(); }
      if (k === "recover") { h.archived = false; S.save(); toast("已恢复"); return render(); }
      if (k === "delete") {
        confirmDialog("删除习惯", "确定删除这个习惯吗？以前辛苦累积的数据都会被删掉。", "删除", () => {
          st.habits = st.habits.filter((x) => x.id !== h.id);
          st.ui.selectedHabit = null; S.save(); render();
        });
      }
    });
  }

  function exportHabits() {
    const rows = [["name", "icon", "type", "goal", "unit", "step", "checkinCount", "streak", "createdAt"]];
    st.habits.forEach((h) => rows.push([
      h.name, h.icon, h.type || "boolean", h.goal || 1, h.unit || "次", h.step == null ? 0 : h.step,
      (h.log || []).length, S.habitStreak(h), h.createdAt || "",
    ]));
    const csv = rows.map((r) => r.map((c) => `"${String(c == null ? "" : c).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    download(`Habits_${S.today().replace(/-/g, "")}.csv`, "\uFEFF" + csv, "text/csv;charset=utf-8");
    toast("已导出习惯");
  }
  function h_icon(n) { return icon(n, 16); }

  
  /* step > 0 = 自动累加(Auto)，step == 0 = 一次性完成(CompletedAll)，step < 0 = 手动记录(Manual) */
  function habitRealType(h) {
    if ((h.type || "check") !== "count") return "bool";
    const s = h.step == null ? 0 : Number(h.step);
    return s > 0 ? "auto" : s === 0 ? "all" : "manual";
  }
  function habitUnitText(h) { return h.unit || "次"; }

  function openHabitCheckIn(habitId, day, anchorEl) {
    const h = st.habits.find((x) => x.id === habitId);
    if (!h) return;
    const d = day || S.today();
    const rt = habitRealType(h);
    const done = S.habitDayChecked(h, d);
    const status = done ? 2 : 0;
    const autoAmt = `+${h.step || 1} ${habitUnitText(h)}`;

    let act = "";
    if (rt === "bool" || rt === "all") {
      act = done
        ? `<button class="hc-btn line" data-hcact="reset">重置</button>`
        : `<button class="hc-btn save" data-hcact="checkin">我做到了</button>`;
    } else if (rt === "auto") {
      act = done
        ? `<div class="hc-grid3">
            <button class="hc-btn save" data-hcact="auto">${esc(autoAmt)}</button>
            <button class="hc-btn line" data-hcact="manual">手动记录</button>
            <button class="hc-btn line" data-hcact="reset">重置</button>
          </div>`
        : `<div class="hc-grid2">
            <button class="hc-btn save" data-hcact="auto">${esc(autoAmt)}</button>
            <button class="hc-btn line" data-hcact="manual">手动记录</button>
          </div>`;
    } else {
      act = done
        ? `<div class="hc-grid2">
            <button class="hc-btn save" data-hcact="manual">手动记录</button>
            <button class="hc-btn line" data-hcact="reset">重置</button>
          </div>`
        : `<button class="hc-btn save" data-hcact="manual">手动记录</button>`;
    }

    const val = S.habitDayValue(h, d);
    const goal = h.target || 1;
    const ratio = Math.min(100, Math.round((val / goal) * 100));
    const bar = rt === "bool" ? "" : `
      <div class="hc-prog">
        <div class="hc-progtxt">${val} / ${goal} ${esc(habitUnitText(h))}</div>
        <div class="hc-bar"><i style="width:${ratio}%;background:${h.color || "var(--accent)"}"></i></div>
      </div>`;

    const el = anchorEl || document.querySelector(`[data-habitck="${habitId}|${d}"]`) || document.body;
    const p = popover(el, `
      <div class="hc-win">
        <div class="hc-head">
          <div class="hc-avatar" style="background:${h.color || "var(--accent)"}">${h.icon || "✅"}</div>
          <div class="hc-name">${esc(h.name)}</div>
        </div>
        ${bar}
        <div class="hc-acts">${act}</div>
      </div>`, { cls: "hc-pop" });
    p.querySelectorAll("[data-hcact]").forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      const k = b.dataset.hcact;
      if (k === "checkin") {
        S.habitAdd(h.id, d, 1);
        if (st.settings.sound) playSound("pop.wav", 0.4);
        closePopover(); render();
        habitAfterCheckIn(h, d, true);
      } else if (k === "auto") {
        S.habitAdd(h.id, d, h.step || 1);
        if (st.settings.sound) playSound("pop.wav", 0.4);
        closePopover(); render();
        habitAfterCheckIn(h, d, true);
      } else if (k === "reset") {
        S.habitReset(h.id, d);
        closePopover(); render();
      } else if (k === "manual") {
        openManualRecord(h, d, b);
      }
    });
  }

  
  function openManualRecord(h, day, anchorEl) {
    const p = popover(anchorEl || document.body, `
      <div class="mr-win">
        <div class="mr-row">
          <span>增加</span>
          <input class="mr-input" type="number" step="any" placeholder="数量" />
          <span class="mr-unit">${esc(habitUnitText(h))}</span>
        </div>
        <div class="mr-foot">
          <button class="hc-btn save" data-mrok>确定</button>
          <button class="hc-btn line" data-mrcancel>取消</button>
        </div>
      </div>`, { cls: "mr-pop" });
    const inp = p.querySelector(".mr-input");
    inp.focus();
    const ok = () => {
      const v = Number(inp.value);
      if (!isFinite(v) || v === 0) { inp.focus(); return; }
      S.habitAdd(h.id, day, v);
      if (st.settings.sound) playSound("pop.wav", 0.4);
      closePopover(); render();
    };
    p.querySelector("[data-mrok]").onclick = (e) => { e.stopPropagation(); ok(); };
    p.querySelector("[data-mrcancel]").onclick = (e) => { e.stopPropagation(); closePopover(); };
    inp.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") ok();
      if (e.key === "Escape") closePopover();
    });
  }

  
  const QUAD_DEF = QUADS.map((q) => ({ level: q.level, prio: q.p, color: q.color, title: q.title }));
  function quadName(q) {
    const c = S.matrixQuad(q.level);
    return (c && c.name) || q.title;
  }
  function matrixRuleSummary(rule) {
    const r = rule || {};
    const segs = [];
    if (r.lists && r.lists.length) {
      segs.push(r.lists.length === 1 ? (S.listById(r.lists[0]) || {}).name : `${r.lists.length} 个清单`);
    }
    if (r.tags && r.tags.length) segs.push(r.tags.join("、"));
    if (r.dates && r.dates.length) {
      segs.push(r.dates.map((k) => (FD_DATE_OPTS.find((o) => o[0] === k) || [, k])[1]).join("、"));
    }
    if (r.prios && r.prios.length) {
      const nm = { 2: "高", 1: "中", 3: "低", 0: "无" };
      const t = r.prios.map((p) => nm[p] || "").filter(Boolean).join("、");
      if (t) segs.push(t);
    }
    if (r.assignees && r.assignees.length) segs.push("未指派");
    if (r.types && r.types.length) segs.push(r.types.map((x) => (x === "note" ? "笔记" : "任务")).join("、"));
    return segs.length ? segs.join(" & ") : "全部";
  }

  function renderMatrix() {
    const quads = QUAD_DEF.map((q) => {
      const c = S.matrixQuad(q.level) || {};
      const rule = c.rule || {};
      return {
        ...q, name: c.name || "",
        items: st.tasks.filter((t) => !t.deleted && !isArchived(t.listId)
          && (st.ui.matrixShowDone || !t.completed) && S.matchNormal(t, rule)),
      };
    });
    $("#view").innerHTML = `
      <div class="mx-root">
        <div class="mx-head">
          <div class="mx-title" data-mxtitle><b>四象限</b>${st.matrix.profiles.length > 1 ? icon("Ic.Common.DownArrow", 12) : ""}</div>
          <div class="mx-tools">
            <button class="icon-btn sync-ico" data-action="sync" title="同步">${icon("Ic.Tabbar.Sync", 20)}</button>
            <button class="icon-btn" data-action="matrix-add" title="新建任务">${icon("Ic.ProjectList.Add", 20)}</button>
            <button class="icon-btn" data-action="matrix-manage" title="管理视图">${icon("Ic.ProjectList.Filter", 20)}</button>
            <button class="icon-btn" data-action="matrix-more" title="更多">${icon("Ic.ProjectList.More", 20)}</button>
          </div>
        </div>
        <div class="mx-canvas">
          ${quads.map((q) => `
            <div class="mx-quad" data-quad="${q.level}" data-quadprio="${q.prio}">
              <div class="mx-qhead">
                <span class="mx-qicon" style="color:${q.color}">${icon("MatrixIconQuadrant" + q.level, 16)}</span>
                <span class="mx-qtitle" style="color:${q.color}">${esc(quadName(q))}</span>
                <span class="mx-qcount">${q.items.length}</span>
                <button class="icon-btn xs" data-quadadd="${q.prio}" title="添加任务">${svgPlus(14)}</button>
              </div>
              <div class="mx-qlist">
                ${q.items.length ? q.items.slice(0, 30).map((t) => `
                  <div class="mx-task" draggable="true" data-task="${t.id}" data-mxtask="${t.id}">
                    <button class="mx-check" data-check="${t.id}"></button>
                    <span class="mx-tname">${esc(t.title)}</span>
                    ${t.due ? `<span class="mx-tdate ${S.diffDays(t.due, S.today()) < 0 ? "od" : ""}">${esc(S.dueLabel(t.due, t.dueTime))}</span>` : ""}
                  </div>`).join("")
                : `<div class="mx-empty">没有任务</div>`}
              </div>
            </div>`).join("")}
        </div>
      </div>`;
    /* 标题下拉只在多视图时出现（MatrixContainer.OnTitleClick：Count > 1 才弹 ViewPopup） */
    const mt = $("[data-mxtitle]");
    if (mt && st.matrix.profiles.length > 1) {
      mt.onclick = () => {
        const p = popover(mt, st.matrix.profiles.map((x) => `<button class="mi ${x.id === st.matrix.activeId ? "on" : ""}" data-mxview="${x.id}">
          <span class="mi-check">${x.id === st.matrix.activeId ? icon("Ic.Common.Completed", 14) : ""}</span>${esc(x.name || "四象限")}</button>`).join(""), {});
        p.querySelectorAll("[data-mxview]").forEach((b) => b.onclick = () => {
          st.matrix.activeId = b.dataset.mxview;
          S.save(); closePopover(); render();
        });
      };
    }
  }

  
  const CD_TYPES = [
    { k: "all", n: "全部" },
    { k: "countdown", n: "倒数日" },
    { k: "anniversary", n: "纪念日" },
    { k: "birthday", n: "生日" },
  ];
  const CD_STYLES = [
    { k: "normal", n: "简约" }, { k: "calendar", n: "日历" },
    { k: "gradient", n: "渐变" }, { k: "image", n: "图片" },
  ];
  function cdTarget(c) {
    if (c.repeat && c.repeat !== "none" && c.date < S.today()) return cdNextRepeat(c);
    return c.date;
  }
  function cdRawDelta(c) {
    return S.diffDays(c.date, S.today());
  }
  function cdDelta(c) {
    return S.diffDays(cdTarget(c), S.today());
  }
  
  function cdAgeText(c) {
    if (!c || c.type !== "birthday" || !c.showAge) return "";
    if (!c.repeat || c.repeat !== "yearly") return "";
    const t = new Date(`${cdTarget(c)}T00:00:00`);
    const b = new Date(`${c.date}T00:00:00`);
    if (t.getFullYear() < b.getFullYear()) return "";
    let n = t.getFullYear() - b.getFullYear();
    const ann = new Date(b.getTime());
    ann.setFullYear(b.getFullYear() + n);
    if (ann > t) n--;
    if (n <= 0) return "";
    return n === 1 ? " (1岁)" : ` (${n}岁)`;
  }
  
  function cdDateText(c, d) {
    /* DateText 用的是 GetTargetDate（重复倒数日显示「下一次」的日期） */
    const s = String(cdTarget(c)).replace(/-/g, "/");
    if (d === 0) return s;
    return d > 0 ? `距离 ${s} 还有` : `距离 ${s} 已经`;
  }
  /* 一次重复的下一个日期（RepeatCalculator.GetCountdownRepeatNextDate 的本地版） */
  function cdNextRepeat(c) {
    const base = new Date(`${c.date}T00:00:00`);
    const today = new Date(`${S.today()}T00:00:00`);
    const rep = c.repeat || "none";
    const step = (dt, n) => {
      const x = new Date(dt);
      if (rep === "yearly") x.setFullYear(x.getFullYear() + n);
      else if (rep === "monthly") x.setMonth(x.getMonth() + n);
      else if (rep === "weekly") x.setDate(x.getDate() + 7 * n);
      else if (rep === "daily") x.setDate(x.getDate() + n);
      return x;
    };
    let n = 0, next = base;
    while (next < today && n < 400) { n++; next = step(base, n); }
    const p2 = (v) => String(v).padStart(2, "0");
    return `${next.getFullYear()}-${p2(next.getMonth() + 1)}-${p2(next.getDate())}`;
  }
  
  function cdTimerOn(c) {
    if (!(cdRawDelta(c) < 0)) return false;
    return !!c.repeat && c.repeat !== "none";
  }
  /* DateHoverText（713-750）：CountDown →「距离 {日期} 已经 {n} 天」；
     CountUp →「距离 {下次重复日期} 还有 {n} 天」（文案取自 xx_days_since / xx_days_until） */
  function cdHoverText(c) {
    const d = cdRawDelta(c);
    const s = String(c.date).replace(/-/g, "/");
    if ((c.timer || "countdown") === "countup") {
      const next = cdNextRepeat(c);
      const n = S.diffDays(next, S.today());
      if (n < 0) return "";
      return `距离 ${next.replace(/-/g, "/")} 还有 ${n} 天`;
    }
    const n = -d;
    return n > 1 ? `距离 ${s} 已经 ${n} 天` : `距离 ${s} 已经 1 天`;
  }
  /* GetNumberLengthFontSize：len 为数字总位数 */
  function cdNumberFont(len) {
    if (len <= 1) return 55;
    if (len <= 3) return 46;
    if (len <= 5) return 42;
    return 40;
  }
  /* CardSizeConverter：槽位 slot = inner/n，卡片视觉宽 = slot - 20（卡片自带 10 边距） */
  function cdCardSize(count, avail) {
    const W = Math.max(320, avail);
    const large = W > 1591 && count >= 6;
    const baseH = large ? 232 : 171;
    const minW = large ? 251 : 228;
    const inner = W - 20;
    let cols = Math.floor((inner + 10) / (minW + 10));
    if (cols < 1) cols = 1;
    const n = Math.min(cols, count || 1);
    let slot = n <= 1 ? Math.min(inner, 310) : inner / n;
    if (n <= 3) slot = Math.min(slot, 310);
    if (count <= n) slot = Math.min(slot, 310);
    if (count === 1) slot = 310;
    const cardW = Math.max(180, slot - 20);
    let cardH = baseH;
    const ratio = cardW / (baseH - 20 - 5);
    if (ratio > 1.6) cardH = cardW / 1.6 + 25;
    if (ratio < 1.3333333) cardH = cardW / 1.3333333 + 20;
    if (count === 1) cardH = 193.75;
    return { w: cardW, h: cardH, cols: Math.max(1, n) };
  }
  function cdCardBg(c, sc) {
    if (c.style === "image" && c.image) return `background-image:url('${c.image}');background-size:cover;background-position:center;color:#fff;`;
    if (c.style === "gradient") return `background:linear-gradient(160deg, ${shade(c.color, 24)}, ${c.color});color:#fff;`;
    if (c.style === "calendar") return `background:#fff;color:${c.color};`;
    return `background:${c.bg && c.bg !== "white" ? c.bg : "#fff"};color:${c.color};`;
  }

  function renderCountdown() {
    const filter = st.ui.cdFilter || "all";
    const all = st.countdowns.filter((c) => filter === "all" || (c.type || "countdown") === filter);
    const list = all.slice().sort((a, b) => {
      if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      if (st.ui.cdSort === "created") return 0;
      return Math.abs(cdDelta(a)) - Math.abs(cdDelta(b));
    });
    const avail = Math.max(320, ($("#view").clientWidth || 800) - 12);
    const size = cdCardSize(list.length, avail);
    const sc = size.h / 191;

    $("#view").innerHTML = `
      <div class="cd-root">
        <div class="cd-head">
          <button class="cd-title" data-cdfiltermenu>
            <b>倒数纪念日</b>${icon("Ic.Common.DownArrow", 12)}
          </button>
          <div class="cd-tools">
            <button class="icon-btn" data-action="add-countdown" title="新增倒数日">${icon("Ic.ProjectList.Add", 20)}</button>
            <button class="icon-btn" data-action="countdown-more" title="更多">${icon("Ic.ProjectList.More", 20)}</button>
          </div>
        </div>
        <div class="cd-group">
          <button class="cd-grouptitle" data-cdfiltermenu>
            ${CD_TYPES.find((t) => t.k === filter).n}${icon("Ic.Common.DownArrow", 10)}
          </button>
        </div>
        <div class="cd-scroll">
          ${list.length ? `<div class="cd-grid" style="grid-template-columns:repeat(${size.cols},${size.w.toFixed(1)}px);grid-auto-rows:${size.h.toFixed(1)}px;--cd-sc:${sc.toFixed(4)}">
            ${list.map((c) => {
              const d = cdDelta(c);
              const passed = d < 0;
              const abs = Math.abs(d);
              const isToday = d === 0;
              const numTxt = isToday ? "今天" : String(abs);
              const fs = isToday ? 44 : cdNumberFont(String(abs).length);
              const unit = isToday ? "" : "天";
              /* 重复倒数日过期后进入 timer 模式：悬停 0.25s 后日期文案交叉淡入 */
              const timerOn = cdTimerOn(c);
              return `<div class="cd-card" data-cd="${c.id}"${timerOn ? ' data-timer="1"' : ""} style="${cdCardBg(c, sc)}">
                <div class="cd-title-txt">${c.icon ? `<span class="cd-ico">${c.icon}</span>` : ""}${esc(c.name)}${esc(cdAgeText(c))}</div>
                <div class="cd-num">
                  ${passed ? `<span class="cd-prefix">已过</span>` : ""}
                  <span class="cd-numval" style="font-size:${(fs * sc).toFixed(1)}px">${numTxt}</span>
                  ${unit ? `<span class="cd-unit" style="font-size:${(18 * sc).toFixed(1)}px">${unit}</span>` : ""}
                </div>
                <div class="cd-date"${c.remark ? ` data-cdrem="${c.id}"` : ""}>
                  ${c.remark ? esc(c.remark) : `<span class="cd-dt">${esc(cdDateText(c, d))}</span>${timerOn ? `<span class="cd-dh">${esc(cdHoverText(c))}</span>` : ""}`}
                </div>
                <div class="cd-ops">
                  <button class="cd-op ${c.pinned ? "on" : ""}" data-cdpin="${c.id}" title="置顶">${icon("Ic.Countdown.Topmost", 18)}</button>
                  <button class="cd-op" data-cdmore="${c.id}" title="更多">${icon("Ic.ProjectList.More", 18)}</button>
                </div>
              </div>`;
            }).join("")}</div>`
            : `<div class="cd-empty"><div class="art">🗓</div><div>还没有${CD_TYPES.find((t) => t.k === filter).n}，点右上角 + 添加</div></div>`}
        </div>
      </div>`;
  }

  /* 类型筛选（GroupTitle 下拉） */
  function openCdFilterMenu(anchorEl) {
    const el = anchorEl || document.querySelector("[data-cdfiltermenu]");
    if (!el) return;
    const cur = st.ui.cdFilter || "all";
    const p = popover(el, `
      <div class="menu">
        ${CD_TYPES.map((t) => `<button class="mi ${t.k === cur ? "on" : ""}" data-cdt="${t.k}">
          <span class="mi-check">${t.k === cur ? icon("Ic.Common.Completed", 14) : ""}</span>${t.n}</button>`).join("")}
      </div>`, { cls: "cd-filtermenu" });
    p.querySelectorAll("[data-cdt]").forEach((b) => b.onclick = () => {
      st.ui.cdFilter = b.dataset.cdt; S.save(); closePopover(); render();
    });
  }

  
  function openCdMore(id, anchorEl) {
    const el = anchorEl || document.querySelector(`[data-cdmore="${id}"]`);
    if (!el) return;
    const c = st.countdowns.find((x) => x.id === id);
    if (!c) return;
    const p = popover(el, `
      <div class="menu">
        <button class="mi" data-cdm="edit">${icon("Ic.Countdown.Edit", 16)}编辑</button>
        <button class="mi" data-cdm="style">${icon("Ic.Countdown.Appearance", 16)}样式</button>
        <button class="mi" data-cdm="remark">${icon("Ic.Countdown.Edit", 16)}备注</button>
        <div class="sep"></div>
        <button class="mi" data-cdm="archive">${icon("Ic.Countdown.Archive", 16)}归档</button>
        <button class="mi danger" data-cdm="delete">${icon("Ic.Countdown.Delete", 16)}删除</button>
      </div>`, { alignRight: true });
    p.querySelectorAll("[data-cdm]").forEach((b) => b.onclick = () => {
      const k = b.dataset.cdm;
      closePopover();
      if (k === "edit") return openCountdownDialog(id);
      if (k === "style") return openCdStyleDialog(id);
      if (k === "remark") return openCdRemark(id);
      if (k === "archive") { c.archived = true; S.save(); render(); return; }
      if (k === "delete") { st.countdowns = st.countdowns.filter((x) => x.id !== id); S.save(); render(); }
    });
  }

  
  function openCdStyleDialog(id) {
    const c = st.countdowns.find((x) => x.id === id);
    if (!c) return;
    const m = openModal(`
      <div class="cd-styles">
        ${CD_STYLES.map((s) => `<button class="cd-style ${(c.style || "normal") === s.k ? "on" : ""}" data-cdstyle="${s.k}">
          <span class="preview ${s.k}"></span><span>${s.n}</span></button>`).join("")}
      </div>
      <div class="form-row" style="margin-top:14px"><label>主色</label>
        <div class="swatches">${ACCENTS.slice(0, 10).map((x) => `<button class="swatch ${c.color === x ? "on" : ""}" data-cdcol="${x}" style="background:${x};color:${x}"></button>`).join("")}</div>
      </div>`, {
      title: "卡片样式",
      footer: `<button class="btn-ghost" data-cdscancel>取消</button><button class="btn-primary" data-cdssave>保存</button>`,
    });
    let style = c.style || "normal";
    let color = c.color;
    m.body.querySelectorAll("[data-cdstyle]").forEach((b) => b.onclick = () => {
      style = b.dataset.cdstyle;
      m.body.querySelectorAll("[data-cdstyle]").forEach((x) => x.classList.toggle("on", x === b));
    });
    m.body.querySelectorAll("[data-cdcol]").forEach((b) => b.onclick = () => {
      color = b.dataset.cdcol;
      m.body.querySelectorAll("[data-cdcol]").forEach((x) => x.classList.toggle("on", x === b));
    });
    m.foot.querySelector("[data-cdscancel]").onclick = () => m.close();
    m.foot.querySelector("[data-cdssave]").onclick = () => {
      Object.assign(c, { style, color }); S.save(); m.close(); render();
    };
  }

  
  function openCdRemark(id) {
    const c = st.countdowns.find((x) => x.id === id);
    if (!c) return;
    const m = openModal(`
      <textarea class="mini-area" data-cdremark maxlength="200" placeholder="写点什么…">${esc(c.remark || "")}</textarea>`, {
      title: "备注",
      footer: `<button class="btn-ghost" data-cdrcancel>取消</button><button class="btn-primary" data-cdrsave>保存</button>`,
    });
    m.foot.querySelector("[data-cdrcancel]").onclick = () => m.close();
    m.foot.querySelector("[data-cdrsave]").onclick = () => {
      c.remark = m.body.querySelector("[data-cdremark]").value.trim();
      S.save(); m.close(); render();
    };
  }

  
  const TLM_LINE_H = 40;
  const TLM_GROUP_W = 140;
  const TLM_HEAD_H = 28;
  const TLM_HEAD_WEEK_H = 42;
  const TLM_TAIL_LINES = 3;   
  const TLM_DAY_W = { 1: 216, 2: 180, 3: 144, 4: 108, 5: 72, 6: 56, 7: 44, 8: 32, 9: 20 };
  const TLM_WD = ["日", "一", "二", "三", "四", "五", "六"];

  function tlmRange() { return st.ui.tlmRange || "day"; }
  function tlmOneDay() {
    const k = tlmRange();
    return k === "day" ? TLM_DAY_W[4] : k === "week" ? TLM_DAY_W[7] : TLM_DAY_W[9];
  }
  function tlmPivotDate() {
    const p = st.ui.tlPivot;
    const d = p ? new Date(p + "T00:00:00") : dayStart(new Date());
    return isNaN(d.getTime()) ? dayStart(new Date()) : d;
  }
  /* 画布起点 = 所在周周一（MoveSpan：startDate.AddDays((int)(startDate.DayOfWeek - 1) * -1)） */
  function tlmStartKey() {
    const d = tlmPivotDate();
    return S.addDays(S.dateKey(d), -((d.getDay() + 6) % 7));
  }
  
  function tlmCols(viewW) {
    const avail = Math.max(200, viewW - TLM_GROUP_W);
    return Math.max(7, Math.ceil(avail / tlmOneDay() / 7) * 7);
  }
  
  function tlmShift(dir, cols) {
    const step = Math.max(1, Math.round((cols * 2) / 3));
    st.ui.tlPivot = S.addDays(S.dateKey(tlmPivotDate()), dir * step);
  }
  function tlmRangeName() {
    const k = tlmRange();
    return k === "day" ? "日" : k === "week" ? "周" : "月";
  }
  function tlmGroupOpen(id) { return !(st.ui.tlmClosed || []).includes(id); }
  let tlmScrollX = null;   /* 横向滚动位置；null = 下次渲染重新定位到今天 */

  function renderTimeline() {
    const viewW = ($("#view") && $("#view").clientWidth) || 900;
    const oneDay = tlmOneDay();
    const days = tlmCols(viewW);
    const start = tlmStartKey();
    const endKey = S.addDays(start, days - 1);
    const totalW = days * oneDay;
    const todayKey = S.today();
    const showWeek = !!st.settings.showWeek;
    const headH = showWeek ? TLM_HEAD_WEEK_H : TLM_HEAD_H;

    /* 当前范围、且日期落在画布区间内的任务（与列表同源过滤） */
    const pool = filteredTasks().filter((t) => t.due && t.due >= start && t.due <= endKey && !isArchived(t.listId));
    const usePrio = st.ui.tlGroupBy === "priority";
    const PRIO_DEF = [
      { p: 2, name: "高优先级", color: "#E13E39" },
      { p: 1, name: "中优先级", color: "#FAA80C" },
      { p: 0, name: "无优先级", color: "#8A8A8A" },
      { p: 3, name: "低优先级", color: "#4772FA" },
    ];
    const groups = [];
    const seen = new Map();
    pool.forEach((t) => {
      let id, name, color, order;
      if (usePrio) {
        const d = PRIO_DEF.find((x) => x.p === (t.priority || 0)) || PRIO_DEF[2];
        id = "p" + d.p; name = d.name; color = d.color; order = d.p;
      } else {
        const l = S.listById(t.listId) || { id: "inbox", name: "收集箱", color: "" };
        id = l.id || "inbox"; name = l.name; color = l.color || "#4772FA";
        order = l.sortOrder || 0;
      }
      if (!seen.has(id)) {
        seen.set(id, { id, name, color, order, open: tlmGroupOpen(id), tasks: [] });
        groups.push(seen.get(id));
      }
      seen.get(id).tasks.push(t);
    });
    if (usePrio) groups.sort((a, b) => a.order - b.order);
    else groups.sort((a, b) => (a.order - b.order) || String(a.name).localeCompare(String(b.name)));

    /* 行打包（SortInternal）：组头独占第一行，任务按开始日排序后能接上就复用同一行 */
    let line = 0;
    groups.forEach((g) => {
      const items = g.tasks.map((t) => {
        const s0 = t.start && t.start <= t.due ? t.start : t.due;
        return { t, s0, i0: S.diffDays(s0, start), i1: S.diffDays(t.due, start) };
      }).sort((a, b) => (a.i0 - b.i0) || (a.i1 - b.i1) || ((a.t.sortOrder || 0) - (b.t.sortOrder || 0)));
      g.line = line;
      if (!g.open) { g.rows = []; g.h = TLM_LINE_H; line += 1; return; }
      const ends = [];
      items.forEach((it) => {
        let r = ends.findIndex((e) => e < it.i0);
        if (r < 0) { r = ends.length; ends.push(it.i1); } else ends[r] = it.i1;
        it.row = r;
      });
      g.rows = items;
      g.h = (1 + ends.length) * TLM_LINE_H;
      line += 1 + ends.length;
    });
    const bodyH = (line + TLM_TAIL_LINES) * TLM_LINE_H;
    
    const showGroup = groups.length > 1;
    const leftW = showGroup ? TLM_GROUP_W : 0;

    /* 头部日期列：日宽 < 28（month 档）时只画每周首日 */
    const headCells = [];
    const sparse = oneDay < 28;
    for (let i = 0; i < days; i++) {
      if (sparse && i % 7 !== 0) continue;
      const key = S.addDays(start, i);
      const d = new Date(key + "T00:00:00");
      const wd = d.getDay();
      const weekend = wd === 0 || wd === 6;
      const today = key === todayKey;
      headCells.push(`<div class="tlm-hd ${weekend ? "we" : ""} ${today ? "on" : ""}"
        style="left:${i * oneDay}px;width:${sparse ? oneDay * 7 : oneDay}px;height:${headH}px">
        ${showWeek || sparse ? `<b>${TLM_WD[wd]}</b>` : ""}
        <span>${d.getDate()}</span></div>`);
    }

    /* 周末底 + 组分隔线 + 今天竖线 */
    const bg = [];
    for (let i = 0; i < days; i++) {
      const wd = new Date(S.addDays(start, i) + "T00:00:00").getDay();
      if (wd === 0 || wd === 6) bg.push(`<i class="tlm-we" style="left:${i * oneDay}px;width:${oneDay}px"></i>`);
    }
    groups.forEach((g) => { if (g.line > 0) bg.push(`<i class="tlm-gl" style="top:${g.line * TLM_LINE_H}px"></i>`); });
    const todayIdx = S.diffDays(todayKey, start);
    const todayVisible = todayIdx >= 0 && todayIdx < days;
    if (todayVisible) bg.push(`<i class="tlm-now" style="left:${todayIdx * oneDay + oneDay / 2 - 1}px"></i>`);

    const groupHtml = groups.map((g) => `<div class="tlm-grp${g.open ? "" : " closed"}" style="height:${g.h}px">
        <div class="tlm-ghd" data-tlgfold="${esc(g.id)}">
          <span class="tlm-gfold">${icon("Ic.Common.DownArrow", 12)}</span>
          <span class="tlm-gname" title="${esc(g.name)}">${esc(g.name)}</span>
        </div>
      </div>`).join("");

    /* 任务条（TimelineCellInline + SetColor/SetWidth/SetLine）
       文字不限在色块内：TimelineTextConverter 只有在撞到同行下一张卡片时才按 MaxWidth 截断 */
    const cellHtml = [];
    groups.forEach((g) => {
      if (!g.open) return;
      const byRow = new Map();
      g.rows.forEach((it) => {
        if (!byRow.has(it.row)) byRow.set(it.row, []);
        byRow.get(it.row).push(it);
      });
      byRow.forEach((arr) => arr.sort((a, b) => a.i0 - b.i0));
      g.rows.forEach((it) => {
        const a = Math.max(0, it.i0), b = Math.min(days - 1, it.i1);
        if (b < 0 || a > days - 1) return;
        const left = a * oneDay + 2;
        /* SetWidth：max(天数×日宽 − 4, 6)，再扣内衬左右各 2 */
        const w = Math.max(Math.max((b - a + 1) * oneDay - 4, 6) - 4, 2);
        const color = g.color || "#4772FA";
        const cn = parseInt(String(color).slice(1), 16);
        const gray = (0.299 * (cn >> 16) + 0.587 * ((cn >> 8) & 255) + 0.114 * (cn & 255)) / 255;
        const alpha = it.t.completed ? 0.2 : (gray < 0.5 ? 0.4 : 0.6);
        /* 文字可用宽度：到同行下一张卡片左缘为止（没有下一张则到画布右缘） */
        const rowArr = byRow.get(it.row);
        const nx = rowArr[rowArr.indexOf(it) + 1];
        const limit = nx ? Math.max(0, nx.i0 * oneDay + 2 - left) : Math.max(0, totalW - left);
        const tw = Math.max(0, limit - 16);
        cellHtml.push(`<div class="tlm-cell${it.t.completed ? " done" : ""}"
          data-task="${it.t.id}" data-s="${it.s0}" data-d="${it.t.due}" title="${esc(it.t.title)}"
          style="left:${left}px;top:${(g.line + it.row) * TLM_LINE_H + 6}px;width:${w}px">
          <i class="tlm-bg" style="background:${hexA(color, alpha)}"></i>
          <i class="tlm-rz l" data-rz="start"></i>
          <span class="tlm-ct" style="max-width:${tw}px">${esc(String(it.t.title || ""))}</span>
          <i class="tlm-rz r" data-rz="end"></i>
        </div>`);
      });
    });
    if (!pool.length) cellHtml.push(`<div class="tlm-empty">当前范围内没有带日期的任务</div>`);

    const year = new Date(start + "T00:00:00").getFullYear();

    
    const arrOn = !!st.ui.tlArrange;
    const arrOver = !!st.ui.tlArrangeOverdue;
    let arrHtml = "";
    if (arrOn) {
      const arrPool = arrOver
        ? filteredTasks().filter((t) => t.due && t.due < todayKey && !t.completed)
        : filteredTasks().filter((t) => !t.due);
      const arrGroups = [];
      const arrSeen = new Map();
      arrPool.forEach((t) => {
        const l = S.listById(t.listId) || { id: "inbox", name: "收集箱", color: "" };
        const id = l.id || "inbox";
        if (!arrSeen.has(id)) { arrSeen.set(id, { id, name: l.name, color: l.color || "#4772FA", order: l.sortOrder || 0, tasks: [] }); arrGroups.push(arrSeen.get(id)); }
        arrSeen.get(id).tasks.push(t);
      });
      arrGroups.sort((a, b) => (a.order - b.order) || String(a.name).localeCompare(String(b.name)));
      const arrBody = arrGroups.length ? arrGroups.map((g) => `<div class="tlm-arr-grp">
          <div class="tlm-arr-ghd"><span class="ar">${icon("Ic.Common.DownArrow", 12)}</span><span class="nm">${esc(g.name)}</span></div>
          ${g.tasks.map((t) => {
            const cn2 = parseInt(String(g.color).slice(1), 16);
            const gray2 = (0.299 * (cn2 >> 16) + 0.587 * ((cn2 >> 8) & 255) + 0.114 * (cn2 & 255)) / 255;
            const al = gray2 < 0.5 ? 0.4 : 0.6;
            return `<div class="tlm-arr-row" draggable="true" data-task="${t.id}" data-arrtask="${t.id}">
              <i class="bg" style="background:${hexA(g.color, al)}"></i>
              <span class="tt">${esc(t.title)}</span>
              ${arrOver ? `<span class="due">${tlmMDay(t.due)}</span>` : ""}
            </div>`;
          }).join("")}
        </div>`).join("")
        : `<div class="tlm-arr-empty"><div class="art">🗂</div><div class="txt">${arrOver ? "当前没有已过期任务需要安排" : "当前没有无日期任务需要安排"}</div></div>`;
      arrHtml = `<div class="tlm-arr" style="top:${72 + headH}px">
        <div class="tlm-arr-head">
          <span class="tlm-arr-t">安排任务</span>
          <div class="tlm-arr-acts">
            <button class="tlm-arr-ico" data-tlarr="filter" title="筛选">${icon("Ic.CalendarOM.FilterCondition", 16)}</button>
            <button class="tlm-arr-ico" data-tlarr="close" title="关闭">${icon("Ic.Common.Close", 16)}</button>
          </div>
        </div>
        <div class="tlm-arr-body">${arrBody}</div>
      </div>`;
    }

    /* 日列落点：拖任务到时间线上即改期（复用全局 [data-dropdate] 处理器） */
    const dzHtml = [];
    for (let i = 0; i < days; i++) {
      dzHtml.push(`<i class="tlm-dz" data-dropdate="${S.addDays(start, i)}" style="left:${i * oneDay}px;width:${oneDay}px"></i>`);
    }

    $("#view").innerHTML = `
      <div class="tlm-page">
        <div class="tlm-nav">
          <button class="tlm-fold" data-action="tlm-side" title="显示/隐藏侧栏">${icon("Ic.ProjectList.CollapseSide", 20)}</button>
          <div class="tlm-title">时间线</div>
          <div class="tlm-navacts">
            <button class="tlm-ico" data-tl="sort" title="分组和排序">${icon("Ic.TaskOM.Sort", 18)}</button>
            <button class="tlm-ico" data-tl="more" title="更多">${icon("Ic.ProjectList.More", 18)}</button>
          </div>
        </div>
        <div class="tlm-ctrl">
          <span class="tlm-year">${year}</span>
          <div class="tlm-ctrlr">
            <button class="tlm-pill" data-tl="today">今天</button>
            <button class="tlm-pill tlm-rangesel" data-tl="range">${tlmRangeName()}${icon("Ic.Common.DownArrow", 12)}</button>
          </div>
        </div>
        <div class="tlm-scroll">
          <div class="tlm-inner" style="width:${leftW + totalW}px">
            <div class="tlm-headrow" style="height:${headH}px">
              <div class="tlm-ghead" style="width:${leftW}px"></div>
              <div class="tlm-head" style="width:${totalW}px">${headCells.join("")}</div>
            </div>
            <div class="tlm-body" style="height:${bodyH}px">
              ${showGroup ? `<div class="tlm-gcol" style="width:${leftW}px">${groupHtml}</div>` : ""}
              <div class="tlm-canvas" data-oneday="${oneDay}" data-start="${start}" data-days="${days}" style="width:${totalW}px">
                ${bg.join("")}
                ${dzHtml.join("")}
                ${cellHtml.join("")}
              </div>
            </div>
          </div>
        </div>
        <button class="tlm-pagebtn l" data-tl="prev">${icon("Ic.Common.DownArrow", 12)}</button>
        <button class="tlm-pagebtn r" data-tl="next">${icon("Ic.Common.DownArrow", 12)}</button>
        ${arrHtml}
      </div>`;

    
    const sc = document.querySelector(".tlm-scroll");
    if (sc) {
      const view = sc.clientWidth - leftW;
      const max = Math.max(0, leftW + totalW - sc.clientWidth);
      if (tlmScrollX == null) {
        tlmScrollX = todayVisible ? Math.min(max, Math.max(0, todayIdx * oneDay - view / 3)) : 0;
      }
      sc.scrollLeft = Math.max(0, Math.min(max, tlmScrollX));
      sc.addEventListener("scroll", () => { tlmScrollX = sc.scrollLeft; });
    }
  }

  
  let tlmDrag = null;
  let tlmSkipUntil = 0;   
  let tlmSkipId = "";

  function tlmMDay(k) {
    const d = new Date(k + "T00:00:00");
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }
  function tlmTipText(g) {
    const n = S.diffDays(g.due, g.start) + 1;
    if (g.mode === "full") return `${tlmMDay(g.start)} - ${tlmMDay(g.due)}`;
    const k = g.mode === "start" ? g.start : g.due;
    return `${tlmMDay(k)} 周${TLM_WD[new Date(k + "T00:00:00").getDay()]}, ${n} 天`;
  }
  function tlmEndDrag() {
    const g = tlmDrag;
    tlmDrag = null;
    if (!g) return;
    document.body.classList.remove("tlm-dragging");
    if (g.tipEl) { g.tipEl.remove(); g.tipEl = null; }
    if (!g.moved) return;                 // 没位移 → 让 click 走「打开详情」
    tlmSkipUntil = performance.now() + 250;
    tlmSkipId = g.id;
    if (g.start !== g.s0 || g.due !== g.d0) S.updateTask(g.id, { start: g.start, due: g.due });
    const sc = document.querySelector(".tlm-scroll");
    const sx = sc ? sc.scrollLeft : 0;
    render();
    const sc2 = document.querySelector(".tlm-scroll");
    if (sc2) sc2.scrollLeft = sx;
  }

  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.pointerType === "touch") return;
    const cell = e.target.closest && e.target.closest(".tlm-cell");
    if (!cell) return;
    const canvas = cell.closest(".tlm-canvas");
    const t = canvas && st.tasks.find((x) => x.id === cell.dataset.task);
    if (!canvas || !t || !t.due) return;
    const rz = e.target.closest(".tlm-rz");
    const s0 = t.start && t.start <= t.due ? t.start : t.due;
    tlmDrag = {
      id: t.id, cell, canvas, t,
      mode: rz ? rz.dataset.rz : "full",
      oneDay: Number(canvas.dataset.oneday) || 44,
      x0: e.clientX, y0: e.clientY,
      left0: parseFloat(cell.style.left) || 0,
      top0: parseFloat(cell.style.top) || 0,
      width0: parseFloat(cell.style.width) || 44,
      s0, d0: t.due, start: s0, due: t.due,
      moved: false, tipEl: null,
    };
  });

  document.addEventListener("pointermove", (e) => {
    const g = tlmDrag;
    if (!g) return;
    const dx = e.clientX - g.x0;
    if (!g.moved) {
      if (Math.abs(dx) < 3 && Math.abs(e.clientY - g.y0) < 3) return;
      g.moved = true;
      g.cell.classList.add("dragging");
      document.body.classList.add("tlm-dragging");
      g.tipEl = document.createElement("div");
      g.tipEl.className = "tlm-tip";
      g.canvas.appendChild(g.tipEl);
      try { g.cell.setPointerCapture(e.pointerId); } catch (_) { /* 捕获失败仍可拖 */ }
    }
    e.preventDefault();
    let left = g.left0, width = g.width0;
    if (g.mode === "full") {
      /* Full：右边界停在「起点=终点」（单日），再往右等于无效平移 */
      const maxN = S.diffDays(g.d0, g.s0);
      const n = Math.max(-3650, Math.min(Math.round(dx / g.oneDay), maxN));
      g.start = S.addDays(g.s0, n);
      g.due = S.addDays(g.d0, n);
      left = g.left0 + n * g.oneDay;
    } else if (g.mode === "start") {
      
      const n = Math.min(Math.round(dx / g.oneDay), S.diffDays(g.d0, g.s0));
      g.start = S.addDays(g.s0, n);
      g.due = g.d0;
      left = g.left0 + n * g.oneDay;
      width = Math.max(24, (S.diffDays(g.due, g.start) + 1) * g.oneDay - 4);
    } else {
      
      const off = e.clientX - g.cell.getBoundingClientRect().left - 2;
      const f = off / g.oneDay;
      const frac = f - Math.floor(f);
      const days = Math.max(1, frac > 0.3 ? Math.ceil(f) : Math.floor(f));
      g.start = g.s0;
      g.due = S.addDays(g.s0, days - 1);
      width = Math.max(24, days * g.oneDay - 4);
    }
    g.cell.style.left = `${left}px`;
    g.cell.style.width = `${width}px`;
    g.tipEl.textContent = tlmTipText(g);
    g.tipEl.style.left = `${left + width / 2}px`;
    g.tipEl.style.top = `${g.top0 + TLM_LINE_H - 3 + 3}px`;
  });

  document.addEventListener("pointerup", tlmEndDrag);
  document.addEventListener("pointercancel", tlmEndDrag);

  
  
  const KB_COL_W = [242, 282, 342];
  const kbColW = () => KB_COL_W[Math.min(2, Math.max(0, st.settings.kbSize ?? 1))];
  const kbTagMax = () => [2, 3, 4][Math.min(2, Math.max(0, st.settings.kbSize ?? 1))];   // DisplayItemModel.cs:399
  /* 显示依据日期 = 倒数日时，卡片日期改成「还有 N 天 / 已 N 天」（ShowCountDown） */
  function kanbanDateLabel(t) {
    if (!st.settings.showCountdown || !t.due) return S.dueLabel(t.due, t.dueTime);
    const d = S.diffDays(t.due, S.today());
    if (d === 0) return "今天";
    return d > 0 ? `还有 ${d} 天` : `已 ${-d} 天`;
  }
  function renderKanban() {
    const mode = st.ui.kanbanMode || "list";
    const listId = st.ui.kanbanListId || (visibleLists()[1] || visibleLists()[0]).id;
    const board = S.listById(listId);
    const cols = mode === "list"
      ? visibleLists().map((l) => ({ id: l.id, name: l.name, color: l.color }))
      : [{ id: "__none__", name: "未分列", color: "#9A9A9A" }].concat((board.columns || []).map((c) => ({ ...c, color: board.color })));
    const tasksFor = (col) => st.tasks.filter((t) => !t.deleted && !isArchived(t.listId)
      && (st.ui.kanbanShowDone || !t.completed) && (mode === "list"
      ? t.listId === col.id
      : (t.listId === listId && (t.columnId || "__none__") === col.id)));

    /* 新建列：KanbanContainer.AddColumn(columnId, direction) 在目标列左/右插入，
       随后 NewAdd 列进入内联编辑。st.ui.kbNewCol = true（末尾）或 { at: index }（指定位置） */
    const KBNEWCOL_HTML = `<div class="kcol newcol"><input class="kcol-newin" placeholder="列名称" /><div class="kcol-body"></div></div>`;
    const kbNewAt = mode === "column" && st.ui.kbNewCol
      ? (typeof st.ui.kbNewCol === "object" && Number.isInteger(st.ui.kbNewCol.at)
        ? Math.max(0, Math.min(st.ui.kbNewCol.at, cols.length)) : cols.length)
      : -1;

    $("#view").innerHTML = `
      <div class="kb-root">
        <div class="kb-head">
          <div class="kb-titlewrap">
            <div class="kb-title">${esc(mode === "list" ? "看板" : board.name)}</div>
          </div>
          <div class="kb-tools">
            <div class="seg seg-sm">
              <button class="${mode === "list" ? "on" : ""}" data-kmode="list">按清单</button>
              <button class="${mode === "column" ? "on" : ""}" data-kmode="column">按分列</button>
            </div>
            ${mode === "column" ? `<select id="kanbanListSel" class="mini-select">${visibleLists().map((l) => `<option value="${l.id}" ${l.id === listId ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select>` : ""}
            <button class="icon-btn" data-action="kanban-filter" title="筛选">${icon("Ic.ProjectList.Filter", 20)}</button>
            <button class="icon-btn" data-action="toggle-kanban" title="切换列表视图">${icon("Ic.ProjectList.Sort", 20)}</button>
            <button class="icon-btn" data-action="kanban-more" title="更多">${icon("Ic.ProjectList.More", 20)}</button>
          </div>
        </div>
        <div class="kb-board" style="--kb-col-w:${kbColW()}px">
          ${cols.map((c, ci) => {
            const items = tasksFor(c).sort(S.byOrder);
            const needNew = kbNewAt === ci;
            return (needNew ? KBNEWCOL_HTML : "") + `<div class="kcol" data-kcol="${c.id}">
              ${st.ui.kbRenCol === c.id
                ? `<input class="kcol-newin kcol-renin" data-krenin="${c.id}" value="${esc(c.name)}" />`
                : `<div class="kcol-head" ${mode === "column" ? `draggable="true" data-kdragcol="${c.id}"` : ""}>
                <span class="kcol-dot" style="background:${c.color || "#9A9A9A"}"></span>
                <span class="kcol-name">${esc(c.name)}</span>
                <span class="kcol-count">${items.length}</span>
                <div class="kcol-ops">
                  <button class="icon-btn xs" data-kadd="${c.id}" title="添加任务">${svgPlus(14)}</button>
                  ${mode === "column" && c.id !== "__none__" ? `<button class="kcol-morebtn" data-kcolmore="${c.id}" title="更多">${icon("Ic.ProjectList.More", 18)}</button>` : ""}
                </div>
              </div>`}
              <div class="kcol-body">
                ${items.map((t) => `
                  <div class="kcard" draggable="true" data-task="${t.id}" data-kcard="${t.id}">
                    <div class="kcard-top">
                      <button class="kcheck" data-check="${t.id}"></button>
                      <span class="kcard-title">${esc(t.title)}</span>
                    </div>
                    <div class="kcard-meta">
                      ${t.priority ? `<span class="kprio p${t.priority}">${icon("Ic.Task.Priority", 12)}</span>` : ""}
                      ${t.due ? `<span class="kdate ${S.diffDays(t.due, S.today()) < 0 ? "od" : ""}">${esc(kanbanDateLabel(t))}</span>` : ""}
                      ${(t.tags || []).slice(0, kbTagMax()).map((x) => `<span class="ktag">#${esc(x)}</span>`).join("")}
                      <span class="kcard-list">${esc(S.listById(t.listId).name)}</span>
                    </div>
                    ${st.settings.showSubtasks && (t.subtasks || []).length ? `<div class="kcard-subs">${(t.subtasks || []).slice(0, 3).map((x) => `<span class="ksub ${x.done ? "on" : ""}">${x.done ? "✓" : "○"} ${esc(x.title)}</span>`).join("")}</div>` : ""}
                  </div>`).join("")}
                ${st.settings.kbShowAdd ? `<div class="kadd" data-kadd="${c.id}">${svgPlus(14)}<span>添加任务</span></div>` : ""}
              </div>
            </div>`;
          }).join("")}
          ${kbNewAt === cols.length ? KBNEWCOL_HTML : ""}
          ${mode === "column" && !st.ui.kbNewCol
            ? `<button class="kaddcol" data-action="add-column">${svgPlus(16)}<span>新建列</span></button>` : ""}
        </div>
      </div>`;
    /* 新建列 / 重命名列内联输入（KanbanColumnView.SetNewName）
       TextBox 高 36、Margin 12,0、HintEditTextStyle；回车提交、Esc 取消、失焦按内容提交；
       重命名（rename=true）预填名字并全选 */
    document.querySelectorAll(".kcol-newin").forEach((nin) => {
      const renId = nin.dataset.krenin || null;
      let done = false;
      const commit = (save) => {
        if (done) return;
        done = true;
        const n = nin.value.trim();
        const l = S.listById(st.ui.kanbanListId);
        if (renId) {
          st.ui.kbRenCol = null;
          const col = (l.columns || []).find((c) => c.id === renId);
          if (save && n && col) col.name = n;
        } else {
          /* cols 第 0 项是「未分列」伪列，落进 l.columns 时下标要减 1 */
          const at = Math.max(0, kbNewAt - 1);
          st.ui.kbNewCol = false;
          if (save && n) {
            l.columns = l.columns || [];
            l.columns.splice(Math.min(at, l.columns.length), 0, { id: S.uid("c"), name: n });
          }
        }
        S.save();
        renderKanban();
      };
      nin.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); commit(true); }
        else if (e.key === "Escape") { e.preventDefault(); commit(false); }
      });
      nin.addEventListener("blur", () => commit(true));
      setTimeout(() => { nin.focus(); if (renId) nin.select(); }, 0);
    });
  }

  
  function kanbanDeleteColumn(list, cid) {
    const others = (list.columns || []).filter((c) => c.id !== cid);
    const m = openModal(`
      <div class="dcol-body">
        <label class="dcol-r"><input type="radio" name="dcolopt" value="all" checked /><span>删除分组和任务</span></label>
        <label class="dcol-r"><input type="radio" name="dcolopt" value="move" /><span>删除分组，将任务移动到...</span></label>
        <select class="dcol-sel" disabled>${others.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
      </div>`, {
      cls: "dcol-modal", title: "删除分组",
      footer: `<button class="btn-primary" data-dcok>删除</button><button class="btn-ghost" data-dccancel>取消</button>`,
    });
    const sel = m.body.querySelector(".dcol-sel");
    m.body.querySelectorAll('input[name="dcolopt"]').forEach((r) => {
      r.onchange = () => { sel.disabled = m.body.querySelector('input[name="dcolopt"]:checked').value !== "move"; };
    });
    m.foot.querySelector("[data-dccancel]").onclick = () => m.close();
    m.foot.querySelector("[data-dcok]").onclick = () => {
      const mode = m.body.querySelector('input[name="dcolopt"]:checked').value;
      const target = mode === "move" ? (sel.value || (others[0] || {}).id) : (others[0] || {}).id;
      list.columns = (list.columns || []).filter((c) => c.id !== cid);
      st.tasks.forEach((t) => { if (t.listId === list.id && t.columnId === cid) t.columnId = target || null; });
      m.close(); S.save(); renderKanban();
    };
  }

  /* ------------------------------ 归档 ------------------------------ */
  function renderArchive() {
    const archived = st.lists.filter((l) => l.archived);
    $("#view").innerHTML = `
      <div class="view-head">
        <div class="view-title-row"><span class="view-title">已归档</span><span class="view-sub">${archived.length} 个清单</span></div>
        <div class="view-meta-row"><span class="view-sub">归档清单及其任务不会出现在其他视图中</span></div>
      </div>
      <div class="archive-wrap">
        ${archived.length ? archived.map((l) => {
          const n = st.tasks.filter((t) => t.listId === l.id).length;
          return `<div class="arch-row">
            <span class="dot" style="background:${l.color}"></span>
            <b>${esc(l.name)}</b><span class="arch-n">${n} 个任务</span>
            <button class="btn-ghost" data-restore-list="${l.id}">恢复</button>
            <button class="btn-ghost danger" data-clearlist="${l.id}">删除清单</button>
          </div>`;
        }).join("") : `<div class="empty"><h3>没有归档的清单</h3><p>在清单菜单里可以归档</p></div>`}
      </div>`;
  }

  
  const SET_MENU = [
    { key: "account", title: "账号", icon: "Ic.Setting.AccountSetting" },
    { key: "premium", title: "高级会员", icon: "Ic.Setting.Premium" },
    { split: true },
    { key: "feature", title: "功能模块", icon: "Ic.Setting.FuncModule" },
    { key: "smartlist", title: "智能清单", icon: "Ic.Setting.Filter" },
    { key: "notification", title: "提醒与通知", icon: "Ic.Setting.Notification" },
    { key: "datetime", title: "日期与时间", icon: "Ic.Setting.DateTime" },
    { key: "theme", title: "外观", icon: "Ic.Setting.Appearance" },
    { key: "ai", title: "AI 功能", icon: "Ic.Setting.AIFunction" },
    { key: "more", title: "更多设置", icon: "Ic.Setting.MoreSetting" },
    { split: true },
    { key: "calendar", title: "关联与导入", icon: "Ic.Setting.Import" },
    { key: "share", title: "共享协作", icon: "Ic.Setting.Sharing" },
    { key: "sticky", title: "便签", icon: "SettingsIcStickyNote" },
    { key: "widget", title: "桌面小部件", icon: "SettingsIcWidget" },
    { key: "shortcuts", title: "快捷键", icon: "Ic.Setting.HotKey" },
    { split: true },
    { key: "about", title: "关于", icon: "Ic.Setting.About" },
  ];
  const ST_PANE_TITLE = {
    account: "账号", premium: "高级会员", feature: "功能模块", smartlist: "智能清单",
    notification: "提醒与通知", datetime: "日期与时间", theme: "外观", ai: "AI 功能",
    more: "更多设置", calendar: "关联与导入", share: "共享协作", sticky: "便签",
    widget: "桌面小部件", shortcuts: "快捷键", about: "关于",
  };
  const stOn = (on, attr = "") => `<div class="st-sw ${on ? "on" : ""}" ${attr}></div>`;
  const stSel = (opts, cur, attr) => `<select class="st-sel" ${attr}>${opts.map(([v, n]) =>
    `<option value="${esc(v)}" ${String(cur) === String(v) ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
  const stRow = (label, right, desc) => `<div class="st-row"><span class="st-label">${label}</span>${right}</div>${desc ? `<div class="st-desc">${desc}</div>` : ""}`;

  function setState() {
    if (!st.ui.setPane) st.ui.setPane = "account";
    return st.ui.setPane;
  }

  function renderSettings() {
    const pane = setState();
    $("#view").innerHTML = `
      <div class="st-stage">
        <div class="st-win" data-setwin>
          <div class="st-left">
            <div class="st-left-title">设置</div>
            <div class="st-menu">
              ${SET_MENU.map((m) => m.split
                ? `<div class="st-split"></div>`
                : `<div class="st-item ${pane === m.key ? "on" : ""}" data-setpane="${m.key}">
                     <span class="st-ico">${icon(m.icon, 24)}</span>
                     <span class="st-txt">${esc(m.title)}</span>
                   </div>`).join("")}
            </div>
          </div>
          <div class="st-right" id="stRight">${setPaneHtml(pane)}</div>
        </div>
      </div>`;
    bindSettings();
  }

  function setPaneHtml(pane) {
    const fn = SET_PANES[pane];
    return `<div class="st-pane" data-stpane="${pane}">${fn ? fn() : ""}</div>`;
  }

  /* 局部重绘（切换开关后不打断滚动位置之外的状态） */
  function refreshSetPane() {
    /* 面板重绘前释放快捷键捕获态，否则监听会挂在 document 上吞掉后续按键 */
    if (window.__scCapOff) window.__scCapOff();
    const pane = setState();
    const right = $("#stRight");
    if (!right) return render();
    const sc = right.scrollTop;
    right.innerHTML = setPaneHtml(pane);
    right.scrollTop = sc;
    $$("[data-setpane]").forEach((el) => el.classList.toggle("on", el.dataset.setpane === pane));
    bindSettings();
  }

  function bindSettings() {
    const win = $("[data-setwin]");
    if (!win) return;
    win.querySelectorAll("[data-setpane]").forEach((b) => b.onclick = () => {
      st.ui.setPane = b.dataset.setpane;
      S.save();
      renderSettings();
      const right = $("#stRight"); if (right) right.scrollTop = 0;
    });
    if (typeof bindSetPanes === "function") bindSetPanes(win);
  }

  /* ------------------------------ 各面板 ------------------------------ */
  const SET_PANES = {};

  
  SET_PANES.account = () => {
    const cloud = window.Cloud ? Cloud.status() : null;
    const online = cloud && cloud.active;
    const name = online ? (cloud.displayName || cloud.username) : (st.account ? st.account.name : "本地用户");
    const email = online ? (cloud.email || "未绑定邮箱") : (st.account ? (st.account.email || "未绑定邮箱") : "未登录");
    const stateText = online
      ? (cloud.online ? (cloud.syncing ? "正在同步…" : "已连接云端") : "离线 · 等待联网")
      : "本地模式";
    return `
    <div class="st-account">
      <div class="st-avatar">${icon("Ic.Setting.AccountSetting", 56)}</div>
      <div class="st-acc-name">${esc(name)}</div>
      <div class="st-acc-mail"><span>邮箱：</span><span class="muted">${esc(email)}</span></div>
      <div class="st-cloud-state ${online && cloud.online ? "ok" : ""}"><i></i>${esc(stateText)}</div>
      <button class="st-btn primary" data-setact="account-edit">${online ? "修改账号信息" : "登录账号"}</button>
      ${online ? `<button class="st-btn plain" data-setact="account-sync">${cloud.syncing ? "同步中…" : "立即同步"}</button>` : ""}
      <button class="st-btn warn" data-setact="account-upgrade">立即升级</button>
      <button class="st-btn plain" data-setact="account-logout">${online ? "退出登录" : "登录 / 换账号"}</button>
      <div class="st-note">${online
        ? `服务器：${esc(cloud.server)}<br>设备：${esc(cloud.deviceId)} · ${cloud.lastSyncAt ? "上次同步 " + new Date(cloud.lastSyncAt).toLocaleTimeString("zh-CN", { hour12: false }) : "尚未同步"}${cloud.lastError ? "<br><span style='color:var(--danger,#E13E39)'>" + esc(cloud.lastError) + "</span>" : ""}`
        : "未登录时数据仅保存在本机。登录后会启用账号、多端同步、云端提醒与附件上传。"}</div>
    </div>`;
  };

  
  const PREMIUM_ITEMS = [
    ["月视图", "在日历月视图中查看每日任务安排。", "Ic.Tabbar.Calendar"],
    ["时间线视图", "以时间线方式浏览日程。", "Ic.CalendarOM.SwitchToTimeLine"],
    ["自定义时长", "设置任意时长的专注计时。", "Ic.Tabbar.Focus"],
    ["订阅日历", "导入第三方日历日程。", "Ic.Setting.Import"],
    ["自定义过滤器", "用条件组合筛选任务。", "Ic.Setting.Filter"],
    ["检查项提醒", "为子任务单独设置提醒。", "Ic.Setting.Notification"],
    ["会员主题", "解锁全部主题与配色。", "Ic.Setting.Appearance"],
    ["更多清单任务", "单个清单可容纳更多任务。", "Ic.ProjectList.List"],
    ["更多协作成员", "共享清单支持更多成员。", "Ic.Setting.Sharing"],
    ["更多附件", "任务附件容量更大。", "Ic.TaskOM.Attachment"],
    ["更多提醒", "单个任务支持更多提醒。", "Ic.Setting.Notification"],
    ["任务动态", "查看任务的完整操作记录。", "Ic.TaskList.More"],
  ];
  SET_PANES.premium = () => `
    <div class="st-prem-title">免费版</div>
    <div class="st-prem-desc">升级高级会员，解锁全部功能</div>
    <div class="st-prem-scroll">
      <div class="st-prem-grid">
        ${PREMIUM_ITEMS.map(([t, d, ic]) => `<div class="st-prem-item">
          <span class="st-prem-ico">${icon(ic, 48)}</span>
          <div><div class="st-prem-t">${t}</div><div class="st-prem-d">${d}</div></div>
        </div>`).join("")}
      </div>
      <button class="st-upgrade" data-setact="premium-upgrade">立即升级</button>
      <div class="st-prem-links"><span class="lnk">隐私政策</span> | <span class="lnk">服务条款</span> | <span class="lnk">管理订阅</span> | <span class="lnk">订单记录</span></div>
    </div>`;

  
  const FEATURE_BLOCKS = [
    ["calendar", "日历", "在 6 种日历视图中规划任务。", "Ic.Tabbar.Calendar", null],
    ["matrix", "四象限", "关注重要且紧急的事情。", "Ic.Tabbar.Martix", null],
    ["habit", "习惯打卡", "养成习惯，让自律成为日常。", "Ic.Tabbar.Habit", "打卡设置"],
    ["focus", "番茄专注", "使用番茄计时，保持专注。", "Ic.Tabbar.Focus", "专注设置"],
    ["countdown", "倒数纪念日", "记录每一个重要日子。", "Ic.Tabbar.Countdown", null],
    ["ai", "AI", "用 AI 轻松管理任务。", "Ic.Setting.AIFunction", null],
  ];
  SET_PANES.feature = () => `
    <div class="st-scroll">
      <div class="st-title" style="margin-left:28px">功能模块</div>
      <div class="st-featgrid">
        ${FEATURE_BLOCKS.map(([k, t, d, ic, link]) => `<div class="st-feat">
          <div class="st-feat-top"><span>${t}</span>${stOn(st.settings.features[k] !== false, `data-feature="${k}"`)}</div>
          <div class="st-feat-desc">${d}</div>
          <div class="st-feat-img">${icon(ic, 40)}</div>
          ${link ? `<div class="st-link" data-setlink="${k}">${link}</div>` : ""}
        </div>`).join("")}
      </div>
    </div>`;

  
  const SMART_GROUPS = [
    [["all", "所有", false], ["today", "今天", true], ["tomorrow", "明天", true], ["week", "最近7天", true],
     ["assign", "指派给我", true], ["inbox", "收集箱", true], ["summary", "摘要", false]],
    [["tag", "标签", true], ["filter", "过滤器", false]],
    [["completed", "已完成", false], ["abandoned", "已放弃", true], ["trash", "垃圾桶", false]],
  ];
  const SMART_ICON = {
    all: "Ic.ProjectList.All", today: "Ic.ProjectList.Today", tomorrow: "Ic.ProjectList.Tomorrow",
    week: "Ic.ProjectList.Tomorrow", assign: "Ic.ProjectList.AssignToMe", inbox: "Ic.ProjectList.Inbox",
    summary: "Ic.ProjectList.Summary", tag: "Ic.ProjectList.Tag", filter: "Ic.ProjectList.Filter",
    completed: "Ic.ProjectList.Completed", abandoned: "Ic.ProjectList.Abandon", trash: "Ic.ProjectList.Delete",
  };
  function smartShow() {
    const s = st.settings;
    if (!s.smartShow) s.smartShow = {};
    return s.smartShow;
  }
  SET_PANES.smartlist = () => {
    const show = smartShow();
    const card = (items, last) => `<div class="st-card" style="${last ? "margin-bottom:16px" : ""}">
      ${items.map(([k, t, auto]) => `<div class="st-row" style="padding-left:18px">
        <span class="st-label" style="display:flex;align-items:center;gap:8px">
          <span class="st-sic">${icon(SMART_ICON[k], 16)}</span>${t}</span>
        ${stSel(auto ? [["show", "显示"], ["auto", k === "tag" ? "显示（非空标签）" : "有内容时显示"], ["hide", "隐藏"]]
                      : [["show", "显示"], ["hide", "隐藏"]],
                show[k] || "show", `data-smartshow="${k}"`)}
      </div>`).join("")}
    </div>`;
    return `<div class="st-scroll"><div class="st-title">智能清单</div>
      ${SMART_GROUPS.map((g, i) => card(g, i === SMART_GROUPS.length - 1)).join("")}</div>`;
  };

  
  SET_PANES.notification = () => {
    const n = st.settings.notification;
    return `<div class="st-scroll"><div class="st-title">提醒与通知</div>
      <div class="st-card">
        ${stRow("提醒方式", stSel([["system", "系统通知提醒"], ["client", "应用内提醒"], ["none", "关闭提醒"]], n.kind, "data-notif=\"kind\""))}
        ${stRow("显示通知详情", stSel([["on", "显示"], ["off", "隐藏"]], n.detail === false ? "off" : "on", "data-notif=\"detail\""),
          "收到通知提醒时将在屏幕上展示提醒的标题和内容。")}
      </div>
      <div class="st-card">
        ${stRow("全局持续提醒", stOn(n.global, 'data-more="notification.global"'), "启用后，所有内容将会持续提醒，直到你进行处理。")}
        ${n.global ? stRow("提醒类型", stSel([["all", "任务 / 习惯 / 倒数日"], ["task", "仅任务"], ["habit", "仅习惯"], ["countdown", "仅倒数日"]], n.category || "all", "data-notif=\"category\"")) : ""}
      </div>
      <div class="st-card">
        ${stRow("提醒铃声", stSel([["none", "无"], ["Jingle", "叮"], ["Drip", "水滴"], ["Knock", "敲击"], ["Spiral", "螺旋"]], n.ring, "data-notif=\"ring\""))}
        ${stRow("完成提示音", stSel([["none", "无"], ["Default", "默认"], ["MusicBoxSound", "八音盒"], ["DrumSound", "非洲鼓"], ["BeepSound", "蜂鸣"], ["BlocksSound", "砖块"], ["ChimesSound", "钟声"], ["CrystalSound", "水晶"], ["LadderSound", "阶梯"], ["LatticeSound", "点阵"], ["LeapSound", "跳跃"], ["MatrixSound", "矩阵"], ["PulseSound", "脉冲"]], n.completedSound, "data-notif=\"completedSound\""))}
        ${stRow("提醒音量", `<input type="range" class="st-range" min="0" max="100" value="${n.volume}" data-notif="volume" />`)}
      </div>
      <div class="st-card">
        ${stRow("邮件提醒", stOn(n.emailOn, 'data-more="notification.emailOn"'))}
        <div class="st-desc">开启后，你可以在邮箱中收到任务提醒，每日上限为 50 次。</div>
        ${n.emailOn ? stRow("邮件提醒内容", stSel([["task", "任务"]], "task", "data-notif=\"mailkind\"")) : ""}
      </div>
    </div>`;
  };

  
  SET_PANES.datetime = () => {
    const s = st.settings;
    return `<div class="st-scroll"><div class="st-title">日期与时间</div>
      <div class="st-card">
        ${stRow("时间格式", stSel([["system", "跟随系统"], ["12", "12小时制 (1:00 PM)"], ["24", "24小时制 (13:00)"]], s.timeFormat, "data-dt=\"timeFormat\""))}
        ${stRow("每周开始于", stSel([["monday", "周一"], ["sunday", "周日"], ["saturday", "周六"]], s.weekStartMode, "data-dt=\"weekStart\""))}
      </div>
      <div class="st-card">
        ${stRow("显示农历", stOn(s.enableLunar, 'data-more="enableLunar"'))}
        ${stRow("其他历法", stSel([["none", "无"], ["islamic", "伊斯兰历"], ["hebrew", "希伯来历"], ["buddhist", "佛历"]], s.alternateCalendar, "data-dt=\"altCal\""))}
        ${stRow("显示周数", stOn(s.showWeek, 'data-more="showWeek"'))}
        ${stRow("显示节假日调休", stOn(s.enableHoliday, 'data-more="enableHoliday"'))}
      </div>
      <div class="st-card">
        ${stRow("时区", stOn(s.enableTimeZone, 'data-more="enableTimeZone"'), "启用后，在时间选择界面设置时间时，可以选择时区。")}
      </div>
    </div>`;
  };

  
  const THEME_TABS = [["theme", "主题"], ["icon", "应用图标"], ["display", "显示"]];
  const APP_ICONS = ["默认", "简约", "复古", "像素", "渐变", "暗夜"];
  
  const PRO_THEMES = {
    season: [["spring", "春季"], ["summer", "夏季"], ["autumn", "秋季"], ["winter", "冬季"]],
    city: [["beijing", "北京"], ["hangzhou", "杭州"], ["london", "伦敦"], ["moscow", "莫斯科"],
      ["sanfrancisco", "旧金山"], ["seoul", "首尔"], ["shanghai", "上海"], ["sydney", "悉尼"],
      ["tokyo", "东京"], ["newyork", "纽约"], ["guangzhou", "广州"], ["shenzhen", "深圳"]],
    photo: [["structure", "高楼大厦"], ["blacksea", "浩若烟海"], ["desert", "无垠广漠"], ["leaves", "绿叶成荫"],
      ["birds", "自由"], ["dawn", "拂晓"], ["blossom", "忽尔春风"], ["frozen", "玄序有时"],
      ["meadow", "山野千里"], ["silence", "静默如谜"]],
  };
  const PURE_THEMES = [
    ["White", "默认", "#FAFAFA", "light", "#4773FA"],
    ["Blue", "晴蓝", "linear-gradient(180deg,#6D91FF,#4773FA)", "light", "#4773FA"],
    ["Mint", "松石", "linear-gradient(180deg,#80DCC8,#27C5A2)", "light", "#27C5A2"],
    ["SeaBlizz", "秘青", "linear-gradient(180deg,#91C7C8,#62B0B9)", "light", "#62B0B9"],
    ["Matcha", "蒹葭", "linear-gradient(180deg,#E1EEDC,#B0CE99)", "light", "#A7C98F"],
    ["Sunshine", "杏黄", "linear-gradient(180deg,#FFD080,#FDAC60)", "light", "#F0A24D"],
    ["Peach", "桃夭", "linear-gradient(180deg,#F9B2B2,#EA8597)", "light", "#E58E98"],
    ["Lilac", "暮山紫", "linear-gradient(180deg,#E7CFEB,#A3ABE4)", "light", "#9099D9"],
    ["Ebony", "沉香", "linear-gradient(180deg,#C7AC9D,#A57F61)", "light", "#A57F61"],
    ["Navy", "藏蓝", "linear-gradient(180deg,#3C4B80,#262F4E)", "dark", "#3C4B80"],
    ["Gray", "灰色", "linear-gradient(180deg,#4D5055,#313643)", "dark", "#7D7F84"],
    ["Dark", "暗夜", "#1C1C1C", "dark", "#4773FA"],
  ];
  SET_PANES.theme = () => {
    const s = st.settings, ap = s.appearance, tab = st.ui.setThemeTab || "theme";
    let body = "";
    if (tab === "theme") {
      body = `
        <div class="st-card" style="margin:0 21px 24px 8px;padding:0">
          <div class="st-row" style="height:auto;padding:15px 18px 0">
            <span class="st-label" style="font-size:14px">界面风格</span>
            <span class="st-rlink" data-setact="interface-style">卡片式 ${icon("Ic.Common.RightArrow", 16)}</span>
          </div>
          <div class="st-row" style="height:auto;padding:22px 18px 15px">
            <span class="st-label" style="font-size:14px">跟随系统深色模式</span>
            <span class="st-rlink" data-setact="follow-system">${ap.followSystem ? "开启" : "关闭"} ${icon("Ic.Common.RightArrow", 16)}</span>
          </div>
        </div>
        <div class="st-secttitle" style="margin:0 8px 6px">颜色主题</div>
        <div class="st-themes st-purethemes">
          ${PURE_THEMES.map(([key, name, preview, theme, accent]) => {
            /* UseSystemTheme=true 时，深色系统对应深色主题（LastDarkTheme），
               浅色系统回到用户保存的浅色主题；关闭跟随后再恢复该 AppTheme。 */
            const savedKey = st.settings.themeKey;
            const savedMeta = PURE_THEMES.find((x) => x[0] === savedKey);
            const savedDark = savedMeta ? savedMeta[3] === "dark" : false;
            const currentKey = followsSystem()
              ? (resolvedTheme() === "dark" ? (savedDark ? savedKey : "Dark") : (savedMeta && !savedDark ? savedKey : "White"))
              : (savedKey || (resolvedTheme() === "dark" ? "Dark" : "White"));
            const chosen = currentKey === key;
            return `<div class="st-theme st-puretheme ${chosen ? "on" : ""} ${key === "White" ? "is-white" : ""}"
              data-theme-set="${theme}" data-theme-key="${key}" data-accent="${accent}" title="${name}">
              <div class="st-theme-pv" style="background:${preview}"></div>
              <div class="st-theme-name">${name}</div>
            </div>`;
          }).join("")}
        </div>
        <div class="st-secttitle" style="margin:24px 8px 6px">季节系列</div>
        <div class="st-themes">${PRO_THEMES.season.map(([file, n]) => `<div class="st-theme locked" title="${n}">
          <div class="st-theme-pv"><img src="assets/themepreview/${file}.svg" alt=""></div>
          <div class="st-theme-name">${n}</div></div>`).join("")}</div>
        <div class="st-secttitle" style="margin:24px 8px 6px">城市系列</div>
        <div class="st-themes">${PRO_THEMES.city.map(([file, n]) => `<div class="st-theme locked" title="${n}">
          <div class="st-theme-pv"><img src="assets/themepreview/${file}.svg" alt=""></div>
          <div class="st-theme-name">${n}</div></div>`).join("")}</div>
        <div class="st-secttitle" style="margin:24px 8px 6px">摄影系列</div>
        <div class="st-themes">${PRO_THEMES.photo.map(([file, n]) => `<div class="st-theme locked" title="${n}">
          <div class="st-theme-pv"><img src="assets/themepreview/${file}.svg" alt=""></div>
          <div class="st-theme-name">${n}</div></div>`).join("")}</div>
        <div class="st-secttitle" style="margin:24px 8px 6px">自定义主题</div>
        <div class="st-themes"><div class="st-theme custom" data-setact="custom-theme"><div class="st-theme-pv custom">${icon("Ic.ProjectList.Add", 18)}</div><div class="st-theme-name">添加</div></div></div>`;
    } else if (tab === "icon") {
      body = `<div class="st-icons">${APP_ICONS.map((n, i) => `<div class="st-iconitem ${ap.appIcon === String(i) ? "on" : ""}" data-appicon="${i}">
        <div class="st-iconpv">${icon("Ic.Setting.Appearance", 28)}</div><div>${n}</div></div>`).join("")}</div>`;
    } else {
      body = `
        <div class="st-card" style="margin:0 21px 16px 8px">
          ${stRow("字体", stSel([["system", "系统默认"], ["yahei", "微软雅黑"], ["deng", "等线"], ["song", "宋体"]], s.display.fontFamily, "data-disp=\"fontFamily\""))}
          ${stRow("字号", stSel([[12, "小"], [13, "较小"], [14, "标准"], [15, "较大"], [16, "大"]], s.display.fontSize, "data-disp=\"fontSize\""))}
        </div>
        <div class="st-card" style="margin:0 21px 16px 8px">
          ${stRow("清单颜色条", stOn(s.display.showListColor, 'data-more="display.showListColor"'))}
          ${stRow("显示任务数量", stOn(s.display.showCount, 'data-more="display.showCount"'))}
          ${stRow("完成任务划线", stOn(s.display.strikeDone, 'data-more="display.strikeDone"'))}
        </div>
        <div class="st-card" style="margin:0 21px 16px 8px">
          ${stRow("显示任务完成框",
            stOn(s.display.calCheckBox !== false, 'data-more="display.calCheckBox"'),
            "日历（月/多周/全天/时间轴）任务条左侧的完成框。对应桌面端 LocalSettings.ShowCalCheckBox，新用户默认开启。")}
        </div>`;
    }
    return `<div class="st-scroll st-themepane">
      <div class="st-tabs">${THEME_TABS.map(([k, n]) => `<button class="st-tab ${tab === k ? "on" : ""}" data-themetab="${k}">${n}</button>`).join("")}</div>
      <div class="st-themebody">${body}</div>
    </div>`;
  };

  
  SET_PANES.ai = () => `
    <div class="st-scroll">
      <div class="st-title">AI 使用情况</div>
      <div class="st-card" style="padding:16px 18px">
        <div class="st-ai-t">本月可用额度</div>
        <div class="st-ai-d">— 本地版未接入 AI 服务</div>
      </div>
      <div class="st-title" style="margin-top:32px">隐私</div>
      <div class="st-card st-airow" style="padding:16px 18px">
        <div><div class="st-ai-t">帮助改进 AI</div><div class="st-ai-d">允许匿名发送使用数据以改进 AI 功能。</div></div>
        ${stOn(st.settings.aiImprove !== false, 'data-more="aiImprove"')}
      </div>
      <div class="st-title" style="margin-top:32px">集成</div>
      <div class="st-aigrid">
        <div class="st-aicard" data-setact="mcp">${icon("Ic.AI.MCPServer", 22)}<div class="st-ai-t">MCP 服务器</div><div class="st-ai-d">连接外部 MCP 服务器扩展 AI 能力。</div></div>
        <div class="st-aicard" data-setact="cli">${icon("Ic.AI.Floating", 22)}<div class="st-ai-t">CLI</div><div class="st-ai-d">在命令行中管理任务。</div></div>
      </div>
    </div>`;

  
  const RECOG_ROWS = [
    ["dateParse", "日期识别", "添加任务时，识别日期和时间信息并自动设置提醒。", true],
    ["removeDateText", "移除文本中的日期", "", false],
    ["tagParse", "标签识别", "添加任务时，你可以选择在任务标题中保留或移除标签文本", true],
    ["removeTagText", "移除任务标题中的标签", "", false],
    ["urlParse", "网址解析", "当任务标题为网址时，将识别为网页标题以便查看。", true],
  ];
  SET_PANES.more = () => {
    const s = st.settings, td = s.taskDefault;
    const tagText = (td.tags || []).length ? td.tags.join(", ") : "无";
    return `<div class="st-scroll">
      <div class="st-card">
        ${stRow("语言", stSel([["zh", "简体中文"], ["en", "English"], ["zhTW", "繁體中文"]], s.language, "data-more=\"language\""))}
      </div>

      <div class="st-title" style="margin-top:32px">智能识别</div>
      <div class="st-card">
        ${RECOG_ROWS.map(([k, label, desc, isSwitch]) => isSwitch
          ? stRow(label, stOn(s.smart[k], `data-more="smart.${k}"`), desc)
          : `<label class="st-check"><input type="checkbox" ${s.smart[k] ? "checked" : ""} data-more="smart.${k}" /><span>${label}</span></label>`).join("")}
      </div>

      <div class="st-title" style="margin-top:32px">任务默认值</div>
      <div class="st-card">
        ${stRow("默认日期", stSel([["none", "不设置"], ["today", "今天"], ["tomorrow", "明天"], ["nextweek", "下周"]], td.date, "data-more=\"td.date\""))}
        ${stRow("默认日期模式", stSel([["time", "指定时间"], ["allDay", "全天"]], td.dateMode, "data-more=\"td.dateMode\""))}
        ${stRow("默认时间段", stSel([["0", "无"], ["30", "30 分钟"], ["60", "1 小时"], ["120", "2 小时"]], td.duration, "data-more=\"td.duration\""))}
        ${stRow("默认提醒（有时间的任务）", stSel([["none", "无"], ["0", "准时"], ["5", "提前 5 分钟"], ["30", "提前 30 分钟"], ["60", "提前 1 小时"]], td.remindTime, "data-more=\"td.remindTime\""))}
        ${stRow("默认提醒（全天任务）", stSel([["none", "无"], ["0", "当天 9:00"], ["-1", "前一天 9:00"]], td.remindAllDay, "data-more=\"td.remindAllDay\""))}
      </div>
      <div class="st-card">
        ${stRow("默认优先级", stSel([[0, "无"], [1, "中"], [2, "高"], [3, "低"]], td.priority, "data-newtask=\"priority\""))}
        ${stRow("默认标签", `<span class="st-rlink" data-setact="default-tags">${tagText} ${icon("Ic.Common.ExpandUpdown", 12)}</span>`)}
        ${stRow("默认清单", `<span class="st-rlink" data-setact="default-list">${esc((td.listId && (st.lists.find((l) => l.id === td.listId) || {}).name) || "无")} ${icon("Ic.Common.ExpandUpdown", 12)}</span>`)}
      </div>
      <div class="st-card">
        ${stRow("默认添加到", stSel([["inbox", "收集箱"], ["last", "上次使用的清单"]], td.addTo, "data-more=\"td.addTo\""))}
        ${stRow("已过期分组位置", stSel([["top", "清单顶部"], ["bottom", "清单底部"]], td.overduePos, "data-more=\"td.overduePos\""))}
      </div>
      <div class="st-link" style="margin:12px 0 0 28px" data-setact="reset-default">重置任务默认值</div>

      <div class="st-title" style="margin-top:32px">Mini 日历</div>
      <div class="st-card">${stRow("在侧边栏显示Mini日历", stOn(s.miniCalendar, 'data-more="miniCalendar"'))}</div>

      <div class="st-title" style="margin-top:32px">应用设置</div>
      <div class="st-card">
        ${stRow("开机自动启动", stOn(s.autoStart, 'data-more="autoStart"'))}
        ${stRow("启动时最小化到托盘", stOn(s.autoStartTray, 'data-more="autoStartTray"'))}
      </div>
      <div class="st-card">
        ${stRow("应用锁密码", `<span class="st-rlink" data-setact="set-pin">${s.lockPin ? "修改密码" : "设置密码"}</span>
          ${s.lockPin ? `<span class="st-rlink" style="margin-left:8px" data-setact="clear-pin">关闭密码</span>` : ""}`)}
        <label class="st-check"><input type="checkbox" ${s.lockMin ? "checked" : ""} data-more="lockMin" /><span>打开应用时解锁</span></label>
        <label class="st-check"><input type="checkbox" ${s.lockAfter ? "checked" : ""} data-more="lockAfter" /><span>离开 ${s.lockInterval} 分钟后自动锁定</span></label>
        <label class="st-check"><input type="checkbox" ${s.lockWidget ? "checked" : ""} data-more="lockWidget" /><span>锁定后隐藏桌面小部件内容</span></label>
      </div>

      <div class="st-title" style="margin-top:32px">网络</div>
      <div class="st-card">${stRow("网络代理", `<span class="st-rlink" data-setact="proxy">管理</span>`)}</div>

      <div class="st-title" style="margin-top:32px">模板</div>
      <div class="st-card">
        ${(st.templates || []).length ? (st.templates || []).map((tp) => `<div class="st-row" style="padding-left:18px">
            <span class="st-label">${esc(tp.name || "模板")}</span>
            <span class="st-rlink" data-tpl="${tp.id}">应用</span></div>`).join("")
          : `<div class="st-desc" style="margin:0 0 12px 18px">暂无模板。在任务详情中可保存为模板。</div>`}
      </div>
    </div>`;
  };

  
  SET_PANES.calendar = () => `
    <div class="st-scroll">
      <div class="st-title">关联与导入</div>
      <div class="st-card">
        ${stRow("订阅日历", `<span class="st-rlink" data-setact="add-cal">添加 ${icon("Ic.ProjectList.Add", 12)}</span>`)}
        <div class="st-desc" style="margin-left:0">导入 ICS / 第三方日历，在日历视图中统一查看。</div>
        ${calendarsHtml()}
      </div>
      <div class="st-card">
        ${stRow("从其他应用导入", `<span class="st-rlink" data-setact="import-app">选择</span>`)}
        <div class="st-desc" style="margin-left:0">支持 TickTick 备份、Todoist、Microsoft To Do 等格式。</div>
      </div>
      <div class="st-card">
        ${stRow("导出数据", `<span class="st-rlink" data-setact="export-data">导出</span>`)}
        <div class="st-desc" style="margin-left:0">导出为 JSON / Markdown / CSV。</div>
      </div>
    </div>`;

  
  SET_PANES.share = () => `
    <div class="st-scroll"><div class="st-title">共享协作</div>
      <div class="st-card">
        ${stRow("自动接受共享邀请", stOn(st.settings.autoAcceptInvite, 'data-more="autoAcceptInvite"'),
          "启用后，将自动接受来自已知合作者的共享邀请。")}
      </div>
      <div class="st-card">
        <div class="st-label" style="display:block;margin:16px 0 6px">共享清单的默认通知</div>
        ${stRow("默认通知", stSel([["all", "所有动态"], ["assign", "仅指派给我"], ["none", "不接收"]], st.settings.shareNotify || "all", "data-more=\"shareNotify\""))}
        <div class="st-desc" style="margin-left:0">你可以选择在所有共享清单内默认接收以下类型的通知。若你手动更改过某个特定共享清单的通知类型，那么此默认设置将不再对已更改的共享清单生效。</div>
      </div>
    </div>`;

  
  
  const STICKY_COLORS = ["#FFF2AA", "#FFD4C4", "#FFADAD", "#CAF1FF", "#C4D4FF", "#D4C9FC",
    "#AFEBBB", "#FFFFFF", "#EEEEEE", "#3D3F45", "#152240", "#1F2126"];
  const STICKY_TOPS = ["#FFED92", "#FFCEBE", "#FFA5A5", "#BEEDFF", "#BBCEFF", "#D0C3FF",
    "#A0E7AF", "#F9F9F9", "#E8E8E8", "#383A3E", "#131F3B", "#1A1C20"];
  const STICKY_DARK = ["#3D3F45", "#152240", "#1F2126"];
  const stickyTop = (bg) => STICKY_TOPS[Math.max(0, STICKY_COLORS.indexOf(bg))] || "#FFED92";

  
  SET_PANES.sticky = () => {
    const k = st.settings.sticky;
    return `<div class="st-scroll"><div class="st-title">便签</div>
      <div class="st-desc" style="margin:8px 28px 0">快速记录想法，便签会悬浮在桌面最上层。 <span class="st-link" data-setact="sticky-learn">了解更多</span></div>
      <div class="st-card">
        ${stRow("默认颜色", `<span class="st-colors">${STICKY_COLORS.map((c) =>
          `<button class="st-color ${k.color === c ? "on" : ""}" data-stickycolor="${c}" style="background:${c}"></button>`).join("")}</span>`)}
        ${stRow("不透明度", `<input type="range" class="st-range" min="20" max="100" value="${k.opacity}" data-sticky="opacity" />`)}
        ${stRow("字号", stSel([[12, "小"], [14, "标准"], [16, "大"], [18, "特大"]], k.fontSize, "data-sticky=\"fontSize\""))}
      </div>
      <div class="st-card">
        ${stRow("默认置顶", stOn(k.pin, 'data-more="sticky.pin"'))}
        ${stRow("在任务栏隐藏", stOn(k.hideOnTaskbar, 'data-more="sticky.hideOnTaskbar"'), "开启后便签不会出现在任务栏与 Alt+Tab 中。")}
        ${stRow("对齐时重置大小", stOn(k.resetOnAlign, 'data-more="sticky.resetOnAlign"'), "将便签拖到屏幕边缘对齐时，自动恢复默认尺寸。")}
        ${stRow("默认便签间距", `<input type="range" class="st-range" min="0" max="40" value="${k.spacing}" data-sticky="spacing" />`)}
      </div>
    </div>`;
  };

  
  const WIDGET_KINDS = [
    ["list", "清单", "把清单固定在桌面，随时查看与勾选。", "Ic.ProjectList.List"],
    ["calendar", "日历", "在桌面查看整月安排。", "Ic.Tabbar.Calendar"],
    ["matrix", "四象限", "按重要紧急四象限查看任务。", "Ic.Tabbar.Martix"],
    ["habit", "习惯", "打卡进度一目了然。", "Ic.Tabbar.Habit"],
    ["countdown", "倒数纪念日", "记住每一个重要日子。", "Ic.Tabbar.Countdown"],
  ];
  SET_PANES.widget = () => `
    <div class="st-scroll"><div class="st-title">桌面小部件</div>
      ${WIDGET_KINDS.map(([k, t, d, ic]) => `<div class="st-card st-widget">
        <div class="st-row" style="padding-left:18px"><span class="st-label">${t}</span>
          <span class="st-rlink" data-widget="${k}">添加 ${icon("Ic.ProjectList.Add", 12)}</span></div>
        <div class="st-widget-pv">${icon(ic, 34)}</div>
        <div class="st-desc" style="margin:8px 18px 14px">${d}</div>
      </div>`).join("")}
    </div>`;

  
  const SC_SECTIONS = [
    { g: "通用" },
    { k: "SyncTask", t: "同步任务", d: "Ctrl+S", e: true },
    { k: "Cancel", t: "取消", d: "Esc" },
    { k: "Undo", t: "撤销", d: "Ctrl+Z" },
    { k: "TextRedo", t: "重做", d: "Ctrl+Shift+Z" },
    { k: "Print", t: "打印", d: "Ctrl+P", e: true },
    { k: "PrintDetail", t: "打印任务详情", d: "", e: true },
    { k: "OpenOperationMenu", t: "打开操作菜单", d: "Ctrl+K" },
    { k: "Shortcut", t: "快捷键帮助", d: "?" },

    { g: "全局", desc: "全局快捷键仅在应用窗口在前台时生效（浏览器 / WebView 内运行）。" },
    { k: "ShortcutAddTask", t: "快速添加任务", d: "Alt+Shift+A", e: true },
    { k: "ShortcutOpenOrClose", t: "显示 / 隐藏主窗口", d: "Ctrl+Shift+E", e: true },
    { k: "PomoShortcut", t: "打开 / 关闭专注窗口", d: "Ctrl+Alt+P", e: true },
    { k: "ShortcutPin", t: "窗口置顶 / 取消置顶", d: "", e: true },
    { k: "LockShortcut", t: "锁定 / 解锁 OneForDone", d: "Ctrl+Shift+L", e: true },

    { g: "任务" },
    { k: "AddTask", t: "新建任务", d: "Ctrl+N", e: true },
    { k: "AddTaskUnder", t: "在下方添加任务", d: "Enter" },
    { k: "AddSubTask", t: "添加子任务", d: "Shift+Enter" },
    { k: "ExpandAllSection", t: "全部展开 / 折叠分组", d: "", e: true },
    { k: "ExpandAllTask", t: "全部展开 / 折叠子任务", d: "", e: true },
    { k: "OmListView", t: "列表视图", d: "", e: true, x: "V L" },
    { k: "OmKanbanView", t: "看板视图", d: "", e: true, x: "V K" },
    { k: "OmTimelineView", t: "时间线视图", d: "", e: true, x: "V T" },

    { g: "快捷设置", desc: "在任务标题里输入符号即可快速设置属性。" },
    { k: "QuickSetDate", t: "设置日期", d: "*" },
    { k: "QuickSetPriority", t: "设置优先级", d: "!" },
    { k: "QuickSetTag", t: "设置标签", d: "#" },
    { k: "QuickSetProject", t: "设置清单", d: "~/^" },
    { k: "QuickSetAssign", t: "设置指派", d: "@" },

    { g: "编辑任务" },
    { k: "CompleteTask", t: "完成 / 取消完成任务", d: "Ctrl+M", e: true },
    { k: "PinTask", t: "置顶 / 取消置顶任务", d: "", e: true },
    { k: "DeleteTask", t: "删除任务", d: "Alt+Delete", e: true },
    { k: "SetDate", t: "设置日期", d: "Ctrl+D", e: true },
    { k: "ClearDate", t: "清除日期", d: "Ctrl+Shift+D", e: true },
    { k: "SetToday", t: "设置日期为今天", d: "", e: true },
    { k: "SetTomorrow", t: "设置日期为明天", d: "", e: true },
    { k: "SetNextWeek", t: "设置日期为下周", d: "", e: true },
    { k: "SetNoPriority", t: "设置优先级：无", d: "", e: true },
    { k: "SetLowPriority", t: "设置优先级：低", d: "", e: true },
    { k: "SetMediumPriority", t: "设置优先级：中", d: "", e: true },
    { k: "SetHighPriority", t: "设置优先级：高", d: "", e: true },

    { g: "导航" },
    { k: "SearchTask", t: "搜索任务", d: "Ctrl+F", e: true },
    { k: "OpenSetting", t: "跳转到「设置」", d: "", e: true, x: "G S" },
    { k: "JumpAll", t: "跳转到「所有」", d: "", e: true, x: "G A" },
    { k: "JumpToday", t: "跳转到「今天」", d: "Alt+Shift+T", e: true, x: "G T" },
    { k: "JumpTomorrow", t: "跳转到「明天」", d: "", e: true, x: "G R" },
    { k: "JumpWeek", t: "跳转到「最近7天」", d: "Alt+Shift+N", e: true, x: "G N" },
    { k: "JumpAssign", t: "跳转到「指派给我」", d: "", e: true, x: "G M" },
    { k: "JumpInbox", t: "跳转到「收集箱」", d: "Alt+Shift+I", e: true, x: "G I" },
    { k: "JumpComplete", t: "跳转到「已完成」", d: "", e: true, x: "G C" },
    { k: "JumpAbandon", t: "跳转到「已放弃」", d: "", e: true, x: "G W" },
    { k: "JumpTrash", t: "跳转到「垃圾桶」", d: "", e: true, x: "G G" },
    { k: "JumpSummary", t: "跳转到「摘要」", d: "", e: true, x: "G B" },

    { g: "日历" },
    { k: "DayView", t: "日视图", d: "D / 1" },
    { k: "WeekView", t: "周视图", d: "W / 2" },
    { k: "MonthView", t: "月视图", d: "M / 3" },
    { k: "YearView", t: "年视图", d: "Y / 4" },
    { k: "AgendaView", t: "日程视图", d: "A / 5" },
    { k: "BackToToday", t: "回到今天", d: "T" },

    { g: "专注" },
    { k: "ContinueAndPause", t: "继续 / 暂停", d: "", e: true },
    { k: "StartAndDrop", t: "开始 / 放弃", d: "", e: true },
  ];
  const SC_DEF = {};
  SC_SECTIONS.forEach((r) => { if (r.k) SC_DEF[r.k] = r.d || ""; });

  function scMap() {
    st.settings.shortcuts = st.settings.shortcuts || {};
    return st.settings.shortcuts;
  }
  function scGet(k) {
    const m = scMap();
    return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : (SC_DEF[k] || "");
  }
  function scSet(k, v) { scMap()[k] = v; S.save(); }
  function scReset() { st.settings.shortcuts = {}; S.save(); }

  
  const HK_ALIAS = {
    Escape: "Esc", Delete: "Delete", Backspace: "Backspace", Enter: "Enter", Tab: "Tab", " ": "Space",
    ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Home: "Home", End: "End",
    PageUp: "PageUp", PageDown: "PageDown", Insert: "Insert",
  };
  function hkFromEvent(e) {
    const k = e.key;
    if (["Control", "Shift", "Alt", "Meta"].includes(k)) return "";
    const mods = [];
    if (e.ctrlKey || e.metaKey) mods.push("Ctrl");
    if (e.altKey) mods.push("Alt");
    if (e.shiftKey) mods.push("Shift");
    let key = HK_ALIAS[k] || (k.length === 1 ? k.toUpperCase() : k);
    /* 符号键本身已带 Shift（?: ! # @ ~ ^ *），不再叠加修饰键 */
    if (mods[mods.length - 1] === "Shift" && /^[?*!#@^~+:]$/.test(key)) mods.pop();
    return mods.concat(key).join("+");
  }
  function hkMatch(str, e) {
    if (!str) return false;
    const parts = String(str).split("+").map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return false;
    const key = parts.pop();
    const need = { ctrl: false, alt: false, shift: false };
    parts.forEach((p) => {
      const l = p.toLowerCase();
      if (l === "ctrl" || l === "cmd" || l === "win") need.ctrl = true;
      else if (l === "alt") need.alt = true;
      else if (l === "shift") need.shift = true;
    });
    const evKey = HK_ALIAS[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key);
    const norm = key.length === 1 ? key.toUpperCase() : key;
    if (norm !== evKey) return false;
    if ((e.ctrlKey || e.metaKey) !== need.ctrl) return false;
    if (!!e.altKey !== need.alt) return false;
    if (/^[?*!#@^~+:]$/.test(norm)) return true;   /* 符号键忽略 Shift 判定 */
    return !!e.shiftKey === need.shift;
  }

  SET_PANES.shortcuts = () => {
    const rows = [];
    let buf = [];
    /* 同一分组内的行连成一张卡：首行上圆角 8、末行下圆角 8，中间无圆角无间距 */
    const flush = () => {
      buf.forEach((r, i) => {
        const v = scGet(r.k);
        const cls = [r.e ? "edit" : "", i === 0 ? "first" : "", i === buf.length - 1 ? "last" : ""]
          .filter(Boolean).join(" ");
        rows.push(`<div class="st-scrow ${cls}" data-scrow="${r.k}">
          <span class="st-sct">${esc(r.t)}</span>
          ${r.x ? `<span class="st-scx">${esc(r.x)}</span>` : ""}
          ${r.e
            ? `<button class="st-hk" data-schk="${r.k}" title="点击修改快捷键">
                <span class="st-hkv">${esc(v || "未设置")}</span>
                <i class="st-hkx" data-schkx="${r.k}" title="清除">${icon("Ic.Common.Close", 8)}</i>
              </button>`
            : `<span class="st-hk static">${esc(v || "—")}</span>`}
        </div>`);
      });
      buf = [];
    };
    SC_SECTIONS.forEach((r) => {
      if (r.g) {
        flush();
        rows.push(`<div class="st-scgroup">${esc(r.g)}</div>${
          r.desc ? `<div class="st-scdesc">${esc(r.desc)}</div>` : ""}`);
        return;
      }
      buf.push(r);
    });
    flush();
    return `<div class="st-scroll st-scpane">
      <div class="st-scgrid">${rows.join("")}</div>
      <div class="st-scfoot"><button class="st-btn plain" data-setact="reset-sc">恢复默认</button></div>
    </div>`;
  };

  
  const CAL_COLORS = ["#4772FA", "#00C598", "#E13E39", "#FAA80C", "#8672D3", "#26B5C4"];
  /* 折行展开 + VEVENT 取值 */
  function parseIcs(text) {
    const src = String(text || "").replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").replace(/\r/g, "");
    const events = [];
    const chunks = src.split(/BEGIN:VEVENT/i).slice(1);
    const pick = (body, key) => {
      const re = new RegExp("^" + key + "[^:\\n]*:(.*)$", "im");
      const m = re.exec(body);
      return m ? m[1].trim() : "";
    };
    for (const c of chunks) {
      const body = c.split(/END:VEVENT/i)[0];
      const title = pick(body, "SUMMARY").replace(/\\,/g, ",").replace(/\\n/gi, " ");
      const start = icsDate(pick(body, "DTSTART"));
      if (!start) continue;
      const end = icsDate(pick(body, "DTEND"));
      const loc = pick(body, "LOCATION").replace(/\\,/g, ",");
      const desc = pick(body, "DESCRIPTION").replace(/\\n/gi, "\n").replace(/\\,/g, ",");
      const rrule = pick(body, "RRULE");
      const uid = pick(body, "UID").replace(/\\,/g, ",");
      const remind = icsTriggerMinutes(pick(body, "TRIGGER"));
      events.push({ date: start.date, time: start.time || "", allDay: !!start.allDay, title,
        end: end ? end.date : "", endTime: (end && end.time) || "", loc, desc, uid, rrule,
        reminders: remind == null ? [] : [remind] });
      /* 重复事件展开：最多 60 次、不超过一年（够日历显示用） */
      const m = /FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)/i.exec(rrule || "");
      if (m) {
        const until = /UNTIL=(\d{4})(\d{2})(\d{2})/i.exec(rrule);
        const cnt = /COUNT=(\d+)/i.exec(rrule);
        const maxN = Math.min(cnt ? Number(cnt[1]) : 60, 60);
        const stop = until ? `${until[1]}-${until[2]}-${until[3]}` : S.addDays(S.today(), 365);
        let d = new Date(`${start.date}T00:00:00`);
        for (let i = 1; i < maxN; i++) {
          const x = new Date(d);
          if (/^D/i.test(m[1])) x.setDate(x.getDate() + 1);
          else if (/^W/i.test(m[1])) x.setDate(x.getDate() + 7);
          else if (/^M/i.test(m[1])) x.setMonth(x.getMonth() + 1);
          else x.setFullYear(x.getFullYear() + 1);
          d = x;
          const key = S.dateKey(d);
          if (key > stop) break;
          events.push({ date: key, time: start.time || "", allDay: !!start.allDay, title,
            end: end ? end.date : "", endTime: (end && end.time) || "", loc, desc, uid, rrule,
            reminders: remind == null ? [] : [remind] });
        }
      }
    }
    return events.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }
  /* 20261021 / 20261021T093000 / 20261021T093000Z */
  function icsDate(v) {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2}))?(Z)?$/.exec(String(v || "").trim());
    if (!m) return null;
    const [, y, mo, d, h, mi, , z] = m;
    if (!h) return { date: `${y}-${mo}-${d}`, allDay: true };
    if (z) {
      const dt = new Date(`${y}-${mo}-${d}T${h}:${mi}:00Z`);
      const p2 = (n) => String(n).padStart(2, "0");
      return { date: `${dt.getFullYear()}-${p2(dt.getMonth() + 1)}-${p2(dt.getDate())}`,
        time: `${p2(dt.getHours())}:${p2(dt.getMinutes())}`, allDay: false };
    }
    return { date: `${y}-${mo}-${d}`, time: `${h}:${mi}`, allDay: false };
  }
  /* VALARM TRIGGER → 提前分钟数（ReminderUtils.ToTimeText / ToAllDayText 的 P 格式）
     -PT30M → 30（提前 30 分钟）；-P1D → 1440；PT0S → 0（准时） */
  function icsTriggerMinutes(v) {
    const t = String(v || "").trim();
    if (!t) return null;
    const m = /^(-)?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(t);
    if (!m) return null;
    const [, neg, w, d, h, mi, sec] = m;
    const total = (+w || 0) * 10080 + (+d || 0) * 1440 + (+h || 0) * 60 + (+mi || 0) + Math.round((+sec || 0) / 60);
    if (!neg) return 0;   
    return total;
  }
  
  function calFilter() {
    if (!st.ui.calFilter) st.ui.calFilter = { groups: [], lists: [], tags: [], filters: [], cals: [] };
    ["groups", "lists", "tags", "filters", "cals"].forEach((k) => {
      if (!Array.isArray(st.ui.calFilter[k])) st.ui.calFilter[k] = [];
    });
    return st.ui.calFilter;
  }
  function calTaskPass(t) {
    const f = calFilter();
    if (f.groups.length) {
      const list = st.lists.find((l) => l.id === t.listId);
      if (!list || !f.groups.includes(list.groupId)) return false;
    }
    if (f.lists.length && !f.lists.includes(t.listId)) return false;
    if (f.tags.length) {
      const tg = t.tags || [];
      if (!f.tags.some((x) => tg.includes(x))) return false;
    }
    if (f.filters.length) {
      const pass = f.filters.some((id) => {
        const flt = (st.filters || []).find((x) => x.id === id);
        return flt && S.matchFilter(t, flt);
      });
      if (!pass) return false;
    }
    return true;
  }
  const CAL_OCC = new Map();
  function calOccSet(t) {
    let s = CAL_OCC.get(t.id);
    if (!s) { s = new Set(S.occurrences(t.repeatRule, t.due, 420)); CAL_OCC.set(t.id, s); }
    return s;
  }
  function calTasksOn(key) {
    return st.tasks.filter((t) => !isArchived(t.listId) && calTaskPass(t) &&
      (t.due === key || (t.repeatRule && t.due && calOccSet(t).has(key))));
  }
  
  function calEventKey(calId, ev) {
    return `${calId}|${ev.uid || ev.title}|${ev.date}|${ev.time || ""}`;
  }
  function calEventsOn(key) {
    const f = calFilter();
    const out = [];
    const arch = st.calArchived || [], hide = st.calHidden || [];
    for (const c of (st.calendars || [])) {
      if (c.showStatus === "hidden") continue;
      if (f.cals.length && !f.cals.includes(c.id)) continue;
      for (const ev of (c.events || [])) {
        if (ev.date !== key) continue;
        const k = calEventKey(c.id, ev);
        if (hide.includes(k) || arch.includes(k)) continue;   /* CalendarEventDao 查询即过滤归档 */
        out.push({ ...ev, key: k, calId: c.id, color: c.color, calName: c.name, archived: false });
      }
    }
    return out;
  }
  /* 详情浮层按 key 找事件（含已归档） */
  function calEventByKey(k) {
    const i = String(k || "").indexOf("|");
    if (i < 0) return null;
    const calId = k.slice(0, i);
    const c = (st.calendars || []).find((x) => x.id === calId);
    if (!c) return null;
    const ev = (c.events || []).find((x) => calEventKey(c.id, x) === k);
    return ev ? { ...ev, key: k, calId: c.id, color: c.color, calName: c.name,
      archived: (st.calArchived || []).includes(k) } : null;
  }
  
  
  function calRepeatText(rrule) {
    const t = String(rrule || "");
    const m = /FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)/i.exec(t);
    if (!m) return "";
    const freq = m[1].toUpperCase();
    const iv = /INTERVAL=(\d+)/i.exec(t);
    const n = iv ? Math.max(1, Number(iv[1])) : 1;
    const dmap = { SU: "周日", MO: "周一", TU: "周二", WE: "周三", TH: "周四", FR: "周五", SA: "周六" };
    const byday = /BYDAY=([A-Z,]+)/i.exec(t);
    const wd = byday
      ? byday[1].split(",").map((x) => dmap[x.slice(-2).toUpperCase()]).filter(Boolean).join(", ")
      : "";
    const bymd = /BYMONTHDAY=(-?\d+)/i.exec(t);
    let text;
    if (freq === "DAILY") text = n > 1 ? `每 ${n} 天` : "每天";
    else if (freq === "WEEKLY") {
      if (n > 1) text = wd ? `每${n}周 ${wd}` : `每${n}周`;
      else text = wd ? `每周的${wd}` : "每周";
    } else if (freq === "MONTHLY") {
      const d = bymd ? `${Math.abs(Number(bymd[1]))}日` : "";
      text = n > 1 ? `每${n}个月的${d}` : (d ? `每月的${d}` : "每月");
    } else {
      const bym = /BYMONTH=(\d+)/i.exec(t);
      text = n > 1 ? `每${n}年` : "每年";
      if (bym) text += ` ${+bym[1]}月`;
    }
    const cnt = /COUNT=(\d+)/i.exec(t);
    const until = /UNTIL=(\d{4})(\d{2})(\d{2})/i.exec(t);
    if (cnt) text += `, 重复${cnt[1]}次后结束`;
    else if (until) text += `, 直到${until[1]}/${+until[2]}/${+until[3]}`;
    return text;
  }
  /* ReminderUtils.GetReminderText：0 → 准时；其余 → 「提前 N 单位」，单位按天/小时/分钟落档 */
  function calRemindText(mins) {
    if (mins === 0) return "准时提醒";
    if (mins % 1440 === 0) return `提前 ${mins / 1440} 天`;
    if (mins % 60 === 0) return `提前 ${mins / 60} 小时`;
    return `提前 ${mins} 分钟`;
  }
  /* DateUtils.FormatCalendarDateString（start, end 为 exclusive 的 DueEnd） */
  function calDetailDateText(e) {
    const thisYear = String(new Date().getFullYear());
    const dm = (k) => { const d = new Date(k + "T00:00:00"); return [d.getMonth() + 1, d.getDate()]; };
    const long = (k) => {
      const [mo, d] = dm(k);
      return k.slice(0, 4) === thisYear ? `${mo}月${d}日` : `${k.slice(0, 4)}年${mo}月${d}日`;
    };
    const short = (k) => { const [mo, d] = dm(k); return k.slice(0, 4) === thisYear ? `${mo}月${d}日` : `${k.slice(0, 4)}/${mo}/${d}`; };
    const wd = (k) => {
      const diff = Math.round((new Date(k + "T00:00:00") - new Date(S.today() + "T00:00:00")) / 86400000);
      if (diff === 0) return "今天";
      if (diff === 1) return "明天";
      if (diff === -1) return "昨天";
      return "周" + "日一二三四五六"[new Date(k + "T00:00:00").getDay()];
    };
    const allDay = e.allDay || !e.time;
    const end = e.end || e.date;
    if (end === e.date) {
      /* IsDurationInSameDay：单日（全天事件 DueEnd 已 +1 天，DisplayDateConverter 再 -1 天，等价同日） */
      return allDay ? `${long(e.date)}, ${wd(e.date)}`
        : `${long(e.date)}, ${wd(e.date)}, ${e.time} - ${e.endTime || e.time}`;
    }
    if (!allDay) {
      return `${short(e.date)}, ${e.time} - ${short(end)}, ${e.endTime || e.time}`;
    }
    const last = S.addDays(end, -1);
    return `${short(e.date)} - ${short(last)}`;
  }
  function openCalendarDetail(key, anchor) {
    const e = calEventByKey(key);
    if (!e) return;
    const remind = (e.reminders || []).map(calRemindText).join(", ");
    const rep = calRepeatText(e.rrule);
    const html = `<div class="cdw">
      <div class="cdw-body">
        <div class="cdw-head"><div class="cdw-title">${esc(e.title || "（无标题）")}</div></div>
        <div class="cdw-sep"></div>
        <div class="cdw-row">
          <span class="cdw-ico">${icon("Ic.CalendarType.DateRemind", 18)}</span>
          <div class="cdw-val">
            <div class="cdw-date">${esc(calDetailDateText(e))}</div>
            ${remind ? `<div class="cdw-sub"><span>${esc(remind)}</span><i>${icon("Ic.ScheduleDetail.Remind", 16)}</i></div>` : ""}
            ${rep ? `<div class="cdw-sub"><span>${esc(rep)}</span><i>${icon("Ic.ScheduleDetail.Repeat", 16)}</i></div>` : ""}
          </div>
          <span class="cdw-tail"></span>
        </div>
        ${e.loc ? `<div class="cdw-row plain">
          <span class="cdw-ico">${icon("Ic.ScheduleDetail.Locate", 18)}</span>
          <div class="cdw-val cdw-wrap">${esc(e.loc)}</div>
        </div>` : ""}
        ${e.desc ? `<div class="cdw-row plain cdw-rowtop">
          <span class="cdw-ico">${icon("Ic.ScheduleDetail.Detail", 18)}</span>
          <div class="cdw-val cdw-wrap">${esc(e.desc)}</div>
        </div>` : ""}
      </div>
      <div class="cdw-foot">
        <button class="cdw-cal" data-cdwcal>${icon("Ic.ProjectList.MoveTo", 18)}<span>${esc(e.calName)}</span></button>
        <button class="cdw-more" data-cdwmore title="更多">${icon("Ic.TaskDetail.More", 18)}</button>
        <div class="cdw-menu" hidden>
          <button class="pitem" data-cdwact="arch">${e.archived ? "取消归档" : "归档"}</button>
          <button class="pitem danger" data-cdwact="del">删除</button>
        </div>
      </div>
    </div>`;
    /* Placement=Right / VerticalOffset=-4；右侧越界则放左侧（HorizontalOffset=6） */
    let at = { x: 12, y: 80 };
    if (anchor) {
      const r = anchor.getBoundingClientRect();
      const W = 420, gap = 6;
      at = { x: r.right + gap + W <= window.innerWidth ? r.right + gap : Math.max(8, r.left - gap - W),
        y: r.top - 4 };
    }
    const p = popover(null, html, { cls: "cdw-pop", at });
    const menu = p.querySelector(".cdw-menu");
    p.querySelector("[data-cdwmore]").onclick = (ev) => {
      ev.stopPropagation();
      menu.hidden = !menu.hidden;
    };
    p.querySelectorAll("[data-cdwact]").forEach((b) => b.onclick = (ev) => {
      ev.stopPropagation();
      const act = b.dataset.cdwact;
      if (!st.calArchived) st.calArchived = [];
      if (act === "arch") {
        const i = st.calArchived.indexOf(e.key);
        const on = i < 0;
        if (on) st.calArchived.push(e.key); else st.calArchived.splice(i, 1);
        S.save();
        closePopover();
        render();
        toast(on ? "已归档日程" : "已取消归档", on ? { label: "撤销", fn: () => {
          st.calArchived = st.calArchived.filter((x) => x !== e.key);
          S.save(); render();
        } } : undefined);
        return;
      }
      if (!st.calHidden) st.calHidden = [];
      st.calHidden.push(e.key);
      S.save();
      closePopover();
      render();
      toast("已删除日程", { label: "撤销", fn: () => {
        st.calHidden = st.calHidden.filter((x) => x !== e.key);
        S.save(); render();
      } });
    });
  }

  /* 订阅源的日历名：X-WR-CALNAME（Google/Outlook/Apple 都会带） */
  function icsCalendarName(text) {
    const m = /^X-WR-CALNAME[^:\n]*:(.*)$/im.exec(String(text || ""));
    return m ? m[1].trim().replace(/\\,/g, ",") : "";
  }
  async function refreshCalendar(cal) {    try {
      const text = await (window.__desk && window.__desk.fetchIcs
        ? window.__desk.fetchIcs(cal.url)
        : fetch(cal.url).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); }));
      const events = parseIcs(text);
      cal.events = events;
      /* X-WR-CALNAME 是订阅源的日历名（RFC 5545 扩展），有就用它覆盖 URL 推断的名字 */
      const nm = icsCalendarName(text);
      if (nm) cal.name = nm;
      cal.updatedAt = Date.now();
      cal.error = "";
      if (!events.length) cal.error = "该地址没有可识别的日程";
    } catch (e) {
      cal.error = String(e && e.message ? e.message : e);
    }
    S.save();
    return cal;
  }
  
  function openAddCalendar() {
    const w = openMatrixWin("mxw-url", 488, 0, "");
    w.win.innerHTML = `<div class="mxw-head">添加 URL</div>
      <div class="url-body">
        <div class="url-hint">请输入你想要订阅的日历 URL：</div>
        <div class="url-field">
          <input class="url-input" data-calurl autocomplete="off" spellcheck="false" />
          <button class="url-clear" data-calclear hidden>${icon("Ic.Common.Close", 14)}</button>
        </div>
        <div class="url-err" data-calerr hidden></div>
        <div class="url-btns">
          <button class="url-btn primary" data-calsave>订阅</button>
          <button class="url-btn" data-calcancel>取消</button>
        </div>
      </div>
      <button class="mxw-close" data-calwinclose>${icon("Ic.Common.Close", 16)}</button>`;
    const input = w.win.querySelector("[data-calurl]");
    const err = w.win.querySelector("[data-calerr]");
    const clear = w.win.querySelector("[data-calclear]");
    const saveBtn = w.win.querySelector("[data-calsave]");
    const cancelBtn = w.win.querySelector("[data-calcancel]");
    const showErr = (t) => { err.textContent = t; err.hidden = false; clear.hidden = !input.value; input.focus(); input.select(); };
    /* InitData：剪贴板里像日历地址就直接填好并全选（原文 https: / webcal: 开头，或 calendar.ics 结尾） */
    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then((clip) => {
        const t = String(clip || "");
        if (!input.value && t && (/^(https:|webcal:)/.test(t) || /calendar\.ics$/.test(t))) {
          input.value = t.trim(); clear.hidden = !input.value; input.select();
        }
      }).catch(() => {});
    }
    input.addEventListener("input", () => { clear.hidden = !input.value; err.hidden = true; });
    clear.onclick = () => { input.value = ""; clear.hidden = true; err.hidden = true; input.focus(); };
    cancelBtn.onclick = w.close;
    w.win.querySelector("[data-calwinclose]").onclick = w.close;
    const setBusy = (b) => {
      saveBtn.textContent = b ? "正在订阅…" : "订阅";
      saveBtn.disabled = b; saveBtn.style.opacity = b ? "0.7" : "1";
      input.readOnly = b; cancelBtn.disabled = b;
    };
    saveBtn.onclick = async () => {
      setBusy(true);
      err.hidden = true;
      const raw = input.value.trim();
      const url = raw.replace(/^webcal:\/\//i, "https://");
      if ((st.calendars || []).some((c) => String(c.url || "").replace(/^webcal:\/\//i, "https://") === url)) {
        setBusy(false);
        return showErr("抱歉，你已订阅过该日历");
      }
      if (!/^(https?|webcal):\/\//i.test(raw)) {
        setBusy(false);
        return showErr("日历URL无效，请重新输入。");
      }
      const cal = {
        id: S.uid("cal"),
        name: url.split("/").pop().replace(/\.ics$/i, "") || "订阅日历",
        url,
        color: CAL_COLORS[(st.calendars || []).length % CAL_COLORS.length],
        events: [],
        updatedAt: 0,
        error: "",
      };
      await refreshCalendar(cal);
      setBusy(false);
      if (cal.error && !cal.events.length) return showErr("日历URL无效，请重新输入。");
      st.calendars = [...(st.calendars || []), cal];
      S.save();
      w.close();
      render();
      flash(`已订阅「${cal.name}」，共 ${cal.events.length} 个日程`);
    };
    setTimeout(() => input.focus(), 100); /* OnAddWindowLoaded: await Task.Delay(100) */
    return w;
  }
  
  const HOL_SHOW = [["show", "在智能清单和日历中显示"], ["calendar", "仅在日历中显示"], ["hidden", "隐藏"]];
  function calendarsHtml() {
    const list = st.calendars || [];
    if (!list.length) return `<div class="cal-sub-empty">还没有订阅任何日历</div>`;
    return list.map((c) => c.kind === "holiday"
      ? `<div class="cal-sub-row" data-holsub="${c.id}">
      <i class="cal-sub-dot" style="background:${c.color}"></i>
      <div class="cal-sub-main">
        <div class="cal-sub-name">${esc(c.name)}</div>
        <div class="cal-sub-meta">${esc((HOL_SHOW.find((x) => x[0] === (c.showStatus || "show")) || HOL_SHOW[0])[1])}</div>
      </div>
      <button class="icon-btn" data-holsub="${c.id}" title="编辑">${icon("Ic.ProjectList.More", 16)}</button>
    </div>`
      : `<div class="cal-sub-row" data-calsub="${c.id}">
      <i class="cal-sub-dot" style="background:${c.color}"></i>
      <div class="cal-sub-main">
        <div class="cal-sub-name">${esc(c.name)}</div>
        <div class="cal-sub-meta">${esc(c.error ? c.error : `${(c.events || []).length} 个日程 · ${new Date(c.updatedAt).toLocaleDateString()}`)}</div>
      </div>
      <button class="icon-btn" data-calref="${c.id}" title="刷新">${icon("Ic.AI.Refresh", 16)}</button>
      <button class="icon-btn" data-caldel="${c.id}" title="取消订阅">${icon("Ic.Common.Delete", 16)}</button>
    </div>`).join("");
  }

  
  function openHolidaySubs(id) {
    const c = (st.calendars || []).find((x) => x.id === id);
    if (!c) return;
    const w = openMatrixWin("mxw-hol", 420, 0, "");
    let name = c.name || "";
    let color = c.color || "#4CA1FF";
    let status = c.showStatus || "show";
    let remind = !!c.reminder;
    let expired = !!c.expired;

    const paint = () => {
      w.win.innerHTML = `<div class="mxw-head hol-head">编辑${expired
        ? `<button class="hol-warn" data-holwarn>${icon("Ic.Common.LargeWarning", 18)}</button>` : ""}</div>
        <div class="hol-body">
          <div class="hol-row">
            <span class="hol-lab">名称</span>
            <div class="hol-ctl"><input class="hol-name" data-holname maxlength="64" value="${esc(name)}" /></div>
          </div>
          <div class="hol-row">
            <span class="hol-lab">颜色</span>
            <div class="hol-ctl"><div class="hol-colors">
              ${TAG_COLORS.map((x) => `<button class="hol-cw${color.toLowerCase() === x.toLowerCase() ? " on" : ""}"
                data-holcolor="${x}" style="--c:${x}"><i></i></button>`).join("")}
              <button class="hol-cw add" data-holcustom title="自定义颜色">${icon("Ic.ProjectList.Add", 12)}</button>
              <input type="color" class="hol-native" data-holnative value="${/^#[0-9a-f]{6}$/i.test(color) ? color : TAG_COLORS[0]}" />
            </div></div>
          </div>
          <div class="hol-row">
            <span class="hol-lab">显示</span>
            <div class="hol-ctl">
              <button class="adp-sel hol-sel" data-holsel>${icon("Ic.Common.DownArrow", 12)}<span>${esc((HOL_SHOW.find((x) => x[0] === status) || HOL_SHOW[0])[1])}</span></button>
            </div>
          </div>
          <div class="hol-line"></div>
          <div class="hol-remind">
            <button class="hol-switch${remind ? " on" : ""}" data-holremind role="switch" aria-checked="${remind}"><i></i></button>
            <span>提醒</span>
          </div>
          <div class="hol-foot">
            <button class="hol-btn primary" data-holok>确定</button>
            <button class="hol-btn" data-holcancel>取消</button>
          </div>
        </div>
        <div class="hol-top">
          <button class="hol-ico" data-holmore title="更多">${icon("Ic.ProjectList.More", 18)}</button>
          <button class="hol-ico" data-holclose title="关闭">${icon("Ic.Common.Close", 18)}</button>
        </div>`;
      const nameIn = w.win.querySelector("[data-holname]");
      nameIn.oninput = () => { name = nameIn.value; };
      w.win.querySelectorAll("[data-holcolor]").forEach((b) => b.onclick = () => {
        color = b.dataset.holcolor; paint();
      });
      const native = w.win.querySelector("[data-holnative]");
      w.win.querySelector("[data-holcustom]").onclick = () => native.click();
      native.oninput = () => { color = native.value; paint(); };
      /* 显示下拉：CustomComboBox 32 高，项 32、勾在右 */
      const sel = w.win.querySelector("[data-holsel]");
      sel.onclick = () => {
        if (sel.classList.contains("open")) return;
        sel.classList.add("open");
        const list = document.createElement("div");
        list.className = "adp-list hol-list";
        list.innerHTML = HOL_SHOW.map(([v, t]) => `<button class="adp-li" data-holshow="${v}">
          <span>${t}</span>${v === status ? `<i class="adp-tick">${icon("Ic.Common.CheckedInside", 14)}</i>` : ""}</button>`).join("");
        sel.parentElement.appendChild(list);
        const r = sel.getBoundingClientRect(), pr = list.parentElement.getBoundingClientRect();
        list.style.left = "0";
        list.style.top = `${r.bottom - pr.top + 2}px`;
        list.style.width = `${r.width}px`;
        const close = () => { list.remove(); sel.classList.remove("open"); };
        list.querySelectorAll("[data-holshow]").forEach((b) => b.onclick = () => {
          status = b.dataset.holshow; close(); paint();
        });
        setTimeout(() => document.addEventListener("mousedown", function off(ev) {
          if (!list.contains(ev.target) && ev.target !== sel) { close(); document.removeEventListener("mousedown", off); }
        }), 0);
      };
      w.win.querySelector("[data-holremind]").onclick = () => {
        remind = !remind;
        const b = w.win.querySelector("[data-holremind]");
        b.classList.toggle("on", remind); b.setAttribute("aria-checked", String(remind));
      };
      w.win.querySelector("[data-holok]").onclick = () => {
        c.name = name.trim() || c.name;
        c.color = color; c.showStatus = status; c.reminder = remind;
        S.save(); w.close(); render(); flash("已保存");
      };
      w.win.querySelector("[data-holcancel]").onclick = w.close;
      w.win.querySelector("[data-holclose]").onclick = w.close;
      w.win.querySelector("[data-holmore]").onclick = (ev) => openHolidayMenu(c, ev.currentTarget);
      const warn = w.win.querySelector("[data-holwarn]");
      if (warn) warn.onclick = (ev) => openHolidayMenu(c, ev.currentTarget, true);
    };
    paint();
    return w;
  }
  /* ShowMorePopup：静默（DoNotDisturbInCalendar）/ 取消订阅
     弹层从「更多」右侧 32 起（Placement=Left, HorizontalOffset 32, VerticalOffset 12）；
     从过期警告图标弹出时走右侧 Placement=Right（HorizontalOffset -32）。 */
  function openHolidayMenu(c, anchor, right) {
    const r = anchor.getBoundingClientRect();
    const box = popover(anchor, `<button class="mi" data-hm="muted">静默</button>
      <button class="mi" data-hm="unsub">取消订阅</button>`, right
      ? { at: { x: r.right + 8, y: r.top + 12 } }
      : { at: { x: r.right + 32, y: r.bottom + 12 } });
    const mk = box.querySelector('[data-hm="muted"]');
    if (st.settings.dndCalendar) mk.insertAdjacentHTML("beforeend", `<i class="mi-tick">${icon("Ic.Common.CheckedInside", 14)}</i>`);
    mk.onclick = () => {
      closePopover();
      const on = !!st.settings.dndCalendar;
      confirmDialog("静默", on ? "关闭后，日历事件会重新弹出提醒。是否关闭？" : "开启后，日历事件将不再弹出提醒。是否开启？",
        on ? "关闭" : "开启", () => {
          st.settings.dndCalendar = !on; S.save(); toast(st.settings.dndCalendar ? "已开启" : "已关闭");
        });
    };
    box.querySelector('[data-hm="unsub"]').onclick = () => {
      closePopover();
      confirmDialog("取消订阅", "取消后该日历将从日历视图移除，是否继续？", "确定", () => {
        st.calendars = (st.calendars || []).filter((x) => x.id !== c.id);
        S.save(); render(); if (document.querySelector("[data-setwin]") && document.querySelector(".st-scroll")) refreshSetPane(); flash("已取消订阅");
      });
    };
  }

  
  const REM_W = 324, REM_H = 172, REM_STACK = 8, REM_GAP = 16;
  function remHost() {
    let h = document.getElementById("remHost");
    if (!h) { h = document.createElement("div"); h.id = "remHost"; document.body.appendChild(h); }
    return h;
  }
  function layoutReminders() {
    const list = [...document.querySelectorAll(".rem-pop")];
    list.forEach((el, i) => {
      const k = i;                            
      el.style.bottom = `${REM_GAP + REM_STACK * k}px`;
      el.style.setProperty("--rem-o", String(1 - 0.05 * k));
      el.style.zIndex = String(900 + k);
    });
  }
  function closeReminder(el) {
    el.classList.add("out");
    setTimeout(() => { el.remove(); layoutReminders(); }, 180);
  }
  
  const SNOOZE_PRESET = [15, 30, 60, 180];
  function snoozeDurText(m) {
    const h = Math.floor(m / 60), mi = m % 60, out = [];
    if (h > 0) out.push(`${h} 小时`);
    if (mi > 0 || h === 0) out.push(`${mi} 分钟`);
    return out.join(" ");
  }
  function snoozeItems() {
    const list = [
      { k: "15m", label: "15 分钟", mins: 15 },
      { k: "30m", label: "30 分钟", mins: 30 },
      { k: "1h", label: "1 小时", mins: 60 },
      { k: "3h", label: "3 小时", mins: 180 },
    ];
    const now = new Date();
    const mm = now.getHours() * 60 + now.getMinutes();
    if (mm < 540) list.push({ k: "TodayMorning", label: "今天上午", at: [0, 9] });
    else if (mm < 780) list.push({ k: "TodayAfternoon", label: "今天下午", at: [0, 13] });
    else if (mm < 1020) list.push({ k: "TodayEvening", label: "今天傍晚", at: [0, 17] });
    else if (mm >= 1200) list.push({ k: "TomorrowMorning", label: "明天上午", at: [1, 9] });
    else list.push({ k: "TodayNight", label: "今天晚上", at: [0, 20] });
    list.push({ k: "Tomorrow", label: "明天", day: 1 });
    const last = Number(st.settings.lastSnooze || 0);
    if (last > 0 && !SNOOZE_PRESET.includes(last)) {
      list.push({ k: "__hdr", label: "最近使用", header: true });
      list.push({ k: "recent", label: snoozeDurText(last), mins: last, sep: true });
    }
    list.push({ k: "custom", label: "自定义", sep: true });
    return list;
  }
  function applySnooze(t, el, ts, lastMinutes) {
    /* 重排：清掉已触发标记，snoozeAt 到点后由 checkReminders 重新唤起 */
    t.remindersFired = (t.remindersFired || []).filter((k) => k !== S.fireKey(t));
    t.snoozeAt = ts;
    if (lastMinutes && !SNOOZE_PRESET.includes(lastMinutes)) st.settings.lastSnooze = lastMinutes;
    S.save(); closeReminder(el); render();
  }
  function openSnoozeMenu(btn, t, el) {
    const items = snoozeItems();
    const p = popover(btn, `<div class="menu snooze-menu">${items.map((it) => it.header
      ? `<div class="mi-hdr">${esc(it.label)}</div>`
      : `<button class="mi${it.sep ? " sep" : ""}" data-snz="${it.k}">${esc(it.label)}</button>`).join("")}</div>`,
      { cls: "snooze-pop" });
    p.querySelectorAll("[data-snz]").forEach((b) => b.onclick = () => {
      const it = items.find((x) => x.k === b.dataset.snz);
      closePopover();
      if (!it) return;
      if (it.k === "custom") return openCustomSnooze(btn, t, el);
      if (it.mins) return applySnooze(t, el, Date.now() + it.mins * 60000, it.mins);
      if (it.day) return applySnooze(t, el, Date.now() + it.day * 864e5, 0);
      if (it.at) {
        const d = new Date();
        d.setDate(d.getDate() + it.at[0]); d.setHours(it.at[1], 0, 0, 0);
        return applySnooze(t, el, d.getTime(), 0);
      }
    });
  }
  function openCustomSnooze(btn, t, el) {
    const p2 = (v) => String(v).padStart(2, "0");
    const html = `<div class="snz-custom">
      <div class="snz-row">
        <div class="snz-cell"><input class="snz-num" type="number" min="0" max="23" value="0" data-snzh /><span class="snz-u">小时</span></div>
        <div class="snz-cell"><input class="snz-num" type="number" min="0" max="59" value="5" data-snzm /><span class="snz-u">分钟</span></div>
      </div>
      <div class="snz-prev"></div>
      <div class="snz-btns">
        <button class="snz-ok" data-snzok>确定</button>
        <button class="snz-cancel" data-snzcancel>取消</button>
      </div>
    </div>`;
    const p = popover(btn, html, { cls: "snooze-custompop" });
    const hi = p.querySelector("[data-snzh]"), mi = p.querySelector("[data-snzm]");
    const prev = p.querySelector(".snz-prev");
    const mins = () => Math.max(1, (Number(hi.value) || 0) * 60 + (Number(mi.value) || 0));
    const paint = () => {
      const d = new Date(Date.now() + mins() * 60000);
      prev.textContent = `于${d.getMonth() + 1}月${d.getDate()}日 ${p2(d.getHours())}:${p2(d.getMinutes())}提醒`;
    };
    paint();
    hi.oninput = paint; mi.oninput = paint;
    p.querySelector("[data-snzcancel]").onclick = () => closePopover();
    p.querySelector("[data-snzok]").onclick = () => { const m = mins(); closePopover(); applySnooze(t, el, Date.now() + m * 60000, m); };
  }

  function showReminder(t) {
    if (document.querySelector(`.rem-pop[data-rem="${t.id}"]`)) return;
    const host = remHost();
    const el = document.createElement("div");
    el.className = "rem-pop";
    el.dataset.rem = t.id;
    el.innerHTML = `<div class="rem-in">
      <div class="rem-head">
        <span class="rem-ico">${icon("Ic.Tabbar.Notification", 15)}</span>
        <span class="rem-time">${esc(t.due ? `${t.due.slice(5).replace("-", "/")} ${t.dueTime}` : "")}</span>
        ${t.repeatRule ? `<span class="rem-rep">${icon("Ic.TaskDetail.Repeat", 13)}</span>` : ""}
        <button class="rem-x rem-focus" data-remfocus title="专注">${icon("Ic.ProjectList.Focus", 14)}</button>
        <button class="rem-x rem-close" data-remclose title="关闭">${svgClose(18)}</button>
      </div>
      <div class="rem-body" data-remopen>
        <div class="rem-title">${esc(t.title || "无标题")}</div>
      </div>
      <div class="rem-foot">
        <button class="rem-btn primary" data-remdone>完成</button>
        <button class="rem-btn ghost" data-remsnooze>稍后提醒</button>
      </div>
    </div>`;
    el.style.setProperty("--rem-o", "0");
    host.appendChild(el);
    requestAnimationFrame(() => layoutReminders());
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-remclose]")) { closeReminder(el); return; }
      if (e.target.closest("[data-remsnooze]")) {
        openSnoozeMenu(e.target.closest("[data-remsnooze]"), t, el);
        return;
      }
      if (e.target.closest("[data-remdone]")) {
        S.setDone(t.id, true); closeReminder(el); render(); return;
      }
      if (e.target.closest("[data-remfocus]")) { closeReminder(el); toast("已加入专注"); return; }
      if (e.target.closest("[data-remopen]")) { closeReminder(el); openDetail(t.id); return; }
    });
    return el;
  }

  
  const CAROUSEL_W = 400, CAROUSEL_PRO_W = 508;
  const CAROUSEL_EASE = "cubic-bezier(0.25,0.46,0.45,0.94)";
  const WELCOME_SLIDES = [
    { t: "把任务放进日历，时间一眼看清", ic: "Ic.Tabbar.Calendar" },
    { t: "清单、标签、过滤器，想怎么组织都行", ic: "Ic.Tabbar.List" },
    { t: "专注计时与习惯打卡，坚持看得见", ic: "Ic.Tabbar.Focus" },
  ];
  function carouselHtml(slides, idx, w) {
    return `<div class="crs-view" style="width:${w}px">
      ${slides.map((s, i) => `<div class="crs-col" data-crscol="${i}"${i < idx ? ' style="width:0"' : ""}>
        <div class="crs-art">${icon(s.ic, 96)}</div>
      </div>`).join("")}
    </div>
    <div class="crs-title">${esc(slides[idx].t)}</div>
    <div class="crs-dots">
      ${slides.map((_, i) => `<button class="crs-dot" data-crsdot="${i}" style="margin:0 2px"></button>`).join("")}
      <span class="crs-pill" style="left:2px"></span>
    </div>`;
  }
  function openWelcome() {
    const m = openModal(`<div class="wl-wrap">${carouselHtml(WELCOME_SLIDES, 0, CAROUSEL_W)}</div>
      <div class="wl-foot"><button class="btn-primary" data-wlgo>开始使用</button></div>`, { cls: "wlmodal" });
    let idx = 0, busy = false;
    const wrap = m.body.querySelector(".wl-wrap");
    const cols = [...wrap.querySelectorAll("[data-crscol]")];
    const title = wrap.querySelector(".crs-title");
    const pill = wrap.querySelector(".crs-pill");
    const dots = [...wrap.querySelectorAll("[data-crsdot]")];
    const placePill = () => { pill.style.transform = `translateX(${idx * 8}px)`; };
    placePill();
    /* 一次切换：先播列宽收缩（0.6s），图片 0.3s 交叉，指示条 0.3s 跟随 */
    const go = (target) => {
      if (busy || target === idx || target < 0 || target >= cols.length) return;
      busy = true;
      const forward = target > idx;
      if (forward) {
        const cur = cols[idx], nxt = cols[target];
        cur.style.width = "0px";
        cur.classList.add("out");
        nxt.classList.remove("out");
        title.textContent = WELCOME_SLIDES[target].t;
      } else {
        const cur = cols[idx], prv = cols[target];
        cur.style.width = "0px";
        cur.classList.add("out");
        prv.style.width = `${CAROUSEL_W}px`;
        prv.classList.remove("out");
        title.textContent = WELCOME_SLIDES[target].t;
      }
      /* 反向时把中间跳过的列也收起来 */
      cols.forEach((c, i) => { if (i !== target) c.style.width = i < target ? "0px" : `${CAROUSEL_W}px`; });
      cols.forEach((c, i) => c.classList.toggle("out", i < target));
      idx = target;
      placePill();
      setTimeout(() => { busy = false; }, 620);
    };
    dots.forEach((b) => b.onclick = () => go(+b.dataset.crsdot));
    /* 自动轮播：每 4s 前进一张，到最后一张后回到第一张（MoveToFrontStory） */
    let timer = setInterval(() => go(idx === cols.length - 1 ? 0 : idx + 1), 4000);
    const stop = () => { clearInterval(timer); timer = null; };
    m.el.addEventListener("mousedown", stop, { once: true });
    m.body.querySelector("[data-wlgo]").onclick = () => { stop(); m.close(); };
    m.closeAll = () => { stop(); m.close(); };
    return m;
  }

  
  const PRO_SLIDES = [
    { k: "Year", t: "年视图", d: "年视图为你提供更宏观的年度视角，开启热力图即可一览全年任务分布，帮助你更好地回顾成果、规划目标。" },
    { k: "Month", t: "月视图", d: "在月视图中，你可以清晰地看到整个月的日程安排，方便地进行未来规划和回顾复盘。" },
    { k: "Week", t: "周视图", d: "周视图提供了更加具体的一周时间轴，你可以直观地看到一周的空闲或忙碌状态，并自由地制定和调整安排。" },
    { k: "Day", t: "日视图", d: "日视图专注于当天的规划与追踪，你可以放心跟着时间轴完成任务，帮助你轻松达成每日目标。" },
    { k: "Agenda", t: "日程视图", d: "在日程视图中，你不仅可以按时间顺序查看当天的任务，也可以上下滚动浏览过去的内容和未来的安排。" },
    { k: "MultiDays", t: "多日视图", d: "多日视图可自定义展示天数，你可以通过增减天数来应对出差、旅行、活动等各种场景。" },
    { k: "MultiWeeks", t: "多周视图", d: "多周视图可自定义展示周数，你可以选择2周、3周，确保日常任务密集时也能一目了然。" },
  ];
  /* 每张示意图的骨架都按对应视图的格子数画：年=4×3 个月、月=7×5、周=7 列、日=1 列 …… */
  function proArt(kind) {
    const W = 508, H = 240, bar = "#191919", accent = "#4772FA";
    const chip = (x, y, w, c) => `<rect x="${x}" y="${y}" width="${w}" height="3" rx="1.5" fill="${c}" opacity=".55"/>`;
    let inner = "";
    if (kind === "Year") {
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
        const x = 26 + c * 116, y = 44 + r * 62;
        inner += `<rect x="${x}" y="${y}" width="100" height="50" rx="6" fill="#fff" opacity=".9"/>`;
        inner += `<text x="${x + 8}" y="${y + 15}" font-size="9" fill="#8C8C8C">${r * 4 + c + 1} 月</text>`;
        for (let i = 0; i < 10; i++) inner += `<rect x="${x + 8 + (i % 5) * 17}" y="${y + 22 + Math.floor(i / 5) * 12}" width="12" height="8" rx="2" fill="${accent}" opacity="${0.12 + ((i * 7 + r * 3 + c) % 5) * 0.14}"/>`;
      }
    } else if (kind === "Month") {
      for (let d = 0; d < 7; d++) inner += `<text x="${30 + d * 66}" y="42" font-size="9" fill="#8C8C8C">${"一二三四五六日"[d]}</text>`;
      for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) {
        const x = 24 + c * 66, y = 50 + r * 36;
        inner += `<rect x="${x}" y="${y}" width="62" height="32" rx="4" fill="#fff" opacity=".75"/>`;
        if ((r * 7 + c) % 3 === 0) inner += chip(x + 5, y + 14, 30, accent);
        if ((r * 7 + c) % 4 === 1) inner += chip(x + 5, y + 21, 22, "#00C598");
      }
    } else if (kind === "Week" || kind === "Day") {
      const cols = kind === "Week" ? 7 : 1, cw = kind === "Week" ? 66 : 300;
      for (let r = 0; r < 6; r++) inner += `<text x="14" y="${58 + r * 32}" font-size="8" fill="#8C8C8C">${8 + r * 2}:00</text>`;
      for (let d = 0; d < cols; d++) {
        const x = 46 + d * (cw + 4);
        inner += `<rect x="${x}" y="44" width="${cw}" height="182" rx="5" fill="#fff" opacity=".7"/>`;
        inner += `<rect x="${x}" y="${44 + (d % 3) * 46}" width="${cw}" height="${26 + (d % 2) * 16}" rx="4" fill="${d % 2 ? "#00C598" : accent}" opacity=".28"/>`;
      }
    } else if (kind === "Agenda") {
      for (let i = 0; i < 5; i++) {
        const y = 42 + i * 38;
        inner += `<text x="26" y="${y + 14}" font-size="9" fill="#8C8C8C">${9 + i}:00</text>`;
        inner += `<rect x="66" y="${y}" width="${340 - i * 20}" height="26" rx="5" fill="${i % 2 ? "#00C598" : accent}" opacity=".22"/>`;
        inner += chip(76, y + 11, 90, i % 2 ? "#00C598" : accent);
      }
    } else {
      const cols = kind === "MultiDays" ? 4 : 7, rows = kind === "MultiWeeks" ? 2 : 1;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const cw2 = (456 - (cols - 1) * 6) / cols, x = 26 + c * (cw2 + 6), y = 44 + r * 92;
        inner += `<rect x="${x}" y="${y}" width="${cw2}" height="84" rx="5" fill="#fff" opacity=".72"/>`;
        for (let i = 0; i < 3; i++) inner += `<rect x="${x + 6}" y="${y + 14 + i * 14}" width="${cw2 - 22 + (i % 2) * 10}" height="8" rx="3" fill="${i ? accent : "#00C598"}" opacity=".28"/>`;
      }
    }
    return `<svg class="pro-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
      <defs><linearGradient id="proBg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#EEF3FF"/><stop offset="1" stop-color="#F7F9FF"/></linearGradient></defs>
      <rect width="${W}" height="${H}" fill="url(#proBg)"/>${inner}</svg>`;
  }
  function openUpgradePro() {
    const m = openModal(`<div class="pro-wrap">
      <button class="icon-btn pro-close" data-proclose>${svgClose(16)}</button>
      <div class="pro-stage">
        <div class="pro-clip">
          ${PRO_SLIDES.map((s, i) => `<div class="pro-slide${i ? " out" : ""}" data-proslide="${i}">${proArt(s.k)}</div>`).join("")}
        </div>
        <button class="pro-arrow left" data-proleft title="上一张">${icon("Ic.Common.LeftArrow", 18)}</button>
        <button class="pro-arrow right" data-proright title="下一张">${icon("Ic.Common.RightArrow", 18)}</button>
      </div>
      <div class="pro-dots">${PRO_SLIDES.map((_, i) => `<button class="pro-dot" data-prodot="${i}"></button>`).join("")}<span class="pro-pill"></span></div>
      <div class="pro-title"></div>
      <div class="pro-desc"></div>
      <div class="pro-foot"><button class="btn-primary" data-probuy>升级高级会员</button><button class="btn-ghost" data-proclose2>以后再说</button></div>
    </div>`, { cls: "promodal" });
    const slides = [...m.body.querySelectorAll("[data-proslide]")];
    const pill = m.body.querySelector(".pro-pill");
    const title = m.body.querySelector(".pro-title");
    const desc = m.body.querySelector(".pro-desc");
    let idx = 0, busy = false;
    const paint = (next) => {
      /* MoveToNext：上张 1→0、下张 0→1 各 0.3s，同时下张 MaxWidth 0→508 用 0.6s EaseOut 推开 */
      slides.forEach((el, i) => el.classList.toggle("out", i !== next && i !== idx));
      const cur = slides[idx], nxt = slides[next];
      cur.classList.remove("in"); nxt.classList.add("in");
      nxt.style.width = "508px";
      title.textContent = PRO_SLIDES[next].t;
      desc.textContent = PRO_SLIDES[next].d;
      pill.style.transform = `translateX(${next * 8}px)`;
      idx = next;
    };
    const go = (next) => {
      if (busy || next === idx || next < 0 || next >= slides.length) return;
      busy = true;
      const cur = slides[idx];
      cur.classList.remove("in");
      cur.style.width = "0px";
      slides[next].classList.add("in");
      slides[next].style.width = "508px";
      title.textContent = PRO_SLIDES[next].t;
      desc.textContent = PRO_SLIDES[next].d;
      pill.style.transform = `translateX(${next * 8}px)`;
      idx = next;
      setTimeout(() => { busy = false; }, 610);
    };
    slides[0].classList.add("in");
    title.textContent = PRO_SLIDES[0].t;
    desc.textContent = PRO_SLIDES[0].d;
    pill.style.transform = "translateX(0px)";
    m.body.querySelectorAll("[data-prodot]").forEach((b) => b.onclick = () => go(+b.dataset.prodot));
    m.body.querySelector("[data-proleft]").onclick = () => { stop(); go(idx === 0 ? slides.length - 1 : idx - 1); };
    m.body.querySelector("[data-proright]").onclick = () => { stop(); go(idx === slides.length - 1 ? 0 : idx + 1); };
    m.body.querySelector("[data-probuy]").onclick = () => toast("OneForDone 是开源自托管软件，没有付费会员；全部功能都在你自己的服务器上");
    m.body.querySelectorAll("[data-proclose],[data-proclose2]").forEach((b) => b.onclick = () => { stop(); m.close(); });
    
    let timer = setInterval(() => go(idx === slides.length - 1 ? 0 : idx + 1), 5000);
    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    m.el.addEventListener("mousedown", stop);
    m.closeAll = () => { stop(); m.close(); };
    return m;
  }

  /* ===== 团队：创建 / 邀请 / 成员 / 权限 =====
     团队清单与任务由服务端扇出到每个成员自己的同步空间，所以客户端看到的就是普通清单/任务；
     这里只负责成员关系管理与权限展示。所有写操作成功后立即 syncNow，让本地副本带上最新角色。 */
  function cloudReadyForTeam() {
    if (window.Cloud && Cloud.isActive()) return true;
    toast("团队需要先登录云端账号");
    openLogin();
    return false;
  }

  async function teamSync(message) {
    try { await Cloud.syncNow(); } catch (e) { /* 离线时保留本地，下次自动重试 */ }
    if (message) toast(message);
    render();
  }

  async function copyTeamCode(code) {
    try {
      await navigator.clipboard.writeText(code);
      toast("邀请码已复制");
    } catch {
      prompt("复制邀请码", code);
    }
  }

  function openTeamHub(view = "home") {
    if (!cloudReadyForTeam()) return;
    const m = openModal("", { title: "团队", cls: "team-modal" });
    const paint = (v) => {
      if (v === "create") {
        m.body.innerHTML = `
          <div class="team-form-head"><button class="team-back" data-team-back>${icon("Ic.Common.LeftArrow", 14)}</button><b>创建团队</b></div>
          <div class="team-form">
            <label>团队名称</label>
            <input class="team-input" data-team-name maxlength="60" placeholder="例如：产品设计组" />
            <label>团队颜色</label>
            <div class="team-colors" data-team-colors>${ACCENTS.slice(0, 8).map((c, i) => `<button class="team-color ${i === 0 ? "on" : ""}" data-team-color="${c}" style="--c:${c}"></button>`).join("")}</div>
            <button class="btn-primary team-primary" data-team-create>${icon("Ic.Sharing.Team", 16)}创建团队</button>
            <p class="team-hint">创建后可以生成邀请码，邀请成员一起共享任务与日程。</p>
          </div>`;
        m.body.querySelectorAll("[data-team-color]").forEach((b) => b.onclick = () => {
          m.body.querySelectorAll("[data-team-color]").forEach((x) => x.classList.toggle("on", x === b));
        });
        m.body.querySelector("[data-team-back]").onclick = () => paint("home");
        const nameEl = m.body.querySelector("[data-team-name]");
        setTimeout(() => nameEl.focus(), 30);
        const create = async () => {
          const name = nameEl.value.trim();
          if (!name) { toast("请输入团队名称"); nameEl.focus(); return; }
          const color = (m.body.querySelector("[data-team-color].on") || {}).dataset?.teamColor || ACCENTS[0];
          const btn = m.body.querySelector("[data-team-create]");
          btn.disabled = true; btn.textContent = "正在创建…";
          try {
            const team = await Cloud.team.create({ name, color });
            m.close();
            await teamSync("团队已创建");
            openTeamDetail(team.id);
          } catch (e) { btn.disabled = false; btn.textContent = "创建团队"; toast(e.message || "创建失败"); }
        };
        m.body.querySelector("[data-team-create]").onclick = create;
        nameEl.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") create(); };
        return;
      }
      if (v === "join") {
        m.body.innerHTML = `
          <div class="team-form-head"><button class="team-back" data-team-back>${icon("Ic.Common.LeftArrow", 14)}</button><b>加入团队</b></div>
          <div class="team-form">
            <label>邀请码</label>
            <input class="team-input team-code-input" data-team-code maxlength="16" placeholder="输入 8 位邀请码" />
            <button class="btn-primary team-primary" data-team-join>${icon("Ic.Sharing.AddMember", 16)}加入团队</button>
            <p class="team-hint">向团队创建者或管理员索取邀请码；加入后团队任务会自动出现在你的清单和日程里。</p>
          </div>`;
        m.body.querySelector("[data-team-back]").onclick = () => paint("home");
        const codeEl = m.body.querySelector("[data-team-code]");
        setTimeout(() => codeEl.focus(), 30);
        const join = async () => {
          const code = codeEl.value.trim().toUpperCase();
          if (!code) { toast("请输入邀请码"); codeEl.focus(); return; }
          const btn = m.body.querySelector("[data-team-join]");
          btn.disabled = true; btn.textContent = "正在加入…";
          try {
            const team = await Cloud.team.join(code);
            m.close();
            await teamSync("已加入团队");
            openTeamDetail(team.id);
          } catch (e) { btn.disabled = false; btn.textContent = "加入团队"; toast(e.message || "加入失败"); }
        };
        m.body.querySelector("[data-team-join]").onclick = join;
        codeEl.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") join(); };
        return;
      }
      const teams = st.lists.filter((l) => l.teamId && !l.archived);
      m.body.innerHTML = `
        <div class="team-hub-intro">
          <div class="team-hub-art">${icon("Ic.Sharing.Team", 34)}</div>
          <div><b>一起完成更多</b><p>团队任务会出现在每位成员的清单与日程中，完成状态实时同步。</p></div>
        </div>
        <div class="team-hub-actions">
          <button class="team-hub-card" data-team-new><span class="team-hub-ico">${icon("Ic.Sharing.TeamSetting", 22)}</span><b>创建团队</b><small>我是发起人，邀请成员加入</small></button>
          <button class="team-hub-card" data-team-joinview><span class="team-hub-ico">${icon("Ic.Sharing.AddMember", 22)}</span><b>加入团队</b><small>使用邀请码加入已有团队</small></button>
        </div>
        ${teams.length ? `<div class="team-hub-list"><div class="team-hub-title">我的团队</div>${teams.map((l) => `
          <button class="team-hub-row" data-team-open="${l.teamId}">
            <span class="team-dot" style="background:${l.color}"></span>
            <span class="team-hub-row-main"><b>${esc(l.name)}</b><small>${teamRoleLabel(l.teamRole)} · ${Number(l.teamMemberCount) || 1} 位成员</small></span>
            ${icon("Ic.Common.RightArrow", 14)}
          </button>`).join("")}</div>` : ""}`;
      m.body.querySelector("[data-team-new]").onclick = () => paint("create");
      m.body.querySelector("[data-team-joinview]").onclick = () => paint("join");
      m.body.querySelectorAll("[data-team-open]").forEach((b) => b.onclick = () => { m.close(); openTeamDetail(b.dataset.teamOpen); });
    };
    paint(view);
    return m;
  }

  function openTeamDetail(teamId) {
    if (!cloudReadyForTeam()) return;
    const m = openModal(`<div class="team-loading"><span class="team-spin"></span>正在载入团队…</div>`, { title: "团队设置", cls: "team-modal team-detail-modal" });
    let data = null;
    let busy = false;
    const load = async () => {
      try {
        data = await Cloud.team.detail(teamId);
        paint();
      } catch (e) {
        m.body.innerHTML = `<div class="team-empty-state">${icon("Ic.Sharing.Team", 30)}<b>团队信息加载失败</b><p>${esc(e.message || "请稍后重试")}</p><button class="btn-ghost" data-team-retry>重试</button></div>`;
        const retry = m.body.querySelector("[data-team-retry]");
        if (retry) retry.onclick = load;
      }
    };
    const refresh = async (message) => {
      if (message) toast(message);
      try { await Cloud.syncNow(); } catch (e) { /* 离线 */ }
      render();
      await load();
    };
    const run = async (btn, label, fn, message) => {
      if (busy) return;
      busy = true;
      const old = btn ? btn.textContent : "";
      if (btn) { btn.disabled = true; if (label) btn.textContent = label; }
      try {
        await fn();
        busy = false;
        await refresh(message);
      } catch (e) {
        busy = false;
        if (btn) { btn.disabled = false; btn.textContent = old; }
        toast(e.message || "操作失败");
      }
    };
    const paint = () => {
      const team = data.team;
      const members = data.members || [];
      const invites = data.invites || [];
      const isOwner = !!team.isOwner;
      const canManageTeam = !!team.canManageTeam;
      const myId = (Cloud.profile && Cloud.profile().userId) || "";
      const memberHtml = members.map((mb) => {
        const isMe = mb.userId === myId;
        const targetOwner = mb.role === "owner";
        const canTouch = canManageTeam && !targetOwner && (isOwner || mb.role !== "admin");
        return `<div class="team-member">
          <span class="team-avatar" style="background:${team.color}">${esc((mb.displayName || mb.username || "?").slice(0, 1).toUpperCase())}</span>
          <span class="team-member-main">
            <b>${esc(mb.displayName || mb.username)}${isMe ? '<em class="team-me">我</em>' : ""}</b>
            <small>@${esc(mb.username)} · ${teamRoleLabel(mb.role)}${mb.canManage ? " · 可管理任务" : ""}</small>
          </span>
          ${canTouch ? `<span class="team-member-acts">
            <button class="team-mini" data-tm-canmanage="${mb.userId}" data-next="${mb.canManage ? 0 : 1}" title="${mb.canManage ? "取消任务管理权限" : "允许管理团队任务"}">${icon(mb.canManage ? "Ic.Sharing.TeamSetting" : "Ic.Sharing.AddMember", 14)}</button>
            ${isOwner ? `<button class="team-mini" data-tm-role="${mb.userId}" data-next="${mb.role === "admin" ? "member" : "admin"}" title="${mb.role === "admin" ? "设为普通成员" : "设为管理员"}">${icon("Ic.ScheduleDetail.ManageGroup", 14)}</button>` : ""}
            ${isOwner ? `<button class="team-mini" data-tm-transfer="${mb.userId}" title="转让创建者">${icon("Ic.Sharing.ExitTeam", 14)}</button>` : ""}
            <button class="team-mini danger" data-tm-remove="${mb.userId}" title="移出团队">${icon("Ic.ProjectList.Delete", 14)}</button>
          </span>` : ""}
        </div>`;
      }).join("");
      const inviteHtml = invites.length ? invites.map((iv) => `
        <div class="team-invite-row">
          <code>${esc(iv.code)}</code>
          <span>${teamRoleLabel(iv.role)}${iv.canManage ? " · 可管理任务" : ""} · 已用 ${iv.uses}/${iv.maxUses}</span>
          <button class="team-mini" data-inv-copy="${esc(iv.code)}" title="复制邀请码">${icon("Ic.TaskDetail.Markdown", 14)}</button>
          <button class="team-mini danger" data-inv-revoke="${esc(iv.code)}" title="撤销邀请">${icon("Ic.ProjectList.Delete", 14)}</button>
        </div>`).join("") : `<div class="team-invite-empty">还没有邀请码，生成一个发给成员吧。</div>`;
      m.body.innerHTML = `
        <div class="team-hero">
          <span class="team-hero-badge" style="background:${team.color}">${icon("Ic.Sharing.Team", 24)}</span>
          <div class="team-hero-main">
            ${canManageTeam
              ? `<span class="team-name-row"><input class="team-name-input" data-team-rename-input maxlength="60" value="${esc(team.name)}" /><button class="team-mini team-name-save" data-team-rename title="保存名称">${icon("Ic.Common.CheckedInside", 14)}</button></span>`
              : `<b>${esc(team.name)}</b>`}
            <small><span class="team-role-pill">${teamRoleLabel(team.role)}</span> · ${team.memberCount} 位成员</small>
          </div>
          <button class="team-mini" data-team-refresh title="刷新">${icon("Ic.Tabbar.Sync", 14)}</button>
        </div>
        <div class="team-section-title">成员 <span>${members.length}</span></div>
        <div class="team-member-list">${memberHtml}</div>
        ${canManageTeam ? `<div class="team-add-member">
          <input class="team-input" data-team-add-name placeholder="输入用户名，直接添加成员" />
          <button class="btn-ghost team-small-btn" data-team-add>添加</button>
        </div>` : ""}
        ${canManageTeam ? `
          <div class="team-section-title team-section-gap">邀请 <span>${invites.length}</span></div>
          <div class="team-invite-create">
            <select class="team-select" data-inv-role>${isOwner ? '<option value="member">成员</option><option value="admin">管理员</option>' : '<option value="member">成员</option>'}</select>
            <label class="team-check"><input type="checkbox" data-inv-manage /> 可管理任务</label>
            <button class="btn-ghost team-small-btn" data-inv-create>生成邀请码</button>
          </div>
          <div class="team-invite-list">${inviteHtml}</div>` : ""}
        <div class="team-danger-zone">
          ${isOwner
            ? `<button class="team-text-danger" data-team-delete>删除团队</button>`
            : `<button class="team-text-danger" data-team-leave>退出团队</button>`}
          <span>团队数据会保留在创建者和其它成员的账号中</span>
        </div>`;
      m.body.querySelector("[data-team-refresh]").onclick = () => load();
      const renameInput = m.body.querySelector("[data-team-rename-input]");
      const doRename = async (btn) => {
        const name = renameInput.value.trim();
        if (!name || name === team.name) return;
        await run(btn, null, () => Cloud.team.update(team.id, { name }), "团队名称已更新");
      };
      const renameBtn = m.body.querySelector("[data-team-rename]");
      if (renameBtn) renameBtn.onclick = () => doRename(renameBtn);
      if (renameInput) renameInput.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") doRename(renameBtn); };
      const addInput = m.body.querySelector("[data-team-add-name]");
      const addBtn = m.body.querySelector("[data-team-add]");
      if (addBtn) {
        const addMember = async () => {
          const username = addInput.value.trim();
          if (!username) { addInput.focus(); return; }
          await run(addBtn, "添加中…", () => Cloud.team.addMember(team.id, { username }), "成员已添加");
          addInput.value = "";
        };
        addBtn.onclick = addMember;
        addInput.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") addMember(); };
      }
      const invCreate = m.body.querySelector("[data-inv-create]");
      if (invCreate) invCreate.onclick = () => run(invCreate, "生成中…", () => Cloud.team.createInvite(team.id, {
        role: m.body.querySelector("[data-inv-role]").value,
        canManage: m.body.querySelector("[data-inv-manage]").checked ? 1 : 0,
      }), "邀请码已生成");
      m.body.querySelectorAll("[data-inv-copy]").forEach((b) => b.onclick = () => copyTeamCode(b.dataset.invCopy));
      m.body.querySelectorAll("[data-inv-revoke]").forEach((b) => b.onclick = () => {
        confirmDialog("撤销邀请", `邀请码 ${b.dataset.invRevoke} 将立即失效。`, "撤销", () => run(b, null, () => Cloud.team.revokeInvite(team.id, b.dataset.invRevoke), "邀请已撤销"));
      });
      m.body.querySelectorAll("[data-tm-canmanage]").forEach((b) => b.onclick = () => {
        const target = members.find((x) => x.userId === b.dataset.tmCanmanage);
        run(b, null, () => Cloud.team.updateMember(team.id, b.dataset.tmCanmanage, { canManage: Number(b.dataset.next) }),
          Number(b.dataset.next) ? `已允许 ${target.displayName || target.username} 管理团队任务` : "已取消任务管理权限");
      });
      m.body.querySelectorAll("[data-tm-role]").forEach((b) => b.onclick = () => {
        const target = members.find((x) => x.userId === b.dataset.tmRole);
        run(b, null, () => Cloud.team.updateMember(team.id, b.dataset.tmRole, { role: b.dataset.next }),
          `${target.displayName || target.username} 已设为${teamRoleLabel(b.dataset.next)}`);
      });
      m.body.querySelectorAll("[data-tm-transfer]").forEach((b) => b.onclick = () => {
        const target = members.find((x) => x.userId === b.dataset.tmTransfer);
        confirmDialog("转让团队", `将团队「${team.name}」的创建者转让给 ${target.displayName || target.username}？转让后你将成为管理员。`, "转让", () =>
          run(b, null, () => Cloud.team.transfer(team.id, b.dataset.tmTransfer), "已转让团队"));
      });
      m.body.querySelectorAll("[data-tm-remove]").forEach((b) => b.onclick = () => {
        const target = members.find((x) => x.userId === b.dataset.tmRemove);
        confirmDialog("移出成员", `将 ${target.displayName || target.username} 移出团队？对方会失去团队清单和任务副本。`, "移出", () =>
          run(b, null, () => Cloud.team.removeMember(team.id, b.dataset.tmRemove), "成员已移出"));
      });
      const delBtn = m.body.querySelector("[data-team-delete]");
      if (delBtn) delBtn.onclick = () => confirmDialog("删除团队", `确定删除「${team.name}」？所有成员的团队清单与任务会移入回收站。`, "删除团队", async () => {
        try {
          await Cloud.team.remove(team.id);
          m.close();
          await teamSync("团队已删除");
        } catch (e) { toast(e.message || "删除失败"); }
      });
      const leaveBtn = m.body.querySelector("[data-team-leave]");
      if (leaveBtn) leaveBtn.onclick = () => confirmDialog("退出团队", `退出「${team.name}」后，团队任务会从你的清单和日程中移除。`, "退出", async () => {
        try {
          await Cloud.team.leave(team.id);
          m.close();
          await teamSync("已退出团队");
        } catch (e) { toast(e.message || "退出失败"); }
      });
    };
    load();
    return m;
  }

  
  
  function oneForDoneLogo(size) {
    return `<svg viewBox="0 0 96 96" width="${size}" height="${size}" aria-hidden="true"><defs><linearGradient id="onefordone-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4772FA"/><stop offset="1" stop-color="#7C5CFF"/></linearGradient></defs><rect x="6" y="6" width="84" height="84" rx="22" fill="url(#onefordone-g)"/><path d="M30 50.5 43 63 67 35" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="70" cy="68" r="5" fill="#FFB000"/></svg>`;
  }
  const LG_W = 800, LG_H = 560;
  function openLogin(startMode) {
    const m = openModal(`<div class="lg-wrap">
      <div class="lg-brand">
        <div class="lg-brand-mark">${oneForDoneLogo(72)}</div>
        <div class="lg-brand-t">任务有序，生活有光</div>
        <div class="lg-brand-d">清单 · 日历 · 专注 · 习惯，一个应用全部搞定</div>
        <div class="lg-brand-dots"><i class="on"></i><i></i><i></i></div>
      </div>
      <div class="lg-right">
        <button class="icon-btn lg-close" data-lgclose>${svgClose(18)}</button>
        <div class="lg-home" data-lgpane="home">
          <div class="lg-logo">${oneForDoneLogo(96)}</div>
          <div class="lg-welcome">欢迎使用 OneForDone</div>
          <div class="lg-slogan">任务有序，生活有光</div>
          <button class="lg-btn wechat" data-lgway="wechat"><i class="lg-badge wx">微</i><span>微信登录</span></button>
          <button class="lg-btn ghost" data-lgway="google">${icon("Ic.TaskType.Google", 18)}<span>Google 登录</span></button>
          <button class="lg-btn primary" data-lgmode="account">账号登录</button>
          <button class="lg-btn primary" data-lgmode="email">邮箱登录</button>
          <div class="lg-more"><span data-lgmore>更多登录方式</span>
            <div class="lg-third" hidden>
              <button title="Apple"><i class="lg-badge ap"></i></button>
              <button title="微博"><i class="lg-badge wb">博</i></button>
              <button title="QQ"><i class="lg-badge qq">Q</i></button>
            </div>
          </div>
          <button class="lg-proxy" data-lgproxy>设置网络代理</button>
        </div>
        <div class="lg-account" data-lgpane="account" hidden>
          <button class="lg-back" data-lgback>${icon("Ic.Common.LeftArrow", 18)}<span>返回</span></button>
          <div class="lg-sign-title" data-lgtitle>登录账号</div>
          <div class="lg-field"><input class="lg-input" data-lguser placeholder="手机号 / 邮箱" autocomplete="off" /></div>
          <div class="lg-field"><input class="lg-input" data-lgpass type="password" placeholder="密码" autocomplete="off" /></div>
          <div class="lg-field lg-srv"><input class="lg-input" data-lgsrv placeholder="服务器地址" autocomplete="off" value="${esc(window.Cloud ? Cloud.getServer() : "http://127.0.0.1:8787")}" /></div>
          <div class="lg-err" data-lgerr></div>
          <button class="lg-submit" data-lgsubmit><span class="lg-sub-t">登录</span></button>
          <button class="lg-other" data-lgother>其他验证方式</button>
          <div class="lg-twofa" hidden>
            <button data-lg2fa="phone">${icon("Ic.ScheduleDetail.Telephone", 28)}<span>手机号</span></button>
            <button data-lg2fa="mail"><i class="lg-badge at">@</i><span>邮箱</span></button>
            <button data-lg2fa="app">${icon("icon_set_safeGeometry", 28)}<span>身份验证器</span></button>
            <button data-lg2fa="backup">${icon("Ic.Common.CheckedInside", 28)}<span>备用码</span></button>
          </div>
          <button class="lg-forget" data-lgforget>忘记密码</button>
          <div class="lg-agree"><span class="lg-check" data-lgcheck></span><span>请阅读并同意《用户协议》与《隐私政策》</span></div>
          <div class="lg-switch" data-lgswitch>还没有账号？<b>注册</b></div>
        </div>
      </div>
    </div>`, { cls: "lgmodal" });
    const panes = { home: m.body.querySelector('[data-lgpane="home"]'), account: m.body.querySelector('[data-lgpane="account"]') };
    const userEl = m.body.querySelector("[data-lguser]");
    const passEl = m.body.querySelector("[data-lgpass]");
    const serverEl = m.body.querySelector("[data-lgsrv]");
    const errEl = m.body.querySelector("[data-lgerr]");
    const submitEl = m.body.querySelector("[data-lgsubmit]");
    const submitText = m.body.querySelector(".lg-sub-t");
    const titleEl = m.body.querySelector("[data-lgtitle]");
    const switchEl = m.body.querySelector("[data-lgswitch]");
    const agreeEl = m.body.querySelector("[data-lgcheck]");
    let mode = "account";
    let register = false;
    let busy = false;
    const show = (name) => {
      Object.entries(panes).forEach(([k, el]) => { el.hidden = k !== name; });
    };
    const paint = () => {
      titleEl.textContent = register ? "注册账号" : (mode === "email" ? "登录邮箱" : "登录账号");
      userEl.placeholder = register ? "用户名" : (mode === "email" ? "邮箱地址" : "手机号 / 邮箱");
      submitText.textContent = register ? "注册" : "登录";
      switchEl.innerHTML = register ? "已有账号？<b>登录</b>" : "还没有账号？<b>注册</b>";
      errEl.textContent = "";
    };
    const openAccount = (which) => {
      mode = which === "email" ? "email" : "account";
      paint();
      show("account");
      setTimeout(() => userEl.focus(), 30);
    };
    const fail = (message) => {
      errEl.textContent = message || "登录失败";
      submitEl.disabled = false;
      submitText.textContent = register ? "注册" : "登录";
      busy = false;
    };
    const submit = async () => {
      if (busy) return;
      const server = serverEl.value.trim();
      const username = userEl.value.trim();
      const password = passEl.value;
      if (!username) { userEl.focus(); return fail("请输入用户名、邮箱或手机号"); }
      if (!password) { passEl.focus(); return fail("请输入密码"); }
      if (register && password.length < 6) return fail("密码至少 6 位");
      if (register && !agreeEl.classList.contains("on")) return fail("请先阅读并同意用户协议与隐私政策");
      if (!window.Cloud) return fail("同步模块未加载，请重启客户端");
      busy = true;
      submitEl.disabled = true;
      submitText.textContent = register ? "注册中…" : "登录中…";
      errEl.textContent = "";
      try {
        Cloud.setServer(server);
        const data = register ? await Cloud.signUp(server, username, password) : await Cloud.signIn(server, username, password);
        m.close();
        render();
        flash(register ? "注册成功，正在上传本机数据…" : `已登录：${(data.user && data.user.displayName) || username}`);
      } catch (err) {
        fail(err && err.message ? err.message : "无法连接服务器");
      }
    };
    if (startMode) openAccount(startMode);
    m.body.querySelectorAll("[data-lgmode]").forEach((b) => b.onclick = () => openAccount(b.dataset.lgmode));
    m.body.querySelector("[data-lgback]").onclick = () => show("home");
    m.body.querySelectorAll("[data-lgway]").forEach((b) => b.onclick = () => toast("第三方登录暂未开放，请使用账号密码登录"));
    m.body.querySelector("[data-lgmore]").onclick = () => {
      const t = m.body.querySelector(".lg-third"); t.hidden = !t.hidden;
    };
    m.body.querySelectorAll(".lg-third button").forEach((b) => b.onclick = () => toast("第三方登录暂未开放"));
    m.body.querySelector("[data-lgother]").onclick = () => {
      const t = m.body.querySelector(".lg-twofa"); t.hidden = !t.hidden;
    };
    m.body.querySelectorAll("[data-lg2fa]").forEach((b) => b.onclick = () => toast(`「${b.textContent.trim()}」验证暂未开放`));
    m.body.querySelector("[data-lgforget]").onclick = () => toast("请联系管理员重置密码（服务端 CLI 或管理后台）");
    m.body.querySelector("[data-lgproxy]").onclick = () => {
      serverEl.focus();
      serverEl.select();
      toast("请在服务器地址一栏填写后端地址");
    };
    agreeEl.onclick = () => agreeEl.classList.toggle("on");
    switchEl.onclick = () => { register = !register; openAccount(mode); };
    submitEl.onclick = submit;
    passEl.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
    userEl.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); passEl.focus(); } });
    m.body.querySelectorAll("[data-lgclose]").forEach((b) => b.onclick = () => m.close());
    m.closeAll = () => m.close();
    return m;
  }

  /* 账号信息：服务端 profile 接口；密码由管理后台/CLI 重置 */
  function openAccountEdit() {
    if (!window.Cloud || !Cloud.isActive()) return openLogin();
    const p = Cloud.profile();
    const m = openModal(`<div style="display:grid;gap:12px;font-size:13px">
      <label style="display:grid;gap:6px"><span style="color:var(--text-2)">用户名</span>
        <input class="lg-input" style="width:100%" value="${esc(p.username || "")}" disabled></label>
      <label style="display:grid;gap:6px"><span style="color:var(--text-2)">显示名</span>
        <input class="lg-input" style="width:100%" data-ae-name value="${esc(p.displayName || p.username || "")}"></label>
      <label style="display:grid;gap:6px"><span style="color:var(--text-2)">邮箱</span>
        <input class="lg-input" style="width:100%" data-ae-mail value="${esc(p.email || "")}" placeholder="未绑定邮箱"></label>
      <div style="color:var(--text-3);font-size:12px">服务器：${esc(p.server || "")}<br>设备：${esc(p.deviceId || "")}</div>
      <div class="lg-err" data-ae-err></div>
    </div>`, {
      title: "账号信息",
      footer: `<button class="btn-ghost" data-aecancel>取消</button><button class="btn-primary" data-aesave>保存</button>`,
    });
    m.foot.querySelector("[data-aecancel]").onclick = () => m.close();
    m.foot.querySelector("[data-aesave]").onclick = async () => {
      const name = m.body.querySelector("[data-ae-name]").value.trim();
      const mail = m.body.querySelector("[data-ae-mail]").value.trim();
      m.body.querySelector("[data-ae-err]").textContent = "";
      try {
        await Cloud.updateProfile({ displayName: name, email: mail });
        m.close();
        refreshSetPane();
        render();
        flash("账号信息已更新");
      } catch (err) {
        m.body.querySelector("[data-ae-err]").textContent = err.message || "保存失败";
      }
    };
    return m;
  }

  /* 首次登录遇到“本机与云端都有数据”时的选择。默认采用云端，避免误覆盖。 */
  function cloudChooseInitial({ local, remote }) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (mode) => {
        if (settled) return;
        settled = true;
        m.close();
        resolve(mode);
      };
      const m = openModal(`<div style="font-size:13px;line-height:1.75;color:var(--text-2)">
        <div>这个账号在云端已有数据，本机也有未上传的数据。</div>
        <div style="margin:12px 0;padding:12px 14px;border-radius:8px;background:var(--card-2);display:grid;gap:6px">
          <div><b>云端</b>：${remote.tasks} 个任务 · ${remote.habits} 个习惯 · ${remote.countdowns} 个倒数日 · ${remote.focus} 条专注</div>
          <div><b>本机</b>：${local.tasks} 个任务 · ${local.habits} 个习惯 · ${local.countdowns} 个倒数日 · ${local.focus} 条专注</div>
        </div>
        <div style="color:var(--text-3);font-size:12px">「合并」会保留两边数据；同一个 id 以云端为准。选择「使用云端」会覆盖本机，选择「上传本机」会用本机覆盖云端。</div>
      </div>`, {
        title: "云端已有数据",
        footer: `<button class="btn-ghost" data-cc-local>上传本机</button>
          <button class="btn-ghost" data-cc-merge>合并两边</button>
          <button class="btn-primary" data-cc-cloud>使用云端</button>`,
      });
      m.foot.querySelector("[data-cc-cloud]").onclick = () => done("cloud");
      m.foot.querySelector("[data-cc-merge]").onclick = () => done("merge");
      m.foot.querySelector("[data-cc-local]").onclick = () => done("local");
      const closeBtn = m.el.querySelector("[data-modal-close]");
      if (closeBtn) closeBtn.onclick = () => done("cloud");
      const obs = new MutationObserver(() => {
        if (!document.body.contains(m.el) && !settled) {
          settled = true;
          obs.disconnect();
          resolve("cloud");
        }
      });
      obs.observe(document.body, { childList: true });
    });
  }

  
  SET_PANES.about = () => `
    <div class="st-about">
      <div class="st-about-head">
        <div class="st-logo">${icon("Ic.Setting.About", 40)}</div>
        <div>
          <div class="st-about-title">OneForDone — 自托管任务清单 <span class="muted">0.1.0</span></div>
          <div class="st-about-copy">Copyright © 2026 Logan · AGPL-3.0 开源<br />自托管的任务、清单、习惯与专注工具。数据在你自己的服务器上。</div>
        </div>
      </div>
      <div class="st-card" style="margin-top:20px;padding:20px 24px">
        <div class="st-ai-t">检查更新</div>
        <div class="st-desc" style="margin:8px 0 12px">当前版本 v0.1.0。更新请到项目仓库的 Releases 页面获取。</div>
        <button class="st-btn plain" data-setact="check-update">检查更新</button>
        <button class="st-btn plain" style="margin-left:8px" data-setact="welcome">功能介绍</button>
      </div>
    </div>`;

  /* ------------------------------ 设置面板事件 ------------------------------ */
  function bindSetPanes(win) {
    const s = st.settings;
    const redraw = () => { S.save(); refreshSetPane(); };

    
    win.querySelectorAll("[data-schk]").forEach((b) => {
      const k = b.dataset.schk;
      const val = b.querySelector(".st-hkv");
      const stop = () => {
        b.classList.remove("capturing", "invalid");
        document.removeEventListener("keydown", onCap, true);
        if (window.__scCapOff === stop) window.__scCapOff = null;
      };
      const onCap = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (e.key === "Escape") { stop(); refreshSetPane(); return; }
        if (e.key === "Backspace" || e.key === "Delete") { scSet(k, ""); stop(); refreshSetPane(); return; }
        const hk = hkFromEvent(e);
        if (!hk) return;                     /* 只按了修饰键，继续等待 */
        const dup = SC_SECTIONS.filter((r) => r.k && r.k !== k && r.e && scGet(r.k) === hk);
        if (dup.length) { b.classList.add("invalid"); if (val) val.textContent = "已被占用"; return; }
        scSet(k, hk); stop(); refreshSetPane();
      };
      b.onclick = (e) => {
        e.stopPropagation();
        if (e.target.closest("[data-schkx]")) { scSet(k, ""); refreshSetPane(); return; }
        if (window.__scCapOff) window.__scCapOff();
        b.classList.add("capturing");
        if (val) val.textContent = "按下快捷键…";
        document.addEventListener("keydown", onCap, true);
        window.__scCapOff = stop;
        setTimeout(() => {
          const off = (ev) => {
            if (b.contains(ev.target)) return;
            document.removeEventListener("mousedown", off, true);
            stop(); refreshSetPane();
          };
          document.addEventListener("mousedown", off, true);
        }, 0);
      };
    });
    win.querySelectorAll("[data-themetab]").forEach((b) => b.onclick = () => {
      st.ui.setThemeTab = b.dataset.themetab;
      S.save(); refreshSetPane();
    });
    win.querySelectorAll("[data-appicon]").forEach((b) => b.onclick = () => {
      s.appearance.appIcon = b.dataset.appicon; redraw();
    });
    win.querySelectorAll("[data-smartshow]").forEach((sel) => sel.onchange = () => {
      smartShow()[sel.dataset.smartshow] = sel.value;
      S.save(); renderSidebar(); toast("智能清单显示方式已更新");
    });
    win.querySelectorAll("[data-notif]").forEach((el) => {
      const k = el.dataset.notif;
      const h = () => {
        if (k === "detail") s.notification.detail = el.value === "on";
        else if (k === "volume") s.notification.volume = +el.value;
        else s.notification[k] = el.type === "range" ? +el.value : el.value;
        if (el.type === "range") { S.save(); return; }
        redraw();
      };
      el.onchange = h;
    });
    win.querySelectorAll("[data-dt]").forEach((el) => el.onchange = () => {
      const k = el.dataset.dt;
      if (k === "timeFormat") s.timeFormat = el.value;
      if (k === "weekStart") {
        s.weekStartMode = el.value;
        s.weekStart = el.value === "monday" ? 1 : 0;
        s.weekStartTouched = true;
      }
      if (k === "altCal") s.alternateCalendar = el.value;
      redraw();
    });
    win.querySelectorAll("[data-more]").forEach((el) => {
      const k = el.dataset.more;
      const h = () => {
        if (k.startsWith("smart.")) s.smart[k.slice(6)] = el.checked;
        else if (k === "td.date") s.taskDefault.date = el.value;
        else if (k.startsWith("td.")) s.taskDefault[k.slice(3)] = el.value;
        else s[k] = el.type === "checkbox" ? el.checked : el.value;
        redraw();
      };
      el.onchange = h;
    });
    win.querySelectorAll("[data-disp]").forEach((el) => el.onchange = () => {
      const k = el.dataset.disp;
      s.display[k] = k === "fontSize" ? +el.value : el.value;
      redraw();
    });
    win.querySelectorAll("[data-sticky]").forEach((el) => {
      el.onchange = () => {
        s.sticky[el.dataset.sticky] = el.type === "range" ? +el.value : el.value;
        S.save();
      };
    });
    win.querySelectorAll("[data-stickycolor]").forEach((b) => b.onclick = () => {
      s.sticky.color = b.dataset.stickycolor; redraw();
    });
    win.querySelectorAll("[data-setlink]").forEach((b) => b.onclick = () => {
      const k = b.dataset.setlink;
      if (k === "habit") { closeSettings(); navigate("habit"); openHabitSetting(); return; }
      if (k === "focus") { closeSettings(); navigate("focus"); openPomoSettings(); return; }
    });
    win.querySelectorAll("[data-setact]").forEach((b) => b.onclick = () => onSetAction(b.dataset.setact, b));
    /* 订阅日历：刷新 / 取消订阅 */
    win.querySelectorAll("[data-calref]").forEach((b) => b.onclick = async () => {
      const c = (st.calendars || []).find((x) => x.id === b.dataset.calref);
      if (!c) return;
      b.disabled = true;
      await refreshCalendar(c);
      refreshSetPane();
      flash(c.error ? c.error : `已更新 ${c.events.length} 个日程`);
    });
    /* 节假日日历：整行可点，打开 EditHolidaySubsWindow */
    win.querySelectorAll("[data-holsub]").forEach((b) => b.onclick = () => openHolidaySubs(b.dataset.holsub));
    win.querySelectorAll("[data-caldel]").forEach((b) => b.onclick = () => {
      st.calendars = (st.calendars || []).filter((x) => x.id !== b.dataset.caldel);
      S.save();
      refreshSetPane();
      render();
      flash("已取消订阅");
    });
    win.querySelectorAll("[data-widget]").forEach((b) => b.onclick = () => {
      const kind = b.dataset.widget;
      s.widgets.push({ id: S.uid("w"), kind, createdAt: Date.now() });
      S.save();
      /* 桌面壳：交给宿主开独立置顶窗口（尺寸见 WidgetConstants.DefaultSizes）；纯浏览器：开同样大小的预览窗 */
      const sz = WIDGET_SIZE[kind] || [300, 420];
      if (window.__desk) window.__desk.widget(kind);
      else window.open(`${location.pathname}?widget=${kind}`, "_blank",
        `width=${sz[0]},height=${sz[1]},menubar=no,toolbar=no`);
      toast("已添加桌面小部件");
      refreshSetPane();
    });
    win.querySelectorAll("[data-tpl]").forEach((b) => b.onclick = () => {
      const tp = (st.templates || []).find((x) => x.id === b.dataset.tpl);
      if (!tp) return;
      const nt = S.addTask({ title: tp.title || "新任务", note: tp.note || "", priority: tp.priority || 0, tags: tp.tags || [] });
      toast("已从模板创建任务"); closeSettings(); openDetail(nt.id);
    });
  }

  function closeSettings() {
    st.ui.setPane = st.ui.setPane || "account";
  }

  /* 设置项动作分发 */
  function onSetAction(k, anchor) {
    const s = st.settings;
    const redraw = () => { S.save(); refreshSetPane(); };
    switch (k) {
      case "account-edit":
        if (window.Cloud && Cloud.isActive()) return openAccountEdit();
        return openLogin();
      case "account-sync":
        if (!window.Cloud || !Cloud.isActive()) return openLogin();
        Cloud.syncNow().then(() => refreshSetPane());
        return;
      case "account-upgrade":
      case "premium-upgrade": return openUpgradePro();
      case "account-logout":
        if (window.Cloud && Cloud.isActive()) {
          Cloud.signOut().then(() => { refreshSetPane(); render(); });
          return;
        }
        if (!st.account) return openLogin();
        st.account = null; S.save(); render(); return flash("已退出登录");
      case "interface-style": return toast("界面风格：当前为卡片式");
      case "follow-system": {
        s.appearance.followSystem = !s.appearance.followSystem;
        if (s.appearance.followSystem) s.theme = "system";
        else {
          /* ThemeUtil.TrySetSystemTheme 关闭后恢复 AppTheme（保存的纯色主题） */
          const meta = PURE_THEMES.find((x) => x[0] === s.settings.themeKey);
          s.theme = (meta && meta[3]) || (s.theme === "dark" ? "dark" : "light");
          if (meta && meta[4]) s.accent = meta[4];
        }
        return render();
      }
      case "custom-theme": return toast("自定义主题需要登录账号");
      case "mcp": return toast("MCP 服务器需要服务端");
      case "cli": return toast("CLI 集成需要安装命令行工具");
      case "default-tags": return openSetTagPicker(anchor);
      case "default-list": return openSetListPicker(anchor);
      case "reset-default": {
        s.taskDefault = { date: "none", dateMode: "time", duration: "0", remindTime: "none", remindAllDay: "none",
          priority: 0, tags: [], listId: "", addTo: "inbox", overduePos: "top" };
        return redraw();
      }
      case "set-pin": return openLockDialog();
      case "clear-pin": {
        s.lockPin = ""; sessionStorage.removeItem("onefordone.unlocked");
        toast("应用锁已关闭"); return redraw();
      }
      case "proxy": return toast("网络代理需要联网环境");
      case "add-cal": return openAddCalendar();
      case "import-app": return openImport();
      case "export-data": return download(`onefordone-backup-${S.today()}.json`, S.exportJSON(), "application/json");
      case "sticky-learn": return toast("便签：Ctrl+Shift+S 新建，可拖动到屏幕任意位置");
      case "welcome": return openWelcome();
      case "reset-sc": scReset(); refreshSetPane(); return toast("快捷键已恢复默认");
      case "check-update": return toast("当前版本 v0.1.0，更新见项目仓库 Releases");
    }
  }

  function openSetTagPicker(anchor) {
    const s = st.settings;
    const cur = s.taskDefault.tags || [];
    const p = popover(anchor, `<div class="menu">
      ${st.tags.length ? st.tags.map((t) => `<button class="mi" data-sttag="${esc(t.name)}">
        <span class="mi-check">${cur.includes(t.name) ? icon("Ic.Common.Completed", 14) : ""}</span>${esc(t.name)}</button>`).join("")
        : `<div class="phead">暂无标签</div>`}
    </div>`, { alignRight: true });
    p.querySelectorAll("[data-sttag]").forEach((b) => b.onclick = () => {
      const n = b.dataset.sttag;
      s.taskDefault.tags = cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n];
      closePopover(); refreshSetPane();
    });
  }

  function openSetListPicker(anchor) {
    const s = st.settings;
    const p = popover(anchor, `<div class="menu">
      ${st.lists.filter((l) => !l.archived).map((l) => `<button class="mi" data-stlist="${l.id}">
        <span class="mi-check">${s.taskDefault.listId === l.id ? icon("Ic.Common.Completed", 14) : ""}</span>${esc(l.name)}</button>`).join("")}
    </div>`, { alignRight: true });
    p.querySelectorAll("[data-stlist]").forEach((b) => b.onclick = () => {
      s.taskDefault.listId = b.dataset.stlist;
      closePopover(); refreshSetPane();
    });
  }

  
  const WIDGET_MODE = new URLSearchParams(location.search).get("widget");
  /* WidgetConstants.DefaultSizes（WidgetType → Size） */
  const WIDGET_SIZE = {
    list: [340, 546], calendar: [847, 622], matrix: [847, 622],
    habit: [320, 226], countdown: [340, 159],
    countdownItem: [164, 164], habitItem: [164, 164], habitWeek: [340, 164],
    mini: [70, 36],
  };

  function renderWidget() {
    const kind = WIDGET_MODE;
    if (kind === "mini") return renderMiniFocus();
    if (kind === "pomo") return renderPomoWindow();
    const body = widgetBody(kind);
    $("#view").innerHTML = `
      <div class="wd-root" data-wdkind="${kind}">
        <div class="wd-card">
          <div class="wd-drag" data-wddrag></div>
          <div class="wd-body">${body.html}</div>
          <button class="wd-more" data-wdmenu title="更多">${icon("Ic.ProjectList.More", 20)}</button>
        </div>
      </div>`;
    const drag = document.querySelector("[data-wddrag]");
    if (drag) drag.addEventListener("mousedown", (e) => {
      if (e.target.closest(".wd-more")) return;
      if (window.__desk) window.__desk.send("widget:drag");
    });
    const more = document.querySelector("[data-wdmenu]");
    if (more) more.onclick = (e) => {
      e.stopPropagation();
      /* WidgetMorePopup：设置 / 锁定 / 退出 */
      const p = popover(more, `<div class="menu">
        <button class="mi" data-wmo="setting">设置</button>
        <button class="mi" data-wmo="lock">锁定</button>
        <button class="mi" data-wmo="exit">退出</button>
      </div>`, { alignRight: true, cls: "wd-menu" });
      p.querySelectorAll("[data-wmo]").forEach((b) => b.onclick = () => {
        const k = b.dataset.wmo;
        closePopover();
        if (k === "setting") { toast("小部件设置需要桌面版"); return; }
        if (k === "lock") { toast("已锁定小部件"); return; }
        if (window.__desk) window.__desk.send("widget:close");
        else window.close();
      });
    };
    document.querySelectorAll("[data-wdhabit]").forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      S.toggleHabit(b.dataset.wdhabit, S.today());
      renderView();
    });
    document.querySelectorAll("[data-wdtask]").forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      S.setDone(b.dataset.wdtask, !st.tasks.find((t) => t.id === b.dataset.wdtask).completed);
      renderView();
    });
  }

  
  let mfRemoteSec = null;
  function mfPaint() {
    const el = document.querySelector(".mf-root");
    if (!el) return;
    const ph = focusPhase();
    const sec = mfRemoteSec != null ? mfRemoteSec : focusShownSeconds();
    const running = ph === "running" || ph === "break";
    const clock = el.querySelector(".mf-clock");
    if (clock) clock.textContent = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
    const st1 = el.querySelector("[data-mf='start']");
    if (st1) st1.style.opacity = running ? "0.35" : "1";
  }
  function renderMiniFocus() {
    $("#view").innerHTML = `<div class="mf-root">
      <div class="mf-pill">
        <span class="mf-clock">--:--</span>
        <div class="mf-ops">
          <button class="mf-op" data-mf="start" title="开始">${icon("IcPomoStart", 12)}</button>
          <button class="mf-op stop" data-mf="stop" title="结束">${icon("IcPomoStop", 12)}</button>
          <button class="mf-op more" data-mf="more" title="更多">${icon("Ic.ProjectList.More", 10)}</button>
        </div>
      </div>
    </div>`;
    mfPaint();
    document.querySelectorAll("[data-mf]").forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      const k = b.dataset.mf;
      if (k === "start") { focusAction("start"); S.save(); mfPaint(); focusBroadcast(); return; }
      if (k === "stop") { focusAction("stop"); S.save(); mfPaint(); focusBroadcast(); return; }
      if (k === "more") {
        if (window.__desk) window.__desk.send("widget:close");
        return;
      }
    });
    document.querySelector(".mf-root").addEventListener("mousedown", (e) => {
      if (e.target.closest("[data-mf]")) return;
      if (window.__desk) window.__desk.send("widget:drag");
    });
    setInterval(mfPaint, 1000);
  }

  
  let pwRemoteSec = null;
  /* SetDurationStatistics：分钟四舍五入（>=30s 进 1），有小时才显示 h，整点不带 0m */
  function pwDur(sec) {
    const min = Math.floor(sec / 60) + (sec % 60 >= 30 ? 1 : 0);
    const h = Math.floor(min / 60), m = min % 60;
    if (h > 0) return m > 0 ? `${h}<i>h</i> ${m}<i>m</i>` : `${h}<i>h</i>`;
    return `${m}<i>m</i>`;
  }
  function pwPaint() {
    const el = document.querySelector(".pw-root");
    if (!el) return;
    const ph = focusPhase();
    const rest = ph === "break" || ph === "waitingBreak";
    const sec = pwRemoteSec != null ? pwRemoteSec : focusShownSeconds();
    const clock = el.querySelector("[data-pwtime]");
    if (clock) {
      clock.textContent = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
      clock.classList.toggle("rest", ph === "break");
    }
    /* SetOptionStatus：Running 用 Pause 图标，其余用 Start；休息时整组转绿 */
    const play = el.querySelector("[data-pwplay]");
    if (play) {
      play.hidden = ph === "break";
      const sz = ph === "paused" || ph === "waitingBreak" ? 16 : 20;
      play.style.width = play.style.height = sz + 4 + "px";   /* Path Width=sz + Margin 2 */
      play.innerHTML = icon(ph === "running" ? "IcPomoPause" : "IcPomoStart", sz);
      play.title = ph === "running" ? "暂停" : ph === "paused" ? "继续" : ph === "waitingBreak" ? "开始休息" : "开始";
      play.classList.toggle("rest", rest);
    }
    const stop = el.querySelector("[data-pwstop]");
    if (stop) {
      stop.hidden = !(ph === "paused" || ph === "waitingBreak" || ph === "break");
      stop.innerHTML = icon("IcPomoStop", 16);
      stop.title = ph === "break" ? "跳过休息" : "结束";
      stop.classList.toggle("rest", rest);
    }
    const sep = el.querySelector(".pw-optsep");
    if (sep) sep.hidden = !(ph === "paused" || ph === "waitingBreak");
    const total = (st.focus.preset || 25) * 60;
    const bar = el.querySelector(".pw-bar");
    if (bar) {
      let pct;
      if (ph === "break") pct = 1 - sec / ((st.focus.breakMin || 5) * 60);
      else if (ph === "waiting" || ph === "waitingBreak") pct = 0;
      else if ((st.focus.mode || "countdown") === "countdown") pct = 1 - sec / total;
      else pct = Math.min(1, sec / total);
      const C = 2 * Math.PI * 22.5;                   /* CycleProgressBar：外径 48 / 内径 42 → r 22.5 */
      bar.setAttribute("stroke-dasharray", C.toFixed(2));
      bar.setAttribute("stroke-dashoffset", (C * (1 - Math.max(0, Math.min(1, pct)))).toFixed(2));
      bar.classList.toggle("rest", rest);
      const track = el.querySelector(".pw-track");
      if (track) track.setAttribute("stroke-dasharray", C.toFixed(2));
    }
    const t1 = el.querySelector("[data-pwstat1]");
    if (t1) {
      const fs = focusStats();
      t1.innerHTML = pwDur(fs.todayMin * 60);
      const t2 = el.querySelector("[data-pwstat2]");
      if (t2) t2.innerHTML = pwDur(fs.weekMin * 60);
    }
  }
  function renderPomoWindow() {
    const ph = focusPhase();
    const rest = ph === "break" || ph === "waitingBreak";
    const expanded = !!st.settings.pomoExpand;
    const linked = focusLinked();
    const title = ph === "break" ? "休息中" : (linked ? (linked.title || linked.name) : "专注");
    $("#view").innerHTML = `<div class="pw-root">
      <div class="pw-card${expanded ? " exp" : ""}" data-phase="${ph}">
        <div class="pw-main">
          <div class="pw-ring">
            <svg width="48" height="48" viewBox="0 0 48 48">
              <circle class="pw-track" cx="24" cy="24" r="22.5" fill="none" stroke-width="3"/>
              <circle class="pw-bar" cx="24" cy="24" r="22.5" fill="none" stroke-width="3" transform="rotate(-90 24 24)"/>
            </svg>
            <div class="pw-opts">
              <button class="pw-play" data-pwplay title="开始"></button>
              <span class="pw-optsep" hidden></span>
              <button class="pw-stop" data-pwstop title="结束" hidden></button>
            </div>
          </div>
          <div class="pw-filter">
            <button class="pw-title${linked || ph === "break" ? "" : " empty"}${ph === "break" ? " rest" : ""}" data-pwtitle>${esc(title)}</button>
            ${ph === "break" ? "" : `<i class="pw-arrow">${icon("Ic.Common.DownArrow", 12)}</i>`}
          </div>
          <div class="pw-time" data-pwtime>--:--</div>
          <div class="pw-ops">
            <button class="pw-op exp" data-pwexp title="${expanded ? "收起" : "展开"}">${icon(expanded ? "Ic.Common.CollapseUpdown" : "Ic.Common.ExpandUpdown", 10)}</button>
            <button class="pw-op more" data-pwmore title="更多">${icon("Ic.ProjectList.More", 10)}</button>
            <button class="pw-op close" data-pwclose title="关闭">${icon("Ic.Common.Close", 8)}</button>
          </div>
        </div>
        <div class="pw-foot">
          <div class="pw-split"></div>
          <div class="pw-stats">
            <div class="pw-stitle c1">今日专注</div>
            <div class="pw-sval c1" data-pwstat1>0<i>m</i></div>
            <div class="pw-stitle c2">本周专注</div>
            <div class="pw-sval c2" data-pwstat2>0<i>m</i></div>
          </div>
        </div>
      </div>
    </div>`;
    pwPaint();
    const setSize = (h) => { if (window.__desk) window.__desk.send("widget:size:214x" + h); };
    const toggleExpand = () => {
      st.settings.pomoExpand = !st.settings.pomoExpand;
      S.save();
      setSize(st.settings.pomoExpand ? 147 : 92);
      renderPomoWindow();
    };
    const toFocus = () => {
      if (window.__desk) window.__desk.send("app:show");
      try { focusChan && focusChan.postMessage({ t: "nav", view: "focus" }); } catch (err) { /* ignore */ }
    };
    document.querySelectorAll("[data-pwplay]").forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      const p = focusPhase();
      focusAction(p === "running" ? "pause" : p === "paused" ? "continue" : p === "waitingBreak" ? "break" : "start");
      pwPaint(); focusBroadcast();
    });
    document.querySelectorAll("[data-pwstop]").forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      const p = focusPhase();
      focusAction(p === "break" ? "endbreak" : p === "waitingBreak" ? "skip" : "stop");
      pwPaint(); focusBroadcast();
    });
    document.querySelectorAll("[data-pwexp]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); toggleExpand(); });
    document.querySelectorAll("[data-pwmore]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); toFocus(); });
    document.querySelectorAll("[data-pwclose]").forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      if (window.__desk) window.__desk.send("widget:close");
    });
    document.querySelectorAll("[data-pwtitle], [data-pwtime], [data-pwstat1], [data-pwstat2]").forEach((b) => b.onclick = (e) => {
      e.stopPropagation(); toFocus();
    });
    const root = document.querySelector(".pw-root");
    root.addEventListener("mousedown", (e) => {
      if (e.target.closest("button")) return;
      if (window.__desk) window.__desk.send("widget:drag");
    });
    let lastTap = 0;
    root.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      const now = Date.now();
      if (now - lastTap < 320) { toggleExpand(); lastTap = 0; return; }
      lastTap = now;
    });
    setInterval(pwPaint, 1000);
  }

  const focusChan = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("onefordone.focus") : null;  function focusBroadcast() {
    if (!focusChan) return;
    try {
      focusChan.postMessage({ t: "focus", phase: focusPhase(), sec: focusShownSeconds(), running: !!st.focus.running });
    } catch (e) { /* ignore */ }
  }
  if (focusChan) focusChan.onmessage = (e) => {
    const d = e.data || {};
    if (d.t === "nav") { /* 独立窗口请求主窗切换视图 */
      if (!WIDGET_MODE) { navigate(d.view); render(); }
      return;
    }
    if (d.t !== "focus") return;
    if (WIDGET_MODE === "mini") {
      mfRemoteSec = d.sec;
      st.focus.phase = d.phase; st.focus.running = d.running;
      mfPaint();
    } else if (WIDGET_MODE === "pomo") {
      pwRemoteSec = d.sec;
      st.focus.phase = d.phase; st.focus.running = d.running;
      pwPaint();
    }
  };

  function widgetBody(kind) {
    const t = S.today();
    if (kind === "calendar") {
      const cur = new Date((st.ui.calCursor || t) + "T00:00:00");
      const y = cur.getFullYear(), m = cur.getMonth();
      const start = (new Date(y, m, 1).getDay() + 6) % 7;
      const dim = new Date(y, m + 1, 0).getDate();
      const cells = [];
      for (let i = 0; i < start; i++) cells.push("");
      for (let d = 1; d <= dim; d++) cells.push(d);
      const has = (d) => st.tasks.some((x) => !x.deleted && x.due === S.dateKey(new Date(y, m, d)));
      return {
        title: `${m + 1} 月`,
        html: `<div class="wd-cal">
          ${["一", "二", "三", "四", "五", "六", "日"].map((d) => `<span class="wd-dow">${d}</span>`).join("")}
          ${cells.map((d) => d ? `<span class="wd-day ${S.dateKey(new Date(y, m, d)) === t ? "today" : ""} ${has(d) ? "has" : ""}">${d}</span>` : "<span></span>").join("")}
        </div>`,
      };
    }
    if (kind === "matrix") {
      const q = (f) => st.tasks.filter((x) => !x.deleted && !x.completed && f(x));
      const groups = [
        ["重要且紧急", q((x) => x.priority === 2)],
        ["重要不紧急", q((x) => x.priority === 1)],
        ["紧急不重要", q((x) => x.priority === 3)],
        ["不重要不紧急", q((x) => !x.priority)],
      ];
      return {
        title: "四象限",
        html: `<div class="wd-mx">${groups.map(([name, list]) => `
          <div class="wd-quad"><b>${name}</b><i>${list.length}</i>
            ${list.slice(0, 3).map((x) => `<div class="wd-qrow">${esc(x.title)}</div>`).join("")}
          </div>`).join("")}</div>`,
      };
    }
    if (kind === "habit") {
      const list = (st.habits || []).filter((h) => !h.archived);
      return {
        title: `打卡 · ${S.habitDayChecked && list.filter((h) => S.habitDayChecked(h, t)).length}/${list.length}`,
        html: list.length ? list.map((h) => {
          const on = S.habitDayChecked(h, t);
          const streak = S.habitStreak(h);
          return `<div class="wd-hb">
            <span class="wd-hb-ico" style="background:${hexA(h.color, on ? 1 : 0.14)};color:${on ? "#fff" : h.color}">${esc(h.icon || "✅")}</span>
            <span class="wd-hb-name">${esc(h.name)}</span>
            <span class="wd-hb-st">${streak > 0 ? `${streak} 天` : ""}</span>
            <button class="wd-hb-chk ${on ? "on" : ""}" data-wdhabit="${h.id}">${on ? svgCheck(11) : ""}</button>
          </div>`;
        }).join("") : `<div class="wd-empty">还没有习惯</div>`,
      };
    }
    
    if (kind === "countdown") {
      const list = (st.countdowns || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
      if (!list.length) {
        return {
          html: `<div class="wd-cdempty">
            <div class="art">🗓</div>
            <div class="txt">添加倒数日</div>
          </div>`,
        };
      }
      return {
        html: `<div class="wd-cdlist">${list.map((c) => {
          /* 小组件同样走 GetTargetDate（重复倒数日按下一次算） */
          const d = S.diffDays(cdTarget(c), t);
          const passed = d < 0, isToday = d === 0;
          const days = isToday ? "今天" : String(Math.abs(d));
          const color = c.color || "#4772FA";
          const ico = c.icon
            ? `<span class="wd-cdico" style="background:${color};color:#fff">${c.icon}</span>`
            : `<span class="wd-cdico" style="background:${hexA(color, 0.15)};color:${color}">${icon("Ic.Countdown.Countdown", 16)}</span>`;
          return `<div class="wd-cdrow">
            ${ico}
            <span class="wd-cdname">${esc(c.name || "纪念日")}</span>
            <span class="wd-cddays${passed ? " passed" : ""}${isToday ? " today" : ""}">${days}${isToday ? "" : `<i>天</i>`}</span>
          </div>`;
        }).join("")}</div>`,
      };
    }
    /* list：今日任务 */
    const list = S.sortTasks(st.tasks.filter((x) => !x.deleted && !x.completed && (x.due || "") <= t).slice(), st.ui.sort);
    return {
      html: list.length ? list.map((x) => `
        <div class="wd-task ${x.completed ? "done" : ""}">
          <button class="wd-chk ${x.completed ? "on" : ""}" data-wdtask="${x.id}">${x.completed ? svgCheck(11) : ""}</button>
          <span class="wd-name">${esc(x.title)}</span>
          ${x.dueTime ? `<span class="wd-time">${x.dueTime}</span>` : ""}
        </div>`).join("") : `<div class="wd-empty">今天没有待办，休息一下</div>`,
    };
  }

  

  
  const SM_ITEM_DEF = [
    { key: "status", name: "状态", order: 0, style: "", enabled: false, styles: [] },
    { key: "progress", name: "进度", order: 1, style: "", enabled: true, styles: [] },
    { key: "completedTime", name: "完成时间", order: 2, style: "date", enabled: true, styles: [["date", "日期"], ["time", "日期+时间"]] },
    { key: "dueDate", name: "任务时间", order: 3, style: "date", enabled: false, styles: [["date", "日期"], ["time", "日期+时间"]] },
    { key: "title", name: "任务名称", order: 4, style: "", enabled: true, styles: [] },
    { key: "parentTask", name: "主任务", order: 5, style: "", enabled: false, styles: [] },
    { key: "tag", name: "标签", order: 6, style: "", enabled: false, styles: [] },
    { key: "focus", name: "专注数据", order: 7, style: "", enabled: false, styles: [] },
    { key: "project", name: "所属清单", order: 8, style: "project", enabled: false, styles: [["project", "清单"], ["column", "清单-分组"]] },
    { key: "detail", name: "详细内容", order: 9, style: "text", enabled: false, styles: [["markdown", "Markdown"], ["text", "文本"]] },
  ];
  
  const SM_PRO_ITEMS = ["status", "dueDate", "parentTask", "tag"];

  
  const SM_SORTS = [
    ["progress", "按完成状态", "Ic.SortGroup.ByStatus"],
    ["project", "按清单", "Ic.SortGroup.ByList"],
    ["completedTime", "按完成时间", "Ic.SortGroup.ByDate"],
    ["dueDate", "按任务时间", "Ic.SortGroup.ByTaskTime"],
    ["tag", "按标签", "Ic.SortGroup.ByTag"],
    ["priority", "按优先级", "Ic.SortGroup.ByPriority"],
    ["assignee", "按指派人", "Ic.SortGroup.ByAssignTo"],
  ];

  /* 日期筛选：DateFilterClick 里的 ListItemData 顺序 */
  const SM_DATES = [
    ["today", "今天"], ["tomorrow", "明天"], ["yesterday", "昨天"],
    ["this_week", "本周"], ["next_week", "下周"], ["last_week", "上周"],
    ["this_month", "本月"], ["last_month", "上月"], ["custom", "自定义"],
  ];

  function smDefault() {
    return {
      id: "defaultId", name: "摘要", dateFilter: "this_week", start: null, end: null,
      listIds: [], tags: [], prios: [], status: [],
      sortBy: "progress", folded: false, bodyHtml: "",
      items: SM_ITEM_DEF.map((d) => ({ key: d.key, order: d.order, style: d.style, enabled: d.enabled })),
    };
  }

  
  function smCur() {
    if (!st.settings.summary) st.settings.summary = { current: smDefault(), templates: [] };
    const sm = st.settings.summary;
    if (!sm.current) sm.current = smDefault();
    if (!Array.isArray(sm.templates)) sm.templates = [];
    const c = sm.current;
    const d = smDefault();
    for (const k of Object.keys(d)) if (c[k] === undefined) c[k] = d[k];
    if (!Array.isArray(c.items) || c.items.length !== SM_ITEM_DEF.length) c.items = d.items;
    if (!Array.isArray(c.listIds)) c.listIds = [];
    if (!Array.isArray(c.tags)) c.tags = [];
    if (!Array.isArray(c.prios)) c.prios = [];
    if (!Array.isArray(c.status)) c.status = [];
    return c;
  }
  const smItem = (key) => smCur().items.find((i) => i.key === key) || { enabled: false, style: "" };

  /* ---------------- 日期区间 ---------------- */
  function smRange(f) {
    const t = S.today();
    const base = new Date(t + "T00:00:00");
    const dow = (base.getDay() + 6) % 7;              // 0 = 周一
    const mon = S.addDays(t, -dow);
    const iso = (d) => `${d.getFullYear()}-${S.pad(d.getMonth() + 1)}-${S.pad(d.getDate())}`;
    const month = (off) => {
      const d = new Date(base.getFullYear(), base.getMonth() + off, 1);
      return [`${d.getFullYear()}-${S.pad(d.getMonth() + 1)}-01`, iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
    };
    switch (f.dateFilter) {
      case "today": return [t, t];
      case "tomorrow": return [S.addDays(t, 1), S.addDays(t, 1)];
      case "yesterday": return [S.addDays(t, -1), S.addDays(t, -1)];
      case "this_week": return [mon, S.addDays(mon, 6)];
      case "next_week": return [S.addDays(mon, 7), S.addDays(mon, 13)];
      case "last_week": return [S.addDays(mon, -7), S.addDays(mon, -1)];
      case "this_month": return month(0);
      case "last_month": return month(-1);
      case "custom": return [f.start || t, f.end || t];
      default: return [mon, S.addDays(mon, 6)];
    }
  }
  const smIn = (d, r) => !!d && d >= r[0] && d <= r[1];

  /* DateUtils.FormatMonthDay(date, Long) → zh-CN MonthDayPattern「M月d日」 */
  function smMD(key) {
    if (!key) return "";
    const d = new Date(key + "T00:00:00");
    if (isNaN(d.getTime())) return "";
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }
  function smTitle(r) {
    const a = smMD(r[0]);
    return r[0] === r[1] ? a : `${a} - ${smMD(r[1])}`;
  }
  /* FormatSummaryTime(date, withTime) */
  function smTime(key, hm, withTime) {
    const md = smMD(key);
    return withTime && hm ? `${md} ${hm}` : md;
  }

  /* ---------------- 取数 ---------------- */
  function smTasks(r) {
    const f = smCur();
    const lists = f.listIds.length ? f.listIds : null;
    const tags = f.tags.length ? f.tags : null;
    const status = f.status.length ? f.status : null;
    const out = [];
    for (const t of st.tasks) {
      if (t.deleted) continue;
      const stt = t.abandoned ? -1 : (t.completed ? 2 : 0);
      /* 日期规则：DueDates / CompletedTimes 两条规则任一命中即算（ToRule 里是 OR） */
      const doneDay = t.doneAt ? S.dateKey(new Date(t.doneAt)) : null;
      if (!smIn(t.due, r) && !smIn(doneDay, r)) continue;
      if (lists && !lists.includes(t.listId)) continue;
      if (tags && !(t.tags || []).some((g) => tags.includes(g))) continue;
      if (f.prios.length && !f.prios.includes(t.priority || 0)) continue;
      if (status && !status.includes(stt === 2 ? "completed" : stt === 0 ? "uncompleted" : "abandoned")) continue;
      const total = (t.subtasks || []).length;
      const done = (t.subtasks || []).filter((s) => s.done).length;
      out.push({
        kind: "task", id: t.id, title: t.title || "", src: t, status: stt,
        due: t.due || null, hm: t.dueTime || "", doneAt: doneDay,
        priority: t.priority || 0, tags: t.tags || [], listId: t.listId,
        progress: total ? Math.round((done / total) * 100) : 0,
        parent: null, level: 0,
      });
    }
    /* 打卡：LoadHabitData → 区间内的打卡记录（BuildHabit）
       一天一条：h.log 里同一天可能重复出现（多次导入/连点），按日期去重 */
    for (const h of st.habits || []) {
      if (h.archived) continue;
      for (const day of [...new Set(h.log || [])]) {
        if (!smIn(day, r)) continue;
        const val = (h.logs || {})[day];
        const num = typeof val === "number" ? val : 1;
        const goal = h.target || 1;
        out.push({
          kind: "habit", id: `${h.id}_${day}`, title: h.name, src: h, status: 2,
          due: day, hm: "", doneAt: null, priority: 0, tags: [], listId: "habit",
          progress: Math.min(100, Math.round((num / goal) * 100)),
          progressText: h.type === "real" && num ? `${num}/${goal}` : "",
          parent: null, level: 0,
        });
      }
    }
    return out;
  }

  function smPrimaryTag(tags) {
    if (!tags || !tags.length) return null;
    const order = (name) => {
      const i = (st.tags || []).findIndex((x) => x.name === name);
      return i < 0 ? 1e9 : i;
    };
    return [...tags].sort((a, b) => order(a) - order(b))[0];
  }

  /* ---------------- 分组（GetTaskSummary） ---------------- */
  function smGroups() {
    const f = smCur();
    const r = smRange(f);
    let list = smTasks(r);
    const sortBy = f.sortBy;
    const groups = [];
    if (sortBy === "progress") {
      groups.push({ name: "", rows: list });
    } else if (sortBy === "project") {
      const idx = (id) => {
        if (id === "inbox") return -1;
        if (id === "habit") return 1e9;
        const l = S.listById(id);
        return l ? l.order : 1e8;
      };
      list.sort((a, b) => idx(a.listId) - idx(b.listId));
      const map = new Map();
      for (const t of list) {
        const id = t.kind === "habit" ? "habit" : t.listId;
        if (!map.has(id)) { map.set(id, []); groups.push({ name: id, rows: map.get(id) }); }
        map.get(id).push(t);
      }
    } else if (sortBy === "completedTime" || sortBy === "dueDate") {
      for (const t of list) {
        const g = sortBy === "completedTime" ? (t.doneAt || t.due) : (t.due || t.doneAt);
        t.group = g || null;
      }
      list = list.filter((t) => t.group);
      list.sort((a, b) => (a.group < b.group ? -1 : a.group > b.group ? 1 : 0));
      const map = new Map();
      for (const t of list) {
        if (!map.has(t.group)) { map.set(t.group, []); groups.push({ name: t.group, rows: map.get(t.group) }); }
        map.get(t.group).push(t);
      }
    } else if (sortBy === "priority") {
      const name = { 0: "无优先级", 1: "中优先级", 2: "高优先级", 3: "低优先级" };
      const rank = { 2: 4, 1: 3, 3: 2, 0: 1 };
      for (const t of list) t.gname = t.kind === "habit" ? "打卡" : name[t.priority] || "无优先级";
      list.sort((a, b) => (rank[b.priority] || 0) - (rank[a.priority] || 0));
      const map = new Map();
      for (const t of list) {
        if (!map.has(t.gname)) { map.set(t.gname, []); groups.push({ name: t.gname, rows: map.get(t.gname) }); }
        map.get(t.gname).push(t);
      }
    } else if (sortBy === "tag") {
      for (const t of list) t.gname = t.kind === "habit" ? "打卡" : (smPrimaryTag(t.tags) || "无标签");
      const order = (n) => {
        const i = (st.tags || []).findIndex((x) => x.name === n);
        return i < 0 ? 1e9 : i;
      };
      list.sort((a, b) => {
        if ((a.gname === "打卡") !== (b.gname === "打卡")) return a.gname === "打卡" ? 1 : -1;
        return order(a.gname) - order(b.gname);
      });
      const map = new Map();
      for (const t of list) {
        if (!map.has(t.gname)) { map.set(t.gname, []); groups.push({ name: t.gname, rows: map.get(t.gname) }); }
        map.get(t.gname).push(t);
      }
    } else {
      /* assignee：本地无共享清单，全部归入「未指派」 */
      groups.push({ name: "未指派", rows: list });
    }
    return { groups, range: r, sortBy };
  }

  
  function smLine(t, withSpace, sortBy) {
    const items = [...smCur().items].sort((a, b) => a.order - b.order);
    const on = (k) => items.find((i) => i.key === k)?.enabled;
    const style = (k) => items.find((i) => i.key === k)?.style;
    let out = "- ";
    if (on("status")) out = t.status === 0 ? "- [ ] " : "- [x] ";
    const bits = [];
    for (const it of items) {
      if (!it.enabled) continue;
      switch (it.key) {
        case "progress": {
          if (t.status === 0 && t.progress > 0) bits.push(`[${t.progress}%]`);
          else if (t.kind === "habit" && t.progressText) bits.push(`[${t.progressText}]`);
          break;
        }
        case "completedTime": {
          if (t.status !== 0 && t.doneAt) bits.push(`[${smTime(t.doneAt, "", it.style === "time")}]`);
          break;
        }
        case "dueDate": {
          if (t.due) {
            /* SortBy=dueDate 时只输出时间（BuildTaskDate 的分支） */
            const txt = sortBy === "dueDate" && it.style === "time" ? (t.hm || "") : smTime(t.due, t.hm, it.style === "time");
            if (txt) bits.push(`[${txt}]`);
          }
          break;
        }
        case "tag": {
          for (const g of t.tags || []) bits.push(`#${g}`);
          break;
        }
        case "project": {
          const pname = t.kind === "habit" ? "打卡" : (t.listId === "inbox" ? "收集箱" : (S.listById(t.listId) || {}).name || "清单");
          if (it.style === "column" && t.kind === "task") {
            const l = S.listById(t.listId);
            const col = l && (l.columns || []).find((c) => c.id === t.src.columnId);
            bits.push(`<${pname}-${col ? col.name : "未分组"}>`);
          } else bits.push(`<${pname}>`);
          break;
        }
        case "parentTask": {
          const pt = t.src && t.src.parentId ? st.tasks.find((x) => x.id === t.src.parentId) : null;
          if (pt) bits.push(`<${pt.title}>`);
          break;
        }
        case "focus": break;   /* 本地专注记录按任务聚合后追加 (专注×n) */
        case "detail": break;
        default: break;
      }
    }
    out += bits.length ? bits.join(" ") + " " : "";
    out += t.title;
    return (withSpace ? "    " : "") + out;
  }

  /* GetTaskContent：已完成 / 已放弃 / 进行中 / 未完成 四段（withSpace 时标题用 "###   "） */
  function smTaskBlock(rows, withSpace, sortBy) {
    const h = (title) => (withSpace ? `###    ${title}` : `## ${title}`);
    let out = "";
    const seg = (arr, title) => {
      if (!arr.length) return;
      out += `\n${h(title)}`;
      for (const t of arr) out += "\n" + smLine(t, withSpace, sortBy);
      out += "\n";
    };
    const byDone = (a, b) => String(b.doneAt || "").localeCompare(String(a.doneAt || "")) || (b.priority || 0) - (a.priority || 0);
    seg(rows.filter((t) => t.status === 2).sort(byDone), "已完成");
    seg(rows.filter((t) => t.status === -1).sort(byDone), "已放弃");
    const undone = rows.filter((t) => t.status === 0);
    seg(undone.filter((t) => t.progress > 0).sort((a, b) => b.progress - a.progress), "进行中");
    seg(undone.filter((t) => !t.progress), "未完成");
    return out;
  }

  /* 整篇 Markdown：# 标题 + 各分组 */
  function smDoc() {
    const f = smCur();
    const { groups, range, sortBy } = smGroups();
    const total = groups.reduce((n, g) => n + g.rows.length, 0);
    let doc = `# ${smTitle(range)}`;
    if (!total) return doc + `\n\n当前范围内没有符合条件的任务`;
    for (const g of groups) {
      let head = g.name;
      if (sortBy === "project") {
        head = g.name === "habit" ? "打卡" : (g.name === "inbox" ? "收集箱" : (S.listById(g.name) || {}).name || g.name);
      } else if (sortBy === "completedTime" || sortBy === "dueDate") {
        const d = new Date(g.name + "T00:00:00");
        head = d.getFullYear() === new Date().getFullYear()
          ? `${d.getMonth() + 1}月${d.getDate()}日`
          : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
      }
      const withSpace = sortBy !== "progress";
      if (withSpace) doc += `\n\n## ${head}`;
      doc += smTaskBlock(g.rows, withSpace, sortBy);
    }
    return doc.replace(/\n{3,}/g, "\n\n").trim();
  }

  
  function smChipText(f) {
    const r = smRange(f);
    const dlabel = (SM_DATES.find((d) => d[0] === f.dateFilter) || [, "本周"])[1];
    const span = f.dateFilter === "this_week" || f.dateFilter === "next_week" || f.dateFilter === "last_week";
    return {
      date: span ? `${dlabel} (${smMD(r[0])} - ${smMD(r[1])})` : (f.dateFilter === "custom" ? `${smMD(r[0])} - ${smMD(r[1])}` : dlabel),
      list: f.listIds.length ? (f.listIds.length === 1 ? ((S.listById(f.listIds[0]) || {}).name || "清单") : `${f.listIds.length} 个清单`) : "所有清单",
      tag: f.tags.length ? (f.tags.length === 1 ? f.tags[0] : `${f.tags.length} 个标签`) : "所有标签",
      status: f.status.length ? (f.status.length === 1 ? (f.status[0] === "completed" ? "已完成" : "未完成") : `${f.status.length} 种状态`) : "所有状态",
      prio: f.prios.length ? (f.prios.length === 1 ? (PRIO_LABEL[f.prios[0]] + "优先级") : `${f.prios.length} 个优先级`) : "所有优先级",
    };
  }

  function renderSummary() {
    const f = smCur();
    const chip = smChipText(f);
    const sortIco = (SM_SORTS.find((s) => s[0] === f.sortBy) || SM_SORTS[0])[2];
    const docHtml = f.bodyHtml || md(smDoc());
    const dirty = f.listIds.length || f.tags.length || f.prios.length || f.status.length;
    const chips = [
      ["date", chip.date, true],
      ["list", chip.list, !!f.listIds.length],
      ["tag", chip.tag, !!f.tags.length],
      ["status", chip.status, !!f.status.length],
      ["prio", chip.prio, !!f.prios.length],
      ["more", "更多", false],
    ];
    $("#view").innerHTML = `
      <div class="sm-root ${f.folded ? "folded" : ""}">
        <div class="sm-titlebar">
          <div class="sm-title-panel">
            <div class="sm-fold" data-smfold title="折叠">${icon("Ic.ProjectList.CollapseSide", 20)}</div>
            <span class="sm-name" data-smtpl>${esc(f.name)}</span>
            <span class="sm-arrow" data-smtpl>${icon("Ic.Common.DownArrow", 12)}</span>
          </div>
        </div>
        <div class="sm-filterrow">
          <div class="sm-filters">
            ${chips.map(([k, txt, on]) => `<button class="sm-chip ${on ? "on" : ""}" data-smchip="${k}">${esc(txt)}${icon("Ic.Common.DownArrow", 12)}</button>`).join("")}
            ${dirty ? `<button class="sm-clear" data-smclear title="清空筛选">${icon("Ic.Common.Close", 10)}</button>` : ""}
          </div>
          <div style="display:flex;align-items:center;flex:none">
            <button class="sm-display" data-smsort title="排序">${icon(sortIco, 20)}</button>
            <button class="sm-display" data-smdisp title="显示设置" style="margin:0 -6px 0 4px">${icon("Ic.TaskOM.ShowCheckItem", 20)}</button>
          </div>
        </div>
        <div class="sm-card">
          <div class="sm-toolbar">
            <button class="md-tb" data-smcmd="h1" title="标题">${icon("Ic.MarkdownEditor.Header", 18)}</button>
            <button class="md-tb" data-smcmd="bold" title="加粗"><b>B</b></button>
            <button class="md-tb" data-smcmd="highlight" title="高亮">${icon("Ic.MarkdownEditor.Highlight", 18)}</button>
            <button class="md-tb" data-smcmd="underline" title="下划线"><u>U</u></button>
            <button class="md-tb" data-smcmd="italic" title="斜体"><i>I</i></button>
            <button class="md-tb" data-smcmd="strike" title="删除线"><s>S</s></button>
            <span class="md-sep"></span>
            <button class="md-tb" data-smcmd="quote" title="引用">${icon("Ic.MarkdownEditor.Refer", 18)}</button>
            <button class="md-tb" data-smcmd="ul" title="无序列表">${icon("Ic.MarkdownEditor.UnorderedList", 18)}</button>
            <button class="md-tb" data-smcmd="ol" title="有序列表">${icon("Ic.MarkdownEditor.OrderedList", 18)}</button>
            <button class="md-tb" data-smcmd="task" title="任务列表">${icon("Ic.MarkdownOM.Checked", 18)}</button>
            <button class="md-tb" data-smcmd="code" title="代码">${icon("Ic.MarkdownEditor.Code", 18)}</button>
            <button class="md-tb" data-smcmd="hr" title="分割线">${icon("Ic.MarkdownEditor.Divider", 18)}</button>
            <button class="md-tb" data-smcmd="link" title="链接">${icon("Ic.MarkdownEditor.Link", 18)}</button>
            <button class="md-tb" data-smcmd="image" title="图片">${icon("Ic.TaskDetail.Picture", 18)}</button>
            <button class="md-tb" data-smcmd="file" title="附件">${icon("Ic.MarkdownEditor.Attachment", 18)}</button>
            <button class="md-tb" data-smcmd="table" title="表格">${icon("Ic.MarkdownOM.Tag", 18)}</button>
          </div>
          <div class="sm-split"></div>
          <div class="sm-content" contenteditable="true" spellcheck="false" data-smbody>${docHtml}</div>
        </div>
        <div class="sm-foot">
          <button class="sm-btn" data-smcopy>复制</button>
          <button class="sm-btn" data-smexport>保存为</button>
        </div>
      </div>`;
    bindSummary();
  }

  function smRefresh() { S.save(); renderSummary(); }

  /* 模板下拉（ChooseTemplatePopup：宽 168、条目高 36、选中打勾、默认模板带 ⋮） */
  function smTplMenu(anchor) {
    const sm = st.settings.summary || { templates: [] };
    const all = [smCur(), ...(sm.templates || [])];
    const p = popover(anchor, `
      ${all.map((t) => `
        <div class="mi smi" data-smtplid="${t.id}">
          <span class="smi-chk">${t.id === smCur().id ? icon("Ic.Common.Completed", 14) : ""}</span>
          <span class="smi-txt">${esc(t.name)}</span>
          ${t.id !== "defaultId" ? `<button class="smi-more" data-smtplmore="${t.id}">${icon("Ic.ProjectList.More", 14)}</button>` : ""}
        </div>`).join("")}
      <div class="sep"></div>
      <div class="mi" data-smtplsave>保存为新模板…</div>`, { cls: "smtpl" });
    p.querySelectorAll("[data-smtplid]").forEach((row) => row.onclick = (e) => {
      if (e.target.closest("[data-smtplmore]")) return;
      const id = row.dataset.smtplid;
      const t = id === "defaultId" ? (st.settings.summary.current || smDefault()) : (st.settings.summary.templates || []).find((x) => x.id === id);
      if (t) st.settings.summary.current = JSON.parse(JSON.stringify({ ...smDefault(), ...t, id: t.id }));
      closePopover(); smRefresh();
    });
    p.querySelectorAll("[data-smtplmore]").forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      const id = b.dataset.smtplmore;
      const q = popover(b, `<div class="mi" data-smrename="${id}">编辑</div><div class="mi" data-smtdel="${id}">删除</div>`);
      q.querySelector("[data-smrename]").onclick = () => {
        const t = (st.settings.summary.templates || []).find((x) => x.id === id);
        const n = prompt("模板名称", t ? t.name : "");
        if (n && t) t.name = n;
        closePopover(); smRefresh();
      };
      q.querySelector("[data-smtdel]").onclick = () => {
        st.settings.summary.templates = (st.settings.summary.templates || []).filter((x) => x.id !== id);
        if (smCur().id === id) st.settings.summary.current = smDefault();
        closePopover(); smRefresh();
      };
    });
    p.querySelector("[data-smtplsave]").onclick = () => {
      const n = prompt("模板名称", "我的摘要");
      if (n) {
        const copy = JSON.parse(JSON.stringify(smCur()));
        copy.id = S.uid("smtpl"); copy.name = n;
        st.settings.summary.templates.push(copy);
        st.settings.summary.current = JSON.parse(JSON.stringify(copy));
      }
      closePopover(); smRefresh();
    };
  }

  function smDateMenu(anchor) {
    const f = smCur();
    const r = smRange(f);
    const span = (k) => {
      const old = f.dateFilter;
      f.dateFilter = k; const x = smRange(f); f.dateFilter = old;
      return ` (${smMD(x[0])} - ${smMD(x[1])})`;
    };
    const p = popover(anchor, SM_DATES.map(([k, label]) => {
      const withSpan = ["this_week", "next_week", "last_week"].includes(k);
      return `<div class="mi" data-smdate="${k}"><span class="mi-check">${f.dateFilter === k ? icon("Ic.Common.Completed", 14) : ""}</span>${esc(label + (withSpan ? span(k) : ""))}</div>`;
    }).join(""), { alignRight: false });
    p.querySelectorAll("[data-smdate]").forEach((b) => b.onclick = () => {
      if (b.dataset.smdate === "custom") { closePopover(); openSummaryRange(); return; }
      f.dateFilter = b.dataset.smdate; f.start = null; f.end = null;
      f.bodyHtml = ""; closePopover(); smRefresh();
    });
  }

  /* 自定义区间（TimeFilterDialog 的日期区间） */
  function openSummaryRange() {
    const f = smCur();
    const r = smRange({ ...f, dateFilter: "custom" });
    const m = openModal(`
      <div style="display:flex;gap:12px;align-items:center">
        <input type="date" class="set-input" data-smstart value="${r[0]}" />
        <span style="color:var(--text-3)">至</span>
        <input type="date" class="set-input" data-smend value="${r[1]}" />
      </div>`, { title: "自定义时间范围" });
    const ok = document.createElement("button");
    ok.className = "btn primary"; ok.textContent = "确定"; ok.style.marginLeft = "8px";
    ok.onclick = () => {
      f.dateFilter = "custom";
      f.start = m.body.querySelector("[data-smstart]").value || null;
      f.end = m.body.querySelector("[data-smend]").value || null;
      f.bodyHtml = ""; m.close(); smRefresh();
    };
    m.body.appendChild(ok);
  }

  function smListMenu(anchor) {
    const f = smCur();
    const p = popover(anchor, `<div class="mi" data-smlist="__all"><span class="mi-check">${f.listIds.length ? "" : icon("Ic.Common.Completed", 14)}</span>所有清单</div>` +
      st.lists.map((l) => `<div class="mi" data-smlist="${l.id}"><span class="mi-check">${f.listIds.includes(l.id) ? icon("Ic.Common.Completed", 14) : ""}</span>${esc(l.name)}</div>`).join(""));
    p.querySelectorAll("[data-smlist]").forEach((b) => b.onclick = () => {
      const id = b.dataset.smlist;
      if (id === "__all") f.listIds = [];
      else f.listIds = f.listIds.includes(id) ? f.listIds.filter((x) => x !== id) : [...f.listIds, id];
      f.bodyHtml = ""; closePopover(); smRefresh();
    });
  }

  function smTagMenu(anchor) {
    const f = smCur();
    const p = popover(anchor, `<div class="mi" data-smtag="__all"><span class="mi-check">${f.tags.length ? "" : icon("Ic.Common.Completed", 14)}</span>所有标签</div>` +
      (st.tags || []).map((t) => `<div class="mi" data-smtag="${esc(t.name)}"><span class="mi-check">${f.tags.includes(t.name) ? icon("Ic.Common.Completed", 14) : ""}</span>${esc(t.name)}</div>`).join(""));
    p.querySelectorAll("[data-smtag]").forEach((b) => b.onclick = () => {
      const name = b.dataset.smtag;
      if (name === "__all") f.tags = [];
      else f.tags = f.tags.includes(name) ? f.tags.filter((x) => x !== name) : [...f.tags, name];
      f.bodyHtml = ""; closePopover(); smRefresh();
    });
  }

  function smStatusMenu(anchor) {
    const f = smCur();
    const opts = [["__all", "所有状态"], ["uncompleted", "未完成"], ["completed", "已完成"]];
    const p = popover(anchor, opts.map(([k, l]) =>
      `<div class="mi" data-smstatus="${k}"><span class="mi-check">${(k === "__all" && !f.status.length) || f.status.includes(k) ? icon("Ic.Common.Completed", 14) : ""}</span>${l}</div>`).join(""));
    p.querySelectorAll("[data-smstatus]").forEach((b) => b.onclick = () => {
      const k = b.dataset.smstatus;
      if (k === "__all") f.status = [];
      else f.status = f.status.includes(k) ? f.status.filter((x) => x !== k) : [...f.status, k];
      f.bodyHtml = ""; closePopover(); smRefresh();
    });
  }

  function smPrioMenu(anchor) {
    const f = smCur();
    const opts = [["__all", "所有优先级"], ["2", "高优先级"], ["1", "中优先级"], ["3", "低优先级"], ["0", "无优先级"]];
    const p = popover(anchor, opts.map(([k, l]) =>
      `<div class="mi" data-smprio="${k}"><span class="mi-check">${(k === "__all" && !f.prios.length) || f.prios.includes(Number(k)) ? icon("Ic.Common.Completed", 14) : ""}</span>${l}</div>`).join(""));
    p.querySelectorAll("[data-smprio]").forEach((b) => b.onclick = () => {
      const k = b.dataset.smprio;
      if (k === "__all") f.prios = [];
      else { const v = Number(k); f.prios = f.prios.includes(v) ? f.prios.filter((x) => x !== v) : [...f.prios, v]; }
      f.bodyHtml = ""; closePopover(); smRefresh();
    });
  }

  
  const SM_PRO_TEXT_PREFIX = "已使用高级内容：";

  function smDispSorted() {
    return [...smCur().items].sort((a, b) => a.order - b.order);
  }

  
  function smProItemsText() {
    const names = smDispSorted()
      .filter((i) => i.enabled && SM_PRO_ITEMS.includes(i.key))
      .map((i) => (SM_ITEM_DEF.find((d) => d.key === i.key) || { name: i.key }).name);
    return names.length ? SM_PRO_TEXT_PREFIX + names.join(", ") : "";
  }

  function smDispHtml() {
    const items = smDispSorted();
    const rows = items.map((it) => {
      const def = SM_ITEM_DEF.find((d) => d.key === it.key) || { name: it.key, styles: [] };
      const drag = it.key !== "status" && it.key !== "detail";
      return `<div class="smdi${it.enabled ? " on" : ""}" data-smditem="${it.key}"${drag ? ' draggable="true"' : ""}>
        <span class="smdi-drag">${drag ? icon("Ic.Common.Drag", 12) : ""}</span>
        <span class="smdi-chk">${it.enabled ? icon("Ic.Common.Completed", 14) : ""}</span>
        <span class="smdi-txt">${esc(def.name)}</span>
        ${def.styles.length ? `<button class="smdi-more" data-smdstyle="${it.key}" title="显示样式">${icon("Ic.ProjectList.More", 18)}</button>` : ""}
      </div>`;
    }).join("");
    const pro = smProItemsText();
    return rows + (pro
      ? `<div class="smdi-pro"><img src="assets/img/pro-info.svg" alt="" /><span class="smdi-protxt">${esc(pro)}</span></div>`
      : "");
  }

  function smDispRepaint(p) {
    p.innerHTML = smDispHtml();
    smDispBind(p);
  }

  /* ItemStylePopup：Placement=Left / HorizontalOffset=42 / VerticalOffset=32
     → 右边缘贴在「更多」按钮左侧再右移 42、垂直居中后下移 32；挂在显示弹层内部，父弹层不关闭 */
  function smDispStyleMenu(p, btn, key) {
    const old = p.querySelector(".smdstyle-pop");
    if (old) old.remove();
    const it = smCur().items.find((x) => x.key === key);
    const def = SM_ITEM_DEF.find((d) => d.key === key);
    if (!it || !def) return;
    if (!it.enabled) it.style = null;                      // OnMoreItemClick：未启用时 Style 置空
    const cur = it.enabled ? (it.style || def.styles[0][0]) : null;
    const q = document.createElement("div");
    q.className = "smdstyle-pop";
    q.innerHTML = def.styles.map(([v, l]) =>
      `<div class="mi ${cur === v ? "on" : ""}" data-smdstylev="${v}"><span class="mi-check">${cur === v ? icon("Ic.Common.Completed", 14) : ""}</span>${l}</div>`).join("");
    p.appendChild(q);
    const qw = q.offsetWidth, qh = q.offsetHeight;
    /* 更多按钮默认 display:none（行悬停才显示），直接量 rect 会得到 0，
       这里按「贴行右缘、28×28、行高 36 居中」推算它在弹层内的位置 */
    const pr = p.getBoundingClientRect(), rr = btn.closest(".smdi").getBoundingClientRect();
    const bx = rr.right - pr.left - 28, by = rr.top - pr.top + 4;
    let left = bx + 42 - qw;
    let top = by + 14 - qh / 2 + 32;
    left = Math.max(-pr.left + 8, Math.min(left, window.innerWidth - pr.left - qw - 8));
    top = Math.max(-pr.top + 8, Math.min(top, window.innerHeight - pr.top - qh - 8));
    q.style.left = left + "px";
    q.style.top = top + "px";
    q.querySelectorAll("[data-smdstylev]").forEach((r) => {
      r.onclick = (e) => {
        e.stopPropagation();
        it.style = r.dataset.smdstylev;
        it.enabled = true;                                 // OnStyleClick：Parent.Enabled = true
        q.remove();
        smCur().bodyHtml = "";
        S.save();
        smDispRepaint(p);
        renderSummary();
      };
    });
  }

  function smDispBind(p) {
    const items = smDispSorted();
    p.querySelectorAll("[data-smditem]").forEach((row) => {
      const key = row.dataset.smditem;
      const idx = items.findIndex((x) => x.key === key);
      row.onclick = (e) => {
        if (e.target.closest("[data-smdstyle]")) return;
        if (row.dataset.dragged === "1") { delete row.dataset.dragged; return; }
        const it = smCur().items.find((x) => x.key === key);
        if (!it) return;
        if (key === "title") { toast("任务名称不支持隐藏"); it.enabled = true; return; }
        it.enabled = !it.enabled;
        if (!it.enabled) it.style = null;                  // 构造函数：Style = Enabled ? style : null
        smCur().bodyHtml = "";
        S.save();
        smDispRepaint(p);
        renderSummary();
      };
      row.querySelector("[data-smdstyle]")?.addEventListener("click", (e) => {
        e.stopPropagation();
        smDispStyleMenu(p, e.currentTarget, key);
      });
      /* 拖拽排序：仅 Draggable 行；末行不可作为落点（OnDragOver/OnDrop 都判断 Count-1） */
      if (row.getAttribute("draggable") !== "true") return;
      row.addEventListener("dragstart", (e) => {
        p.dataset.dragkey = key;
        row.classList.add("drg");
        e.dataTransfer.effectAllowed = "move";
        try { e.dataTransfer.setData("text/plain", key); } catch (_) {}
      });
      row.addEventListener("dragend", () => {
        delete p.dataset.dragkey;
        row.classList.remove("drg");
        p.querySelectorAll(".smdi.over").forEach((n) => n.classList.remove("over"));
      });
      row.addEventListener("dragover", (e) => {
        if (!p.dataset.dragkey || p.dataset.dragkey === key) return;
        if (idx === items.length - 1) return;              // 最后一行不显示落点
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        p.querySelectorAll(".smdi.over").forEach((n) => n.classList.remove("over"));
        row.classList.add("over");
      });
      row.addEventListener("dragleave", () => row.classList.remove("over"));
      row.addEventListener("drop", (e) => {
        e.preventDefault();
        const from = items.findIndex((x) => x.key === p.dataset.dragkey);
        const to = idx;
        p.querySelectorAll(".smdi.over").forEach((n) => n.classList.remove("over"));
        delete p.dataset.dragkey;
        row.dataset.dragged = "1";
        if (from < 0 || from === to || to === items.length - 1) return;
        const arr = items.slice();
        const [moved] = arr.splice(from, 1);
        if (from < to) arr.splice(to, 0, moved); else arr.splice(to + 1, 0, moved);
        arr.forEach((x, i) => { x.order = i; });
        smCur().bodyHtml = "";
        S.save();
        smDispRepaint(p);
        renderSummary();
      });
    });
  }

  function smDispMenu(anchor) {
    const p = popover(anchor, smDispHtml(), { cls: "smdisp", alignRight: true });
    smDispBind(p);
  }

  function smSortMenu(anchor) {
    const f = smCur();
    const p = popover(anchor, SM_SORTS.map(([k, l]) =>
      `<div class="mi" data-smsortby="${k}"><span class="mi-check">${f.sortBy === k ? icon("Ic.Common.Completed", 14) : ""}</span>${l}</div>`).join(""), { alignRight: true });
    p.querySelectorAll("[data-smsortby]").forEach((b) => b.onclick = () => {
      f.sortBy = b.dataset.smsortby; f.bodyHtml = ""; closePopover(); smRefresh();
    });
  }

  /* 复制（OnCopyClick → CopyPopup：Markdown / 富文本 / 纯文本） */
  function smCopy(anchor) {
    const p = popover(anchor, ["markdown|Markdown", "richtext|富文本", "plaintext|纯文本"].map((s) => {
      const [k, l] = s.split("|");
      return `<div class="mi" data-smcopytype="${k}">${l}</div>`;
    }).join(""), { alignRight: true });
    p.querySelectorAll("[data-smcopytype]").forEach((b) => b.onclick = async () => {
      const txt = smPlain();
      try { await navigator.clipboard.writeText(txt); toast("已复制到剪贴板"); } catch (e) { toast("复制失败"); }
      closePopover();
    });
  }

  /* 保存为（ExportPopup：模板 / PDF / 图片 / 发送邮件） */
  function smExport(anchor) {
    const p = popover(anchor, [["template", "模板"], ["pdf", "PDF"], ["png", "图片"], ["email", "发送邮件"]].map(([k, l]) =>
      `<div class="mi" data-smexport="${k}">${l}</div>`).join(""), { alignRight: true });
    p.querySelectorAll("[data-smexport]").forEach((b) => b.onclick = () => {
      const k = b.dataset.smexport;
      closePopover();
      if (k === "template") {
        const n = prompt("模板名称", "我的摘要");
        if (n) {
          const copy = JSON.parse(JSON.stringify(smCur()));
          copy.id = S.uid("smtpl"); copy.name = n;
          st.settings.summary.templates.push(copy);
          smRefresh();
        }
        return;
      }
      if (k === "pdf" || k === "png") return openPrintPreview();
      toast("邮件服务需要联网");
    });
  }

  /* 正文纯文本（打印 / 复制用）：优先用编辑后的内容 */
  function smPlain() {
    const f = smCur();
    if (f.bodyHtml) {
      const d = document.createElement("div");
      d.innerHTML = f.bodyHtml;
      return (d.innerText || d.textContent || "").trim();
    }
    return smDoc();
  }

  function bindSummary() {
    const root = $(".sm-root");
    if (!root) return;
    const f = smCur();
    const on = (sel, fn) => { const el = root.querySelector(sel); if (el) el.onclick = fn; };
    on("[data-smfold]", () => { f.folded = !f.folded; root.classList.toggle("folded", f.folded); S.save(); });
    root.querySelectorAll("[data-smtpl]").forEach((el) => el.onclick = () => smTplMenu(el));
    root.querySelectorAll("[data-smchip]").forEach((b) => b.onclick = () => {
      const k = b.dataset.smchip;
      if (k === "date") smDateMenu(b);
      else if (k === "list") smListMenu(b);
      else if (k === "tag") smTagMenu(b);
      else if (k === "status") smStatusMenu(b);
      else if (k === "prio") smPrioMenu(b);
      else smDispMenu(b);
    });
    on("[data-smclear]", () => {
      f.listIds = []; f.tags = []; f.prios = []; f.status = []; f.bodyHtml = "";
      smRefresh();
    });
    on("[data-smsort]", () => smSortMenu(root.querySelector("[data-smsort]")));
    on("[data-smdisp]", () => smDispMenu(root.querySelector("[data-smdisp]")));
    on("[data-smcopy]", () => smCopy(root.querySelector("[data-smcopy]")));
    on("[data-smexport]", () => smExport(root.querySelector("[data-smexport]")));
    const body = root.querySelector("[data-smbody]");
    if (body) {
      
      body.addEventListener("input", () => { f.bodyHtml = body.innerHTML; });
      body.addEventListener("blur", () => { f.bodyHtml = body.innerHTML; S.save(); });
      root.querySelectorAll("[data-smcmd]").forEach((b) => b.onclick = () => {
        const cmd = b.dataset.smcmd;
        body.focus();
        const sel = window.getSelection();
        if (cmd === "hr") { document.execCommand("insertHorizontalRule"); return; }
        if (cmd === "task") { document.execCommand("insertHTML", false, "<div>☐ </div>"); return; }
        if (cmd === "code") { document.execCommand("insertHTML", false, "<code>code</code>"); return; }
        if (cmd === "link") { const u = prompt("链接地址", "https://"); if (u) document.execCommand("createLink", false, u); return; }
        if (cmd === "image" || cmd === "file") { toast("本地版不支持插入附件"); return; }
        if (cmd === "table") { document.execCommand("insertHTML", false, "<table><tr><td> </td><td> </td></tr><tr><td> </td><td> </td></tr></table>"); return; }
        if (!sel || !sel.rangeCount) return;
        const map = { h1: "formatBlock", quote: "formatBlock", ul: "insertUnorderedList", ol: "insertOrderedList" };
        if (cmd === "h1") document.execCommand("formatBlock", false, "h1");
        else if (cmd === "quote") document.execCommand("formatBlock", false, "blockquote");
        else if (map[cmd]) document.execCommand(map[cmd]);
        else document.execCommand(cmd);
        f.bodyHtml = body.innerHTML;
      });
    }
  }

  
  const PRINT_OPTS = { printer: "默认打印机", orient: "portrait", paper: "A4", per: 1, copies: 1, duplex: 0, detail: false, calDetail: false, taskId: null };
  function openPrintPreview(opts = {}) {
    if ($(".pr-overlay")) return;
    PRINT_OPTS.detail = !!opts.detail;
    PRINT_OPTS.calDetail = !!opts.calDetail;
    PRINT_OPTS.taskId = opts.taskId || null;
    PRINT_OPTS.orient = opts.orient || "portrait";
    const wrap = document.createElement("div");
    wrap.className = "pr-overlay";
    wrap.innerHTML = `
      <div class="pr-win">
        <div class="pr-pages" id="prPages"></div>
        <div class="pr-tools">
          <div class="pr-tools-inner">
            <div class="pr-label">选择打印机</div>
            <select class="pr-sel" data-pr="printer"><option>默认打印机</option><option>Microsoft Print to PDF</option></select>
            <div class="pr-label">打印方向</div>
            <select class="pr-sel" data-pr="orient"><option value="portrait">纵向</option><option value="landscape">横向</option></select>
            <div class="pr-label">选择纸张</div>
            <select class="pr-sel" data-pr="paper"><option>A4</option><option>A5</option><option>Letter</option></select>
            <div class="pr-label">每页页数</div>
            <select class="pr-sel" data-pr="per">${[1, 2, 4, 6, 9, 16].map((n) => `<option value="${n}">${n}</option>`).join("")}</select>
            <div class="pr-label">打印份数</div>
            <input class="pr-sel" type="number" min="1" max="99" value="1" data-pr="copies" />
            <div class="pr-label">双面打印</div>
            <select class="pr-sel" data-pr="duplex"><option value="0">否</option><option value="1">是</option></select>
            <div class="pr-btns">
              <button class="pr-btn primary" data-prprint>打印</button>
              <button class="pr-btn" data-prclose>取消</button>
            </div>
          </div>
          <button class="pr-x" data-prclose title="关闭">${svgClose(13)}</button>
        </div>
        <div class="pr-zoom">
          <button class="pr-zbtn" data-przoom="in" title="放大">+</button>
          <button class="pr-zbtn" data-przoom="out" title="缩小">−</button>
          <button class="pr-zbtn" data-przoom="fit" title="适应宽度">⇔</button>
          <button class="pr-zbtn" data-przoom="page" title="整页">▣</button>
          <button class="pr-zbtn" data-przoom="two" title="双页">❐</button>
        </div>
        <div class="pr-msg" data-prmsg hidden>
          <div class="pr-msg-t"></div>
          <div class="pr-msg-s" hidden></div>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const pagesEl = wrap.querySelector("#prPages");
    /* 预览区可用宽度取实际 clientWidth（已扣除竖向滚动条），按 A4 竖版 794 自适应 */
    /* 适应宽度按当前纸张方向取基准（竖版 A4 794 / 横版 1122） */
    const fitZoom = () => Math.min(1, Math.floor((((pagesEl.clientWidth || 718) - 32)
      / (PRINT_OPTS.orient === "landscape" ? 1122 : 794)) * 100) / 100);
    let zoom = 1;
    let firstPaint = true;
    let twoUp = false;

    const paint = () => {
      const pages = printBuildPages();
      pagesEl.innerHTML = pages.map((html, i) => `<div class="pr-page" data-page="${i}">${html}</div>`).join("");
      if (firstPaint) { zoom = fitZoom(); firstPaint = false; }
      pagesEl.style.setProperty("--pr-scale", zoom);
      pagesEl.className = "pr-pages " + (PRINT_OPTS.orient === "landscape" ? "land" : "port") + (twoUp ? " two" : "");
      wrap.querySelectorAll("[data-pr]").forEach((el) => {
        const k = el.dataset.pr;
        el.value = PRINT_OPTS[k];
        el.onchange = () => {
          PRINT_OPTS[k] = el.type === "number" ? +el.value : el.value;
          if (k === "orient") { zoom = fitZoom(); paint(); }
        };
      });
    };
    wrap.querySelectorAll("[data-przoom]").forEach((b) => b.onclick = () => {
      const k = b.dataset.przoom;
      if (k === "two") twoUp = !twoUp; else if (k === "fit" || k === "page") twoUp = false;
      zoom = k === "in" ? Math.min(2, Math.round((zoom + 0.1) * 10) / 10)
        : k === "out" ? Math.max(0.4, Math.round((zoom - 0.1) * 10) / 10)
        : k === "page" ? Math.min(1, Math.floor(((pagesEl.clientHeight || 636) - 40) / 1122 * 100) / 100)
        : k === "two" ? Math.min(1, Math.floor(((pagesEl.clientWidth || 718) - 56) / 2 / 794 * 100) / 100)
        : fitZoom();
      pagesEl.className = "pr-pages " + (PRINT_OPTS.orient === "landscape" ? "land" : "port") + (twoUp ? " two" : "");
      pagesEl.style.setProperty("--pr-scale", zoom);
    });
    wrap.querySelectorAll("[data-prclose]").forEach((b) => b.onclick = () => wrap.remove());
    
    let prMsgTimer = 0;
    const prToast = (message) => {
      const box = wrap.querySelector("[data-prmsg]");
      if (!box) return;
      const t = box.querySelector(".pr-msg-t"), s = box.querySelector(".pr-msg-s");
      t.textContent = "已添加到打印队列";
      if (message) { s.textContent = "打印机状态：" + message; s.hidden = false; }
      else { s.textContent = ""; s.hidden = true; }
      box.hidden = false;
      box.classList.remove("in");
      void box.offsetWidth;
      box.classList.add("in");
      clearTimeout(prMsgTimer);
      prMsgTimer = setTimeout(() => {
        box.classList.remove("in");
        setTimeout(() => { if (!box.classList.contains("in")) box.hidden = true; }, 160);
      }, 5150);
    };
    wrap.querySelector("[data-prprint]").onclick = () => {
      
      prToast(PRINT_OPTS.printerStatus || "");
      const area = document.createElement("div");
      area.id = "printArea";
      area.innerHTML = printBuildPages().map((h) => `<div class="pr-print-page">${h}</div>`).join("");
      document.body.appendChild(area);
      document.body.classList.add("is-printing");
      window.print();
      setTimeout(() => { document.body.classList.remove("is-printing"); area.remove(); }, 400);
    };
    paint();
  }

  function printBuildPages() {
    const v = st.ui.view;
    if (v === "calendar") return printCalendarPages();
    if (v === "summary") return [`<div class="prp-doc">${md(smDoc())}</div>`];
    if (PRINT_OPTS.taskId) {
      const t = st.tasks.find((x) => x.id === PRINT_OPTS.taskId);
      if (t) return [printTaskPage(t)];
    }
    return printTaskListPages(PRINT_OPTS.detail);
  }

  function printFilteredTasks() {
    const v = st.ui.view;
    if (v === "all") return st.tasks.filter((t) => !t.deleted);
    if (v === "today") return st.tasks.filter((t) => !t.deleted && !t.completed && (t.due || "") <= S.today());
    if (v === "tomorrow") return st.tasks.filter((t) => !t.deleted && t.due === S.addDays(S.today(), 1));
    if (v === "next7") return st.tasks.filter((t) => !t.deleted && t.due && t.due >= S.today() && t.due <= S.addDays(S.today(), 7));
    if (v === "inbox") return st.tasks.filter((t) => !t.deleted && t.listId === "inbox");
    if (v === "list") return st.tasks.filter((t) => !t.deleted && t.listId === st.ui.listId);
    if (v === "tag") return st.tasks.filter((t) => !t.deleted && (t.tags || []).includes(st.ui.tag));
    if (v === "filter") { const f = st.filters.find((x) => x.id === st.ui.filterId); return st.tasks.filter((t) => !t.deleted && S.matchFilter(t, f)); }
    return st.tasks.filter((t) => !t.deleted);
  }

  
  function printTaskListPages(detail) {
    const rows = S.sortTasks(printFilteredTasks().slice(), st.ui.sort);
    const PER = detail ? 15 : 26;
    const chunks = [];
    for (let i = 0; i < Math.max(1, Math.ceil(rows.length / PER)); i++) chunks.push(rows.slice(i * PER, (i + 1) * PER));
    const title = printDocTitle();
    return chunks.map((chunk, pi) => `
      <div class="prp prp-list">
        ${pi === 0 ? `<div class="prp-doc-title">${esc(title)}</div>` : ""}
        ${chunk.map((t) => printListRow(t, detail)).join("")}
      </div>`);
  }

  
  function printDocTitle() {
    const el = document.querySelector(".view-title");
    if (el && el.textContent.trim()) return el.textContent.trim();
    const v = st.ui.view;
    const map = {
      today: "今天", tomorrow: "明天", next7: "最近7天", inbox: "收集箱", all: "所有",
      timeline: "时间线", kanban: "看板", completed: "已完成", abandoned: "已放弃",
      calendar: "日历", habits: "习惯", matrix: "四象限", summary: "摘要", stats: "统计",
    };
    if (v === "list") return (S.listById(st.ui.listId) || {}).name || "清单";
    if (v === "tag") return "#" + (st.ui.tag || "");
    if (v === "filter") { const f = st.filters.find((x) => x.id === st.ui.filterId); return f ? f.name : "过滤器"; }
    return map[v] || "任务";
  }

  function printListRow(t, detail) {
    const l = S.listById(t.listId);
    const tags = (t.tags || []).slice(0, 3);
    const more = (t.tags || []).length > 3 ? `+${t.tags.length - 3}` : "";
    const dateTxt = printTaskDate(t);
    const overdue = t.due && t.due < S.today() && !t.completed;
    const subs = detail ? (t.subtasks || []) : [];
    const desc = detail ? (t.note || "") : "";
    return `<div class="prp-trow ${t.completed ? "done" : ""}">
      <span class="prp-check">${t.completed ? "✓" : ""}</span>
      <div class="prp-tmain">
        <div class="prp-tline">
          <span class="prp-ttitle">${esc(t.title)}</span>
          <span class="prp-tright">
            ${tags.map((x) => `<i class="prp-tag">${esc(x)}</i>`).join("")}
            ${more ? `<i class="prp-tag">${more}</i>` : ""}
            <span class="prp-tproj">${esc(l.name)}</span>
            ${dateTxt ? `<span class="prp-tdate ${overdue ? "over" : ""}">${esc(dateTxt)}</span>` : ""}
          </span>
        </div>
        ${desc ? `<div class="prp-tdesc">${esc(desc)}</div>` : ""}
        ${subs.length ? `<div class="prp-tsubs">${subs.map((s) => `<div class="prp-tsub ${s.done ? "done" : ""}">
          <span class="prp-tcheck">${s.done ? "✓" : ""}</span><span class="prp-tstitle">${esc(s.title)}</span>
        </div>`).join("")}</div>` : ""}
      </div>
    </div>`;
  }

  /* 列表日期文案：TaskListDateConverter → FormatListDateString（今天/明天/日期，逾期红） */
  function printTaskDate(t) {
    if (!t.due) return "";
    return S.dueLabel(t.due, t.dueTime) || "";
  }

  function printTaskPage(t) {
    const l = S.listById(t.listId);
    return `<div class="prp">
      <div class="prp-title">${esc(t.title)}</div>
      <div class="prp-kv"><b>清单</b><span>${esc(l.name)}</span></div>
      <div class="prp-kv"><b>日期</b><span>${t.due ? esc(t.due) + (t.dueTime ? " " + esc(t.dueTime) : "") : "无"}</span></div>
      <div class="prp-kv"><b>优先级</b><span>${PRIO_LABEL[t.priority] || "无"}</span></div>
      <div class="prp-kv"><b>标签</b><span>${(t.tags || []).map((x) => "#" + x).join(" ") || "无"}</span></div>
      <div class="prp-kv"><b>状态</b><span>${t.completed ? "已完成" : "未完成"}</span></div>
      ${(t.subtasks || []).length ? `<div class="prp-h">子任务</div>${t.subtasks.map((s) => `<div class="prp-row"><span class="prp-box">${s.done ? "✓" : ""}</span><span class="prp-name">${esc(s.title)}</span></div>`).join("")}` : ""}
      ${t.note ? `<div class="prp-h">备注</div><div class="prp-note">${esc(t.note)}</div>` : ""}
    </div>`;
  }

  
  const PR_S = 794 / 1240;
  const PR_HOUR = 120 * PR_S;     
  const PR_ROW = 50 * PR_S;       
  const PR_HEAD = 197 * PR_S;     // DayPrint.cs：可用高 = pageHeight - 197 - 全天区
  const PR_PAGE = 1122;           // A4 竖版高（96dpi）
  const PR_W = 794;               // A4 竖版宽

  /* 日历打印（Views.Print：dayprint / weekprint / monthprint，标题 32/26 居中，下方 40 处一条线） */
  function printCalendarPages() {
    const mode = st.ui.calMode || "month";
    const cur = st.ui.calCursor || S.today();
    if (mode === "month" || mode === "year") return printMonthPages(cur);
    if (mode === "week" || mode === "multiweek") return printWeekPages(cur);
    if (mode === "day") return PRINT_OPTS.calDetail ? printDayTimeline(cur) : printDayList(cur);
    return printDayList(cur, true);
  }

  
  function printCalHead(main, sub) {
    return `<div class="prp-calhead"><span class="d">${esc(main)}</span>${sub ? `<span class="w">${esc(sub)}</span>` : ""}</div>
      <div class="prp-calhr"></div>`;
  }

  /* 当天任务拆分：全天（无 dueTime / isAllDay）与定时 */
  function printDaySplit(date) {
    const all = st.tasks.filter((t) => !t.deleted && t.due === date);
    return {
      allDay: all.filter((t) => t.isAllDay || !t.dueTime),
      timed: all.filter((t) => !t.isAllDay && t.dueTime),
    };
  }

  /* 日视图 · 按开始时间（DayPrint.DisplayByStartTime）：
       行 50 高（→32），左列 48（→31）右对齐 16px（→10）文字、右侧 0.4px 竖线；
       同一开始时间只显示一次时间；不同时间组之间插一条 20 高（→13）空行；
       任务格 CalendarPrintCell：高 40（→26）、Margin 10,5（→6,3）、标题 18px（→11.5）、完成项 60% 透明 */
  function printDayList(date, agenda) {
    const d = new Date(`${date}T00:00:00`);
    const { allDay, timed } = printDaySplit(date);
    timed.sort((a, b) => (a.dueTime || "").localeCompare(b.dueTime || "")
      || Number(!!a.completed) - Number(!!b.completed) || (b.priority || 0) - (a.priority || 0));
    const head = printCalHead(`${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`,
      agenda ? "日程" : S.WEEK_CN[d.getDay()]);
    const row = (left, t) => `<div class="prp-dayrow"><span class="tt">${left ? esc(left) : ""}</span>${
      t ? `<div class="cc${t.completed ? " done" : ""}">${esc(t.title)}</div>` : ""}</div>`;
    let body = "";
    if (!agenda) {
      (allDay.length ? allDay : [null]).forEach((t, i) => {
        body += row(i === 0 ? "全天" : "", t);
      });
    }
    let last = "";
    timed.forEach((t, i) => {
      const same = t.dueTime === last;
      if (!same && i > 0) body += `<div class="prp-daysp"></div>`;
      body += row(same ? "" : t.dueTime, t);
      last = t.dueTime;
    });
    if (!body) body = `<div class="prp-daysp"></div>${row("", null)}`;
    return [`<div class="prp prp-day">${head}${body}</div>`];
  }

  /* 日视图 · 时间轴（DayPrint.DisplayByTimeLine + DayTimePointPrintPanel + TimePointLine）：
       每小时 120（→77），左列 48（→31）时间文字 16px（→10）底部对齐 Margin 0,0,0,-8；
       页高 1754（→1122）、头部 197（→126）与全天区之后才是时间轴，超出按页切片滚动显示 */
  function printDayTimeline(date) {
    const d = new Date(`${date}T00:00:00`);
    const { allDay, timed } = printDaySplit(date);
    const evs = calEventsOn(date).filter((e) => !e.allDay && e.time);
    const head = printCalHead(`${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`, S.WEEK_CN[d.getDay()]);
    const allRow = (allDay.length ? allDay : [null]).map((t, i) => `<div class="prp-dayrow"><span class="tt">${i === 0 ? "全天" : ""}</span>${
      t ? `<div class="cc${t.completed ? " done" : ""}">${esc(t.title)}</div>` : ""}</div>`).join("");
    const topOf = (hhmm) => {
      const [hh, mm] = hhmm.split(":").map(Number);
      return (hh * 60 + (mm || 0)) / 60;
    };
    /* DayPrint：num6 = pageHeight - 197 - allDayHeight(160 + 50×行数)；按 96dpi 换算后按页切片 */
    const headH = PR_HEAD + Math.max(1, allDay.length) * PR_ROW;
    const perPage = Math.max(1, Math.floor((PR_PAGE - 100 - headH) / PR_HOUR));
    const pages = [];
    for (let h0 = 0; h0 < 24; h0 += perPage) {
      const h1 = Math.min(24, h0 + perPage);
      const lines = [];
      /* AddLineChildren(start + 1, end)：0 点不画线（页首用 border-top 表示），1..24 每小时一条 */
      for (let h = h0; h <= h1; h += 1) {
        if (h === 0) continue;
        lines.push(`<div class="prp-tlh" style="top:${((h - h0) * PR_HOUR).toFixed(1)}px"><span>${String(h).padStart(2, "0")}:00</span></div>`);
      }
      const blocks = [
        ...timed.map((t) => ({ top: topOf(t.dueTime), dur: 1, title: t.title, done: t.completed, ev: false })),
        ...evs.map((e) => ({ top: topOf(e.time), dur: e.endTime ? Math.max(0.3, topOf(e.endTime) - topOf(e.time)) : 1, title: e.title, done: false, ev: true })),
      ].filter((b) => b.top >= h0 && b.top < h1)
        .map((b) => `<div class="prp-tlb${b.ev ? " ev" : ""}${b.done ? " done" : ""}" style="top:${((b.top - h0) * PR_HOUR + 1).toFixed(1)}px;height:${Math.max(18, b.dur * PR_HOUR - 2).toFixed(1)}px">${esc(b.title)}</div>`)
        .join("");
      pages.push(`<div class="prp prp-day prp-tlpage">${head}<div class="prp-allwrap">${allRow}</div>
        <div class="prp-tl"><div class="prp-tlbody" style="height:${((h1 - h0) * PR_HOUR).toFixed(1)}px">
          ${lines.join("")}${blocks}
        </div></div></div>`);
    }
    return pages;
  }

  
  function printWeekPages(date) {
    const mon = new Date(`${date}T00:00:00`);
    mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    const days = Array.from({ length: 7 }, (_, i) => { const x = new Date(mon); x.setDate(mon.getDate() + i); return x; });
    const keys = days.map((x) => S.dateKey(x));
    const head = `<div class="prp-calhead"><span class="d">${mon.getFullYear()}年${mon.getMonth() + 1}月</span></div>
      <div class="prp-calhr"></div>
      <div class="prp-wkh"><span class="sp"></span>${days.map((x, i) => `<span class="dh${keys[i] === S.today() ? " on" : ""}">${x.getDate()} ${S.WEEK_CN[x.getDay()]}</span>`).join("")}</div>`;
    /* 全天行：每列一条 */
    const allCell = (k) => {
      const arr = printDaySplit(k).allDay;
      const show = arr.length > 2 ? arr.slice(0, 1) : arr;
      const rest = arr.length - show.length;
      return show.map((t) => `<b class="${t.completed ? "done" : ""}">${esc(t.title)}</b>`).join("")
        + (rest > 0 ? `<b class="more">+${rest}</b>` : "");
    };
    const allRow = `<div class="prp-wkall"><span class="sp"></span>${keys.map((k) => `<span class="cell">${allCell(k)}</span>`).join("")}</div>`;
    const perPage = 12;
    const pages = [];
    for (let h0 = 0; h0 < 24; h0 += perPage) {
      const h1 = Math.min(24, h0 + perPage);
      const lines = [];
      for (let h = h0; h <= h1; h += 1) {
        if (h === 0) continue;
        lines.push(`<div class="prp-tlh" style="top:${((h - h0) * PR_HOUR).toFixed(1)}px"><span>${String(h).padStart(2, "0")}:00</span></div>`);
      }
      const cols = keys.map((k) => {
        const blocks = [
          ...printDaySplit(k).timed.map((t) => ({ top: (() => { const [hh, mm] = t.dueTime.split(":").map(Number); return (hh * 60 + (mm || 0)) / 60; })(), dur: 1, title: t.title, done: t.completed, ev: false })),
          ...calEventsOn(k).filter((e) => !e.allDay && e.time).map((e) => ({ top: (() => { const [hh, mm] = e.time.split(":").map(Number); return (hh * 60 + (mm || 0)) / 60; })(), dur: 1, title: e.title, done: false, ev: true })),
        ].filter((b) => b.top >= h0 && b.top < h1)
          .map((b) => `<div class="prp-tlb${b.ev ? " ev" : ""}${b.done ? " done" : ""}" style="top:${((b.top - h0) * PR_HOUR + 1).toFixed(1)}px;height:${(PR_HOUR - 2).toFixed(1)}px">${esc(b.title)}</div>`).join("");
        return `<div class="prp-wkcol" style="height:${((h1 - h0) * PR_HOUR).toFixed(1)}px">${blocks}</div>`;
      }).join("");
      pages.push(`<div class="prp prp-wk">${head}${allRow}
        <div class="prp-tl"><div class="prp-tlbody" style="height:${((h1 - h0) * PR_HOUR).toFixed(1)}px">
          ${lines.join("")}<div class="prp-wkcols">${cols}</div>
        </div></div></div>`);
    }
    return pages;
  }

  
  function printMonthPages(date) {
    const detail = !!PRINT_OPTS.calDetail;
    const cur = new Date(`${date}T00:00:00`);
    const y = cur.getFullYear(), m = cur.getMonth();
    const start = (new Date(y, m, 1).getDay() + 6) % 7;
    const dim = new Date(y, m + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < start; i++) cells.push(null);
    for (let d = 1; d <= dim; d++) cells.push(d);
    while (cells.length % 7) cells.push(null);
    const rows = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
    const byDay = (d) => st.tasks.filter((t) => !t.deleted && t.due === S.dateKey(new Date(y, m, d)));
    const evText = (t) => (detail ? `${t.dueTime ? t.dueTime + " " : ""}${t.title}` : t.title);
    const evMax = detail ? 12 : 6;
    return [`<div class="prp prp-cal">
      <div class="prp-caltitle">${y}年${m + 1}月</div>
      <div class="prp-dows">${["一", "二", "三", "四", "五", "六", "日"].map((d) => `<span>${d}</span>`).join("")}</div>
      ${rows.map((r) => `<div class="prp-week">${r.map((d) => `<div class="prp-cell">${d ? `<div class="prp-dnum">${d}</div>${
        byDay(d).slice(0, evMax).map((t) => `<div class="prp-cev ${t.completed ? "done" : ""}">${esc(evText(t))}</div>`).join("")}${
        calEventsOn(S.dateKey(new Date(y, m, d))).slice(0, 2).map((e) => `<div class="prp-cev ev">${esc(e.title)}</div>`).join("")}` : ""}</div>`).join("")}</div>`).join("")}
    </div>`];
  }

  
  /* SearchCategory：Task / Tag / List / Filter / CalendarEvent */
  const SR_CATS = [
    ["task", "任务"], ["tag", "标签"], ["list", "清单"], ["filter", "过滤器"], ["event", "日历事件"],
  ];
  
  const SR_DATES = [
    ["all", "所有日期"], ["thisWeek", "本周"], ["nextWeek", "下周"], ["lastWeek", "上周"],
    ["thisMonth", "本月"], ["lastMonth", "上月"], ["custom", "自定义"],
  ];
  
  const SR_PRIOS = [[2, "高"], [1, "中"], [3, "低"], [0, "无"]];

  function srSpan(key) {
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const dow = (now.getDay() + 6) % 7;
    const mon = new Date(now); mon.setDate(now.getDate() - dow);
    const add = (d, n) => { const x = new Date(d); x.setDate(d.getDate() + n); return x; };
    if (key === "thisWeek") return [mon, add(mon, 6)];
    if (key === "nextWeek") return [add(mon, 7), add(mon, 13)];
    if (key === "lastWeek") return [add(mon, -7), add(mon, -1)];
    if (key === "thisMonth") return [new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 0)];
    if (key === "lastMonth") return [new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth(), 0)];
    return null;
  }
  function srDay(d) {
    const t = new Date(); t.setHours(0, 0, 0, 0);
    const x = new Date(d); x.setHours(0, 0, 0, 0);
    return Math.round((x - t) / 86400000);
  }
  function srD(d) {
    const x = new Date(d);
    return (x.getMonth() + 1) + "/" + x.getDate();
  }

  function openSearch() {
    if ($(".search-overlay")) return;
    
    const F = { listIds: [], tags: [], date: "all", start: "", end: "", prios: [] };
    const su = { cat: null, q: "", exp: {}, limit: 20 };
    const wrap = document.createElement("div");
    wrap.className = "search-overlay";
    wrap.innerHTML = `
      <div class="search-panel">
        <div class="search-input-row">
          ${icon("Ic.BatchEdit.Search", 20)}
          <input class="search-input" placeholder="搜索" autocomplete="off" spellcheck="false" />
          <button class="search-clear" data-sclear title="清除">${icon("Ic.Schedule.Abandon", 15)}</button>
          <button class="search-close" data-sclose title="关闭">${icon("Ic.Common.Close", 14)}</button>
        </div>
        <div class="search-sub" data-ssub></div>
        <div class="search-body" data-sbody></div>
      </div>`;
    document.body.appendChild(wrap);
    const input = wrap.querySelector(".search-input");
    const sub = wrap.querySelector("[data-ssub]");
    const body = wrap.querySelector("[data-sbody]");

    const listName = (id) => (S.listById(id) || {}).name || "";
    const allTags = () => [...new Set(st.tasks.filter((t) => !t.deleted).flatMap((t) => t.tags || []))];
    const hist = () => (st.settings.searchHistory || []).filter(Boolean).slice(0, 5);
    const pushHist = (k) => {
      if (!k) return;
      const r = hist().filter((x) => x !== k);
      r.unshift(k);
      st.settings.searchHistory = r.slice(0, 5);
      S.save();
    };

    
    const hitF = (o) => {
      if (F.listIds.length && !F.listIds.includes(o.listId)) return false;
      if (F.tags.length && !(o.tags || []).some((x) => F.tags.includes(x))) return false;
      if (F.prios.length && !F.prios.includes(o.priority || 0)) return false;
      let sp = null;
      if (F.date === "custom") {
        if (F.start && F.end) sp = [new Date(F.start + "T00:00:00"), new Date(F.end + "T00:00:00")];
      } else sp = srSpan(F.date);
      if (sp) {
        if (!o.due) return false;
        const d = new Date(o.due + "T00:00:00");
        if (d < sp[0] || d > sp[1]) return false;
      }
      return true;
    };
    const hitQ = (t, kw) => !kw ||
      String(t.title || "").toLowerCase().includes(kw) ||
      String(t.note || "").toLowerCase().includes(kw) ||
      String(t.noteHtml || "").replace(/<[^>]+>/g, " ").toLowerCase().includes(kw) ||
      (t.tags || []).some((x) => x.toLowerCase().includes(kw)) ||
      listName(t.listId).toLowerCase().includes(kw);

    /* 胶囊显示值 */
    const capVal = (k) => {
      if (k === "list") return { l: "清单", has: F.listIds.length > 0,
        v: F.listIds.length === 1 ? listName(F.listIds[0]) : F.listIds.length + " 个清单" };
      if (k === "tag") return { l: "标签", has: F.tags.length > 0,
        v: F.tags.length === 1 ? F.tags[0] : F.tags.length + " 个标签" };
      if (k === "prio") return { l: "优先级", has: F.prios.length > 0,
        v: F.prios.map((p) => (SR_PRIOS.find((x) => x[0] === p) || [0, "无"])[1]).join("、") };
      /* 日期 */
      if (F.date === "all") return { l: "日期", has: false, v: "" };
      if (F.date === "custom") return { l: "日期", has: true, v: F.start && F.end ? `${srD(F.start + "T00:00:00")} - ${srD(F.end + "T00:00:00")}` : "自定义" };
      const sp = srSpan(F.date);
      const t = (SR_DATES.find((x) => x[0] === F.date) || [0, ""])[1];
      return { l: "日期", has: true, v: sp ? `${t} (${srD(sp[0])} - ${srD(sp[1])})` : t };
    };

    const subHtml = () => {
      if (!su.cat) return `<div class="search-cats">${SR_CATS.map(([k, t]) =>
        `<button class="search-cat" data-scat="${k}">${t}</button>`).join("")}</div>`;
      const caps = [];
      if (su.cat === "task" || su.cat === "event") caps.push("list");
      if (su.cat === "task") caps.push("tag");
      if (su.cat === "task" || su.cat === "event") caps.push("date");
      if (su.cat === "task") caps.push("prio");
      if (!caps.length) return `<div class="search-caps empty"></div>`;
      return `<div class="search-caps">${caps.map((k) => {
        const c = capVal(k);
        return c.has
          ? `<button class="sf-cap act" data-scap="${k}"><span class="sf-v">${esc(c.v)}</span><i class="sf-x" data-sfx="${k}">${icon("Ic.Common.Close", 12)}</i></button>`
          : `<button class="sf-cap" data-scap="${k}"><span class="sf-l">${c.l}</span>${icon("Ic.Common.DownArrow", 12)}</button>`;
      }).join("")}</div>`;
    };

    /* ---------- 结果 ---------- */
    const taskRow = (t, kw) => {
      const l = S.listById(t.listId) || { color: "#4772FA", name: "" };
      let note = "";
      if (kw && String(t.noteHtml || t.note || "").toLowerCase().includes(kw)) {
        const plain = String(t.noteHtml || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || String(t.note || "");
        note = `<div class="sr-task-n">${esc(plain.slice(0, 120))}</div>`;
      }
      return `<div class="sr-task" data-srtask="${t.id}">
        <i class="sr-hov"></i>
        <button class="check${t.completed ? " on" : ""}" data-srcheck="${t.id}">${svgCheck(9)}</button>
        <span class="sr-task-t${t.completed ? " done" : ""}">${esc(t.title)}</span>
        <span class="sr-task-l">${esc(l.name)}</span>
        <span class="sr-task-d${t.due && !t.completed && srDay(t.due + "T00:00:00") < 0 ? " late" : ""}">${t.due ? esc(S.dueLabel(t.due, t.dueTime)) : ""}</span>
        ${note}
      </div>`;
    };
    const prjRow = (attr, key, label, sub, emoji, ic) => `<div class="sr-prj" data-${attr}="${esc(key)}">
      <i class="sr-hov"></i>
      <span class="sr-prj-i">${emoji ? `<b>${esc(emoji)}</b>` : icon(ic, 20)}</span>
      <span class="sr-prj-t">${esc(label)}</span>
      <span class="sr-prj-n">${esc(sub || "")}</span>
    </div>`;
    const moreRow = (k) => `<div class="sr-more" data-srmore="${k}">查看更多</div>`;
    const emptyHtml = () => `<div class="sr-empty">
      <div class="art">🔍</div>
      <div class="t">没有找到你想要的</div>
      <div class="d">试试换个关键词</div></div>`;

    const resHtml = (kw, cat) => {
      const out = [];
      let sep = false;
      const section = (title, rows) => {
        if (!rows.length) return;
        if (sep) out.push(`<div class="sr-split"></div>`);
        if (title) out.push(`<div class="sr-sec">${title}</div>`);
        out.push(rows.join(""));
        sep = true;
      };
      /* 任务（AddTaskModels 在最前；分类搜索时不再加区块标题） */
      if (!cat || cat === "task") {
        const rows0 = st.tasks.filter((t) => !t.deleted && hitF(t) && hitQ(t, kw));
        const all = !!cat;
        const lim = all ? su.limit : 5;
        const rows = rows0.slice(0, lim).map((t) => taskRow(t, kw));
        if (rows0.length > lim) rows.push(moreRow("task"));
        section(all ? "" : "任务", rows);
      }
      /* 日历事件 */
      if (!cat || cat === "event") {
        const ev = (st.events || []).filter((e) => !kw || String(e.title || "").toLowerCase().includes(kw));
        const rows = ev.slice(0, cat ? 50 : 5).map((e) => prjRow("sevent", e.id,
          e.title || "", e.start ? String(e.start).slice(0, 10) : "", "", "Ic.Calendar.Event"));
        if (!cat && ev.length > 5) rows.push(moreRow("event"));
        section(cat ? "" : "日历事件", rows);
      }
      /* 标签 / 清单 / 过滤器（AddModels：区块标题 + 最多 5 条 + 查看更多） */
      if (!cat || cat === "tag") {
        const tags = allTags().filter((x) => !kw || x.toLowerCase().includes(kw));
        const lim = su.exp.tag ? tags.length : 5;
        const rows = tags.slice(0, lim).map((x) => prjRow("stag", x, x,
          st.tasks.filter((t) => !t.deleted && (t.tags || []).includes(x)).length + " 个任务", "", "Ic.ProjectList.Tag"));
        if (!su.exp.tag && tags.length > 5) rows.push(moreRow("tag"));
        section("标签", rows);
      }
      if (!cat || cat === "list") {
        const ls = visibleLists().filter((l) => !kw || l.name.toLowerCase().includes(kw));
        const lim = su.exp.list ? ls.length : 5;
        const rows = ls.slice(0, lim).map((l) => prjRow("slist", l.id, l.name,
          st.tasks.filter((t) => !t.deleted && t.listId === l.id).length + " 个任务", l.emoji || "", "Ic.ProjectList.List"));
        if (!su.exp.list && ls.length > 5) rows.push(moreRow("list"));
        section("清单", rows);
      }
      if (!cat || cat === "filter") {
        const fs = (st.filters || []).filter((f) => !kw || f.name.toLowerCase().includes(kw));
        const lim = su.exp.filter ? fs.length : 5;
        const rows = fs.slice(0, lim).map((f) => prjRow("sfilterid", f.id, f.name, "过滤器", f.emoji || "", "Ic.ProjectList.SearchTemplate"));
        if (!su.exp.filter && fs.length > 5) rows.push(moreRow("filter"));
        section("过滤器", rows);
      }
      if (!out.length) return emptyHtml();
      return `<div class="sr-res">${out.join("")}</div>`;
    };

    const histHtml = () => {
      const h = hist();
      if (!h.length) return `<div class="sr-empty"><div class="art">🔍</div><div class="t">输入关键词即可搜索</div></div>`;
      return `<div class="sr-hist">
        ${h.map((x) => `<div class="sr-hist-row" data-srh="${esc(x)}">${icon("Ic.BatchEdit.Search", 20)}<span>${esc(x)}</span></div>`).join("")}
        <div class="sr-hist-clear" data-srhclear>清除历史记录</div></div>`;
    };

    const paint = () => {
      const q = input.value.trim();
      su.q = q.toLowerCase();
      wrap.classList.toggle("has-q", !!q);
      const clr = wrap.querySelector("[data-sclear]");
      if (clr) clr.style.display = q ? "" : "none";
      sub.innerHTML = subHtml();
      body.innerHTML = (su.cat || q) ? resHtml(su.q, su.cat) : histHtml();
      bindSub();
      bindBody();
    };

    /* ---------- 弹层：多选（清单 / 标签 / 优先级，ConditionEditDialog 240 宽 + 确定/取消 28 高） ---------- */
    const openPick = (anchor, kind) => {
      const items = kind === "list"
        ? visibleLists().map((l) => ({ k: l.id, t: l.name, c: l.color }))
        : kind === "tag"
          ? allTags().map((x) => ({ k: x, t: x }))
          : SR_PRIOS.map(([v, t]) => ({ k: v, t, p: v }));
      const sel = new Set(kind === "list" ? F.listIds : kind === "tag" ? F.tags : F.prios);
      const allText = kind === "list" ? "所有清单" : kind === "tag" ? "所有标签" : "所有优先级";
      const p = popover(anchor, `<div class="sr-pick">
        <div class="sr-pick-all" data-spall><span>${allText}</span>${sel.size ? "" : icon("Ic.Common.Completed", 12)}</div>
        <div class="sr-pick-line"></div>
        <div class="sr-pick-list">${items.map((it) => `<div class="sr-pick-i" data-spi="${esc(it.k)}">
          ${it.c ? `<i class="sr-pick-dot" style="background:${it.c}"></i>` : ""}
          ${it.p != null ? `<b class="sr-pick-flag">${svgFlag(13)}</b>` : ""}
          <span>${esc(it.t)}</span>${sel.has(it.k) ? icon("Ic.Common.Completed", 12) : ""}</div>`).join("")}</div>
        <div class="sr-pick-line"></div>
        <div class="sr-pick-foot"><button class="sr-ok" data-spok>确定</button><button class="sr-no" data-spno>取消</button></div>
      </div>`, { cls: "srpick" });
      p.addEventListener("click", (e) => {
        const all = e.target.closest("[data-spall]");
        if (all) { sel.clear(); redraw(); return; }
        const it = e.target.closest("[data-spi]");
        if (it) {
          const raw = it.dataset.spi;
          const k = kind === "prio" ? Number(raw) : raw;
          if (sel.has(k)) sel.delete(k); else sel.add(k);
          redraw();
          return;
        }
        if (e.target.closest("[data-spok]")) {
          const arr = [...sel];
          if (kind === "list") F.listIds = arr;
          else if (kind === "tag") F.tags = arr;
          else F.prios = arr;
          closePopover(); paint();
          return;
        }
        if (e.target.closest("[data-spno]")) closePopover();
      });
      const redraw = () => {
        p.querySelector("[data-spall]").innerHTML = `<span>${allText}</span>${sel.size ? "" : icon("Ic.Common.Completed", 12)}`;
        p.querySelector(".sr-pick-list").innerHTML = items.map((it) => `<div class="sr-pick-i" data-spi="${esc(it.k)}">
          ${it.c ? `<i class="sr-pick-dot" style="background:${it.c}"></i>` : ""}
          ${it.p != null ? `<b class="sr-pick-flag">${svgFlag(13)}</b>` : ""}
          <span>${esc(it.t)}</span>${sel.has(it.k) ? icon("Ic.Common.Completed", 12) : ""}</div>`).join("");
      };
    };

    /* ---------- 弹层：日期（UpDownSelectListView 行 32 + 自定义时间段 250 宽） ---------- */
    const openDate = (anchor) => {
      const p = popover(anchor, `<div class="sr-date">${SR_DATES.map(([k, t]) =>
        `<div class="sr-date-i${F.date === k ? " on" : ""}" data-sd="${k}"><span>${t}</span>${F.date === k ? icon("Ic.Common.Completed", 12) : ""}</div>`).join("")}</div>`,
        { cls: "srdpick" });
      p.addEventListener("click", (e) => {
        const it = e.target.closest("[data-sd]");
        if (!it) return;
        const k = it.dataset.sd;
        if (k !== "custom") {
          F.date = k; F.start = ""; F.end = "";
          closePopover(); paint();
          return;
        }
        p.innerHTML = `<div class="sr-span">
          <div class="sr-span-r"><span>从</span><input type="date" class="sr-span-i" data-sds value="${esc(F.start)}" /></div>
          <div class="sr-span-r"><span>至</span><input type="date" class="sr-span-i" data-sde value="${esc(F.end)}" /></div>
          <div class="sr-span-f"><button class="sr-ok" data-sdsok>确定</button><button class="sr-no" data-sdsno>取消</button></div>
        </div>`;
      });
      p.addEventListener("click", (e) => {
        if (e.target.closest("[data-sdsno]")) { closePopover(); return; }
        if (!e.target.closest("[data-sdsok]")) return;
        const s = p.querySelector("[data-sds]").value;
        const t2 = p.querySelector("[data-sde]").value;
        if (!s || !t2) return toast("请选择起止日期");
        F.date = "custom"; F.start = s; F.end = t2;
        closePopover(); paint();
      });
    };

    /* ---------- 绑定 ---------- */
    const bindSub = () => {
      wrap.querySelectorAll("[data-scat]").forEach((b) => b.onclick = () => {
        su.cat = b.dataset.scat;
        su.limit = 20;
        paint();
      });
      wrap.querySelectorAll("[data-scap]").forEach((b) => b.onclick = (e) => {
        const k = b.dataset.scap;
        if (e.target.closest("[data-sfx]")) {
          if (k === "list") F.listIds = [];
          else if (k === "tag") F.tags = [];
          else if (k === "prio") F.prios = [];
          else { F.date = "all"; F.start = ""; F.end = ""; }
          paint();
          return;
        }
        if (k === "date") openDate(b);
        else openPick(b, k);
      });
    };

    const bindBody = () => {
      body.querySelectorAll("[data-srtask]").forEach((n) => n.onclick = (e) => {
        if (e.target.closest("[data-srcheck]")) return;
        openDetail(n.dataset.srtask);
        close();
      });
      body.querySelectorAll("[data-srcheck]").forEach((n) => n.onclick = (e) => {
        e.stopPropagation();
        completeTask(n.dataset.srcheck, null);
        paint();
      });
      body.querySelectorAll("[data-stag]").forEach((n) => n.onclick = () => {
        st.ui.tag = n.dataset.stag; navigate("tag"); close();
      });
      body.querySelectorAll("[data-slist]").forEach((n) => n.onclick = () => {
        st.ui.listId = n.dataset.slist; navigate("list"); close();
      });
      body.querySelectorAll("[data-sfilterid]").forEach((n) => n.onclick = () => {
        st.ui.filterId = n.dataset.sfilterid; navigate("filter"); close();
      });
      body.querySelectorAll("[data-srmore]").forEach((n) => n.onclick = () => {
        const k = n.dataset.srmore;
        if (!su.cat) { su.cat = k; su.limit = 20; }
        else su.exp[k] = true;
        paint();
      });
      body.querySelectorAll("[data-srh]").forEach((n) => n.onclick = () => {
        input.value = n.dataset.srh;
        paint();
        input.focus();
      });
      const hc = body.querySelector("[data-srhclear]");
      if (hc) hc.onclick = () => { st.settings.searchHistory = []; S.save(); paint(); };
    };

    /* ---------- 键盘（↑↓ 选择 / Enter 打开 / Esc 关闭；初始无选中，同 _selectedIndex = -1） ---------- */
    let idx = -1;
    const close = () => {
      const q = input.value.trim();
      if (q) pushHist(q);
      wrap.classList.add("closing");
      setTimeout(() => wrap.remove(), 110);
    };
    input.addEventListener("input", () => { idx = -1; paint(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); return close(); }
      if (e.key === "Enter") {
        const it = idx >= 0 ? body.querySelectorAll(".sr-task, .sr-prj")[idx] : null;
        if (it) it.click();
        return;
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const items = [...body.querySelectorAll(".sr-task, .sr-prj")];
      if (!items.length) return;
      items.forEach((n) => n.classList.remove("on"));
      idx = (idx + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items[idx].classList.add("on");
      items[idx].scrollIntoView({ block: "nearest" });
    });
    wrap.querySelector("[data-sclear]").onclick = () => { input.value = ""; paint(); input.focus(); };
    wrap.querySelector("[data-sclose]").onclick = () => close();
    wrap.addEventListener("mousedown", (e) => { if (e.target === wrap) close(); });
    paint();
    setTimeout(() => input.focus(), 30);
  }

  /* ------------------------------ 弹层 ------------------------------ */
  let activePop = null;
  function closePopover() {
    if (activePop) { activePop.remove(); activePop = null; }
    document.removeEventListener("mousedown", onDocDown, true);
    /* 弹层若曾为压在模态框之上而提层，收起时恢复（.modal-root 默认 z-index 200 < .modal-overlay 400） */
    const mr = $("#modalRoot");
    if (mr) mr.classList.remove("over");
  }
  function onDocDown(e) {
    if (activePop && !activePop.contains(e.target)) closePopover();
  }
  /* 模态框内打开的弹层需要盖过 .modal-overlay（400），故给 .modal-root 加 over 提层 */
  function popLayer(anchor) {
    const mr = $("#modalRoot");
    const host = anchor && anchor.closest && (anchor.closest(".modal-overlay") || anchor.closest(".search-overlay"));
    if (mr) mr.classList.toggle("over", !!host);
  }
  function popover(anchor, html, opts = {}) {
    closePopover();
    const p = document.createElement("div");
    p.className = "popover " + (opts.cls || "");
    p.innerHTML = html;
    // 含 CustomMenuList 条目的弹层套用其容器外观（圆角 12 / 条目高 36 / 内边距 4）
    if (p.querySelector(".mi")) p.classList.add("cmenu");
    $("#modalRoot").appendChild(p);
    const pw = p.offsetWidth, ph = p.offsetHeight;
    let left, top;
    if (opts.at) {
      left = opts.at.x; top = opts.at.y;
      if (top + ph > window.innerHeight - 8) top = Math.max(8, opts.at.y - ph);
    } else {
      const r = anchor.getBoundingClientRect();
      left = opts.alignRight ? r.right - pw : r.left;
      top = r.bottom + 6;
      if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 6);
    }
    left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
    p.style.left = left + "px";
    p.style.top = top + "px";
    activePop = p;
    popLayer(anchor);
    setTimeout(() => document.addEventListener("mousedown", onDocDown, true), 0);
    return p;
  }

  function openModal(html, opts = {}) {
    const wrap = document.createElement("div");
    wrap.className = "modal-overlay";
    wrap.innerHTML = `<div class="modal ${opts.cls || ""}">
      ${opts.title ? `<div class="modal-head"><b>${esc(opts.title)}</b><button class="icon-btn" data-modal-close>${svgClose(14)}</button></div>` : ""}
      <div class="modal-body">${html}</div>
      ${opts.footer ? `<div class="modal-foot">${opts.footer}</div>` : ""}
    </div>`;
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.addEventListener("mousedown", (e) => { if (e.target === wrap) close(); });
    wrap.querySelectorAll("[data-modal-close]").forEach((b) => b.onclick = close);
    return { el: wrap, close, body: wrap.querySelector(".modal-body"), foot: wrap.querySelector(".modal-foot") };
  }

  /* CustomerDialog：标题 + 说明 + 主/次按钮 */
  function confirmDialog(title, msg, okText, onOk, cancelText) {
    const m = openModal(`<div class="cd-msg">${esc(msg)}</div>`, {
      cls: "cd-modal", title,
      footer: `<button class="btn-ghost" data-cdcancel>${esc(cancelText || "取消")}</button><button class="btn-primary" data-cdok>${esc(okText || "确定")}</button>`,
    });
    m.foot.querySelector("[data-cdcancel]").onclick = () => m.close();
    m.foot.querySelector("[data-cdok]").onclick = () => { m.close(); if (onOk) onOk(); };
    return m;
  }

  
  
  
  const STICKY_W = 254, STICKY_H = 228, STICKY_COLLAPSED = 42;
  /* CubicEase EaseOut = cubic-bezier(0.215, 0.61, 0.355, 1) */
  const CUBIC_OUT = "cubic-bezier(0.215,0.61,0.355,1)";
  function closeStickyTask(id) {
    const el = document.querySelector(`.sticky-task[data-sticky="${id}"]`);
    if (el) el.remove();
  }
  function openStickyTask(id) {
    const t = st.tasks.find((x) => x.id === id);
    if (!t || document.querySelector(`.sticky-task[data-sticky="${id}"]`)) return;
    const el = document.createElement("div");
    el.className = "sticky-task";
    el.dataset.sticky = id;
    /* 位置与折叠态按任务记忆（TaskStickyWindow.UpdateLocationCache → SaveSticky） */
    st.ui.stickyPos = st.ui.stickyPos || {};
    const saved = st.ui.stickyPos[id] || {};
    const left = saved.left != null ? saved.left : Math.max(12, window.innerWidth - STICKY_W - 40);
    const top = saved.top != null ? saved.top : Math.max(12, window.innerHeight - STICKY_H - 80);
    const fullH = saved.h || STICKY_H;
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.setProperty("--stk-h", `${fullH}px`);
    /* config/stickynoteconfig：默认颜色 / 不透明度 / 字体大小 */
    const sk = st.settings.sticky || {};
    const bg = t.stickyColor || sk.color || "#FFF2AA";
    el.style.background = bg;
    el.style.setProperty("--stk-top", stickyTop(bg));
    if (STICKY_DARK.includes(bg)) el.classList.add("dark");
    el.style.opacity = String(Math.max(0.2, Math.min(1, (sk.opacity == null ? 100 : sk.opacity) / 100)));
    el.style.setProperty("--stk-fs", `${sk.fontSize || 13}px`);
    const status = t.abandoned ? -1 : t.completed ? 1 : 0;
    el.innerHTML = `
      <div class="stk-bg"></div>
      <div class="stk-topbg" data-stkdrag></div>
      <div class="stk-titlegrid" data-stkdrag>
        ${status ? `<span class="stk-status">${icon(status < 0 ? "Ic.TaskType.Abandon" : "Ic.TaskType.Completed", 14)}</span>` : ""}
        <div class="stk-ctitle">${esc(t.title || "无标题")}</div>
      </div>
      <div class="stk-tools">
        <button class="stk-ico" data-stktheme title="切换主题">
          <svg viewBox="0 0 24 24" width="12" height="12"><path fill="currentColor" d="M17.46 19.89q.6-.61.6-1.47v-5.25l.23-.04q.68-.14.98-.44l1.62-1.61q.6-.61.6-1.47t-.6-1.46L16.85 4.12q-.6-.61-1.46-.61-.86 0-1.47.61-.47.48-.84.66-.44.21-1.08.21-1.06 0-1.92-.87-.61-.61-1.47-.61-.86 0-1.46.61L3.12 8.15q-.61.61-.61 1.47t.61 1.46l1.61 1.61q.3.31.99.44l.22.05v5.25q0 .85.6 1.46.61.6 1.47.6h7.99q.85 0 1.46-.6M4.17 9.2 8.2 5.17q.17-.17.41-.17t.41.17q1.3 1.3 2.98 1.3.99 0 1.74-.36.59-.29 1.24-.94.17-.17.41-.17t.41.17l4.04 4.04q.17.17.17.41t-.17.41l-1.58 1.57-.06.02q-.11.04-.28.07l-.76.13q-.25.04-.42.24-.16.2-.16.45v5.92q0 .24-.17.41-.18.17-.41.17H8.01q-.24 0-.41-.17-.17-.17-.17-.41V12.5q0-.25-.17-.45t-.42-.24l-.76-.13q-.17-.03-.27-.07l-.07-.02-1.57-1.57q-.17-.17-.17-.41t.17-.41"/></svg>
        </button>
        <button class="stk-ico" data-stkpin title="取消置顶">
          <svg viewBox="0 0 24 24" width="12" height="12"><path fill="currentColor" d="M11.99 23.5q-.16 0-.27-.11l-.31-.31q-.24-.24-.24-.58v-6.7l.01-.08H4.81q-.33 0-.54-.24-.22-.24-.18-.56.15-1.33.74-2.54.58-1.18 1.52-2.1l.33-.31q.36-.32.36-.76V4.33q0-1.06.76-1.82.74-.74 1.78-.76h4.86q1.07 0 1.82.75.76.75.76 1.82v4.9q0 .45.35.76 1.08.95 1.75 2.21.69 1.3.85 2.75.04.34-.21.58-.21.21-.51.21h-.05l-6.3.01v6.78q0 .34-.24.58l-.31.31q-.11.11-.26.11M8.7 9.65V5.19l.01-.87q0-.4.28-.68.26-.26.62-.28h4.74q.4 0 .67.28.28.28.28.68v5.32q0 .82.64 1.33 1.57 1.24 2.1 3.04l.03.1H5.95l.03-.1q.43-1.45 1.57-2.58.26-.26.52-.46.65-.5.65-1.33"/></svg>
        </button>
        <button class="stk-ico" data-stkclose title="关闭">
          <svg viewBox="0 0 24 24" width="12" height="12"><path fill="currentColor" d="M13.2 12l5.55 5.54a.85.85 0 1 1-1.2 1.21L12 13.2l-5.54 5.55a.85.85 0 1 1-1.21-1.2L10.8 12 5.25 6.46A.85.85 0 1 1 6.46 5.25L12 10.8l5.54-5.55a.85.85 0 1 1 1.21 1.21z"/></svg>
        </button>
      </div>
      <div class="stk-detail">
        <div class="stk-head" data-stkdrag>
          <button class="stk-check ${t.completed ? "on" : ""}" data-stkdone title="完成">${t.completed ? svgCheck(10) : ""}</button>
          <div class="stk-title">${esc(t.title || "无标题")}</div>
        </div>
        <div class="stk-note" data-stknote>${t.note ? esc(t.note).replace(/\n/g, "<br>") : `<span class="stk-empty">暂无备注</span>`}</div>
      </div>
      <div class="stk-foot">
        <button class="stk-date" data-stkdate>${esc(t.due ? `${t.due.slice(5).replace("-", "/")} ${t.dueTime || ""}`.trim() : "今天")}</button>
        ${t.repeatRule ? `<span class="stk-rep">↻</span>` : ""}
        <button class="stk-more" data-stkmore>···</button>
      </div>`;
    document.body.appendChild(el);
    if (saved.collapsed) setStickyCollapsed(el, true, false);

    
    let drag = null, lastUp = 0, moved = false;
    el.addEventListener("pointerdown", (e) => {
      if (!e.target.closest("[data-stkdrag]") || e.target.closest("button")) return;
      const r = el.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      moved = false;
      el.setPointerCapture(e.pointerId);
      el.classList.add("dragging");
    });
    el.addEventListener("pointermove", (e) => {
      if (!drag) return;
      moved = true;
      el.style.left = `${Math.max(0, Math.min(window.innerWidth - STICKY_W, e.clientX - drag.dx))}px`;
      el.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, e.clientY - drag.dy))}px`;
    });
    el.addEventListener("pointerup", (e) => {
      if (!drag) return;
      drag = null;
      el.classList.remove("dragging");
      const r = el.getBoundingClientRect();
      const rec = st.ui.stickyPos[id] = st.ui.stickyPos[id] || {};
      rec.left = Math.round(r.left); rec.top = Math.round(r.top); rec.h = el.offsetHeight;
      S.save();
      if (moved || !e.target.closest("[data-stkdrag]")) return;
      const now = Date.now();
      if (now - lastUp <= 300) { toggleStickyCollapsed(el, id); lastUp = 0; }
      else lastUp = now;
    });

    /* ---- 悬停显示右上 3 按钮与底栏更多（ShowOptionStory / HideOptionStory） ----
       ShowOptionStory: MoreIcon、TopGrid 各 0.12s，BeginTime 0.3s → 1
       HideOptionStory: 各 0.12s → 0；TopBackground.Opacity 与 DatePanel.Opacity 跟随它们 */
    el.addEventListener("pointerenter", () => el.classList.add("hover"));
    el.addEventListener("pointerleave", () => el.classList.remove("hover"));

    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-stkclose]")) { S.updateTask(id, { pinned: false }); closeStickyTask(id); render(); return; }
      if (e.target.closest("[data-stkpin]")) { S.updateTask(id, { pinned: false }); closeStickyTask(id); render(); return; }
      if (e.target.closest("[data-stktheme]")) { openStickyTheme(el.querySelector("[data-stktheme]"), id); return; }
      if (e.target.closest("[data-stkdone]")) {
        S.setDone(id, !t.completed);
        closeStickyTask(id);
        if (!t.completed) setTimeout(() => openStickyTask(id), 900);
        render();
        return;
      }
      if (e.target.closest("[data-stkdate]")) { openDatePicker(el.querySelector("[data-stkdate]"), id); return; }
      if (e.target.closest("[data-stknote]") || e.target.closest(".stk-note")) { closeStickyTask(id); openDetail(id); return; }
      if (e.target.closest("[data-stkmore]")) openStickyMore(el.querySelector("[data-stkmore]"), id);
    });
  }

  function setStickyCollapsed(el, on, animate) {
    const dur = animate === false ? 0 : 300;
    el.style.transition = animate === false ? "none" : `height ${dur}ms ${CUBIC_OUT}`;
    el.classList.toggle("collapsed", on);
    el.style.height = on ? `${STICKY_COLLAPSED}px` : `var(--stk-h, ${STICKY_H}px)`;
    if (animate === false) { void el.offsetHeight; el.style.transition = ""; }
  }
  function toggleStickyCollapsed(el, id) {
    const on = !el.classList.contains("collapsed");
    if (on) {
      setStickyCollapsed(el, true, true);
      el.classList.remove("show-title");
      setTimeout(() => { if (el.classList.contains("collapsed")) el.classList.add("show-title"); }, 180);
    } else {
      el.classList.add("show-title");
      setStickyCollapsed(el, false, true);
      setTimeout(() => { if (!el.classList.contains("collapsed")) el.classList.remove("show-title"); }, 120);
    }
    st.ui.stickyPos = st.ui.stickyPos || {};
    (st.ui.stickyPos[id] = st.ui.stickyPos[id] || {}).collapsed = on;
    S.save();
  }
  
  const NOTIF_TABS = ["通知", "动态"];
  const NOTIF_EMPTY = [
    ["暂无通知", "在这里能收到来自共享清单的消息和系统通知"],
    ["暂无动态", "在这里能看到你和共享成员的清单动态"],
  ];
  function openNotificationPanel(anchor) {
    if (!anchor) return;
    if (st.ui.notifTab == null) st.ui.notifTab = 0;
    const p = popover(anchor, `
      <div class="notif-panel">
        <div class="notif-head">
          <div class="gt" role="tablist">
            <div class="gt-pill"></div>
            ${NOTIF_TABS.map((t, i) => `<button class="gt-t ${i === st.ui.notifTab ? "on" : ""}" data-ntab="${i}">${t}</button>`).join("")}
          </div>
          <span class="notif-dot" hidden></span>
        </div>
        <div class="notif-body">
          ${NOTIF_EMPTY.map(([t, c], i) => `<div class="notif-page ${i === st.ui.notifTab ? "on" : ""}" data-npage="${i}">
            <div class="empty-view">
              <div class="ev-art">${i === 0 ? "🔔" : "📋"}</div>
              <div class="ev-title">${t}</div>
              <div class="ev-text">${c}</div>
            </div>
          </div>`).join("")}
        </div>
      </div>`, { cls: "notif" });
    
    const ar = anchor.getBoundingClientRect();
    p.style.left = `${Math.round(ar.right + 8)}px`;
    p.style.top = `${Math.round(Math.max(8, Math.min(ar.top, window.innerHeight - 520)))}px`;
    const pill = p.querySelector(".gt-pill");
    const tabs = [...p.querySelectorAll("[data-ntab]")];
    const pages = [...p.querySelectorAll("[data-npage]")];
    const place = (animate) => {
      const cur = tabs[st.ui.notifTab] || tabs[0];
      if (!cur) return;
      if (!animate) pill.style.transition = "none";
      pill.style.width = `${cur.offsetWidth}px`;
      pill.style.transform = `translateX(${cur.offsetLeft - 2}px)`;
      if (!animate) { void pill.offsetWidth; pill.style.transition = ""; }
    };
    place(false);
    const sync = () => {
      tabs.forEach((b, i) => b.classList.toggle("on", i === st.ui.notifTab));
      pages.forEach((pg, i) => pg.classList.toggle("on", i === st.ui.notifTab));
      place(true);
    };
    tabs.forEach((b) => b.onclick = () => {
      st.ui.notifTab = +b.dataset.ntab;
      S.save();
      sync();
    });
    return p;
  }

  
  function openStickyTheme(anchorEl, id) {
    const t = st.tasks.find((x) => x.id === id);
    if (!t) return;
    const cur = t.stickyColor || (st.settings.sticky || {}).color || "#FFF2AA";
    const p = popover(anchorEl, `<div class="stkcolors-wrap">
      ${STICKY_COLORS.map((c, i) => `<button class="stk-col ${c === cur ? "on" : ""}" data-stkc="${c}"
        style="--stk-col:${c};--stk-bd:${STICKY_TOPS[i]}">${c === cur ? `<i>${svgCheck(12)}</i>` : ""}</button>`).join("")}
    </div>`, { cls: "stkcolors" });
    p.querySelectorAll("[data-stkc]").forEach((b) => b.onclick = () => {
      const c = b.dataset.stkc;
      const el = document.querySelector(`.sticky-task[data-sticky="${id}"]`);
      S.updateTask(id, { stickyColor: c });
      if (el) {
        el.style.background = c;
        el.style.setProperty("--stk-top", stickyTop(c));
        el.classList.toggle("dark", STICKY_DARK.includes(c));
      }
      closePopover();
    });
  }
  function openStickyMore(anchorEl, id) {
    const p = popover(anchorEl, `<div class="menu">
      <button class="mi" data-stkm="open">打开详情</button>
      <button class="mi" data-stkm="date">设置日期</button>
      <button class="mi" data-stkm="unpin">取消置顶</button>
    </div>`, { cls: "stickymore", alignRight: true });
    p.querySelectorAll("[data-stkm]").forEach((b) => b.onclick = () => {
      const k = b.dataset.stkm;
      closePopover();
      if (k === "open") { closeStickyTask(id); openDetail(id); }
      if (k === "date") openDatePicker(anchorEl, id);
      if (k === "unpin") { S.updateTask(id, { pinned: false }); closeStickyTask(id); render(); }
    });
  }

  const PRIO_FLAGS = [
    { p: 2, c: "#E13E39", n: "高优先级" },
    { p: 1, c: "#FAA80C", n: "中优先级" },
    { p: 3, c: "#4772FA", n: "低优先级" },
    { p: 0, c: "#19191966", n: "无优先级" },
  ];
  const DELAY_ITEM_DEF = [
    ["15m", "推迟 15 分钟", 15],
    ["30m", "推迟 30 分钟", 30],
    ["1h", "推迟 1 小时", 60],
    ["2h", "推迟 2 小时", 120],
    ["1d", "推迟 1 天", 1440],
    ["1w", "推迟 1 周", 10080],
    ["custom", "自定义", 0],
  ];
  function openTaskOperations(id, at) {
    const t = st.tasks.find((x) => x.id === id);
    if (!t) return;
    const moveRows = st.lists.filter((l) => !isArchived(l.id)).map((l) =>
      `<button class="mi" data-topmove="${l.id}"><span class="dot" style="background:${l.color || "#4772FA"}"></span>${esc(l.name)}</button>`).join("");
    const tagRows = st.tags.length ? st.tags.map((g) => {
      const on = (t.tags || []).includes(g.name);
      return `<button class="mi ${on ? "on" : ""}" data-toptag="${esc(g.name)}">${esc((g.name || "").trim())}<span class="k">${on ? "✓" : ""}</span></button>`;
    }).join("") : `<div class="mi none">暂无标签</div>`;
    const html = `
      <div class="mi tonly" data-top="date"><span>日期</span><span class="k">${esc(t.due ? S.dueLabel(t.due, t.dueTime) : "今天")}</span></div>
      <div class="mi has-sub" data-top="delay"><span>推迟</span><span class="mi-arrow"></span><div class="submenu">
        ${DELAY_ITEM_DEF.map(([v, label]) => `<button class="mi" data-topdelay="${v}">${label}</button>`).join("")}
      </div></div>
      <div class="mi tprio"><span>优先级</span><span class="tflags">
        ${PRIO_FLAGS.map((f) => `<button class="tflag ${((t.priority || 0) === f.p) ? "on" : ""}" data-topprio="${f.p}" title="${f.n}" style="color:${f.c}">${icon("Ic.TaskOM.Priority", 14)}</button>`).join("")}
      </span></div>
      <div class="msep"></div>
      <button class="mi" data-top="sub">添加子任务</button>
      <button class="mi" data-top="pin">${t.pinned ? "取消置顶" : "置顶"}</button>
      ${t.completed ? `<button class="mi" data-top="restart">重新开始</button>` : `<button class="mi" data-top="abandon">放弃</button>`}
      <div class="mi has-sub"><span>移动到</span><span class="mi-arrow"></span><div class="submenu">${moveRows}</div></div>
      <div class="mi has-sub"><span>标签</span><span class="mi-arrow"></span><div class="submenu">${tagRows}</div></div>
      <button class="mi" data-top="focus">开始专注</button>
      <button class="mi" data-top="dup">创建副本</button>
      <button class="mi" data-top="link">复制链接</button>
      <div class="msep"></div>
      <button class="mi danger" data-top="delete">删除</button>`;
    const p = popover(null, html, { cls: "taskops", at });

    p.addEventListener("click", (ev) => {
      const pr = ev.target.closest("[data-topprio]");
      if (pr) { S.updateTask(id, { priority: +pr.dataset.topprio }); closePopover(); render(); return; }
      const mv = ev.target.closest("[data-topmove]");
      if (mv) { S.updateTask(id, { listId: mv.dataset.topmove }); closePopover(); render(); return; }
      const tg = ev.target.closest("[data-toptag]");
      if (tg) {
        const name = tg.dataset.toptag;
        const has = (t.tags || []).includes(name);
        S.updateTask(id, { tags: has ? t.tags.filter((x) => x !== name) : [...(t.tags || []), name] });
        tg.classList.toggle("on", !has);
        tg.querySelector(".k").textContent = has ? "" : "✓";
        render();
        return;
      }
      /* 推迟子项要先于 [data-top] 判定：其祖先「推迟」行本身带 data-top="delay" */
      const dl = ev.target.closest("[data-topdelay]");
      if (dl) {
        const v = dl.dataset.topdelay;
        if (v === "custom") {
          /* EscPopup Placement=Right / HorizontalOffset=6 / VerticalOffset=-8（相对日期面板） */
          const row = p.querySelector('[data-top="delay"]');
          const pr = p.getBoundingClientRect(), rr = row.getBoundingClientRect();
          openAdvanceOrDelay({ x: pr.right + 6, y: rr.top - 8 }, id);
          return;
        }
        const def = DELAY_ITEM_DEF.find((d) => d[0] === v);
        if (!def) return;
        S.delayTask(id, def[2]);
        closePopover(); render();
        toast(def[2] > 0 ? "已推迟" : "已提前");
        return;
      }
      const b = ev.target.closest("[data-top]");
      if (!b) return;
      const k = b.dataset.top;
      if (k === "date") { openDatePicker(p, id); return; }
      if (k === "sub") {
        closePopover(); openDetail(id);
        setTimeout(() => { const i = document.querySelector("[data-subadd] input"); if (i) i.focus(); }, 60);
        return;
      }
      if (k === "pin") {
        const on = !t.pinned;
        S.updateTask(id, { pinned: on });
        closePopover(); render();
        if (on) openStickyTask(id); else closeStickyTask(id);
        return;
      }
      if (k === "abandon") { S.updateTask(id, { abandoned: true }); closePopover(); render(); toast("已移入「已放弃」"); return; }
      if (k === "restart") { S.updateTask(id, { abandoned: false, completed: false }); closePopover(); render(); return; }
      if (k === "focus") { closePopover(); openTaskPomoSet(id, { x: at.x + 193, y: at.y - 12 }); return; }
      if (k === "dup") {
        const c = S.addTask({ ...JSON.parse(JSON.stringify(t)), id: undefined, title: (t.title || "未命名任务") + " 副本", order: -Date.now() / 1e6, completed: false, doneAt: null });
        closePopover(); render(); toast(`已创建「${c.title}」`);
        return;
      }
      if (k === "link") {
        const url = `${location.origin}${location.pathname}?task=${id}`;
        (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(
          () => flash("任务链接已复制"), () => flash(url));
        closePopover();
        return;
      }
      if (k === "delete") {
        const idx = st.tasks.findIndex((x) => x.id === id);
        const removed = S.removeTask(id);
        closePopover(); render();
        toast("任务已删除", {
          label: "撤销",
          fn: () => { if (removed) { st.tasks.splice(Math.max(0, idx), 0, removed); S.save(); render(); } },
        });
      }
    });
  }

  
  function openAdvanceOrDelay(at, id) {
    const TYPE_NAMES = ["推迟", "提前"];        // Delay / Advance
    const UNIT_NAMES = ["分钟", "小时", "天", "周"]; // UpMinute / UpHour / PublicUpDay / Week
    const CAPS = [59, 23, 30, 8];
    let ti = 0, ui = 2, num = 1;
    const p = popover(null, `<div class="adp">
      <button class="adp-sel adp-type" data-adpsel="type"><span data-adptxt="type">推迟</span>${icon("Ic.Common.DownArrow", 12)}</button>
      <div class="adp-numrow">
        <input class="adp-num" type="text" value="1" inputmode="numeric" />
        <button class="adp-sel adp-unit" data-adpsel="unit"><span data-adptxt="unit">天</span>${icon("Ic.Common.DownArrow", 12)}</button>
      </div>
      <div class="adp-desc"></div>
      <div class="adp-btns">
        <button class="adp-save" data-adpsave>保存</button>
        <button class="adp-cancel" data-adpcancel>取消</button>
      </div>
    </div>`, { cls: "adpop", at });
    const numIn = p.querySelector(".adp-num");
    const desc = p.querySelector(".adp-desc");
    const paint = () => { desc.textContent = `将选定任务${TYPE_NAMES[ti]} ${num} ${UNIT_NAMES[ui]}`; };
    paint();

    const openList = (kind) => {
      p.querySelectorAll(".adp-list").forEach((n) => n.remove());
      p.querySelectorAll(".adp-sel").forEach((n) => n.classList.remove("open"));
      const host = p.querySelector(`[data-adpsel="${kind}"]`);
      host.classList.add("open");
      const items = kind === "type" ? TYPE_NAMES : UNIT_NAMES;
      const cur = kind === "type" ? ti : ui;
      const box = document.createElement("div");
      box.className = "adp-list";
      box.dataset.kind = kind;
      box.style.left = host.offsetLeft + "px";
      box.style.top = host.offsetTop + host.offsetHeight + 3 + "px";
      box.style.width = host.offsetWidth + "px";
      box.innerHTML = items.map((n, i) => `<button class="adp-li ${i === cur ? "on" : ""}" data-adpli="${i}">
        <span>${n}</span><span class="adp-chk">${i === cur ? icon("Ic.Common.Completed", 14) : ""}</span></button>`).join("");
      p.appendChild(box);
      box.querySelectorAll("[data-adpli]").forEach((b) => b.onclick = (ev) => {
        ev.stopPropagation();
        const i = +b.dataset.adpli;
        if (kind === "type") { ti = i; p.querySelector('[data-adptxt="type"]').textContent = TYPE_NAMES[i]; }
        else {
          ui = i;
          p.querySelector('[data-adptxt="unit"]').textContent = UNIT_NAMES[i];
          if (num > CAPS[ui]) { num = CAPS[ui]; numIn.value = String(num); }
        }
        box.remove(); paint();
        p.querySelectorAll(".adp-sel").forEach((n) => n.classList.remove("open"));
      });
    };
    p.querySelectorAll("[data-adpsel]").forEach((b) => b.onclick = (ev) => {
      ev.stopPropagation();
      const cur = p.querySelector(".adp-list");
      if (cur && cur.dataset.kind === b.dataset.adpsel) {
        cur.remove(); b.classList.remove("open");
        return;
      }
      openList(b.dataset.adpsel);
    });
    p.addEventListener("mousedown", (ev) => {
      if (!ev.target.closest(".adp-list") && !ev.target.closest("[data-adpsel]")) {
        p.querySelectorAll(".adp-list").forEach((n) => n.remove());
        p.querySelectorAll(".adp-sel").forEach((n) => n.classList.remove("open"));
      }
    });

    numIn.addEventListener("input", () => {
      const raw = numIn.value.replace(/[^\d]/g, "");
      if (raw === "") { numIn.value = ""; return; }  // 空文本不解析，描述保持上一次
      num = parseInt(raw, 10);
      if (!num) num = 1;
      if (num > CAPS[ui]) num = CAPS[ui];
      numIn.value = String(num);
      paint();
    });
    numIn.addEventListener("blur", () => {
      if (!numIn.value.trim()) { num = 1; numIn.value = "1"; paint(); }
    });
    p.querySelector("[data-adpsave]").onclick = () => {
      const mins = num * (ui === 0 ? 1 : ui === 1 ? 60 : ui === 2 ? 1440 : 10080);
      const signed = (ti === 0 ? 1 : -1) * mins;
      S.delayTask(id, signed);
      closePopover(); render();
      toast(signed > 0 ? "已推迟" : "已提前");   // TaskPostponed / TaskAdvanced
    };
    p.querySelector("[data-adpcancel]").onclick = () => closePopover();
    setTimeout(() => { numIn.focus(); numIn.select(); }, 40);
  }

  /* ------------------------------ 日期与提醒弹窗 ------------------------------ */
  
  const SDD_QUICK = [
    { tag: "today", ic: "Ic.TaskOM.Today", tip: "今天" },
    { tag: "tomorrow", ic: "Ic.TaskOM.Tomorrow", tip: "明天" },
    { tag: "nextweek", ic: "Ic.TaskOM.NextWeek", tip: "下周" },
    { tag: "nextmonth", ic: "Ic.TaskOM.TodayEvening", tip: "下个月" },
    { tag: "skip", ic: "Ic.TaskOM.SkipThisCircle", tip: "跳过本次重复" },
  ];
  
  const SDD_REPEATS = [
    { k: "none", n: "不重复" },
    { k: "daily", n: "每天" },
    { k: "weekday", n: "每个工作日" },
    { k: "weekly", n: "每周" },
    { k: "monthly", n: "每月" },
    { k: "yearly", n: "每年" },
    { k: "lunarMonthly", n: "农历每月", sep: true },
    { k: "lunarYearly", n: "农历每年" },
    { k: "officialWorkdays", n: "法定工作日", sep: true },
    { k: "weekend", n: "每周末" },
    { k: "officialHolidays", n: "法定节假日" },
  ];
  /* 当前规则对应到菜单项 key（内置旗标与农历要映射回具体项，不能只看 freq） */
  function repeatMenuKey(r) {
    if (!r) return "none";
    if (r.officialHolidays) return "officialHolidays";
    if (r.skipHoliday && r.skipWeekend) return "officialWorkdays";
    if (r.freq === "weekly" && (r.weekdays || []).length === 2 &&
      r.weekdays.includes(0) && r.weekdays.includes(6)) return "weekend";
    if (r.lunar) return r.freq === "yearly" ? "lunarYearly" : "lunarMonthly";
    if (r.skipHoliday && r.freq === "daily") return "custom";
    return r.freq;
  }

  function openSetDateDialog(anchor, opts = {}) {
    const taskId = opts.taskId || null;
    const t = taskId ? st.tasks.find((x) => x.id === taskId) : null;
    const draft = {
      due: t ? t.due || null : opts.due || null,
      dueTime: t ? t.dueTime || null : opts.dueTime || null,
      remindOffset: t ? (t.remindOffset == null ? null : t.remindOffset) : null,
      repeatRule: t ? t.repeatRule || null : null,
      tz: t ? t.timeZone || null : null,
    };
    
    let cursor = new Date((draft.due || S.today()) + "T00:00:00");
    const hasTask = new Set(st.tasks.filter((x) => x.due && !x.completed && !isArchived(x.listId)).map((x) => x.due));
    const DOW = ["一", "二", "三", "四", "五", "六", "日"];
    const remindText = () => {
      if (draft.remindOffset == null) return "";
      const o = REMIND_OPTS.find((x) => x.v === draft.remindOffset);
      return o ? o.label : `提前 ${draft.remindOffset} 分钟`;
    };
    const repeatText = () => (draft.repeatRule ? S.repeatLabel(draft.repeatRule) : "");

    const cells = () => {
      const y = cursor.getFullYear(), m = cursor.getMonth();
      const startDow = (new Date(y, m, 1).getDay() + 6) % 7;   // 周一为一周之首（WeekStartFromType）
      const list = [];
      for (let i = 0; i < 42; i++) {
        const d = new Date(y, m, 1 - startDow + i);
        const key = S.dateKey(d);
        list.push({
          key, n: d.getDate(), cur: d.getMonth() === m,
          today: key === S.today(), on: key === draft.due, dot: hasTask.has(key),
        });
      }
      return list;
    };

    const paint = () => {
      const y = cursor.getFullYear(), m = cursor.getMonth();
      const skip = !!draft.repeatRule;   // SkipGrid 只在重复任务出现
      return `
      <div class="sdd-card">
        <div class="sdd-switch"><div class="sdd-seg">
          <span class="sdd-seg-i on">日期</span><span class="sdd-seg-i">时长</span>
        </div></div>
        <div class="sdd-quick" style="grid-template-columns:repeat(${skip ? 5 : 4},1fr)">
          ${SDD_QUICK.filter((q) => q.tag !== "skip" || skip).map((q) =>
            `<button class="sdd-q" data-sddq="${q.tag}" title="${q.tip}">${icon(q.ic, 26)}</button>`).join("")}
        </div>
        <div class="sdd-cal">
          <div class="sdd-top">
            <span class="sdd-month">${y}年${m + 1}月</span>
            <span class="sdd-nav">
              <button data-sddnav="-1" title="上一月">${icon("Ic.Common.LeftArrow", 12)}</button>
              <button data-sddnow title="回到今天"><i></i></button>
              <button data-sddnav="1" title="下一月">${icon("Ic.Common.RightArrow", 12)}</button>
            </span>
          </div>
          <div class="sdd-dow">${DOW.map((d) => `<span>${d}</span>`).join("")}</div>
          <div class="sdd-days">
            ${cells().map((c) => `<div class="sdd-day${c.on ? " on" : ""}${c.today ? " td" : ""}${c.cur ? "" : " other"}" data-sddday="${c.key}">
              <i class="sdd-cir"></i><b>${c.n}</b>${c.dot && !c.on ? `<i class="sdd-dot"></i>` : ""}
            </div>`).join("")}
          </div>
        </div>
        <div class="sdd-r" data-sddtime>
          <span class="sdd-ic${draft.dueTime ? " on" : ""}">${icon("Ic.TaskDetail.Time", 18)}</span>
          <span class="sdd-lb${draft.dueTime ? " off" : ""}">时间</span>
          <span class="sdd-val">${draft.dueTime ? esc(draft.dueTime) : ""}</span>
          <span class="sdd-tail">${icon("Ic.Common.DownArrow", 14)}</span>
        </div>
        <div class="sdd-r" data-sddremind>
          <span class="sdd-ic${draft.remindOffset != null ? " on" : ""}">${icon("Ic.TaskDetail.Remind", 18)}</span>
          <span class="sdd-lb${draft.remindOffset != null ? " off" : ""}">提醒</span>
          <span class="sdd-val">${esc(remindText())}</span>
          <span class="sdd-tail ${draft.remindOffset != null ? "clr" : ""}" ${draft.remindOffset != null ? "data-sddclrremind" : ""}>${icon(draft.remindOffset != null ? "Ic.Common.Close" : "Ic.Common.DownArrow", 14)}</span>
        </div>
        ${opts.showRepeat === false ? "" : `<div class="sdd-r" data-sddrepeat>
          <span class="sdd-ic${draft.repeatRule ? " on" : ""}">${icon("Ic.TaskList.Repeat", 18)}</span>
          <span class="sdd-lb${draft.repeatRule ? " off" : ""}">重复</span>
          <span class="sdd-val">${esc(repeatText())}</span>
          <span class="sdd-tail">${icon("Ic.Common.DownArrow", 14)}</span>
        </div>`}
        <div class="sdd-foot">
          <button class="sdd-save" data-sddsave>确定</button>
          <button class="sdd-cancel" data-sddclear>清除</button>
        </div>
        <div class="sdd-menu" hidden></div>
      </div>`;
    };

    /* 保存：写回任务 或 交给调用方（快速添加，此时不重绘主视图以免输入框失焦） */
    const commit = (patch) => {
      const next = { ...draft, ...patch };
      closePopover();
      if (opts.onSave) { opts.onSave(next); return; }
      if (taskId) {
        S.updateTask(taskId, {
          due: next.due, dueTime: next.dueTime, isAllDay: !next.dueTime,
          remindOffset: next.remindOffset, repeatRule: next.repeatRule,
          timeZone: next.dueTime ? next.tz || null : null,
        });
      }
      render();
    };

    const p = popover(anchor, paint(), { cls: "sdd", alignRight: opts.alignRight });

    const openMenu = (row, items) => {
      const menu = p.querySelector(".sdd-menu");
      if (!menu || !row) return;
      if (!menu.hidden && menu.dataset.for === items.key) { menu.hidden = true; return; }
      menu.dataset.for = items.key;
      menu.innerHTML = items.rows;
      menu.hidden = false;
      const card = p.querySelector(".sdd-card");
      menu.style.top = row.offsetTop + row.offsetHeight + "px";
      menu.style.left = Math.min(row.offsetLeft + 8, card.clientWidth - menu.offsetWidth - 8) + "px";
    };

    p.addEventListener("click", (ev) => {
      const q = ev.target.closest("[data-sddq]");
      if (q) {
        const tag = q.dataset.sddq;
        if (tag === "skip") {
          const from = draft.due || S.today();
          const nxt = S.nextDueSkipping(from, draft.repeatRule);
          const rule = { ...draft.repeatRule, exDates: [...new Set([...(draft.repeatRule.exDates || []), from])].slice(-120) };
          commit({ due: nxt || from, repeatRule: rule });
          return;
        }
        const now = new Date();
        let due = S.today();
        if (tag === "tomorrow") due = S.addDays(S.today(), 1);
        else if (tag === "nextweek") due = S.addDays(S.today(), 7);
        else if (tag === "nextmonth") { const d = new Date(now); d.setMonth(d.getMonth() + 1); due = S.dateKey(d); }
        commit({ due });
        return;
      }
      const nav = ev.target.closest("[data-sddnav]");
      if (nav) { cursor = new Date(cursor.getFullYear(), cursor.getMonth() + (+nav.dataset.sddnav), 1); p.innerHTML = paint(); return; }
      if (ev.target.closest("[data-sddnow]")) { cursor = new Date(); p.innerHTML = paint(); return; }
      const day = ev.target.closest("[data-sddday]");
      if (day) { commit({ due: day.dataset.sddday }); return; }
      if (ev.target.closest("[data-sddsave]")) { commit({}); return; }
      if (ev.target.closest("[data-sddclear]")) { commit({ due: null, dueTime: null, remindOffset: null }); return; }
      if (ev.target.closest("[data-sddclrremind]")) { draft.remindOffset = null; p.innerHTML = paint(); return; }

      const timeRow = ev.target.closest("[data-sddtime]");
      if (timeRow) {
        openSelectTimeDrop(timeRow, {
          value: draft.dueTime || null,
          tz: draft.tz || null,
          onPick: (v) => { draft.dueTime = v; p.innerHTML = paint(); },
          onTz: (m) => { draft.tz = m.id; },
        });
        return;
      }
      const remindRow = ev.target.closest("[data-sddremind]");
      if (remindRow) {
        openMenu(remindRow, {
          key: "remind",
          rows: REMIND_OPTS.map((o) => `<button class="pitem" data-sddrem="${o.v}">${o.label}${draft.remindOffset === o.v ? `<span class="k">✓</span>` : ""}</button>`).join(""),
        });
        return;
      }
      const repeatRow = ev.target.closest("[data-sddrepeat]");
      if (repeatRow) {
        openMenu(repeatRow, {
          key: "repeat",
          rows: SDD_REPEATS.map((o) => `${o.sep ? `<div class="psep"></div>` : ""}<button class="pitem" data-sddrep="${o.k}">${o.n}<span class="k">${repeatMenuKey(draft.repeatRule) === o.k ? "✓" : ""}</span></button>`).join("")
            + `<div class="psep"></div><button class="pitem" data-sddrep="custom">自定义…<span class="k">${
              draft.repeatRule && (draft.repeatRule.monthDays || draft.repeatRule.monthMode || draft.repeatRule.weekOrd)
                ? "✓" : ""}</span></button>`,
        });
        return;
      }

      const rm = ev.target.closest("[data-sddrem]");
      if (rm) { draft.remindOffset = +rm.dataset.sddrem; p.innerHTML = paint(); return; }
      const rp = ev.target.closest("[data-sddrep]");
      if (rp) {
        const k = rp.dataset.sddrep;
        /* 自定义重复：把弹层内容换成 CustomRepeatDialog（242 宽面板），确定/取消后回到日期弹窗 */
        if (k === "custom") {
          const restore = () => {
            p.classList.remove("cr-open");
            p.innerHTML = paint();
            /* 宽度从 252 回到 260，重新贴边 */
            const pw = p.offsetWidth, ph = p.offsetHeight;
            p.style.left = Math.max(8, Math.min(parseFloat(p.style.left) || 0, window.innerWidth - pw - 8)) + "px";
            p.style.top = Math.max(8, Math.min(parseFloat(p.style.top) || 0, window.innerHeight - ph - 8)) + "px";
          };
          openCustomRepeatPanel(p, {
            due: draft.due || S.today(),
            rule: draft.repeatRule,
            onSave: (rule) => { draft.repeatRule = rule; restore(); },
            onCancel: restore,
          });
          return;
        }
        if (k === "none") draft.repeatRule = null;
        else {
          const d = new Date((draft.due || S.today()) + "T00:00:00");
          const base = { interval: 1, endType: "never", endCount: 0, endDate: null, count: 0 };
          let rule;
          
          if (k === "officialWorkdays") rule = { ...base, freq: "daily", skipHoliday: true, skipWeekend: true };
          else if (k === "officialHolidays") rule = { ...base, freq: "daily", officialHolidays: true };
          else if (k === "weekend") rule = { ...base, freq: "weekly", weekdays: [0, 6] };
          /* 农历每月/每年：起算日换算成农历月日（LUNAR:FREQ=…;BYMONTH=农历月;BYMONTHDAY=农历日） */
          else if (k === "lunarMonthly" || k === "lunarYearly") {
            const l = window.Lunar ? window.Lunar.solar2lunar(d) : null;
            const ld = l ? l.d : d.getDate();
            const lm = l ? l.m : d.getMonth() + 1;
            rule = k === "lunarYearly"
              ? { ...base, freq: "yearly", lunar: true, monthMode: "day", months: [lm], monthDays: [ld] }
              : { ...base, freq: "monthly", lunar: true, monthMode: "day", monthDays: [ld] };
          } else {
            rule = {
              ...base, freq: k,
              weekdays: k === "weekly" ? [d.getDay()] : [],
              /* 月/年默认「按日期」：BYMONTHDAY = 起算日 / BYMONTH = 起算月 */
              monthMode: k === "monthly" || k === "yearly" ? "day" : undefined,
              monthDays: k === "monthly" || k === "yearly" ? [d.getDate()] : undefined,
              months: k === "yearly" ? [d.getMonth() + 1] : undefined,
              monthDay: k === "monthly" ? d.getDate() : undefined,
            };
          }
          draft.repeatRule = rule;
          draft.repeatRule.flag = S.rruleOf(rule);
        }
        p.innerHTML = paint();
      }
    });
  }

  /* 旧调用点（清单行 / 详情 / 便签 / 快速添加之外的入口）统一走新弹窗 */
  function openDatePicker(anchor, taskId) {
    openSetDateDialog(anchor, { taskId });
  }

  
  const TZ_CITY_CN = {
    "Asia/Shanghai": "北京，重庆，香港特别行政区，乌鲁木齐",
    "Asia/Urumqi": "乌鲁木齐", "Asia/Hong_Kong": "香港", "Asia/Macau": "澳门",
    "Asia/Taipei": "台北", "Asia/Tokyo": "大阪，东京，札幌", "Asia/Seoul": "首尔",
    "Asia/Singapore": "新加坡", "Asia/Bangkok": "曼谷，河内，雅加达",
    "Europe/London": "伦敦", "Europe/Paris": "巴黎，马德里", "Europe/Berlin": "柏林，罗马",
    "Europe/Moscow": "莫斯科", "America/New_York": "纽约", "America/Chicago": "芝加哥",
    "America/Denver": "丹佛", "America/Los_Angeles": "洛杉矶", "America/Sao_Paulo": "圣保罗",
    "Australia/Sydney": "悉尼，墨尔本", "Pacific/Auckland": "奥克兰", "UTC": "协调世界时",
  };
  /* 显示名按 Windows 习惯拼「(UTC+08:00) 城市」；偏移用 Intl 现算，避免内置时区表 */
  function tzOffsetLabel(id) {
    try {
      const p = new Intl.DateTimeFormat("en-US", { timeZone: id, timeZoneName: "longOffset" })
        .formatToParts(new Date()).find((x) => x.type === "timeZoneName");
      const v = (p ? p.value : "GMT").replace("GMT", "");
      return `UTC${v}`;
    } catch (e) { return "UTC"; }
  }
  let TZ_MODELS = null;
  function tzModels() {
    if (TZ_MODELS) return TZ_MODELS;
    let ids = [];
    try {
      ids = (Intl.supportedValuesOf && Intl.supportedValuesOf("timeZone")) || [];
    } catch (e) { ids = []; }
    if (!ids.length) ids = ["Asia/Shanghai", "Asia/Tokyo", "Europe/London", "America/New_York", "UTC"];
    TZ_MODELS = ids.map((id) => {
      const city = TZ_CITY_CN[id] || id.split("/").pop().replace(/_/g, " ");
      return { id, label: `(${tzOffsetLabel(id)}) ${city}` };
    }).sort((a, b) => a.label.localeCompare(b.label, "zh-Hans-CN"));
    return TZ_MODELS;
  }
  const tzLocalId = () => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai"; } catch (e) { return "Asia/Shanghai"; }
  };
  function tzById(id) { return tzModels().find((m) => m.id === id) || tzModels().find((m) => m.id === tzLocalId()) || null; }

  
  function openTimeZonePicker(host, anchor, current, onPick) {
    const old = host.querySelector(".tzp");
    if (old) { old.remove(); return; }
    const p = document.createElement("div");
    p.className = "tzp";
    p.innerHTML = `<div class="tzp-search">
        <span class="tzp-sico">${icon("Ic.Search.Note", 14)}</span>
        <input class="tzp-input" data-tzq placeholder="搜索" autocomplete="off" spellcheck="false" />
        <button class="tzp-clr" data-tzclr hidden>${icon("Ic.Common.Close", 12)}</button>
      </div>
      <div class="tzp-line"></div>
      <div class="tzp-list" data-tzlist></div>`;
    host.appendChild(p);
    const r = anchor.getBoundingClientRect(), hr = host.getBoundingClientRect();
    p.style.width = "266px";
    let left = r.left - hr.left - 4;
    left = Math.max(4, Math.min(left, hr.width - 270));
    let top = r.bottom - hr.top - 2;
    if (hr.top + top + p.offsetHeight > window.innerHeight - 8) {
      top = Math.max(4, r.top - hr.top - p.offsetHeight - 2);
    }
    p.style.left = `${left}px`;
    p.style.top = `${top}px`;

    const listEl = p.querySelector("[data-tzlist]");
    const input = p.querySelector("[data-tzq]");
    const clr = p.querySelector("[data-tzclr]");
    const recent = (st.settings.recentTz || []).slice(0, 4);

    /* GetDisplayModels：本地 → 选中 → 最近（最多 4 条）→ 分隔 → 其余 */
    const ordered = () => {
      const all = tzModels().slice();
      const head = [];
      const take = (id) => {
        const i = all.findIndex((m) => m.id === id);
        if (i >= 0) head.push(all.splice(i, 1)[0]);
      };
      take(tzLocalId());
      if (current) take(current);
      for (const id of recent) if (head.length < 4) take(id);
      return { head, rest: all };
    };
    const tzRow = (m) => `<button class="tzp-row${current === m.id ? " on" : ""}" data-tz="${m.id}" title="${esc(m.label)}">
        <span>${esc(m.label)}</span>${current === m.id ? `<i class="tzp-tick">${icon("Ic.Common.Completed", 12)}</i>` : ""}</button>`;
    const paintList = () => {
      const q = input.value.trim().toLowerCase();
      clr.hidden = !q;
      if (q) {
        listEl.innerHTML = tzModels().filter((m) => m.label.toLowerCase().includes(q)).map(tzRow).join("")
          || `<div class="tzp-empty">没有匹配的时区</div>`;
      } else {
        const { head, rest } = ordered();
        listEl.innerHTML = head.map(tzRow).join("")
          + (head.length ? `<div class="tzp-split"></div>` : "") + rest.map(tzRow).join("");
      }
      listEl.querySelectorAll("[data-tz]").forEach((b) => b.onclick = () => {
        const m = tzById(b.dataset.tz);
        p.remove();
        onPick(m);
      });
      const on = listEl.querySelector(".tzp-row.on");
      if (on) listEl.scrollTop = Math.max(0, on.offsetTop - 60);
    };
    input.oninput = paintList;
    clr.onclick = () => { input.value = ""; paintList(); input.focus(); };
    paintList();
    setTimeout(() => {
      input.focus();
      const off = (ev) => {
        if (!p.contains(ev.target) && !anchor.contains(ev.target)) {
          p.remove(); document.removeEventListener("mousedown", off, true);
        }
      };
      document.addEventListener("mousedown", off, true);
    }, 0);
    return p;
  }

  function openSelectTimeDrop(anchor, opts = {}) {
    closePopover();
    const p = document.createElement("div");
    const tzOn = !!st.settings.enableTimeZone;
    p.className = "popover tsd";
    p.innerHTML = `<div class="tsd-list" data-tsdlist></div>
      ${tzOn ? `<div class="tsd-tzbox"><button class="tzs" data-tsdtz>
        <span class="tzs-txt${opts.tz ? "" : " ph"}">${esc(opts.tz ? (tzById(opts.tz) || {}).label || "" : "选择时区")}</span>
        <span class="tzs-arrow">${icon("Ic.Common.DownArrow", 12)}</span>
      </button></div>` : ""}`;
    $("#modalRoot").appendChild(p);
    p.style.width = "266px";
    const r = anchor.getBoundingClientRect();
    let left = Math.min(r.left - 5, window.innerWidth - 274);
    let top = r.bottom - 8;
    if (top + p.offsetHeight > window.innerHeight - 8) top = Math.max(8, r.top - p.offsetHeight + 8);
    p.style.left = `${Math.max(8, left)}px`;
    p.style.top = `${top}px`;
    activePop = p;
    popLayer(anchor);

    /* 48 项：00:00 起每 30 分钟；选中项打勾，打开时滚到选中项 */
    const list = p.querySelector("[data-tsdlist]");
    const rows = [];
    for (let i = 0; i < 48; i++) {
      const h = Math.floor(i / 2), m = i % 2 ? "30" : "00";
      rows.push(`${String(h).padStart(2, "0")}:${m}`);
    }
    list.innerHTML = rows.map((v) => `<button class="tsd-row${opts.value === v ? " on" : ""}" data-tsdt="${v}">
      <span class="tsd-t">${v}</span><span class="tsd-span"></span>
      <i class="tsd-ck">${opts.value === v ? icon("Ic.Common.Completed", 12) : ""}</i></button>`).join("");
    list.querySelectorAll("[data-tsdt]").forEach((b) => b.onclick = () => {
      closePopover(); opts.onPick && opts.onPick(b.dataset.tsdt);
    });
    const sel = list.querySelector(".tsd-row.on");
    if (sel) list.scrollTop = Math.max(0, sel.offsetTop - 160);
    const tzBtn = p.querySelector("[data-tsdtz]");
    if (tzBtn) tzBtn.onclick = () => openTimeZonePicker(p, tzBtn, opts.tz || null, (m) => {
      /* SaveRecent：插到队首，最多留 4 条 */
      st.settings.recentTz = [m.id, ...(st.settings.recentTz || []).filter((x) => x !== m.id)].slice(0, 4);
      S.save();
      opts.tz = m.id;
      const txt = p.querySelector(".tzs-txt");
      if (txt) { txt.textContent = m.label; txt.classList.remove("ph"); }
      opts.onTz && opts.onTz(m);
    });
    setTimeout(() => document.addEventListener("mousedown", onDocDown, true), 0);
    return p;
  }

  
  const CR_UNITS = [["day", "天"], ["week", "周"], ["month", "月"], ["year", "年"]];
  const CR_DOW = ["日", "一", "二", "三", "四", "五", "六"];
  const CR_ORD = ["第一个", "第二个", "第三个", "第四个", "第五个", "最后一个"];
  function openCustomRepeatPanel(host, opts = {}) {
    const due = opts.due || S.today();
    const d0 = new Date(due + "T00:00:00");
    const prev = opts.rule || {};
    const ui = {
      unit: prev.freq === "daily" ? "day" : prev.freq === "monthly" ? "month"
        : prev.freq === "yearly" ? "year" : "week",
      interval: prev.interval || 1,
      weekdays: (prev.weekdays || []).length ? prev.weekdays.slice() : [d0.getDay()],
      monthMode: prev.monthMode || "day",
      monthDays: (prev.monthDays || (prev.monthDay ? [prev.monthDay] : [d0.getDate()])).slice(),
      months: (prev.months || [d0.getMonth() + 1]).slice(),
      weekOrd: prev.weekOrd || 1,
      weekday: prev.weekday == null ? d0.getDay() : prev.weekday,
      workday: prev.workday || 1,
      skipHoliday: !!prev.skipHoliday,
      skipWeekend: !!prev.skipWeekend,
      yMonth: (prev.months || [d0.getMonth() + 1])[0],
    };
    const unitName = () => (CR_UNITS.find((x) => x[0] === ui.unit) || CR_UNITS[1])[1];
    const chev = icon("Ic.Common.DownArrow", 12);

    function dowCells() {
      return `<div class="cr-dows">${CR_DOW.map((n, i) =>
        `<button class="cr-dow${ui.weekdays.includes(i) ? " on" : ""}" data-crdow="${i}">${n}</button>`).join("")}</div>`;
    }
    function monthTabs() {
      const items = ui.unit === "year" ? [["day", "按日期"], ["week", "按星期"]]
        : [["day", "按日期"], ["week", "按星期"], ["workday", "按工作日"]];
      return `<div class="cr-tabs">${items.map(([k, n]) =>
        `<button class="cr-tab${ui.monthMode === k ? " on" : ""}" data-crtab="${k}">${n}</button>`).join("")}</div>`;
    }
    function dayGrid() {
      const days = ui.unit === "year" ? new Date(ui.yMonth === 12 ? 2024 : 2025, ui.yMonth, 0).getDate() : 31;
      const cells = [];
      for (let i = 1; i <= days; i++) {
        cells.push(`<button class="cr-day${ui.monthDays.includes(i) ? " on" : ""}" data-crday="${i}">${i}</button>`);
      }
      const html = `<div class="cr-days">${cells.join("")}
        <button class="cr-last${ui.monthDays.includes(-1) ? " on" : ""}" data-crday="-1">最后一天</button></div>`;
      return (ui.unit === "year" ? monthHead() : "") + html;
    }
    function monthHead() {
      return `<div class="cr-mhead"><span>${ui.yMonth} 月</span>
        <span class="cr-mnav">
          <button data-crmon="-1">${icon("Ic.Common.LeftArrow", 12)}</button>
          <button data-crmon="1">${icon("Ic.Common.RightArrow", 12)}</button>
        </span></div>`;
    }
    function combo(txt, attr, w) {
      return `<button class="cr-combo" ${attr} style="width:${w}px">${esc(txt)}<span class="cr-chev">${chev}</span></button>`;
    }
    function subHtml() {
      if (ui.unit === "day") return "";
      if (ui.unit === "week") return dowCells();
      if (ui.unit === "month") {
        if (ui.monthMode === "day") return monthTabs() + dayGrid();
        if (ui.monthMode === "workday") {
          return monthTabs() + `<div class="cr-wd">${combo(ui.workday === -1 ? "最后一个工作日" : "第一个工作日", "data-crwork", 218)}</div>`;
        }
        return monthTabs() + `<div class="cr-two"><span class="cr-twol">${combo(CR_ORD[ui.weekOrd - 1] || CR_ORD[0], "data-crord", 104)}</span>
          <span class="cr-twor">${combo("周" + CR_DOW[ui.weekday], "data-crwkd", 104)}</span></div>`;
      }
      /* year */
      const m = combo(`${ui.yMonth} 月`, "data-crmonth", 218);
      if (ui.monthMode === "day") return monthTabs() + `<div class="cr-mrow">${m}</div>` + dayGrid();
      return monthTabs() + `<div class="cr-mrow">${m}</div>
        <div class="cr-two" style="margin-top:8px">
          <span class="cr-twol">${combo(CR_ORD[ui.weekOrd - 1] || CR_ORD[0], "data-crord", 104)}</span>
          <span class="cr-twor">${combo("周" + CR_DOW[ui.weekday], "data-crwkd", 104)}</span></div>`;
    }
    function paint() {
      host.classList.add("cr-open");
      host.innerHTML = `<div class="cr">
        <div class="cr-body">
          <button class="cr-mode" data-crmode>到期重复<span class="cr-chev">${chev}</span></button>
          <div class="cr-row1">
            <div class="cr-int"><span>每</span><input class="cr-num" maxlength="3" value="${ui.interval}" /></div>
            ${combo(unitName(), "data-crunit", 104)}
          </div>
          <div class="cr-sub">${subHtml()}</div>
          <button class="cr-check" data-crholiday><i class="cr-cb${ui.skipHoliday ? " on" : ""}"></i>跳过法定节假日</button>
          <button class="cr-check" data-crweekend><i class="cr-cb${ui.skipWeekend ? " on" : ""}"></i>跳过双休日</button>
          <div class="cr-foot">
            <button class="cr-ok" data-crok>确定</button>
            <button class="cr-cancel" data-crcancel>取消</button>
          </div>
        </div>
        <div class="cr-menu" hidden></div>
      </div>`;
      clampPop();
      bind();
    }
    /* 面板宽度与日期弹窗不同（252 vs 260），切换后重新贴边 */
    function clampPop() {
      const pw = host.offsetWidth, ph = host.offsetHeight;
      const left = Math.max(8, Math.min(parseFloat(host.style.left) || 0, window.innerWidth - pw - 8));
      const top = Math.max(8, Math.min(parseFloat(host.style.top) || 0, window.innerHeight - ph - 8));
      host.style.left = left + "px";
      host.style.top = top + "px";
    }
    function repaint() {
      const menu = host.querySelector(".cr-menu");
      const num = host.querySelector(".cr-num");
      if (num) ui.interval = Math.max(1, Math.min(365, parseInt(num.value, 10) || 1));
      const keep = menu && !menu.hidden ? { attr: menu.dataset.for, scroll: 0 } : null;
      paint();
      if (keep) openMenu(host.querySelector(`[${keep.attr}]`));
    }
    function openMenu(trigger) {
      if (!trigger) return;
      const menu = host.querySelector(".cr-menu");
      const cr = host.querySelector(".cr");
      const attr = [...trigger.attributes].map((a) => a.name).find((n) => n.startsWith("data-cr"));
      if (!attr) return;
      if (!menu.hidden && menu.dataset.for === attr) { menu.hidden = true; return; }
      let items = [];
      if (attr === "data-crmode") items = [["due", "到期重复"], ["complete", "完成重复"], ["custom", "自选重复"]];
      else if (attr === "data-crunit") items = CR_UNITS.map(([k, n]) => [k, n]);
      else if (attr === "data-crwork") items = [["1", "第一个工作日"], ["-1", "最后一个工作日"]];
      else if (attr === "data-crord") items = CR_ORD.map((n, i) => [String(i + 1), n]);
      else if (attr === "data-crwkd") items = CR_DOW.map((n, i) => [String(i), "周" + n]);
      else if (attr === "data-crmonth") items = Array.from({ length: 12 }, (_, i) => [String(i + 1), `${i + 1} 月`]);
      if (!items.length) return;
      menu.dataset.for = attr;
      menu.innerHTML = items.map(([v, n]) =>
        `<button class="pitem" data-crset="${v}">${esc(n)}</button>`).join("");
      menu.hidden = false;
      const r = trigger.getBoundingClientRect(), crr = cr.getBoundingClientRect();
      menu.style.left = Math.max(0, trigger.offsetLeft + trigger.offsetParent.offsetLeft) + "px";
      menu.style.top = (r.bottom - crr.top + 2) + "px";
      menu.style.minWidth = Math.round(r.width) + "px";
      menu.querySelectorAll("[data-crset]").forEach((b) => b.onclick = (e) => {
        e.stopPropagation();
        const v = b.dataset.crset;
        menu.hidden = true;
        if (attr === "data-crunit") { ui.unit = v; if (v === "year") ui.yMonth = ui.yMonth || 1; }
        if (attr === "data-crwork") ui.workday = +v;
        if (attr === "data-crord") ui.weekOrd = +v;
        if (attr === "data-crwkd") ui.weekday = +v;
        if (attr === "data-crmonth") ui.yMonth = +v;
        repaint();
      });
    }
    function bind() {
      const cr = host.querySelector(".cr");
      cr.onclick = (e) => {
        if (!e.target.closest(".cr-menu")) {
          const m = host.querySelector(".cr-menu");
          if (m && !m.hidden) m.hidden = true;
        }
        const t = e.target.closest("[data-crmode],[data-crunit],[data-crwork],[data-crord],[data-crwkd],[data-crmonth]");
        if (t) { e.stopPropagation(); openMenu(t); return; }
        const dw = e.target.closest("[data-crdow]");
        if (dw) {
          const i = +dw.dataset.crdow;
          ui.weekdays = ui.weekdays.includes(i) ? ui.weekdays.filter((x) => x !== i) : [...ui.weekdays, i];
          if (!ui.weekdays.length) ui.weekdays = [i];
          repaint(); return;
        }
        const tb = e.target.closest("[data-crtab]");
        if (tb) { ui.monthMode = tb.dataset.crtab; repaint(); return; }
        const dy = e.target.closest("[data-crday]");
        if (dy) {
          const v = +dy.dataset.crday;
          ui.monthDays = ui.monthDays.includes(v) ? ui.monthDays.filter((x) => x !== v) : [...ui.monthDays, v];
          if (!ui.monthDays.length) ui.monthDays = [v];
          repaint(); return;
        }
        const mn = e.target.closest("[data-crmon]");
        if (mn) {
          ui.yMonth = ((ui.yMonth - 1 + +mn.dataset.crmon + 12) % 12) + 1;
          repaint(); return;
        }
        const hl = e.target.closest("[data-crholiday]");
        if (hl) { ui.skipHoliday = !ui.skipHoliday; repaint(); return; }
        const we = e.target.closest("[data-crweekend]");
        if (we) { ui.skipWeekend = !ui.skipWeekend; repaint(); return; }
        if (e.target.closest("[data-crcancel]")) { if (opts.onCancel) opts.onCancel(); return; }
        if (e.target.closest("[data-crok]")) { if (opts.onSave) opts.onSave(build()); return; }
      };
      const num = host.querySelector(".cr-num");
      if (num) {
        num.oninput = () => { ui.interval = Math.max(1, Math.min(365, parseInt(num.value, 10) || 1)); };
        num.onblur = () => { num.value = ui.interval; };
      }
    }
    /* 输出 repeatRule（保留原有到期/次数限制字段） */
    function build() {
      const freq = { day: "daily", week: "weekly", month: "monthly", year: "yearly" }[ui.unit];
      const rule = {
        ...prev, freq,
        interval: ui.interval,
        weekdays: ui.unit === "week" ? ui.weekdays.slice().sort() : [],
        endType: prev.endType || "never", endCount: prev.endCount || 0,
        endDate: prev.endDate || null, count: 0,
      };
      delete rule.monthDay;
      if (freq === "monthly" || freq === "yearly") {
        rule.monthMode = ui.monthMode;
        if (ui.monthMode === "day") {
          rule.monthDays = ui.monthDays.slice().sort((a, b) => a - b);
          rule.monthDay = rule.monthDays[0];
        } else if (ui.monthMode === "week") {
          rule.weekOrd = ui.weekOrd; rule.weekday = ui.weekday;
        } else {
          rule.workday = ui.workday;
        }
      }
      if (freq === "yearly") rule.months = [ui.yMonth];
      
      if (rule.lunar && (ui.unit === "day" || ui.unit === "week")) delete rule.lunar;
      rule.skipHoliday = ui.skipHoliday;
      rule.skipWeekend = ui.skipWeekend;
      
      rule.flag = S.rruleOf(rule);
      return rule;
    }
    paint();
    return { build };
  }

  function openPrioMenu(anchor, taskId) {
    const t = st.tasks.find((x) => x.id === taskId);
    const p = popover(anchor, `
      <div class="phead">优先级</div>
      ${[2, 1, 3, 0].map((v) => `
        <div class="pitem" data-prio="${v}">
          <span class="flag ${v === 2 ? "high" : v === 1 ? "mid" : v === 3 ? "low" : ""}" style="width:14px">${v ? svgFlag(14) : ""}</span>
          ${PRIO_LABEL[v]}<span class="k">${t.priority === v ? "✓" : ""}</span>
        </div>`).join("")}`);
    p.querySelectorAll("[data-prio]").forEach((b) => b.onclick = () => { S.updateTask(taskId, { priority: +b.dataset.prio }); closePopover(); render(); });
  }

  function openMoveListPicker(anchor, taskId) {
    const t = st.tasks.find((x) => x.id === taskId);
    if (!t) return;
    if (t.teamId) { toast("团队任务不能移动到个人清单"); return; }
    const choices = visibleLists().filter((l) => !l.teamId || Number(l.teamCanManage) === 1);
    const p = popover(anchor, `<div class="phead">移动到清单</div>` + choices.map((l) =>
      `<div class="pitem" data-setl="${l.id}"><span class="dot" style="background:${l.color}"></span>${esc(l.name)}${l.teamId ? `<span class="team-chip">${icon("Ic.Sharing.Team", 11)}团队</span>` : ""}<span class="k">${t.listId === l.id ? "✓" : ""}</span></div>`).join(""));
    p.querySelectorAll("[data-setl]").forEach((b) => b.onclick = () => {
      const target = choices.find((l) => l.id === b.dataset.setl) || {};
      S.updateTask(taskId, { listId: b.dataset.setl, teamId: target.teamId || undefined });
      closePopover(); render();
    });
  }

  
  function openTaskTagPicker(anchor, taskId) {
    const t = st.tasks.find((x) => x.id === taskId);
    const p = popover(anchor, `
      <div class="tsp-head"><input class="tsp-input" data-tq placeholder="搜索或新建标签" maxlength="64" /></div>
      <div class="tsp-list" data-tlist></div>
      <div class="psep"></div>
      <div class="pitem" data-newtag>${svgPlus(12)}新建标签</div>`, { cls: "tagpick-pop" });
    const listEl = p.querySelector("[data-tlist]");
    const input = p.querySelector("[data-tq]");
    const paint = () => {
      const q = input.value.trim().toLowerCase();
      const rows = st.tags.filter((tg) => !q || tg.name.toLowerCase().includes(q));
      listEl.innerHTML = rows.length ? rows.map((tg) => {
        const on = (t.tags || []).includes(tg.name);
        return `<div class="pitem ${on ? "on" : ""}" data-toggletag="${esc(tg.name)}">
          <span class="dot" style="background:${tg.color || "#4772FA"}"></span>${esc(tg.name)}<span class="k">${on ? "✓" : ""}</span></div>`;
      }).join("") : `<div class="tsp-none">按回车创建「${esc(input.value.trim())}」</div>`;
    };
    const toggle = (name) => {
      const tags = (t.tags || []).includes(name) ? t.tags.filter((x) => x !== name) : [...(t.tags || []), name];
      S.updateTask(taskId, { tags }); closePopover(); render();
    };
    p.addEventListener("click", (e) => {
      const it = e.target.closest("[data-toggletag]");
      if (it) toggle(it.dataset.toggletag);
    });
    input.addEventListener("input", paint);
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key !== "Enter") return;
      const v = input.value.trim();
      if (!v) return;
      const hit = st.tags.find((tg) => tg.name.toLowerCase() === v.toLowerCase());
      if (hit) { toggle(hit.name); return; }
      S.addTag(v, null, TAG_COLORS[st.tags.length % TAG_COLORS.length]);
      S.updateTask(taskId, { tags: [...new Set([...(t.tags || []), v])] });
      closePopover(); render();
    });
    p.querySelector("[data-newtag]").onclick = () => {
      closePopover();
      openTagDialog(null, {
        onSaved: (v) => S.updateTask(taskId, { tags: [...new Set([...(t.tags || []), v])] }),
      });
    };
    paint();
    setTimeout(() => input.focus(), 30);
  }

  /* ------------------------------ 提醒 / 重复编辑器 ------------------------------ */
  function openReminderMenu(anchor, taskId) {
    const t = st.tasks.find((x) => x.id === taskId);
    const p = popover(anchor, `
      <div class="phead">提醒</div>
      <div class="pitem" data-remind="none">不提醒<span class="k">${t.remindOffset == null ? "✓" : ""}</span></div>
      ${REMIND_OPTS.map((o) => `<div class="pitem" data-remind="${o.v}">${o.label}<span class="k">${t.remindOffset === o.v ? "✓" : ""}</span></div>`).join("")}
      <div class="psep"></div>
      <div class="pitem" data-remind="custom">自定义（分钟）…</div>
      <div class="pnote">${t.due ? "提醒会按任务日期时间触发；页面需保持打开" : "先设置任务日期，提醒才会生效"}</div>`);
    p.querySelectorAll("[data-remind]").forEach((b) => b.onclick = () => {
      const v = b.dataset.remind;
      if (v === "custom") {
        const n = prompt("提前多少分钟提醒？（0 表示准时）", "10");
        if (n === null) return;
        S.updateTask(taskId, { remindOffset: Math.max(0, parseInt(n, 10) || 0), remindersFired: [] });
      } else if (v === "none") {
        S.updateTask(taskId, { remindOffset: null, remindersFired: [] });
      } else {
        S.updateTask(taskId, {
          remindOffset: +v,
          due: st.tasks.find((x) => x.id === taskId)?.due || S.today(),
          remindersFired: [],
        });
      }
      closePopover(); render();
    });
  }

  const WD = ["日", "一", "二", "三", "四", "五", "六"];
  function openRepeatEditor(taskId) {
    const t = st.tasks.find((x) => x.id === taskId);
    const cur = t.repeatRule || { freq: "daily", interval: 1, weekdays: [], endType: "never", endCount: 5, endDate: null, count: 0 };
    const draft = JSON.parse(JSON.stringify(cur));
    const target = t.due || S.today();
    const m = openModal(`<div class="rep-editor"></div>`, { title: "重复规则", cls: "modal-sm" });
    const paint = () => {
      m.body.innerHTML = `
        <div class="form-row"><label>频率</label>
          <select data-rep="freq" class="mini-select">
            ${[["daily", "每天"], ["weekday", "工作日"], ["weekly", "每周"], ["monthly", "每月"], ["yearly", "每年"]].map(([v, l]) =>
              `<option value="${v}" ${draft.freq === v ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        <div class="form-row"><label>间隔</label>
          <input type="number" min="1" max="99" value="${draft.interval || 1}" data-rep="interval" class="mini-input" />
          <span class="form-hint">${draft.freq === "daily" ? "天" : draft.freq === "weekly" ? "周" : draft.freq === "monthly" ? "个月" : draft.freq === "yearly" ? "年" : ""}</span>
        </div>
        ${draft.freq === "weekly" ? `<div class="form-row"><label>星期</label>
          <div class="wd-row">${WD.map((d, i) => `<button class="wd ${draft.weekdays.includes(i) ? "on" : ""}" data-wd="${i}">${d}</button>`).join("")}</div>
        </div>` : ""}
        ${draft.freq === "monthly" ? `<div class="form-row"><label>日期</label>
          <input type="number" min="1" max="31" value="${draft.monthDay || new Date(target + "T00:00:00").getDate()}" data-rep="monthDay" class="mini-input" />
          <span class="form-hint">号</span></div>` : ""}
        <div class="form-row"><label>结束</label>
          <select data-rep="endType" class="mini-select">
            <option value="never" ${draft.endType === "never" ? "selected" : ""}>永不结束</option>
            <option value="count" ${draft.endType === "count" ? "selected" : ""}>按次数</option>
            <option value="date" ${draft.endType === "date" ? "selected" : ""}>按日期</option>
          </select>
        </div>
        ${draft.endType === "count" ? `<div class="form-row"><label>次数</label>
          <input type="number" min="1" max="999" value="${draft.endCount || 5}" data-rep="endCount" class="mini-input" /><span class="form-hint">次</span></div>` : ""}
        ${draft.endType === "date" ? `<div class="form-row"><label>截止</label>
          <input type="date" value="${draft.endDate || S.addDays(target, 30)}" data-rep="endDate" class="mini-input" /></div>` : ""}
        <div class="form-preview">规则：${esc(S.repeatLabel(draft))}${S.repeatEndLabel(draft) ? " · " + esc(S.repeatEndLabel(draft)) : ""}</div>`;
      m.body.querySelectorAll("[data-rep]").forEach((el) => {
        el.onchange = el.oninput = () => {
          const k = el.dataset.rep;
          draft[k] = el.type === "number" ? +el.value : el.value;
          if (k === "freq" || k === "endType") return paint();
          const pv = m.body.querySelector(".form-preview");
          if (pv) pv.textContent = `规则：${S.repeatLabel(draft)}${S.repeatEndLabel(draft) ? " · " + S.repeatEndLabel(draft) : ""}`;
        };
      });
      m.body.querySelectorAll("[data-wd]").forEach((b) => b.onclick = () => {
        const i = +b.dataset.wd;
        draft.weekdays = draft.weekdays.includes(i) ? draft.weekdays.filter((x) => x !== i) : [...draft.weekdays, i];
        paint();
      });
    };
    paint();
    m.el.querySelector(".modal").insertAdjacentHTML("beforeend", `
      <div class="modal-foot">
        <button class="btn-ghost" data-repclear>不重复</button>
        <button class="btn-primary" data-repsave>保存</button>
      </div>`);
    m.el.querySelector("[data-repclear]").onclick = () => { S.updateTask(taskId, { repeatRule: null }); m.close(); render(); };
    m.el.querySelector("[data-repsave]").onclick = () => {
      S.updateTask(taskId, {
        repeatRule: { ...draft, count: (cur.count || 0) },
        due: t.due || S.today(),
        remindersFired: [],
      });
      m.close(); render();
    };
  }

  /* ------------------------------ 更多菜单 ------------------------------ */
  function openMoreMenu(anchor, taskId) {
    const t = st.tasks.find((x) => x.id === taskId);
    const p = popover(anchor, `
      <div class="pitem" data-m="detail">${svgList(13)}打开详情</div>
      <div class="pitem" data-m="today">${svgCalendar(13)}移到今天</div>
      <div class="pitem" data-m="tomorrow">${svgCalendar(13)}移到明天</div>
      <div class="pitem" data-m="list">${svgInbox(13)}移动清单</div>
      <div class="pitem" data-m="remind">${svgClock(13)}设置提醒</div>
      <div class="pitem" data-m="repeat">${svgRepeat(13)}重复规则</div>
      ${t.repeatRule ? `<div class="pitem" data-m="skip">${svgRepeat(13)}跳过本次（${esc(S.fmtDate(t.due || S.today()))}）</div>` : ""}
      <div class="pitem" data-m="tpl">${svgTemplate(13)}保存为模板</div>
      <div class="pitem" data-m="print">${svgPrint(13)}打印</div>
      <div class="psep"></div>
      <div class="pitem danger" data-m="del">${svgTrash(13)}删除任务</div>`, { alignRight: true });
    p.querySelectorAll("[data-m]").forEach((b) => b.onclick = () => {
      const m = b.dataset.m;
      if (m === "detail") openDetail(taskId);
      if (m === "today") { S.updateTask(taskId, { due: S.today() }); render(); }
      if (m === "tomorrow") { S.updateTask(taskId, { due: S.addDays(S.today(), 1) }); render(); }
      if (m === "list") { const a = anchor; closePopover(); openMoveListPicker(a, taskId); return; }
      if (m === "remind") { const a = anchor; closePopover(); openReminderMenu(a, taskId); return; }
      if (m === "repeat") { closePopover(); openRepeatEditor(taskId); return; }
      if (m === "skip") {
        const ok = S.skipOccurrence(taskId);
        closePopover(); render();
        toast(ok ? "已跳过本次，顺延到 " + S.fmtDate(st.tasks.find((x) => x.id === taskId).due) : "该重复规则已结束");
        return;
      }
      if (m === "tpl") { const name = prompt("模板名称", t.title.slice(0, 12)); if (name) { S.templateFromTask(taskId, name); toast("已保存为模板"); } }
      if (m === "print") { closePopover(); openPrintPreview({ taskId }); return; }
      if (m === "del") {
        const removed = S.removeTask(taskId);
        if (st.ui.selectedTask === taskId) st.ui.selectedTask = null;
        render();
        toast("已删除任务", { label: "撤销", fn: () => { st.tasks.push(removed); S.save(); render(); } });
      }
      closePopover();
    });
  }

  /* ------------------------------ 智能清单编辑器 ------------------------------ */
  
  const FD_FIELDS = [
    ["lists", "清单"], ["tags", "标签"], ["dates", "日期"], ["prios", "优先级"],
    ["assignees", "指派人"], ["types", "任务类型"],
  ];
  const FD_DATE_OPTS = [["today", "今天"], ["tomorrow", "明天"], ["week", "最近7天"], ["overdue", "已过期"], ["none", "未设置日期"]];
  function openFilterEditor(filterId) {
    const existing = filterId ? st.filters.find((f) => f.id === filterId) : null;
    const draft = existing ? JSON.parse(JSON.stringify(existing)) : {
      id: S.uid("f"), name: "", color: st.settings.accent, mode: "normal",
      normal: { lists: [], tags: [], dates: [], prios: [], assignees: [], types: [], keyword: "" },
      match: "all", rules: [],
    };
    if (!draft.mode) draft.mode = (draft.rules && draft.rules.length) ? "advanced" : "normal";
    if (!draft.normal) draft.normal = { lists: [], tags: [], dates: [], prios: [], assignees: [], types: [], keyword: "" };

    const m = openModal("", { cls: "fedit-modal" });
    const body = m.body;
    body.style.padding = "0";
    let tab = draft.mode;

    const nameOf = (arr) => (arr && arr.length ? (arr.length === 1 ? arr[0] : `${arr.length} 项`) : "所有");
    const listName = (ids) => (ids && ids.length ? (ids.length === 1 ? (S.listById(ids[0]) || {}).name : `${ids.length} 个清单`) : "所有");
    const dateLabel = (arr) => (arr && arr.length ? arr.map((k) => (FD_DATE_OPTS.find((o) => o[0] === k) || [, k])[1]).join("、") : "所有");

    const nrow = (key, label, text, attr) => `<div class="fd-row">
      <span class="fd-label">${label}</span>
      <span class="fd-value" ${attr}>${esc(text)}</span>
      <span class="fd-arrow">${icon("Ic.Common.DownArrow", 12)}</span>
    </div>`;

    const paint = () => {
      body.innerHTML = `
        <div class="fd-tabs">
          <button class="fd-tab ${tab === "normal" ? "on" : ""}" data-fdtab="normal">普通</button>
          <button class="fd-tab ${tab === "advanced" ? "on" : ""}" data-fdtab="advanced">高级</button>
        </div>
        <div class="fd-name">
          <span class="fd-name-ico">${icon("Ic.ProjectList.Filter", 18)}</span>
          <input class="fd-name-input" data-fdname maxlength="64" placeholder="过滤器名称" value="${esc(draft.name)}" />
        </div>
        <div class="fd-body">
          ${tab === "normal" ? normalHtml() : advancedHtml()}
        </div>
        <div class="fd-foot">
          ${tab === "advanced" ? `<span class="fd-link muted" data-fdexamples>规则示例</span>` : ""}
          <span class="fd-link" data-fdpreview>预览</span>
          <div class="fd-foot-right">
            <button class="fd-btn primary" data-fdsave>保存</button>
            <button class="fd-btn" data-fdcancel>取消</button>
          </div>
        </div>`;
      bind();
    };

    const normalHtml = () => {
      const n = draft.normal;
      return `
        ${nrow("lists", "清单", listName(n.lists), 'data-fdrop="lists"')}
        ${nrow("tags", "标签", n.tags.length ? n.tags.join("、") : "所有", 'data-fdrop="tags"')}
        ${nrow("dates", "日期", dateLabel(n.dates), 'data-fdrop="dates"')}
        <div class="fd-prirow">
          <span class="fd-label">优先级</span>
          <div class="fd-pris">
            <label class="fd-radio"><input type="radio" name="fdpri" ${!draft.normal.prios.length ? "checked" : ""} data-fdpri="all" /><span>所有</span></label>
            ${[[2, "高"], [1, "中"], [3, "低"], [0, "无"]].map(([v, t]) =>
              `<label class="fd-check"><input type="checkbox" ${draft.normal.prios.includes(v) ? "checked" : ""} data-fdpri="${v}" /><span>${t}</span></label>`).join("")}
          </div>
        </div>
        ${nrow("assignees", "指派人", draft.normal.assignees.length ? "未指派" : "所有", 'data-fdrop="assignees"')}
        <div class="fd-row">
          <span class="fd-label">内容包含</span>
          <input class="fd-kw" data-fdkw maxlength="64" placeholder="输入任务关键词" value="${esc(draft.normal.keyword || "")}" />
        </div>
        <div class="fd-typerow">
          <span class="fd-label">任务类型</span>
          <div class="fd-types">
            <label class="fd-radio"><input type="radio" name="fdtype" ${!draft.normal.types.length ? "checked" : ""} data-fdtype="all" /><span>所有</span></label>
            ${[["task", "任务"], ["note", "笔记"]].map(([v, t]) =>
              `<label class="fd-check"><input type="checkbox" ${draft.normal.types.includes(v) ? "checked" : ""} data-fdtype="${v}" /><span>${t}</span></label>`).join("")}
          </div>
        </div>`;
    };

    const ruleText = (r) => {
      const f = (S.FILTER_FIELDS[r.field] || {}).label || r.field;
      const o = S.OP_LABEL[r.op] || r.op;
      return `${f} ${o}${r.value !== "" && r.value != null ? " " + r.value : ""}`;
    };
    const advancedHtml = () => `
      <div class="fd-chips">
        ${draft.rules.map((r, i) => `
          ${i ? `<span class="fd-logic ${draft.match === "any" ? "or" : "and"}" data-fdlogic="${draft.match}">${draft.match === "any" ? "或" : "且"}</span>` : `<span class="fd-logic init">初始</span>`}
          <span class="fd-chip" data-fdchip="${i}">${esc(ruleText(r))}<button class="fd-chipx" data-fddel="${i}">${svgClose(10)}</button></span>`).join("")}
        <span class="fd-chip dashed" data-fdadd>${svgPlus(11)} 添加条件</span>
      </div>
      <div class="fd-hint">条件按顺序组合：同一过滤器内所有条件以「${draft.match === "any" ? "或" : "且"}」连接，可点击条件间的连接词切换。</div>`;

    const bind = () => {
      body.querySelectorAll("[data-fdtab]").forEach((b) => b.onclick = () => {
        tab = b.dataset.fdtab; draft.mode = tab; paint();
      });
      const nameEl = body.querySelector("[data-fdname]");
      nameEl.oninput = () => { draft.name = nameEl.value; };
      body.querySelectorAll("[data-fdrop]").forEach((el) => el.onclick = () => openFdPicker(el, el.dataset.fdrop));
      body.querySelectorAll("[data-fdpri]").forEach((el) => el.onchange = () => {
        const v = el.dataset.fdpri;
        if (v === "all") draft.normal.prios = [];
        else {
          const n = +v;
          draft.normal.prios = draft.normal.prios.includes(n)
            ? draft.normal.prios.filter((x) => x !== n) : [...draft.normal.prios, n];
        }
        paint();
      });
      body.querySelectorAll("[data-fdtype]").forEach((el) => el.onchange = () => {
        const v = el.dataset.fdtype;
        if (v === "all") draft.normal.types = [];
        else draft.normal.types = draft.normal.types.includes(v)
          ? draft.normal.types.filter((x) => x !== v) : [...draft.normal.types, v];
        paint();
      });
      const kw = body.querySelector("[data-fdkw]");
      if (kw) kw.oninput = () => { draft.normal.keyword = kw.value; };
      body.querySelectorAll("[data-fdlogic]").forEach((b) => b.onclick = () => {
        draft.match = draft.match === "any" ? "all" : "any"; paint();
      });
      body.querySelectorAll("[data-fdchip]").forEach((b) => b.onclick = (e) => {
        if (e.target.closest("[data-fddel]")) return;
        openFdRuleEditor(b, +b.dataset.fdchip);
      });
      body.querySelectorAll("[data-fddel]").forEach((b) => b.onclick = (e) => {
        e.stopPropagation();
        draft.rules.splice(+b.dataset.fddel, 1); paint();
      });
      const add = body.querySelector("[data-fdadd]");
      if (add) add.onclick = () => {
        draft.rules.push({ field: "title", op: "contains", value: "" });
        paint();
        const chip = body.querySelector(`[data-fdchip="${draft.rules.length - 1}"]`);
        if (chip) openFdRuleEditor(chip, draft.rules.length - 1);
      };
      const prev = body.querySelector("[data-fdpreview]");
      if (prev) prev.onclick = (e) => openFilterPreview(e.currentTarget);
      const ex = body.querySelector("[data-fdexamples]");
      if (ex) ex.onclick = (e) => openFilterExamples(e.currentTarget);
      const cancelBtn = body.querySelector("[data-fdcancel]");
      if (cancelBtn) cancelBtn.onclick = () => m.close();
      body.querySelector("[data-fdsave]").onclick = () => {
        if (!draft.name.trim()) { toast("请填写名称"); return; }
        if (draft.mode === "advanced" && !draft.rules.length) { toast("至少添加一个条件"); return; }
        const i = st.filters.findIndex((f) => f.id === draft.id);
        if (i >= 0) st.filters[i] = draft; else st.filters.push(draft);
        st.ui.view = "filter"; st.ui.filterId = draft.id; st.ui.selectedTask = null;
        S.save(); m.close(); render();
      };
    };

    const openFdPicker = (el, key) => {
      const n = draft.normal;
      let opts = [];
      if (key === "lists") opts = visibleLists().map((l) => [l.id, l.name]);
      else if (key === "tags") opts = st.tags.map((t) => [t.name, t.name]);
      else if (key === "dates") opts = FD_DATE_OPTS.map(([v, t]) => [v, t]);
      else if (key === "assignees") opts = [["none", "未指派"]];
      const p = popover(el, `<div class="menu fdmenu">
        <div class="phead">选择${FD_FIELDS.find(([k]) => k === key)[1]}</div>
        ${opts.map(([v, t]) => `<button class="mi" data-fdv="${esc(v)}">
          <span class="mi-check">${(n[key] || []).includes(v) ? icon("Ic.Common.Completed", 14) : ""}</span>${esc(t)}</button>`).join("")}
      </div>`, { alignRight: true });
      p.querySelectorAll("[data-fdv]").forEach((b) => b.onclick = () => {
        const v = b.dataset.fdv;
        const arr = n[key] || [];
        n[key] = arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
        closePopover(); paint();
      });
    };

    const openFdRuleEditor = (anchor, i) => {
      const r = draft.rules[i];
      const valHtml = () => {
        if (r.op === "empty") return "";
        if (r.field === "listId") return `<select class="mini-select" data-rv>${visibleLists().map((l) => `<option value="${l.id}" ${r.value === l.id ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select>`;
        if (r.field === "tag") return `<select class="mini-select" data-rv>${st.tags.map((t) => `<option value="${esc(t.name)}" ${r.value === t.name ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select>`;
        if (r.field === "priority") return `<select class="mini-select" data-rv>${[2, 1, 3, 0].map((p) => `<option value="${p}" ${String(r.value) === String(p) ? "selected" : ""}>${PRIO_LABEL[p]}</option>`).join("")}</select>`;
        if (r.field === "completed") return `<select class="mini-select" data-rv><option value="false" ${r.value === "false" ? "selected" : ""}>未完成</option><option value="true" ${r.value === "true" ? "selected" : ""}>已完成</option></select>`;
        if (r.field === "due" && r.op === "within") return `<input class="mini-input" data-rv type="number" min="1" value="${r.value || 7}" />`;
        if (r.field === "due") return `<input class="mini-input" data-rv type="date" value="${r.value || S.today()}" />`;
        return `<input class="mini-input" data-rv value="${esc(r.value || "")}" placeholder="值" />`;
      };
      const p = popover(anchor, `<div class="fdrule">
        <div class="fdrule-row">
          <select class="mini-select" data-rf>${Object.keys(S.FILTER_FIELDS).map((k) => `<option value="${k}" ${r.field === k ? "selected" : ""}>${S.FILTER_FIELDS[k].label}</option>`).join("")}</select>
          <select class="mini-select" data-ro>${S.FILTER_FIELDS[r.field].ops.map((o) => `<option value="${o}" ${r.op === o ? "selected" : ""}>${S.OP_LABEL[o]}</option>`).join("")}</select>
          ${valHtml()}
        </div>
        <div class="fdrule-foot">
          <button class="btn-ghost" data-rdel>删除条件</button>
          <button class="btn-primary" data-rok>确定</button>
        </div>
      </div>`, { cls: "fdrulepop" });
      p.querySelector("[data-rf]").onchange = (e) => {
        r.field = e.target.value;
        r.op = S.FILTER_FIELDS[r.field].ops[0];
        r.value = "";
        closePopover(); paint();
        const chip = body.querySelector(`[data-fdchip="${i}"]`);
        if (chip) openFdRuleEditor(chip, i);
      };
      p.querySelector("[data-ro]").onchange = (e) => { r.op = e.target.value; closePopover(); paint();
        const chip = body.querySelector(`[data-fdchip="${i}"]`); if (chip) openFdRuleEditor(chip, i); };
      const rv = p.querySelector("[data-rv]");
      if (rv) rv.onchange = (e) => { r.value = e.target.value; };
      p.querySelector("[data-rdel]").onclick = () => { draft.rules.splice(i, 1); closePopover(); paint(); };
      p.querySelector("[data-rok]").onclick = () => { closePopover(); paint(); };
    };

    const openFilterPreview = (anchor) => {
      const rows = st.tasks.filter((t) => !t.deleted && S.matchFilter(t, draft));
      popover(anchor, `<div class="menu fdpreview">
        <div class="phead">预览 · 命中 ${rows.length} 个任务</div>
        ${rows.length ? rows.slice(0, 30).map((t) => `<div class="pitem">${icon("Ic.TaskType.Completed", 14)}<span>${esc(t.title)}</span></div>`).join("")
          : `<div class="pitem muted">没有符合条件的任务</div>`}
      </div>`);
    };

    const openFilterExamples = (anchor) => {
      popover(anchor, `<div class="menu wide">
        <div class="phead">规则示例</div>
        <div class="pitem" style="display:block;line-height:1.7;font-size:12px;color:var(--text-2)">
          <b>本周到期的高优先级任务</b><br />日期 是 最近7天 且 优先级 是 高<br /><br />
          <b>未指派且含关键词</b><br />指派人 是 未指派 且 标题 包含 报告<br /><br />
          <b>工作或生活清单里的未完成</b><br />清单 属于 工作 或 清单 属于 生活
        </div>
      </div>`, { alignRight: true });
    };

    paint();
  }

  /* ------------------------------ 模板库 / 标签管理 / 快捷键 / 导入导出 ------------------------------ */
  function openTemplates() {
    const m = openModal(`
      <div class="tpl-list">
        ${st.templates.length ? st.templates.map((t) => `
          <div class="tpl-row">
            <div class="tpl-main"><b>${esc(t.name)}</b><span>${esc(t.title)}${t.repeatRule ? " · " + esc(S.repeatLabel(t.repeatRule)) : ""}${t.tags.length ? " · #" + t.tags.join(" #") : ""}</span></div>
            <button class="btn-ghost" data-tpluse="${t.id}">使用</button>
            <button class="btn-ghost danger" data-tpldel="${t.id}">删除</button>
          </div>`).join("") : `<div class="empty" style="padding:30px"><p>还没有模板。在任务详情或更多菜单里可以保存为模板。</p></div>`}
      </div>`, { title: "模板库" });
    m.body.querySelectorAll("[data-tpluse]").forEach((b) => b.onclick = () => {
      const t = S.applyTemplate(b.dataset.tpluse, st.ui.listId || undefined);
      m.close();
      if (t) { toast("已从模板创建任务"); openDetail(t.id); }
    });
    m.body.querySelectorAll("[data-tpldel]").forEach((b) => b.onclick = () => {
      S.removeTemplate(b.dataset.tpldel); m.close(); openTemplates();
    });
  }

  function openTagManager() {
    const m = openModal(`
      <div class="tag-list">
        ${st.tags.map((t) => {
          const n = st.tasks.filter((x) => (x.tags || []).includes(t.name)).length;
          return `<div class="tag-row">
            <span class="dot" style="background:${t.color}"></span>
            <b>${esc(t.name)}</b><span class="tag-n">${n} 个任务</span>
            <button class="btn-ghost" data-tagrename="${esc(t.name)}">重命名</button>
            <button class="btn-ghost" data-tagmerge="${esc(t.name)}">合并到…</button>
            <button class="btn-ghost danger" data-tagdel="${esc(t.name)}">删除</button>
          </div>`;
        }).join("") || `<div class="empty" style="padding:30px"><p>还没有标签</p></div>`}
      </div>`, { title: "标签管理" });
    m.body.querySelectorAll("[data-tagrename]").forEach((b) => b.onclick = () => {
      const from = b.dataset.tagrename;
      const to = prompt("新的标签名称", from);
      if (to && to !== from) { S.renameTag(from, to); m.close(); openTagManager(); render(); }
    });
    m.body.querySelectorAll("[data-tagmerge]").forEach((b) => b.onclick = () => {
      const from = b.dataset.tagmerge;
      const to = prompt(`把「${from}」合并到哪个标签？（输入名称，不存在会自动创建）`);
      if (to) { S.mergeTags(from, to); m.close(); openTagManager(); render(); }
    });
    m.body.querySelectorAll("[data-tagdel]").forEach((b) => b.onclick = () => {
      if (confirm(`删除标签「${b.dataset.tagdel}」？任务的标签也会移除。`)) {
        S.removeTag(b.dataset.tagdel); m.close(); openTagManager(); render();
      }
    });
  }

  function openShortcuts() {
    const rows = [
      ["Ctrl / ⌘ + K", "全局搜索"], ["Ctrl / ⌘ + N", "新建任务（聚焦输入框）"],
      ["Ctrl / ⌘ + P", "打印当前视图"], ["Ctrl / ⌘ + Shift + L", "切换深浅色"],
      ["T", "回到今天"], ["/", "搜索"], ["?", "快捷键帮助"],
      ["Esc", "关闭弹层 / 详情"], ["Enter", "快速添加时创建任务"],
      ["拖动任务", "排序；拖到象限改优先级；拖到日期改期"],
    ];
    openModal(`<div class="sc-list">${rows.map(([k, v]) => `<div class="sc-row"><kbd>${esc(k)}</kbd><span>${esc(v)}</span></div>`).join("")}</div>`, { title: "快捷键" });
  }

  function openImport() {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = ".json,.csv,.md,.markdown,.txt,application/json,text/csv,text/markdown,text/plain";
    inp.onchange = () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => {
        try {
          const r = S.importAny(String(fr.result), f.name);
          st.ui.view = "today"; st.ui.selectedTask = null;
          render();
          toast(`已从 ${r.kind} 导入 ${r.n} 个任务`);
        } catch (e) {
          toast("导入失败：" + e.message);
        }
      };
      fr.readAsText(f);
    };
    inp.click();
  }

  /* ------------------------------ 清单操作菜单 ------------------------------ */
  const LIST_COLORS = ["#4772FA", "#00C598", "#8672D3", "#FAA80C", "#FF739F", "#59AFB2", "#E13E39", "#3A7AFE", "#17B26A", "#F79009", "#7A5AF8", "#EE46BC"];
  function openListActions(listId, anchor) {
    const l = st.lists.find((x) => x.id === listId);
    if (!l) return;
    const p = popover(anchor, `
      <div class="phead">${esc(l.name)}</div>
      <div class="pitem" data-lm="rename">${svgNote(13)}重命名</div>
      <div class="pitem" data-lm="color">${svgTag(13)}选择颜色</div>
      <div class="pitem" data-lm="dup">${svgTemplate(13)}复制清单（含任务）</div>
      <div class="pitem" data-lm="group">${svgChevron(13)}移动到分组</div>
      <div class="pitem" data-lm="archive">${svgInbox(13)}${l.archived ? "取消归档" : "归档清单"}</div>
      <div class="psep"></div>
      <div class="pitem danger" data-lm="del">${svgTrash(13)}删除清单</div>`, { alignRight: true });
    p.querySelectorAll(".pitem").forEach((b) => b.onclick = () => {
      const m = b.dataset.lm;
      if (m === "rename") {
        const name = prompt("清单名称", l.name);
        if (name && name.trim()) { S.updateList(listId, { name: name.trim() }); }
        closePopover(); render(); return;
      }
      if (m === "color") { closePopover(); openColorPicker(listId, anchor); return; }
      if (m === "dup") {
        const c = S.duplicateList(listId);
        closePopover(); render();
        toast(c ? `已复制为「${c.name}」` : "复制失败");
        return;
      }
      if (m === "group") { closePopover(); openMoveGroup(listId, anchor); return; }
      if (m === "archive") { S.archiveList(listId, !l.archived); closePopover(); render(); return; }
      if (m === "del") {
        const n = st.tasks.filter((t) => t.listId === listId).length;
        const keep = n > 0 ? confirm(`清单「${l.name}」中有 ${n} 个任务。\n确定 = 一并删除　取消 = 移到收集箱`) : true;
        S.removeList(listId, keep ? "delete" : "inbox");
        if (st.ui.view === "list" && st.ui.listId === listId) st.ui.view = "today";
        closePopover(); render();
        toast(keep ? `已删除清单及 ${n} 个任务` : `清单已删除，${n} 个任务已移到收集箱`);
        return;
      }
      closePopover();
    });
  }
  function openColorPicker(listId, anchor) {
    const l = st.lists.find((x) => x.id === listId);
    const p = popover(anchor, `<div class="phead">清单颜色</div>
      <div class="color-grid">${LIST_COLORS.map((c) =>
        `<button class="color-dot ${c.toLowerCase() === String(l.color).toLowerCase() ? "on" : ""}" data-lc="${c}" style="background:${c}"></button>`).join("")}</div>`,
      { alignRight: true });
    p.querySelectorAll("[data-lc]").forEach((b) => b.onclick = () => {
      S.updateList(listId, { color: b.dataset.lc });
      closePopover(); render();
    });
  }
  function openMoveGroup(listId, anchor) {
    const l = st.lists.find((x) => x.id === listId);
    const p = popover(anchor, `<div class="phead">移动到分组</div>
      <div class="pitem" data-lg="">无分组</div>
      ${st.groups.map((g) => `<div class="pitem ${g.id === l.groupId ? "on" : ""}" data-lg="${g.id}">${esc(g.name)}</div>`).join("")}
      <div class="psep"></div>
      <div class="pitem" data-lg="__new">＋ 新建分组…</div>`, { alignRight: true });
    p.querySelectorAll("[data-lg]").forEach((b) => b.onclick = () => {
      const v = b.dataset.lg;
      if (v === "__new") {
        const name = prompt("分组名称", "新分组");
        if (name && name.trim()) S.updateList(listId, { groupId: S.addGroup(name.trim()).id });
      } else {
        S.updateList(listId, { groupId: v || null });
      }
      closePopover(); render();
    });
  }

  /* ------------------------------ 批量操作 ------------------------------ */
  function batchMove(anchor) {
    const ids = st.ui.selectedIds || [];
    const p = popover(anchor, `<div class="phead">移动到清单</div>` + visibleLists().map((l) =>
      `<div class="pitem" data-bmovel="${l.id}"><span class="dot" style="background:${l.color}"></span>${esc(l.name)}</div>`).join(""));
    p.querySelectorAll("[data-bmovel]").forEach((b) => b.onclick = () => {
      S.updateMany(ids, { listId: b.dataset.bmovel });
      st.ui.selectedIds = [];
      closePopover(); render();
    });
  }
  function batchPrio(anchor) {
    const ids = st.ui.selectedIds || [];
    const p = popover(anchor, `<div class="phead">设置优先级</div>` + [2, 1, 3, 0].map((v) =>
      `<div class="pitem" data-bprio="${v}">${PRIO_LABEL[v]}</div>`).join(""));
    p.querySelectorAll("[data-bprio]").forEach((b) => b.onclick = () => {
      S.updateMany(ids, { priority: +b.dataset.bprio });
      st.ui.selectedIds = [];
      closePopover(); render();
    });
  }
  
  function batchTag(anchor) {
    const ids = st.ui.selectedIds || [];
    const tasks = ids.map((id) => st.tasks.find((x) => x.id === id)).filter(Boolean);
    const allNames = st.tags.map((t) => t.name);
    // 初始勾选 = 所有选中任务都带有的标签
    const picked = new Set(allNames.filter((n) => tasks.length && tasks.every((t) => (t.tags || []).includes(n))));
    const initial = new Set(picked);
    let q = "";

    const p = popover(anchor, `
      <div class="bt-wrap">
        <div class="bt-chips" data-btchips></div>
        <div class="bt-inputrow"><input class="bt-input" data-btq placeholder="添加标签" maxlength="64" /></div>
        <div class="bt-split"></div>
        <div class="bt-list" data-btlist></div>
        <div class="bt-foot">
          <button class="bt-btn primary" data-btsave>保存</button>
          <button class="bt-btn" data-btcancel>取消</button>
        </div>
      </div>`, { cls: "batchtag-pop" });

    const chipsEl = p.querySelector("[data-btchips]");
    const listEl = p.querySelector("[data-btlist]");
    const input = p.querySelector("[data-btq]");

    const paint = () => {
      const chosen = [...picked];
      chipsEl.innerHTML = chosen.length ? chosen.map((n) => `
        <span class="bt-chip" data-btchip="${esc(n)}">${esc(n)}<i class="bt-x" data-btun="${esc(n)}">${icon("Ic.Common.Close", 12)}</i></span>`).join("") : "";
      chipsEl.style.display = chosen.length ? "" : "none";
      const ql = q.trim().toLowerCase();
      const rows = st.tags.filter((t) => !ql || t.name.toLowerCase().includes(ql));
      listEl.innerHTML = rows.length ? rows.map((t) => `
        <div class="bt-item ${picked.has(t.name) ? "on" : ""}" data-btpick="${esc(t.name)}">
          <span class="cb"></span>
          <span class="dot" style="background:${t.color || "#4772FA"}"></span>
          <span class="nm">${esc(t.name)}</span>
        </div>`).join("") : `<div class="bt-none">${ql ? "按回车创建新标签" : "还没有标签"}</div>`;
    };

    const toggle = (n) => { if (picked.has(n)) picked.delete(n); else picked.add(n); paint(); };

    p.addEventListener("click", (e) => {
      const x = e.target.closest("[data-btun]");
      if (x) { picked.delete(x.dataset.btun); paint(); return; }
      const it = e.target.closest("[data-btpick]");
      if (it) toggle(it.dataset.btpick);
    });
    input.addEventListener("input", () => { q = input.value; paint(); });
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        const v = input.value.trim();
        if (!v) return;
        const hit = st.tags.find((t) => t.name.toLowerCase() === v.toLowerCase());
        if (hit) { picked.add(hit.name); }
        else { S.addTag(v, null, TAG_COLORS[st.tags.length % TAG_COLORS.length]); picked.add(v); }
        input.value = ""; q = ""; paint();
      } else if (e.key === "Backspace" && !input.value && picked.size) {
        picked.delete([...picked].pop()); paint();
      }
    });

    p.querySelector("[data-btcancel]").onclick = () => closePopover();
    p.querySelector("[data-btsave]").onclick = () => {
      tasks.forEach((t) => {
        const cur = new Set(t.tags || []);
        allNames.concat([...picked]).forEach((n) => {
          if (picked.has(n)) cur.add(n);
          else if (initial.has(n)) cur.delete(n);
        });
        t.tags = [...cur];
      });
      S.save(); st.ui.selectedIds = []; closePopover(); render();
    };
    paint();
    setTimeout(() => input.focus(), 30);
  }

  /* ------------------------------ 提醒引擎 ------------------------------ */
  let reminderTimer = null;
  function startReminderEngine() {
    if (reminderTimer) return;
    reminderTimer = setInterval(checkReminders, 15000);
    setTimeout(checkReminders, 1200);
  }
  function checkReminders() {
    const now = Date.now();
    st.tasks.forEach((t) => {
      if (t.completed) return;
      if (t.snoozeAt) {
        if (now >= t.snoozeAt) { t.snoozeAt = null; S.save(); showReminder(t); }
        return;
      }
      const at = S.reminderAt(t);
      if (!at) return;
      const key = S.fireKey(t);
      if ((t.remindersFired || []).includes(key)) return;
      const diff = now - at.getTime();
      if (diff >= 0 && diff < 3600000) {
        t.remindersFired = [...(t.remindersFired || []), key];
        S.save();
        showReminder(t);
      }
    });
  }

  /* ------------------------------ 应用锁 ------------------------------ */
  function lockActive() {
    return !!st.settings.lockPin && sessionStorage.getItem("onefordone.unlocked") !== "1";
  }
  function renderLock() {
    const wrap = document.createElement("div");
    wrap.className = "lock-screen";
    wrap.innerHTML = `
      <div class="lock-card">
        <div class="lock-ico">${svgLock(26)}</div>
        <h3>OneForDone 已锁定</h3>
        <p>输入 PIN 继续</p>
        <input id="lockPin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" />
        <div class="lock-err" id="lockErr"></div>
      </div>`;
    document.body.appendChild(wrap);
    const inp = wrap.querySelector("#lockPin");
    setTimeout(() => inp.focus(), 50);
    const tryUnlock = () => {
      if (btoa(inp.value) === st.settings.lockPin) {
        sessionStorage.setItem("onefordone.unlocked", "1");
        wrap.remove();
        render();
      } else {
        wrap.querySelector("#lockErr").textContent = "PIN 不正确";
        inp.value = "";
        wrap.querySelector(".lock-card").classList.add("shake");
        setTimeout(() => wrap.querySelector(".lock-card").classList.remove("shake"), 320);
      }
    };
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") tryUnlock(); });
    wrap.querySelector(".lock-ico").onclick = tryUnlock;
  }

  /* ------------------------------ 行为 ------------------------------ */
  function openDetail(id) {
    st.ui.selectedTask = id;
    render();
    renderDetail();
    const d = $("#detail");
    if (d) d.scrollTop = 0;
  }
  function closeDetail() {
    st.ui.selectedTask = null;
    renderDetail();
    render();
  }

  
  const CS_FIRST = "第一件事完成！继续加油~";
  function csOverdue(t) {
    return !!(t.due && t.due < S.today() && !t.completed);
  }
  function completeStoryText(t) {
    const today = S.today();
    if (st.ui.csLastDay !== today) {
      st.ui.csLastDay = today;
      if ((st.ui.csTimes || 0) < 2) {
        st.ui.csTimes = (st.ui.csTimes || 0) + 1;
        S.save();
        return CS_FIRST;
      }
    }
    if (st.ui.view === "today") {
      const done = st.tasks.filter((x) => x.completed && x.doneAt && new Date(x.doneAt).toDateString() === new Date().toDateString()).length;
      const left = S.tasksOf("today").filter((x) => !x.completed);
      if (done >= 3 && left.length === 1 && left[0].id === t.id) {
        return csOverdue(t) ? "过期任务全部完成！" : "今日任务全部完成！";
      }
    }
    return null;
  }
  const CS_CHECK_D = "M23,9L23,10C23,10.55,22.55,11,22,11L11,11 11,11 11,37 37,37 37,25C37,24.45,37.45,24,38,24L39,24C39.55,24,40,24.45,40,25L40,37 40,37C40,38.66,38.66,40,37,40L11,40C9.34,40,8,38.66,8,37L8,11C8,9.34,9.34,8,11,8L22,8C22.55,8,23,8.45,23,9z M37.5,8.68L38.27,9.32C38.7,9.67,38.76,10.3,38.41,10.72L24.59,27.59C24.28,27.97,23.75,28.06,23.33,27.83L23.15,27.7 16.75,22C16.34,21.63,16.3,21,16.67,20.59L17.33,19.84C17.7,19.43,18.33,19.39,18.74,19.76L23.59,24.08 36.09,8.82C36.44,8.4,37.07,8.33,37.5,8.68z";
  
  const easeOutQuart = (p) => 1 - Math.pow(1 - p, 4);
  function playStory(wrap) {
    const mark = wrap.querySelector(".cs-mark");
    const rays = [...wrap.querySelectorAll(".cs-ray")];
    const t0 = performance.now();
    const step = (now) => {
      const t = now - t0;
      if (mark) {
        const p = Math.min(1, t / 400);
        mark.style.setProperty("--a", `${(360 * p * p).toFixed(1)}deg`);
      }
      for (const ln of rays) {
        const p2 = Math.min(1, Math.max(0, (t - 300) / 600));
        const p1 = Math.min(1, Math.max(0, (t - 400) / 600));
        ln.setAttribute("x2", (64 + 24 * easeOutQuart(p2)).toFixed(2));
        ln.setAttribute("x1", (64 + 24 * easeOutQuart(p1)).toFixed(2));
      }
      if (t < 1000 && wrap.isConnected) tick(step);
    };
    tick(step);
  }
  function csSvg() {
    const rays = [0, 45, 90, 135, 180, 225, -90, -45].map((deg) =>
      `<line class="cs-ray" x1="64" y1="45" x2="64" y2="45" transform="rotate(${deg} 45 45)" />`).join("");
    return `<svg class="cs-svg" viewBox="0 0 90 90" width="40" height="40" aria-hidden="true">
      <g class="cs-rays">${rays}</g>
    </svg>
    <div class="cs-mark"><svg viewBox="8 8 32 32" width="100%" height="100%">
      <rect class="cs-bd" x="8" y="8" width="32" height="32" rx="4" fill="#FF8E0A" opacity="0" />
      <path fill="#FF8E0A" d="${CS_CHECK_D}" />
    </svg></div>`;
  }
  let csTimes = 0;
  function playCompleteStory(row, text) {
    const first = text === CS_FIRST;
    const w = row.offsetWidth, h = row.offsetHeight;
    const startLeft = 12;
    csTimes++;
    if (st.settings.sound) playSound("chime.wav", 0.45);
    const wrap = document.createElement("div");
    wrap.className = "cs-wrap";
    wrap.innerHTML = csSvg();
    wrap.style.top = `${Math.round((h - 40) / 2)}px`;
    wrap.style.left = `${startLeft + 19}px`;
    const back = document.createElement("div");
    back.className = "cs-back";
    back.style.left = `${startLeft + 12}px`;
    back.style.height = `${h}px`;
    back.style.width = "0px";
    const tx = document.createElement("div");
    tx.className = "cs-text";
    tx.textContent = text;
    tx.style.left = `${startLeft + 56}px`;
    tx.style.top = `${Math.round((h - 40) / 2) + 11 - 8}px`;
    row.appendChild(back);
    row.appendChild(wrap);
    row.appendChild(tx);
    // 触发动画（强制 reflow 后再改值，保证 transition 生效）
    void back.offsetWidth;
    back.style.width = `${Math.max(0, w - startLeft - 24)}px`;
    tx.classList.add("in");
    const flow = row.querySelector(".task-flow");
    if (flow) {
      flow.style.transition = "transform 300ms linear, opacity 260ms linear";
      flow.style.transform = `translateY(${h}px)`;
      flow.style.opacity = "0";
    }
    // 勾号擦出 + 光芒展开统一由 rAF 驱动
    playStory(wrap);
    setTimeout(() => {
      if (wrap.parentNode) wrap.remove();
      if (back.parentNode) back.remove();
      if (tx.parentNode) tx.remove();
      if (flow) { flow.style.transition = ""; flow.style.transform = ""; flow.style.opacity = ""; }
    }, first ? 900 : 500);
  }

  function completeTask(id, btnEl) {
    const t = st.tasks.find((x) => x.id === id);
    if (!t) return;
    const willComplete = !t.completed;
    const row = btnEl ? btnEl.closest(".task") : null;
    if (willComplete && row) {
      row.classList.add("completing");
      row.classList.add("done");
      const text = completeStoryText(t);
      const finish = () => {
        S.setDone(id, true);
        render();
        toast("任务已完成", { label: "撤销", fn: () => { S.setDone(id, false); render(); } });
      };
      if (text) {
        playCompleteStory(row, text);
        setTimeout(finish, text === CS_FIRST ? 900 : 500);
      } else {
        if (st.settings.sound) playSound("chime.wav", 0.45);
        setTimeout(finish, 420);
      }
    } else if (willComplete) {
      /* 日历任务条没有 .task 行可做划掉动画（TaskBar 里勾选框是常驻的方框），
         点方框直接落库并给撤销 toast */
      S.setDone(id, true);
      if (st.settings.sound) playSound("chime.wav", 0.45);
      render();
      toast("任务已完成", { label: "撤销", fn: () => { S.setDone(id, false); render(); } });
    } else {
      S.setDone(id, false);
      render();
    }
  }

  function navigate(key, data) {
    if (key === "search") { openSearch(); return; }
    if (key === "list") { st.ui.view = "list"; st.ui.listId = data.list; }
    else if (key === "tag") { st.ui.view = "tag"; st.ui.tag = data.tag; }
    else if (key === "filter") { st.ui.view = "filter"; st.ui.filterId = data.filter; }
    else st.ui.view = key;
    if (key !== "list") st.ui.listId = null;
    st.ui.selectedTask = null;
    st.ui.selectedHabit = null;
    st.ui.selectedIds = [];
    st.ui.selectMode = false;
    S.save();
    render();
  }

  /* ------------------------------ 渲染入口 ------------------------------ */
  
  const systemPrefersDark = () => !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const followsSystem = () => {
    const ap = st.settings.appearance || {};
    return st.settings.theme === "system" || ap.followSystem === true;
  };
  const resolvedTheme = () => {
    const picked = st.settings.theme === "dark" ? "dark" : "light";
    if (!followsSystem()) return picked;
    /* ThemeUtil.TrySetSystemTheme：系统深色 → 深色主题；系统浅色 → 当前浅色主题 */
    return systemPrefersDark() ? "dark" : (picked === "dark" ? "light" : picked);
  };

  /* MainWindow.SetMainWindowsMinSize：日历视图 680×462，清单类视图 390×400。
     只在变化时通过宿主桥发送，避免每帧 postMessage。 */
  function hostMinSize(w, h) {
    const wv = window.chrome && window.chrome.webview;
    if (!wv) return;
    const key = w + "x" + h;
    if (window.__hostMinKey === key) return;
    window.__hostMinKey = key;
    try { wv.postMessage(`win:min-size:${w},${h}`); } catch (e) { /* 宿主未就绪 */ }
  }

  /* 把窗口底色报给宿主，让 Win11 DWM 的 1px 边框与页面同色（深色主题下不再露白边） */
  function hostBorderColor() {
    const wv = window.chrome && window.chrome.webview;
    if (!wv) return;
    let c = "";
    try { c = getComputedStyle(document.body).backgroundColor; } catch (e) {}
    if (!c || c === "transparent" || c === "rgba(0, 0, 0, 0)") {
      try { c = getComputedStyle(document.documentElement).backgroundColor; } catch (e) {}
    }
    if (!c || c === "transparent" || c === "rgba(0, 0, 0, 0)") return;
    if (c === window.__hostBorder) return;
    window.__hostBorder = c;
    try { wv.postMessage(`win:border:${c}`); } catch (e) { /* 宿主未就绪 */ }
  }

  function render() {
    CAL_OCC.clear();   /* 重复实例缓存随重绘失效 */
    document.documentElement.dataset.theme = resolvedTheme();
    document.documentElement.dataset.themePref = st.settings.theme;
    applyAccent(st.settings.accent);
    hostBorderColor();
    
    const appEl = document.getElementById("app");
    if (appEl) {
      appEl.classList.toggle("sidebar-collapsed", !!st.ui.sidebarHidden);
      appEl.dataset.view = st.ui.view;
    }
    {
      const mv = st.ui.view;
      if (mv === "calendar") hostMinSize(680, 462);
      else if (mv === "focus") hostMinSize(450, 600);
      else if (mv === "habit" || mv === "habits") hostMinSize(550, 550);
      else if (mv === "countdown") hostMinSize(600, 400);
      else hostMinSize(390, 400);
    }
    renderRail();
    renderSidebar();
    conflictScan();
    renderView();
    renderDetail();
    S.save();
  }
  function applyAccent(color) {
    document.documentElement.style.setProperty("--accent", color);
    document.documentElement.style.setProperty("--accent-soft", hexA(color, 0.12));
    document.documentElement.style.setProperty("--accent-soft-2", hexA(color, 0.2));
    document.documentElement.style.setProperty("--accent-hover", shade(color, -18));
  }

  /* ------------------------------ 事件 ------------------------------ */
  let _rszTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(_rszTimer);
    _rszTimer = setTimeout(() => {
      if (st.ui.view === "calendar") renderCalendar();
      else if (st.ui.view === "focus") applyFocusSize();
    }, 120);
  });

  document.addEventListener("click", (e) => {
    /* 时间线拖拽刚结束：吞掉随之而来的 click，避免顺带打开任务详情 */
    if (performance.now() < tlmSkipUntil) {
      const sc = e.target.closest(".tlm-cell");
      if (sc && sc.dataset.task === tlmSkipId) { tlmSkipUntil = 0; return; }
    }
    const ra = e.target.closest("[data-railaction]");
    if (ra) return railAction(ra.dataset.railaction);

    const addKind = e.target.closest("[data-addkind]");
    if (addKind) {
      const k = addKind.dataset.addkind;
      closePopover();
      if (k === "list") {
        const name = prompt("新清单名称");
        if (name) { const l = S.addList(name, ACCENTS[st.lists.length % ACCENTS.length]); st.ui.view = "list"; st.ui.listId = l.id; render(); }
      } else {
        const n = prompt("新分组名称");
        if (n) { S.addGroup(n); render(); }
      }
      return;
    }
    const moreItem = e.target.closest("[data-railmore]");
    if (moreItem) {
      const a = moreItem.dataset.railmore;
      closePopover();
      if (a === "settings") return navigate("settings");
      if (a === "stats") return navigate("stats");
      if (a === "logout") return toast("本地版无账号体系");
      if (a === "vip") return toast("会员中心仅在线版可用");
      if (a === "hotkey") return openHotkeys();
      return toast("该功能需要联网");
    }

    /* 侧栏「更多」：清单 / 标签 / 过滤器 */
    const lmore = e.target.closest("[data-listmore]");
    if (lmore) { e.stopPropagation(); openListMenu(lmore.dataset.listmore, lmore); return; }
    const tmmore = e.target.closest("[data-teammore]");
    if (tmmore) { e.stopPropagation(); openTeamDetail(tmmore.dataset.teammore); return; }
    const tmmanage = e.target.closest("[data-teammanage]");
    if (tmmanage) { e.stopPropagation(); openTeamDetail(tmmanage.dataset.teammanage); return; }
    const tmore = e.target.closest("[data-tagmore]");
    if (tmore) { e.stopPropagation(); openTagMenu(tmore.dataset.tagmore, tmore); return; }
    const fmore = e.target.closest("[data-filtermore]");
    if (fmore) { e.stopPropagation(); openFilterMenu(fmore.dataset.filtermore, fmore); return; }

    const nav = e.target.closest("[data-nav]");
    if (nav) return navigate(nav.dataset.nav, { list: nav.dataset.list, tag: nav.dataset.tag, filter: nav.dataset.filter });

    const chk = e.target.closest("[data-check]");
    if (chk) { e.stopPropagation(); return completeTask(chk.dataset.check, chk); }

    const selBox = e.target.closest("[data-sel]");
    if (selBox) {
      e.stopPropagation();
      const id = selBox.dataset.sel;
      const ids = st.ui.selectedIds || [];
      st.ui.selectedIds = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
      st.ui.selectMode = true;
      return renderListView();
    }

    const sub = e.target.closest("[data-subcheck]");
    if (sub) { const [tid, sid] = sub.dataset.subcheck.split("|"); S.toggleSub(tid, sid); render(); return; }
    const subdel = e.target.closest("[data-subdel]");
    if (subdel) { const [tid, sid] = subdel.dataset.subdel.split("|"); S.removeSub(tid, sid); render(); return; }
    const subdate = e.target.closest("[data-subdate]");
    if (subdate) {
      const [tid, sid] = subdate.dataset.subdate.split("|");
      const t0 = st.tasks.find((x) => x.id === tid);
      const s0 = t0 && (t0.subtasks || []).find((x) => x.id === sid);
      if (!s0) return;
      openSetDateDialog(subdate, {
        due: s0.due || null, dueTime: s0.dueTime || null,
        onSave: (next) => {
          S.setSubDate(tid, sid, next.due, next.dueTime, next.remindOffset);
          render();
        },
      });
      return;
    }

    const sd = e.target.closest("[data-setdate]");
    if (sd) { e.stopPropagation(); return openDatePicker(sd, sd.dataset.setdate); }

    const sp = e.target.closest("[data-setprio]");
    if (sp) { e.stopPropagation(); return openPrioMenu(sp, sp.dataset.setprio); }

    const stl = e.target.closest("[data-setlist]");
    if (stl) { e.stopPropagation(); return openMoveListPicker(stl, stl.dataset.setlist); }

    const stg = e.target.closest("[data-settags]");
    if (stg) { e.stopPropagation(); return openTaskTagPicker(stg, stg.dataset.settags); }

    const srm = e.target.closest("[data-setremind]");
    if (srm) { e.stopPropagation(); return openReminderMenu(srm, srm.dataset.setremind); }

    const srp = e.target.closest("[data-setrepeat]");
    if (srp) { e.stopPropagation(); return openRepeatEditor(srp.dataset.setrepeat); }

    const more = e.target.closest("[data-more]");
    if (more) { e.stopPropagation(); return openMoreMenu(more, more.dataset.more); }

    if (e.target.closest("[data-detail-cm]")) {
      e.stopPropagation();
      const box = $("#detail .comment-block") || document.querySelector(".comment-block");
      const input = box && box.querySelector(".cm-add input");
      if (box) box.scrollIntoView({ block: "center", behavior: "smooth" });
      if (input) setTimeout(() => input.focus(), 120);
      return;
    }

    const att = e.target.closest("[data-attach]");
    if (att) {
      e.stopPropagation();
      const inp = document.createElement("input");
      inp.type = "file";
      inp.multiple = true;
      inp.onchange = async () => {
        for (const f of [...inp.files]) {
          try { await S.addAttachment(att.dataset.attach, f); }
          catch (err) { toast(err.message); }
        }
        render();
      };
      inp.click();
      return;
    }
    const attdel = e.target.closest("[data-attdel]");
    if (attdel) { const [tid, aid] = attdel.dataset.attdel.split("|"); S.removeAttachment(tid, aid); render(); return; }
    const cmdel = e.target.closest("[data-cmdel]");
    if (cmdel) { const [tid, cid] = cmdel.dataset.cmdel.split("|"); S.removeComment(tid, cid); render(); return; }

    const tpl = e.target.closest("[data-tpl]");
    if (tpl) {
      const name = prompt("模板名称", st.tasks.find((x) => x.id === tpl.dataset.tpl)?.title.slice(0, 12) || "模板");
      if (name) { S.templateFromTask(tpl.dataset.tpl, name); toast("已保存为模板"); }
      return;
    }

    const del = e.target.closest("[data-del]");
    if (del) {
      const removed = S.removeTask(del.dataset.del);
      st.ui.selectedTask = null;
      render();
      toast("已删除任务", { label: "撤销", fn: () => { st.tasks.push(removed); S.save(); render(); } });
      return;
    }

    /* 订阅日历事件条 → 420 宽事件详情浮层（CalendarDetailWindow） */
    const calev = e.target.closest("[data-calev]");
    if (calev && !e.target.closest("button")) {
      return openCalendarDetail(decodeURIComponent(calev.dataset.calev), calev);
    }

    
    const calchk = e.target.closest("[data-calcheck]");
    if (calchk) {
      e.stopPropagation();
      return completeTask(calchk.dataset.calcheck, calchk);
    }

    /* ListItemProjectLabel.OnProjectNameClick：点清单名 → 关闭搜索并跳到该清单，
       不打开任务详情 */
    const proj = e.target.closest("[data-projlist]");
    if (proj) {
      e.stopPropagation();
      const id = proj.dataset.projlist;
      navigate(id === "inbox" ? "inbox" : "list", { list: id });
      return;
    }

    const task = e.target.closest("[data-task]");
    if (task && !e.target.closest("button")) {
      if (st.ui.selectMode) {
        const id = task.dataset.task;
        const ids = st.ui.selectedIds || [];
        st.ui.selectedIds = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
        return renderListView();
      }
      return openDetail(task.dataset.task);
    }

    const act = e.target.closest("[data-action]");
    if (act) {
      const a = act.dataset.action;
      if (a === "sync") { doSync(act); return; }
      if (a === "toggle-theme") { st.settings.theme = st.settings.theme === "dark" ? "light" : "dark"; return render(); }
      if (a === "quick-focus") { const i = $("#qaInput"); if (i) i.focus(); else toast("在列表页可以直接添加任务"); return; }
      if (a === "add-menu") {
        popover(act, `<div class="pop-menu">
          <button class="pop-row" data-addkind="list">${icon("Ic.ProjectList.List", 18)}<span>新建清单</span></button>
          <button class="pop-row" data-addkind="group">${icon("Ic.ProjectList.All", 18)}<span>新建分组</span></button>
        </div>`, { cls: "" });
        return;
      }
      if (a === "team-hub") { openTeamHub(); return; }
      if (a === "add-list") {
        const name = prompt("新清单名称");
        if (name) { const l = S.addList(name, ACCENTS[st.lists.length % ACCENTS.length]); st.ui.view = "list"; st.ui.listId = l.id; render(); }
        return;
      }
      if (a === "add-group") { const n = prompt("新分组名称"); if (n) { S.addGroup(n); render(); } return; }
      if (a === "add-tag") { openTagDialog(null, { select: true }); return; }
      if (a === "add-filter") { openFilterEditor(); return; }
      if (a === "cal-side") { st.ui.calSideOpen = !st.ui.calSideOpen; S.save(); return render(); }
      if (a === "tlm-side") { st.ui.sidebarHidden = !st.ui.sidebarHidden; S.save(); return render(); }
      if (a === "cal-add") { openCalAdd(); return; }
      if (a === "cal-pick") { st.ui.calMode = "year"; S.save(); return render(); }
      if (a === "edit-filter") { openFilterEditor(st.ui.filterId); return; }
      if (a === "toggle-done") { st.ui.doneCollapsed = !st.ui.doneCollapsed; return renderView(); }
      if (a === "toggle-overdue") { st.ui.odCollapsed = !st.ui.odCollapsed; return renderListView(); }
      if (a === "postpone-overdue") {
        /* PostponeToTodayTitle / PostponeToTodayMsg，按钮 顺延 / 取消 */
        const list = filteredTasks().filter((t) => t.due && t.due < S.today() && !t.completed);
        if (!list.length) return;
        return confirmDialog("顺延至今天", "当前清单中所有已过期任务将被顺延至今天。", "顺延", () => {
          const old = list.map((t) => t.due);
          list.forEach((t) => { t.due = S.today(); });
          S.save(); renderListView();
          toast(`已顺延 ${list.length} 个任务`, { label: "撤销", fn: () => {
            list.forEach((t, i) => { t.due = old[i]; });
            S.save(); renderListView();
          } });
        });
      }
      if (a === "close-detail") return closeDetail();
      if (a === "close-habit") { st.ui.selectedHabit = null; S.save(); return renderDetail(); }
      if (a === "habit-more") {
        // 习惯详情里的「更多」走操作菜单，习惯列表里的走 打卡设置 / 导出
        const inDetail = st.ui.view === "habits" && st.ui.selectedHabit
          && e.target.closest("#detail");
        return inDetail ? openHabitDetailMore(e.target.closest("[data-action]"), st.ui.selectedHabit) : openHabitMore(e.target.closest("[data-action]"));
      }
      if (a === "toggle-select") {
        st.ui.selectMode = !st.ui.selectMode;
        if (!st.ui.selectMode) st.ui.selectedIds = [];
        return renderListView();
      }
      if (a === "group-by-list") {
        st.ui.groupByList = !st.ui.groupByList;
        S.save(); return renderListView();
      }
      if (a === "toggle-md") { st.ui.mdPreview = !st.ui.mdPreview; return renderDetail(); }
      if (a === "sort") {
        const sort = st.ui.sort || { field: "order", dir: "asc" };
        return popover(act, `
          <div class="phead">排序方式</div>
          ${[["order", "手动"], ["due", "日期"], ["priority", "优先级"], ["title", "标题"], ["created", "创建时间"]].map(([k, l]) =>
            `<div class="pitem" data-sortfield="${k}">${l}<span class="k">${sort.field === k ? "✓" : ""}</span></div>`).join("")}
          <div class="psep"></div>
          <div class="pitem" data-sortdir="asc">升序<span class="k">${sort.dir === "asc" ? "✓" : ""}</span></div>
          <div class="pitem" data-sortdir="desc">降序<span class="k">${sort.dir === "desc" ? "✓" : ""}</span></div>`, { alignRight: true });
      }
      if (a === "view-more") {
        const v = st.ui.view;
        const isCal = v === "calendar";
        const showSub = ["today", "tomorrow", "next7", "completed"].includes(v) ||
          (v === "filter" && st.filters.find((x) => x.id === st.ui.filterId));
        const items = [
          { k: "toggle-done", t: st.settings.hideComplete ? "显示已完成" : "隐藏已完成", ic: st.settings.hideComplete ? "Ic.TaskOM.ShowCompleted" : "Ic.TaskOM.HideCompleted" },
          { k: "toggle-detail", t: st.settings.showDetails === false ? "显示详情" : "隐藏详情", ic: st.settings.showDetails === false ? "Ic.TaskOM.ShowDetail" : "Ic.TaskOM.HideDetail" },
        ];
        if (showSub) items.push({ k: "toggle-sub", t: st.settings.showSubtasks === false ? "显示子任务" : "隐藏子任务", ic: st.settings.showSubtasks === false ? "Ic.TaskOM.ShowCheckItem" : "Ic.TaskOM.HideCheckItem" });
        items.push({ k: "view-options", t: "显示设置", ic: "Ic.TaskOM.ViewSetting" });
        return popover(act, `
          <div class="menu">
            ${items.map((it) => `<button class="mi" data-lvm="${it.k}">${icon(it.ic, 16)}${it.t}</button>`).join("")}
            <div class="sep"></div>
            <button class="mi" data-action="toggle-select">${icon("Ic.TaskType.PartiallySelect", 16)}${st.ui.selectMode ? "退出多选" : "多选任务"}</button>
            <button class="mi" data-action="toggle-kanban">${icon("Ic.TaskOM.KanbanView", 16)}看板视图</button>
            <button class="mi" data-action="toggle-timeline">${icon("Ic.TaskOM.TimelineView", 16)}时间线视图</button>
            <button class="mi" data-action="templates">${icon("Ic.TaskOM.Template", 16)}模板库</button>
            <button class="mi" data-action="tags">${icon("Ic.ProjectList.Tag", 16)}标签管理</button>
            <div class="sep"></div>
            <div class="mi has-sub">${icon("Ic.TaskOM.Print", 16)}打印<span class="mi-arrow"></span>
              <div class="submenu">
                <button class="mi" data-action="${isCal ? "print-cal" : "print"}">${isCal ? "缩略打印" : "打印标题"}</button>
                <button class="mi" data-action="${isCal ? "print-cal-detail" : "print-detail"}">${isCal ? "打印详情" : "打印标题和内容"}</button>
              </div>
            </div>
            <button class="mi" data-action="export-md">${icon("Ic.TaskDetail.Export", 16)}导出 Markdown</button>
            <button class="mi" data-action="export-csv">${icon("Ic.TaskDetail.Export", 16)}导出 CSV</button>
          </div>`, { alignRight: true });
      }
      if (a === "ai-suggest") {
        const t = st.tasks.find((x) => !x.completed && !isArchived(x.listId));
        if (!t) return toast("当前没有可优化的任务");
        return toast(`建议：给「${t.title.slice(0, 12)}」补一个截止日期`);
      }
      if (a === "toggle-kanban") { st.ui.view = st.ui.view === "kanban" ? "today" : "kanban"; S.save(); return render(); }
      if (a === "toggle-timeline") { st.ui.view = st.ui.view === "timeline" ? "today" : "timeline"; S.save(); return render(); }
      if (a === "templates") { closePopover(); return openTemplates(); }
      if (a === "tags") { closePopover(); return openTagManager(); }
      if (a === "print") { closePopover(); return openPrintPreview({ detail: false }); }
      if (a === "print-detail") { closePopover(); return openPrintPreview({ detail: true }); }
      if (a === "print-cal") { closePopover(); return openPrintPreview({ calDetail: false }); }
      if (a === "print-cal-detail") { closePopover(); return openPrintPreview({ calDetail: true }); }
      if (a === "export-md") { closePopover(); return download(`onefordone-${S.today()}.md`, S.exportMarkdown(), "text/markdown;charset=utf-8"); }
      if (a === "export-csv") { closePopover(); return download(`onefordone-${S.today()}.csv`, S.exportCSV(), "text/csv;charset=utf-8"); }
      if (a === "add-habit") { openHabitDialog(); return; }
      if (a === "countdown-more") { openCountdownMore(act); return; }
      if (a === "add-countdown") { openCountdownDialog(); return; }
      if (a === "add-column") {
        /* KanbanContainer.ShowAddColumn：在末尾插入 NewAdd 列，列头变为输入框 */
        st.ui.kbNewCol = true;
        renderKanban();
        return;
      }
      if (a === "reset-data") { if (confirm("确定重置为示例数据？")) { S.reset(); location.reload(); } return; }
      if (a === "set-lock") { openLockDialog(); return; }
      if (a === "shortcuts") { openShortcuts(); return; }
      if (a === "rename-matrix") {
        openMatrixViewEdit(st.matrix.activeId);
        return;
      }
      if (a === "focus-task") { openFocusTaskPicker(act); return; }
      if (a === "matrix-add") { openMatrixTask(null); return; }
      if (a === "matrix-manage") { openMatrixViews(); return; }
      if (a === "matrix-more") { openMatrixMore(act); return; }
      if (a === "kanban-filter") {
        st.ui.kanbanShowDone = !st.ui.kanbanShowDone;
        S.save(); renderKanban();
        return toast(st.ui.kanbanShowDone ? "显示已完成任务" : "隐藏已完成任务");
      }
      if (a === "kanban-more") { openKanbanMore(act); return; }
      if (a === "focus-add") { openFocusRecordDialog(); return; }
      if (a === "focus-sound") { openSoundPicker(act); return; }
      if (a === "focus-more") { openFocusMore(act); return; }
      if (a === "focus-rec-more") { openFocusRecMore(act); return; }
      if (a === "noop") return;
      return;
    }

    const sortField = e.target.closest("[data-sortfield]");
    if (sortField) {
      st.ui.sort = { ...(st.ui.sort || { dir: "asc" }), field: sortField.dataset.sortfield };
      S.save(); closePopover(); return render();
    }
    const sortDir = e.target.closest("[data-sortdir]");
    if (sortDir) {
      st.ui.sort = { ...(st.ui.sort || { field: "order" }), dir: sortDir.dataset.sortdir };
      S.save(); closePopover(); return render();
    }

    /* 列表「更多」里的显示开关（ProjectTaskListView.GetMenuItems） */
    const lvm = e.target.closest("[data-lvm]");
    if (lvm) {
      const k = lvm.dataset.lvm;
      closePopover();
      if (k === "toggle-done") { st.settings.hideComplete = !st.settings.hideComplete; S.save(); return render(); }
      if (k === "toggle-detail") { st.settings.showDetails = st.settings.showDetails === false; S.save(); return render(); }
      if (k === "toggle-sub") { st.settings.showSubtasks = st.settings.showSubtasks === false; S.save(); return render(); }
      if (k === "view-options") return openListViewOptions();
      return;
    }

    const dr = e.target.closest("[data-donerange]");
    if (dr) { st.ui.doneRange = dr.dataset.donerange; S.save(); return render(); }

    const b = e.target.closest("[data-batch]");
    if (b) {
      const ids = st.ui.selectedIds || [];
      const kind = b.dataset.batch;
      if (kind === "clear") { st.ui.selectedIds = []; st.ui.selectMode = false; return renderListView(); }
      if (kind === "done") { S.setDoneMany(ids, true); st.ui.selectedIds = []; return render(); }
      if (kind === "del") {
        const removed = S.removeMany(ids);
        st.ui.selectedIds = [];
        render();
        toast(`已删除 ${removed.length} 个任务`, { label: "撤销", fn: () => { st.tasks.push(...removed); S.save(); render(); } });
        return;
      }
      if (kind === "move") return batchMove(b);
      if (kind === "prio") return batchPrio(b);
      if (kind === "tag") return batchTag(b);
    }

    const g = e.target.closest("[data-group]");
    if (g) {
      const grp = st.groups.find((x) => x.id === g.dataset.group);
      if (grp) { grp.collapsed = !grp.collapsed; S.save(); renderSidebar(); }
      return;
    }

    /* 四象限：象限内加号 */
    const qa = e.target.closest("[data-quadadd]");
    if (qa) { e.stopPropagation(); return openMatrixTask(+qa.dataset.quadadd); }

    const hmenu = e.target.closest("[data-habitmenu]");
    if (hmenu) {
      e.stopPropagation();
      const p = popover(hmenu, `
        <div class="menu">
          <button class="mi ${st.ui.habitArchive ? "" : "on"}" data-harch="0">坚持中</button>
          <button class="mi ${st.ui.habitArchive ? "on" : ""}" data-harch="1">已归档</button>
        </div>`);
      p.querySelectorAll("[data-harch]").forEach((b) => b.onclick = () => {
        st.ui.habitArchive = b.dataset.harch === "1";
        S.save(); closePopover(); renderHabits();
      });
      return;
    }
    /* 时间线（views/timeline）：范围切换 / 今天 / 翻页 / 排序 / 更多 / 分组折叠 */
    const tlFold = e.target.closest("[data-tlgfold]");
    if (tlFold) {
      e.stopPropagation();
      const id = tlFold.dataset.tlgfold;
      const arr = (st.ui.tlmClosed || []).slice();
      const i = arr.indexOf(id);
      if (i >= 0) arr.splice(i, 1); else arr.push(id);
      st.ui.tlmClosed = arr;
      S.save(); return render();
    }
    /* 安排面板：关闭 / 筛选（TimelineArrangeFilterPopup：未安排日期 / 已过期） */
    const arrBtn = e.target.closest("[data-tlarr]");
    if (arrBtn) {
      e.stopPropagation();
      if (arrBtn.dataset.tlarr === "close") {
        st.ui.tlArrange = false; S.save(); return render();
      }
      const p = popover(arrBtn, `<div class="menu">
        <button class="mi ${st.ui.tlArrangeOverdue ? "" : "on"}" data-tlar="0">未安排日期</button>
        <button class="mi ${st.ui.tlArrangeOverdue ? "on" : ""}" data-tlar="1">已过期</button>
      </div>`, { alignRight: true });
      p.querySelectorAll("[data-tlar]").forEach((b) => b.onclick = () => {
        st.ui.tlArrangeOverdue = b.dataset.tlar === "1";
        S.save(); closePopover(); render();
      });
      return;
    }
    const tlBtn = e.target.closest("[data-tl]");
    if (tlBtn) {
      const k = tlBtn.dataset.tl;
      if (k === "today") { st.ui.tlPivot = S.today(); tlmScrollX = null; S.save(); return render(); }
      if (k === "prev") { tlmShift(-1, tlmCols($("#view").clientWidth)); tlmScrollX = null; S.save(); return render(); }
      if (k === "next") { tlmShift(1, tlmCols($("#view").clientWidth)); tlmScrollX = null; S.save(); return render(); }
      if (k === "range") {
        const p = popover(tlBtn, `<div class="menu">
          ${[["day", "日"], ["week", "周"], ["month", "月"]].map(([v, n]) =>
            `<button class="mi ${tlmRange() === v ? "on" : ""}" data-tlr="${v}">${n}</button>`).join("")}
        </div>`, { alignRight: true });
        p.querySelectorAll("[data-tlr]").forEach((b) => b.onclick = () => {
          st.ui.tlmRange = b.dataset.tlr;
          st.ui.tlPivot = S.dateKey(tlmPivotDate());
          tlmScrollX = null;
          S.save(); closePopover(); render();
        });
        return;
      }
      if (k === "sort") {
        const p = popover(tlBtn, `<div class="menu">
          <button class="mi ${!st.ui.tlGroupBy ? "on" : ""}" data-tlg="">按清单分组</button>
          <button class="mi ${st.ui.tlGroupBy === "priority" ? "on" : ""}" data-tlg="priority">按优先级分组</button>
        </div>`, { alignRight: true });
        p.querySelectorAll("[data-tlg]").forEach((b) => b.onclick = () => {
          st.ui.tlGroupBy = b.dataset.tlg || "";
          S.save(); closePopover(); render();
        });
        return;
      }
      if (k === "more") {
        const p = popover(tlBtn, `<div class="menu">
          <button class="mi" data-tlm="week">${st.settings.showWeek ? "隐藏周几" : "显示周几"}</button>
          <button class="mi" data-tlm="done">${st.settings.hideComplete ? "显示已完成" : "隐藏已完成"}</button>
          <button class="mi" data-tlm="arrange">${st.ui.tlArrange ? "隐藏安排面板" : "安排任务"}</button>
          <div class="sep"></div>
          <div class="mi has-sub">${icon("Ic.TaskOM.Print", 16)}打印<span class="mi-arrow"></span>
            <div class="submenu">
              <button class="mi" data-tlm="print">打印标题</button>
              <button class="mi" data-tlm="print-detail">打印标题和内容</button>
            </div>
          </div>
        </div>`, { alignRight: true });
        p.querySelectorAll("[data-tlm]").forEach((b) => b.onclick = () => {
          const m = b.dataset.tlm;
          closePopover();
          if (m === "week") st.settings.showWeek = !st.settings.showWeek;
          else if (m === "done") st.settings.hideComplete = !st.settings.hideComplete;
          else if (m === "arrange") st.ui.tlArrange = !st.ui.tlArrange;
          else if (m === "print") return openPrintPreview({ detail: false });
          else if (m === "print-detail") return openPrintPreview({ detail: true });
          S.save(); render();
        });
        return;
      }
    }
    /* 习惯：行内打卡 → 打开打卡弹窗（DisplayItemController.ShowHabitDetail → HabitCheckInWindow） */
    const sRow = e.target.closest(".hb-sec");
    if (sRow && !e.target.closest("button")) {
      e.stopPropagation();
      return toggleHabitSection(sRow.dataset.secid);
    }
    const sAdd = e.target.closest("[data-secadd]");
    if (sAdd) {
      e.stopPropagation();
      return openHabitDialog(null, sAdd.dataset.secadd);
    }
    const sMore = e.target.closest("[data-secmore]");
    if (sMore) {
      e.stopPropagation();
      return openSectionMenu(sMore, sMore.dataset.secmore);
    }
    const hck = e.target.closest("[data-habitck]");
    if (hck) {
      e.stopPropagation();
      const [hid, day] = hck.dataset.habitck.split("|");
      return openHabitCheckIn(hid, day, hck);
    }
    const hdcol = e.target.closest("[data-habitdate]");
    if (hdcol) {
      st.ui.habitDate = hdcol.dataset.habitdate;
      S.save();
      return renderHabits();
    }
    const hrow = e.target.closest("[data-habitrow]");
    if (hrow) {
      st.ui.selectedHabit = hrow.dataset.habitrow;
      st.ui.selectedTask = null;
      S.save();
      renderHabits();
      return renderDetail();
    }
    const hlm = e.target.closest("[data-habitlistmode]");
    if (hlm) { st.ui.habitDisplayMode = st.ui.habitDisplayMode ? 0 : 1; S.save(); return renderHabits(); }
    /* 习惯详情月历格点：左键打卡 / 取消（HabitDayCell.OnClick）；
       打卡成功后若开了「打卡后记录日志」且当天还没记录 → 弹日志窗（HabitService.CheckInHabit） */
    const hdd = e.target.closest("[data-hdday]");
    if (hdd) {
      const h = st.habits.find((x) => x.id === st.ui.selectedHabit);
      if (h) {
        const day = hdd.dataset.hdday;
        const on = S.toggleHabit(h.id, day);
        renderDetail();
        habitAfterCheckIn(h, day, on);
      }
      return;
    }
    const hle = e.target.closest("[data-hlogedit]");
    if (hle) {
      const h = st.habits.find((x) => x.id === st.ui.selectedHabit);
      if (h) openHabitLogEditor(h.id, hle.dataset.hlogedit, { isNew: false });
      return;
    }
    /* 打卡日志：展开 / 收起（HabitLogExpandConverter + HabitLogExpandAngelConverter） */
    const hlx = e.target.closest("[data-hlogexp]");
    if (hlx) {
      const row = hlx.closest(".hd-lg");
      const exp = row.classList.toggle("exp");
      hlx.querySelector("span").textContent = exp ? "收起" : "展开";
      return;
    }
    /* 打卡日志：删除（DeleteHabitRecordHint「确认删除{0}的打卡日志吗？删除后无法恢复。」） */
    const hlg = e.target.closest("[data-hlogdel]");
    if (hlg) {
      const h = st.habits.find((x) => x.id === st.ui.selectedHabit);
      if (h) {
        const day = hlg.dataset.hlogdel;
        const d = new Date(day + "T00:00:00");
        confirmDialog("删除打卡日志",
          `确认删除${Number(day.slice(5, 7))}月${Number(day.slice(8, 10))}日的打卡日志吗？删除后无法恢复。`,
          "删除", () => { S.habitReset(h.id, day); renderDetail(); toast("已删除"); });
      }
      return;
    }

    const hmo = e.target.closest("[data-habitmonth]");
    if (hmo) {
      const ym = st.ui.habitMonth || S.today().slice(0, 7);
      let y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) + Number(hmo.dataset.habitmonth);
      if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
      st.ui.habitMonth = `${y}-${S.pad(m)}`;
      S.save();
      return renderDetail();
    }
    
    const hst = e.target.closest("[data-habitstreak]");
    if (hst) { st.ui.habitStreakBest = !st.ui.habitStreakBest; S.save(); return renderDetail(); }

    
    const calSwitch = e.target.closest("[data-cal-switch]");
    if (calSwitch) {
      if (activePop && activePop.classList.contains("cv-pop-wrap")) return closePopover();
      const p = popover(calSwitch, calPillPop(), { cls: "cv-pop-wrap", alignRight: true });
      p.style.marginTop = "19px";   // 对应 VerticalOffset=25 减去默认 6
      return;
    }
    const calStep = e.target.closest("[data-calstep]");
    if (calStep) {
      const [kind, delta] = calStep.dataset.calstep.split(":");
      if (calStep.classList.contains("off")) return;
      if (kind === "day") st.ui.calMultiDays = calMultiDays() + Number(delta);
      else st.ui.calMultiWeeks = calMultiWeeks() + Number(delta);
      if (calMode() !== kind && calMode() !== (kind === "day" ? "multiday" : "multiweek")) {
        st.ui.calMode = kind === "day" ? "multiday" : "multiweek";
      }
      S.save();
      closePopover();
      render();
      const again = $("[data-cal-switch]");
      if (again) popover(again, calPillPop(), { cls: "cv-pop-wrap", alignRight: true });
      return;
    }
    const csnav = e.target.closest("[data-csnav]");
    if (csnav) {
      const d = Number(csnav.dataset.csnav);
      const base = calPivot ? new Date(calPivot) : new Date(st.ui.calCursor + "T00:00:00");
      if (d === 0) { calPivot = new Date(); }
      else { base.setDate(1); base.setMonth(base.getMonth() + d); calPivot = base; }
      return render();
    }
    const csday = e.target.closest("[data-csday]");
    if (csday) {
      const key = csday.dataset.csday;
      st.ui.calSelected = key;
      st.ui.calCursor = key;
      calPivot = new Date(key + "T00:00:00");
      S.save();
      return render();
    }
    const csg = e.target.closest("[data-csgroup]");
    if (csg) {
      const k = csg.dataset.csgroup;
      if (!st.ui.calFilterOpen) st.ui.calFilterOpen = { groups: true, lists: true, tags: true, filters: true, cals: true };
      st.ui.calFilterOpen[k] = !st.ui.calFilterOpen[k];
      S.save();
      return render();
    }
    const csf = e.target.closest("[data-csfilter]");
    if (csf) {
      const v = csf.dataset.csfilter;
      const f = calFilter();
      if (v === "all") { f.groups = []; f.lists = []; f.tags = []; f.filters = []; f.cals = []; }
      else {
        const i = v.indexOf(":");
        const g = v.slice(0, i), id = v.slice(i + 1);
        if (Array.isArray(f[g])) {
          const at = f[g].indexOf(id);
          if (at >= 0) f[g].splice(at, 1); else f[g].push(id);
        }
      }
      S.save();
      return render();
    }
    const cal = e.target.closest("[data-cal]");
    if (cal) {
      const mode = calMode();
      const c = new Date(st.ui.calCursor + "T00:00:00");
      const step = cal.dataset.cal === "prev" ? -1 : 1;
      if (cal.dataset.cal === "today") {
        c.setTime(Date.now());
        st.ui.calSelected = S.today();
      } else if (mode === "month") c.setMonth(c.getMonth() + step);
      else if (mode === "year") c.setFullYear(c.getFullYear() + step);
      else if (mode === "day") st.ui.calSelected = S.addDays(st.ui.calSelected || S.today(), step);
      else if (mode === "week") st.ui.calSelected = S.addDays(st.ui.calSelected || S.today(), step * 7);
      else if (mode === "agenda") st.ui.calSelected = S.addDays(st.ui.calSelected || S.today(), step * 30);
      else if (mode === "multiday") st.ui.calSelected = S.addDays(st.ui.calSelected || S.today(), step * calMultiDays());
      else if (mode === "multiweek") st.ui.calSelected = S.addDays(st.ui.calSelected || S.today(), step * 7 * calMultiWeeks());
      st.ui.calCursor = S.dateKey(c);
      return render();
    }
    if (e.target.closest(".cal-dock-up")) return openUpgradePro();
    const cmode = e.target.closest("[data-calmode]");
    if (cmode) {
      st.ui.calMode = cmode.dataset.calmode;
      S.save();
      closePopover();
      return render();
    }
    const ymonth = e.target.closest("[data-ymonth]");
    if (ymonth) {
      const y = new Date(st.ui.calCursor + "T00:00:00").getFullYear();
      st.ui.calCursor = S.dateKey(new Date(y, +ymonth.dataset.ymonth, 1));
      st.ui.calMode = "month";
      S.save();
      return render();
    }
    const calday = e.target.closest("[data-calday]");
    if (calday && !e.target.closest("[data-task]") && !e.target.closest("[data-calev]")) {
      st.ui.calSelected = calday.dataset.calday;
      if (calMode() === "year") st.ui.calMode = "month";
      S.save();
      return render();
    }

    const fact = e.target.closest("[data-focus-act]");    if (fact) {
      focusAction(fact.dataset.focusAct);
      renderFocus();
      fiSync();
      return;
    }
    const fc = e.target.closest("[data-focus]");
    if (fc) {
      const f = st.focus;
      const act = fc.dataset.focus;
      if (act === "shorter" || act === "longer") {
        const step = act === "shorter" ? -5 : 5;
        f.preset = Math.min(180, Math.max(5, f.preset + step));
        f.remain = f.preset * 60; f.elapsed = 0; f.running = false;
        f.phase = "waiting";
        stopFocusTicker();
        S.save();
        return renderFocus();
      }
      if (act === "toggle") {
        setFocusPhase(f.running ? "paused" : "running");
        if (f.running) startFocusTicker(); else stopFocusTicker();
        return renderFocus();
      }
      if (act === "reset") {
        f.running = false; stopFocusTicker();
        f.remain = f.preset * 60; f.elapsed = 0; f.phase = "waiting";
        S.save();
        return renderFocus();
      }
      if (act === "preset") {
        const opts = [25, 45, 60];
        const next = opts[(opts.indexOf(f.preset) + 1) % opts.length];
        f.preset = next; f.remain = next * 60; f.elapsed = 0; f.running = false; f.phase = "waiting";
        stopFocusTicker(); S.save(); return renderFocus();
      }
      return;
    }
    const fmode = e.target.closest("[data-focus-mode]");
    if (fmode) {
      const f = st.focus;
      f.mode = fmode.dataset.focusMode;
      f.running = false; stopFocusTicker();
      f.remain = f.preset * 60; f.elapsed = 0; f.phase = "waiting"; f.breakRemain = null;
      S.save();
      return renderFocus();
    }

    const th = e.target.closest("[data-theme-set]");
    if (th) {
      st.settings.theme = th.dataset.themeSet;
      if (th.dataset.accent) st.settings.accent = th.dataset.accent;
      if (th.dataset.themeKey) st.settings.themeKey = th.dataset.themeKey;
      st.settings.appearance.followSystem = th.dataset.themeSet === "system";
      return render();
    }
    const ac = e.target.closest("[data-accent]");
    if (ac) { st.settings.accent = ac.dataset.accent; return render(); }
    const tg = e.target.closest("[data-toggle]");
    if (tg) {
      const k = tg.dataset.toggle;
      if (k === "sound") st.settings.sound = !st.settings.sound;
      if (k === "weekstart") st.settings.weekStart = st.settings.weekStart === 1 ? 0 : 1;
      if (k === "smartparse") st.settings.smartParse = st.settings.smartParse === false;
      return render();
    }
    /* 设置里的 .st-sw 开关（data-more 指向 settings 字段，支持 smart.x / td.x 前缀） */
    const swEl = e.target.closest(".st-sw[data-more]");
    if (swEl) {
      const k = swEl.dataset.more;
      const path = k.split(".");
      let holder = st.settings;
      for (let i = 0; i < path.length - 1; i++) holder = holder[path[i]] || (holder[path[i]] = {});
      const leaf = path[path.length - 1];
      holder[leaf] = !holder[leaf];
      S.save();
      if (k === "autoStart" && window.__desk) window.__desk.autostart(!!st.settings.autoStart);
      if (k === "miniCalendar") renderSidebar();
      if (path[0] === "display") { renderSidebar(); renderView(); }
      if (st.ui.view === "settings") refreshSetPane();
      return;
    }

    const feat = e.target.closest("[data-feature]");
    if (feat) {
      const k = feat.dataset.feature;
      st.settings.features[k] = st.settings.features[k] === false;
      st.settings.featuresTouched = true;
      return render();
    }
    const exp = e.target.closest("[data-export]");
    if (exp) {
      const kind = exp.dataset.export;
      if (kind === "json") download(`onefordone-backup-${S.today()}.json`, S.exportJSON(), "application/json");
      if (kind === "md") download(`onefordone-${S.today()}.md`, S.exportMarkdown(), "text/markdown;charset=utf-8");
      if (kind === "csv") download(`onefordone-${S.today()}.csv`, S.exportCSV(), "text/csv;charset=utf-8");
      return;
    }
    if (e.target.closest("[data-import]")) return openImport();

    const km = e.target.closest("[data-kmode]");
    if (km) { st.ui.kanbanMode = km.dataset.kmode; S.save(); return renderKanban(); }

    /* 看板：列内添加任务 */
    const kadd = e.target.closest("[data-kadd]");
    if (kadd) {
      e.stopPropagation();
      const colId = kadd.dataset.kadd;
      const mode = st.ui.kanbanMode || "list";
      const m = openModal(`
        <div class="form-row"><label>任务</label><input class="mini-input wide" data-kname placeholder="要做什么？" /></div>`, {
        title: "添加任务",
        footer: `<button class="btn-ghost" data-kcancel>取消</button><button class="btn-primary" data-ksave>添加</button>`,
      });
      m.body.querySelector("[data-kname]").focus();
      m.foot.querySelector("[data-kcancel]").onclick = () => m.close();
      m.foot.querySelector("[data-ksave]").onclick = () => {
        const title = m.body.querySelector("[data-kname]").value.trim();
        if (!title) { toast("请输入任务标题"); return; }
        const patch = { title, listId: mode === "list" ? colId : st.ui.kanbanListId };
        if (mode === "column" && colId !== "__none__") patch.columnId = colId;
        S.addTask(patch);
        m.close(); render();
      };
      return;
    }

    const kcolmore = e.target.closest("[data-kcolmore]");
    if (kcolmore) {
      const l = S.listById(st.ui.kanbanListId);
      const cid = kcolmore.dataset.kcolmore;
      const colsArr = l.columns || [];
      const ci = colsArr.findIndex((c) => c.id === cid);
      const items = [
        ["rename", "重命名", "Ic.TaskOM.Edit"],
        ["addToLeft", "在左侧添加分组", "Ic.TaskOM.AddGroupLeft"],
        ["addToRight", "在右侧添加分组", "Ic.TaskOM.AddGroupRight"],
        ["move", "移动到", "Ic.ProjectList.MoveTo"],
      ];
      if (colsArr.length >= 1) items.push(["delete", "删除", "Ic.ProjectList.Delete"]);
      const p = popover(kcolmore, items.map(([k, label, ic]) =>
        `<div class="mi ${k === "delete" ? "danger" : ""}" data-kcolact="${k}">${icon(ic, 16)}<span>${label}</span></div>`).join(""), { alignRight: true });
      p.querySelectorAll("[data-kcolact]").forEach((row) => row.onclick = () => {
        const act = row.dataset.kcolact;
        if (act === "rename") { closePopover(); st.ui.kbRenCol = cid; renderKanban(); return; }
        if (act === "addToLeft" || act === "addToRight") {
          closePopover();
          st.ui.kbNewCol = { at: ci + 1 + (act === "addToRight" ? 1 : 0) };   // cols[0] 是「未分列」
          renderKanban();
          return;
        }
        if (act === "move") {
          const targets = visibleLists().filter((x) => x.id !== l.id);
          if (!targets.length) { closePopover(); toast("没有其他清单"); return; }
          const q = popover(kcolmore, targets.map((x) =>
            `<div class="mi" data-kcolmove="${x.id}"><span class="dot" style="background:${x.color}"></span><span>${esc(x.name)}</span></div>`).join(""), { alignRight: true });
          q.querySelectorAll("[data-kcolmove]").forEach((r) => r.onclick = () => {
            const to = S.listById(r.dataset.kcolmove);
            const col = (l.columns || []).find((c) => c.id === cid);
            if (col) {
              l.columns = (l.columns || []).filter((c) => c.id !== cid);
              to.columns = [...(to.columns || []), col];
              st.tasks.forEach((t) => { if (t.listId === l.id && t.columnId === cid) t.listId = to.id; });
            }
            closePopover(); S.save(); renderKanban();
          });
          return;
        }
        if (act === "delete") { closePopover(); kanbanDeleteColumn(l, cid); return; }
      });
      return;
    }

    const restore = e.target.closest("[data-restore-list]");
    if (restore) { S.updateList(restore.dataset.restoreList, { archived: false }); S.save(); return render(); }
    const clearlist = e.target.closest("[data-clearlist]");
    if (clearlist) {
      const id = clearlist.dataset.clearlist;
      if (confirm("永久删除该清单及其所有任务？")) {
        st.tasks = st.tasks.filter((t) => t.listId !== id);
        st.lists = st.lists.filter((l) => l.id !== id);
        S.save(); render();
      }
      return;
    }

    /* 倒数日：置顶 / 更多 / 类型筛选 */
    const cdpin = e.target.closest("[data-cdpin]");
    if (cdpin) {
      const c = st.countdowns.find((x) => x.id === cdpin.dataset.cdpin);
      if (c) { c.pinned = !c.pinned; S.save(); render(); }
      return;
    }
    const cdmore = e.target.closest("[data-cdmore]");
    if (cdmore) { openCdMore(cdmore.dataset.cdmore, cdmore); return; }
    const cdfilter = e.target.closest("[data-cdfiltermenu]");
    if (cdfilter) { openCdFilterMenu(cdfilter); return; }
    /* 日程时间线：今天 / 范围 */
    const tlt = e.target.closest("[data-tltoday]");
    if (tlt) {
      st.ui.tlAnchor = S.today();
      st.ui.calSelected = S.today();
      S.save(); render(); return;
    }
    const tlr = e.target.closest("[data-tlrange]");
    if (tlr) { openTimelineRange(tlr); return; }
  });

  
  const PFC_PRIO_COLOR = { 2: "#E13E39", 1: "#FAA80C", 3: "#4772FA" };   // GetPriorityColor
  function pfcPrioColor(p) { return PFC_PRIO_COLOR[p] || "rgba(25,25,25,0.4)"; }
  function pfcHabitDone(h) {
    return h.type === "count"
      ? (((h.logs || {})[S.today()] || 0) >= (h.target || 1))
      : (h.log || []).includes(S.today());
  }

  function openFocusTaskPicker(anchor) {
    const linkedTask = st.tasks.find((x) => x.id === st.focus.taskId && !x.completed) || null;
    const linkedHabit = st.habits.find((h) => h.id === st.focus.taskId) || null;
    const linked = linkedTask || linkedHabit;      /* 关联对象可能是任务或习惯 */
    const ui = {
      mode: st.focus.running && linked ? "detail" : "list",
      tab: "task", kw: "", proj: { kind: "today", id: null },
      sect: { task: true, habit: true }, more: {}, expand: {},
    };
    const p = popover(anchor, `<div class="pfc-host"></div>`, { cls: "pfc-pop" });
    p.style.padding = "0";

    /* 页签：只要有内容就出现（TryLoadTaskList 的 titles 拼接规则） */
    function tabs() {
      const out = [];
      const recent = pfcRecentIds();
      if (recent.length) out.push(["recent", "最近"]);
      out.push(["task", "任务"]);
      if (st.habits.filter((h) => !h.archived).length) out.push(["habit", "习惯"]);
      return out;
    }
    function pfcRecentIds() {
      const rows = (st.focus.log || []).slice()
        .sort((a, b) => `${b.date} ${b.start || ""}`.localeCompare(`${a.date} ${a.start || ""}`));
      const ids = [];
      for (const r of rows) {
        if (ids.length >= 6) break;
        if (r.taskId && !ids.includes(r.taskId) && st.tasks.some((t) => t.id === r.taskId)) ids.push(r.taskId);
      }
      return ids;
    }
    function projTasks() {
      const list = ui.proj.kind === "list"
        ? st.tasks.filter((t) => t.listId === ui.proj.id)
        : st.tasks.filter((t) => t.due === S.today() || (t.due && t.due < S.today() && !t.completed));
      return S.sortTasks(list.filter((t) => !t.completed || true));
    }

    function itemRow(o, type, level) {
      const isHabit = type === "habit";
      const label = isHabit ? o.name : o.title;
      const sel = !isHabit && st.focus.taskId === o.id;
      const done = isHabit ? pfcHabitDone(o) : !!o.completed;
      const color = pfcPrioColor(o.priority);
      const kids = !isHabit && (o.subtasks || []).length;
      const open = !!ui.expand[o.id];
      const time = isHabit ? "" : (o.due ? S.dueLabel(o.due, o.dueTime) : "");
      return `<div class="pfc-row" data-pfcpick="${type}:${o.id}">
        ${level ? `<span class="pfc-lv" style="width:${12 * level}px"></span>` : ""}
        <span class="pfc-c14">${kids ? `<button class="pfc-exp${open ? " on" : ""}" data-pfcexp="${o.id}">${icon("Ic.Common.DownArrow", 12)}</button>` : ""}</span>
        <span class="pfc-c20"><i class="pfc-ring" style="border-color:${color}">${sel ? `<i style="background:${color}"></i>` : ""}</i></span>
        <span class="pfc-name${done ? " done" : ""}">${esc(label || "无标题")}</span>
        <span class="pfc-time">${esc(time)}</span>
      </div>`;
    }
    function subRow(sub, parent) {
      return `<div class="pfc-row sub">
        <span class="pfc-lv" style="width:12px"></span>
        <span class="pfc-c14"></span>
        <span class="pfc-c20"><i class="pfc-ring" style="border-color:rgba(25,25,25,0.4)"></i></span>
        <span class="pfc-name${sub.done ? " done" : ""}">${esc(sub.title || "无标题")}</span>
        <span class="pfc-time"></span>
      </div>`;
    }
    function sectRow(id, name) {
      return `<div class="pfc-sec" data-pfcsec="${id}">
        <button class="pfc-sec-ar${ui.sect[id] ? " on" : ""}">${icon("Ic.Common.DownArrow", 12)}</button>
        <span>${esc(name)}</span></div>`;
    }

    /* 搜索：SearchHelper.KeyWordMatch —— 整串命中返回 1，逐词全部命中返回 2 */
    function matchScore(text, kw, keys) {
      const s = String(text || "").toLowerCase();
      if (!s) return 0;
      if (s.includes(kw)) return 1;
      let rest = s;
      for (const k of keys) {
        if (!rest.includes(k)) return 0;
        rest = rest.replace(k, "");
      }
      return keys.length ? 2 : 0;
    }
    function searchRows() {
      const kw = ui.kw.toLowerCase().trim();
      const keys = kw.split(" ").filter(Boolean);
      const hits = (arr, nameKey) => {
        const a = [], b = [];
        for (const o of arr) {
          const n = matchScore(o[nameKey], kw, keys);
          if (n === 1) a.push(o); else if (n === 2) b.push(o);
        }
        return a.concat(b);
      };
      const rows = [];
      const tks = hits(st.tasks.filter((t) => !t.completed || true), "title");
      if (tks.length) {
        rows.push({ k: "sec", id: "task", name: "任务", n: tks.length });
        const show = ui.sect.task ? (ui.more.task ? tks : tks.slice(0, 5)) : [];
        show.forEach((t) => rows.push({ k: "item", o: t, type: "task" }));
        if (ui.sect.task && tks.length > 5 && !ui.more.task) rows.push({ k: "more", id: "task" });
        rows.push({ k: "split" });
      }
      const hs = hits(st.habits.filter((h) => !h.archived), "name");
      if (hs.length) {
        rows.push({ k: "sec", id: "habit", name: "习惯", n: hs.length });
        const show = ui.sect.habit ? (ui.more.habit ? hs : hs.slice(0, 5)) : [];
        show.forEach((h) => rows.push({ k: "item", o: h, type: "habit" }));
        if (ui.sect.habit && hs.length > 5 && !ui.more.habit) rows.push({ k: "more", id: "habit" });
      }
      return rows;
    }
    function listRows() {
      if (ui.kw) return searchRows();
      const rows = [];
      if (ui.tab === "recent") {
        pfcRecentIds().forEach((id) => {
          const t = st.tasks.find((x) => x.id === id);
          if (t) rows.push({ k: "item", o: t, type: "task" });
        });
        return rows;
      }
      if (ui.tab === "habit") {
        const hs = st.habits.filter((h) => !h.archived)
          .slice().sort((a, b) => (pfcHabitDone(a) ? 1 : 0) - (pfcHabitDone(b) ? 1 : 0));
        hs.forEach((h) => rows.push({ k: "item", o: h, type: "habit" }));
        return rows;
      }
      projTasks().forEach((t) => rows.push({ k: "item", o: t, type: "task" }));
      return rows;
    }

    function rowHtml(r) {
      if (r.k === "sec") return sectRow(r.id, r.name);
      if (r.k === "split") return `<div class="pfc-split"></div>`;
      if (r.k === "more") return `<div class="pfc-more" data-pfcmore="${r.id}">查看更多</div>`;
      const html = [itemRow(r.o, r.type, 0)];
      if (r.type === "task" && ui.expand[r.o.id]) {
        (r.o.subtasks || []).forEach((s) => html.push(subRow(s, r.o)));
      }
      return html.join("");
    }

    function listHtml() {
      const ts = tabs();
      const rows = listRows();
      const projName = ui.proj.kind === "list" ? S.listById(ui.proj.id).name : "今天";
      const projIco = ui.proj.kind === "list"
        ? `<span class="pfc-pico" style="color:${S.listById(ui.proj.id).color}">${icon("Ic.ProjectList.List", 18)}</span>`
        : `<span class="pfc-pico">${icon("Ic.ProjectList.Today", 18)}</span>`;
      return `<div class="pfc-list">
        ${ts.length > 1 ? `<div class="pfc-gt">${ts.map(([k, n]) =>
          `<button class="pfc-tab${ui.tab === k ? " on" : ""}" data-pfctab="${k}">${n}</button>`).join("")}</div>` : ""}
        <div class="pfc-search">
          ${ui.kw ? `<button class="pfc-back" data-pfcexit>${icon("Ic.Common.DownArrow", 14)}</button>`
            : `<span class="pfc-sic">${icon("Ic.TaskOM.Search", 18)}</span>`}
          <input class="pfc-in" data-pfcin placeholder="搜索" value="${esc(ui.kw)}" />
          ${ui.kw ? `<button class="pfc-clr" data-pfcclear>${icon("Ic.Schedule.Abandon", 14)}</button>` : ""}
        </div>
        ${ui.kw || ui.tab !== "task" ? "" : `<div class="pfc-proj" data-pfcproj>${projIco}
          <span class="pfc-pname">${esc(projName)}</span>
          <span class="pfc-parrow">${icon("Ic.Common.DownArrow", 16)}</span></div>`}
        <div class="pfc-rows">${rows.length ? rows.map(rowHtml).join("") : emptyHtml()}</div>
      </div>`;
    }

    function emptyHtml() {
      return `<div class="pfc-empty"><span class="art">${icon("Ic.TaskList.Focus", 38)}</span>
        <div class="pfc-etitle">没有任务</div>
        <div class="pfc-edesc">试试切换清单查看或搜索</div></div>`;
    }

    function detailHtml() {
      const t = linked || {};
      const label = t.title || t.name || "无标题";
      const logs = (st.focus.log || []).filter((x) => x.taskId === t.id);
      const mins = logs.reduce((s, x) => s + (x.minutes || 0), 0);
      const pomos = logs.filter((x) => x.mode === "countdown").length;
      const est = t.estimatePomo || 0;
      const estMin = t.estimateMin || 0;
      return `<div class="pfc-detail">
        <div class="pfc-dbody">
          <div class="pfc-dtitle">${esc(label)}</div>
          <div class="pfc-dsum"><span class="pfc-dsum-l">已专注</span>
            ${pomos > 0 ? `${icon("Ic.TaskList.Pomo", 13)}<b>${pomos}</b>${est > 0 ? `<span class="pfc-dslash">/</span><em>${est}</em>` : ""}` : ""}
            ${mins >= 30 ? `${icon("Ic.TaskList.Focus", 13)}<b>${mins} 分钟</b>${estMin > 0 ? `<span class="pfc-dslash">/</span><em>${estMin} 分钟</em>` : ""}` : ""}
          </div>
          ${t.note ? `<div class="pfc-dcontent">${esc(t.note)}</div>` : ""}
          ${(t.subtasks || []).length ? `<div class="pfc-ditems">${t.subtasks.map((x, i) => `
            <label class="pfc-ditem"><input type="checkbox" data-pfcdsub="${i}" ${x.done ? "checked" : ""} />
              <span class="${x.done ? "done" : ""}">${esc(x.title)}</span></label>`).join("")}</div>` : ""}
        </div>
        <div class="pfc-dfoot">
          <button class="pfc-dsave" data-pfcdone>${st.focus.mode === "stopwatch" ? "完成并结束计时" : "完成"}</button>
          <button class="pfc-dother" data-pfcdother>选择其他</button>
        </div>
      </div>`;
    }

    function render() {
      p.querySelector(".pfc-host").innerHTML = ui.mode === "detail" ? detailHtml() : listHtml();
      bind();
    }

    function pick(type, id) {
      st.focus.taskId = id;
      S.save(); closePopover(); renderFocus();
      toast(type === "habit" ? "已关联习惯" : "已关联任务");
    }

    function bind() {
      const host = p.querySelector(".pfc-host");
      host.querySelectorAll("[data-pfctab]").forEach((b) => b.onclick = () => {
        ui.tab = b.dataset.pfctab; ui.kw = ""; render();
      });
      host.querySelectorAll("[data-pfcsec]").forEach((b) => b.onclick = () => {
        const k = b.dataset.pfcsec; ui.sect[k] = !ui.sect[k]; render();
      });
      host.querySelectorAll("[data-pfcmore]").forEach((b) => b.onclick = () => {
        ui.more[b.dataset.pfcmore] = true; render();
      });
      host.querySelectorAll("[data-pfcexp]").forEach((b) => b.onclick = (e) => {
        e.stopPropagation();
        const id = b.dataset.pfcexp; ui.expand[id] = !ui.expand[id]; render();
        const inp = p.querySelector("[data-pfcin]");
        if (inp) inp.focus();
      });
      host.querySelectorAll("[data-pfcpick]").forEach((b) => b.onclick = () => {
        const [type, id] = b.dataset.pfcpick.split(":");
        pick(type, id);
      });
      host.querySelectorAll("[data-pfcdsub]").forEach((b) => b.onchange = () => {
        const i = Number(b.dataset.pfcdsub);
        if (linked && linked.subtasks[i]) {
          linked.subtasks[i].done = b.checked;
          S.save(); renderFocus(); render();
        }
      });
      host.querySelectorAll("[data-pfcdone]").forEach((b) => b.onclick = () => {
        if (!linked) return;
        /* 任务 → 标记完成；习惯 → 补上今天的打卡 */
        if (linkedHabit) S.toggleHabit(linkedHabit.id, S.today());
        else S.updateTask(linked.id, { completed: true, doneAt: new Date().toISOString() });
        stopFocusTicker();
        st.focus.running = false; st.focus.phase = "waiting";
        S.save(); closePopover(); renderFocus();
        toast(linkedHabit ? "已打卡并结束专注" : "已完成任务并结束专注");
      });
      host.querySelectorAll("[data-pfcdother]").forEach((b) => b.onclick = () => {
        ui.mode = "list"; render();
      });
      host.querySelectorAll("[data-pfcexit]").forEach((b) => b.onclick = () => {
        ui.kw = ""; render();
      });
      host.querySelectorAll("[data-pfcclear]").forEach((b) => b.onclick = () => {
        ui.kw = ""; render();
        const inp = p.querySelector("[data-pfcin]");
        if (inp) inp.focus();
      });
      const inp = host.querySelector("[data-pfcin]");
      if (inp) {
        inp.oninput = () => {
          ui.kw = inp.value;
          /* 只重画列表，避免输入框重建丢焦点 */
          const rows = p.querySelector(".pfc-rows");
          const html = listRows().map(rowHtml).join("");
          if (rows) rows.innerHTML = html || emptyHtml();
          /* 搜索态下左侧图标 / 清除按钮 / 项目行随关键字切换 */
          const sg = p.querySelector(".pfc-search");
          if (sg) {
            const searching = !!ui.kw;
            const left = sg.querySelector(".pfc-sic, .pfc-back");
            if (left && searching && left.classList.contains("pfc-sic")) {
              const btn = document.createElement("button");
              btn.className = "pfc-back"; btn.setAttribute("data-pfcexit", "");
              btn.innerHTML = icon("Ic.Common.DownArrow", 14);
              left.replaceWith(btn);
            } else if (left && !searching && left.classList.contains("pfc-back")) {
              const sp = document.createElement("span");
              sp.className = "pfc-sic"; sp.innerHTML = icon("Ic.TaskOM.Search", 18);
              left.replaceWith(sp);
            }
            let clr = sg.querySelector(".pfc-clr");
            if (searching && !clr) {
              clr = document.createElement("button");
              clr.className = "pfc-clr"; clr.setAttribute("data-pfcclear", "");
              clr.innerHTML = icon("Ic.Schedule.Abandon", 14);
              sg.appendChild(clr);
            } else if (!searching && clr) clr.remove();
          }
          const proj = p.querySelector(".pfc-proj");
          if (proj) proj.style.display = ui.kw ? "none" : "";
          bind();
          const again = p.querySelector("[data-pfcin]");
          if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
        };
      }
      const pr = host.querySelector("[data-pfcproj]");
      if (pr) pr.onclick = (e) => {
        e.stopPropagation();
        const old = pr.querySelector(".pfc-projlist");
        if (old) { old.remove(); return; }
        const el = document.createElement("div");
        el.className = "pfc-projlist";
        const rows = [["today", null, "今天", "#4772FA"], ["list", "inbox", "收集箱", "#4772FA"]]
          .concat(st.lists.filter((l) => !l.archived && l.id !== "inbox")
            .map((l) => ["list", l.id, l.name, l.color || "#4772FA"]));
        el.innerHTML = rows.map(([kind, id, name, color]) =>
          `<button class="pfc-plitem${(ui.proj.kind === kind && ui.proj.id === id) ? " on" : ""}"
            data-pfcpl="${kind}:${id || ""}"><i class="pfc-pldot" style="background:${color}"></i>${esc(name)}</button>`).join("");
        pr.appendChild(el);
        el.querySelectorAll("[data-pfcpl]").forEach((b) => b.onclick = (ev) => {
          ev.stopPropagation();
          const [kind, id] = b.dataset.pfcpl.split(":");
          ui.proj = { kind, id: id || null };
          ui.tab = "task";
          render();
        });
      };
    }

    render();
  }

  
  function openTaskPomoSet(taskId, at) {
    const t = st.tasks.find((x) => x.id === taskId);
    if (!t) return;
    let panel = "menu";
    let typePomo = !(t.estimateMin > 0);
    let cnt = t.estimatePomo || 0;
    let hh = Math.floor((t.estimateMin || 0) / 60), mm = (t.estimateMin || 0) % 60;
    const p = popover(null, "", { at, cls: "pset" });
    const row = (k, txt) => `<button class="ps-row" data-ps="${k}">${txt}</button>`;
    const paint = () => {
      if (panel === "menu") {
        p.innerHTML = `<div class="ps-menu">
          ${row("pomo", "开始番茄专注")}
          ${row("timing", "开始正计时")}
          <div class="ps-sep"></div>
          ${row("est", "预计番茄 / 时长")}
        </div>`;
      } else {
        p.innerHTML = `<div class="ps-est">
          <button class="ps-type" data-pstype>${typePomo ? "预计番茄" : "预计时长"}<span class="ps-chev">${icon("Ic.Common.DownArrow", 12)}</span></button>
          ${typePomo ? `<div class="ps-line"><input class="ps-num" data-pscnt maxlength="3" value="${cnt}" /><span>个番茄</span></div>`
            : `<div class="ps-line ps-dur"><input class="ps-num sm" data-pshh maxlength="5" value="${hh}" /><span>小时</span>
               <input class="ps-num sm" data-psmm maxlength="2" value="${mm}" /><span>分钟</span></div>`}
          <div class="ps-foot"><button class="ps-save" data-pssave>确定</button><button class="ps-cancel" data-pscancel>取消</button></div>
        </div>`;
      }
      bind();
    };
    const bind = () => {
      p.querySelectorAll("[data-ps]").forEach((b) => b.onclick = () => {
        const k = b.dataset.ps;
        if (k === "est") { panel = "est"; paint(); return; }
        /* 开始专注：关联任务并把计时器拉起来（TaskPomoSetDialog.OnStartFocusClick） */
        st.focus.taskId = t.id;
        st.focus.mode = k === "pomo" ? "countdown" : "stopwatch";
        st.focus.remain = (st.focus.preset || 25) * 60;
        st.focus.elapsed = 0;
        st.focus.phase = "running";
        st.focus.running = true;
        S.save();
        closePopover();
        navigate("focus");
        startFocusTicker();
        toast(k === "pomo" ? "开始番茄专注" : "开始正计时");
      });
      const ty = p.querySelector("[data-pstype]");
      if (ty) ty.onclick = () => {
        const m = document.createElement("div");
        m.className = "ps-typemenu";
        m.innerHTML = ["预计番茄", "预计时长"].map((n, i) =>
          `<button class="pitem" data-pst="${i}">${n}</button>`).join("");
        if (!p.querySelector(".ps-typemenu")) {
          ty.parentElement.appendChild(m);
          m.querySelectorAll("[data-pst]").forEach((b) => b.onclick = (e) => {
            e.stopPropagation();
            typePomo = b.dataset.pst === "0";
            paint();
          });
        }
      };
      const sv = p.querySelector("[data-pssave]");
      if (sv) sv.onclick = () => {
        const c = p.querySelector("[data-pscnt]");
        const h = p.querySelector("[data-pshh]");
        const mi = p.querySelector("[data-psmm]");
        S.updateTask(t.id, {
          estimatePomo: typePomo ? Math.max(0, Math.min(999, parseInt(c ? c.value : 0, 10) || 0)) : 0,
          estimateMin: typePomo ? 0 : Math.max(0, Math.min(99999, (parseInt(h ? h.value : 0, 10) || 0) * 60 + (parseInt(mi ? mi.value : 0, 10) || 0))),
        });
        closePopover();
        render();
        toast("已保存预估");
      };
      const cc = p.querySelector("[data-pscancel]");
      if (cc) cc.onclick = () => { panel = "menu"; paint(); };
    };
    paint();
  }

  
  function openListMenu(id, anchorEl) {
    const l = st.lists.find((x) => x.id === id);
    if (!l || !anchorEl) return;
    const p = popover(anchorEl, `<div class="menu">
      <button class="mi" data-lm="edit">编辑</button>
      <button class="mi" data-lm="pin">${l.pinned ? "取消置顶" : "置顶"}</button>
      <button class="mi" data-lm="duplicate">复制</button>
      <button class="mi" data-lm="share">共享</button>
      <button class="mi" data-lm="newwin">打开新窗口</button>
      <button class="mi" data-lm="archive">${l.archived ? "取消归档" : "归档"}</button>
      <button class="mi danger" data-lm="delete">删除</button>
    </div>`, { cls: "listmenu" });
    p.querySelectorAll("[data-lm]").forEach((b) => b.onclick = () => {
      const k = b.dataset.lm;
      closePopover();
      if (k === "edit") return openListDialog(id);
      if (k === "pin") { l.pinned = !l.pinned; S.save(); render(); return; }
      if (k === "duplicate") {
        const copy = S.addList(`${l.name} 副本`, l.color, l.groupId);
        st.tasks.filter((t) => t.listId === id).forEach((t) => {
          const n = { ...JSON.parse(JSON.stringify(t)), id: S.uid("t"), listId: copy.id, sub: [] };
          st.tasks.push(n);
        });
        S.save(); render(); toast("已复制清单"); return;
      }
      if (k === "share") return openShareDialog(id);
      if (k === "newwin") return window.open(`${location.pathname}?view=list&list=${encodeURIComponent(id)}`, "_blank");
      if (k === "archive") {
        l.archived = !l.archived;
        if (l.archived && st.ui.view === "list" && st.ui.listId === id) st.ui.view = "today";
        S.save(); render(); toast(l.archived ? "已归档" : "已取消归档"); return;
      }
      if (k === "delete") {
        if (!confirm(`删除清单「${l.name}」及其下 ${st.tasks.filter((t) => t.listId === id).length} 个任务？`)) return;
        st.tasks = st.tasks.filter((t) => t.listId !== id);
        st.lists = st.lists.filter((x) => x.id !== id);
        if (st.ui.listId === id) { st.ui.view = "today"; st.ui.listId = null; }
        S.save(); render();
      }
    });
  }

  
  function openListDialog(id, groupId) {
    const l = id ? st.lists.find((x) => x.id === id) : null;
    const VIEW_TYPES = [
      { k: "list", ic: "Ic.TaskOM.ListView", tip: "列表视图" },
      { k: "kanban", ic: "Ic.TaskOM.KanbanView", tip: "看板视图" },
      { k: "timeline", ic: "Ic.TaskOM.TimelineView", tip: "时间线视图" },
    ];
    let color = l ? l.color : ACCENTS[0];
    let emoji = l && l.icon && l.icon !== "list" ? l.icon : "";
    let viewType = (l && l.view) || "list";
    const m = openModal(`
      <div class="lp-wrap">
        <div class="lp-main">
          <div class="lp-title">${l ? "编辑清单" : "新建清单"}</div>
          <div class="lp-input">
            <button class="lp-emoji" data-lpemoji title="选择图标">${
              emoji ? `<b>${esc(emoji)}</b>` : icon("Ic.ProjectList.List", 20)
            }</button>
            <input class="lp-name" data-lpname value="${l ? esc(l.name) : ""}" placeholder="清单名称" maxlength="64" />
          </div>
          <div class="lp-row"><span class="lp-k">颜色</span>
            <div class="swatches">${ACCENTS.map((c) => `<button class="swatch ${color === c ? "on" : ""}" data-lpcolor="${c}" style="background:${c};color:${c}"></button>`).join("")}</div>
          </div>
          <div class="lp-row"><span class="lp-k">视图</span>
            <div class="lp-views">${VIEW_TYPES.map((v) => `<button class="lp-view ${viewType === v.k ? "on" : ""}" data-lpview="${v.k}" title="${v.tip}">${icon(v.ic, 22)}</button>`).join("")}</div>
          </div>
          <div class="lp-row"><span class="lp-k">清单分组</span>
            <select class="mini-select wide" data-lpgroup>
              <option value="">不分组</option>
              ${st.groups.map((g) => `<option value="${g.id}" ${((l && l.groupId) || groupId) === g.id ? "selected" : ""}>${esc(g.name)}</option>`).join("")}
            </select>
          </div>
          <label class="lp-check"><input type="checkbox" data-lpinsmart ${l && l.hideInSmart ? "checked" : ""} /><span>不在智能清单中显示</span></label>
        </div>
        <div class="lp-side"><div class="lp-preview"><span class="lp-pname">${esc(l ? l.name : "清单")}</span></div></div>
      </div>`, {
      cls: "lp-modal",
      footer: `<button class="btn-ghost" data-lpcancel>取消</button><button class="btn-primary" data-lpsave>保存</button>`,
    });
    const nameInput = m.body.querySelector("[data-lpname]");
    const pname = m.body.querySelector(".lp-pname");
    nameInput.addEventListener("input", () => { pname.textContent = nameInput.value || "清单"; });

    
    m.body.querySelector("[data-lpemoji]").onclick = (e) => {
      e.stopPropagation();
      const btn = e.currentTarget;
      openEmojiPicker(btn, (em) => {
        emoji = em;
        btn.innerHTML = emoji ? `<b>${esc(emoji)}</b>` : icon("Ic.ProjectList.List", 20);
      }, { value: emoji });
    };
    m.body.querySelectorAll("[data-lpcolor]").forEach((b) => b.onclick = () => {
      color = b.dataset.lpcolor;
      m.body.querySelectorAll("[data-lpcolor]").forEach((x) => x.classList.toggle("on", x === b));
    });
    m.body.querySelectorAll("[data-lpview]").forEach((b) => b.onclick = () => {
      viewType = b.dataset.lpview;
      m.body.querySelectorAll("[data-lpview]").forEach((x) => x.classList.toggle("on", x === b));
    });
    m.foot.querySelector("[data-lpcancel]").onclick = () => m.close();
    m.foot.querySelector("[data-lpsave]").onclick = () => {
      const name = nameInput.value.trim();
      if (!name) { toast("清单名称不能为空"); return; }
      const gid = m.body.querySelector("[data-lpgroup]").value || null;
      const hideInSmart = m.body.querySelector("[data-lpinsmart]").checked;
      const patch = { name, color, groupId: gid, icon: emoji || "list", view: viewType, hideInSmart };
      if (l) Object.assign(l, patch);
      else {
        const nl = S.addList(name, color, gid);
        Object.assign(nl, patch);
        st.ui.view = "list"; st.ui.listId = nl.id;
      }
      S.save(); m.close(); render();
    };
  }

  
  function openTagMenu(name, anchorEl) {
    if (!anchorEl) return;
    const tg = st.tags.find((x) => x.name === name);
    const isSub = !!(tg && tg.parent);
    const canMerge = st.tags.length > 1;
    const p = popover(anchorEl, `<div class="menu">
      <button class="mi" data-tgm="edit">编辑</button>
      <button class="mi" data-tgm="pin">${tg && tg.pinned ? "取消置顶" : "置顶"}</button>
      ${isSub ? "" : `<button class="mi" data-tgm="subtag">添加子标签</button>`}
      ${canMerge ? `<button class="mi" data-tgm="merge">合并标签到…</button>` : ""}
      <button class="mi" data-tgm="newwin">打开新窗口</button>
      <button class="mi danger" data-tgm="delete">删除</button>
    </div>`, { cls: "tagmenu" });
    p.querySelectorAll("[data-tgm]").forEach((b) => b.onclick = () => {
      const k = b.dataset.tgm;
      closePopover();
      if (k === "edit") return openTagDialog(name);
      if (k === "pin") { if (tg) tg.pinned = !tg.pinned; S.save(); render(); return; }
      if (k === "subtag") return openSubTagDialog(name);
      if (k === "merge") return openMergeTagDialog(name);
      if (k === "newwin") return window.open(`${location.pathname}?view=tag&tag=${encodeURIComponent(name)}`, "_blank");
      if (k === "delete") {
        if (!confirm(`删除标签「${name}」？任务上的该标签也会移除。`)) return;
        S.removeTag(name);
        if (st.ui.tag === name) st.ui.view = "today";
        render();
      }
    });
  }

  /* 添加子标签（ProjectListView.AddSubTag → 同一个 AddOrEditTagWindow，
     LoadAddSub 只是把父标签预选中：where t == _addSubParentTag || !t.IsChild()） */
  function openSubTagDialog(parent) {
    openTagDialog(null, { parent });
  }

  /* 合并标签到…（ProjectListView.MergeTag → 选择目标标签后 MergeTags） */
  function openMergeTagDialog(from) {
    const others = st.tags.filter((x) => x.name !== from);
    const m = openModal(`
      <div class="form-note">「${esc(from)}」下的任务会全部改挂到目标标签，原标签随后被删除。</div>
      <div class="form-row"><label>目标标签</label>
        <select class="mini-select wide" data-mgtarget>${others.map((x) => `<option value="${esc(x.name)}">${esc(x.name)}</option>`).join("")}</select>
      </div>`, {
      title: "合并标签到…",
      footer: `<button class="btn-ghost" data-mgcancel>取消</button><button class="btn-primary" data-mgsave>合并</button>`,
    });
    m.foot.querySelector("[data-mgcancel]").onclick = () => m.close();
    m.foot.querySelector("[data-mgsave]").onclick = () => {
      const to = m.body.querySelector("[data-mgtarget]").value;
      S.mergeTags(from, to);
      if (st.ui.tag === from) st.ui.tag = to;
      m.close(); render(); toast(`已合并到「${to}」`);
    };
  }

  
  const TAG_EMOJI_HEAD = /^(\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*)/u;
  function splitTagEmoji(name) {
    const s = String(name || "");
    const m = s.match(TAG_EMOJI_HEAD);
    return m ? [m[1], s.slice(m[1].length)] : ["", s];
  }
  const TAG_COLORS = ["#FF6161", "#FFAC38", "#FFD324", "#E6EA49", "#35D870", "#4CA1FF", "#6E75F4"];
  const TAG_EMOJIS = ["🏷️", "💼", "🏠", "📚", "🎯", "❤️", "⭐", "🚀", "💡", "🎵", "✈️", "🍀",
    "🔥", "☕", "🎨", "🧠", "💰", "🏃", "🌱", "🎁", "📌", "🔔", "🗂️", "📝"];

  function openTagDialog(name, opt = {}) {
    const tg = name ? st.tags.find((x) => x.name === name) : null;
    const hasChild = !!(tg && st.tags.some((x) => x.parent === tg.name));
    let color = tg ? (tg.color || TAG_COLORS[0]) : TAG_COLORS[Math.floor(Math.random() * TAG_COLORS.length)];
    const [oldEmoji, oldText] = splitTagEmoji(tg ? tg.name : "");
    let emoji = oldEmoji;
    let parent = tg ? (tg.parent || "") : (opt.parent || "");
    const showParent = !hasChild;   // 父标签自身不能挂上级

    const swatches = [
      `<button class="tg-sw none ${color === "transparent" ? "on" : ""}" data-tgcol="transparent" title="无颜色"></button>`,
      ...TAG_COLORS.map((c) => `<button class="tg-sw ${color.toLowerCase() === c.toLowerCase() ? "on" : ""}" data-tgcol="${c}" style="--c:${c}"></button>`),
      `<button class="tg-sw add" data-tgcustom title="自定义颜色">${icon("Ic.ProjectList.Add", 12)}</button>`,
    ].join("");

    const m = openModal(`
      <div class="tg-input">
        <button class="tg-emoji" data-tgemoji title="选择图标">
          <span class="tg-emj">${emoji ? esc(emoji) : ""}</span>
          <span class="tg-ico">${icon("Ic.ProjectList.Tag", 18)}</span>
          <span class="tg-ico2">${icon("Ic.TaskDetail.Emoji", 18)}</span>
        </button>
        <span class="tg-div"></span>
        <input data-tgname maxlength="64" placeholder="名称" value="${esc(oldText)}" />
        <input type="color" class="tg-native" data-tgnative value="${/^#[0-9a-f]{6}$/i.test(color) ? color : TAG_COLORS[0]}" />
      </div>
      <div class="tg-hint" data-tghint></div>
      <div class="tg-row tg-colors-row">
        <span class="tg-rowlab">颜色</span>
        <div class="tg-colors">${swatches}</div>
      </div>
      ${showParent ? `<div class="tg-row tg-parent-row">
        <span class="tg-rowlab">上级标签</span>
        <select class="tg-select" data-tgparent>
          <option value="">无</option>
          ${st.tags.filter((x) => !x.parent && (!tg || x.name !== tg.name)).map((x) =>
            `<option value="${esc(x.name)}" ${parent === x.name ? "selected" : ""}>${esc(x.name)}</option>`).join("")}
        </select>
      </div>` : ""}`, {
      cls: "tg-modal",
      title: tg ? "编辑标签" : "添加标签",
      footer: `<button class="tg-btn" data-tgsave disabled>保存</button><button class="tg-btn ghost" data-tgcancel>取消</button>`,
    });

    const inp = m.body.querySelector("[data-tgname]");
    const hint = m.body.querySelector("[data-tghint]");
    const saveBtn = m.foot.querySelector("[data-tgsave]");
    const nameEl = m.body.querySelector(".tg-emj");
    const icoEl = m.body.querySelector(".tg-ico");

    const label = () => (emoji + inp.value).trim();
    
    const check = (showEmpty = false) => {
      const v = label();
      let msg = "";
      if (!v) { if (showEmpty) msg = "标签名称不能为空"; }
      else if (/[\\/"#：*?>|< ]/.test(inp.value)) msg = '标签名称不能包含下列字符 \\ / " # ： * ? > < | 空格';
      else if (st.tags.some((x) => x.name.toLowerCase() === v.toLowerCase() && (!tg || x.name !== tg.name))) msg = "标签名称已存在";
      hint.textContent = msg;
      hint.classList.toggle("on", !!msg);
      saveBtn.disabled = !v || !!msg;
      return !saveBtn.disabled;
    };

    const paint = () => {
      nameEl.textContent = emoji;
      nameEl.style.display = emoji ? "" : "none";
      icoEl.style.display = emoji ? "none" : "";
      m.body.querySelectorAll("[data-tgcol]").forEach((b) =>
        b.classList.toggle("on", (b.dataset.tgcol || "").toLowerCase() === color.toLowerCase()));
    };

    inp.addEventListener("input", check);
    inp.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); if (check()) saveBtn.click(); }
    });
    m.body.querySelector("[data-tgemoji]").onclick = () => openTagEmojiPicker(m.body.querySelector("[data-tgemoji]"), (em) => {
      emoji = em; paint();
    });
    m.body.querySelectorAll("[data-tgcol]").forEach((b) => b.onclick = () => {
      color = b.dataset.tgcol; paint();
    });
    const native = m.body.querySelector("[data-tgnative]");
    m.body.querySelector("[data-tgcustom]").onclick = () => native.click();
    native.oninput = () => { color = native.value; paint(); };
    if (showParent) m.body.querySelector("[data-tgparent]").onchange = (e) => { parent = e.target.value; };

    m.foot.querySelector("[data-tgcancel]").onclick = () => m.close();
    saveBtn.onclick = () => {
      if (!check()) return;
      const v = label();
      if (tg) {
        const old = tg.name;
        tg.name = v; tg.color = color; tg.parent = showParent ? (parent || null) : null;
        st.tasks.forEach((t) => { t.tags = (t.tags || []).map((x) => (x === old ? v : x)); });
        st.tags.forEach((x) => { if (x.parent === old) x.parent = v; });
        if (st.ui.tag === old) st.ui.tag = v;
      } else {
        S.addTag(v, parent || null, color);
        if (opt.select) { st.ui.view = "tag"; st.ui.tag = v; }
      }
      m.close();
      if (opt.onSaved) opt.onSaved(v);
      S.save(); render();
    };

    check();
    paint();
    inp.focus();
    inp.select();
  }

  
  const EMOJI_CATS = [
    { k: "PeopleAndBody", t: "表情与人物", ic: "IcEmojiKeyPeopleAndBody", e: [
      ["😀","笑脸 开心"],["😃","笑 开心"],["😄","大笑 开心"],["😁","露齿"],["😆","大笑"],["😅","汗 笑"],
      ["😂","笑哭"],["🤣","笑翻"],["😊","微笑 害羞"],["😇","天使"],["🙂","微笑"],["🙃","倒脸"],
      ["😉","眨眼"],["😍","喜欢 爱心眼"],["🥰","爱你"],["😘","飞吻"],["😋","好吃"],["😜","调皮"],
      ["🤔","思考"],["🤗","拥抱"],["🤩","星星眼 兴奋"],["🥳","庆祝"],["😎","酷 墨镜"],["😭","哭"],
      ["😡","生气"],["😱","惊恐"],["😴","睡觉"],["🤒","生病"],["👍","赞 好"],["👎","差"],
      ["👏","鼓掌"],["🙏","拜托 感谢"],["💪","加油 肌肉"],["🤝","握手"],["👋","挥手 你好"] ] },
    { k: "AnimalsAndNature", t: "动物与自然", ic: "IcEmojiKeyAnimalsAndNature", e: [
      ["🐶","狗"],["🐱","猫"],["🐭","老鼠"],["🐹","仓鼠"],["🐰","兔子"],["🦊","狐狸"],["🐻","熊"],
      ["🐼","熊猫"],["🐨","考拉"],["🐯","老虎"],["🦁","狮子"],["🐮","牛"],["🐷","猪"],["🐸","青蛙"],
      ["🐵","猴子"],["🐔","鸡"],["🐧","企鹅"],["🐦","鸟"],["🦄","独角兽"],["🐝","蜜蜂"],["🦋","蝴蝶"],
      ["🌸","樱花 花"],["🌻","向日葵"],["🌹","玫瑰"],["🌱","苗 生长"],["🌲","树"],["🌵","仙人掌"],
      ["🍀","四叶草 幸运"],["🌈","彩虹"],["☀️","太阳 晴"],["🌙","月亮 夜"],["⭐","星"] ] },
    { k: "FoodAndDrink", t: "食物与饮品", ic: "IcEmojiKeyFoodAndDrink", e: [
      ["🍎","苹果"],["🍊","橘子"],["🍋","柠檬"],["🍌","香蕉"],["🍉","西瓜"],["🍇","葡萄"],["🍓","草莓"],
      ["🍒","樱桃"],["🍑","桃子"],["🍍","菠萝"],["🥝","猕猴桃"],["🍅","番茄"],["🥑","牛油果"],["🥦","西兰花"],
      ["🥕","胡萝卜"],["🌽","玉米"],["🍞","面包"],["🥐","可颂"],["🧀","奶酪"],["🍳","煎蛋 早餐"],["🍔","汉堡"],
      ["🍟","薯条"],["🍕","披萨"],["🍜","面"],["🍣","寿司"],["🍰","蛋糕"],["🍩","甜甜圈"],["🍪","饼干"],
      ["🍫","巧克力"],["🍿","爆米花"],["☕","咖啡"],["🍵","茶"],["🍺","啤酒"],["🍷","红酒"] ] },
    { k: "Activities", t: "活动", ic: "IcEmojiKeyActivities", e: [
      ["⚽","足球"],["🏀","篮球"],["🏈","橄榄球"],["⚾","棒球"],["🎾","网球"],["🏐","排球"],["🏓","乒乓"],
      ["🏸","羽毛球"],["🥊","拳击"],["🎯","靶 目标"],["🎳","保龄球"],["🎮","游戏 手柄"],["🎲","骰子"],
      ["🎨","画画 设计"],["🎬","电影"],["🎤","麦克风 唱歌"],["🎧","耳机 音乐"],["🎵","音符 音乐"],
      ["🎸","吉他"],["🎹","钢琴"],["🏆","奖杯"],["🥇","金牌"],["🎁","礼物"],["🎉","庆祝 彩带"],
      ["🎊","彩球"],["🎈","气球"],["🎂","生日蛋糕"] ] },
    { k: "TravelAndPlaces", t: "旅行与地点", ic: "IcEmojiKeyTravelAndPlaces", e: [
      ["🚗","汽车 开车"],["🚕","出租车"],["🚌","公交"],["🚑","救护车"],["🚒","消防车"],["🚓","警车"],
      ["🚚","货车"],["🚲","自行车"],["🛵","摩托"],["✈️","飞机 旅行"],["🚀","火箭 上线"],["🚁","直升机"],
      ["⛵","帆船"],["🚢","轮船"],["🏠","家 房子"],["🏢","公司 楼"],["🏥","医院"],["🏫","学校"],
      ["🏨","酒店"],["⛰️","山"],["🏖️","海滩"],["🏕️","露营"],["🗽","自由女神"],["🗼","东京塔"],
      ["🎡","摩天轮"],["🎢","过山车"],["🌍","地球"],["🌋","火山"] ] },
    { k: "Objects", t: "物品", ic: "IcEmojiKeyObjects", e: [
      ["💡","灯泡 想法"],["🔦","手电"],["📱","手机"],["💻","电脑"],["⌨️","键盘"],["🖥️","显示器"],
      ["🖨️","打印机"],["📷","相机"],["📹","摄像机"],["🎥","摄影机"],["📞","电话"],["📺","电视"],
      ["📻","收音机"],["⏰","闹钟 提醒"],["⌚","手表"],["💰","钱 工资"],["💳","银行卡"],["💎","钻石"],
      ["🔑","钥匙"],["🔒","锁"],["📦","包裹"],["📚","书 学习"],["📖","读书"],["✏️","铅笔"],
      ["📝","笔记 记录"],["📌","图钉"],["📎","回形针"],["✂️","剪刀"],["📁","文件夹"],["📅","日历"],
      ["📊","图表 数据"],["🗂️","资料夹"] ] },
    { k: "Symbols", t: "符号", ic: "IcEmojiKeySymbols", e: [
      ["❤️","红心 爱"],["🧡","橙心"],["💛","黄心"],["💚","绿心"],["💙","蓝心"],["💜","紫心"],
      ["🖤","黑心"],["🤍","白心"],["💔","心碎"],["✨","闪 亮点"],["⚡","闪电 快"],["🔥","火 热门"],
      ["💧","水滴"],["🌟","星 亮点"],["✅","完成 对"],["❌","错 取消"],["⚠️","警告 注意"],
      ["❓","问号"],["❗","感叹号 重要"],["➕","加"],["➖","减"],["✔️","勾"],["🔔","铃 通知"],
      ["🔕","静音"],["♻️","循环 回收"],["※","参考"],["™️","商标"],["©️","版权"],["®️","注册"] ] },
    { k: "Flags", t: "旗帜", ic: "IcEmojiKeyFlags", e: [
      ["🇨🇳","中国"],["🏳️","白旗"],["🏴","黑旗"],["🏁","格子旗 终点"],["🚩","三角旗 标记"],
      ["🎌","交叉旗"],["🇺🇸","美国"],["🇬🇧","英国"],["🇯🇵","日本"],["🇰🇷","韩国"],["🇫🇷","法国"],
      ["🇩🇪","德国"],["🇮🇹","意大利"],["🇪🇸","西班牙"],["🇷🇺","俄罗斯"],["🇨🇦","加拿大"],
      ["🇦🇺","澳大利亚"],["🇸🇬","新加坡"],["🇹🇭","泰国"],["🇻🇳","越南"],["🇮🇳","印度"],["🇧🇷","巴西"] ] },
  ];
  function emojiRecent() {
    st.settings.recentEmojis = st.settings.recentEmojis || [];
    return st.settings.recentEmojis;
  }
  function pushRecentEmoji(em) {
    /* SetRecentSelected：最多 12 条，新值插到最前 */
    const r = emojiRecent().filter((x) => x !== em);
    r.unshift(em);
    st.settings.recentEmojis = r.slice(0, 12);
    S.save();
  }
  /* 弹层：搜索 32 高 Margin16,8（Padding 左 32、BorderCorner 8、MaxLength 20）、放大镜 16×16 @26 opacity 0.2；
     分类条 Border 高 36 圆角 4 Margin 12,0,0,4、按钮 24×24 Path 14×14（选中 TextAccentColor）；
     右侧「随机 / 重置」12px BaseColorOpacity60 + 前置 1×15 分隔线；列表高 275；
     分组头 24 高 Margin 18,2,0,2、箭头 12 opacity 0.36；条目 24×24 Margin 4、emoji 16px、组内 Margin 10,0。
     随机：随机取一个且不关弹层（closePopup:false）；重置：回空值并关弹层，无初值时 40% 禁用。 */
  function openEmojiPicker(anchor, onPick, opts = {}) {
    const folded = {};
    let q = "";
    let canReset = !!opts.value;
    const sections = () => {
      const out = [];
      if (!q) {
        const rec = emojiRecent();
        if (rec.length) out.push({ k: "RecentUse", t: "最近使用", ic: "IcEmojiKeyRecentUse", items: rec.map((e) => [e, ""]) });
      }
      EMOJI_CATS.forEach((c) => {
        const items = c.e.filter(([em, kw]) => !q || kw.includes(q) || em === q || c.t.includes(q));
        if (items.length) out.push({ k: c.k, t: c.t, ic: c.ic, items });
      });
      return out;
    };
    const listHtml = () => {
      const secs = sections();
      if (!secs.length) return `<div class="emj-empty">无结果</div>`;
      return secs.map((c) => `
        <div class="emj-sec" data-emjsec="${c.k}">
          <div class="emj-h" data-emjfold="${c.k}">
            <span class="emj-ch${folded[c.k] ? " off" : ""}">${svgChevron(12)}</span><span>${esc(c.t)}</span>
          </div>
          ${folded[c.k] ? "" : `<div class="emj-grid">${
            c.items.map(([em]) => `<button class="emj-i" data-emj="${em}" title="${em}">${em}</button>`).join("")}</div>`}
        </div>`).join("");
    };
    const tabs = EMOJI_CATS.map((c) => `<button class="emj-tab" data-emjtab="${c.k}" title="${c.t}">${icon(c.ic, 14)}</button>`).join("");
    
    const ar = anchor.getBoundingClientRect();
    const p = popover(anchor, `<div class="emj-pop">
      <div class="emj-top">
        <span class="emj-mag">${icon("Ic.TaskOM.Search", 16)}</span>
        <input class="emj-q" placeholder="搜索" maxlength="20" />
      </div>
      <div class="emj-head">
        <div class="emj-tabs">${tabs}</div>
        <div class="emj-acts"><i></i><button class="emj-a" data-emjrand>随机</button><button class="emj-a" data-emjreset>重置</button></div>
      </div>
      <div class="emj-list" data-emjlist>${listHtml()}</div>
    </div>`, { cls: "emjs", at: { x: Math.max(8, ar.left - 5), y: ar.bottom - 20 } });
    const list = p.querySelector("[data-emjlist]");
    const resetBtn = p.querySelector("[data-emjreset]");
    const syncReset = () => resetBtn.classList.toggle("off", !canReset);
    syncReset();
    const repaint = () => { list.innerHTML = listHtml(); list.scrollTop = 0; };
    p.addEventListener("click", (e) => {
      if (e.target.closest("[data-emjrand]")) {           // 随机：不关弹层
        const all = EMOJI_CATS.reduce((a, c) => a.concat(c.e.map(([em]) => em)), []);
        const em = all[Math.floor(Math.random() * all.length)];
        canReset = true; syncReset();
        onPick(em);
        return;
      }
      if (e.target.closest("[data-emjreset]")) {          // 重置：清空并关闭
        if (!canReset) return;
        canReset = false; syncReset();
        closePopover(); onPick("");
        return;
      }
      const fold = e.target.closest("[data-emjfold]");
      if (fold) {
        const k = fold.dataset.emjfold;
        folded[k] = !folded[k];
        const top = list.scrollTop;
        repaint();
        list.scrollTop = top;
        return;
      }
      const tab = e.target.closest("[data-emjtab]");
      if (tab) {
        const sec = p.querySelector(`[data-emjsec="${tab.dataset.emjtab}"]`);
        if (sec) list.scrollTop = sec.offsetTop;
        return;
      }
      const item = e.target.closest("[data-emj]");
      if (item) {
        const em = item.dataset.emj;
        pushRecentEmoji(em);
        closePopover();
        onPick(em);
      }
    });
    
    const syncTab = () => {
      let cur = null;
      p.querySelectorAll("[data-emjsec]").forEach((s) => {
        if (s.offsetTop - list.scrollTop <= 2) cur = s.dataset.emjsec;
      });
      p.querySelectorAll("[data-emjtab]").forEach((b) => b.classList.toggle("on", b.dataset.emjtab === cur));
    };
    list.addEventListener("scroll", syncTab);
    list.scrollTop = 0; syncTab();
    const input = p.querySelector(".emj-q");
    input.addEventListener("input", () => { q = input.value.trim(); repaint(); syncTab(); });
    setTimeout(() => input.focus(), 0);
    return p;
  }

  function openTagEmojiPicker(anchor, onPick) {
    const p = popover(anchor, `<div class="tg-emjgrid">
      <button class="tg-emjnone" data-tgemj="">清除</button>
      ${TAG_EMOJIS.map((e) => `<button class="tg-emjcell" data-tgemj="${e}">${e}</button>`).join("")}
    </div>`, { cls: "tg-emjpop" });
    p.querySelectorAll("[data-tgemj]").forEach((b) => b.onclick = () => {
      closePopover(); onPick(b.dataset.tgemj);
    });
  }

  
  function openFilterMenu(id, anchorEl) {
    if (!anchorEl) return;
    const f = (st.filters || []).find((x) => x.id === id);
    if (!f) return;
    const p = popover(anchorEl, `<div class="menu">
      <button class="mi" data-fmm="edit">编辑</button>
      <button class="mi" data-fmm="pin">${f.pinned ? "取消置顶" : "置顶"}</button>
      <button class="mi" data-fmm="copy">复制</button>
      <button class="mi" data-fmm="newwin">打开新窗口</button>
      <button class="mi danger" data-fmm="delete">删除</button>
    </div>`, { cls: "filtermenu" });
    p.querySelectorAll("[data-fmm]").forEach((b) => b.onclick = () => {
      const k = b.dataset.fmm;
      closePopover();
      if (k === "edit") return openFilterEditor(id);
      if (k === "pin") { f.pinned = !f.pinned; S.save(); render(); return; }
      if (k === "newwin") return window.open(`${location.pathname}?view=filter&filter=${encodeURIComponent(id)}`, "_blank");
      if (k === "copy") {
        const nf = { ...JSON.parse(JSON.stringify(f)), id: S.uid("f"), name: f.name + " 副本", pinned: false };
        st.filters.push(nf); S.save(); render(); return;
      }
      if (k === "delete") {
        st.filters = st.filters.filter((x) => x.id !== id);
        if (st.ui.filterId === id) { st.ui.view = "today"; st.ui.filterId = null; }
        S.save(); render();
      }
    });
  }

  /* 共享清单（ShareProjectWindow：邀请成员 / 链接共享），本地版只维护成员列表 */
  function openShareDialog(listId) {
    const l = st.lists.find((x) => x.id === listId);
    if (!l) return;
    l.members = l.members || [];
    const m = openModal(`
      <div class="share-head"><span class="share-ico">${icon("Ic.ProjectList.SharedList", 20)}</span><b>${esc(l.name)}</b></div>
      <div class="share-box">
        <input class="mini-input wide" data-shareemail placeholder="输入邮箱地址邀请成员" />
        <button class="btn-primary" data-shareinvite>邀请</button>
      </div>
      <div class="share-list">${l.members.length ? l.members.map((x, i) => `<div class="share-row"><span>${esc(x)}</span><button class="icon-btn" data-sharemember="${i}">${svgClose(12)}</button></div>`).join("") : `<div class="form-note">还没有其他成员</div>`}</div>`, {
      title: "共享清单",
      footer: `<button class="btn-ghost" data-shareclose>关闭</button>`,
    });
    const repaint = () => {
      m.body.querySelector(".share-list").innerHTML = l.members.length
        ? l.members.map((x, i) => `<div class="share-row"><span>${esc(x)}</span><button class="icon-btn" data-sharemember="${i}">${svgClose(12)}</button></div>`).join("")
        : `<div class="form-note">还没有其他成员</div>`;
      m.body.querySelectorAll("[data-sharemember]").forEach((b) => b.onclick = () => {
        l.members.splice(+b.dataset.sharemember, 1); S.save(); repaint();
      });
    };
    repaint();
    m.body.querySelector("[data-shareinvite]").onclick = () => {
      const inp = m.body.querySelector("[data-shareemail]");
      const v = inp.value.trim();
      if (!v || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { toast("请输入有效的邮箱地址"); return; }
      if (l.members.includes(v)) { toast("该成员已在列表中"); return; }
      l.members.push(v); S.save(); inp.value = ""; repaint();
    };
    m.foot.querySelector("[data-shareclose]").onclick = () => m.close();
  }

  
  const CDX_TYPE = [["countdown", "倒数日"], ["anniversary", "纪念日"], ["birthday", "生日"], ["holiday", "节日"]];
  const CDX_REPEAT = [["none", "不重复"], ["daily", "每天"], ["weekly", "每周"], ["monthly", "每月"], ["yearly", "每年"]];
  const CDX_TIMER = [["countdown", "倒数"], ["countup", "正数"]];
  const CDX_DAYOPT = [["default", "标准"], ["addone", "标准+1天"]];
  const CDX_DISPLAY = [["0", "在智能清单中当天显示"], ["-3", "在智能清单中提前3天显示"],
    ["-7", "在智能清单中提前7天显示"], ["-9999", "在智能清单中一直显示"], ["9999", "在智能清单中不显示"]];
  const CDX_REMIND = [["", "不提醒"], ["0", "当天 09:00"], ["1", "提前 1 天"], ["3", "提前 3 天"], ["7", "提前 7 天"]];
  function openCountdownDialog(id) {
    const c = id ? st.countdowns.find((x) => x.id === id) : null;
    const pick = (list, v, def) => (list.some(([k]) => k === String(v)) ? String(v) : def);
    const d = {
      name: c ? c.name : "",
      date: c ? c.date : S.addDays(S.today(), 30),
      type: c ? (CDX_TYPE.some(([k]) => k === c.type) ? c.type : "countdown") : "countdown",
      remind: pick(CDX_REMIND, c ? (c.remind == null ? "" : c.remind) : "", ""),
      repeat: c ? (CDX_REPEAT.some(([k]) => k === c.repeat) ? c.repeat : (c.yearly ? "yearly" : "none")) : "none",
      timer: c ? (CDX_TIMER.some(([k]) => k === c.timer) ? c.timer : "countdown") : "countdown",
      dayOpt: pick(CDX_DAYOPT, c ? c.dayOpt : "default", "default"),
      display: pick(CDX_DISPLAY, c ? c.display : 0, "0"),
      showAge: !!(c && c.showAge),
      lunar: !!(c && c.lunar),
      icon: c ? c.icon || "" : "",
      color: c ? c.color : ACCENTS[0],
    };
    const EMOJIS = ["🎉", "🎂", "🎓", "✈️", "💍", "🏁", "📅", "❤️", "🍰", "🎁", "🏆", "🌙"];
    const label = (list, v) => (list.find(([k]) => k === String(v)) || ["", ""])[1];
    const m = openModal(`
      <div class="cdx">
        <div class="cdx-top">
          <button class="cdx-ico" data-cdxemoji>${d.icon || icon("Ic.TaskDetail.Emoji", 24)}<i class="cdx-badge">${icon("Ic.TaskOM.Edit", 13)}</i></button>
          <div class="cdx-twrap">
            <input class="cdx-title" data-cdxname value="${esc(d.name)}" maxlength="64" placeholder="名称" />
            <button class="cdx-rec" data-cdxrec title="推荐图标">${icon("Ic.TaskOM.RecommendTask", 18)}</button>
          </div>
        </div>
        <div class="cdx-rows">
          ${[["date", "日期", String(d.date).replace(/-/g, "/")],
             ["remind", "提醒", label(CDX_REMIND, d.remind)],
             ["repeat", "重复", label(CDX_REPEAT, d.repeat)],
             ["type", "类型", label(CDX_TYPE, d.type)],
             ["timer", "计时方式", label(CDX_TIMER, d.timer)],
             ["dayopt", "天数计算", label(CDX_DAYOPT, d.dayOpt)],
             ["display", "显示", label(CDX_DISPLAY, d.display)]]
            .map(([k, t, v]) => `<button class="cdx-row" data-cdxrow="${k}">
              <span class="cdx-lb">${t}</span>
              <span class="cdx-bd"><span class="cdx-val">${esc(v)}</span><i class="cdx-ar">${icon("Ic.Common.DownArrow", 12)}</i></span>
            </button>`).join("")}
        </div>
        <div class="cdx-age">
          <input type="checkbox" class="chk" data-cdxage ${d.showAge ? "checked" : ""} id="cdxage" />
          <label for="cdxage">显示岁数</label>
        </div>
      </div>`, {
      title: c ? "编辑倒数日" : "新增倒数日",
      cls: "cd-editmodal",
      footer: `<button class="cdx-save" data-cdxsave>保存</button><button class="cdx-cancel" data-cdxcancel>取消</button>`,
    });
    const refreshRow = (k, v) => {
      const row = m.body.querySelector(`[data-cdxrow="${k}"] .cdx-val`);
      if (row) row.textContent = v;
    };
    const menu = (btn, list, cur, onPick) => {
      const p = popover(btn, `<div class="menu">${list.map(([k, n]) =>
        `<button class="mi ${String(k) === String(cur) ? "on" : ""}" data-cdxpick="${esc(k)}">${esc(n)}${String(k) === String(cur) ? `<span class="k">${icon("Ic.Common.Completed", 14)}</span>` : ""}</button>`).join("")}</div>`);
      p.querySelectorAll("[data-cdxpick]").forEach((b) => b.onclick = () => {
        closePopover();
        onPick(b.dataset.cdxpick);
      });
    };
    m.body.querySelectorAll("[data-cdxrow]").forEach((b) => b.onclick = () => {
      const k = b.dataset.cdxrow;
      if (k === "date") {
        const p = popover(b, `<div class="cdx-date"><input type="date" data-cdxdate value="${d.date}" />
          <a class="cdx-today" data-cdxtoday>今天</a>
          <label class="cdx-lunarchk"><input type="checkbox" class="chk" data-cdxlunar ${d.lunar ? "checked" : ""} /> 农历</label></div>`);
        p.querySelector("[data-cdxlunar]").onchange = (e) => { d.lunar = e.target.checked; };
        const inp = p.querySelector("[data-cdxdate]");
        inp.onchange = () => { d.date = inp.value || d.date; refreshRow("date", d.date.replace(/-/g, "/")); closePopover(); };
        p.querySelector("[data-cdxtoday]").onclick = () => {
          d.date = S.today(); refreshRow("date", d.date.replace(/-/g, "/")); closePopover();
        };
        return;
      }
      const map = { remind: CDX_REMIND, repeat: CDX_REPEAT, type: CDX_TYPE, timer: CDX_TIMER, dayopt: CDX_DAYOPT, display: CDX_DISPLAY };
      menu(b, map[k], d[k], (v) => { d[k] = v; refreshRow(k, v === "" ? "不提醒" : label(map[k], v)); });
    });
    m.body.querySelector("[data-cdxemoji]").onclick = (ev) => {
      const p = popover(ev.currentTarget, `<div class="menu emoji-grid">${EMOJIS.map((e) => `<button class="emj" data-cdxemo="${e}">${e}</button>`).join("")}
        <button class="mi" data-cdxemo="">清除图标</button></div>`);
      p.querySelectorAll("[data-cdxemo]").forEach((b) => b.onclick = () => {
        d.icon = b.dataset.cdxemo;
        m.body.querySelector("[data-cdxemoji]").innerHTML = `${d.icon || icon("Ic.TaskDetail.Emoji", 24)}<i class="cdx-badge">${icon("Ic.TaskOM.Edit", 13)}</i>`;
        closePopover();
      });
    };
    m.body.querySelector("[data-cdxrec]").onclick = (ev) => {
      const rec = ["🎉", "🎂", "🏆", "✈️", "❤️", "📅"];
      const p = popover(ev.currentTarget, `<div class="menu emoji-grid">${rec.map((e) => `<button class="emj" data-cdxemo="${e}">${e}</button>`).join("")}</div>`);
      p.querySelectorAll("[data-cdxemo]").forEach((b) => b.onclick = () => {
        d.icon = b.dataset.cdxemo;
        m.body.querySelector("[data-cdxemoji]").innerHTML = `${d.icon}<i class="cdx-badge">${icon("Ic.TaskOM.Edit", 13)}</i>`;
        closePopover();
      });
    };
    m.foot.querySelector("[data-cdxcancel]").onclick = () => m.close();
    m.foot.querySelector("[data-cdxsave]").onclick = () => {
      const name = m.body.querySelector("[data-cdxname]").value.trim();
      if (!name) { toast("请输入名称"); return; }
      const payload = {
        name, date: d.date, color: d.color, icon: d.icon, type: d.type, remind: d.remind,
        repeat: d.repeat, timer: d.timer, dayOpt: d.dayOpt, display: Number(d.display),
        showAge: m.body.querySelector("[data-cdxage]").checked,
        lunar: d.lunar,
        yearly: d.repeat === "yearly",
      };
      if (c) Object.assign(c, payload);
      else st.countdowns.push({ id: S.uid("c"), style: "normal", pinned: false, ...payload });
      S.save(); m.close(); render();
    };
  }

  
  function openCountdownMore(anchorEl) {
    const el = anchorEl || document.querySelector("[data-action='countdown-more']");
    if (!el) return;
    const p = popover(el, `
      <div class="menu">
        <button class="mi" data-cdmm="sort">${icon("Ic.ProjectList.Sort", 16)}按日期排序</button>
        <button class="mi" data-cdmm="archived">${icon("Ic.Countdown.Archive", 16)}查看已归档</button>
        <div class="sep"></div>
        <button class="mi" data-cdmm="print">打印</button>
      </div>`, { alignRight: true });
    p.querySelectorAll("[data-cdmm]").forEach((b) => b.onclick = () => {
      closePopover();
      const k = b.dataset.cdmm;
      if (k === "sort") { st.ui.cdSort = st.ui.cdSort === "created" ? "date" : "created"; S.save(); render(); return; }
      if (k === "archived") { toast("暂无已归档的倒数日"); return; }
      toast("打印功能待接入");
    });
  }

  function openLockDialog() {
    if (st.settings.lockPin) {
      const m = openModal(`<p style="font-size:13px;color:var(--text-2);line-height:1.7">应用锁已开启。关闭后启动将不再需要 PIN。</p>`, {
        title: "应用锁",
        footer: `<button class="btn-ghost" data-lockoff>关闭应用锁</button><button class="btn-primary" data-lockkeep>知道了</button>`,
      });
      m.foot.querySelector("[data-lockkeep]").onclick = () => m.close();
      m.foot.querySelector("[data-lockoff]").onclick = () => {
        st.settings.lockPin = ""; sessionStorage.removeItem("onefordone.unlocked");
        S.save(); m.close(); render();
      };
      return;
    }
    const m = openModal(`
      <div class="form-row"><label>PIN</label><input class="mini-input" type="password" inputmode="numeric" maxlength="6" data-pin1 placeholder="4-6 位数字" /></div>
      <div class="form-row"><label>确认</label><input class="mini-input" type="password" inputmode="numeric" maxlength="6" data-pin2 /></div>
      <div class="form-note">PIN 仅保存在本机 localStorage，用于防止他人随手打开，不构成加密保护。</div>`, {
      title: "设置应用锁",
      footer: `<button class="btn-ghost" data-pincancel>取消</button><button class="btn-primary" data-pinsave>开启</button>`,
    });
    m.foot.querySelector("[data-pincancel]").onclick = () => m.close();
    m.foot.querySelector("[data-pinsave]").onclick = () => {
      const a = m.body.querySelector("[data-pin1]").value.trim();
      const b = m.body.querySelector("[data-pin2]").value.trim();
      if (!/^\d{4,6}$/.test(a)) { toast("PIN 必须是 4-6 位数字"); return; }
      if (a !== b) { toast("两次输入不一致"); return; }
      st.settings.lockPin = btoa(a);
      sessionStorage.setItem("onefordone.unlocked", "1");
      S.save(); m.close(); render();
      toast("应用锁已开启，下次启动需要输入 PIN");
    };
  }

  /* ------------------------------ 键盘 ------------------------------ */
  document.addEventListener("change", (e) => {
    const nt = e.target.closest("[data-newtask]");
    if (nt) {
      const k = nt.dataset.newtask;
      st.settings.newTask[k] = k === "priority" ? +nt.value : nt.value;
      return render();
    }
    const df = e.target.closest("[data-setdateformat]");
    if (df) { st.settings.dateFormat = df.value; return render(); }
  });

  
  const SC_ACTIONS = {
    SyncTask: () => { S.save(); toast("已保存到本地"); },
    Print: () => openPrintPreview({ detail: !!st.settings.printDetail }),
    PrintDetail: () => openPrintPreview({ detail: true }),
    ShortcutAddTask: () => {
      if (st.ui.view === "focus") { toast("专注中不能快速添加"); return; }
      navigate("inbox");
      setTimeout(() => { const i = $("#qaInput"); if (i) i.focus(); }, 60);
    },
    ShortcutOpenOrClose: () => toast("显示 / 隐藏主窗口需要桌面壳支持"),
    LockShortcut: () => (st.settings.lockPin ? openLockDialog() : toast("请先在设置里开启应用锁")),
    PomoShortcut: () => navigate("focus"),
    AddTask: () => { const i = $("#qaInput"); if (i) i.focus(); else toast("切换到列表视图即可快速添加"); },
    ExpandAllSection: () => toggleAllSections(),
    CompleteTask: () => { const t = selectedTaskobj(); if (t) S.setDone(t.id, !t.completed); },
    DeleteTask: () => { const t = selectedTaskobj(); if (t) { S.removeTask(t.id); closeDetail(); render(); toast("已删除"); } },
    SetDate: () => { const t = selectedTaskobj(); if (t) openDatePicker($("#detail .dt-due") || document.body, t.id); },
    SetToday: () => setSelectedDue(S.today()),
    SetTomorrow: () => setSelectedDue(S.addDays(S.today(), 1)),
    SetNextWeek: () => setSelectedDue(S.addDays(S.today(), 7)),
    ClearDate: () => setSelectedDue(null),
    SetNoPriority: () => setSelectedPrio(0),
    SetLowPriority: () => setSelectedPrio(1),
    SetMediumPriority: () => setSelectedPrio(2),
    SetHighPriority: () => setSelectedPrio(3),
    SearchTask: () => openSearch(),
    OpenOperationMenu: () => openSearch(),
    OpenSetting: () => navigate("settings"),
    JumpAll: () => navigate("all"),
    JumpToday: () => navigate("today"),
    JumpTomorrow: () => navigate("tomorrow"),
    JumpWeek: () => navigate("next7"),
    JumpAssign: () => navigate("assigned"),
    JumpInbox: () => navigate("inbox"),
    JumpComplete: () => navigate("completed"),
    JumpAbandon: () => navigate("abandoned"),
    JumpTrash: () => navigate("trash"),
    JumpSummary: () => navigate("summary"),
    Shortcut: () => openShortcuts(),
    OmListView: () => { st.ui.view = "today"; S.save(); render(); },
    OmKanbanView: () => { st.ui.view = "kanban"; S.save(); render(); },
    OmTimelineView: () => { st.ui.view = "timeline"; S.save(); render(); },
    ExpandAllTask: () => {
      const anyOpen = st.tasks.some((x) => x.subOpen);
      st.tasks.forEach((x) => { x.subOpen = !anyOpen; });
      S.save(); render();
    },
    ContinueAndPause: () => toggleFocusTimer(),
    StartAndDrop: () => toggleFocusTimer(),
  };
  function selectedTaskobj() { return st.tasks.find((x) => x.id === st.ui.selectedTask) || null; }
  function setSelectedDue(d) {
    const t = selectedTaskobj();
    if (!t) return;
    t.due = d; if (!d) t.dueTime = null;
    S.save(); render();
  }
  function setSelectedPrio(p) {
    const t = selectedTaskobj();
    if (!t) return;
    t.priority = p; S.save(); render();
  }
  function toggleAllSections() {
    const anyOpen = st.lists.some((l) => !l.collapsed);
    st.lists.forEach((l) => { l.collapsed = anyOpen; });
    S.save(); renderSidebar();
  }
  function toggleFocusTimer() {
    const b = document.querySelector("[data-fptoggle]");
    if (b) b.click(); else toast("请先打开专注页");
  }
  /* 两段式快捷键（V L / G T …）：首键 V/G 后 800ms 内接第二键 */
  const SC_SEQ = { V: { L: "OmListView", K: "OmKanbanView", T: "OmTimelineView" }, G: {} };
  SC_SECTIONS.forEach((r) => {
    if (r.x && /^G /.test(r.x)) SC_SEQ.G[r.x.slice(2)] = r.k;
  });
  let scSeqKey = "", scSeqAt = 0;
  function scRun(name) {
    const fn = SC_ACTIONS[name];
    if (fn) { fn(); return true; }
    return false;
  }

  document.addEventListener("keydown", (e) => {
    const meta = e.ctrlKey || e.metaKey;
    const inField = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable;
    /* 1) 设置里可自定义的项：按表匹配（含 Ctrl/Alt/Shift 组合） */
    const custom = Object.keys(SC_DEF).filter((k) => !!scGet(k));
    for (const k of custom) {
      if (hkMatch(scGet(k), e) && SC_ACTIONS[k]) {
        if (inField && /^(AddTask|ShortcutAddTask|CompleteTask|DeleteTask|SetDate)$/.test(k)) continue;
        e.preventDefault();
        SC_ACTIONS[k]();
        return;
      }
    }
    if (e.key === "Escape") {
      if (activePop) { closePopover(); return; }
      if ($(".modal-overlay")) { $(".modal-overlay").remove(); return; }
      if (st.ui.selectedTask) closeDetail();
      return;
    }
    if (inField) return;
    /* 2) 两段式：V 然后 L/K/T；G 然后各清单字母 */
    const now = Date.now();
    const up = e.key.length === 1 ? e.key.toUpperCase() : e.key;
    if (scSeqKey && now - scSeqAt < 800 && SC_SEQ[scSeqKey] && SC_SEQ[scSeqKey][up]) {
      const name = SC_SEQ[scSeqKey][up];
      scSeqKey = ""; e.preventDefault();
      scRun(name); return;
    }
    if (!meta && !e.altKey && SC_SEQ[up]) { scSeqKey = up; scSeqAt = now; return; }
    /* 3) 日历视图切换（D/W/M/Y/A 或 1..5，BackToToday = T） */
    if (st.ui.view === "calendar") {
      const map = { d: "day", w: "week", m: "month", y: "year", a: "agenda", "1": "day", "2": "week", "3": "month", "4": "year", "5": "agenda" };
      const mode = map[e.key.toLowerCase()];
      if (mode && st.ui.calMode !== mode) { st.ui.calMode = mode; S.save(); render(); return; }
    }
    if (e.key === "t" || e.key === "T") { navigate("today"); return; }
    if (e.key === "/") { e.preventDefault(); openSearch(); return; }
    if (e.key === "?") { openShortcuts(); return; }
  });

  
  
  function openHabitDayMenu(day, pos) {
    const h = st.habits.find((x) => x.id === st.ui.selectedHabit);
    if (!h) return;
    const p = popover(document.body, `<div class="menu">
      <button class="mi" data-hdm="log">${icon("Ic.Habit.Record", 16)}记录日志</button>
      <button class="mi" data-hdm="reset">${icon("Ic.Habit.Refresh", 16)}重置</button>
    </div>`, { at: pos });
    p.querySelectorAll("[data-hdm]").forEach((b) => b.onclick = () => {
      closePopover();
      if (b.dataset.hdm === "log") openHabitLogEditor(h.id, day, { isNew: !S.habitRecordOf(h, day).on });
      else { S.habitReset(h.id, day); renderDetail(); toast("已重置"); }
    });
  }

  document.addEventListener("contextmenu", (e) => {
    const dcell = e.target.closest(".hd-cell.hit[data-hdday]");
    if (dcell) {
      e.preventDefault();
      return openHabitDayMenu(dcell.dataset.hdday, { x: e.clientX, y: e.clientY });
    }
    const row = e.target.closest(".task");
    if (row) {
      e.preventDefault();
      openTaskOperations(row.dataset.task, { x: e.clientX, y: e.clientY });
      return;
    }
    const li = e.target.closest('.nav-item[data-list]');
    if (!li) return;
    e.preventDefault();
    openListActions(li.dataset.list, li);
  });

  /* 拖拽：排序 / 象限 / 日期 / 看板列 / 习惯分组 */
  let dragId = null;
  let dragColId = null;   /* 看板列拖拽排序（KanbanContainer.ColumnDragging） */
  let dragSub = null;
  let dragSec = null;
  let dragHabit = null;   /* 习惯卡片拖拽（可在分组间移动） */
  document.addEventListener("dragstart", (e) => {
    const sdh = e.target.closest("[data-secdrag]");
    if (sdh) {
      dragSec = sdh.dataset.secdrag;
      const rowEl = sdh.closest(".hb-sec");
      rowEl.classList.add("dragging");
      
      try { e.dataTransfer.setDragImage(rowEl, 24, 12); } catch (err) {}
      try { e.dataTransfer.setData("text/plain", "sec:" + dragSec); } catch (err) {}
      e.dataTransfer.effectAllowed = "move";
      return;
    }
    const hdr = e.target.closest("[data-hdrag]");
    if (hdr) {
      dragHabit = hdr.dataset.hdrag;
      hdr.classList.add("dragging");
      try { e.dataTransfer.setDragImage(hdr, 24, 24); } catch (err) {}
      try { e.dataTransfer.setData("text/plain", "habit:" + dragHabit); } catch (err) {}
      e.dataTransfer.effectAllowed = "move";
      return;
    }
    /* 列头拖拽：点按钮时不触发（列头内有重命名/删除/添加） */
    const chead = e.target.closest("[data-kdragcol]");
    if (chead) {
      if (e.target.closest("button")) { e.preventDefault(); return; }
      dragColId = chead.dataset.kdragcol;
      chead.closest(".kcol").classList.add("col-dragging");
      try { e.dataTransfer.setData("text/plain", "col:" + dragColId); } catch (err) {}
      e.dataTransfer.effectAllowed = "move";
      return;
    }
    const srow = e.target.closest("[data-subrow]");
    if (srow) {
      dragSub = srow.dataset.subrow;
      srow.classList.add("dragging");
      try { e.dataTransfer.setData("text/plain", dragSub); } catch (err) {}
      e.dataTransfer.effectAllowed = "move";
      return;
    }
    const row = e.target.closest("[data-task]");
    if (!row) return;
    dragId = row.dataset.task;
    row.classList.add("dragging");
    try { e.dataTransfer.setData("text/plain", dragId); } catch (err) {}
    e.dataTransfer.effectAllowed = "move";
  });
  document.addEventListener("dragend", () => {
    dragId = null;
    dragColId = null;
    dragSub = null;
    dragSec = null;
    dragHabit = null;
    $$(".task,.week-card,.kcard,.sub-item").forEach((r) => r.classList.remove("dragging", "drop-before"));
    $$(".mx-quad,.cal-cell,.week-col,.kcol,.agenda-day").forEach((q) => q.classList.remove("drag-over"));
    $$(".kcol").forEach((c) => c.classList.remove("col-dragging", "col-over-left", "col-over-right"));
    $$(".hb-sec,.hb-card").forEach((r) => r.classList.remove("dragging", "drop-before", "drop-after"));
  });
  document.addEventListener("dragover", (e) => {
    /* 习惯分组 / 习惯卡片：只提示插入位置，真正改动在 drop 里做 */
    if (dragSec || dragHabit) {
      const secRow = e.target.closest(".hb-sec");
      const hCard = e.target.closest("[data-habitrow]");
      if (secRow || hCard) {
        e.preventDefault();
        $$(".hb-sec,.hb-card").forEach((r) => r.classList.remove("drop-before", "drop-after"));
        const el = secRow || hCard;
        const r = el.getBoundingClientRect();
        el.classList.add(e.clientY > r.top + r.height / 2 ? "drop-after" : "drop-before");
      }
      return;
    }
    const quad = e.target.closest("[data-quad]");
    if (quad && dragId) {
      e.preventDefault();
      $$(".mx-quad").forEach((q) => q.classList.remove("drag-over"));
      quad.classList.add("drag-over");
      return;
    }
    const dateCell = e.target.closest("[data-dropdate]");
    if (dateCell && dragId) {
      e.preventDefault();
      $$("[data-dropdate]").forEach((c) => c.classList.remove("drag-over"));
      dateCell.classList.add("drag-over");
      return;
    }
    if (dragSub) {
      const sr = e.target.closest("[data-subrow]");
      if (sr && sr.dataset.subrow !== dragSub && sr.dataset.subrow.split("|")[0] === dragSub.split("|")[0]) {
        e.preventDefault();
        $$("[data-subrow]").forEach((r) => r.classList.remove("drop-before"));
        sr.classList.add("drop-before");
      }
      return;
    }
    if (dragColId) {
      const target = e.target.closest("[data-kcol]");
      if (target) {
        e.preventDefault();
        const r = target.getBoundingClientRect();
        const after = e.clientX > r.left + r.width / 2;
        $$(".kcol").forEach((c) => c.classList.remove("col-over-left", "col-over-right"));
        if (target.dataset.kcol !== dragColId) target.classList.add(after ? "col-over-right" : "col-over-left");
      }
      return;
    }
    const kcol = e.target.closest("[data-kcol]");
    if (kcol && dragId) {
      e.preventDefault();
      $$(".kcol").forEach((c) => c.classList.remove("drag-over"));
      kcol.classList.add("drag-over");
      return;
    }
    const row = e.target.closest("[data-task]");
    if (row && dragId && row.dataset.task !== dragId) {
      e.preventDefault();
      $$(".task").forEach((r) => r.classList.remove("drop-before"));
      row.classList.add("drop-before");
    }
  });
  
  function flipMove(id, from, doRender) {
    doRender();
    if (!from) return;
    const el = document.querySelector(`.mx-task[data-task="${id}"]`);
    if (!el) return;
    const to = el.getBoundingClientRect();
    const dx = from.left - to.left, dy = from.top - to.top;
    if (!dx && !dy) return;
    el.style.transition = "none";
    el.style.transform = `translate(${dx}px,${dy}px)`;
    void el.offsetWidth;
    el.style.transition = "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
    el.style.transform = "";
    setTimeout(() => { if (el.isConnected) el.style.transition = ""; }, 220);
  }

  document.addEventListener("drop", (e) => {
    if (dragSec || dragHabit) {
      const secRow = e.target.closest(".hb-sec");
      const hCard = e.target.closest("[data-habitrow]");
      const el = secRow || hCard;
      if (el) {
        const r = el.getBoundingClientRect();
        const after = e.clientY > r.top + r.height / 2;
        if (dragSec && secRow) habitSectionDrop(dragSec, secRow.dataset.secid, after);
        else if (dragHabit) {
          const host = el.closest(".hb-grp");
          const gid = host ? (host.querySelector(".hb-sec") || {}).dataset : null;
          const groupId = gid && gid.secid ? gid.secid : S.SECTION_OTHERS;
          habitCardDrop(dragHabit, groupId, hCard ? hCard.dataset.habitrow : null, after);
        }
      }
      dragSec = null;
      dragHabit = null;
      $$(".hb-sec,.hb-card").forEach((x) => x.classList.remove("drop-before", "drop-after", "dragging"));
      return;
    }
    const quad = e.target.closest("[data-quad]");
    if (quad && dragId) {
      const id = dragId;
      const src = document.querySelector(`.mx-task[data-task="${id}"]`);
      const from = src ? src.getBoundingClientRect() : null;
      S.updateTask(id, { priority: +quad.dataset.quadprio });
      dragId = null;
      flipMove(id, from, render);
      return;
    }
    const dateCell = e.target.closest("[data-dropdate]");
    if (dateCell && dragId) {
      const id = dragId;
      const nextDue = dateCell.dataset.dropdate;
      const prevDue = (st.tasks.find((x) => x.id === id) || {}).due || null;
      S.updateTask(id, { due: nextDue });
      dragId = null;
      render();
      toast(`已改期到 ${S.dueLabel(nextDue)}`, {
        label: "撤销",
        fn: () => { S.updateTask(id, { due: prevDue }); render(); },
      });
      return;
    }
    if (dragSub) {
      const sr = e.target.closest("[data-subrow]");
      const [tid, sid] = dragSub.split("|");
      const t0 = st.tasks.find((x) => x.id === tid);
      if (sr && t0 && sr.dataset.subrow.split("|")[0] === tid) {
        const targetSid = sr.dataset.subrow.split("|")[1];
        const arr = [...(t0.subtasks || [])];
        const from = arr.findIndex((x) => x.id === sid);
        const to = arr.findIndex((x) => x.id === targetSid);
        if (from >= 0 && to >= 0 && from !== to) {
          const [moved] = arr.splice(from, 1);
          arr.splice(to, 0, moved);
          t0.subtasks = arr;
          S.save();
        }
      }
      dragSub = null;
      $$("[data-subrow]").forEach((r) => r.classList.remove("dragging", "drop-before"));
      render();
      return;
    }
    if (dragColId) {
      const target = e.target.closest("[data-kcol]");
      if (target && target.dataset.kcol !== dragColId && target.dataset.kcol !== "__none__") {
        const l = S.listById(st.ui.kanbanListId);
        const arr = [...(l.columns || [])];
        const from = arr.findIndex((c) => c.id === dragColId);
        const to = arr.findIndex((c) => c.id === target.dataset.kcol);
        if (from >= 0 && to >= 0) {
          const r = target.getBoundingClientRect();
          const after = e.clientX > r.left + r.width / 2;
          const [moved] = arr.splice(from, 1);
          const at = arr.findIndex((c) => c.id === target.dataset.kcol);
          arr.splice(after ? at + 1 : at, 0, moved);
          l.columns = arr;
          S.save();
        }
      }
      dragColId = null;
      $$(".kcol").forEach((c) => c.classList.remove("col-dragging", "col-over-left", "col-over-right"));
      renderKanban();
      return;
    }
    const kcol = e.target.closest("[data-kcol]");
    if (kcol && dragId) {
      const colId = kcol.dataset.kcol;
      if ((st.ui.kanbanMode || "list") === "list") S.updateTask(dragId, { listId: colId });
      else S.updateTask(dragId, { columnId: colId === "__none__" ? null : colId });
      dragId = null;
      renderKanban();
      return;
    }
    const row = e.target.closest("[data-task]");
    if (row && dragId && row.dataset.task !== dragId) {
      const dragged = st.tasks.find((t) => t.id === dragId);
      const target = st.tasks.find((t) => t.id === row.dataset.task);
      if (dragged && target) {
        const tmp = dragged.order; dragged.order = target.order; target.order = tmp;
        S.save(); render();
      }
    }
    dragId = null;
  });

  /* ------------------------------ 启动 ------------------------------ */
  const qs = new URLSearchParams(location.search);
  if (qs.get("fresh")) {
    try { localStorage.removeItem("onefordone.app.v3"); localStorage.removeItem("dida.app.v3"); localStorage.removeItem("dida.replica.v3"); localStorage.removeItem("dida.replica.v2"); } catch (e) {}
    location.replace(location.pathname);
    return;
  }
  if (qs.get("theme")) st.settings.theme = qs.get("theme");
  if (qs.get("accent")) st.settings.accent = qs.get("accent");
  if (qs.get("view")) st.ui.view = qs.get("view");
  if (qs.get("list")) st.ui.listId = qs.get("list");
  if (qs.get("tag")) { st.ui.view = "tag"; st.ui.tag = qs.get("tag"); }
  if (qs.get("filter")) { st.ui.view = "filter"; st.ui.filterId = qs.get("filter"); }
  if (qs.get("mode")) { st.ui.calMode = qs.get("mode"); st.ui.calendarMode = qs.get("mode"); }
  if (qs.get("task")) {
    st.ui.selectedTask = qs.get("task") === "first"
      ? (st.tasks.find((t) => !t.completed) || st.tasks[0]).id
      : qs.get("task");
  }
  if (qs.get("zoom")) document.documentElement.style.zoom = qs.get("zoom");
  if (!st.ui.view) st.ui.view = "today";
  if (!st.ui.sort) st.ui.sort = { field: "order", dir: "asc" };

  /* 跟随系统：系统深浅色切换时重绘（仅 theme === "system" 生效） */
  try {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemTheme = () => { if (followsSystem()) render(); };
    if (mq.addEventListener) mq.addEventListener("change", onSystemTheme);
    else if (mq.addListener) mq.addListener(onSystemTheme);
  } catch (e) {}

  if (WIDGET_MODE) {
    document.documentElement.classList.add("is-widget");
    document.body.classList.add("widget-mode");
  }
  render();
  if (!WIDGET_MODE && lockActive()) renderLock();
  if (!WIDGET_MODE) startReminderEngine();
  /* 小部件常驻：每分钟重绘一次，保持日期/任务状态新鲜 */
  if (WIDGET_MODE) setInterval(() => { try { renderView(); } catch (e) {} }, 60000);
  if (!WIDGET_MODE && window.Cloud) {
    Cloud.attach({
      ui: {
        render,
        toast,
        flash,
        showReminder,
        chooseInitialSync: cloudChooseInitial,
        onStatus() {
          if (st.ui && st.ui.view === "settings" && st.ui.setPane === "account") {
            requestAnimationFrame(() => { try { refreshSetPane(); } catch (e) {} });
          }
        },
      },
    });
  }
  window.__onefordone = { openLogin, openAccountEdit, openUpgradePro, PRO_SLIDES, proArt, parseIcs, icsDate, calEventsOn, openAddCalendar, openHolidaySubs, openHolidayMenu, refreshCalendar, openSelectTimeDrop, openTimeZonePicker, tzModels, tzById, flash, showReminder, checkReminders, closeReminder, openWelcome, carouselHtml, WELCOME_SLIDES, cdDateText, cdHoverText, cdTimerOn, cdNextRepeat, loadingRing, playSyncSpin, doSync, sbTiming: { dur: SB_DUR, hold: SB_HOLD }, S, render, renderLock, lockActive, openSearch, openFilterEditor, openTemplates, checkReminders, openPrintPreview, openSummaryRange, smDoc, navigate, openFocusImmerse, closeFocusImmerse, focusButtons, openHabitCheckIn, habitRealType, openHabitDialog, toggleHabitSection, openSectionMenu, startSectionRename, habitGroups, habitCardDrop, habitSectionDrop, openHabitLogEditor, habitAfterCheckIn, hdLogClamp, openHabitDayMenu, openTagDialog, openTagEmojiPicker, openTaskTagPicker, openSoundPicker, PomoAudio, pomoSoundIcon, POMO_SOUNDS };
})();
