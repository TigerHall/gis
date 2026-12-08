/* changelog.js · 更新日志的唯一解析器
   docs/CHANGELOG.md 是主站也在用的真源，这里只负责把它切成条目渲染，不改内容。
   用法：FVLog.load(limit) → Promise<[{date, version, title, bodyMd}]> */
window.FVLog = (function () {
  var SRC = "../docs/CHANGELOG.md";
  var cache = null;

  function parse(md) {
    // 条目以 "## " 开头，格式：## 2026-10-27 — v3.9.3：标题
    var parts = md.split(/^## /m).slice(1);
    return parts.map(function (chunk) {
      var lines = chunk.split("\n");
      var head = lines.shift() || "";
      head = head.trim();
      var m = head.match(/^(\d{4}-\d{2}-\d{2})\s*[—-]\s*(v?[\d.]+)?\s*[:：]?\s*(.*)$/);
      var date = m ? m[1] : "";
      var version = m && m[2] ? m[2] : "";
      var title = m ? m[3] : head;
      if (version && title.indexOf(version) === 0) title = title.slice(version.length).replace(/^[:：\s]+/, "");
      return {
        date: date,
        version: version,
        title: title || "(未命名更新)",
        bodyMd: lines.join("\n"),
      };
    });
  }

  function load(limit) {
    if (cache) return Promise.resolve(limit ? cache.slice(0, limit) : cache);
    return fetch(SRC, { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .then(function (md) {
        cache = parse(md);
        return limit ? cache.slice(0, limit) : cache;
      });
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  /* 摘要渲染：只取条目里第一段正文（日志原文开头那块），去掉表格与代码 */
  function summary(md, max) {
    var blocks = md.split(/\n\s*\n/).map(function (b) { return b.trim(); }).filter(Boolean);
    var pick = "";
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (/^(>|\||```|####|---)/.test(b)) continue;
      pick = b;
      break;
    }
    pick = pick.replace(/^[-*]\s+/gm, "· ").replace(/[`*_]/g, "");
    max = max || 120;
    return esc(pick.length > max ? pick.slice(0, max) + "…" : pick);
  }

  return { load: load, summary: summary, esc: esc };
})();
