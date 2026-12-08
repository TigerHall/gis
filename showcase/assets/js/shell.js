/* showcase/shell.js —— 讲解站公共外壳：主题切换 + 顶栏/页脚填充。
   纯原生，无框架、无 Web Components；每个功能页只链这一个公共脚本。 */
(function () {
  "use strict";
  var KEY = "ogv-blog-theme";

  function current() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }
  function setTheme(next) {
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem(KEY, next); } catch (e) {}
    document.dispatchEvent(new CustomEvent("ogv:theme", { detail: { theme: next } }));
  }
  window.ShowcaseTheme = { get: current, set: setTheme, toggle: function () { setTheme(current() === "dark" ? "light" : "dark"); } };

  function icon(name) {
    var m = {
      brand: "<circle cx='12' cy='12' r='10'/><path d='M21.5 15H17a2 2 0 0 0-2 2v4.5'/><path d='M7 3.3V5a3 3 0 0 0 3 3 2 2 0 0 1 2 2c0 1.1.9 2 2 2a2 2 0 0 0 2-2c0-1.1.9-2 2-2h3.2'/>",
      sun: "<circle cx='12' cy='12' r='4'/><path d='M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4'/>",
      moon: "<path d='M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z'/>",
      arrow: "<path d='M5 12h14M13 6l6 6-6 6'/>"
    };
    var body = m[name] || m.brand;
    return "<svg viewBox='0 0 24 24' width='16' height='16' fill='none' stroke='currentColor' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'>" + body + "</svg>";
  }

  var NAV = [
    { href: "index.html", label: "架构总览", key: "index" },
    { href: "export.html", label: "出图讲解", key: "export" }
  ];

  function render() {
    var page = document.body.getAttribute("data-page") || "index";
    var host = document.querySelector("[data-site-header]");
    if (host) {
      var links = NAV.map(function (n) {
        var cur = n.key === page ? ' aria-current="page"' : "";
        return '<a href="' + n.href + '"' + cur + ">" + n.label + "</a>";
      }).join("");
      host.innerHTML =
        '<div class="wrap">' +
        '  <a class="brand" href="index.html">' +
        '    <span class="brand-mark">' + icon("brand") + "</span>" +
        "    <span>OGV 讲解站 <small>/ showcase</small></span>" +
        "  </a>" +
        '  <nav class="nav">' + links +
        '    <button class="theme-toggle" type="button" data-theme-toggle aria-label="切换深浅主题" title="切换深浅主题">' + icon(current() === "dark" ? "sun" : "moon") + "</button>" +
        "  </nav>" +
        "</div>";
      host.className = "site-header";
      var btn = host.querySelector("[data-theme-toggle]");
      if (btn) btn.addEventListener("click", function () {
        window.ShowcaseTheme.toggle();
        btn.innerHTML = icon(current() === "dark" ? "sun" : "moon");
      });
    }
    var foot = document.querySelector("[data-site-footer]");
    if (foot) {
      foot.className = "site-footer";
      foot.innerHTML =
        '<div class="wrap">' +
        "  <span>海底地质一张图 · 功能讲解站 —— 每个功能页只加载自身所需模块</span>" +
        '  <span><a href="../index.html">打开平台</a> · <a href="../docs/features.html">完整功能文档</a> · <a href="../blog/index.html">视频与更新</a></span>' +
        "</div>";
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", render);
  } else render();
})();
