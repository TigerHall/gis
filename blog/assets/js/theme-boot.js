/* theme-boot.js · 必须在 <head> 里同步加载，早于 CSS，防止刷新闪白（FOUC）
   只做一件事：把主题写到 <html data-theme> 上。交互逻辑在 ogv.js。
   顺序：localStorage 中用户的选择 > 系统 prefers-color-scheme > 浅色兜底。 */
(function () {
  var KEY = "ogv-blog-theme";
  var theme = "light";
  try {
    // iframe 样板页由播放器显式带上 ?theme=，优先级最高
    var fromUrl = new URLSearchParams(location.search).get("theme");
    var saved = localStorage.getItem(KEY);
    if (fromUrl === "light" || fromUrl === "dark") {
      theme = fromUrl;
    } else if (saved === "light" || saved === "dark") {
      theme = saved;
    } else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      theme = "dark";
    }
  } catch (e) { /* 隐私模式 / file:// 下 localStorage 可能抛错，用兜底 */ }
  document.documentElement.setAttribute("data-theme", theme);
})();
