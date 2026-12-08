/* probe-ui.cjs · 探一次真实界面：拉深色 + 展开侧栏，dump 控件坐标，存一张全景底图
   用法: node video/tools/probe-ui.cjs [--url http://127.0.0.1:8199/index.html] [--out video/shots]
   只读，不改站点任何代码。 */
'use strict';
module.paths.push('C:/Users/hehu/.workbuddy/binaries/node/workspace/node_modules');
const fs = require('fs');
const path = require('path');

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
const URL = arg('url', 'http://127.0.0.1:8199/index.html');
const OUT = path.resolve(arg('out', 'video/shots'));
const CHROME = arg('chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe');
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--hide-scrollbars', '--force-device-scale-factor=2', '--font-render-hinting=none'],
  });
  const ctx = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 160)));
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });

  // 深色主题 + 展开侧栏（站点用 html[data-theme] 与隐藏 checkbox 控制）
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
    try { localStorage.setItem('dupal_theme', 'dark'); } catch (e) {}
    const t = document.getElementById('sidebarToggle');
    if (t) { t.checked = true; t.dispatchEvent(new Event('change', { bubbles: true })); }
  });

  // 等瓦片与图层就绪
  await page.waitForTimeout(9000);
  try {
    await page.waitForFunction(() => {
      const ov = document.getElementById('loadingOverlay');
      return !ov || getComputedStyle(ov).display === 'none' || getComputedStyle(ov).opacity === '0';
    }, { timeout: 30000 });
  } catch (e) { console.log('[warn] loadingOverlay 未消失，继续'); }
  await page.waitForTimeout(3500);

  // 记住这次探测设下的主题，后续 capture 复用同一状态
  const rects = await page.evaluate(() => {
    const out = [];
    const push = (el, tag) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return;
      out.push({
        tag,
        cls: (el.className || '').toString().split(/\s+/).filter(Boolean).slice(0, 4).join('.'),
        id: el.id || '',
        x: Math.round(r.x), y: Math.round(r.y),
        w: Math.round(r.width), h: Math.round(r.height),
      });
    };
    push(document.getElementById('layerPanel'), 'layerPanel');
    push(document.getElementById('quickBar'), 'quickBar');
    push(document.getElementById('dataLayerSection'), 'dataLayer');
    push(document.getElementById('userLayerSection'), 'userLayer');
    push(document.getElementById('beianBar'), 'beianBar');
    push(document.getElementById('appVersion'), 'appVersion');
    push(document.querySelector('.ogv-ai-fab'), 'aiFab');
    push(document.querySelector('.leaflet-control-layers'), 'layersCtrl');
    push(document.querySelector('.leaflet-pm-toolbar'), 'pmToolbar');
    push(document.querySelector('.leaflet-control-legend'), 'legend');
    push(document.querySelector('.leaflet-control-scale'), 'scale');
    push(document.querySelector('.map-export-panel'), 'exportPanel');
    document.querySelectorAll('.leaflet-control-container > .leaflet-bottom > div, .leaflet-control-container > .leaflet-top > div')
      .forEach((el) => push(el, 'ctrl:' + (el.className || '').toString().split(/\s+/)[0]));
    return out;
  });
  console.log(JSON.stringify(rects, null, 1));

  await page.screenshot({ path: path.join(OUT, '_probe-full.png') });
  console.log('saved', path.join(OUT, '_probe-full.png'));
  await browser.close();
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
