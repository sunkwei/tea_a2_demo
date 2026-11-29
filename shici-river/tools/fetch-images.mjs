/**
 * 诗河词海 —— 从 Wikimedia Commons 抓配图
 *
 *   node shici-river/tools/fetch-images.mjs            # 全部（已存在则跳过）
 *   node shici-river/tools/fetch-images.mjs --force    # 重下
 *   node shici-river/tools/fetch-images.mjs --only libai,sushi
 *   node shici-river/tools/fetch-images.mjs --meta     # 只刷新署名
 *
 * 规则：
 *   · 只收 CC0 / Public domain / CC BY / CC BY-SA
 *   · 固定用 Commons 上的确切文件名（pin），换图请改这里
 *   · 长卷只存「够用的一整幅」，卡片里用 object-position 取局部；点开可看全卷
 *   · 写 assets/images/sources.js：作者 / 许可 / 原链 / 采集日期
 *
 * 需要 ImageMagick 的 convert；Node 的 fetch 在本机要用 --dns-result-order=ipv4first。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const IMG_DIR = path.join(ROOT, 'assets', 'images');
const CREDITS_FILE = path.join(IMG_DIR, 'sources.js');

const UA = 'ShiciRiverDemo/1.0 (local educational use; https://github.com/sunkwei/tea_a2_demo)';
const API = 'https://commons.wikimedia.org/w/api.php';
const DELAY_MS = 1600;

const SOURCE = {
  quyuan: {
    q: 'Qu Yuan portrait',
    pin: 'File:Portraits of Famous Men - Qu Yuan.jpg',
    w: 1500,
  },
  caocao: {
    q: 'Ma Yuan water album autumn flood',
    pin: 'File:Ma Yuan - Water Album - The Waving Surface of the Autumn Flood.jpg',
    w: 2400,
  },
  taoyuanming: {
    q: 'Du Jin Tao Yuanming enjoying chrysanthemums',
    pin: 'File:明 杜堇 陶淵明菊花圖 軸-Tao Yuanming Enjoying Chrysanthemums.jpg',
    w: 1400,
  },
  wangwei: {
    q: 'Landscape after a poem by Wang Wei Tang Di',
    pin: 'File:元 唐棣 摩詰詩意圖 軸-Landscape after a poem by Wang Wei MET DP154120.jpg',
    w: 1500,
  },
  libai: {
    q: 'Liang Kai Li Bai strolling',
    pin: 'File:Liang Kai - Li Bai Strolling.jpg',
    w: 1500,
  },
  dufu: {
    q: 'Du Fu portrait',
    pin: 'File:Dufu.jpg',
    w: 1500,
  },
  baijuyi: {
    q: 'Qiu Ying saying farewell at Xunyang Pipa Xing',
    pin: 'File:Qiu Ying - Saying Farewell at Xunyang - Google Art Project.jpg',
    w: 2600,
  },
  lishangyin: {
    q: 'Emperor Huizong listening to the qin',
    pin: 'File:Songhuizong cropped 赵佶听琴图轴.jpg',
    w: 1500,
  },
  dumu: {
    q: 'Zhao Gan traveling on the river in first snow',
    pin: 'File:Voyage sur le fleuve à la première neige (détail) par Zhao Gan.jpg',
    w: 2200,
  },
  liyu: {
    q: 'Dong Yuan Xiaoxiang river',
    pin: 'File:董源潇湘图卷.png',
    w: 2600,
  },
  liuyong: {
    q: 'Xia Gui willows and boats West Lake',
    pin: 'File:Willows and Boats on West Lake by Xia Gui.jpg',
    w: 1200,
  },
  sushi: {
    q: 'Su Shi portrait Dongpo',
    pin: 'File:Su shi.jpg',
    w: 1400,
  },
  liqingzhao: {
    q: 'Chen Hongshou chrysanthemum',
    pin: 'File:Chen Hongshou - Paintings after Ancient Masters- Chrysanthemum - 1979.27.2.17 - Cleveland Museum of Art.tif',
    w: 1600,
  },
  luyou: {
    q: 'Lu You portrait',
    pin: 'File:陸游 肖像.jpg',
    w: 1500,
  },
  xinqiji: {
    q: 'Wang Ximeng thousand li of rivers and mountains section',
    pin: 'File:1c Wang Ximeng. A Thousand Li of Rivers and Mountains. (51,3x1191,5cm)1113. (section) Palace museum, Beijing.jpg',
    w: 2600,
  },
  yangshen: {
    q: 'Ma Yuan angler on a wintry lake',
    pin: 'File:Angler on a Wintry Lake, by Ma Yuan, 1195.jpg',
    w: 2400,
  },
  mazhiyuan: {
    q: 'Ni Zan Rongxi studio',
    pin: 'File:Ni Zan. The Rongxi Studio.1372. 74,7x35,3. National Palace Museum, Taipei.jpg',
    w: 1400,
  },
  nalanxingde: {
    q: 'Yu Zhiding portrait of Nalan Xingde',
    pin: 'File:禹之鼎纳兰容若像轴.jpg',
    w: 1500,
  },
  gongzizhen: {
    q: 'Gong Zizhen portrait',
    pin: 'File:Gong Zizhen.jpg',
    w: 800,
  },
  hero: {
    q: 'Wang Ximeng thousand li of rivers and mountains section',
    pin: 'File:1e Wang Ximeng. A Thousand Li of Rivers and Mountains. (51,3x1191,5cm)1113. (section) Palace museum, Beijing.jpg',
    w: 3000,
  },
};

const MIME_OK = /^image\/(jpeg|png|webp|tiff)$/;
const LICENSE_OK = [/^cc0/i, /^public domain/i, /^pd\b/i, /^cc[- ]by(-sa)?\s*\d/i, /^cc[- ]by(-sa)?$/i];

function parseArgs(argv) {
  const out = { only: null, force: false, meta: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--force') out.force = true;
    else if (a === '--meta') out.meta = true;
    else if (a === '--only') out.only = String(argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (a.startsWith('--only=')) out.only = a.slice(7).split(',').map((s) => s.trim()).filter(Boolean);
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stripTags = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

async function fetchJson(url, tries = 5) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA }, signal: ctrl.signal });
      if (res.status === 429 || res.status === 503) {
        await sleep(8000 * (i + 1));
        lastErr = new Error('HTTP ' + res.status);
        continue;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) {
      lastErr = e;
      await sleep(1200 * (i + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error('fetch failed');
}

async function fetchBinary(url, tries = 4) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      lastErr = e;
      await sleep(1500 * (i + 1));
    }
  }
  throw lastErr || new Error('download failed');
}

async function imageInfo(pin) {
  const url = API + '?action=query&format=json&formatversion=2&prop=imageinfo' +
    '&iiprop=url|size|mime|extmetadata&iiurlwidth=3000&titles=' + encodeURIComponent(pin);
  const j = await fetchJson(url);
  const page = j.query && j.query.pages && j.query.pages[0];
  if (!page || page.missing || !page.imageinfo || !page.imageinfo[0]) return null;
  return page.imageinfo[0];
}

function licenseOf(info) {
  const m = info.extmetadata || {};
  return {
    license: (m.LicenseShortName && stripTags(m.LicenseShortName.value)) || '',
    licenseUrl: (m.LicenseUrl && stripTags(m.LicenseUrl.value)) || '',
    author: (m.Artist && stripTags(m.Artist.value)) || 'Unknown',
    credit: (m.Credit && stripTags(m.Credit.value)) || '',
  };
}

function postProcess(dest, width) {
  const tmp = dest + '.tmp.jpg';
  try {
    execFileSync('convert', [dest, '-resize', width + 'x>', '-strip', '-interlace', 'Plane', '-quality', '85', tmp], { stdio: 'ignore' });
    fs.renameSync(tmp, dest);
  } catch (e) {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    console.log('   ! 压缩失败，保留原文件：' + e.message);
  }
}

function loadExistingCredits() {
  if (!fs.existsSync(CREDITS_FILE)) return {};
  try {
    const text = fs.readFileSync(CREDITS_FILE, 'utf8');
    const m = text.match(/window\.SHICI_CREDITS\s*=\s*(\{[\s\S]*\});/);
    return m ? JSON.parse(m[1]) : {};
  } catch (e) {
    return {};
  }
}

function writeCredits(credits) {
  const banner = '/* 由 tools/fetch-images.mjs 生成：图片的作者 / 许可 / 原链 */\n' +
    '/* 图片均来自 Wikimedia Commons；逐张署名，改图请重跑脚本。 */\n';
  fs.writeFileSync(CREDITS_FILE, banner + 'window.SHICI_CREDITS = ' + JSON.stringify(credits, null, 2) + ';\n');
}

async function handleImage(id, cfg, opts, credits) {
  const dest = path.join(IMG_DIR, id + '.jpg');
  if (fs.existsSync(dest) && !opts.force && !opts.meta) return 'skip';

  const info = await imageInfo(cfg.pin);
  if (!info) return 'miss';
  const lic = licenseOf(info);
  if (!LICENSE_OK.some((re) => re.test(lic.license))) {
    console.log('  ✗ ' + id + ' 许可不合格：' + lic.license);
    return 'license';
  }
  if (info.mime && !MIME_OK.test(info.mime)) {
    console.log('  ✗ ' + id + ' 不是位图：' + info.mime);
    return 'mime';
  }

  credits[id] = {
    title: cfg.pin.replace(/^File:/, ''),
    author: lic.author,
    license: lic.license,
    licenseUrl: lic.licenseUrl,
    sourceUrl: info.descriptionurl || ('https://commons.wikimedia.org/wiki/' + encodeURIComponent(cfg.pin)),
    query: cfg.q,
    width: info.width,
    height: info.height,
    fetched: new Date().toISOString().slice(0, 10),
  };

  if (opts.meta && fs.existsSync(dest)) {
    console.log('  ✓ ' + id + '  元数据已更新  ' + lic.license);
    return 'meta';
  }

  const url = info.thumburl || info.url;
  const buf = await fetchBinary(url);
  fs.writeFileSync(dest, buf);
  postProcess(dest, cfg.w);
  const size = fs.statSync(dest).size;
  console.log('  ✓ ' + id + '  ' + Math.round(size / 1024) + 'KB  ' + lic.license + '  ' + lic.author.slice(0, 40));
  return 'ok';
}

async function main() {
  const opts = parseArgs(process.argv);
  fs.mkdirSync(IMG_DIR, { recursive: true });
  const credits = loadExistingCredits();
  const ids = Object.keys(SOURCE).filter((id) => !opts.only || opts.only.includes(id));
  const tally = { ok: 0, skip: 0, meta: 0, miss: 0, bad: 0 };

  for (const id of ids) {
    try {
      const status = await handleImage(id, SOURCE[id], opts, credits);
      if (tally[status] != null) tally[status]++;
      else if (status === 'license' || status === 'mime') tally.bad++;
    } catch (e) {
      console.log('  ✗ ' + id + '：' + e.message);
    }
    writeCredits(credits);
    if (!opts.meta) await sleep(DELAY_MS);
  }

  writeCredits(credits);
  console.log('\n完成：' + JSON.stringify(tally) + ' · 署名写入 ' + path.relative(process.cwd(), CREDITS_FILE));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
