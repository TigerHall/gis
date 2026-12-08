/* capture.cjs · 采集 C0 总览集所需界面截图 + 板块锚点
   用法: node video/tools/capture.cjs
   输出: video/shots/shot01..shot07.png (DSF2)  +  video/data/anchors.json
   只读站点，不改任何线上文件。 */
'use strict';
module.paths.push('C:/Users/hehu/.workbuddy/binaries/node/workspace/node_modules');
const fs = require('fs');
const path = require('path');

const URL = process.argv.includes('--url') ? process.argv[process.argv.indexOf('--url') + 1] : 'http://127.0.0.1:8199/index.html';
const OUT = path.resolve('video/shots');
const DATA = path.resolve('video/data');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(DATA, { recursive: true });

const W = 1600, H = 1000, pad = 10;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({
    executablePath: CHROME, headless: true,
    args: ['--hide-scrollbars', '--force-device-scale-factor=2', '--font-render-hinting=none'],
  });
  const ctx = await browser.newContext({
    viewport: { width: W, height: H }, deviceScaleFactor: 2, locale: 'zh-CN', timezoneId: 'Asia/Shanghai',
  });
  await ctx.addInitScript(() => { try { localStorage.setItem('dupal_toggle_darkMode', 'true'); } catch (e) {} });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 120)));
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(7000);

  const killPwa = () => page.evaluate(() => document.querySelectorAll('.ogv-pwa').forEach((n) => n.remove()));
  const box = (sel) => page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }, sel);
  const clipOf = (r) => {
    if (!r) return null;
    const x = Math.max(0, r.x - pad), y = Math.max(0, r.y - pad);
    const width = Math.min(W - x, r.w + pad * 2), height = Math.min(H - y, r.h + pad * 2);
    return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
  };
  const shoot = async (name, clip) => {
    if (clip && (clip.width < 20 || clip.height < 20)) { console.log('  !', name, 'clip 过小，跳过'); return false; }
    await page.screenshot(clip ? { path: path.join(OUT, name + '.png'), clip } : { path: path.join(OUT, name + '.png') });
    console.log('  ✓', name, clip ? `clip ${clip.width}×${clip.height}` : 'full');
    return true;
  };

  // ── 深色 + 展开侧栏 + 打开几个代表图层 ────────────────────────
  await page.evaluate(() => {
    const t = document.getElementById('sidebarToggle');
    if (t) { t.checked = true; t.dispatchEvent(new Event('change', { bubbles: true })); }
  });
  await sleep(600);
  // 深色主题：走站点自己的开关（存储键在 addInitScript 里可能没赶上 initToggle 的时序）
  await page.evaluate(() => {
    const cb = document.getElementById('darkModeToggle');
    if (cb && !cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); }
  });
  await sleep(1200);
  const themeNow = await page.evaluate(() => document.documentElement.getAttribute('data-theme') || '(无)');
  console.log('  主题 data-theme =', themeNow);

  await page.evaluate(() => {
    const groups = [...document.querySelectorAll('#dataLayerContent details.layer-group')];
    groups.forEach((d) => { d.open = true; });
    // 先全部关掉：上一轮可能残留（存储记住了勾选），面图层满屏会糊成色块
    document.querySelectorAll('#dataLayerContent input[type=checkbox]').forEach((cb) => {
      if (cb.checked) { cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    // 只留两条最能说明"海底地质"的：洋中脊作用域（线）+ 火山（点）
    const ridge = groups.find((g) => /^▸?洋中脊作用域/.test((g.querySelector('summary') || g).textContent.trim()));
    const sel = ridge && ridge.querySelector('input.group-select-all');
    if (sel && !sel.checked) { sel.checked = true; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    const vol = [...document.querySelectorAll('#dataLayerContent .layer-item input[type=checkbox]')]
      .find((c) => /火山|volcano/i.test(c.dataset.layerName || ''));
    if (vol && !vol.checked) { vol.checked = true; vol.dispatchEvent(new Event('change', { bubbles: true })); }
    groups.forEach((g) => { g.open = g === ridge; });
    const sc = document.querySelector('#dataLayerSection');
    if (sc && sc.parentElement) sc.parentElement.scrollTop = 0;
    return { ridge: !!ridge, vol: !!vol };
  });
  await sleep(10000);
  await killPwa();
  await sleep(400);

  const anchors = {};
  // ── shot01 全景 ──────────────────────────────────────────────
  await shoot('shot01', null);
  anchors.panel = await box('#layerPanel');
  anchors.quick = await box('#quickBar');
  anchors.map = await box('#map');
  anchors.layersCtrl = await box('.leaflet-control-layers');
  anchors.aiFab = await box('.ogv-ai-fab');
  anchors.userLayer = await box('#userLayerSection');

  // ── shot02 左侧面板（图层树）─────────────────────────────────
  await shoot('shot02', clipOf(anchors.panel));

  // ── shot07 本地图层 / 投点区 ─────────────────────────────────
  await page.evaluate(() => {
    const el = document.getElementById('userLayerSection');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' });
    const sc = document.getElementById('panelScroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  });
  await sleep(700);
  const ul = await box('#userLayerSection');
  anchors.userLayer = ul;
  await shoot('shot07', clipOf(ul));
  await page.evaluate(() => { const sc = document.getElementById('panelScroll'); if (sc) sc.scrollTop = 0; });
  await sleep(500);

  // ── shot06 编辑测量：真画一个多边形（量面积），失败退回工具条取景 ──
  try {
    await page.click('#quickBar #geomenToggleQuick', { timeout: 4000 });
    await sleep(2500);
    const tb = await box('.leaflet-pm-toolbar') || await page.evaluate(() => {
      const c = [...document.querySelectorAll('.leaflet-control')].filter((el) => /pm|geoman|draw|measure/i.test(el.className || ''));
      for (const el of c) { const r = el.getBoundingClientRect(); if (r.width > 20 && r.height > 20) return { x: r.x, y: r.y, w: r.width, h: r.height }; }
      return null;
    });
    anchors.measure = tb;
    let drawn = false;
    const started = await page.evaluate(() => {
      try { if (!window.map || !window.map.pm) return false; window.map.pm.enableDraw('Polygon', { finishOn: 'dblclick' }); return true; } catch (e) { return false; }
    });
    if (started) {
      const pts = [[760, 340], [1010, 380], [1060, 660], [800, 700]];
      for (const [x, y] of pts) { await page.mouse.click(x, y); await sleep(320); }
      await page.mouse.dblclick(800, 700);
      await sleep(1600);
      drawn = await page.evaluate(() => !!document.querySelector('.leaflet-pm-toolbar, path.leaflet-interactive'));
    }
    console.log('  · geoman 可绘制 =', started, '/ 画出多边形 =', drawn);
    const region = drawn
      ? { x: 640, y: 250, w: 560, h: 540 }
      : (tb ? { x: Math.max(760, tb.x - 460), y: Math.max(0, tb.y - 60), w: 480, h: Math.min(700, tb.h + 320) } : null);
    if (region) await shoot('shot06', clipOf(region));
    await page.evaluate(() => { try { window.map.pm.disableDraw(); } catch (e) {} });
  } catch (e) { console.log('  ! shot06:', e.message.slice(0, 90)); }

  // ── shot03 底图区展开 ────────────────────────────────────────
  try {
    await page.hover('.leaflet-control-layers', { force: true });
    await sleep(900);
    const lr = await box('.leaflet-control-layers');
    const c = clipOf({ x: Math.min(lr.x, W - 380), y: Math.max(0, lr.y - 540), w: 360, h: 580 });
    anchors.basemap = lr;
    await shoot('shot03', c);
    await page.mouse.move(700, 500);
    await sleep(600);
  } catch (e) { console.log('  ! shot03:', e.message.slice(0, 90)); }

  // ── shot04 出图面板 ─────────────────────────────────────────
  try {
    await page.evaluate(() => { const b = document.querySelector('#quickBar #exportMapBtn'); if (b) b.click(); });
    await sleep(3500);
    const er = await box('.map-export-panel');
    anchors.export = er;
    await shoot('shot04', clipOf(er));
    await page.keyboard.press('Escape').catch(() => {});
    await sleep(800);
    await page.evaluate(() => document.querySelectorAll('.map-export-panel').forEach((n) => { n.style.display = 'none'; }));
  } catch (e) { console.log('  ! shot04:', e.message.slice(0, 90)); }

  // ── shot05 AI 输入框 ────────────────────────────────────────
  try {
    await page.evaluate(() => { const b = document.querySelector('#quickBar #aiChatBtn'); if (b) b.click(); });
    await sleep(3000);
    const ar = await box('.ogv-ai-comp');
    anchors.ai = ar;
    const panel = await box('.ogv-ai-panel') || await box('.ogv-ai-comp') && await page.evaluate(() => {
      const e = document.querySelector('.ogv-ai-comp');
      let p = e; while (p && p.parentElement) { p = p.parentElement; const r = p.getBoundingClientRect(); if (r.height > 300) return { x: r.x, y: r.y, w: r.width, h: r.height }; }
      return null;
    });
    if (panel) { anchors.aiPanel = panel; await shoot('shot05', clipOf(panel)); }
    else await shoot('shot05', clipOf({ x: ar.x - 20, y: Math.max(0, ar.y - 260), w: ar.w + 40, h: ar.h + 280 }));
  } catch (e) { console.log('  ! shot05:', e.message.slice(0, 90)); }

  fs.writeFileSync(path.join(DATA, 'anchors.json'), JSON.stringify(anchors, null, 1));
  console.log('\nanchors:');
  console.log(JSON.stringify(anchors, null, 1));
  await browser.close();
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
