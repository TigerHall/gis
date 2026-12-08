/* ═══════════════════════════════════════════════════════════════
   deck-theme.js · 帧语 deck ↔ blog 站点 的主题桥（head/body 开头同步加载）
   -------------------------------------------------------------------
   dv.js 的主题真源是 localStorage['fv-theme'] + body.dataset.theme，
   blog 的真源是 localStorage['ogv-blog-theme'] + html.dataset.theme。
   这个脚本把两者对齐，并支持 iframe 显式传参 / 父页 postMessage / 跨标签同步。
   ⚠️ 不改 dv.js（引擎只读）；只在它 boot() 之前把 fv-theme 写好。
   ═══════════════════════════════════════════════════════════════ */
(function () {
  var BLOG_KEY = "ogv-blog-theme";
  var DECK_KEY = "fv-theme";
  var qs = new URLSearchParams(location.search);

  function pick() {
    var t = qs.get("theme");
    if (t === "light" || t === "dark") return t;
    try {
      var b = localStorage.getItem(BLOG_KEY);
      if (b === "light" || b === "dark") return b;
      var f = localStorage.getItem(DECK_KEY);
      if (f === "light" || f === "dark") return f;
    } catch (e) {}
    return (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
  }

  function apply(t, persist) {
    if (document.body) document.body.dataset.theme = t;
    document.documentElement.setAttribute("data-theme", t);
    if (persist !== false) {
      try { localStorage.setItem(DECK_KEY, t); } catch (e) {}
    }
    document.dispatchEvent(new CustomEvent("fv:theme", { detail: { theme: t } }));
  }

  apply(pick(), true);

  // 父页（ogv-player）实时推送主题，避免 iframe 只认打开那一刻
  window.addEventListener("message", function (e) {
    if (!e.data || e.data.type !== "ogv:theme") return;
    var t = e.data.theme;
    if (t === "light" || t === "dark") apply(t, true);
  });
  // 同源跨标签 / 站点顶栏切换
  window.addEventListener("storage", function (e) {
    if (e.key === BLOG_KEY && (e.newValue === "light" || e.newValue === "dark")) apply(e.newValue, true);
  });

  // dv.js 的 T 键切主题只改 body.dataset.theme，不发事件 —— 用 observer 兜住，
  // 让 BGM 音色重建、blog 站的主题记忆也同步，且不产生事件循环。
  function watchBody() {
    if (!document.body || !window.MutationObserver) return;
    var mo = new MutationObserver(function () {
      var t = document.body.dataset.theme;
      if (t !== "light" && t !== "dark") return;
      document.documentElement.setAttribute("data-theme", t);
      try { localStorage.setItem(BLOG_KEY, t); } catch (e) {}
      document.dispatchEvent(new CustomEvent("fv:theme", { detail: { theme: t, fromEngine: true } }));
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ["data-theme"] });
  }
  if (document.body) watchBody();
  else document.addEventListener("DOMContentLoaded", watchBody);
})();
