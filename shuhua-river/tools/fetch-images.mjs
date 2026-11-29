/**
 * 书画长河 —— 从 Wikimedia Commons 抓配图
 *
 *   node shuhua-river/tools/fetch-images.mjs            # 全部（已存在则跳过）
 *   node shuhua-river/tools/fetch-images.mjs --force    # 重下
 *   node shuhua-river/tools/fetch-images.mjs --only lushan,xiaoxiang
 *   node shuhua-river/tools/fetch-images.mjs --meta     # 只刷新署名
 *
 * 规则：
 *   · 只收 CC0 / Public domain / CC BY / CC BY-SA
 *   · 固定用 Commons 上的确切文件名（pin），换图请改这里
 *   · 长卷只存「够用的一整幅」，卡片里用 object-position 取局部；点开可看全卷
 *   · 统一转成 <id>.jpg，写 assets/images/sources.js：作者 / 许可 / 原链 / 采集日期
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

const UA = 'ShuhuaRiverDemo/1.0 (local educational use; https://github.com/sunkwei/tea_a2_demo)';
const API = 'https://commons.wikimedia.org/w/api.php';
const DELAY_MS = 1500;

/* 每个 id 对应一件作品；id 与 src/data.js 里的条目 id 一致 */
const SOURCE = {
  /* 先秦 · 帛画与简牍 */
  chuphoenix: { q: 'Chu tomb silk painting dragon phoenix', pin: 'File:Silk Painting Featuring Figure, Dragon and Phoenix.jpg', w: 1400 },
  churider: { q: 'Chu tomb silk painting man riding dragon', pin: 'File:Figure Driving a Dragon - Google Art Project.jpg', w: 1400 },
  qinslips: { q: 'Qin bamboo slips Shuihudi', pin: 'File:Qin Rishu Bamboo Slips (10160493624).jpg', w: 1400 },

  /* 汉 · 帛画与碑刻 */
  mawangdui: { q: 'Mawangdui T shaped silk banner', pin: 'File:T-shaped Painting on Silk - Google Art Project.jpg', w: 1400 },
  caoquan: { q: 'Cao Quan stele rubbing', pin: 'File:漢郃陽令曹全碑拓本（冊）.jpg', w: 1600 },

  /* 魏晋南北朝 · 人物与行书 */
  luoshen: { q: 'Gu Kaizhi Nymph of the Luo River', pin: 'File:Gu Kaizhi-Nymph of the Luo River (full), Palace Museum, Beijing.jpg', w: 2400 },
  nushizhen: { q: 'Gu Kaizhi Admonitions of the Instructress', pin: 'File:Nüshi zhen tu 女史箴图 (Admonitions of the Instructress to the Court Ladies) (BM 1903,0408,0.1).jpg', w: 1800 },
  lanting: { q: 'Wang Xizhi Lantingji Xu Feng Chengsu', pin: 'File:LantingXu.jpg', w: 2400 },
  longmen: { q: 'Longmen Grottoes Luoyang', pin: 'File:Longmen Grottoes 3.jpg', w: 1600 },

  /* 隋唐 · 青绿与行草 */
  youchun: { q: 'Zhan Ziqian Spring Excursion', pin: 'File:Spring Excursion.png', w: 1800 },
  bunian: { q: 'Yan Liben Tribute Bearers Sedan Chair', pin: 'File:Tribute Bearers by Yan Liben and Yan Lide. Palace Museum, Beijing.jpg', w: 2200 },
  songzi: { q: 'Wu Daozi Sending the Son Heavenly King', pin: 'File:送子天王图.jpg', w: 2200 },
  jizhi: { q: 'Yan Zhenqing Draft of a Requiem to My Nephew', pin: 'File:Yan Zhenqing - Draft of a Requiem to My Nephew.jpg', w: 2400 },
  huaisu: { q: 'Huaisu Autobiography handscroll', pin: 'File:Huaisu - Autobiography.jpg', w: 2400 },

  /* 五代 · 南北分宗 */
  kuanglu: { q: 'Jing Hao Mount Kuanglu', pin: 'File:Jing Hao.Mount Kuanglu. National Palace Museum, Taipei, Taiwan.jpg', w: 1600 },
  xiaoxiang: { q: 'Dong Yuan Xiaoxiang scroll', pin: 'File:董源潇湘图卷.png', w: 2400 },
  hanxizai: { q: 'Gu Hongzhong Night Revels of Han Xizai', pin: "File:Gu Hongzhong's Night Revels 1 edit.jpg", w: 2400 },

  /* 两宋 · 院体与文人 */
  qianli: { q: 'Wang Ximeng A Thousand Li of Rivers and Mountains', pin: 'File:Wang Ximeng. A Thousand Li of Rivers and Mountains. (Complete, 51,3x1191,5 cm). 1113. Palace museum, Beijing.jpg', w: 2400 },
  zaochun: { q: 'Guo Xi Early Spring', pin: 'File:Guo Xi - Early Spring (large).jpg', w: 1500 },
  hanshi: { q: 'Su Shi Cold Food Observance Huangzhou hanshi tie', pin: 'File:Su Shi-Cold Food Observance.jpg', w: 2400 },
  qingming: { q: 'Zhang Zeduan Along the River During the Qingming Festival original detail', pin: 'File:Along the River During the Qingming Festival (detail of original).jpg', w: 2400 },
  xishan: { q: 'Xia Gui Pure and Remote View of Streams and Mountains', pin: 'File:溪山清远图.jpg', w: 2400 },

  /* 元 · 遗民之笔 */
  quehua: { q: 'Zhao Mengfu Autumn Colors on the Qiao and Hua Mountains', pin: 'File:鵲華秋色圖.jpg', w: 2000 },
  fuchun: { q: 'Huang Gongwang Dwelling in the Fuchun Mountains', pin: 'File:富春山居圖(無用師卷).jpg', w: 2400 },
  rongxi: { q: 'Ni Zan Rongxi Studio', pin: 'File:Ni Zan. The Rongxi Studio.1372. 74,7x35,3. National Palace Museum, Taipei.jpg', w: 1500 },
  momei: { q: 'Wang Mian Ink Plum', pin: 'File:Wang Mian-Ink Plum.jpg', w: 1600 },
  qingbian: { q: 'Wang Meng Qingbian Dwelling', pin: 'File:青卞隐居图.jpg', w: 1500 },

  /* 明 · 笔墨自得 */
  lushan: { q: 'Shen Zhou Lofty Mount Lu', pin: 'File:Lofty Mt.Lu by Shen Zhou.jpg', w: 1500 },
  mengxian: { q: 'Tang Yin Thatched Hut of Dreaming of an Immortal', pin: 'File:梦仙草堂图 The Thatched Hut of Dreaming of an Immortal 唐寅 Tang Yin.jpg', w: 2000 },
  putao: { q: 'Xu Wei Grapes', pin: 'File:Xu Wei Grapes.jpg', w: 1000 },
  wanluan: { q: 'Dong Qichang Wanluan Thatched Hall', pin: 'File:Wanluan Thatched Hall by Dong Qichang.jpg', w: 1200 },

  /* 清 · 写意与新风 */
  hehua: { q: 'Bada Shanren Lotus and Ducks', pin: 'File:Bada Shanren - Lotus and Ducks - Google Art Project.jpg', w: 1500 },
  zhongsong: { q: 'Shitao Master Shi Planting Pines', pin: 'File:ShiTaoMaster Shi Planting Pines.jpg', w: 2400 },
  zhushi: { q: 'Zheng Xie Bamboo and Rocks', pin: 'File:Zheng Xie - Bamboo and Rocks - Google Art Project.jpg', w: 1500 },
  yunshouping: { q: 'Yun Shouping Peonies', pin: 'File:Yun Shouping, Peonies.jpg', w: 1500 },
  baijun: { q: 'Castiglione One Hundred Horses', pin: 'File:One Hundred Horses.jpg', w: 2400 },

  /* 首屏 */
  hero: { q: 'Wang Ximeng thousand li rivers mountains section', pin: 'File:Wang Ximeng - A Thousand Li of River (Start).jpg', w: 2400 },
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
    description: stripTags(m.ImageDescription && m.ImageDescription.value),
  };
}

function postProcess(dest, width) {
  const tmp = dest + '.tmp.jpg';
  try {
    execFileSync('convert', [dest, '-resize', width + 'x>', '-strip', '-interlace', 'Plane', '-quality', '84', tmp], { stdio: 'ignore' });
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
    const m = text.match(/window\.SHUHUA_CREDITS\s*=\s*(\{[\s\S]*\});/);
    return m ? JSON.parse(m[1]) : {};
  } catch (e) {
    return {};
  }
}

function writeCredits(credits) {
  const banner = '/* 由 tools/fetch-images.mjs 生成：图片的作者 / 许可 / 原链 */\n' +
    '/* 图片均来自 Wikimedia Commons；逐张署名，改图请重跑脚本。 */\n';
  fs.writeFileSync(CREDITS_FILE, banner + 'window.SHUHUA_CREDITS = ' + JSON.stringify(credits, null, 2) + ';\n');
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
    description: lic.description.slice(0, 400),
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
