/* =========================================================================
   视觉润色层脚本
   - 视图切换：给 #view 加一次性入场类（只在新视图时触发，不干扰内部重绘）
   - 列表：为任务行写 --row-i，做 13ms 递进的入场
   - 习惯：卡片读取 h.color 写 --hc；插入本周概览（不改变卡片锚点）
   - 看板：列头色点写 --kc，给列做轻量同色氛围
   - 其它：数据驱动的卡片序号 --i
   所有 DOM 操作都做幂等检查，MutationObserver 重入安全。
   ========================================================================= */
(() => {
  const doc = document.documentElement;
  const app = document.getElementById("app");
  const view = document.getElementById("view");
  if (!app || !view) return;
  doc.classList.add("polish");

  let lastView = null;
  let enterTimer = 0;
  let pending = 0;

  const S = () => (window.__onefordone && window.__onefordone.S) || null;

  function markViewEnter() {
    const v = app.dataset.view;
    if (!v || v === lastView) return;
    lastView = v;
    view.classList.remove("view-enter");
    // 强制重排，确保同一个类连续添加也能重放动画
    void view.offsetWidth;
    view.classList.add("view-enter");
    clearTimeout(enterTimer);
    enterTimer = setTimeout(() => view.classList.remove("view-enter"), 1000);
  }

  function decorateTasks() {
    const rows = view.querySelectorAll(".task");
    for (let i = 0; i < rows.length && i < 36; i++) {
      if (rows[i].style.getPropertyValue("--row-i") !== String(i)) {
        rows[i].style.setProperty("--row-i", String(i));
      }
    }
  }

  function decorateCountdown() {
    view.querySelectorAll(".cd-card").forEach((el, i) => {
      el.style.setProperty("--i", String(i));
      const bgImage = el.style.backgroundImage;
      el.classList.toggle("is-flat", !bgImage || bgImage === "none" || bgImage === "initial");
      if (el.style.color) el.style.setProperty("--cd-fg", el.style.color);
    });
  }

  function decorateMatrix() {
    view.querySelectorAll(".mx-quad").forEach((el, i) => {
      el.style.setProperty("--i", String(i));
    });
  }

  function decorateKanban() {
    view.querySelectorAll(".kcol[data-kcol]").forEach((col, i) => {
      col.style.setProperty("--i", String(i));
      const dot = col.querySelector(".kcol-dot");
      if (dot && !col.dataset.polishColor) {
        const c = getComputedStyle(dot).backgroundColor;
        if (c && c !== "rgba(0, 0, 0, 0)") col.style.setProperty("--kc", c);
        col.dataset.polishColor = "1";
      }
    });
  }

  function decorateHabits() {
    const st = S();
    if (!st) return;
    const state = st.state;
    if (!state) return;

    view.querySelectorAll(".hb-card[data-habitrow]").forEach((card, i) => {
      card.style.setProperty("--i", String(Math.min(i, 12)));
      const id = card.dataset.habitrow;
      const h = (state.habits || []).find((x) => x.id === id);
      if (h && h.color && card.style.getPropertyValue("--hc") !== h.color) {
        card.style.setProperty("--hc", h.color);
      }
    });

    const daysEl = view.querySelector(".hb-days");
    if (!daysEl || daysEl.dataset.polishHero) return;
    const habits = (state.habits || []).filter((h) => !h.archived);
    if (!habits.length) return;

    const base = st.today ? st.today() : null;
    if (!base) return;

    const keys = [];
    for (let i = 6; i >= 0; i--) keys.push(st.addDays(base, -i));
    let total = 0;
    let done = 0;
    let best = 0;
    habits.forEach((h) => {
      keys.forEach((k) => {
        total += 1;
        if (st.habitDayChecked(h, k)) done += 1;
      });
      try {
        const s = st.habitStreak(h);
        if (s > best) best = s;
      } catch (e) {}
    });
    const pct = total ? Math.round((done / total) * 100) : 0;

    const hero = document.createElement("div");
    hero.className = "hb-hero";
    hero.innerHTML = `
      <div class="hb-hero-copy">
        <span class="hb-hero-kicker">本周概览</span>
        <b>${done}</b><em>次打卡</em>
        <p>过去 7 天的习惯完成情况</p>
      </div>
      <div class="hb-hero-stats">
        <div class="hb-hero-stat"><span>完成率</span><b>${pct}<i>%</i></b></div>
        <div class="hb-hero-stat"><span>最长连续</span><b>${best}<i>天</i></b></div>
        <div class="hb-hero-stat"><span>进行中</span><b>${habits.length}<i>项</i></b></div>
      </div>
      <div class="hb-hero-ring" style="--p:${pct}"><b>${pct}%</b></div>`;
    daysEl.insertAdjacentElement("afterend", hero);
    daysEl.dataset.polishHero = "1";
  }

  function decorateSubtitle() {
    const row = view.querySelector(".view-title-row");
    const title = row && row.querySelector(".view-title");
    if (!row || !title || row.querySelector(".polish-sub")) return;
    const st = S();
    if (!st) return;
    const state = st.state;
    if (!state) return;
    const v = state.ui.view;
    const open = view.querySelectorAll(".task:not(.done)").length;
    const done = view.querySelectorAll(".task.done").length;
    let text = "";
    if (v === "today") {
      const d = new Date();
      const wd = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][d.getDay()];
      text = `${d.getMonth() + 1}月${d.getDate()}日 ${wd}`;
    } else if (v === "tomorrow") {
      text = "明天";
    } else if (v === "completed") {
      text = `${done} 个已完成`;
    } else if (open > 0) {
      text = v === "all" ? `${open} 个任务` : `${open} 个待办`;
    }
    if (!text) return;
    const span = document.createElement("span");
    span.className = "polish-sub";
    span.textContent = text;
    title.insertAdjacentElement("afterend", span);
  }

  
  let dockState = null;
  function decorateCalendarDock() {
    const st = S();
    const v = (st && st.state && st.state.ui && st.state.ui.view) || app.dataset.view;
    if (v !== "calendar") { dockState = null; return; }

    const dock = view.querySelector(".cv-root .cal-dock");
    if (!dock) return;
    const sel = dock.querySelector(".cal-dock-sel");
    const mode = (st && st.state && st.state.ui && st.state.ui.calMode) || "month";
    const active = dock.querySelector(`.cal-dock-tab[data-calmode="${mode}"]`);
    if (!sel || !active) return;

    const dr = dock.getBoundingClientRect();
    const ar = active.getBoundingClientRect();
    const x = ar.left - dr.left;
    const w = ar.width;
    const sameDock = dockState && dockState.view === "calendar"
      && Math.abs(dockState.dockW - dr.width) < 1 && dockState.mode !== mode;

    if (sameDock) {
      sel.style.transition = "none";
      sel.style.left = `${dockState.left}px`;
      sel.style.width = `${dockState.width}px`;
      void sel.offsetWidth;
      sel.style.transition = "";
      requestAnimationFrame(() => {
        sel.style.left = `${x}px`;
        sel.style.width = `${w}px`;
      });
    } else {
      sel.style.left = `${x}px`;
      sel.style.width = `${w}px`;
    }

    /* 窄窗口下列表可横向滚动，保证当前项可见（ScrollableGroupTitle.ScrollToItem） */
    const tabs = dock.querySelector(".cal-dock-tabs");
    if (tabs && tabs.scrollWidth > tabs.clientWidth) {
      const target = active.offsetLeft - (tabs.clientWidth - active.offsetWidth) / 2;
      tabs.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
    }
    dockState = { view: "calendar", mode, left: x, width: w, dockW: dr.width };
  }

  function decorate() {
    markViewEnter();
    decorateTasks();
    decorateCountdown();
    decorateMatrix();
    decorateKanban();
    decorateHabits();
    decorateSubtitle();
    decorateCalendarDock();
  }

  function schedule() {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      try {
        decorate();
      } catch (e) {
        // 润色层不能影响主流程
        console.warn("[polish]", e);
      }
    });
  }

  const mo = new MutationObserver(schedule);
  mo.observe(view, { childList: true, subtree: true });
  window.addEventListener("resize", schedule, { passive: true });
  schedule();
})();
