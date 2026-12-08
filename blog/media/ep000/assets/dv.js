/* ═══════════════════════════════════════════════════════════════════
   帧语引擎 dv.js · 分节渲染 + 音画对齐
   ───────────────────────────────────────────────────────────────────
   一条规矩：**时间只有一个来源**。
     · 有音轨 → audio.currentTime 是唯一时钟，每帧读它，不累加、不 setTimeout。
     · 无音轨 → 虚拟时钟（performance.now 差值），只用于预览与试排。

   画面是 t 的纯函数：
     每个入场动画都是 WAAPI 动画，创建时就 pause()，
     之后每帧只写 animation.currentTime = (t - scene.start) * 1000。
     ⇒ 任意 seek 都能还原同一帧，导出与预览必然一致，且不会随播放时长漂移。

   同一脚本负责重排版：data-format 一改，画布尺寸、字号倍率、栅格方向、
   字幕落点全部在这里与 CSS 一起重算，页面里不存在两份 DOM。
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var CANVAS = { h: [1920, 1080], v: [1080, 1920] };
  var QS = new URLSearchParams(location.search);
  var EXPORT = QS.get('export') === '1';

  var KEYFRAMES = {
    fade: [{ opacity: 0 }, { opacity: 1 }],
    'fade-up': [{ opacity: 0, transform: 'translateY(0.6em)' }, { opacity: 1, transform: 'none' }],
    pop: [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }],
    'slide-l': [{ opacity: 0, transform: 'translateX(-0.7em)' }, { opacity: 1, transform: 'none' }],
    blur: [{ opacity: 0, filter: 'blur(6px)' }, { opacity: 1, filter: 'blur(0)' }],
    wipe: [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
    push: [{ transform: 'scale(1)' }, { transform: 'scale(1.055)' }]
  };
  var EASE = 'cubic-bezier(.22,.68,.28,1)';

  var stage, viewport, caption;
  var scenes = [];          // [{el, id, chapter, start, end, cues, bg, anims, built}]
  var cues = [];            // 扁平字幕表
  var data = null;
  /* 多条音轨（2026-10-31 v6）：voice-data 里可以带 tracks[]，
     每条 = 同一批台词、不同嗓音 → 各自的音频与各自的**绝对时间轴**。
     台词条数必须一致（data-at 是句序号，不是秒），所以切轨只要重建时间轴。 */
  var trackList = [], trackIdx = 0;
  var fmt = 'h';
  var t = 0;
  var playing = false;
  var audio = null;
  var vol = 1;                  // 0~2（100% 以上靠 Web Audio 增益），M 只静音不丢这个值
  var actx = null, gainNode = null, limiter = null;
  var VOL_MAX = 3.6;   // 用户第 6 条：最大开到 360%（走 Web Audio 增益，元素音量仍是 1）
  var muted = false;
  var tour = { on: false, i: 0 };              // M 模式：无声连播（PPT 式），不走音频时钟
  var SPEED_CHOICES = [1, 2, 4, 8, 16, 32];
  /* M 模式的画面推进倍速。默认 1× —— 它就是"没声音的正常播放"，
     汇报时按真实节奏走；赶时间自检才往 2× 以上调。
     键名带 v2：老版本存过 6（逐页快放时代），不升版会一进来就 6 倍速。 */
  var ANIM_SPEED = 1;
  try {
    var _sp = parseFloat(localStorage.getItem('fv-mspeed-v2'));
    /* 档位改过（曾经有 6/12/42）：存着的值不在档位里就退回 1×，
       否则面板上一个都不高亮，用户会以为开关坏了。 */
    if (_sp && SPEED_CHOICES.indexOf(_sp) >= 0) ANIM_SPEED = _sp;
  } catch (e) {}

  /* M 模式放完一页之后怎么办：
       true  = 连播全片（默认，等于"没有声音的 PPT"，一口气播到片尾）
       false = 单页放完就停在最终帧，按 M / → 翻下一页（排查版式用） */
  var tourCont = true;
  try { tourCont = localStorage.getItem('fv-mcont') !== 'off'; } catch (e) {}
  var curScene = -1;
  var rafId = 0;
  var wallBase = 0, tBase = 0;
  var scrubAt = 0;
  var reviewH = 0;              // 控制条占用的高度，缩放时要扣掉

  /* ── 工具 ───────────────────────────────────────────────────── */
  function clamp(n, a, b) { return n < a ? a : n > b ? b : n; }
  function fmtTime(s, ms) {
    s = Math.max(0, s || 0);
    var m = Math.floor(s / 60);
    var sec = Math.floor(s % 60);
    var out = (m < 10 ? '0' : '') + m + ':' + (sec < 10 ? '0' : '') + sec;
    if (ms) out += '.' + String(Math.floor((s % 1) * 1000)).padStart(3, '0');
    return out;
  }
  function estDur(text) {
    var n = (text || '').replace(/\s/g, '').length;
    return clamp(1.4 + n * 0.21, 1.8, 18);
  }

  /* ── 幕布缩放：逻辑画布 → 视口 ──────────────────────────────── */
  function fit() {
    if (!stage) return;
    var size = CANVAS[fmt];
    var availH = EXPORT ? size[1] : Math.max(120, innerHeight);   // 控制条是浮层，不占位
    var s = EXPORT ? 1 : Math.min(innerWidth / size[0], availH / size[1]);
    stage.style.setProperty('--s', s.toFixed(5));
    stage.dataset.scale = s.toFixed(4);
    if (!EXPORT) {
      // 控制条挂在顶部进度条正下方、水平居中：按进度条实际高度算，不写死
      var barPx = (progress && progress.offsetHeight ? progress.offsetHeight : 7.2 * (size[0] / 100)) * s;
      var topGap = Math.max(0, (innerHeight - size[1] * s) / 2);
      document.documentElement.style.setProperty('--ctrl-top', (topGap + barPx + 4).toFixed(0) + 'px');
    }
    // 控制条浮在画面底部进度条的上方：按舞台实际位置算，不猜
    if (!EXPORT) {
      // 从下往上：进度条 → 字幕 → 控制条。竖版字幕在安全区（28u），控制条要跟着抬。
      var bottomGap = Math.max(0, (innerHeight - size[1] * s) / 2);
      // 字幕按最多两行算：横版 7.4+5.8u，竖版 28+9.5u
      var capTopU = (fmt === 'v') ? 37.5 : 13.2;
      var ctrlB = bottomGap + capTopU * (size[0] / 100) * s + 12;
      document.documentElement.style.setProperty('--ctrl-b', ctrlB.toFixed(1) + 'px');
    }
  }

  /* 审片台高度 → 视觉区留白。导出态不占位。 */
  function syncReviewHeight() {
    reviewH = (!EXPORT && controls && controls.offsetHeight) ? controls.offsetHeight + 18 : 0;
    document.documentElement.style.setProperty('--rvh', reviewH + 'px');
    fit();
  }

  function setFormat(next) {
    fmt = next === 'v' ? 'v' : 'h';
    stage.setAttribute('data-format', fmt);
    fit();
    // 重排版后图片的 box 变了，焦点位置也随之变化
    relayout();
    if (progress && progress.setActive) progress.setActive(curScene < 0 ? 0 : curScene);  // 横竖互切要重算"只显示当前节"
    paintUI();
  }

  /* 重排版：只做 CSS 做不了的那部分（尺寸与档位），其余交给 grid/flex */
  function relayout() {
    var size = CANVAS[fmt];
    stage.style.width = size[0] + 'px';
    stage.style.height = size[1] + 'px';
    document.body.dataset.format = fmt;
    // 竖版：要点超过 4 条时给一个紧凑档，避免挤出画面
    scenes.forEach(function (sc) {
      var pts = sc.el.querySelectorAll('fv-points li');
      var over = fmt === 'v' && pts.length > 4;
      sc.el.classList.toggle('is-dense', over);
    });
  }

  /* ── 时间轴：优先用 voice-data，缺了就按字数估 ───────────────── */
  function buildTimeline() {
    var nodes = Array.prototype.slice.call(stage.querySelectorAll('fv-scene'));
    var byId = {};
    (data && data.scenes ? data.scenes : []).forEach(function (s) { byId[s.id] = s; });

    var clock = 0;
    scenes = nodes.map(function (el, i) {
      var id = el.id || ('s' + (i + 1));
      var src = byId[id];
      var cs = [];
      if (src && src.cues && src.cues.length && typeof src.cues[0].start === 'number') {
        src.cues.forEach(function (c, k) {
          cs.push({ i: cues.length, text: c.show || c.text || '', start: c.start, end: c.end, dur: c.end - c.start });
          cues.push({ id: id + '-' + (k + 1), text: c.show || c.text || '', start: c.start, end: c.end, scene: id, sceneIndex: i });
        });
        clock = Math.max(clock, src.cues[src.cues.length - 1].end);
      } else {
        // 没合成音轨：按字数估一个可用的时间轴，页面上会有明确角标
        var list = (src && src.cues) || [];
        if (!list.length) list = [{ show: el.getAttribute('data-say') || '', say: '' }];
        list.forEach(function (c) {
          var d = estDur(c.say || c.show || '');
          var s0 = clock;
          clock += d;
          cs.push({ i: cues.length, text: c.show || c.text || '', start: s0, end: clock, dur: d });
          cues.push({ id: id + '-' + (cues.length + 1), text: c.show || c.text || '', start: s0, end: clock, scene: id, sceneIndex: i });
        });
      }
      var start = cs.length ? cs[0].start : clock;
      var end = cs.length ? cs[cs.length - 1].end : clock + 4;
      clock = Math.max(clock, end);
      return { el: el, id: id, chapter: src && src.chapter || el.getAttribute('data-chapter') || ('第 ' + (i + 1) + ' 节'),
               start: start, end: end, cues: cs, bg: el.getAttribute('data-bg'), anims: [], built: false };
    });
    cues.sort(function (a, b) { return a.start - b.start; });
    total = Math.max(clock, cues.length ? cues[cues.length - 1].end : 8) + (data && data.tail || 0.6);
  }

  var total = 10;
  function sceneIndexAt(time) {
    for (var i = scenes.length - 1; i >= 0; i--) if (time + 1e-4 >= scenes[i].start) return i;
    return 0;
  }

  /* ── 换音轨（v6）─────────────────────────────────────────────
     为什么只重建时间轴就够：data-at 写的是"本节第几句"，不是秒；两条轨的台词
     一字不差，只是每句长度不同。所以换轨 = 换 audio.src + 重算 scenes[].start/end。
     ⚠️ 动画的 delay 是**建场景时**按 cue 起点算死并 `fill:'both'` 焊住的（见 buildSceneAnim），
        所以必须连动画一起推倒重建，否则画面还按上一条轨的节奏走。
     ⚠️ 音频还没解码完时 currentTime 写不进去，靠 seek() 里的 pendingSeek 兜。 */
  function resetAnims() {
    for (var i = 0; i < scenes.length; i++) {
      var sc = scenes[i];
      if (sc.anims) {
        for (var k = 0; k < sc.anims.length; k++) { try { sc.anims[k].a.cancel(); } catch (e) {} }
      }
      sc.anims = [];
      sc.built = false;
      sc.animsDone = false;
      sc.animsMax = 0;
    }
    liveKey = '';
  }

  function useTrack(i) {
    if (!trackList.length) return;
    i = clamp(i | 0, 0, trackList.length - 1);
    if (i === trackIdx && cues.length) return;
    var tr = trackList[i];
    /* 停在哪一页就还停在哪一页：用**旧轨**算当前节，
       新轨里同一节通常有相同的起始句序，落点取节首最稳。 */
    var keep = curScene >= 0 ? curScene : sceneIndexAt(t);
    trackIdx = i;
    data = Object.assign({}, data, {
      scenes: tr.scenes || [],
      total: tr.total,
      tail: tr.tail != null ? tr.tail : data.tail
    });
    cues.length = 0;
    resetAnims();
    buildTimeline();
    defineUI();
    /* 每条轨可以自带 audio；**第一条不用重复存**（顶层 data.audio 就是它），
       单文件能省下一整份音频的 base64（4 分钟 ≈ 2.5MB）。 */
    var src = tr.audio || (i === 0 ? data.audio : null);
    if (audio && src && audio.getAttribute('src') !== src) {
      audio.setAttribute('src', src);
      audio.load();
    }
    pendingSeek = null;
    /* 记住这条轨：下次打开照旧（用户在设置区选过就是明确偏好） */
    try { localStorage.setItem('fv-track', tr.id || String(i)); } catch (e) {}
    var idx = clamp(keep, 0, scenes.length - 1);
    seek(scenes[idx].start + 0.001);
    applyTrackBtns();
  }

  /* 面板上那排音轨按钮的高亮（切轨后要跟着变） */
  function applyTrackBtns() {
    if (!sheet || !sheet.syncTrack) return;
    sheet.syncTrack(trackIdx);
  }

  /* ── 动画：懒创建，一次建完，之后只写 currentTime ───────────── */
  function localOf(sc, time) { return Math.max(0, time - sc.start); }

  /* 入场时刻 = 这一块第一次被讲到的那句。
     ⚠️⚠️ 千万别写 `idx | 0`：data-at 支持逗号表（"1,2" = 这一块被两句旁白先后讲到），
       而 `"1,2" | 0` 求值是 **0**（ToNumber('1,2')=NaN → ToInt32=0）——
       结果是整块提前到本节第一句就出场，用户看到的就是"第二张卡先冒出来"。
       取逗号表里的**第一个**数字（入场），点亮仍由 syncLive 逐个匹配。 */
  function firstAt(at) {
    var n = parseInt(String(at == null ? '' : at).split(',')[0], 10);
    return isNaN(n) ? 0 : n;
  }

  function cueStartAt(sc, idx) {
    if (!sc.cues.length) return sc.start;
    var k = clamp(firstAt(idx), 0, sc.cues.length - 1);
    return sc.cues[k].start;
  }

  function buildSceneAnim(sc) {
    if (sc.built) return;
    sc.built = true;
    sc.animsDone = false;
    sc.animsMax = 0;
    var kf = [];
    var els = sc.el.querySelectorAll('[data-anim], fv-points[at] li, [data-focus]');

    sc.el.querySelectorAll('[data-anim]').forEach(function (el) {
      kf.push({ el: el, name: el.getAttribute('data-anim') || 'fade',
                at: el.getAttribute('data-at'), dur: +(el.getAttribute('data-dur') || 700),
                delay: +(el.getAttribute('data-delay') || 0) });
    });

    // <fv-points at="1,2,3"> 逐条：把 at 分给每个 li
    sc.el.querySelectorAll('fv-points[at]').forEach(function (box) {
      var map = (box.getAttribute('at') || '').split(',').map(function (s) { return s.trim(); });
      // 整组延后，让本节大标题先落位；组内仍按条微错开
      var base = +(box.getAttribute('delay') || 0);
      Array.prototype.forEach.call(box.querySelectorAll('li'), function (li, i) {
        if (li.hasAttribute('data-anim')) return;
        li.classList.add('fv-anim');
        kf.push({ el: li, name: box.getAttribute('anim') || 'fade-up',
                  at: map[i] != null ? map[i] : map[map.length - 1], dur: 620, delay: base + i * 60 });
      });
    });

    // 聚焦：光圈 / 压暗 / 推近
    var focusEls = sc.el.querySelectorAll('[data-focus]');
    if (focusEls.length) sc.el.classList.add('has-focus');
    Array.prototype.forEach.call(focusEls, function (el) {
      var mode = el.getAttribute('data-focus') || 'ring';
      var at = el.getAttribute('data-focus-at') || el.getAttribute('data-at') || '0';
      if (mode === 'ring') {
        var ring = document.createElement('div');
        ring.className = 'fv-ring';
        el.appendChild(ring);
        kf.push({ el: ring, name: 'fade', at: at, dur: 420, delay: 0 });
      } else if (mode === 'push') {
        kf.push({ el: el, name: 'push', at: at, dur: 900, delay: 0, hold: true });
      } else if (mode === 'dim') {
        var scrim = sc.el.querySelector('.fv-scrim');
        if (!scrim) { scrim = document.createElement('div'); scrim.className = 'fv-scrim'; sc.el.appendChild(scrim); }
        el.classList.add('fv-focus-target');
        kf.push({ el: scrim, name: 'fade', at: at, dur: 520, delay: 0 });
      }
    });

    sc.anims = kf.map(function (it) {
      var frames = KEYFRAMES[it.name] || KEYFRAMES.fade;
      var delay = (cueStartAt(sc, it.at) - sc.start) * 1000 + it.delay;
      /* opt 要留着：settle 之后若往回拖，得按同一套参数原地重建（见 reviveAnims） */
      var opt = { duration: it.dur, delay: delay, easing: EASE, fill: 'both' };
      var a = it.el.animate(frames, opt);
      a.pause();
      a.currentTime = 0;
      return { a: a, end: delay + it.dur, el: it.el, frames: frames, opt: opt, done: false };
    });
  }

  /* ── 入场动画跑完之后「落地」（2026-10-31 十二）────────────────────
     为什么要把动画取消掉：WAAPI 带 `fill:'both'` 的元素会一直挂在一个合成层里，Chromium 上
     有两种可见后果 ——
       ① 玻璃卡（`backdrop-filter`）偶发失效/发雾：用户报「已上线动画结束后，有三张卡变成
          半片半透明，鼠标一放上去又好了」—— 一重绘就恢复，正是合成层没刷新的锅；
       ② 片子里一直在躲的那条：`hover` 的 transform / filter 被最后一帧焊死。
     做法：全部动画都跑过 end 之后，把**最后一帧的键值**直接写进行内样式，再 `cancel()`。
     元素回到普通渲染路径，之后的 hover / 重绘都是真样式。
     ⚠️ 取消之后再**往回 seek** 就不受控了 —— 所以 applyAnims 发现 ms 落到 maxEnd 之前时，
        会用存下来的 frames/opt 原地重建一次（reviveAnims），不重新走 DOM（免得重复插光圈）。
     ⚠️ 2026-10-31 第 23 轮：`commitStyles()` 会提交**首帧** → 改直接写末帧。
        Chromium 的 commitStyles() 取的是"上一帧已采样到的时刻"的值，不是当前 currentTime：
        delay 较大的那几条，即使 currentTime 已等于 end、getComputedStyle().opacity 读到 1，
        它照样把首帧写进行内样式（实测 transform: translateY(9.6px); opacity: 1.38769e-14），
        随后 cancel() —— 元素就永久透明了。痛点页 s2 那 5 个元素集体消失就是这么来的。 */
  function settleAnims(sc) {
    var maxEnd = 0;
    for (var i = 0; i < sc.anims.length; i++) {
      var it = sc.anims[i];
      maxEnd = Math.max(maxEnd, it.end);
      /* 落地 = 把最后一帧的键值直接写进行内样式，然后 cancel。
         ⚠️ 别用 commitStyles()：Chromium 按"上一帧采样到的时刻"取值，
            delay 较大的那几条即使 currentTime 已等于 end，它照样提交**首帧**
            （实测 opacity 1.39e-14 / translateY(9.6px)），元素就永久透明了。 */
      var last = it.frames[it.frames.length - 1];
      for (var k in last) {
        if (Object.prototype.hasOwnProperty.call(last, k)) it.el.style[k] = last[k];
      }
      try { it.a.cancel(); } catch (e) {}
      it.done = true;
    }
    sc.animsDone = true;
    sc.animsMax = maxEnd;
  }

  function reviveAnims(sc) {
    for (var i = 0; i < sc.anims.length; i++) {
      var it = sc.anims[i];
      var a = it.el.animate(it.frames, it.opt);
      a.pause();
      a.currentTime = 0;
      it.a = a;
      it.done = false;
    }
    sc.animsDone = false;
  }

  function applyAnims(sc, local) {
    var ms = local * 1000;
    /* 已经落地：只有"往回拖"才需要复活动画，否则保持行内终值不动 */
    if (sc.animsDone) {
      if (ms < sc.animsMax) { reviveAnims(sc); } else { return; }
    }
    var all = true;
    for (var i = 0; i < sc.anims.length; i++) {
      var it = sc.anims[i];
      it.a.currentTime = ms < 0 ? 0 : Math.min(ms, it.end);
      if (ms < it.end) all = false;
    }
    /* ⚠️ 落地要**延后一帧**：直接跳到本节末尾时，动画是同一帧刚建的，
       写 currentTime 之后样式还没刷 —— 同一帧里落地，观众看到的是"跳过去那一下没画完"。
       所以先 armed，等下一帧（样式已刷）再落地。
       （第 23 轮起落地已不再依赖 commitStyles 采样，这里纯粹是一帧节流，留着无副作用。） */
    if (all && sc.anims.length) {
      if (sc.settleArmed) { sc.settleArmed = false; settleAnims(sc); }
      else sc.settleArmed = true;
    } else sc.settleArmed = false;
  }

  /* ── 渲染一帧 ───────────────────────────────────────────────── */
  /* ── 讲到哪儿，哪个元素亮起来（2026-10-31 第十二轮）───────────────
     旁白念到第 N 句时，把本页 data-at="N" 的元素挂一档 .is-live（视觉与 :hover 同一套），
     观众能看出"现在讲的是这块"，也顺手把静态成片的那点呆板压下去。

     三条约束：
       ① 只碰 border-color / box-shadow —— transform / filter 被入场动画 fill:'both' 焊死了；
       ② 每帧都调，所以只在"当前句变了"时才动 DOM（scene+ci 两次比较）；
       ③ 元素带 data-nohl 就跳过；data-at 是逗号表（fv-points）的，取第一个数字匹配。 */
  var liveKey = '';
  function syncLive(sc, time) {
    var ci = -1;
    for (var i = 0; i < sc.cues.length; i++) {
      if (time >= sc.cues[i].start && time < sc.cues[i].end) { ci = i; break; }
    }
    var key = sc.id + ':' + ci;
    if (key === liveKey) return;
    liveKey = key;
    if (!sc.liveEls) {
      sc.liveEls = [];
      var els = sc.el.querySelectorAll('[data-at]');
      for (var k = 0; k < els.length; k++) {
        var el = els[k];
        if (el.hasAttribute('data-nohl')) continue;
        /* data-at 可以是逗号表：命中其中**任意一句**就点亮。
           一张卡如果被两句旁白先后讲到（比如 s4 的「选目录 + 增量扫描」，
           下一句又补「无人机 / 全景 / 手机混放都认」），就写 data-at="1,2"。 */
        var ats = String(el.getAttribute('data-at')).split(',')
          .map(function (x) { return parseInt(x, 10); })
          .filter(function (n) { return !isNaN(n); });
        if (ats.length) sc.liveEls.push({ ats: ats, el: el });
      }
    }
    for (var m = 0; m < sc.liveEls.length; m++) {
      sc.liveEls[m].el.classList.toggle('is-live', sc.liveEls[m].ats.indexOf(ci) >= 0);
    }
  }

  function applyTime(time, opts) {
    t = clamp(time, 0, total);
    var idx = sceneIndexAt(t);
    if (idx !== curScene) {
      curScene = idx;
      buildSceneAnim(scenes[idx]);
      for (var i = 0; i < scenes.length; i++) scenes[i].el.classList.toggle('is-on', i === idx);
      applySceneBg(idx);
      if (progress) progress.setActive(idx);
      /* M 连播是"一路播下去"，页码和角标必须跟着跨节走 ——
         否则越过节尾之后角标还停在第 1 页，ui().page 也不动。 */
      if (tour.on) { tour.i = idx; setTourLabel(idx); }
    }
    var sc = scenes[idx];
    var local = localOf(sc, t);
    applyAnims(sc, local);
    syncLive(sc, t);
    updateCaption();
    if (!opts || !opts.quiet) paintUI();
  }

  function updateCaption() {
    if (!caption) return;
    var cur = null;
    for (var i = 0; i < cues.length; i++) {
      if (t + 1e-3 >= cues[i].start && t < cues[i].end) { cur = cues[i]; break; }
    }
    if (cur) {
      if (caption.textContent !== cur.text) caption.textContent = cur.text;
      caption.classList.add('is-on');
    } else {
      caption.classList.remove('is-on');
    }
    /* 只切字幕条自己的 is-on。台上不再有遮罩要同步 —— 描边归 CSS 管，
       引擎不参与"背景压暗"这件事（2026-10-31 去掉 data-cap 广播）。 */
  }

  /* ── 时钟 ───────────────────────────────────────────────────── */
  function now() {
    if (tour.on) return tBase + (performance.now() - wallBase) / 1000 * ANIM_SPEED;
    if (audio) {
      // audio.currentTime 的写入是异步的：seek 之后要等它到位，
      // 否则下一帧读到的还是旧值，画面会"弹回去"。
      if (seekFrom != null && playing) {
        var want = seekFrom + (performance.now() - seekAt) / 1000;
        if (Math.abs(audio.currentTime - want) < 0.3 || performance.now() - seekAt > 900) {
          seekFrom = null;
          return audio.currentTime;
        }
        return want;
      }
      seekFrom = null;
      return audio.currentTime;
    }
    return tBase + (performance.now() - wallBase) / 1000;
  }

  function loop() {
    if (!playing) return;
    // 音频元数据迟到时补做一次 seek（startAuto / ?t= 都可能早于音频就绪）
    if (pendingSeek != null && audio && audio.readyState >= 1) {
      try { audio.currentTime = pendingSeek; } catch (e) {}
      seekFrom = pendingSeek; seekAt = performance.now();
      pendingSeek = null;
    }
    timerTick();                     // 演示计时：先把这一帧的真实耗时记进表
    var nt = now();
    /* M 模式两种停法（S 面板切）：
         连播 → 一路到 total 才停；
         单页 → 放到本节末尾就停住，等 M / → 翻下一页。
       普通播放永远只有"到片尾才停"这一种。 */
    if (tour.on && !tourCont) {
      var scNow = scenes[curScene];
      var stopAt = scNow ? scNow.end - 0.02 : total;
      if (nt >= stopAt) { applyTime(stopAt); pause(); return; }
    } else if (nt >= total) { applyTime(total); pause(); return; }
    applyTime(nt, { quiet: (performance.now() - scrubAt) < 60 });
    rafId = requestAnimationFrame(loop);
  }

  /* ── 音量与静音预览 ───────────────────────────────────────────
     直接改 audio.volume / audio.muted，浏览器是即时生效的；
     vol 单独存着，静音再退出能回到原来的音量。               */
  /* 元素自带 volume 上限是 1.0；要放到 200% 就得接一层 Web Audio 增益。
     只在第一次超过 100% 时才建链路 —— 免得普通播放被一个 suspended 的
     AudioContext 拖成静音。                                            */
  function ensureGain() {
    if (gainNode || !audio) return;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      actx = new Ctx();
      var src = actx.createMediaElementSource(audio);
      gainNode = actx.createGain();
      limiter = actx.createDynamicsCompressor();   // 0dB 才开始压，只削峰不染色
      limiter.threshold.value = 0;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.25;
      src.connect(gainNode);
      gainNode.connect(limiter);
      limiter.connect(actx.destination);
    } catch (e) {
      actx = null; gainNode = null; limiter = null;
    }
  }

  function applyVolume() {
    if (!audio) return;
    if (!gainNode && vol > 1) ensureGain();
    if (gainNode) {
      gainNode.gain.value = muted ? 0 : vol;
      audio.volume = 1;          // 元素音量交给 gain 管，避免衰减两次
      audio.muted = false;
      if (actx.state === 'suspended') actx.resume();
    } else {
      audio.muted = muted;
      audio.volume = Math.max(0, Math.min(1, vol));
    }
  }

  function nudgeVolume(delta) {
    vol = Math.max(0, Math.min(VOL_MAX, Math.round((vol + delta) * 100) / 100));
    if (muted && delta > 0) muted = false;               // 调大即解除静音
    applyVolume();
    toast(volText());
  }

  /* ── 复制模式（Q）─────────────────────────────────────────────
     双击任意元素，把「片段 id + 场景 + 文本 + HTML」复制走，
     方便直接贴给 AI 说"改这里"。                                 */
  var copyMode = false, copyHover = null;

  function toggleCopyMode() {
    copyMode = !copyMode;
    document.body.dataset.copymode = copyMode ? 'on' : 'off';
    if (!copyMode && copyHover) { copyHover.classList.remove('fv-copy-hover'); copyHover = null; }
    if (!copyMode) toast('复制模式已关闭');   // 进入时靠左下角那条常驻提示，不再弹 toast
  }

  function fragOf(el) {
    if (el.id) return el.id;
    var scene = el.closest('fv-scene');
    var parts = [], node = el;
    while (node && node !== scene && node !== document.body) {
      var tag = node.tagName.toLowerCase();
      var sibs = node.parentElement
        ? Array.prototype.filter.call(node.parentElement.children, function (c) { return c.tagName === node.tagName; })
        : [node];
      // 同标签只有一个就不写 nth-child，路径短一点更好读
      parts.unshift(sibs.length > 1 ? tag + ':nth-child(' + (sibs.indexOf(node) + 1) + ')' : tag);
      node = node.parentElement;
    }
    return (scene ? scene.id + ' > ' : '') + parts.join(' > ');
  }

  function copyPayload(el) {
    var scene = el.closest('fv-scene');
    var text = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    var html = el.outerHTML.replace(/\s+/g, ' ').slice(0, 400);
    return [
      '【片段】' + fragOf(el),
      '【场景】' + (scene ? scene.id + ' · ' + ((scene.getAttribute('data-chapter') || (scene.querySelector('.fv-kicker') || {}).textContent || '').trim()) : '（舞台外）'),
      '【文本】' + (text || '（无文字）'),
      '【HTML】' + html
    ].join('\n');
  }

  function copyText(t) {
    var ta = document.createElement('textarea');
    ta.value = t;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    if (!ok && navigator.clipboard) { try { navigator.clipboard.writeText(t); ok = true; } catch (e) {} }
    return ok;
  }

  function bindCopyMode() {
    if (EXPORT) return;
    document.addEventListener('mousemove', function (e) {
      if (!copyMode) return;
      var el = e.target.closest('fv-scene *, fv-scene');
      if (copyHover === el) return;
      if (copyHover) copyHover.classList.remove('fv-copy-hover');
      copyHover = el && el.closest('fv-controls,fv-sheet,.fv-toast') ? null : el;
      if (copyHover) copyHover.classList.add('fv-copy-hover');
    }, { passive: true });
    document.addEventListener('dblclick', function (e) {
      if (!copyMode) return;
      if (e.target.closest('fv-controls,fv-sheet,.fv-toast')) return;
      var el = e.target.closest('fv-scene *, fv-scene');
      if (!el) return;
      e.preventDefault();
      var payload = copyPayload(el);
      var ok = copyText(payload);
      if (window.__fv) window.__fv.lastCopy = payload;
      toast(ok ? '已复制 ' + fragOf(el) : '复制失败，请手动选中');
    });
  }

  /* ── 常驻显示：L = 「把勾中的那几项一起藏起来」的总闸 ────────────
     三项都可勾：① 进度条章节名（pgch）② 进度条轨道（pgtrack）③ 字幕条（caption）。
       vis[k] = 在 S 面板里勾了谁 —— 语义是「这一项归 L 管」，**不是**「它现在可见」
       visOff = L 现在按着没有（true = 已隐藏）
     实际显隐 = !(vis[k] && visOff)，写成 body 的 data-pgch / data-pgtrack / data-caption，
     由 dv.css 各配一条 display:none —— 不直接写元素 style，导出时才不会被内联样式带脏。
     ⚠ 这条曾经反着做（勾中 = 常驻可见、L 去剥可见性），表现是「勾上字幕再按 L 反而亮起来」。
       现行契约：勾中的项平时照常显示 → 按 L 一起藏 → 再按一起回来；没勾的一项都不动。
     导出态恒为全显：不读 localStorage 里的隐藏状态（与主题同一套写法）。            */
  var VIS_KEY = 'fv-vis-v2';                 // v2 = 语义反转，旧 key 的"on"含义已不同，不复用
  var VIS_ITEMS = [['pgch', '进度条标题'], ['pgtrack', '进度条轨道'], ['caption', '字幕条']];
  var vis = { pgch: true, pgtrack: true, caption: true };   // 默认三项都归 L 管
  var visOff = false;                                        // L 没按着 = 都在
  try {
    var _vj = JSON.parse(localStorage.getItem(VIS_KEY) || 'null');
    if (_vj && typeof _vj === 'object') {
      if (_vj.vis) VIS_ITEMS.forEach(function (it) {
        if (typeof _vj.vis[it[0]] === 'boolean') vis[it[0]] = _vj.vis[it[0]];
      });
      if (typeof _vj.off === 'boolean') visOff = _vj.off;
    }
  } catch (e) {}

  function saveVis() {
    if (EXPORT) return;                     // 导出态不落盘
    try { localStorage.setItem(VIS_KEY, JSON.stringify({ vis: vis, off: visOff })); } catch (e) {}
  }

  function visPicked() {
    var list = [];
    VIS_ITEMS.forEach(function (it) { if (vis[it[0]]) list.push(it[1]); });
    return list;
  }

  function syncVis() {
    if (EXPORT) { visOff = false; vis.pgch = vis.pgtrack = vis.caption = true; }   // 成片恒为全显
    var b = document.body;
    b.dataset.pgch = (visOff && vis.pgch) ? 'off' : 'on';
    b.dataset.pgtrack = (visOff && vis.pgtrack) ? 'off' : 'on';
    b.dataset.caption = (visOff && vis.caption) ? 'off' : 'on';
    // L 键把 .pg-chs 从 display:none 放回来时 clientWidth 才有值，章节名要重新量一遍
    if (progress && progress.fit) progress.fit();
    if (sheet && sheet.syncVis) sheet.syncVis(vis, visOff);
  }

  function visLabel(k) {
    for (var i = 0; i < VIS_ITEMS.length; i++) if (VIS_ITEMS[i][0] === k) return VIS_ITEMS[i][1];
    return k;
  }

  function setVisItem(k, on) {
    if (!(k in vis)) return;
    vis[k] = !!on;
    // 只改「归不归 L 管」，不动 L 本身 —— 勾选不该顺手把画面点亮或点亮成隐藏
    saveVis(); syncVis();
    toast((on ? 'L 会一起藏：' : 'L 不管它：') + visLabel(k));
  }

  function toggleVis() {
    visOff = !visOff;
    saveVis(); syncVis();
    var picked = visPicked();
    if (!picked.length) toast(visOff ? 'L 已按下 · 但一项都没勾（S 面板里勾）' : 'L 已松开 · 没勾任何项');
    else toast((visOff ? '已隐藏：' : '已恢复：') + picked.join(' / '));
  }

  function volText() {
    return '音量 ' + Math.round(vol * 100) + '%' + (muted ? ' · 静音' : '');
  }

  /* ── M 模式：无声连播（PPT 式）──────────────────────────────────
     语义在 2026-10-31 变过一次：
       旧：逐页快放，每页放完停住，按 M 翻下一页（排查版式很好用，但没法拿去讲）；
       新：**关掉声音的一整场自动放映**。从第 1 页起点一口气按顺序播到片尾，
           中间不停、不需要按键 —— 就是"没有声音的 PPT"。
     · 画面由合成时钟（performance.now）推进，与 audio 完全无关：
       没音轨、被静音、音频加载失败，行为都一样；
     · ← / → 仍可跳节（跳完继续播，不停）；
     · 进入即清场（data-ppt="on"）：字幕 / 控制条 / 右下角标都不进画面，
       所以退出只有键盘一条路 —— Esc，或连播态下按 M；
     · 空格 = 从本页开头重播（不是暂停 / 继续），见 restartPage()；
     · 倍速只影响"画面推进多快"，默认 1×；
     · 计时器走墙钟，不受这里推进速度影响（见 fv-timer 段）。       */
  /* opts.silent：开局用 —— 进 M 模式但**不起播**。
     2026-10-31 第十二轮：打开页面默认就是这个状态（见 fv-stage[data-mstart]），
     屏幕上是干净的成片画面（无字幕 / 无控制条），要听讲解再按 M 退出去播放。 */
  /* 当前时间落在第几节 —— 进 M 模式时要用"观众正在看的这一页"，而不是第 1 页 */
  function sceneIndexAt(time) {
    var idx = 0;
    for (var i = 0; i < scenes.length; i++) {
      if (time + 1e-3 >= scenes[i].start) idx = i;
    }
    return idx;
  }

  function enterMode(opts) {
    opts = opts || {};
    tour.on = true;
    tour.i = sceneIndexAt(t);
    document.body.dataset.ppt = 'on';                    // 清场开关：字幕 / 控制条 / 角标一律藏（见 dv.css）
    muted = true;
    applyVolume();
    if (audio) { try { audio.pause(); } catch (e) {} }
    /* 用户第 5 条：M 键切换时**就在当前页**，不要跳回第一页 ——
       从本页起点起播，所以页内会重头放一遍，但不会跳到别的页。 */
    seek(scenes[tour.i].start + 0.001);
    setTourLabel(tour.i);
    syncCtrl();
    if (opts.silent) return;                             // 静默进模式：停在第 1 帧等人按 M
    play();                                              // 合成时钟跑整片，到 total 自己停
    toast('M 模式 · ' + (tourCont ? '连播全片' : '单页放完') + ' ' + ANIM_SPEED +
          '× / ←→ 跳节 / 空格 重播本页 / Esc 退出');
  }

  /* opts.startSound：按 M 退出时直接起播（有声音）。
     Esc 退出不带这个参数 —— 退出就是停住，别突然出声。 */
  function exitMode(opts) {
    opts = opts || {};
    if (!tour.on) return;
    tour.on = false;
    document.body.dataset.ppt = 'off';                   // 清场结束：字幕 / 控制条 / 角标按派生状态各自回来
    setTourLabel(-1);
    playing = false;
    cancelAnimationFrame(rafId);
    document.body.dataset.playing = 'off';
    muted = false;
    applyVolume();
    syncCtrl();
    paintUI();
    if (opts.startSound) {
      play();
      toast('开始播放 · 有声音');
    } else {
      toast('已退出 M 模式');
    }
  }

  /* M 模式里跳节：跳到该节起点继续播 —— 不再停下等按键 */
  function enterPage(i) {
    if (!tour.on) return;
    var idx = (i + scenes.length) % scenes.length;      // 首尾循环，不跳过
    tour.i = idx;
    playing = false;
    cancelAnimationFrame(rafId);
    seek(scenes[idx].start + 0.001);
    setTourLabel(idx);
    play();
  }

  /* M 模式里空格 = "把这一页从头再放一遍"，不是暂停/继续。
     用户原话「按空格重头播放当前页面，体验上更像 PPT」。
     走出模式仍然靠 Esc / 连播态下按 M。
     ⚠️ 不能只 seek() 了事：seek 只改 t，raf 还挂在旧的循环上，
        重播就成了"画面冻在页首"的假象。enterPage 里先
        playing = false + cancelAnimationFrame(rafId)，把旧的循环掐掉，
        再 play() 重新起一条 —— 这一步是重播能真的跑起来的关键。 */
  function restartPage() {
    if (!tour.on) return;
    enterPage(tour.i);           // enterPage 已经做了 seek(本节起点) + play()
  }

  /* M 键：不在模式里就是进；在模式里看「放完怎么走」——
       连播全片时 M = 退出（不需要下一页）；单页放完时 M = 下一页。 */
  /* M 键 = **M 模式的开关**，不再兼职"翻页"。
     2026-10-31 第十三轮：开局就是静默 M 模式，如果这时 M 还按"单页模式 = 下一页"走，
     观众按 M 只会往后翻一页、永远进不了有声播放（用户原话「我现在播放不了了」）。
     现在只有两件事：不在模式里 → 进；在模式里 → 退出并**开始有声播放**。
     单页模式下要翻页请用 → / ← （enterPage 仍然由方向键和 go() 驱动）。 */
  function stepTour() {
    if (!tour.on) return enterMode();
    return exitMode({ startSound: true });
  }

  /* S 面板里的「M 播放」开关：只改"放完一页停不停"，不打断正在播的这一页 */
  function setTourMode(cont) {
    tourCont = !!cont;
    try { localStorage.setItem('fv-mcont', tourCont ? 'on' : 'off'); } catch (e) {}
    if (sheet && sheet.syncMode) sheet.syncMode(tourCont);
    if (tour.on) setTourLabel(tour.i);          // 角标要跟着换说法
    toast(tourCont ? 'M 模式：连播全片（一口气到片尾）' : 'M 模式：单页放完（M / → 翻下一页）');
  }

  function srtTime(sec) {
    var m = Math.floor(sec / 60), s2 = Math.floor(sec % 60), ms = Math.round((sec % 1) * 1000);
    if (ms === 1000) { ms = 0; s2 += 1; }
    var h = Math.floor(m / 60); m = m % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ':' + (s2 < 10 ? '0' : '') + s2 + ',' + ('00' + ms).slice(-3);
  }

  function buildSrt(list) {
    return list.map(function (c, i) {
      return (i + 1) + '\n' + srtTime(c.start) + ' --> ' + srtTime(c.end) + '\n' + (c.text || '') + '\n';
    }).join('\n');
  }

  function setAnimSpeed(v) {
    if (!v || v <= 0) return;
    ANIM_SPEED = v;
    try { localStorage.setItem('fv-mspeed-v2', String(v)); } catch (e) {}
    if (sheet && sheet.syncSpeed) sheet.syncSpeed(v);
    toast('M 模式倍速 ' + v + '×');
    /* 连播中改倍速：以当前 t 为新基准接着走，不要退回本节开头 */
    if (tour.on) { wallBase = performance.now(); tBase = t; }
  }

  var tourEl = null;
  function setTourLabel(i) {
    if (EXPORT) return;
    if (i < 0) { if (tourEl) tourEl.classList.remove('on'); return; }
    if (!tourEl) {
      tourEl = document.createElement('div');
      tourEl.className = 'fv-tour';
      document.body.appendChild(tourEl);
    }
    var tail = tourCont ? 'Esc 退出' : 'M / → 翻页 · Esc 退出';
    tourEl.textContent = 'M 模式 · ' + (tourCont ? '连播' : '单页') + ' · ' + (i + 1) + '/' + scenes.length + ' · ' +
                         scenes[i].chapter + ' · ' + ANIM_SPEED + '× · ' + tail;
    tourEl.classList.add('on');
  }

  var toastEl = null, toastTimer = 0;
  function toast(text) {
    if (EXPORT) return;
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'fv-toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, 1200);
  }

  function play() {
    if (playing) return;
    if (t >= total - 0.05) t = 0;
    playing = true;
    timerLast = performance.now();         // 计时器从这一刻起接着数（暂停那段不算）
    document.body.dataset.playing = 'on';
    syncCtrl();                            // 开播立刻收走控制条（M 模式例外）
    document.body.dataset.autoBlocked = 'off';
    if (tour.on) {
      wallBase = performance.now();
      tBase = t;
    } else if (audio) {
      try { audio.currentTime = t; } catch (e) {}
      var p = audio.play();
      if (p && p.catch) p.catch(function (err) {
        if (err && err.name === 'NotAllowedError') {
          // 浏览器拦了自动播放：退回暂停，等用户第一次点击/按键再开始
          playing = false;
          document.body.dataset.playing = 'off';
          cancelAnimationFrame(rafId);
          paintUI();
          syncCtrl();                                  // 拦住时把控制条放出来
          document.body.dataset.autoBlocked = 'on';    // 给播放键加呼吸提示
          armGesture();
        } else {
          audio = null; wallBase = performance.now(); tBase = t;
        }
      });
    } else {
      wallBase = performance.now(); tBase = t;
    }
    rafId = requestAnimationFrame(loop);
    paintUI();
  }

  function pause() {
    timerTick();             // 先结算到这一刻，再停表
    playing = false;
    document.body.dataset.playing = 'off';
    syncCtrl();              // 暂停立刻显示控制条
    if (audio) { try { audio.pause(); } catch (e) {} }
    cancelAnimationFrame(rafId);
    paintUI();
  }

  var pendingSeek = null;
  var seekFrom = null, seekAt = 0;      // 播放中 seek 的"过渡时钟"
  /* 跳时间 ≠ 退出模式。
     M 模式以前在这里隐式 exitMode()，于是「点 ← / →」「点进度条」「按 Home/End」
     全都会把模式踢掉 —— 用户只是想翻页，结果退出了逐页预览。
     现在 seek / go 一律留在模式内；退出只有 Esc，或连播态下按 M
     （M 模式里控制条已藏，那条"M 状态灯"点不到，别指望它）。 */
  function seek(time) {
    var v = clamp(time, 0, total);
    if (audio) {
      // 音频还没加载完时 currentTime 写不进去，记下来等 loadedmetadata 再补
      if (audio.readyState >= 1) {
        try { audio.currentTime = v; } catch (e) {}
        seekFrom = v; seekAt = performance.now();
      } else pendingSeek = v;
    }
    tBase = v; wallBase = performance.now();
    applyTime(v);
    // 跳页后把 M 模式的页码同步过去，角标不说谎（但不退出模式）
    if (tour.on) { tour.i = curScene; setTourLabel(tour.i); }
  }

  function go(i) {
    if (tour.on) return enterPage(i);          // M 模式：切页留在模式内（首尾循环，和 ←/→ 一致）
    var idx = clamp(i, 0, scenes.length - 1);
    seek(scenes[idx].start + 0.001);
  }

  /* ── 播放器 UI：进度条（在画面里）+ 三键控制条 + 字幕面板 ──────
     进度条放在舞台内部：成片里也就有了，而且预览与导出是同一个像素。
     控制条只留「上一节 / 播放暂停 / 下一节 / s」；显隐是派生的（见 syncCtrl）。 */
  var KEYS = [
    ['空格', '播放 / 暂停（M 模式：重播本页）'],
    ['← / →', '上一节 / 下一节（M 模式：翻页）'],
    ['↑ / ↓', '音量 ±10%（上限 200%）'],
    ['M', 'M 模式：无声音播放'],
    ['L', '藏起勾中的常驻项 / 再按恢复'],
    ['C', '计时器显隐 / 归零'],
    ['Ctrl/⌘ + P', '导出当前帧 PDF'],
    ['Q', '复制模式：双击取 id 与内容'],
    ['S', '全部字幕 + 快捷键'],
    ['T', '深色 / 浅色主题'],
    ['R', '横版 ⇄ 竖版'],
    ['F', '全屏'],
    ['Esc', '关闭面板']
  ];

  function defineProgressEl() {
    if (customElements.get('fv-progress')) return;
    customElements.define('fv-progress', class extends HTMLElement {
      connectedCallback() {
        if (this.__built) return;
        this.__built = true;
        this.innerHTML = '<div class="pg-track"><div class="pg-fill"></div><div class="pg-head"></div></div>' +
          '<div class="pg-chs"></div>';
        this.chs = this.querySelector('.pg-chs');
        this.track = this.querySelector('.pg-track');
        this.fill = this.querySelector('.pg-fill');
        this.head = this.querySelector('.pg-head');
        var self = this;
        this.chs.addEventListener('click', function (e) {
          var b = e.target.closest('.pg-ch');
          if (!b || !self.act || EXPORT) return;
          self.act.seek(+b.getAttribute('data-start') + 0.001);   // 点小标题 = 跳到该节开头
        });
        this.track.addEventListener('click', function (e) {
          if (!self.act || EXPORT) return;
          var r = self.track.getBoundingClientRect();
          self.act.seek(clamp((e.clientX - r.left) / r.width, 0, 1) * self.total);
        });
      }
      render(cfg) {
        this.act = cfg.actions;
        this.total = cfg.total;
        this.scenes = cfg.scenes;
        var total = cfg.total;
        this.chs.innerHTML = cfg.scenes.map(function (s) {
          var end = (s.end == null ? s.start : s.end);
          var mid = (s.start + end) / 2;                       // 落在这一节的中间，而不是开头
          return '<button class="pg-ch" type="button" data-start="' + s.start +
                 '" style="left:' + (mid / total * 100).toFixed(3) + '%">' + s.chapter + '</button>';
        }).join('');
        this.track.querySelectorAll('.pg-dot').forEach(function (n) { n.remove(); });
        cfg.scenes.forEach(function (s, i) {
          var d = document.createElement('i');
          d.className = 'pg-dot';
          d.dataset.i = i;
          d.style.left = (s.start / total * 100).toFixed(3) + '%';     // 节点 = 本节真实起点
          this.track.appendChild(d);
        }, this);
        this.items = Array.prototype.slice.call(this.chs.children);
        this.fit();                                  // 先量宽排好位，再点亮第 1 节
        this.setActive(0);
      }
      /* ── 章节名自适应：实测字宽 → 优先"向上错层" → 缩字号 → 首尾钳制 ────────
         旧做法是「竖版且节数 > 8 → 只留当前节的名字」（.is-dense 交给 CSS）。
         那个 >8 是拍脑袋的计数启发式，代价是用户明确不要的那件事：
         还没讲到的章节名整排消失。真实矛盾不是节数，是**落点**——
         名字的 x 按时长比例落，末几节挤在右端就会撞字。
         三层模型（--r）：
            0  = 基础行，贴着轨道上方；
           -1  = 向上错一层，伸进 fv-progress 的 padding-top（横 3.0u / 竖 6.2u，本来只有渐变），
                 **不占任何高度** —— 所以宁可错层，也不为了末一对名字把全排缩到 11px；
           +1  = 向下错一层，会顶到轨道，--pg-rows 才变 2（高度 12.24u）。
         放位顺序：先试 0，被占再试 -1，两个都占才考虑 +1；-1 是否可用要看它会不会
         顶出舞台（横版 padding-top 只有 3.0u，-1 层最上缘会贴到舞台顶 —— 判为不可用）。
         选档顺序：1.00 → 0.80，第一个"只用 -1/0 两层"的档就胜出；都不行才允许 +1，
         取能三层放下的最大档；再不行 0.80 硬压三层 + 行内推挤。
         三条底线：不藏名字、不越界、幂等（重复调用结果一致，不重建节点）。 */
      fit() {
        var items = this.items;
        if (!items || !items.length || !this.scenes) return;
        var avail = this.chs.clientWidth;
        if (avail < 60) return;        // .pg-chs 被 data-pgch=off 藏起来时 clientWidth 是 0，别写 0 宽位置
        var total = this.total || 1;
        var n = items.length;
        var gap = Math.max(6, avail * 0.008);
        var mids = [];
        for (var i = 0; i < n; i++) {
          var s = this.scenes[i];
          var end = (s.end == null ? s.start : s.end);
          mids.push((s.start + end) / 2 / total * avail);      // 本节中间的时间 → x(px)
        }
        var self = this;
        var uPx = (stage && stage.offsetWidth ? stage.offsetWidth : 1920) / 100;   // --u = 1cqw
        var padTopPx = parseFloat(getComputedStyle(this).paddingTop) || 0;
        /* -1 层字形最上缘到舞台顶还剩多少：进度条上留白 − 一层行距 − 一个字高。
           < 0.5u 就判该档的 -1 层不可用（横版 3.0−1.9−字高 ≈ 0.1u → 横版永不向上错层） */
        function upRoomPx() {
          var fpx = parseFloat(getComputedStyle(items[0]).fontSize) || 0;
          return padTopPx - 1.9 * uPx - fpx;
        }
        /* 试一档：写字号 → 立刻读字宽（改了自定义属性必须马上读，浏览器会同步重排）
           allowUp=允许 -1 层 / allowDown=允许 +1 层 / force=三层都占满时硬塞（兜底用） */
        function attempt(sc, allowUp, allowDown, force) {
          self.style.setProperty('--pg-sc', sc.toFixed(2));
          var upOk = allowUp && upRoomPx() >= 0.5 * uPx;
          var order = upOk ? [0, -1, 1] : [0, 1];
          var lastRight = {}, xs = [], ws = [], rowOf = [], lowUsed = false;
          for (var k = 0; k < n; k++) {
            var w = items[k].offsetWidth || 0;
            var x = Math.min(Math.max(mids[k], w / 2), Math.max(w / 2, avail - w / 2));  // 首尾贴边不越界
            var put = null;
            for (var c = 0; c < order.length; c++) {
              var lay = order[c];
              if (lay === 1 && !allowDown) continue;
              if (lastRight[lay] == null || x - w / 2 >= lastRight[lay] + gap) { put = lay; break; }
            }
            if (put == null) {
              if (!force) return { ok: false };
              // 兜底：三层都塞不下 → 挑最空的一层（右缘最左的），交给 squeeze() 推开
              put = order[0];
              for (var c2 = 0; c2 < order.length; c2++) {
                var l2 = order[c2];
                if (l2 === 1 && !allowDown) continue;
                if ((lastRight[l2] || -1e9) < (lastRight[put] || -1e9)) put = l2;
              }
            }
            if (put === 1) lowUsed = true;
            lastRight[put] = x + w / 2;
            xs.push(x); ws.push(w); rowOf.push(put);
          }
          return { ok: true, sc: sc, xs: xs, ws: ws, rowOf: rowOf, rows: lowUsed ? 2 : 1 };
        }
        /* 兜底专用：同一层里还是被挤在同一位置时，依次右推（推不动就整层左移压边）
           ——"宁可错位也不许叠字"。正常档位走不到这里。 */
        function squeeze(r) {
          var byLayer = {};
          for (var i = 0; i < n; i++) (byLayer[r.rowOf[i]] = byLayer[r.rowOf[i]] || []).push(i);
          Object.keys(byLayer).forEach(function (key) {
            var idx = byLayer[key];
            for (var j = 1; j < idx.length; j++) {
              var need = r.xs[idx[j - 1]] + r.ws[idx[j - 1]] / 2 + gap + r.ws[idx[j]] / 2;
              if (r.xs[idx[j]] < need) r.xs[idx[j]] = need;
            }
            var lastI = idx[idx.length - 1];
            var over = r.xs[lastI] + r.ws[lastI] / 2 - avail;
            if (over > 0) {
              for (var j2 = 0; j2 < idx.length; j2++) {
                r.xs[idx[j2]] = Math.max(r.ws[idx[j2]] / 2, r.xs[idx[j2]] - over);
              }
            }
          });
          return r;
        }
        var pick = null, r = null, kk;
        for (kk = 0; kk <= 5; kk++) {                    // 1.00 → 0.80，只许 -1/0 两层（高度不变）
          r = attempt(1 - kk * 0.04, true, false);
          if (r.ok) { pick = r; break; }
        }
        if (!pick) {
          for (kk = 0; kk <= 5; kk++) {                  // 允许 +1 层：取能三层放下的最大档（高度 2 行）
            r = attempt(1 - kk * 0.04, true, true);
            if (r.ok) { pick = r; break; }
          }
        }
        if (!pick) pick = squeeze(attempt(0.80, true, true, true));   // 硬底 0.80：三层 + 推挤，不许缩成 11px
        this.style.setProperty('--pg-sc', pick.sc.toFixed(2));
        this.style.setProperty('--pg-rows', String(pick.rows));
        for (var j = 0; j < n; j++) {
          items[j].style.left = pick.xs[j].toFixed(2) + 'px';
          items[j].style.setProperty('--r', String(pick.rowOf[j]));
        }
        var fnow = stage && stage.getAttribute('data-format');
        this.__fmt = fnow;                              // 记下已按哪个形态排过，setActive 别重复排
        /* 行数变了要让位：这里调的是**外层** fit()（舞台缩放，它按 fv-progress 的
           offsetHeight 摆控制条），不是本方法。只影响预览，成片里没有控制条。 */
        if (this.__rows !== pick.rows) {
          this.__rows = pick.rows;
          fit();
        }
        this.__fit = (function () {
          var used = {};
          for (var j2 = 0; j2 < n; j2++) used[pick.rowOf[j2]] = (used[pick.rowOf[j2]] || 0) + 1;
          return { sc: pick.sc, rows: pick.rows, layers: used, upRoom: +(upRoomPx() / uPx).toFixed(2) };
        })();   // 探针可读：档位 / 高度行数 / 每层几个 / -1 层上边余量（u）
      }
      setActive(i) {
        this.active = i;
        if (!this.scenes) return;
        /* 章节名的排布只在**形态变化**时重算。这里每换一节都会被 applyTime 调一次，
           无条件 fit() 会让每节开头多一次强制布局，播放就掉帧。 */
        var fnow = stage && stage.getAttribute('data-format');
        if (this.__fmt !== fnow) { this.__fmt = fnow; this.fit(); }
        var list = this.chs.children;
        for (var k = 0; k < list.length; k++) list[k].classList.toggle('on', k === i);
        var dots = this.track.querySelectorAll('.pg-dot');
        for (var j = 0; j < dots.length; j++) dots[j].classList.toggle('on', j === i);
      }
      paint(t, total) {
        if (!this.fill) return;
        var p = total ? clamp(t / total, 0, 1) : 0;
        this.fill.style.width = (p * 100).toFixed(3) + '%';
        this.head.style.left = (p * 100).toFixed(3) + '%';
      }
    });
  }

  function defineControlsEl() {
    if (customElements.get('fv-controls')) return;
    customElements.define('fv-controls', class extends HTMLElement {
      connectedCallback() {
        if (this.__built) return;
        this.__built = true;
        this.innerHTML =
          '<button class="kc" data-act="prev" type="button" title="上一节（←）" aria-label="上一节">←</button>' +
          '<button class="kc kc-play" data-act="play" type="button" title="播放 / 暂停（空格）" aria-label="播放或暂停">▶</button>' +
          '<button class="kc" data-act="next" type="button" title="下一节（→）" aria-label="下一节">→</button>' +
          '<button class="kc kc-s" data-act="subs" type="button" title="全部字幕与快捷键（S）" aria-label="全部字幕">S</button>';
        this.playBtn = this.querySelector('.kc-play');
        var self = this;
        this.addEventListener('click', function (e) {
          var b = e.target.closest('[data-act]');
          if (!b || !self.act) return;
          var a = b.getAttribute('data-act');
          if (a === 'play') { if (self.act.inMode()) self.act.exitMode(); else (self.act.playing() ? self.act.pause() : self.act.play()); }
          else if (a === 'prev') self.act.go(self.act.index() - 1);
          else if (a === 'next') self.act.go(self.act.index() + 1);
          else if (a === 'subs') self.act.sheet();
        });
      }
      paint(playing, inMode) {
        if (!this.playBtn || (this.__p === playing && this.__m === inMode)) return;
        this.__p = playing;
        this.__m = inMode;
        this.playBtn.classList.toggle('is-m', !!inMode);
        if (inMode) {
          this.playBtn.textContent = 'M';
          this.playBtn.title = 'M 模式（点此退出）';
        } else {
          this.playBtn.textContent = playing ? '❚❚' : '▶';
          this.playBtn.title = playing ? '暂停（空格）' : '播放（空格）';
        }
      }
    });
  }

  /* ── 演示计时 <fv-timer> ────────────────────────────────────────
     **正计时**（不是倒计时），量的是「我讲了多久」，所以走的是**墙钟**，
     不是播放时间轴 t —— 2026-10-31 从 t 改过来，原因：
       · M 模式画面按倍速推进时，t 跑得比真实时间快，表也跟着蹿，
         报"讲了 40 秒"实际已经 4 分钟；
       · 汇报现场会点进度条回看某页，t 一倒退表就回跳，越看越糊涂。
     现在 elapsed 由 performance.now 差分累加，只在"画面在走"时累加：
        播放 / M 连播 → 走；暂停 / 退出 → 停；跳进度 → 不受影响。
     点一下 = 归零重新数；可拖动（位置存 localStorage）；C 键显隐。
     预览控件，不进成片（body[data-mode="export"] 里 display:none）。   */
  var TIMER_KEY = 'fv-timer-on';
  var TIMER_POS = 'fv-timer-pos';
  var timerAcc = 0;             // 已累计的真实秒数
  var timerLast = 0;            // 上一次结算时的墙钟（ms）
  var timerOn = true;
  try { timerOn = localStorage.getItem(TIMER_KEY) !== 'off'; } catch (e) {}

  /* 只在"画面在走"的时候把这段时间记进 timerAcc。
     差分累加的好处：丢几帧也不会丢时间，暂停再播也不会把暂停时长算进去。 */
  function timerTick() {
    var w = performance.now();
    if (playing && timerLast) timerAcc += (w - timerLast) / 1000;
    timerLast = w;
  }

  function resetTimer() {
    timerAcc = 0;
    timerLast = performance.now();
    if (timer) timer.paint(0);
    toast('计时器已归零');
  }

  function syncTimer() {
    if (EXPORT) timerOn = true;
    document.body.dataset.timer = timerOn ? 'on' : 'off';
  }

  function toggleTimer() {
    timerOn = !timerOn;
    if (!EXPORT) { try { localStorage.setItem(TIMER_KEY, timerOn ? 'on' : 'off'); } catch (e) {} }
    syncTimer();
    toast(timerOn ? '计时器：显示' : '计时器：隐藏（按 C 唤回）');
  }

  /* 存下来的位置可能因为换窗口尺寸跑到屏幕外，重新夹回可视区 */
  function clampTimerIntoView() {
    if (!timer || !timer.style.left) return;
    var r = timer.getBoundingClientRect();
    var x = clamp(r.left, 4, Math.max(4, innerWidth - r.width - 4));
    var y = clamp(r.top, 4, Math.max(4, innerHeight - r.height - 4));
    if (x !== r.left || y !== r.top) { timer.style.left = x + 'px'; timer.style.top = y + 'px'; }
  }

  function defineTimerEl() {
    if (customElements.get('fv-timer')) return;
    customElements.define('fv-timer', class extends HTMLElement {
      connectedCallback() {
        if (this.__built) return;
        this.__built = true;
        this.setAttribute('role', 'timer');
        if (!this.title) this.title = '点一下归零 · 按住可拖动 · C 显示 / 隐藏';
        this.innerHTML = '<span class="tm-dot" aria-hidden="true"></span>' +
                         '<span class="tm-num">' + fmtTime(0) + '</span>';
        this.num = this.querySelector('.tm-num');

        /* 恢复上次拖到的位置（right/top 默认布局下不写 inline，一旦拖过就改 left/top） */
        try {
          var p = JSON.parse(localStorage.getItem(TIMER_POS) || 'null');
          if (p && p.l && p.t) { this.style.left = p.l; this.style.top = p.t; this.style.right = 'auto'; }
        } catch (e) {}

        var self = this, drag = null;
        this.addEventListener('pointerdown', function (e) {
          if (e.button) return;
          var r = self.getBoundingClientRect();
          drag = { x: e.clientX, y: e.clientY, l: r.left, t: r.top, w: r.width, h: r.height, moved: false };
          self.moved = false;
          try { self.setPointerCapture(e.pointerId); } catch (err) {}
          self.classList.add('is-drag');
        });
        this.addEventListener('pointermove', function (e) {
          if (!drag) return;
          var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
          if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;   // 4px 死区：手抖不算拖
          if (!drag.moved) return;
          self.style.left = clamp(drag.l + dx, 4, Math.max(4, innerWidth - drag.w - 4)) + 'px';
          self.style.top = clamp(drag.t + dy, 4, Math.max(4, innerHeight - drag.h - 4)) + 'px';
          self.style.right = 'auto';
        });
        var finish = function () {
          if (!drag) return;
          self.moved = drag.moved;
          drag = null;
          self.classList.remove('is-drag');
          if (self.moved && !EXPORT) {
            try { localStorage.setItem(TIMER_POS, JSON.stringify({ l: self.style.left, t: self.style.top })); } catch (err) {}
          }
        };
        this.addEventListener('pointerup', finish);
        this.addEventListener('pointercancel', finish);
        this.addEventListener('click', function (e) {
          e.stopPropagation();          // 别让舞台的"点一下就播放"抢走
          if (self.moved) { self.moved = false; return; }   // 刚才是拖，不是点
          resetTimer();
        });
      }
      /* 参数是"累计的真实秒数"，不是播放时间轴上的 t（见 timerTick 的说明） */
      paint(seconds) {
        if (!this.num) return;
        var txt = fmtTime(Math.max(0, seconds));
        if (this.num.textContent !== txt) this.num.textContent = txt;
      }
    });
  }

  /* ── 设置区那四个下拉（2026-10-31 十二）────────────────────────
     用户的反馈是「看不出来选中没」：一排小按钮里，选中态只是一块蓝底，扫一眼分不出。
     改成一个按钮显示**当前值**（全部显示 / 连播全片 / 1× / 云扬·Edge），点开或悬停才出选项。
     状态本身没变（vis / tourCont / ANIM_SPEED / trackIdx），这里只是换了个入口。 */
  function ddHtml(kind, label, hidden) {
    return '<div class="sh-dd sh-' + kind + '" data-dd="' + kind + '"' + (hidden ? ' hidden' : '') + '>' +
      '<button class="sh-ddb" type="button" data-ddt="' + kind + '">' +
        '<i>' + label + '</i><b class="sh-dd-v"></b><span class="sh-dd-c">▾</span>' +
      '</button>' +
      '<div class="sh-ddm" data-ddm="' + kind + '" hidden></div>' +
    '</div>';
  }

  function fillMenus(root) {
    var vis = root.querySelector('.sh-vis .sh-ddm');
    if (vis) vis.innerHTML = VIS_ITEMS.map(function (it) {
      return '<button type="button" data-vis="' + it[0] + '"><span class="sh-tick">✓</span>' + it[1] + '</button>';
    }).join('');
    var mode = root.querySelector('.sh-mode .sh-ddm');
    if (mode) mode.innerHTML =
      '<button type="button" data-mcont="1" title="一口气播到片尾"><span class="sh-tick">✓</span>连播全片</button>' +
      '<button type="button" data-mcont="0" title="放完一页停住，按 M 翻下一页"><span class="sh-tick">✓</span>单页放完</button>';
    var spd = root.querySelector('.sh-speed .sh-ddm');
    if (spd) spd.innerHTML = SPEED_CHOICES.map(function (v) {
      return '<button type="button" data-speed="' + v + '"><span class="sh-tick">✓</span>' + v + '×</button>';
    }).join('');
  }

  function defineSheetEl() {
    if (customElements.get('fv-sheet')) return;
    customElements.define('fv-sheet', class extends HTMLElement {
      connectedCallback() {
        if (this.__built) return;
        this.__built = true;
        this.innerHTML =
          '<div class="sh-card">' +
            '<div class="sh-hd"><b>全部字幕</b><span class="sh-sp"></span>' +
              '<button class="sh-dl" data-act="copyall" type="button" title="复制全部台词">复制全文</button>' +
              '<button class="sh-dl" data-act="srt" type="button">导出 SRT</button>' +
              '<button class="sh-x" data-act="close" type="button" aria-label="关闭">✕</button></div>' +
            '<div class="sh-list"></div>' +
            /* 设置区 = 四个下拉（2026-10-31 十二，用户："都看不出来选中没，改成点开/悬停出选项"）。
               每个 .sh-dd 的结构固定：触发按钮（标签 + 当前值 + ▾）+ 一个 .sh-ddm 菜单；
               菜单内容是 JS 填的（见 fillMenus），点外面或移开就收。
               ⚠️ 类名仍保留 sh-vis / sh-mode / sh-speed / sh-track —— 探针与老样式按它们定位。 */
            '<div class="sh-row2">' +
              ddHtml('vis', '常驻显示') +
              ddHtml('mode', 'M 播放') +
              ddHtml('speed', 'M 倍速') +
              ddHtml('track', '音轨') +
              '<em class="sh-vistate"></em>' +
            '</div>' +
            '<div class="sh-keys"><b>快捷键</b><div class="sh-grid"></div></div>' +
          '</div>';
        this.list = this.querySelector('.sh-list');
        this.querySelector('.sh-grid').innerHTML = KEYS.map(function (k) {
          return '<div class="sh-k"><kbd>' + k[0] + '</kbd><span>' + k[1] + '</span></div>';
        }).join('');
        this.visbtns = this.querySelector('.sh-vis .sh-ddm');
        this.visstate = this.querySelector('.sh-vistate');
        this.modebtns = this.querySelector('.sh-mode .sh-ddm');
        this.trackBox = this.querySelector('.sh-track');
        this.trackbtns = this.querySelector('.sh-track .sh-ddm');
        fillMenus(this);
        this.spd = this.querySelector('.sh-speed .sh-ddm');
        var self = this;
        /* 悬停即开、移开即收；点一下也能开（触摸屏没有 hover） */
        this.querySelectorAll('.sh-dd').forEach(function (dd) {
          dd.addEventListener('pointerenter', function () { self.openDD(dd); });
          dd.addEventListener('pointerleave', function () { self.closeDD(dd, 180); });
        });
        this.addEventListener('mousedown', function (e) {
          self.__down = { x: e.clientX, y: e.clientY };
        });
        this.addEventListener('click', function (e) {
          var ddt = e.target.closest('[data-ddt]');
          if (ddt) { e.stopPropagation(); self.toggleDD(ddt.closest('.sh-dd')); return; }
          if (e.target.closest('[data-act="close"]')) return self.close();
          if (e.target.closest('[data-act="srt"]')) return self.exportSrt();
          if (e.target.closest('[data-act="copyall"]')) return self.copyAll();
          var mc = e.target.closest('[data-mcont]');
          if (mc) { setTourMode(mc.getAttribute('data-mcont') === '1'); self.closeAllDD(); return; }
          var cp = e.target.closest('.sh-copy');
          if (cp) {
            e.stopPropagation();
            var txt = decodeURIComponent(cp.getAttribute('data-copy') || '');
            toast(copyText(txt) ? '已复制这句字幕' : '复制失败，可手动选中');
            return;
          }
          var vb = e.target.closest('[data-vis]');
          if (vb) {
            var vk = vb.getAttribute('data-vis');
            return setVisItem(vk, !vis[vk]);
          }
          var sp = e.target.closest('[data-speed]');
          if (sp) { setAnimSpeed(+sp.getAttribute('data-speed')); self.closeAllDD(); return; }
          var tr = e.target.closest('[data-track]');
          if (tr) { useTrack(+tr.getAttribute('data-track')); self.closeAllDD(); return; }
          if (e.target === self) return self.close();
          var row = e.target.closest('.sh-cue');
          if (!row || !self.act) return;
          // 拖选文字时不跳转，避免"想选一段，结果把播放头带跑了"
          var d = self.__down;
          if (d && (Math.abs(e.clientX - d.x) > 4 || Math.abs(e.clientY - d.y) > 4)) return;
          self.act.seek(+row.dataset.t + 0.001);
        });
      }
      /* 下拉开合：同时只留一个开着；关闭要延时，否则鼠标从按钮移到菜单的途中就断了 */
      openDD(dd) {
        if (!dd || dd.hidden) return;
        clearTimeout(this.__ddt);
        var all = this.querySelectorAll('.sh-dd');
        for (var i = 0; i < all.length; i++) {
          if (all[i] === dd) continue;
          all[i].classList.remove('open');
          var m0 = all[i].querySelector('.sh-ddm');
          if (m0) { m0.hidden = true; m0.classList.remove('up'); }
        }
        var dm = dd.querySelector('.sh-ddm');
        if (dm) dm.hidden = false;
        dd.classList.add('open');
        /* 方向：菜单默认向下绝对定位，而 .sh-card 是 overflow:hidden ——
           6 档倍速那种长菜单会被卡片底边切掉，最下面一两档看不见也点不到（用户第 6 条）。
           先清 up 量一次「向下够不够」，不够且**向上放得下**才翻上去；
           向上也放不下就保持向下，靠 CSS 的 max-height + overflow-y 滚动兜底。 */
        if (dm) {
          dm.classList.remove('up');
          var box = dd.closest('.sh-card') || document.documentElement;
          var br = box.getBoundingClientRect();
          var dr = dd.getBoundingClientRect();
          var mh = dm.scrollHeight + 12;              // 菜单自身高度 + 上下间距
          if (dr.bottom + mh + 8 > br.bottom && dr.top - mh - 8 > br.top) dm.classList.add('up');
        }
      }
      closeDD(dd, delay) {
        var self = this;
        clearTimeout(this.__ddt);
        this.__ddt = setTimeout(function () {
          dd.classList.remove('open');
          var m = dd.querySelector('.sh-ddm');
          if (m) { m.hidden = true; m.classList.remove('up'); }
        }, delay || 0);
      }
      toggleDD(dd) {
        if (dd.classList.contains('open')) this.closeDD(dd, 0); else this.openDD(dd);
      }
      closeAllDD() {
        clearTimeout(this.__ddt);
        var all = this.querySelectorAll('.sh-dd');
        for (var i = 0; i < all.length; i++) {
          all[i].classList.remove('open');
          var m = all[i].querySelector('.sh-ddm');
          if (m) { m.hidden = true; m.classList.remove('up'); }
        }
      }
      setDDV(kind, text) {
        var el = this.querySelector('.sh-' + kind + ' .sh-dd-v');
        if (el) el.textContent = text;
      }
      open() {
        document.body.dataset.sheet = 'on';
        this.mark();
        this.syncGridFade();
        if (this.act && this.act.time) this.paint(this.act.time());   // 打开就高亮当前句
      }
      close() { this.closeAllDD(); document.body.dataset.sheet = 'off'; }
      toggle() { document.body.dataset.sheet === 'on' ? this.close() : this.open(); }
      render(cfg) { this.act = cfg.actions; this.cues = cfg.cues; this.mark(); this.syncSpeed(ANIM_SPEED); this.syncMode(tourCont); this.syncVis(vis, visOff); this.syncTrack(cfg.trackIndex || 0); }
      syncSpeed(v) {
        if (!this.spd) return;
        var bs = this.spd.children;
        for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('on', +bs[i].getAttribute('data-speed') === v);
        this.setDDV('speed', v + '×');
      }
      /* M 播放方式的二选一：连播全片 / 单页放完 */
      syncMode(cont) {
        if (!this.modebtns) return;
        var bs = this.modebtns.querySelectorAll('[data-mcont]');
        for (var i = 0; i < bs.length; i++) {
          bs[i].classList.toggle('on', (bs[i].getAttribute('data-mcont') === '1') === !!cont);
        }
        this.setDDV('mode', cont ? '连播全片' : '单页放完');
      }
      /* 音轨：只有两条以上才显示这一行。按钮文案就是 track.label */
      syncTrack(i) {
        if (!this.trackBox) return;
        var n = trackList.length;
        this.trackBox.hidden = n < 2;
        if (n < 2) return;
        if (this.trackbtns.childElementCount !== n) {
          this.trackbtns.innerHTML = trackList.map(function (tr, k) {
            return '<button type="button" data-track="' + k + '"><span class="sh-tick">✓</span>' +
              (tr.label || ('音轨 ' + (k + 1))) + '</button>';
          }).join('');
        }
        var bs = this.trackbtns.children;
        for (var k = 0; k < bs.length; k++) bs[k].classList.toggle('on', k === i);
        var cur = trackList[i] || trackList[0];
        this.setDDV('track', cur ? (cur.label || ('音轨 ' + (i + 1))) : '—');
      }
      /* 三个常驻显示分项：勾中 = .on（= 归 L 管）；右侧一行说明 L 现在按着没有 */
      syncVis(v, off) {
        if (!this.visbtns) return;
        var bs = this.visbtns.querySelectorAll('[data-vis]');
        for (var i = 0; i < bs.length; i++) {
          var k = bs[i].getAttribute('data-vis');
          bs[i].classList.toggle('on', !!(v && v[k]));
        }
        if (this.visstate) this.visstate.textContent = off ? 'L：已隐藏（再按恢复）' : 'L：待命（按 L 隐藏勾中的）';
        var onN = 0;
        for (var j = 0; j < VIS_ITEMS.length; j++) if (v && v[VIS_ITEMS[j][0]]) onN++;
        this.setDDV('vis', onN === VIS_ITEMS.length ? '全部显示' : (onN ? onN + ' / ' + VIS_ITEMS.length + ' 项' : '全部隐藏'));
      }
      /* 快捷键区真的溢出了才给底边一道渐隐（.sh-keys.is-scroll，见 dv.css）。
         放得下的时候还淡，最后一行就成了"被吃掉"，那是 bug。 */
      syncGridFade() {
        var box = this.querySelector('.sh-keys');
        var g = this.querySelector('.sh-grid');
        if (!box || !g) return;
        box.classList.toggle('is-scroll', g.scrollHeight > g.clientHeight + 1);
      }
      /* 复制全部台词：一句一行（不带时间码、不留空行），贴进稿子或聊天都顺 */
      copyAll() {
        var lines = (this.cues || []).map(function (c) { return (c.text || '').trim(); })
          .filter(function (s) { return s.length; });
        if (!lines.length) return toast('没有可复制的字幕');
        var txt = lines.join('\n');
        toast(copyText(txt) ? '已复制全部台词 · ' + lines.length + ' 句' : '复制失败，可在面板里拖选');
        if (window.__fv) window.__fv.lastCopyAll = txt;
      }
      /* 导出成 B 站外挂字幕：SRT / UTF-8 无 BOM（Blob 由 JS 字符串生成，浏览器不会加 BOM） */
      exportSrt() {
        var text = buildSrt(this.cues);
        var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = '分节渲染-音画对齐.srt';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
        if (window.__fv) window.__fv.lastSrt = text;
        if (typeof toast === 'function') toast('已导出 SRT · UTF-8 无 BOM');
      }
      mark() {
        if (!this.cues || !this.list) return;
        this.list.innerHTML = this.cues.map(function (c) {
          return '<div class="sh-cue" role="button" tabindex="0" data-t="' + c.start + '">' +
                 '<span class="sh-t">' + fmtTime(c.start, true) + '</span>' +
                 '<span class="sh-x2">' + (c.text || '') + '</span>' +
                 '<button class="sh-copy" type="button" data-copy="' + encodeURIComponent(c.text || '') + '" title="复制这句">复制</button>' +
                 '</div>';
        }).join('');
      }
      paint(t) {
        if (!this.cues || !this.list) return;
        var idx = -1;
        for (var i = 0; i < this.cues.length; i++) {
          if (t + 1e-3 >= this.cues[i].start && t < this.cues[i].end) { idx = i; break; }
        }
        if (idx === this.__on) return;
        this.__on = idx;
        var rows = this.list.children;
        for (var k = 0; k < rows.length; k++) rows[k].classList.toggle('on', k === idx);
        if (idx >= 0 && rows[idx]) {
          var box = this.list, row = rows[idx];
          var top = row.offsetTop - box.offsetTop;
          if (top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight) {
            box.scrollTop = Math.max(0, top - box.clientHeight / 2);
          }
        }
      }
    });
  }

  var progress, controls, sheet, timer;

  function defineUI() {
    if (!progress) return;
    var cfg = {
      total: total, cues: cues,
      scenes: scenes.map(function (s) { return { id: s.id, chapter: s.chapter, start: s.start, end: s.end }; }),
      trackIndex: trackIdx,
      actions: {
        seek: seek, go: go, play: play, pause: pause,
        playing: function () { return playing; },
        index: function () { return curScene; },
        inMode: function () { return tour.on; },
        exitMode: function () { exitMode(); },
        time: function () { return t; },
        sheet: function () { if (sheet) sheet.toggle(); }
      }
    };
    progress.render(cfg);
    if (controls) controls.act = cfg.actions;   // 控制条要拿到同一套动作
    if (sheet) sheet.render(cfg);
  }

  function paintUI() {
    if (progress) progress.paint(t, total);
    if (controls) controls.paint(playing, tour.on);
    if (timer) timer.paint(timerAcc);          // 墙钟，与 t 无关
    if (sheet && document.body.dataset.sheet === 'on') sheet.paint(t);
  }

  /* 主题只影响页面配色；导出永远是深色。选择记在 localStorage，下次打开还是它 */
  var THEME_KEY = 'fv-theme';
  function readTheme() {
    try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; }
    catch (e) { return 'dark'; }
  }
  function setTheme(next) {
    var th = next || (document.body.dataset.theme === 'light' ? 'dark' : 'light');
    document.body.dataset.theme = th;
    try { localStorage.setItem(THEME_KEY, th); } catch (e) {}
    if (curScene >= 0) applySceneBg(curScene);
  }

  function applySceneBg(idx) {
    var sc = scenes[idx];
    if (!sc) return;
    var bg = sc.bg || (document.body.dataset.theme === 'light' ? '#f7f9fc' : '#070b12');
    stage.style.background = bg;
    if (viewport) viewport.style.setProperty('--scene-bg', bg);
  }

  function boot() {
    stage = document.querySelector('fv-stage');
    viewport = document.getElementById('fv-viewport');
    caption = stage && stage.querySelector('fv-caption');
    defineProgressEl(); defineControlsEl(); defineSheetEl(); defineTimerEl();
    progress = stage.querySelector('fv-progress');
    controls = document.querySelector('fv-controls');
    sheet = document.querySelector('fv-sheet');
    timer = document.querySelector('fv-timer');

    var node = document.getElementById('voice-data');
    try { data = node ? JSON.parse(node.textContent) : null; } catch (e) { data = null; }
    /* tracks[] 存在就用它（第一条就是当前音轨）；没有就走老的单轨路径 */
    trackList = (data && data.tracks && data.tracks.length) ? data.tracks : [];
    trackIdx = 0;

    if (EXPORT) document.body.dataset.mode = 'export';
    /* data-ppt 初值必须是 'off'：不写就会是 undefined，而 'off' 才和"没进 M 模式"同义；
       导出态也走这一行，于是 @media print 之外不会有任何浮层被这条开关多藏出来。 */
    document.body.dataset.ppt = 'off';
    syncCtrl();                       // 初值：没在播 = 显示
    // 打开就套用上次的主题（导出永远深色，不受偏好影响）
    document.body.dataset.theme = EXPORT ? 'dark' : readTheme();

    buildTimeline();
    relayout();
    setFormat(QS.get('format') || 'h');

    var audioSrc = data && data.audio;
    if (audioSrc) {
      audio = new Audio(audioSrc);
      audio.preload = 'auto';
      audio.addEventListener('loadedmetadata', function () {
        fit();
        if (pendingSeek != null) { try { audio.currentTime = pendingSeek; } catch (e) {} pendingSeek = null; }
      });
      // 音频取不到（路径错/预览服务器不给静态文件）时退回虚拟时钟，别让播放键变成死的
      applyVolume();
      audio.addEventListener('error', function () {
        if (audio) { audio = null; wallBase = performance.now(); tBase = t; }
      });
    } else if (!EXPORT) {
      var b = document.createElement('div');
      b.className = 'fv-badge';
      /* 两种"没声音"要分开说：hb-src.html 是带实测时间轴的预览稿（能演，只是不出声），
         而真正缺时间轴时才该提示"按字数估算"。 */
      b.textContent = (data && data.scenes && data.scenes.length)
        ? '预览稿 · 无音轨（时间轴是实测值，出声请打开 hb.html）'
        : '无音轨 · 时间轴按字数估算（运行 tools/tts.cjs 后自动替换）';
      document.body.appendChild(b);
    }

    defineUI();
    /* 恢复上次选的音轨（多条轨才生效；导出态不读，成片永远从第一条开始） */
    try {
      var _tid = EXPORT ? null : localStorage.getItem('fv-track');
      if (_tid && trackList.length > 1) {
        for (var _ti = 1; _ti < trackList.length; _ti++) {
          if ((trackList[_ti].id || String(_ti)) === _tid) { useTrack(_ti); break; }
        }
      }
    } catch (e) {}
    syncVis();                        // 常驻显示（导出态恒全显）
    syncTimer();                      // 计时器显示与否（C 键，导出态恒显示）
    buildSceneAnim(scenes[0]);
    scenes[0].el.classList.add('is-on');
    curScene = 0;
    applySceneBg(0);

    var start = parseFloat(QS.get('t') || '0');
    seek(start);
    /* 2026-10-31 第十轮：**默认不自动播放**。
       原来 `autoplay !== '0'` 意味着"打开就播"，封面还没看清就滚到下一条了；
       而封面的职责是"一眼看完全部主要信息"（作者、单位、日期、副标、标签）。
       现在改成显式 `?autoplay=1` 才播，默认停在第一帧、等按空格。
       ⚠️ 预览/探针以前写 `?autoplay=0` 也不用改 —— 0 仍然是不播，语义没反。
       ⚠️ 封面若要"和音频不对齐"，把封面内的 data-at 全设 0（同拍出现）即可。 */
    /* 开局默认"静默 M 模式"（2026-10-31 第十二轮）：
       fv-stage 上写 data-mstart="on"，打开就是干净的成片画面（字幕/控制条全藏、音轨不播），
       按 M 才退出并开始有声播放。`?m=0` 可临时关掉（探针要用），`?m=1` 强制开。 */
    var MSTART = QS.get('m') || (stage.getAttribute('data-mstart') === 'on' ? '1' : '0');
    if (!EXPORT && MSTART === '1') enterMode({ silent: true });
    if (!EXPORT && QS.get('autoplay') === '1') startAuto();

    bindCopyMode();
    if (!EXPORT) {
      // 不再监听 pointermove：控制条显隐是派生状态，播放中动鼠标不该把它叫出来
      stage.addEventListener('click', function (e) {
        if (e.target.closest('fv-controls,fv-progress,a,button')) return;
        playing ? pause() : play();
      });
    }
    window.addEventListener('resize', function () { syncReviewHeight(); fit(); if (progress && progress.fit) progress.fit(); clampTimerIntoView(); if (sheet) sheet.syncGridFade(); });
    if (controls && !EXPORT && typeof ResizeObserver === 'function') {
      new ResizeObserver(function () { syncReviewHeight(); }).observe(controls);
    }
    syncReviewHeight();
    fit();
    /* 字体晚到会改字宽 → 章节名要按真实字宽重排一次（没有 document.fonts 就跳过） */
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { if (progress && progress.fit) progress.fit(); });
    }
    bindKeys();
    expose();
  }

  /* ── 控制条显隐：派生，不靠定时器 ─────────────────────────────
       data-ctrl = 派生值：
         暂停        → 'on'    （要点得到）
         播放中      → 'off'   （普通播放与 M 连播一样收起来：动鼠标也不再叫出来）
         M 模式全程  → 'off'   （看 data-ppt：不止播放中，连"单页放完停住"、
                                "空格重播"这些瞬间也一律不收出来 —— 那就不像 PPT 了）
       所以没有「停手 2.6s 收回」这套猜的机制，也不需要一个 setTimeout。
       状态变了就调一次 syncCtrl()，画面只是状态的投影。
       M 模式的退出提示在进入时那条 toast 里（Esc 退出），不再靠角标。       */
  function syncCtrl() {
    var want = (playing || tour.on) ? 'off' : 'on';
    if (document.body.dataset.ctrl !== want) document.body.dataset.ctrl = want;
  }

  var gestureArmed = false;
  function armGesture() {
    if (gestureArmed) return;
    gestureArmed = true;
    var go = function (e) {
      document.removeEventListener('pointerdown', go, true);
      document.removeEventListener('keydown', go, true);
      gestureArmed = false;
      // 点在控制条 / 倒计时上就交给它们自己处理，避免和它的 click 抢一次
      if (e.target && e.target.closest && e.target.closest('fv-controls,fv-timer,fv-sheet')) return;
      if (!playing) play();
    };
    document.addEventListener('pointerdown', go, true);
    document.addEventListener('keydown', go, true);
  }

  function startAuto() {
    // 先尝试静默播放：浏览器允许就自动开始，不允许就等第一次交互
    play();
  }

  /* ── Ctrl/⌘ + P：把当前这一帧按画布尺寸导出 PDF ─────────────
     不是"打印整个网页"（那会把 11 页叠在一起、还带控制条）：
       · 只出当前场景的那一帧，页面尺寸 = 画布（横版 1920×1080 / 竖版 1080×1920）；
       · 控制条、M 角标、toast、计时器、S 面板、无音轨提示，一律不进 PDF；
       · 进度条 / 章节名 / 字幕条照旧受 L 与 S 面板的「常驻显示」开关管 ——
         屏幕上怎么显示，PDF 就怎么出（data-pgch / pgtrack / caption 原样继承）。
     打印前先暂停：否则打印对话框一开，画面还在往前走，定格的那一帧说不清是哪一帧。 */
  /* 打印/导出的准备工作：把每一节推到"本节结尾"那一帧、钉好纸张尺寸、切到分页模式。
     单独拆出来是为了能测 —— 探针调它 + page.pdf() 就能直接验"几页、有没有空白页"。 */
  function preparePrintPages(w, h) {
    var st = document.getElementById('fv-print-size');
    if (!st) {
      st = document.createElement('style');
      st.id = 'fv-print-size';
      document.head.appendChild(st);
    }
    /* @page 的 size 不认 CSS 变量，只能按当前形态现写一条；
       每节也要钉成一张纸的尺寸，否则分页处会留一道白边。 */
    st.textContent = '@page{size:' + w + 'px ' + h + 'px;margin:0}' +
      'body[data-print="pages"] fv-scene{width:' + w + 'px;height:' + h + 'px}';
    /* 用户第 7 条：PDF 要的是**每一页的成片画面**（相当于 PPT 的每一页），
       不是"当前这一页"。做法：把每一节都推到"本节结尾"那一帧，
       再把它们按页排下来（分页交给 @media print 里的 break-after）。
       ⚠️ 入场动画是 WAAPI + fill:both，进度不到就一直是 opacity:0 ——
         所以必须逐个 applyAnims 到本节末尾，否则导出的后几页是空白。 */
    for (var pi = 0; pi < scenes.length; pi++) {
      var ps = scenes[pi];
      applyAnims(ps, (ps.end - ps.start) + 1);
      if (ps.bg) ps.el.style.background = ps.bg;   // 每页用自己的底色，别串页
    }
    var lives = document.querySelectorAll('.is-live');
    for (var li = 0; li < lives.length; li++) lives[li].classList.remove('is-live');
    /* 舞台尺寸用 inline 钉死：@media print 里的百分比在 static 布局下会塌成 0，
       而 inline 的优先级又高于任何 @media 规则，最省事也最准。 */
    stage.style.width = w + 'px';
    stage.style.height = h + 'px';
    document.body.dataset.print = 'pages';
    return scenes.length;
  }

  function finishPrintPages() {
    delete document.body.dataset.print;
    for (var i = 0; i < scenes.length; i++) {
      if (scenes[i].bg) scenes[i].el.style.background = '';
    }
    stage.style.width = '';
    stage.style.height = '';
    applyTime(t);                 // 回到当前时刻：动画进度、高亮、字幕一起复原
    updateCaption();
  }

  function exportPdf() {
    var w = fmt === 'v' ? 1080 : 1920;
    var h = fmt === 'v' ? 1920 : 1080;
    var wasPlaying = playing;
    pause();
    preparePrintPages(w, h);
    toast('导出 PDF · ' + w + '×' + h + ' · 共 ' + scenes.length + ' 页 · 打印对话框里选「另存为 PDF」');
    var done = function () {
      finishPrintPages();
      window.removeEventListener('afterprint', done);
      if (wasPlaying) play();
    };
    window.addEventListener('afterprint', done, { once: true });
    /* 让浏览器先套上打印样式，再唤起打印 */
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { window.print(); });
    });
  }


  function bindKeys() {
    if (EXPORT) return;
    window.addEventListener('keydown', function (e) {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      /* Ctrl/⌘+P 必须抢在下面那条"单字母键不跟组合键抢"之前拦下来 ——
         否则按下就是浏览器默认的「打印整个网页」。 */
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        return exportPdf();
      }
      // 单字母键一律不跟 Ctrl/⌘/Alt 组合抢：Ctrl+C 是复制，不该切成"显示计时器"
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key;
      /* 空格：普通播放是"暂停 / 继续"；M 模式里是"从本页开头重播"——
         PPT 放映里敲空格从来是往下走一页，不会把人停在半页上。 */
      if (k === ' ') { e.preventDefault(); if (tour.on) restartPage(); else (playing ? pause() : play()); }
      else if (k === 'ArrowRight') {
        e.preventDefault();
        if (tour.on) enterPage(tour.i + 1); else e.shiftKey ? seek(t + 1) : go(curScene + 1);
      }
      else if (k === 'ArrowLeft') {
        e.preventDefault();
        if (tour.on) enterPage(tour.i - 1); else e.shiftKey ? seek(t - 1) : go(curScene - 1);
      }
      else if (k === 'ArrowUp') { e.preventDefault(); nudgeVolume(0.1); }
      else if (k === 'ArrowDown') { e.preventDefault(); nudgeVolume(-0.1); }
      else if (k === 'm' || k === 'M') stepTour();
      else if (k === 'l' || k === 'L') toggleVis();
      else if (k === 'c' || k === 'C') toggleTimer();
      else if (k === 'q' || k === 'Q') toggleCopyMode();
      else if (k === 's' || k === 'S') { if (sheet) sheet.toggle(); }   // 播放中也能开面板
      else if (k === 't' || k === 'T') setTheme();
      else if (k === 'r' || k === 'R') setFormat(fmt === 'h' ? 'v' : 'h');
      else if (k === 'b' || k === 'B') document.body.dataset.safe = document.body.dataset.safe === 'on' ? 'off' : 'on';
      else if (k === 'f' || k === 'F') {
        if (!document.fullscreenElement) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
        else document.exitFullscreen && document.exitFullscreen();
      }
      else if (k === 'Home') seek(0);
      else if (k === 'End') seek(total);
      else if (k === 'Escape') {
        // 注意：sheet 元素一直存在，要判"面板是否开着"，不能判元素有无
        if (document.body.dataset.sheet === 'on') sheet.close();
        else if (tour.on) exitMode();
        else if (copyMode) toggleCopyMode();
      }
    });
  }

  /* ── 给导出脚本的接口（也是自动化测试的抓手） ───────────────── */
  function expose() {
    var api = {
      // 2：M 模式只由点 M/Esc 退出 · 控制条派生显隐 · L=常驻显示总开关（data-pgch/pgtrack/caption）· <fv-timer>
      // 3：M 模式 = PPT 查看模式（藏字幕/控制条/角标 · 空格重播本页）
      // 4：字幕不做过渡 · M 停在当前页 · 音量 360% · Ctrl+P 逐页导出（每节最后画面）
      // 7：落地改「直接写末帧」（commitStyles 会提交首帧 → 痛点元素永久透明）· 下拉菜单超长可上翻/滚动
      version: 7,
      ready: false,
      format: fmt,
      get duration() { return total; },
      get volume() { return vol; },
      get muted() { return muted; },
      audioState: function () {
        return audio ? {
          volume: audio.volume, muted: audio.muted,
          gain: gainNode ? Math.round(gainNode.gain.value * 100) / 100 : null,
          currentTime: Math.round(audio.currentTime * 100) / 100,
          readyState: audio.readyState
        } : null;
      },
      get time() { return t; },
      timeline: function () {
        return {
          fps: (data && data.fps) || 30,
          total: total,
          scenes: scenes.map(function (s) { return { id: s.id, chapter: s.chapter, start: s.start, end: s.end }; }),
          cues: cues
        };
      },
      seek: function (time) { applyTime(time); return t; },              // 纯模型 seek（导出用，不碰音频）
      /* 逐页导出的准备/收尾：探针用它验"几页、有没有空白页"，也可以手动调 */
      printPages: function (w, h) {
        return preparePrintPages(w || (fmt === 'v' ? 1080 : 1920), h || (fmt === 'v' ? 1920 : 1080));
      },
      finishPrint: function () { finishPrintPages(); },
      seekTo: function (time) { seek(time); return t; },                  // 带音频的 seek（调布局/测试用）
      step: function (dt) { applyTime(t + dt); return t; },
      /* 审片界面的当前状态：自动化与实测用（不影响画面） */
      ui: function () {
        return {
          ctrl: document.body.dataset.ctrl,
          playing: playing,
          time: t,                       // 播放时间轴（不是计时器；计时器见 timerAcc）
          inMode: tour.on,
          page: tour.i,
          pgch: document.body.dataset.pgch,
          pgtrack: document.body.dataset.pgtrack,
          caption: document.body.dataset.caption,
          ppt: document.body.dataset.ppt,   // 'on' = M 模式清场中（字幕/控制条/角标全藏）
          visOff: visOff,
          visPicked: { pgch: vis.pgch, pgtrack: vis.pgtrack, caption: vis.caption },
          timer: timer ? timer.num.textContent : null,
          timerOn: timerOn,
          timerAcc: timerAcc,            // 墙钟累计秒数（不再暴露 timerBase：它跟着 t 走，已废弃）
          audioPaused: audio ? audio.paused : null,   // M 模式必须为 true：它不碰音轨
          cap: document.body.dataset.cap  // 遮罩已去掉，恒为 undefined；留着只为老探针不炸
        };
      },
      resetTimer: resetTimer,
      toggleTimer: toggleTimer,
      setFormat: setFormat,
      /* 换音轨：setTrack(0|1) / tracks() 看有几条、各叫什么 */
      setTrack: useTrack,
      tracks: function () {
        return trackList.map(function (tr, k) {
          return { index: k, id: tr.id, label: tr.label, total: tr.total, active: k === trackIdx };
        });
      },
      go: go,
      play: play, pause: pause,
      settled: function () {
        return new Promise(function (res) {
          var imgs = Array.prototype.slice.call(stage.querySelectorAll('img,video'));
          var waits = imgs.map(function (m) {
            if (m.tagName === 'IMG' && m.complete) return Promise.resolve();
            return new Promise(function (r) {
              m.addEventListener('load', r, { once: true });
              m.addEventListener('error', r, { once: true });
              setTimeout(r, 2500);
            });
          });
          Promise.all([document.fonts ? document.fonts.ready : Promise.resolve()].concat(waits))
            .then(function () { requestAnimationFrame(function () { requestAnimationFrame(function () { res(true); }); }); });
        });
      }
    };
    window.__fv = api;
    api.settled().then(function () { api.ready = true; });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
