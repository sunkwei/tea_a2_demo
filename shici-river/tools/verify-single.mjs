/**
 * 诗河词海 —— 单文件版自检（file:// 直开）
 *
 *   node shici-river/tools/verify-single.mjs
 *
 * 先跑 `node shici-river/tools/build-single.mjs` 生成 shici-river/shici-river.html，
 * 再用无头 Chrome 以 file:// 打开，断言：18 条 / 8 卷 / 插图全部内联且加载成功 / 无脚本错误。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const FILE = path.join(ROOT, 'shici-river.html');

let pass = 0;
let fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra != null ? '  → ' + extra : '')); }
}

function findBrowser() {
  const env = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
  const candidates = [
    env,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return null;
}

async function main() {
  console.log('诗河词海 —— 单文件版自检\n');
  if (!fs.existsSync(FILE)) {
    console.log('  ✗ 没有 shici-river.html，先跑：node shici-river/tools/build-single.mjs');
    process.exit(1);
  }
  const browserPath = findBrowser();
  if (!browserPath) {
    console.error('找不到 Chrome / Edge，可设置 CHROME_PATH 后重试。');
    process.exit(1);
  }

  const browser = await puppeteer.launch({
    executablePath: browserPath,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu'],
    defaultViewport: { width: 1440, height: 900 },
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/8383|ERR_CONNECTION_REFUSED|Failed to load resource/i.test(t)) return;
    errors.push('CONSOLE ' + t);
  });

  await page.goto('file://' + FILE, { waitUntil: 'load', timeout: 120000 });
  await new Promise((r) => setTimeout(r, 1200));

  const info = await page.evaluate(async () => {
    const imgs = Array.prototype.slice.call(document.querySelectorAll('#timelineList img'));
    imgs.forEach((im) => { im.loading = 'eager'; });
    await Promise.all(imgs.map((im) => (im.complete && im.naturalWidth > 0)
      ? Promise.resolve()
      : new Promise((res) => {
        im.addEventListener('load', res, { once: true });
        im.addEventListener('error', res, { once: true });
      })));
    return {
      title: document.title,
      rows: document.querySelectorAll('.row').length,
      chapters: document.querySelectorAll('.chapter').length,
      chips: document.querySelectorAll('#kindChips .chip').length,
      imgs: imgs.length,
      broken: imgs.filter((im) => !(im.complete && im.naturalWidth > 0)).length,
      inlined: imgs.filter((im) => (im.getAttribute('src') || '').indexOf('data:image/jpeg;base64') === 0).length,
      leftovers: imgs.filter((im) => (im.getAttribute('src') || '').indexOf('assets/images/') === 0).length,
      credit: (document.querySelector('#p-libai .col-media figcaption .credit') || {}).textContent || '',
    };
  });

  check('标题含「诗河词海」', /诗河词海/.test(info.title), info.title);
  check('19 条 / 9 卷', info.rows === 19 && info.chapters === 9, info.rows + '/' + info.chapters);
  check('体裁筛选 5 个', info.chips === 5, info.chips);
  check('19 张插图全部内联', info.inlined === 19, info.inlined);
  check('没有残留的相对图片路径', info.leftovers === 0, info.leftovers);
  check('插图全部加载成功', info.broken === 0, info.broken);
  check('图注含许可与来源', /Wikimedia Commons/.test(info.credit), info.credit);
  check('没有脚本错误', errors.length === 0, errors.slice(0, 3).join(' / '));

  await browser.close();
  console.log('\n' + (fail ? '✗ ' : '✓ ') + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
