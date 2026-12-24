/* 桌面外壳桥接层
 * 只在 WebView2 宿主（OneForDone.exe）里生效，直接用浏览器打开时整段自动跳过。
 * 职责：把页面里自绘的标题栏接到真实的窗口操作上。
 */
(function () {
  var wv = window.chrome && window.chrome.webview;
  if (!wv) return;

  var root = document.documentElement;
  root.classList.add("is-desktop");

  function send(m) {
    try { wv.postMessage(m); } catch (e) { /* 宿主未就绪 */ }
  }

  /* 1. 窗口按钮：最小化 / 最大化 / 关闭 */
  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest("[data-win]");
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    var k = btn.getAttribute("data-win");
    if (k === "min") send("win:min");
    else if (k === "max") send("win:max");
    else if (k === "close") send("win:close");
  }, true);

  /* 2. 拖动标题栏空白区移动窗口；400ms 内二次按下视为双击 → 最大化/还原 */
  var lastDown = 0;
  document.addEventListener("mousedown", function (e) {
    if (e.button !== 0) return;
    if (!(e.target.closest && e.target.closest(".titlebar-drag"))) return;

    var now = Date.now();
    if (now - lastDown < 400) {
      lastDown = 0;
      send("win:max");
      return;
    }
    lastDown = now;
    send("win:drag");
  }, true);

  /* 3. 宿主回传最大化状态 → 切换按钮图标与提示 */
  var svgMax = '<svg width="11" height="11" viewBox="0 0 11 11"><rect x="2.5" y="2.5" width="6" height="6" stroke="currentColor" stroke-width="1" fill="none"/></svg>';
  var svgRestore = '<svg width="11" height="11" viewBox="0 0 11 11">' +
    '<rect x="2" y="3.8" width="5.2" height="4.7" stroke="currentColor" stroke-width="1" fill="none"/>' +
    '<path d="M3.7 3.8V2.3h5.1v4.9H7.5" stroke="currentColor" stroke-width="1" fill="none"/>' +
    '</svg>';

  wv.addEventListener("message", function (e) {
    var d = e.data;
    if (typeof d === "string" && d.indexOf("state:") === 0) {
      var isMax = d === "state:max";
      root.classList.toggle("win-max", isMax);
      var btn = document.querySelector('[data-win="max"]');
      if (!btn) return;
      btn.title = isMax ? "向下还原" : "最大化";
      btn.innerHTML = isMax ? svgRestore : svgMax;
      return;
    }
    /* 4. 宿主快捷键 → 页面动作（快捷键设置里的「快速添加任务」） */
    if (d === "hotkey:quickadd") {
      var qa = document.getElementById("qaInput");
      if (qa) { qa.focus(); qa.select && qa.select(); }
      return;
    }
    /* 4.5 远程日历抓取回包：app:fetch:<seq>:<ok>:<base64> */
    if (typeof d === "string" && d.indexOf("app:fetch:") === 0) {
      var parts = d.split(":");
      var seq = parts[2];
      var ok = parts[3] === "1";
      var b64 = parts.slice(4).join(":");
      var pend = fetches[seq];
      if (pend) {
        delete fetches[seq];
        try {
          var body = decodeURIComponent(escape(atob(b64 || "")));
          ok ? pend.resolve(body) : pend.reject(new Error(body));
        } catch (e) { pend.reject(e); }
      }
      return;
    }
    /* 5. 宿主回报开机自启真实状态 */
    if (typeof d === "string" && d.indexOf("app:autostart:") === 0) {
      var on = d.slice(-1) === "1";
      document.dispatchEvent(new CustomEvent("onefordone:autostart", { detail: on }));
    }
  });

  /* 远程日历抓取：C# 侧用 WebClient 拉取，绕开浏览器 CORS */
  var fetches = {};
  var fetchSeq = 0;
  function fetchIcs(url) {
    return new Promise(function (resolve, reject) {
      var seq = "f" + (++fetchSeq);
      fetches[seq] = { resolve: resolve, reject: reject };
      send("app:fetch:" + seq + ":" + btoa(unescape(encodeURIComponent(url))));
      setTimeout(function () {
        if (fetches[seq]) { delete fetches[seq]; reject(new Error("timeout")); }
      }, 22000);
    });
  }

  /* 提供给 app.js 的桌面能力入口 */
  window.__desk = {
    fetchIcs: fetchIcs,
    send: send,
    autostart: function (on) { send("app:autostart:" + (on ? "1" : "0")); },
    queryAutostart: function () { send("app:autostart?"); },
    widget: function (kind) { send("widget:" + (kind || "list")); }
  };
})();
