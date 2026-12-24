
(() => {
  "use strict";

  const view = document.getElementById("view");
  if (!view) return;

  let frame = 0;
  let lastKey = "";
  let lastMode = "";

  function activeDock() {
    const dock = view.querySelector(".cal-dock");
    if (!dock) return null;
    const sel = dock.querySelector(".cal-dock-sel");
    const tab = dock.querySelector(".cal-dock-tab.is-on");
    return sel && tab ? { dock, sel, tab } : null;
  }

  function paint() {
    const hit = activeDock();
    if (!hit) { lastKey = ""; return; }
    const { dock, sel, tab } = hit;
    const dr = dock.getBoundingClientRect();
    const tr = tab.getBoundingClientRect();
    const left = Math.round((tr.left - dr.left) * 100) / 100;
    const width = Math.round(tr.width * 100) / 100;
    const key = `${tab.dataset.calmode}:${left}:${width}:${Math.round(dr.width)}`;

    const mode = tab.dataset.calmode;
    if (!dock.dataset.selInit) {
      /* 切视图会整体重建 .cv-dock，新节点没有上一帧的位置。
         ScrollableGroupTitle.ScrollToItem 的选中层是 400ms CubicEaseOut 移动，
         所以先把它放到「上一个视图」的位置，再过渡到新位置。 */
      let fromLeft = left, fromWidth = width;
      if (lastMode && lastMode !== mode) {
        const prev = dock.querySelector(`.cal-dock-tab[data-calmode="${lastMode}"]`);
        if (prev) {
          const pr = prev.getBoundingClientRect();
          fromLeft = Math.round((pr.left - dr.left) * 100) / 100;
          fromWidth = Math.round(pr.width * 100) / 100;
        }
      }
      sel.style.transition = "none";
      sel.style.left = `${fromLeft}px`;
      sel.style.width = `${fromWidth}px`;
      void sel.offsetWidth;
      sel.style.transition = "";
      dock.dataset.selInit = "1";
      if (fromLeft !== left || fromWidth !== width) {
        requestAnimationFrame(() => {
          sel.style.left = `${left}px`;
          sel.style.width = `${width}px`;
        });
      }
    } else if (key !== lastKey) {
      sel.style.left = `${left}px`;
      sel.style.width = `${width}px`;
    }
    lastMode = mode;
    lastKey = key;

    /* 窄宽度下保证当前项可见（ScrollableGroupTitle 的原生滚动行为） */
    const tabs = dock.querySelector(".cal-dock-tabs");
    if (tabs && tabs.scrollWidth > tabs.clientWidth + 1) {
      const l = tab.offsetLeft;
      const r = l + tab.offsetWidth;
      if (l < tabs.scrollLeft) tabs.scrollLeft = Math.max(0, l - 4);
      else if (r > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = r - tabs.clientWidth + 4;
    }
  }

  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; paint(); });
  }

  new MutationObserver(schedule).observe(view, { childList: true, subtree: true });
  window.addEventListener("resize", schedule, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
  schedule();
})();