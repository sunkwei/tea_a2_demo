/**
 * 诗河词海 —— 无头浏览器端到端验证
 *
 *   node shici-river/tools/verify.mjs             # 本地功能 + AI 离线降级
 *   node shici-river/tools/verify.mjs --online    # 额外跑一次真实 tea_a2（需 8383 在跑）
 *
 * 依赖：puppeteer-core（仓库 devDependencies 里已有）+ 本机 Chrome / Edge。
 * 浏览器路径可用 CHROME_PATH / PUPPETEER_EXECUTABLE_PATH 指定。
 * 截屏输出：shici-river/tools/shots/（不入库）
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
  '.mp3': 'audio/mpeg',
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
  console.log('诗河词海 —— 端到端验证');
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
    verses: document.querySelectorAll('.verse-card').length,
    notes: document.querySelectorAll('.notes').length,
    imgs: document.querySelectorAll('#timelineList img').length,
    credits: document.querySelectorAll('.col-media figcaption .credit').length,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    scrollH: document.documentElement.scrollHeight,
    kindText: Array.prototype.slice.call(document.querySelectorAll('#kindChips .chip')).map((c) => c.textContent.trim()).join('|'),
  }));
  check('标题含「诗河词海」', /诗河词海/.test(shell.title), shell.title);
  check('首屏 h1 = 诗河词海', /^诗河词海/.test(shell.h1), shell.h1);
  check('首屏统计 4 项', shell.stats === 4, shell.stats);
  check('统计数字 19 / 9 / 19 / 2181', shell.statNums.join(',') === '19,9,19,2181', shell.statNums.join(','));
  check('九卷卡片 9 张', shell.eras === 9, shell.eras);
  check('诗河 19 个节点', shell.river === 19, shell.river);
  check('时代导航 9 个入口', shell.rail === 9, shell.rail);
  check('体裁筛选 5 个（含全部）', shell.chips === 5, shell.chips);
  check('筛选条数字正确', /全部19\|楚辞1\|诗10\|词7\|曲1/.test(shell.kindText), shell.kindText);
  check('正文 9 卷', shell.chapters === 9, shell.chapters);
  check('条目 19 篇', shell.rows === 19, shell.rows);
  check('诗笺 19 张', shell.verses === 19, shell.verses);
  check('注释 19 组', shell.notes === 19, shell.notes);
  check('插图 19 张', shell.imgs === 19, shell.imgs);
  check('每条都有图片署名', shell.credits === 19, shell.credits);
  check('桌面无横向溢出', shell.overflow <= 1, shell.overflow);
  check('页面足够长（> 20000px）', shell.scrollH > 20000, shell.scrollH);

  const loaded = await page.evaluate(() => {
    const imgs = Array.prototype.slice.call(document.querySelectorAll('#timelineList img'));
    return {
      bad: imgs.filter((im) => !(im.complete && im.naturalWidth > 0)).map((im) => im.getAttribute('src')),
      alt: imgs.filter((im) => !im.alt).length,
      tall: document.querySelectorAll('.shot[data-fit="tall"]').length,
      wide: document.querySelectorAll('.shot[data-fit="wide"]').length,
    };
  });
  check('19 张插图全部加载成功', loaded.bad.length === 0, loaded.bad.join(','));
  check('所有插图都有 alt', loaded.alt === 0, loaded.alt);
  check('竖幅 / 横幅画框都用到', loaded.tall >= 6 && loaded.wide >= 5, loaded.tall + '/' + loaded.wide);

  const content = await page.evaluate(() => {
    const qu = document.querySelector('#p-quyuan');
    const lq = document.querySelector('#p-liqingzhao');
    const su = document.querySelector('#p-sushi');
    const t = (el) => (el ? el.textContent : '');
    return {
      quTitle: t(qu).includes('离骚'),
      quLine: t(qu).includes('亦余心之所善兮'),
      quKey: t(qu).includes('虽九死其犹未悔'),
      quNotes: qu ? qu.querySelectorAll('.notes dt').length : 0,
      quPlain: t(qu).includes('白话串讲'),
      quRead: qu ? qu.querySelectorAll('.block.read p').length : 0,
      suLine: t(su).includes('大江东去'),
      lqLine: t(lq).includes('寻寻觅觅，冷冷清清'),
      lqLink: !!lq.querySelector('.link-card[href="../li-qingzhao/index.html"]'),
      hrefs: document.querySelectorAll('#timelineList a[href]').length,
      badHref: Array.prototype.slice.call(document.querySelectorAll('#timelineList a[href]')).filter((a) => !a.getAttribute('href')).length,
    };
  });
  check('屈原条目含标题与原文', content.quTitle && content.quLine);
  check('屈原题眼出现在配图旁', content.quKey);
  check('注释可展开且 ≥ 5 条', content.quNotes >= 5, content.quNotes);
  check('白话串讲与两段读法', content.quPlain && content.quRead === 2, content.quRead);
  check('苏轼条目含「大江东去」', content.suLine);
  check('李清照条目含十四个叠字', content.lqLine);
  check('李清照条目链到 li-qingzhao', content.lqLink);
  const ming = await page.evaluate(() => {
    const el = document.querySelector('#p-yangshen');
    const t = el ? el.textContent : '';
    return {
      exists: !!el,
      title: t.includes('临江仙'),
      line: t.includes('滚滚长江东逝水'),
      key: t.includes('古今多少事，都付笑谈中'),
      chapter: !!document.querySelector('#ch-ming'),
      caption: el ? (el.querySelector('.col-media figcaption .cap') || {}).textContent || '' : '',
    };
  });
  check('明代单独成卷（卷八）', ming.chapter);
  check('杨慎条目含《临江仙》', ming.exists && ming.title && ming.line);
  check('杨慎条目含结句', ming.key);
  check('杨慎配图注明是意境图', /寒江独钓/.test(ming.caption), ming.caption);
  check('没有空 href', content.badHref === 0);

  /* ---------------- 筛选 ---------------- */
  async function visibleRows() {
    return page.evaluate(() => Array.prototype.slice.call(document.querySelectorAll('#timelineList .row')).filter((r) => !r.hidden).length);
  }
  await page.click('#kindChips [data-kind="词"]');
  await sleep(250);
  check('筛选「词」→ 7 条', (await visibleRows()) === 7, await visibleRows());
  const visCh = await page.evaluate(() => Array.prototype.slice.call(document.querySelectorAll('#timelineList .chapter')).filter((c) => !c.hidden).length);
  check('筛选「词」→ 4 个时代（五代 / 宋 / 明 / 清）', visCh === 4, visCh);
  await page.click('#kindChips [data-kind="曲"]');
  await sleep(250);
  check('筛选「曲」→ 1 条（马致远）', (await visibleRows()) === 1);
  await page.click('#kindChips [data-kind="全部"]');
  await sleep(200);
  check('恢复「全部」→ 19 条', (await visibleRows()) === 19);

  await page.click('#q');
  await page.type('#q', '苏轼', { delay: 30 });
  await sleep(350);
  check('搜索「苏轼」→ 1 条', (await visibleRows()) === 1);
  const emptyVisible = await page.evaluate(() => !document.querySelector('#empty').hidden);
  check('有结果时不显示空态', emptyVisible === false);
  await page.evaluate(() => { const q = document.querySelector('#q'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(300);
  check('清空搜索 → 19 条', (await visibleRows()) === 19);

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
  await page.click('[data-open="quyuan"]');
  await sleep(450);
  const lb1 = await page.evaluate(() => ({
    hidden: document.querySelector('#lightbox').hidden,
    title: document.querySelector('#lbTitle').textContent,
    count: document.querySelector('#lbCount').textContent,
    sub: document.querySelector('#lbSub').textContent,
  }));
  check('灯箱打开', lb1.hidden === false);
  check('灯箱标题 = 屈原 · 离骚', lb1.title.indexOf('屈原 · 离骚') === 0, lb1.title);
  check('灯箱计数第 1 / 19 位', /第 1 \/ 19 位/.test(lb1.count), lb1.count);
  check('灯箱有图注', lb1.sub.length > 4, lb1.sub);
  await page.keyboard.press('ArrowRight');
  await sleep(300);
  const lb2 = await page.evaluate(() => ({
    title: document.querySelector('#lbTitle').textContent,
    count: document.querySelector('#lbCount').textContent,
  }));
  check('→ 切到下一位（曹操）', lb2.title.indexOf('曹操') === 0 && /第 2 \/ 19/.test(lb2.count), lb2.title);
  await page.keyboard.press('Escape');
  await sleep(250);
  check('Esc 关闭灯箱', await page.evaluate(() => document.querySelector('#lightbox').hidden === true));

  /* ---------------- AI 抽屉 ---------------- */
  await page.click('[data-ask="liqingzhao"]');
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
  check('AI 标题带诗人', ai.title.indexOf('李清照') >= 0, ai.title);
  check('AI 预填了问题', ai.query.indexOf('声声慢') >= 0, ai.query);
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
  await jump('#p-sushi');
  await page.screenshot({ path: path.join(SHOTS, '02-row-sushi.png') });
  await jump('#p-liqingzhao');
  await page.screenshot({ path: path.join(SHOTS, '03-row-lqz.png') });
  await page.click('[data-open="liqingzhao"]');
  await sleep(600);
  await page.screenshot({ path: path.join(SHOTS, '04-lightbox.png') });
  await page.keyboard.press('Escape');

  /* ---------------- 移动端 ---------------- */
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await jump(0);
  await sleep(300);
  const mob = await page.evaluate(() => {
    const doc = document.documentElement;
    const media = document.querySelector('#p-liqingzhao .col-media').getBoundingClientRect();
    const txt = document.querySelector('#p-liqingzhao .col-text').getBoundingClientRect();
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
  await jump('#p-liqingzhao');
  await page.screenshot({ path: path.join(SHOTS, '05-mobile.png') });
  await jump(0);
  await page.screenshot({ path: path.join(SHOTS, '06-mobile-hero.png') });

  /* ---------------- 深色模式 ---------------- */
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await jump('#p-dufu');
  await sleep(300);
  const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check('深色模式生效', darkBg !== 'rgb(245, 239, 227)', darkBg);
  await page.screenshot({ path: path.join(SHOTS, '07-dark.png') });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);

  /* ---------------- 可选：真实 AI ---------------- */
  if (WANT_ONLINE) {
    const online = await page.evaluate(async () => {
      const r = await window.SHICI_ONLINE.probe();
      if (!r.ok) return { ok: false, probe: r };
      const e = window.SHICI_DATA.entries.filter((x) => x.id === 'liqingzhao')[0];
      const ans = await window.SHICI_ONLINE.search('这首词的开头好在哪里？', { entry: e, meta: window.SHICI_DATA.meta });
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
