/**
 * 书画长河 —— 无头浏览器端到端验证
 *
 *   node shuhua-river/tools/verify.mjs             # 本地功能 + AI 离线降级
 *   node shuhua-river/tools/verify.mjs --online    # 额外跑一次真实 tea_a2（需 8383 在跑）
 *
 * 依赖：puppeteer-core（仓库 devDependencies 里已有）+ 本机 Chrome / Edge。
 * 浏览器路径可用 CHROME_PATH / PUPPETEER_EXECUTABLE_PATH 指定。
 * 截屏输出：shuhua-river/tools/shots/（不入库）
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SHOTS = path.join(HERE, 'shots');
const WANT_ONLINE = process.argv.includes('--online');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
function check(name, ok, extra) {
  checks.push({ name, ok });
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (!ok && extra != null ? '  → ' + extra : ''));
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
    '/snap/bin/chromium',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return null;
}

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = decodeURIComponent((req.url || '/').split('?')[0]);
      const rel = url === '/' ? 'index.html' : url.replace(/^\/+/, '');
      const file = path.join(ROOT, rel);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('404');
        return;
      }
      res.writeHead(200, {
        'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'content-length': fs.statSync(file).size,
        'cache-control': 'no-cache',
      });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function loadAllImages(page) {
  await page.evaluate(async () => {
    const imgs = Array.prototype.slice.call(document.querySelectorAll('#timelineList img'));
    imgs.forEach((im) => { im.loading = 'eager'; });
    await Promise.all(imgs.map((im) => {
      if (im.complete && im.naturalWidth > 0) return Promise.resolve();
      return new Promise((resolve) => {
        im.addEventListener('load', resolve, { once: true });
        im.addEventListener('error', resolve, { once: true });
      });
    }));
  });
  await sleep(300);
}

async function triggerReveal(page) {
  await page.evaluate(async () => {
    const h = document.documentElement.scrollHeight;
    for (let y = 0; y < h; y += 520) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 35));
    }
    window.scrollTo(0, 0);
  });
  await sleep(700);
}

async function main() {
  const browserPath = findBrowser();
  if (!browserPath) {
    console.error('找不到 Chrome / Edge，可设置 CHROME_PATH 后重试。');
    process.exit(1);
  }
  fs.mkdirSync(SHOTS, { recursive: true });
  const { server, port } = await startServer();
  const base = 'http://127.0.0.1:' + port + '/';
  console.log('书画长河 —— 端到端验证');
  console.log('页面：' + base + '\n');

  const browser = await puppeteer.launch({
    executablePath: browserPath,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--font-render-hinting=none'],
    defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    // 探测本机 tea_a2 失败是预期情况（未启动），不算页面错误
    if (/ERR_CONNECTION_REFUSED|Failed to load resource|localhost:8383|127\.0\.0\.1:8383/i.test(t)) return;
    errors.push('CONSOLE ' + t);
  });

  await page.goto(base, { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(700);
  await triggerReveal(page);
  await loadAllImages(page);

  /* ---------------- 首屏 / 数据 ---------------- */
  const shell = await page.evaluate(() => ({
    title: document.title,
    h1: document.querySelector('.hero h1') ? document.querySelector('.hero h1').textContent.trim() : '',
    stats: document.querySelectorAll('#heroStats li').length,
    statNums: Array.prototype.slice.call(document.querySelectorAll('#heroStats b')).map((b) => b.textContent),
    eras: document.querySelectorAll('#eraGrid .era-card').length,
    river: document.querySelectorAll('#riverTrack .river-item').length,
    rail: document.querySelectorAll('#railList a').length,
    chips: document.querySelectorAll('#kindChips .chip').length,
    chapters: document.querySelectorAll('.chapter').length,
    rows: document.querySelectorAll('.row').length,
    cards: document.querySelectorAll('.verse-card').length,
    notes: document.querySelectorAll('.notes').length,
    imgs: document.querySelectorAll('#timelineList img').length,
    credits: document.querySelectorAll('.col-media figcaption .credit').length,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    scrollH: document.documentElement.scrollHeight,
    kindText: Array.prototype.slice.call(document.querySelectorAll('#kindChips .chip')).map((c) => c.textContent.trim()).join('|'),
    labels: Array.prototype.slice.call(document.querySelectorAll('.verse-head .tune')).map((c) => c.textContent.trim()).join('|'),
  }));
  check('标题含「书画长河」', /书画长河/.test(shell.title), shell.title);
  check('首屏 h1 = 书画长河', /^书画长河/.test(shell.h1), shell.h1);
  check('首屏统计 4 项', shell.stats === 4, shell.stats);
  check('统计数字 36 / 9 / 36 / 2055', shell.statNums.join(',') === '36,9,36,2055', shell.statNums.join(','));
  check('九卷卡片 9 张', shell.eras === 9, shell.eras);
  check('画河 34 个节点', shell.river === 34, shell.river);
  check('时代导航 9 个入口', shell.rail === 9, shell.rail);
  check('门类筛选 7 个（含全部）', shell.chips === 7, shell.chips);
  check('筛选条数字正确', /全部36\|山水14\|人物10\|花鸟5\|书法5\|碑帖1\|造像1/.test(shell.kindText), shell.kindText);
  check('正文 9 卷', shell.chapters === 9, shell.chapters);
  check('条目 36 篇', shell.rows === 36, shell.rows);
  check('释读笺 36 张', shell.cards === 36, shell.cards);
  check('注释 36 组', shell.notes === 36, shell.notes);
  check('插图 36 张', shell.imgs === 36, shell.imgs);
  check('每条都有图片署名', shell.credits === 36, shell.credits);
  check('桌面无横向溢出', shell.overflow <= 1, shell.overflow);
  check('页面足够长（> 20000px）', shell.scrollH > 20000, shell.scrollH);
  check('释读标签区分原文与释读', /原文节选/.test(shell.labels) && /画面释读/.test(shell.labels), shell.labels.slice(0, 120));

  const loaded = await page.evaluate(() => {
    const imgs = Array.prototype.slice.call(document.querySelectorAll('#timelineList img'));
    return {
      bad: imgs.filter((im) => !(im.complete && im.naturalWidth > 0)).map((im) => im.getAttribute('src')),
      alt: imgs.filter((im) => !im.alt).length,
      tall: document.querySelectorAll('.shot[data-fit="tall"]').length,
      wide: document.querySelectorAll('.shot[data-fit="wide"]').length,
    };
  });
  check('36 张插图全部加载成功', loaded.bad.length === 0, loaded.bad.join(','));
  check('所有插图都有 alt', loaded.alt === 0, loaded.alt);
  check('竖幅 / 横幅画框都用到', loaded.tall >= 8 && loaded.wide >= 8, loaded.tall + '/' + loaded.wide);

  const content = await page.evaluate(() => {
    const lan = document.querySelector('#p-lanting');
    const t = (el) => (el ? el.textContent : '');
    return {
      lanTitle: t(lan).includes('兰亭序'),
      lanArtist: t(lan).includes('王羲之'),
      lanLine: t(lan).includes('信可乐也'),
      lanNotes: lan ? lan.querySelectorAll('.notes dt').length : 0,
      lanPlain: t(lan).includes('白话串讲'),
      lanRead: lan ? lan.querySelectorAll('.block.read p').length : 0,
      lanFamous: lan ? lan.querySelectorAll('.block.famous li').length : 0,
      lanMeta: t(lan).includes('生卒'),
      badges: Array.prototype.slice.call(document.querySelectorAll('.kind-badge')).map((b) => b.textContent.trim()).join('|'),
      badHref: Array.prototype.slice.call(document.querySelectorAll('#timelineList a[href]')).filter((a) => !a.getAttribute('href')).length,
    };
  });
  check('《兰亭序》条目含作品名', content.lanTitle);
  check('《兰亭序》条目含作者', content.lanArtist);
  check('《兰亭序》条目含原文', content.lanLine);
  check('注释可展开且 ≥ 5 条', content.lanNotes >= 5, content.lanNotes);
  check('白话串讲与两段读法', content.lanPlain && content.lanRead === 2, content.lanRead);
  check('名句与评点有内容', content.lanFamous >= 1, content.lanFamous);
  check('元信息含生卒年', content.lanMeta);
  check('门类徽章正确', /山水|人物|花鸟|书法|碑帖|造像/.test(content.badges), content.badges.slice(0, 80));
  check('没有空 href', content.badHref === 0);

  const chapters = await page.evaluate(() => Array.prototype.slice.call(document.querySelectorAll('.chapter')).map((c) => ({
    id: c.dataset.chapter,
    n: c.querySelectorAll('.row').length,
  })));
  check('每卷至少两件作品', chapters.every((c) => c.n >= 2), chapters.map((c) => c.id + ':' + c.n).join(' '));
  check('卷号顺序 preqin → qing', chapters.map((c) => c.id).join(',') === 'preqin,han,weijin,su-tang,wudai,song,yuan,ming,qing',
    chapters.map((c) => c.id).join(','));

  /* ---------------- 筛选 ---------------- */
  async function visibleRows() {
    return page.evaluate(() => Array.prototype.slice.call(document.querySelectorAll('#timelineList .row')).filter((r) => !r.hidden).length);
  }
  await page.click('#kindChips [data-kind="书法"]');
  await sleep(250);
  check('筛选「书法」→ 5 条', (await visibleRows()) === 5, await visibleRows());
  const visCh = await page.evaluate(() => Array.prototype.slice.call(document.querySelectorAll('#timelineList .chapter')).filter((c) => !c.hidden).length);
  check('筛选「书法」→ 4 个时代', visCh === 4, visCh);
  await page.click('#kindChips [data-kind="碑帖"]');
  await sleep(250);
  check('筛选「碑帖」→ 1 条（曹全碑）', (await visibleRows()) === 1);
  await page.click('#kindChips [data-kind="全部"]');
  await sleep(200);
  check('恢复「全部」→ 36 条', (await visibleRows()) === 36);

  await page.click('#q');
  await page.type('#q', '王羲之', { delay: 30 });
  await sleep(350);
  check('搜索「王羲之」→ 1 条', (await visibleRows()) === 1);
  const emptyVisible = await page.evaluate(() => !document.querySelector('#empty').hidden);
  check('有结果时不显示空态', emptyVisible === false);
  await page.evaluate(() => { const q = document.querySelector('#q'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(300);
  check('清空搜索 → 36 条', (await visibleRows()) === 36);

  await page.evaluate(() => { const q = document.querySelector('#q'); q.value = 'zzzz'; q.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(300);
  const none = await page.evaluate(() => ({
    rows: Array.prototype.slice.call(document.querySelectorAll('#timelineList .row')).filter((r) => !r.hidden).length,
    empty: !document.querySelector('#empty').hidden,
  }));
  check('搜不到时显示空态', none.rows === 0 && none.empty, JSON.stringify(none));
  await page.evaluate(() => { const q = document.querySelector('#q'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(300);

  /* ---------------- 灯箱 ---------------- */
  await page.click('[data-open="chuphoenix"]');
  await sleep(450);
  const lb1 = await page.evaluate(() => ({
    hidden: document.querySelector('#lightbox').hidden,
    title: document.querySelector('#lbTitle').textContent,
    count: document.querySelector('#lbCount').textContent,
    sub: document.querySelector('#lbSub').textContent,
  }));
  check('灯箱打开', lb1.hidden === false);
  check('灯箱标题 = 作品名 · 作者', /人物龙凤帛画/.test(lb1.title), lb1.title);
  check('灯箱计数第 1 / 36 件', /第 1 \/ 36 件/.test(lb1.count), lb1.count);
  check('灯箱有图注', lb1.sub.length > 4, lb1.sub);
  await page.keyboard.press('ArrowRight');
  await sleep(300);
  const lb2 = await page.evaluate(() => ({
    title: document.querySelector('#lbTitle').textContent,
    count: document.querySelector('#lbCount').textContent,
  }));
  check('→ 切到下一件', /人物御龙帛画/.test(lb2.title) && /第 2 \/ 36/.test(lb2.count), lb2.title);
  await page.keyboard.press('Escape');
  await sleep(250);
  check('Esc 关闭灯箱', await page.evaluate(() => document.querySelector('#lightbox').hidden === true));

  /* ---------------- AI 抽屉 ---------------- */
  await page.click('[data-ask="lanting"]');
  await sleep(700);
  const ai = await page.evaluate(() => ({
    hidden: document.querySelector('#ai').hidden,
    title: document.querySelector('#aiTitle').textContent,
    query: document.querySelector('#aiQuery').value,
    status: document.querySelector('#aiStatus').textContent,
    state: document.querySelector('#aiStatus').dataset.state,
    base: document.querySelector('#aiBase').value,
  }));
  check('AI 抽屉打开', ai.hidden === false);
  check('AI 标题带作品名', ai.title.indexOf('兰亭序') >= 0, ai.title);
  check('AI 预填了问题', ai.query.indexOf('兰亭序') >= 0, ai.query);
  check('AI 服务地址默认 8383', /8383/.test(ai.base), ai.base);
  check('AI 状态已探明（ok 或 bad）', ai.state === 'ok' || ai.state === 'bad', ai.state + ' / ' + ai.status);
  await page.keyboard.press('Escape');
  await sleep(250);
  check('Esc 关闭 AI 抽屉', await page.evaluate(() => document.querySelector('#ai').hidden === true));

  /* ---------------- 声音 ---------------- */
  const audioBefore = await page.evaluate(() => document.querySelector('#musicBtn').getAttribute('aria-pressed'));
  await page.click('#musicBtn');
  await sleep(400);
  const audioOn = await page.evaluate(() => document.querySelector('#musicBtn').getAttribute('aria-pressed'));
  await page.click('#musicBtn');
  await sleep(300);
  const audioOff = await page.evaluate(() => document.querySelector('#musicBtn').getAttribute('aria-pressed'));
  check('背景声按钮可开/关', audioBefore === 'false' && audioOn === 'true' && audioOff === 'false', audioBefore + '→' + audioOn + '→' + audioOff);
  await page.click('#musicMore');
  await sleep(200);
  check('声音设置面板可打开', await page.evaluate(() => document.querySelector('#musicPop').hidden === false));
  await page.click('#musicHintClose');

  /* ---------------- 桌面截图 ---------------- */
  async function jump(sel_or_y) {
    await page.evaluate((arg) => {
      document.documentElement.style.scrollBehavior = 'auto';
      const doc = document.scrollingElement || document.documentElement;
      let y = 0;
      if (typeof arg === 'number') y = arg;
      else {
        const el = document.querySelector(arg);
        if (el) y = Math.max(0, el.getBoundingClientRect().top + doc.scrollTop - 118);
      }
      doc.scrollTop = y;
      return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, sel_or_y);
    await sleep(450);
  }
  await jump(0);
  await page.screenshot({ path: path.join(SHOTS, '01-hero.png') });
  await jump('#p-lanting');
  await page.screenshot({ path: path.join(SHOTS, '02-row-lanting.png') });
  await jump('#p-qianli');
  await page.screenshot({ path: path.join(SHOTS, '03-row-qianli.png') });
  await jump('#p-hehua');
  await page.screenshot({ path: path.join(SHOTS, '04-row-bada.png') });
  await page.click('[data-open="qianli"]');
  await sleep(600);
  await page.screenshot({ path: path.join(SHOTS, '05-lightbox.png') });
  await page.keyboard.press('Escape');

  /* ---------------- 移动端 ---------------- */
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await jump(0);
  await sleep(300);
  const mob = await page.evaluate(() => {
    const doc = document.documentElement;
    const media = document.querySelector('#p-lanting .col-media').getBoundingClientRect();
    const txt = document.querySelector('#p-lanting .col-text').getBoundingClientRect();
    return {
      overflow: doc.scrollWidth - doc.clientWidth,
      stacked: txt.top > media.top + media.height - 4,
      railSticky: getComputedStyle(document.querySelector('.rail')).position,
      h1size: parseFloat(getComputedStyle(document.querySelector('.hero h1')).fontSize),
    };
  });
  check('移动端无横向溢出', mob.overflow <= 1, mob.overflow);
  check('移动端图文上下堆叠', mob.stacked);
  check('移动端筛选条仍吸顶', mob.railSticky === 'sticky');
  await jump('#p-lanting');
  await page.screenshot({ path: path.join(SHOTS, '06-mobile.png') });
  await jump(0);
  await page.screenshot({ path: path.join(SHOTS, '07-mobile-hero.png') });

  /* ---------------- 深色模式 ---------------- */
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await jump('#p-baijun');
  await sleep(300);
  const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check('深色模式生效', darkBg !== 'rgb(245, 239, 227)', darkBg);
  await page.screenshot({ path: path.join(SHOTS, '08-dark.png') });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);

  /* ---------------- 可选：真实 AI ---------------- */
  if (WANT_ONLINE) {
    const online = await page.evaluate(async () => {
      const r = await window.SHUHUA_ONLINE.probe();
      if (!r.ok) return { ok: false, probe: r };
      const e = window.SHUHUA_DATA.entries.filter((x) => x.id === 'lanting')[0];
      const ans = await window.SHUHUA_ONLINE.search('为什么说它是天下第一行书？', { entry: e, meta: window.SHUHUA_DATA.meta });
      return { ok: ans.ok, probe: r, kind: ans.kind, len: (ans.content || '').length, sources: (ans.sources || []).length };
    });
    check('tea_a2 在线探测', online.probe && online.probe.ok, JSON.stringify(online.probe).slice(0, 120));
    check('在线问答有正文', online.ok && online.len > 20, JSON.stringify(online).slice(0, 160));
  }

  /* ---------------- 收尾 ---------------- */
  check('没有未捕获的页面错误', errors.length === 0, errors.slice(0, 3).join(' / '));

  await browser.close();
  server.close();

  const ok = checks.filter((c) => c.ok).length;
  const bad = checks.length - ok;
  console.log('\n' + (bad ? '✗ ' : '✓ ') + ok + ' 项通过，' + bad + ' 项失败');
  console.log('截图：' + path.relative(process.cwd(), SHOTS) + '/');
  if (bad) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
