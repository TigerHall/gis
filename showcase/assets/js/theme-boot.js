/* 同步主题引导：必须早于 CSS，避免闪白。与 blog 共用同一个存储 key。 */
(function () {
  var key = "ogv-blog-theme";
  var t = null;
  try { t = localStorage.getItem(key); } catch (e) {}
  if (t !== "light" && t !== "dark") {
    t = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  document.documentElement.setAttribute("data-theme", t);
})();
