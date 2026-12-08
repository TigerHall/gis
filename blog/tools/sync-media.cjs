/* ═══════════════════════════════════════════════════════════════
   sync-media.cjs · 产线 video/ → 发布镜像 blog/media/ 的单向同步
   -------------------------------------------------------------------
   用法（在仓库任意目录）：
     node blog/tools/sync-media.cjs
   可选：--dry 只打印将要做的事，不写文件。

   为什么不是简单 mv/cp：
     · video/ 有 tools/*.cjs 硬编码 video/shots 路径、26M 调试截图、
       21M 导出中间产物 —— 整搬会弄坏产线、把垃圾塞进静态站。
     · 发布镜像只保留「播放必需」：deck 运行时 + series 令牌 +
       deck.html 实际引用的截图，共约 11M。
     · deck.html 需要在发布态额外挂主题桥 / BGM / 浅色覆盖 / 令牌底色，
       这些增强做成**幂等变换**，产线重跑不会丢、也不会叠加两遍。

   约定：video/ 是唯一真源（内容 + 时间轴 + 配音），blog/media/ 是派生产物。
   只改 blog/media/ 里的文件会在下次同步时被覆盖 —— 要改就改产线或本脚本。
   ═══════════════════════════════════════════════════════════════ */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const SRC = path.join(ROOT, "video");
const DST = path.join(ROOT, "blog", "media");
const DRY = process.argv.includes("--dry");
const log = (s) => console.log((DRY ? "[dry] " : "") + s);

function ensureDir(p) { if (!DRY) fs.mkdirSync(p, { recursive: true }); }
function copy(rel, from, to) {
  const a = path.join(from, rel), b = path.join(to, rel);
  if (!fs.existsSync(a)) { console.warn("  ! 源缺失，跳过: " + rel); return; }
  ensureDir(path.dirname(b));
  log("  copy " + rel);
  if (!DRY) fs.copyFileSync(a, b);
}

/* ── 发布态增强：全部幂等 ───────────────────────────────────── */
const FAVICON = "<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2399CC99' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='12' cy='12' r='10'/%3E%3Cpath d='M21.54 15H17a2 2 0 0 0-2 2v4.54M7 3.34V5a3 3 0 0 0 3 3 2 2 0 0 1 2 2c0 1.1.9 2 2 2a2 2 0 0 0 2-2c0-1.1.9-2 2-2h3.17M11 21.95V18a2 2 0 0 0-2-2 2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H2.05'/%3E%3C/svg%3E\">";

function enhance(html) {
  // 1. favicon 换成 OGV 地球标
  html = html.replace(/<link rel="icon"[^>]*>/, FAVICON);

  // 2. 主题引导 + bgm.css + 浅色覆盖（只插一次）
  if (html.indexOf("deck-theme.js") < 0) {
    html = html.replace(
      /(<link rel="stylesheet" href="assets\/dv\.css">)/,
      "<script src=\"assets/deck-theme.js\"></script>\n" +
      "<link rel=\"stylesheet\" href=\"assets/bgm.css\">\n$1"
    );
  }
  if (html.indexOf("series-light.css") < 0) {
    html = html.replace(
      /(<link rel="stylesheet" href="\.\.\/series\/series\.css">)/,
      "$1\n<link rel=\"stylesheet\" href=\"../series/series-light.css\">"
    );
  }
  // 1.2.0 四版审片修复：发布层补丁（浅色指向环 / 竖版重映射 / 动效对应 / 合规角标）
  if (html.indexOf("series-publish.css") < 0) {
    html = html.replace(
      /(<link rel="stylesheet" href="\.\.\/series\/series-light\.css">)/,
      "$1\n<link rel=\"stylesheet\" href=\"../series/series-publish.css\">"
    );
  }

  // 3. body 不写死主题（交给 deck-theme.js）
  html = html.replace(/\sdata-theme="(?:dark|light)"/, "");

  // 4. 场景底色改走令牌，黑白自动换
  html = html.replace(/data-bg="#[0-9A-Fa-f]{3,8}"/g, 'data-bg="var(--fv-bg)"');

  // 5. voice-data 只插入 bgm 字段 —— 绝不重排整块时间轴（人工核对要用）
  const m = html.match(/<script id="voice-data"[^>]*>([\s\S]*?)<\/script>/);
  if (m && !/"bgm"\s*:/.test(m[1])) {
    const block = '"bgm": {\n' +
      '    "_doc": "BGM 混音参数。不填 src 则 Web Audio 合成（免版权、随主题换音色、与 cue 自动卡点）；填音频路径则改用该曲，走同一套 ducking。",\n' +
      '    "bpm": 96,\n    "duck": 0.20,\n    "bed": 0.52,\n    "src": ""\n' +
      '  },\n';
    // 优先插在 "gap" 之后；没有 gap 就插在 JSON 开头
    const gapRe = /(^[ \t]*"gap"\s*:[^\n]*\n)/m;
    if (gapRe.test(m[1])) {
      html = html.replace(m[1], m[1].replace(gapRe, (line) => line + "  " + block));
    } else {
      html = html.replace(m[1], m[1].replace(/(\{\s*\n)/, "$1  " + block));
    }
  }

  // 6. BGM 脚本挂在 dv.js 之后（只插一次）
  if (html.indexOf("assets/bgm.js") < 0) {
    html = html.replace(
      /(<script src="assets\/dv\.js"><\/script>)/,
      "$1\n<script src=\"assets/bgm.js\"></script>"
    );
  }
  // 7. 片尾合规角标（音画质量门 #7）：AI 配音标注 + 配乐来源 + 授权规范入口。
  //    属内容层，导出成片保留；BGM 开关等审片控件仍由 bgm.css 在 export 态隐藏。
  if (html.indexOf('class="sh-credit"') < 0) {
    var credit =
      '\n      <div class="sh-credit" data-at="0" data-anim="fade" data-delay="760">' +
      '\n        <span>旁白 · <b>AI 语音合成</b> msedge-tts / zh-CN-YunyangNeural</span>' +
      '\n        <span>配乐 · <b>Web Audio 程序化合成</b>，无第三方素材</span>' +
      '\n        <a href="../../docs/video-bgm.md" target="_blank" rel="noopener">配乐与署名规范</a>' +
      '\n      </div>';
    html = html.replace(/(<p class="fv-lead" id="end-next"[^>]*>[^\n]*<\/p>)/, "$1" + credit);
  }
  return html;
}

/* ── 主流程 ─────────────────────────────────────────────────── */
function main() {
  if (!fs.existsSync(SRC)) { console.error("找不到产线目录: " + SRC); process.exit(1); }
  log("产线 → " + path.relative(ROOT, SRC));
  log("发布 → " + path.relative(ROOT, DST));

  const ep = "ep000";
  ["assets/dv.css", "assets/dv.js", "assets/voice.wav", "deck.srt"].forEach(f => copy(f, path.join(SRC, ep), path.join(DST, ep)));
  const vdir = path.join(SRC, ep, "assets", "voice");
  if (fs.existsSync(vdir)) {
    fs.readdirSync(vdir).filter(f => f.endsWith(".mp3")).forEach(f => copy("assets/voice/" + f, path.join(SRC, ep), path.join(DST, ep)));
  }
  copy("series.css", path.join(SRC, "series"), path.join(DST, "series"));

  // deck.html 里实际引用的截图（不搬 26M 调试图）
  const srcHtml = fs.readFileSync(path.join(SRC, ep, "deck.html"), "utf8");
  const shots = [...new Set((srcHtml.match(/shots\/[\w-]+\.png/g) || []))];
  log("  引用截图 " + shots.length + " 张");
  shots.forEach(f => copy(f, path.join(SRC), path.join(DST)));

  const out = enhance(srcHtml);
  const target = path.join(DST, ep, "deck.html");
  log("  write ep000/deck.html (发布增强)");
  if (!DRY) { ensureDir(path.dirname(target)); fs.writeFileSync(target, out, "utf8"); }

  log("完成。运行 node .workbuddy/artifacts/verify-deck.cjs 验收。");
}
main();
