/* ═══════════════════════════════════════════════════════════════
   bgm.js · 帧语 deck 的独立 BGM 混音轨（不改 dv.js 引擎）
   -------------------------------------------------------------------
   为什么单独一条轨：dv.js 的 tracks[] 是「换轨」（换 audio.src 重算
   时间轴），不是「叠轨」。配音是唯一时钟，BGM 只能是并列的一层。

   帧语工坊 1.2.0 · 音画质量门落地：
   ① 时钟仍归配音：用 __fv.time / __fv.ui().playing 驱动，AudioContext
      用 suspend()/resume() 跟随，不另起秒表 → 不漂移。
   ② 卡点全部来自 voice-data：scenes[].start 给段落重音，cues[].start
      给句 tick，长段每 3 句补一次子段落重音。改台词 → 音乐自动跟着改。
   ③ 三级增益，职责严格分开（谁都不许覆盖谁的 automation）：
        tone → master(ducking 排程) → energyGain(能量曲线) → userGain(滑块) → 输出
      合成一条链会让排程的 setValueAtTime 互相踩，是本类 bug 的头号来源。
   ④ 能量曲线：片头渐入 / 能力段逐步 build 到峰值 / 路径回落 /
      片尾 fade-out 收干净，不循环到底突然切断。全部由 scenes[] 推导。
   ⑤ 免版权：默认 Web Audio 程序化合成；voice-data.bgm.src 填路径则
      改用真实音频，仍走同一套 ducking 与能量包络。

   黑白适配：light 用三角波 + 高八度 + 薄 pad；dark 用正弦 + 低八度 +
   厚 pad。主题切换时重建音源，音色跟着换，不需要换素材。

   对外：window.__fvBgm = { enable, disable, toggle, setVolume, state,
                          timeline, model }  ← 后两者供审片按毫秒核卡点
   ═══════════════════════════════════════════════════════════════ */
(function () {
  "use strict";
  var KEY = "fv-bgm";
  var vdNode = document.getElementById("voice-data");
  var vd = null;
  try { vd = vdNode ? JSON.parse(vdNode.textContent) : null; } catch (e) { return; }
  if (!vd || !vd.total) return;

  var cfg = vd.bgm || {};
  var BPM = cfg.bpm || 96;                 // 中速，科普解说的舒适区
  var BEAT = 60 / BPM;
  var DUCK = cfg.duck != null ? cfg.duck : 0.20;   // 配音时压到 20%
  var BED  = cfg.bed  != null ? cfg.bed  : 0.52;   // 句间/片头音量
  var FADE = 0.18;                                  // ducking 渐变秒数
  var SCENES = vd.scenes || [];
  var N = SCENES.length;
  var LAST = SCENES[N - 1] || { start: 0, end: vd.total };
  var TOTAL = (LAST.end || vd.total) + (vd.tail || 0.6);

  var ctx = null, master = null, energyGain = null, userGain = null;
  var nodes = [], fileAudio = null;
  var running = false, enabled = false, volume = 0.7;
  var lastT = -1, raf = 0, theme = "dark";

  /* ── 1. 事件表：全部从 voice-data 推导，不写死任何秒数 ───── */
  function buildEvents() {
    var ev = [];
    // 每拍一个极轻脉冲；每 4 拍稍重
    for (var t = 0, i = 0; t < TOTAL; t += BEAT, i++) {
      ev.push({ t: t, kind: i % 4 === 0 ? "beat" : "tick", gain: i % 4 === 0 ? 0.16 : 0.07 });
    }
    // 场景起点：段落重音（低音 + 上扬 ping），与画面切镜同一时刻
    SCENES.forEach(function (s, k) {
      ev.push({ t: s.start, kind: "accent", gain: 0.42, step: k });
      ev.push({ t: s.start + 0.14, kind: "ping", gain: 0.20, step: k });
    });
    // 每句起点：轻 tick，和 data-anim 入场同刻
    SCENES.forEach(function (s) {
      (s.cues || []).forEach(function (c, k) {
        if (c.start == null) return;
        ev.push({ t: c.start, kind: "cue", gain: 0.10 });
        // 长段（>3 句）每 3 句补一次子段落重音：30s 的能力段要有呼吸，
        // 不改画面、不改配音、不动 data-at，纯音乐分段。
        if (k > 0 && k % 3 === 0) ev.push({ t: c.start, kind: "sub", gain: 0.24, step: k / 3 });
      });
    });
    ev.sort(function (a, b) { return a.t - b.t || a.kind.localeCompare(b.kind); });
    return ev;
  }
  var EVENTS = buildEvents();

  /* ── 2. 能量曲线：片头渐入 → 能力段 build → 路径回落 → 片尾收束 ── */
  function sceneEnergy(i) {
    if (i === 0) return 0.55;            // 片头：留白，只给一个段落重音
    if (i === N - 1) return 0.72;        // 片尾
    if (i === N - 2) return 0.85;        // 路径 / 选择：回落喘息
    var k = (i - 1) / Math.max(1, N - 4);
    return 0.80 + 0.35 * Math.min(1, k); // 能力段逐步 build，峰值 1.15
  }
  function buildEnergyPts() {
    var pts = [[0, 0.0001], [Math.min(1.2, TOTAL * 0.02), 0.55]];
    SCENES.forEach(function (s, i) {
      if (i === 0) return;
      pts.push([s.start, sceneEnergy(i)]);
    });
    // 片尾明确收束：末句后 tail 内 fade 到静，不许突然切断
    pts.push([TOTAL - Math.min(2.2, TOTAL * 0.03), 0.42]);
    pts.push([TOTAL - 0.05, 0.0001]);
    pts.sort(function (a, b) { return a[0] - b[0]; });
    return pts;
  }
  var ENERGY = buildEnergyPts();
  function energyAt(t) {
    if (t <= ENERGY[0][0]) return ENERGY[0][1];
    for (var i = 1; i < ENERGY.length; i++) {
      if (t <= ENERGY[i][0]) {
        var a = ENERGY[i - 1], b = ENERGY[i];
        var k = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
        return a[1] + (b[1] - a[1]) * k;
      }
    }
    return 0.0001;
  }
  /* ducking 的模型值：任意时刻 BGM 该有多少。审片可直接拿它断言。 */
  function gainAt(t) {
    for (var i = 0; i < SCENES.length; i++) {
      var cs = SCENES[i].cues || [];
      for (var j = 0; j < cs.length; j++) {
        if (cs[j].start != null && cs[j].end != null && t >= cs[j].start && t <= cs[j].end) return DUCK;
      }
    }
    return BED;
  }

  /* 五声音阶（避免随机和弦难听），按场景序号递进 */
  var SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
  function hz(semi, light) {
    var base = light ? 220 : 110;          // 浅色高八度，深色低八度
    return base * Math.pow(2, semi / 12);
  }
  function padChord(step, light) {
    var root = SCALE[step % SCALE.length];
    return [hz(root, light), hz(root + 4, light), hz(root + 7, light)];
  }

  /* ── 3. 合成 ───────────────────────────────────────────────── */
  function tone(at, freq, dur, peak, type) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, at);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(master);
    o.start(at); o.stop(at + dur + 0.02);
    nodes.push(o, g);
  }

  function schedule(from) {
    var now = ctx.currentTime, base = now + 0.03;
    var light = theme === "light";
    var wave = light ? "triangle" : "sine";
    EVENTS.forEach(function (e) {
      if (e.t < from - 0.05) return;
      var at = base + (e.t - from);
      if (at < now) return;
      if (e.kind === "beat" || e.kind === "tick") {
        tone(at, light ? 880 : 440, 0.055, e.gain * (light ? 0.8 : 1), wave);
      } else if (e.kind === "cue") {
        tone(at, light ? 1320 : 660, 0.045, e.gain, wave);
      } else if (e.kind === "sub") {
        // 子段落重音：比段落重音轻，只换一个上扬音，不叠低频
        tone(at, light ? 330 : 165, 0.22, e.gain, wave);
      } else if (e.kind === "accent") {
        tone(at, light ? 110 : 55, 0.42, e.gain, light ? "triangle" : "sine");
      } else if (e.kind === "ping") {
        var ch = padChord(e.step || 0, light);
        tone(at, ch[ch.length - 1] * (light ? 2 : 4), 0.30, e.gain, wave);
      }
    });
    // 铺底 pad：每 8 拍换一次和弦，长包络，音量很低；最后一段裁到 TOTAL
    for (var t = 0, k = 0; t < TOTAL; t += BEAT * 8, k++) {
      if (t < from - BEAT * 8) continue;
      var at = base + (t - from);
      if (at < now) continue;
      var dur = Math.min(BEAT * 8 * 0.96, TOTAL - t);
      if (dur <= 0.05) continue;
      padChord(k, light).forEach(function (f) {
        tone(at, f, dur, light ? 0.018 : 0.026, wave);
      });
    }
    scheduleDucking(from, base, now);
    scheduleEnergy(from, base, now);
  }

  /* ducking 排程：严格按模型值起步，每个 ramp 都显式钉住渐变起点。
     修掉两个旧 bug：① seek 进 cue 中途时起点被跳过 → 整句维持 BED；
     ② 用 mg.value 作 ramp 起点 → 多段之间起点串位。 */
  function scheduleDucking(from, base, now) {
    var mg = master.gain;
    mg.cancelScheduledValues(now);
    mg.setValueAtTime(gainAt(from), now);
    var pts = [];
    SCENES.forEach(function (s) {
      (s.cues || []).forEach(function (c) {
        if (c.start == null || c.end == null) return;
        if (c.start > from) pts.push([c.start, DUCK]);
        if (c.end   > from) pts.push([c.end,   BED]);
      });
    });
    pts.sort(function (a, b) { return a[0] - b[0]; });
    pts.forEach(function (p) {
      var when = base + (p[0] - from);
      if (when <= now) return;
      var rampStart = Math.max(now, when - FADE);
      // 把渐变起点钉在模型值上，linearRamp 才有确定的出发点
      var tModel = p[0] - (base - from) - FADE;
      mg.setValueAtTime(gainAt(tModel), rampStart);
      mg.linearRampToValueAtTime(p[1], when);
    });
  }

  /* 能量包络：与卡点同源（同一个 base/from），只跑在 energyGain 上 */
  function scheduleEnergy(from, base, now) {
    var eg = energyGain.gain;
    eg.cancelScheduledValues(now);
    eg.setValueAtTime(Math.max(0.0001, energyAt(from)), now);
    ENERGY.forEach(function (p) {
      if (p[0] <= from) return;
      var at = base + (p[0] - from);
      if (at <= now) return;
      eg.setValueAtTime(Math.max(0.0001, energyAt(p[0] - 0.001)), Math.max(now, at - 0.25));
      eg.linearRampToValueAtTime(Math.max(0.0001, p[1]), at);
    });
  }

  function clearNodes() {
    nodes.forEach(function (n) { try { if (n.stop) n.stop(); n.disconnect(); } catch (e) {} });
    nodes = [];
  }

  /* ── 4. 与配音时钟同步 ─────────────────────────────────────── */
  function fv() { return window.__fv; }
  function nowT() { var a = fv(); return a && typeof a.time === "number" ? a.time : 0; }
  function poll() {
    if (!running) return;
    var api = fv();
    if (api && api.ui) {
      var ui = api.ui(), t = api.time;
      if (ui.playing && ctx && ctx.state === "suspended") ctx.resume();
      if (!ui.playing && ctx && ctx.state === "running") ctx.suspend();
      // seek 跳变（>|0.5s| 或倒退）→ 重建排程，保持卡点不错位
      if (t != null && lastT >= 0 && (Math.abs(t - lastT) > 0.5 || t < lastT - 0.05)) {
        rebuild(t);
      }
      if (t != null) lastT = t;
    }
    raf = requestAnimationFrame(poll);
  }

  function rebuild(from) {
    if (!ctx) return;
    clearNodes();
    if (master) master.gain.cancelScheduledValues(ctx.currentTime);
    if (energyGain) energyGain.gain.cancelScheduledValues(ctx.currentTime);
    schedule(from || 0);
  }

  function ensureCtx() {
    if (ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    // 三级增益：ducking / 能量曲线 / 用户音量，各跑各的 automation
    master = ctx.createGain();     master.gain.value = BED;
    energyGain = ctx.createGain(); energyGain.gain.value = 0.0001;
    userGain = ctx.createGain();   userGain.gain.value = volume;
    master.connect(energyGain);
    energyGain.connect(userGain);
    userGain.connect(ctx.destination);
    return true;
  }

  function start() {
    if (!ensureCtx()) return;
    ctx.resume();
    theme = document.body.dataset.theme === "light" ? "light" : "dark";
    var api = fv();
    var from = api && api.time ? api.time : 0;
    rebuild(from);
    lastT = from;
    if (!running) { running = true; poll(); }
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    if (ctx) ctx.suspend();
    clearNodes();
  }

  /* ── 5. 外部音频文件模式（voice-data.bgm.src）─────────────── */
  function useFile(src) {
    var a = new Audio(src);
    a.loop = true; a.preload = "auto"; a.volume = 0;
    a.addEventListener("error", function () { /* 文件缺失就静默退回合成轨 */ });
    fileAudio = a;
    // tick 常驻：disable 期间只静音不退出，否则再次 enable 时循环已经死了。
    function tick() {
      if (!enabled) {
        if (!a.paused) a.pause();
        a.volume = 0;
        requestAnimationFrame(tick);
        return;
      }
      var api = fv();
      if (api && api.ui) {
        var ui = api.ui();
        if (ui.playing && a.paused) { try { a.currentTime = api.time % (a.duration || 1); } catch (e) {} a.play().catch(function () {}); }
        if (!ui.playing && !a.paused) a.pause();
        // 文件模式没有 Web Audio 链，ducking 与能量都折进 volume
        a.volume = gainAt(api.time) * energyAt(api.time) * volume;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    return a;
  }

  /* ── 6. 小控件：BGM 开关 + 音量，导出态自动隐藏 ───────────── */
  function buildUI() {
    var el = document.createElement("div");
    el.className = "fv-bgm-ui";
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", "背景音乐");
    el.innerHTML =
      '<button type="button" class="fv-bgm-toggle" aria-pressed="false" title="背景音乐 开/关">♪ <span>配乐</span></button>' +
      '<input type="range" class="fv-bgm-vol" min="0" max="100" value="70" aria-label="配乐音量">';
    document.body.appendChild(el);
    var btn = el.querySelector("button"), vol = el.querySelector("input");
    btn.addEventListener("click", function () { enabled ? disable() : enable(); });
    vol.addEventListener("input", function () {
      volume = Number(vol.value) / 100;
      // 只动用户增益，别碰 master / energyGain —— 排程包络还挂在它们上面
      if (userGain && ctx) userGain.gain.setTargetAtTime(volume, ctx.currentTime, 0.02);
    });
    function applyButton() {
      btn.setAttribute("aria-pressed", String(enabled));
      btn.classList.toggle("on", enabled);
      btn.title = enabled ? "关闭背景音乐" : "开启背景音乐";
    }
    el._apply = applyButton;
    return el;
  }

  var ui = null;
  function enable() {
    if (enabled) return;
    enabled = true;
    try { localStorage.setItem(KEY, "on"); } catch (e) {}
    if (cfg.src) { if (!fileAudio) useFile(cfg.src); }
    else start();
    if (ui) ui._apply();
  }
  function disable() {
    enabled = false;
    try { localStorage.setItem(KEY, "off"); } catch (e) {}
    stop();
    if (fileAudio) { fileAudio.pause(); fileAudio.volume = 0; }
    if (ui) ui._apply();
  }

  /* 主题切换 → 重建音色（浅色更亮更薄），能量曲线不重建、不跳变 */
  document.addEventListener("fv:theme", function (e) {
    var next = e.detail && e.detail.theme;
    if (!next || next === theme || !enabled || cfg.src) return;
    theme = next;
    rebuild(fv() && fv().time ? fv().time : 0);
  });

  /* 审片接口：按毫秒核卡点、按时刻读 ducking 与能量，不另起秒表 */
  window.__fvBgm = {
    enable: enable,
    disable: disable,
    toggle: function () { enabled ? disable() : enable(); },
    setVolume: function (v) {
      volume = Math.max(0, Math.min(1, v));
      if (userGain && ctx) userGain.gain.setTargetAtTime(volume, ctx.currentTime, 0.02);
    },
    timeline: function () { return EVENTS.map(function (e) { return { t: e.t, kind: e.kind, gain: e.gain }; }); },
    model: function (t) { return { duck: gainAt(t), energy: energyAt(t) }; },
    state: function () {
      var playing = false;
      try { playing = !!(fv() && fv().ui && fv().ui().playing); } catch (e) {}
      return { enabled: enabled, theme: theme, bpm: BPM, duck: DUCK, bed: BED,
               events: EVENTS.length, accents: SCENES.length, subs: EVENTS.filter(function (e) { return e.kind === "sub"; }).length,
               energyPts: ENERGY.length, total: TOTAL,
               mode: cfg.src ? "file" : "synth",
               ctxState: ctx ? ctx.state : null,
               // 未启动 AudioContext（配音没播）时回落模型值，审片随时可读；
               // 已启动后读的是真实 GainNode 当前值。
               gain: master ? Math.round(master.gain.value * 1000) / 1000
                            : Math.round(gainAt(nowT()) * 1000) / 1000,
               energy: energyGain ? Math.round(energyGain.gain.value * 1000) / 1000
                                  : Math.round(energyAt(nowT()) * 1000) / 1000,
               // 配音没播时 BGM 必须静默：这是「音频是唯一时钟」的直接结果，不是故障
               deckPlaying: playing, audible: enabled && playing && !!ctx && ctx.state === "running" };
    }
  };

  /* 浏览器自动播放策略：AudioContext 必须在用户手势里启动。
     首次点击播放键（或页面任意点击）时才真正开声，但默认记住用户偏好。 */
  function boot() {
    ui = buildUI();
    var wanted = null;
    try { wanted = localStorage.getItem(KEY); } catch (e) {}
    // 默认开：一旦用户产生第一次手势就启动；不主动 autoplay 打扰
    if (wanted !== "off") {
      var once = function () {
        document.removeEventListener("pointerdown", once, true);
        document.removeEventListener("keydown", once, true);
        if (!enabled && localStorage.getItem(KEY) !== "off") enable();
      };
      document.addEventListener("pointerdown", once, true);
      document.addEventListener("keydown", once, true);
    } else if (ui) ui._apply();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
