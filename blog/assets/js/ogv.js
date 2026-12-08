/* ═══════════════════════════════════════════════════════════════
   ogv.js · blog 站可复用组件库（原生 Web Components，无框架 / 无构建）
   -------------------------------------------------------------------
   设计：全部使用 light-DOM Custom Elements，因此直接复用 tokens.css
   的双主题变量，主题切换时组件与内嵌 SVG 自动换色、无需换文件。

   组件清单（写 HTML 即可复用）：
     <ogv-site-header>              顶栏（导航高亮 + 主题切换）
     <ogv-site-footer>              页脚
     <ogv-theme-toggle>             深浅主题切换器（可单独放）
     <ogv-icon name="sun">          矢量图标
     <ogv-svg-art name="bathymetry"> 矢量插画（含 CSS 动效）
     <ogv-hero-art>                 Hero 主视觉
     <ogv-badge>                    系列 / 形式 / 状态 / 关键词徽标
     <ogv-section-head>             区块标题行
     <ogv-video-card>               单条视频卡片（row / grid 两形态）
     <ogv-video-list>               视频更新列表（读 JSON、筛选、排序）
     <ogv-player>                   播放弹窗（原生 <dialog>）

   全局 API：window.OGV.theme / OGV.esc / OGV.loadEpisodes /
            OGV.badge() / OGV.art() / OGV.icon() / OGV.FORMATS / OGV.STATES
   ═══════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  var OGV = window.OGV = window.OGV || {};

  /* ── 0. 工具 ─────────────────────────────────────────────── */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function attr(node, name, fallback) {
    return node.hasAttribute(name) ? node.getAttribute(name) : fallback;
  }
  OGV.esc = esc;

  /* ── 1. 主题（与 theme-boot.js 共用同一个 key）────────────── */
  var THEME_KEY = "ogv-blog-theme";
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function systemTheme() { return mq && mq.matches ? "dark" : "light"; }
  function savedTheme() {
    try {
      var v = localStorage.getItem(THEME_KEY);
      return (v === "light" || v === "dark") ? v : null;
    } catch (e) { return null; }
  }
  var theme = {
    get: function () {
      return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    },
    /** remember=true 写入 localStorage；false 只跟随系统 */
    set: function (value, remember) {
      var next = value === "dark" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      if (remember !== false) {
        try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
      }
      document.dispatchEvent(new CustomEvent("ogv:theme", { detail: { theme: next } }));
      return next;
    },
    toggle: function () { return theme.set(theme.get() === "dark" ? "light" : "dark"); },
    isManual: function () { return !!savedTheme(); }
  };
  OGV.theme = theme;

  // 未手动选择时，跟随系统变化；跨标签页同步
  if (mq && mq.addEventListener) {
    mq.addEventListener("change", function (e) {
      if (!savedTheme()) theme.set(e.matches ? "dark" : "light", false);
    });
  }
  window.addEventListener("storage", function (e) {
    if (e.key !== THEME_KEY || !e.newValue) return;
    if (e.newValue === "light" || e.newValue === "dark") theme.set(e.newValue, false);
  });

  /* ── 2. 图标（全部内联 SVG，currentColor 自动换色）───────── */
  var ICONS = {
    sun: "<circle cx='12' cy='12' r='4'/><path d='M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4'/>",
    moon: "<path d='M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z'/>",
    /* OGV 品牌标 = 主站 assets/images/icon.svg（lucide earth），路径抄进来保持 currentColor */
    brand: "<circle cx='12' cy='12' r='10'/><path d='M21.54 15H17a2 2 0 0 0-2 2v4.54'/><path d='M7 3.34V5a3 3 0 0 0 3 3 2 2 0 0 1 2 2c0 1.1.9 2 2 2a2 2 0 0 0 2-2c0-1.1.9-2 2-2h3.17'/><path d='M11 21.95V18a2 2 0 0 0-2-2 2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H2.05'/>",
    menu: "<path d='M4 7h16M4 12h16M4 17h16'/>",
    close: "<path d='M6 6l12 12M18 6L6 18'/>",
    play: "<path d='M8 5.5 19 12 8 18.5Z'/>",
    "play-circle": "<circle cx='12' cy='12' r='9'/><path d='M10 8.5 16 12l-6 3.5Z'/>",
    plus: "<rect x='3' y='3' width='18' height='18' rx='5'/><path d='M12 7v10M7 12h10'/>",
    "arrow-right": "<path d='M4 12h15M13 6l6 6-6 6'/>",
    slides: "<rect x='6' y='3' width='15' height='15' rx='2'/><rect x='3' y='6' width='15' height='15' rx='2'/><path d='M7 10h8M7 14h5'/>",
    pulse: "<path d='M2 15c4-7 6 3 10-3s6-5 10-7'/><circle cx='12' cy='9' r='1.6'/><circle cx='12' cy='9' r='4.5' opacity='.55'/>",
    video: "<rect x='2' y='5' width='20' height='14' rx='2'/><path d='M10 9.5 15 12l-5 2.5Z'/><path d='M5 21h14'/>",
    player: "<rect x='2' y='4' width='20' height='13' rx='2'/><path d='M10 8.5 15 10.5l-5 2Z'/><path d='M4 20h16'/><rect x='5' y='19' width='6' height='2' rx='1'/>",
    fullscreen: "<path d='M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'/>",
    vector: "<path d='M4 4h6v6H4zM14 14h6v6h-6zM14 4l6 6M4 14l6 6'/>",
    layers: "<path d='M12 3 2 8l10 5 10-5-10-5ZM2 13l10 5 10-5M2 18l10 5 10-5'/>",
    clock: "<circle cx='12' cy='12' r='9'/><path d='M12 7v5l3 2'/>",
    check: "<path d='M4 12.5 9 17.5 20 6.5'/>"
  };
  function iconHTML(name, cls) {
    var body = ICONS[name] || ICONS.vector;
    return "<ogv-icon" + (cls ? ' class="' + esc(cls) + '"' : "") + " name=\"" + esc(name) + "\">" +
      "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.6' " +
      "stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'>" + body + "</svg></ogv-icon>";
  }
  OGV.icon = iconHTML;

  class OgvIcon extends HTMLElement {
    static get observedAttributes() { return ["name"]; }
    connectedCallback() { this._sync(); }
    attributeChangedCallback() { if (this.isConnected) this._sync(); }
    _sync() {
      var name = attr(this, "name", "vector");
      var body = ICONS[name] || ICONS.vector;
      this.innerHTML = "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' " +
        "stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'>" +
        body + "</svg>";
      this.setAttribute("aria-hidden", "true");
    }
  }

  /* ── 3. 矢量插画注册表（无位图；class 驱动 CSS 变量换色 + 动效）─ */
  var ART = {
    /* Hero：等深线 + 洋中脊描绘 + 点位脉冲 */
    bathymetry: {
      viewBox: "0 0 736 360",
      body:
        "<path class='grid' stroke-width='1' d='M0 60H736M0 120H736M0 180H736M0 240H736M0 300H736M92 0V360M184 0V360M276 0V360M368 0V360M460 0V360M552 0V360M644 0V360'/>" +
        "<path class='iso-1' stroke-width='1.6' d='M0 232C78 188 132 268 232 228S382 128 482 148 650 106 736 84'/>" +
        "<path class='iso-2' stroke-width='1.6' d='M0 262C82 218 140 296 240 256S390 158 490 178 656 138 736 116'/>" +
        "<path class='iso-3' stroke-width='1.6' d='M0 292C86 248 148 324 248 284S398 188 498 208 654 172 736 148'/>" +
        "<path class='iso-4' stroke-width='1.8' d='M0 322C90 278 156 350 256 312S406 218 506 238 652 206 736 182'/>" +
        "<path class='contour' d='M40 336C120 300 168 262 236 246S342 254 412 226 530 162 588 130 690 76 736 60'/>" +
        "<circle class='dot' cx='236' cy='246' r='5'/><circle class='pulse' cx='236' cy='246' r='15' stroke-width='1.6'/>" +
        "<circle class='pulse pulse--delay' cx='236' cy='246' r='27' stroke-width='1'/>" +
        "<circle class='dot' cx='412' cy='226' r='4'/><circle class='pulse' cx='412' cy='226' r='12' stroke-width='1.4'/>" +
        "<circle class='dot' cx='588' cy='130' r='4'/><circle class='pulse' cx='588' cy='130' r='12' stroke-width='1.4'/>" +
        "<path class='arrow' stroke-width='1.6' d='M652 60h44M688 52l8 8-8 8'/>"
    },
    /* HTML 翻页稿 */
    slides: {
      viewBox: "0 0 152 86",
      body:
        "<rect class='panel' x='34' y='16' width='84' height='54' rx='4' stroke-width='1'/>" +
        "<rect class='panel' x='28' y='22' width='84' height='54' rx='4' stroke-width='1.4'/>" +
        "<path class='ink-line' stroke-width='2.4' d='M36 32h24'/>" +
        "<path class='soft-line' stroke-width='1.6' d='M36 40h56M36 46h44M36 52h52'/>" +
        "<circle class='dot' cx='44' cy='64' r='2.6'/><circle cx='54' cy='64' r='2.6' class='soft-line' fill='none' stroke-width='1.2'/>" +
        "<circle cx='64' cy='64' r='2.6' class='soft-line' fill='none' stroke-width='1.2'/>"
    },
    /* 图层树 + 小图表 */
    layers: {
      viewBox: "0 0 152 86",
      body:
        "<rect class='panel' x='20' y='14' width='112' height='58' rx='4' stroke-width='1'/>" +
        "<path class='soft-line' stroke-width='1' d='M20 26h112'/>" +
        "<circle class='dot' cx='28' cy='20' r='2'/><circle cx='35' cy='20' r='2' class='soft-line' fill='none' stroke-width='1'/>" +
        "<path class='ink-line' stroke-width='2' d='M28 36h6M28 44h6M28 52h6M28 60h6'/>" +
        "<path class='soft-line' stroke-width='2' d='M42 36h42M42 44h30M42 52h48M42 60h22'/>" +
        "<rect class='plot' x='100' y='34' width='28' height='32' rx='1' stroke-width='1.2'/>" +
        "<path class='ink-line' stroke-width='1.6' d='M106 58l8-10 6 6 6-12'/>"
    },
    /* 点集转线 */
    points: {
      viewBox: "0 0 152 86",
      body:
        "<rect class='panel' x='22' y='12' width='108' height='62' rx='4' stroke-width='1'/>" +
        "<path class='contour' d='M30 66 48 52 68 58 88 34 108 42 122 24'/>" +
        "<circle class='pulse' cx='68' cy='58' r='9' stroke-width='1.2'/>" +
        "<g class='dot'><circle cx='30' cy='66' r='3'/><circle cx='48' cy='52' r='3'/><circle cx='68' cy='58' r='3'/>" +
        "<circle cx='88' cy='34' r='3'/><circle cx='108' cy='42' r='3'/><circle cx='122' cy='24' r='3'/></g>"
    },
    /* 桌面 GIS 界面 */
    arcgis: {
      viewBox: "0 0 152 86",
      body:
        "<rect class='panel' x='18' y='12' width='116' height='62' rx='4' stroke-width='1'/>" +
        "<path class='soft-line' stroke-width='1' d='M18 24h116M52 24v50'/>" +
        "<path class='ink-line' stroke-width='2' d='M24 17h16M46 17h14M66 17h16'/>" +
        "<path class='soft-line' stroke-width='2' d='M26 32h20M26 40h16M26 48h20M26 56h12'/>" +
        "<path class='plot' d='M62 68 78 44 94 56 112 34 128 44 128 68Z' stroke-width='0'/>" +
        "<path class='ink-line' stroke-width='1.8' d='M62 62 78 44 94 56 112 34 128 44'/>"
    },
    /* 经纬网 / 投影 */
    graticule: {
      viewBox: "0 0 152 86",
      body:
        "<rect class='panel' x='20' y='12' width='112' height='62' rx='4' stroke-width='1'/>" +
        "<ellipse class='plot' cx='76' cy='43' rx='44' ry='26' stroke-width='1.4'/>" +
        "<path class='soft-line' stroke-width='1' d='M32 43h88M76 17v52M46 26l60 34M46 60l60-34'/>" +
        "<ellipse cx='76' cy='43' rx='44' ry='12' fill='none' class='ink-line' stroke-width='1'/>" +
        "<circle class='dot' cx='76' cy='43' r='3.4'/><path class='ink-line' stroke-width='1.6' d='M76 43l28-13'/>"
    },
    /* 内嵌视频 */
    video: {
      viewBox: "0 0 152 86",
      body:
        "<rect class='panel' x='20' y='14' width='112' height='58' rx='4' stroke-width='1'/>" +
        "<circle class='plot' cx='76' cy='43' r='17' stroke-width='1.4'/>" +
        "<path class='ink-line' stroke-width='2' d='M71 36l11 7-11 7Z'/>" +
        "<path class='soft-line' stroke-width='1.6' d='M28 64h96'/><circle class='dot' cx='34' cy='64' r='2.4'/>"
    },
    /* HTML5 播放组件 */
    player: {
      viewBox: "0 0 152 86",
      body:
        "<rect class='panel' x='20' y='12' width='112' height='58' rx='4' stroke-width='1'/>" +
        "<path class='ink-line' stroke-width='2' d='M28 22h30M28 30h22M28 38h34'/>" +
        "<rect class='plot' x='72' y='20' width='52' height='30' rx='2' stroke-width='1.2'/>" +
        "<path class='ink-line' stroke-width='1.6' d='M80 42l10-12 8 8 10-14'/>" +
        "<path class='soft-line' stroke-width='1.6' d='M28 60h96'/><rect class='dot' x='28' y='59' width='34' height='3' rx='1.5'/>"
    }
  };
  function artHTML(name) {
    // 允许台账直接给内嵌 SVG 字符串（用 currentColor / var(--…) 即可随主题换色）
    if (typeof name === "string" && name.trim().indexOf("<svg") === 0) {
      return "<span class='ogv-art-frame'>" + name + "</span>";
    }
    var a = ART[name] || ART.slides;
    // 用 span 而非 div：视频卡片是 <button>，内部只允许 phrasing content
    return "<span class='ogv-art-frame'><svg class='ogv-art' viewBox='" + a.viewBox + "' " +
      "preserveAspectRatio='xMidYMid slice' fill='none' role='img' aria-hidden='true'>" +
      a.body + "</svg></span>";
  }
  OGV.art = artHTML;
  OGV.ART_KEYS = Object.keys(ART);

  class OgvSvgArt extends HTMLElement {
    static get observedAttributes() { return ["name"]; }
    connectedCallback() { this._render(); }
    attributeChangedCallback() { if (this.isConnected) this._render(); }
    _render() {
      var name = attr(this, "name", "slides");
      this.innerHTML = artHTML(name);
      if (this.hasAttribute("label")) this.setAttribute("aria-label", this.getAttribute("label"));
    }
  }
  class OgvHeroArt extends HTMLElement {
    connectedCallback() {
      if (this._done) return;
      this._done = true;
      this.innerHTML = artHTML(attr(this, "name", "bathymetry"));
    }
  }

  /* ── 4. 徽标（系列 / 呈现形式 / 状态 / 关键词）────────────── */
  var FORMATS = {
    /* deck = 帧语工坊产线出的 HTML 讲解稿：有配音、字幕、时间轴动效，是主力形态 */
    deck:   { label: "HTML 讲解稿", icon: "slides", hint: "配音 + 字幕 + 音画卡点，可黑白双主题" },
    slides: { label: "HTML 翻页", icon: "slides", hint: "左右方向键翻页，Esc 退出" },
    svg:    { label: "SVG 动效", icon: "pulse",  hint: "矢量路径描绘与点位脉冲" },
    video:  { label: "内嵌 video", icon: "video", hint: "浏览器原生 video 控件" },
    player: { label: "HTML5 播放", icon: "player", hint: "章节 / 字幕 / 倍速" }
  };
  var STATES = {
    published: { label: "已上线" },
    drafting:  { label: "制作中" },
    planned:   { label: "计划中" }
  };
  OGV.FORMATS = FORMATS;
  OGV.STATES = STATES;

  /** 生成徽标 HTML；列表渲染与页面手写都用它，保证全局一致 */
  function badge(o) {
    o = o || {};
    var tone = o.tone || "soft";
    var label = o.label == null ? "" : o.label;
    return "<span class='ogv-badge ogv-badge--" + esc(tone) + "'>" +
      (o.icon ? iconHTML(o.icon) : "") + "<span>" + esc(label) + "</span></span>";
  }
  function formatBadge(id, published) {
    var f = FORMATS[id] || FORMATS.slides;
    return badge({ tone: published ? "solid" : "outline", icon: f.icon, label: f.label });
  }
  function stateBadge(id) {
    var s = STATES[id] || STATES.drafting;
    var tone = id === "published" ? "soft" : "state-" + id;
    return badge({ tone: tone, label: s.label });
  }
  OGV.badge = badge;
  OGV.formatBadge = formatBadge;
  OGV.stateBadge = stateBadge;

  class OgvBadge extends HTMLElement {
    static get observedAttributes() { return ["tone", "icon", "label"]; }
    connectedCallback() { this._render(); }
    attributeChangedCallback() { if (this.isConnected) this._render(); }
    _render() {
      var tone = attr(this, "tone", "soft");
      var icon = attr(this, "icon", "");
      var label = this.hasAttribute("label") ? this.getAttribute("label") : this._text || "";
      if (!this._text) this._text = this.textContent.trim();
      label = label || this._text || "";
      this.className = "ogv-badge ogv-badge--" + tone;
      this.innerHTML = (icon ? iconHTML(icon) : "") + "<span>" + esc(label) + "</span>";
    }
  }

  /* ── 5. 主题切换器 ───────────────────────────────────────── */
  class OgvThemeToggle extends HTMLElement {
    connectedCallback() {
      if (this._done) return;
      this._done = true;
      this.innerHTML =
        "<div class='theme-toggle' role='radiogroup' aria-label='主题模式'>" +
        "<button type='button' role='radio' data-value='light' aria-label='浅色主题' title='浅色'>" + iconHTML("sun") + "</button>" +
        "<button type='button' role='radio' data-value='dark' aria-label='深色主题' title='深色'>" + iconHTML("moon") + "</button>" +
        "</div>";
      var self = this;
      this.addEventListener("click", function (e) {
        var btn = e.target.closest("button[data-value]");
        if (btn) theme.set(btn.getAttribute("data-value"));
      });
      this.addEventListener("keydown", function (e) {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        var btns = Array.prototype.slice.call(self.querySelectorAll("button[data-value]"));
        var i = btns.indexOf(document.activeElement);
        var next = btns[(i + (e.key === "ArrowRight" ? 1 : btns.length - 1)) % btns.length];
        if (next) { next.focus(); theme.set(next.getAttribute("data-value")); }
      });
      document.addEventListener("ogv:theme", function () { self._sync(); });
      this._sync();
    }
    _sync() {
      var current = theme.get();
      this.querySelectorAll("button[data-value]").forEach(function (b) {
        var on = b.getAttribute("data-value") === current;
        b.setAttribute("aria-checked", String(on));
        b.tabIndex = on ? 0 : -1;
      });
    }
  }

  /* ── 6. 顶栏 / 页脚 / 区块标题 ───────────────────────────── */
  var NAV = [
    { key: "home",   href: "index.html",  label: "首页" },
    { key: "videos", href: "videos.html", label: "功能视频" },
    { key: "log",    href: "log.html",    label: "更新日志" },
    { key: "notes",  href: "notes.html",  label: "技术笔记" },
    { key: "showcase", href: "../showcase/index.html", label: "功能讲解" },
    { key: "about",  href: "about.html",  label: "关于" }
  ];
  class OgvSiteHeader extends HTMLElement {
    connectedCallback() {
      if (this._done) return;
      this._done = true;
      var page = document.body.getAttribute("data-page") || "";
      var links = NAV.map(function (n) {
        return "<a href='" + n.href + "' data-nav='" + n.key + "'" +
          (n.key === page ? " aria-current='page'" : "") + ">" + n.label + "</a>";
      }).join("");
      /* 原生 <details> 做导航：宽屏常开当横向导航，窄屏折叠成下拉面板。
         主题切换用 CSS order 挪到汉堡按钮左边，DOM 顺序保持一套。 */
      this.innerHTML =
        "<header class='site-header'><div class='wrap'>" +
        "<a class='brand' href='index.html'>" + iconHTML("brand", "brand-mark") +
        "<span>海底地质一张图</span><small>OGV</small></a>" +
        "<details class='nav-details'>" +
          "<summary aria-label='展开导航菜单'>" +
            iconHTML("menu", "ic-menu") + iconHTML("close", "ic-close") +
            "<span>菜单</span></summary>" +
          "<nav class='nav' aria-label='主导航'>" + links +
          "<a class='cta' href='../index.html'>打开平台</a></nav>" +
        "</details>" +
        "<ogv-theme-toggle></ogv-theme-toggle>" +
        "</div></header>";

      var details = this.querySelector(".nav-details");
      var narrow = window.matchMedia("(max-width: 760px)");
      function sync() { details.open = !narrow.matches; }
      sync();
      if (narrow.addEventListener) narrow.addEventListener("change", sync);
      else if (narrow.addListener) narrow.addListener(sync);
      // 点导航项后自动收起（宽屏不受影响，sync 会在下次变化复位）
      this.addEventListener("click", function (e) {
        if (narrow.matches && e.target.closest(".nav a")) details.open = false;
      });
    }
  }
  class OgvSiteFooter extends HTMLElement {
    connectedCallback() {
      if (this._done) return;
      this._done = true;
      this.innerHTML =
        "<footer class='site-footer'><div class='wrap'>" +
        "<span>" + new Date().getFullYear() + " 海底地质一张图 · OGV</span><span class='sep'>·</span>" +
        "<a href='../index.html'>打开平台</a><span class='sep'>·</span>" +
        "<a href='https://github.com/TigerHall/gis' target='_blank' rel='noopener'>GitHub</a>" +
        "<span class='sep'>·</span><span>蜀ICP备2025119436号-3</span>" +
        "<span class='sep'>·</span><span>浙公网安备 33030402001573号</span>" +
        "</div></footer>";
    }
  }
  class OgvSectionHead extends HTMLElement {
    static get observedAttributes() { return ["title", "desc", "count", "more", "more-href"]; }
    connectedCallback() { this._render(); }
    attributeChangedCallback() { if (this.isConnected) this._render(); }
    _render() {
      var title = attr(this, "title", "");
      var desc = attr(this, "desc", "");
      var count = attr(this, "count", "");
      var more = attr(this, "more", "");
      var href = attr(this, "more-href", "videos.html");
      this.innerHTML = "<div class='section-head'><h2>" + esc(title) + "</h2>" +
        (desc ? "<p>" + esc(desc) + "</p>" : "") +
        (count ? "<span class='count'>" + esc(count) + "</span>" : "") +
        (more ? "<a class='more' href='" + esc(href) + "'>" + esc(more) + "</a>" : "") +
        "</div>";
    }
  }

  /* ── 7. 数据层：episodes.json 唯一台账 ────────────────────── */
  var dataCache = {};
  OGV.seriesMap = {};
  function loadEpisodes(src) {
    src = src || "data/episodes.json";
    if (dataCache[src]) return dataCache[src];
    var p = fetch(src, { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (raw) {
        var series = raw.series || [];
        var map = {};
        series.forEach(function (s) { map[s.id] = s; });
        OGV.seriesMap = map;
        var eps = (raw.episodes || []).slice();
        eps.sort(function (a, b) {
          if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
          // 可播放的排在未上线之前：避免「计划中」条目因为写了未来日期而霸占最新位置
          var pa = a.state === "published" && !!a.src, pb = b.state === "published" && !!b.src;
          if (!!pb !== !!pa) return pb ? 1 : -1;
          return String(b.date || "").localeCompare(String(a.date || "")) ||
                 String(a.no || "").localeCompare(String(b.no || ""), undefined, { numeric: true });
        });
        return { raw: raw, series: series, episodes: eps };
      });
    dataCache[src] = p;
    return p;
  }
  OGV.loadEpisodes = loadEpisodes;
  function seriesName(id) {
    var s = OGV.seriesMap[id];
    return s ? s.name : (id || "未分类");
  }
  OGV.seriesName = seriesName;

  /* ── 8. 视频卡片（7 个信息位）────────────────────────────── */
  function cardHTML(ep, layout) {
    var state = STATES[ep.state] ? ep.state : "drafting";
    var published = state === "published" && !!ep.src;
    var fmt = FORMATS[ep.format] || FORMATS.slides;
    var art = ep.thumbSvg || ep.art || ep.format || "slides";
    var grid = layout === "grid";
    var tags = (ep.tags || []).slice(0, 3).map(function (t) {
      return badge({ tone: "tag", label: t });
    }).join("");
    var stamp = [ep.dur || "", (ep.date || "").slice(5).replace("-", "-") || "",
                 STATES[state].label].filter(Boolean).join(" · ");
    var label = (published ? "播放：" : "待上线：") + (ep.title || "");
    return "<button type='button' class='vcard" + (grid ? " vcard--grid" : "") +
      "' data-state='" + esc(state) + "' aria-label='" + esc(label) + "'>" +
      "<span class='vcard__thumb'>" + artHTML(art) + "</span>" +
      "<span class='vcard__info'>" +
        "<span class='vcard__top'>" +
          badge({ tone: "soft", label: seriesName(ep.series) }) +
          "<span class='vcard__no'>" + esc((ep.no || "").toString().padStart(3, "0")) + "</span>" +
          "<span class='vcard__title'>" + esc(ep.title || "") + "</span>" +
        "</span>" +
        "<span class='vcard__desc'>" + esc(ep.desc || "") + "</span>" +
        "<span class='vcard__locate'>" +
          "<span class='vcard__chapter'>对应功能 · " + esc(ep.chapter || "待补充") + "</span>" +
          "<span class='vcard__tags'>" + tags + "</span>" +
        "</span>" +
      "</span>" +
      "<span class='vcard__meta'>" +
        formatBadge(ep.format, published) +
        "<span class='vcard__stamp'>" + esc(stamp) + "</span>" +
        iconHTML("play-circle", "vcard__play") +
      "</span>" +
      "</button>";
  }
  OGV.cardHTML = cardHTML;

  class OgvVideoCard extends HTMLElement {
    static get observedAttributes() { return ["layout", "ep"]; }
    connectedCallback() { this._render(); }
    attributeChangedCallback() { if (this.isConnected) this._render(); }
    set episode(v) { this._ep = v; this._render(); }
    get episode() { return this._ep; }
    _render() {
      var ep = this._ep;
      if (!ep && this.hasAttribute("ep")) {
        try { ep = JSON.parse(this.getAttribute("ep")); } catch (e) { ep = null; }
      }
      if (!ep) return;
      this._ep = ep;
      this.innerHTML = cardHTML(ep, attr(this, "layout", "row"));
    }
  }

  /* ── 9. 视频更新列表（数据驱动，新增只改 JSON）────────────── */
  class OgvVideoList extends HTMLElement {
    connectedCallback() {
      if (this._done) return;
      this._done = true;
      this._filter = attr(this, "series", "ALL");
      this._data = null;
      var src = attr(this, "src", "data/episodes.json");
      var self = this;
      this.innerHTML = "<div class='empty'>正在读取视频台账…</div>";
      loadEpisodes(src).then(function (d) {
        self._data = d;
        self._render();
        self.dispatchEvent(new CustomEvent("ogv:list-ready", { detail: d, bubbles: true }));
      }).catch(function (e) {
        self.innerHTML = "<div class='empty'>台账读取失败（" + esc(e.message) +
          "）。本页需要 HTTP 环境，file:// 下浏览器会拦 fetch。</div>";
      });
      this.addEventListener("click", function (e) {
        var btn = e.target.closest("button[data-series]");
        if (!btn || !self._data) return;
        self._filter = btn.getAttribute("data-series");
        self._render();
      });
    }
    _visible() {
      var f = this._filter;
      var list = this._data.episodes.filter(function (ep) { return f === "ALL" || ep.series === f; });
      var limit = parseInt(attr(this, "limit", "0"), 10);
      return limit > 0 ? list.slice(0, limit) : list;
    }
    _render() {
      var d = this._data;
      if (!d) return;
      var self = this;
      var showFilters = attr(this, "filters", "1") !== "0";
      var showHint = attr(this, "hint", "0") !== "0";
      var showHead = this.hasAttribute("title");
      var layout = attr(this, "layout", "row");
      var eps = this._visible();
      var pub = eps.filter(function (e) { return e.state === "published"; }).length;
      var draft = eps.filter(function (e) { return e.state !== "published"; }).length;

      var head = "";
      if (showHead) {
        var more = attr(this, "more", "");
        head = "<div class='section-head'><h2>" + esc(attr(this, "title", "")) + "</h2>" +
          (this.hasAttribute("desc") ? "<p>" + esc(this.getAttribute("desc")) + "</p>" : "") +
          "<span class='count'>已上线 " + pub + " · 制作中 " + draft + "</span>" +
          (more ? "<a class='more' href='" + esc(attr(this, "more-href", "videos.html")) + "'>" + esc(more) + "</a>" : "") +
          "</div>";
      }
      var filters = "";
      if (showFilters) {
        var used = {};
        d.episodes.forEach(function (e) { used[e.series] = (used[e.series] || 0) + 1; });
        var items = [{ id: "ALL", label: "全部 " + d.episodes.length }];
        d.series.forEach(function (s) {
          if (used[s.id]) items.push({ id: s.id, label: s.name + " " + used[s.id] });
        });
        filters = "<div class='ogv-filters' role='group' aria-label='按系列筛选'>" +
          items.map(function (it) {
            return "<button type='button' data-series='" + esc(it.id) + "' aria-pressed='" +
              String(it.id === self._filter) + "'>" + esc(it.label) + "</button>";
          }).join("") + "</div>";
      }
      var cards = eps.length
        ? eps.map(function (ep) {
            return "<ogv-video-card layout='" + esc(layout) + "'></ogv-video-card>";
          }).join("")
        : "<div class='ogv-list-empty'>这一系列还没有视频。</div>";
      var hint = showHint
        ? "<div class='ogv-add-hint'>" + iconHTML("plus") +
          "<span>新增视频 = 在 <code>data/episodes.json</code> 追加一条记录，页面自动渲染；不改 HTML、不改样式。</span></div>"
        : "";
      this.innerHTML = head + filters +
        "<div class='ogv-list" + (layout === "grid" ? " ogv-list--grid" : "") + "'>" + cards + "</div>" + hint;

      // 用属性传对象会转义，直接走 property，避免 JSON 塞进 HTML
      var nodes = this.querySelectorAll("ogv-video-card");
      eps.forEach(function (ep, i) { if (nodes[i]) nodes[i].episode = ep; });
    }
  }

  /* ── 10. 播放弹窗（原生 <dialog>）────────────────────────── */
  class OgvPlayer extends HTMLElement {
    connectedCallback() {
      if (this._done) return;
      this._done = true;
      this.innerHTML =
        "<dialog class='ogv-dialog' aria-label='视频播放'>" +
        "<div class='ogv-dialog__head'><h2></h2>" +
        "<button type='button' class='ogv-fullscreen' aria-label='全屏' title='全屏'>" + iconHTML("fullscreen") + "</button>" +
        "<button type='button' class='close'>关闭</button></div>" +
        "<div class='ogv-dialog__body'></div>" +
        "<div class='ogv-dialog__foot'></div>" +
        "</dialog>";
      this._dialog = this.querySelector("dialog");
      this._head = this.querySelector(".ogv-dialog__head h2");
      this._body = this.querySelector(".ogv-dialog__body");
      this._foot = this.querySelector(".ogv-dialog__foot");
      var self = this;

      document.addEventListener("ogv:play", function (e) { self.open(e.detail); });
      document.addEventListener("click", function (e) {
        var card = e.target.closest("ogv-video-card");
        if (card && card.episode) self.open(card.episode);
      });
      // 站里切主题时，实时推给 iframe 里的 deck（它自己会换令牌 + 重建 BGM 音色）
      document.addEventListener("ogv:theme", function (e) {
        var f = self._body.querySelector("iframe");
        if (f && f.contentWindow) {
          f.contentWindow.postMessage({ type: "ogv:theme", theme: e.detail.theme }, "*");
        }
      });
      this.querySelector(".close").addEventListener("click", function () { self._dialog.close(); });
      this.querySelector(".ogv-fullscreen").addEventListener("click", function () {
        var target = self._body.querySelector(".ogv-dialog__frame, .ogv-dialog__body video, .ogv-art-frame") || self._body;
        if (target.requestFullscreen) target.requestFullscreen().catch(function () {});
      });
      // 点遮罩关闭（dialog 自身矩形之外才算遮罩）
      this._dialog.addEventListener("click", function (e) {
        if (e.target !== self._dialog) return;
        var r = self._dialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
          self._dialog.close();
        }
      });
      // 关闭时停止播放并释放资源
      this._dialog.addEventListener("close", function () {
        var v = self._body.querySelector("video");
        if (v) { try { v.pause(); } catch (e) {} v.removeAttribute("src"); v.load(); }
        self._body.querySelectorAll("iframe").forEach(function (f) { f.removeAttribute("src"); });
        self._body.innerHTML = "";
        if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
      });
    }
    open(ep) {
      if (!ep || !this._dialog) return;
      var fmt = FORMATS[ep.format] || FORMATS.slides;
      var state = STATES[ep.state] ? ep.state : "drafting";
      var playable = state === "published" && !!ep.src;
      this._head.textContent = ep.title || "视频";
      this._body.innerHTML = this._content(ep, fmt, playable);
      var bits = [
        badge({ tone: "soft", label: seriesName(ep.series) }),
        fmt.hint,
        ep.chapter ? "对应功能 · " + ep.chapter : "",
        ep.dur ? ep.dur : "",
        ep.bgm ? "BGM " + (ep.bgm.bpm || 96) + " BPM · 配音自动避让" : ""
      ].filter(Boolean);
      this._foot.innerHTML = bits.map(function (b, i) {
        return i === 0 ? b : "<span>" + esc(b) + "</span>";
      }).join("");
      if (!this._dialog.open) this._dialog.showModal();
    }
    _content(ep, fmt, playable) {
      if (!playable) {
        var why = ep.state === "planned" ? "这一集还在计划中" : "这一集还在制作中";
        return "<div class='ogv-dialog__pending'><strong>" + esc(why) + "</strong>" +
          "<div>" + esc(ep.desc || "") + "</div>" +
          "<div style='margin-top:10px'>系列按章推进；想优先看哪一集，可在 GitHub 提 issue。</div></div>" +
          "<div style='margin-top:16px'>" + artHTML(ep.thumbSvg || ep.art || "slides") + "</div>";
      }
      var src = esc(ep.src);
      if (ep.format === "video") {
        return "<video controls autoplay playsinline src='" + src + "'></video>" +
          (ep.srt ? "<track kind='subtitles' src='" + esc(ep.srt) + "' srclang='zh' label='中文'>" : "");
      }
      // slides / svg / player 都是 HTML/SVG 内容，用懒加载 iframe 承载。
      // 显式带上当前主题：iframe 独立 context 或隐私模式下不能只靠 localStorage。
      var url = ep.src + (ep.src.indexOf("?") >= 0 ? "&" : "?") + "theme=" + theme.get();
      // allow=autoplay：deck 有配音 + BGM，需要 iframe 内允许起音频（用户点卡片已是手势）
      return "<iframe class='ogv-dialog__frame' loading='lazy' allowfullscreen " +
        "allow='autoplay; fullscreen; picture-in-picture' " +
        "src='" + esc(url) + "' title='" + esc(ep.title || "视频内容") + "'></iframe>";
    }
  }

  /* ── 11. 注册 ─────────────────────────────────────────────── */
  [
    ["ogv-icon", OgvIcon], ["ogv-svg-art", OgvSvgArt], ["ogv-hero-art", OgvHeroArt],
    ["ogv-badge", OgvBadge], ["ogv-theme-toggle", OgvThemeToggle],
    ["ogv-site-header", OgvSiteHeader], ["ogv-site-footer", OgvSiteFooter],
    ["ogv-section-head", OgvSectionHead], ["ogv-video-card", OgvVideoCard],
    ["ogv-video-list", OgvVideoList], ["ogv-player", OgvPlayer]
  ].forEach(function (pair) {
    if (!customElements.get(pair[0])) customElements.define(pair[0], pair[1]);
  });
})();
