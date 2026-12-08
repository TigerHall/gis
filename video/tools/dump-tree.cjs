/* dump-tree.cjs · 只看一眼左侧「数据图层」的 DOM 结构，用来写准确的勾选逻辑
   用法: node video/tools/dump-tree.cjs */
'use strict';
module.paths.push('C:/Users/hehu/.workbuddy/binaries/node/workspace/node_modules');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

(async () => {
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--hide-scrollbars'] });
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1, locale: 'zh-CN' });
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:8199/index.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(6000);

  const info = await page.evaluate(() => {
    const box = document.getElementById('dataLayerContent');
    const kids = box ? [...box.children].map((el) => ({
      tag: el.tagName.toLowerCase(),
      cls: (el.className || '').toString(),
      text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
      cbs: el.querySelectorAll('input[type="checkbox"]').length,
      firstCbCls: el.querySelector('input[type="checkbox"]') ? (el.querySelector('input[type="checkbox"]').className || '(no class)') : '',
    })) : [];
    // 组内第一层图层条目的类名
    const item = document.querySelector('#dataLayerContent .layer-item');
    return {
      kids: kids.slice(0, 14),
      totalKids: kids.length,
      itemHtml: item ? item.outerHTML.replace(/\s+/g, ' ').slice(0, 300) : 'none',
      pwa: document.querySelectorAll('.ogv-pwa').length,
      qb: [...document.querySelectorAll('#quickBar [data-quick-for]')].map((b) => b.dataset.quickFor),
    };
  });
  console.log(JSON.stringify(info, null, 1));
  await browser.close();
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
