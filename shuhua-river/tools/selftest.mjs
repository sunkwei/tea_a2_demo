/**
 * 书画长河 —— 离线自检
 *
 *   node shuhua-river/tools/selftest.mjs
 *
 * 覆盖：数据完整性 / 图片与署名 / 纯逻辑 / 提问与检索解析 / 声音引擎（无 AudioContext 时的降级）
 * 不启动浏览器；端到端请跑 tools/verify.mjs。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

let pass = 0;
let fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra != null ? '  → ' + extra : '')); }
}

globalThis.window = globalThis;
function load(rel) {
  const file = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(file, 'utf8'), { filename: rel });
}
function exists(rel) { return fs.existsSync(path.join(ROOT, rel)); }

console.log('书画长河 —— 离线自检\n');

/* ------------------------------------------------------------------ *
 * 1. 加载
 * ------------------------------------------------------------------ */
load('assets/images/sources.js');
load('src/data.js');
load('src/core.js');
load('src/audio.js');
load('src/online.js');

const D = globalThis.SHUHUA_DATA;
const C = globalThis.SHUHUA_CORE;
const A = globalThis.SHUHUA_AUDIO;
const O = globalThis.SHUHUA_ONLINE;
const CR = globalThis.SHUHUA_CREDITS || {};

check('data.js 加载', !!D && Array.isArray(D.entries));
check('core.js 加载', !!C && typeof C.validate === 'function');
check('audio.js 加载', !!A && typeof A.createEngine === 'function');
check('online.js 加载', !!O && typeof O.search === 'function');
check('sources.js 加载', Object.keys(CR).length >= 35, Object.keys(CR).length);

/* ------------------------------------------------------------------ *
 * 2. 数据完整性
 * ------------------------------------------------------------------ */
const problems = C.validate(D);
check('数据体检无问题', problems.length === 0, problems.slice(0, 5).join(' / '));

check('36 件作品', D.entries.length === 36, D.entries.length);
check('9 卷', D.chapters.length === 9, D.chapters.length);
check('卷号连续 1..9', D.chapters.every((c, i) => c.no === i + 1));
check('每卷都有作品', C.groupByChapter(D.entries, D.chapters).length === 9);
check('id 唯一', new Set(D.entries.map((e) => e.id)).size === 36);
check('每卷至少两件作品（需求）', C.groupByChapter(D.entries, D.chapters).every((g) => g.entries.length >= 2),
  C.groupByChapter(D.entries, D.chapters).map((g) => g.chapter.id + ':' + g.entries.length).join(' '));
check('名句至少一句', D.entries.every((e) => e.work.famous.length >= 1));
check('注释 3–8 条', D.entries.every((e) => e.work.notes.length >= 3 && e.work.notes.length <= 8));
check('读法两段', D.entries.every((e) => e.work.read.length === 2));
check('白话串讲至少 40 字', D.entries.every((e) => e.work.plain.length >= 40));
check('题眼都在释读里', D.entries.every((e) => e.work.lines.join('').indexOf(e.keyLine) >= 0));
check('门类只有六种', D.entries.every((e) => C.KINDS.indexOf(e.kind) >= 0));
check('每条都有 readLabel', D.entries.every((e) => !!e.work.readLabel));
check('每条都有形制与著录', D.entries.every((e) => !!e.genre && !!e.work.sub));
check('每条都有作者', D.entries.every((e) => !!e.artist && !!e.artistYears));
check('释读至少两行', D.entries.every((e) => e.work.lines.filter(Boolean).length >= 2));
check('标签至少三个', D.entries.every((e) => e.work.tags.length >= 3));

const kinds = C.countByKind(D.entries);
check('山水 14 / 人物 10 / 花鸟 5 / 书法 5 / 碑帖 1 / 造像 1',
  kinds.山水 === 14 && kinds.人物 === 10 && kinds.花鸟 === 5 && kinds.书法 === 5 && kinds.碑帖 === 1 && kinds.造像 === 1,
  JSON.stringify(kinds));

const st = C.stats(D);
check('统计：36 件 / 9 卷 / 2055 年', st.works === 36 && st.chapters === 9 && st.span === 2055, JSON.stringify(st));
check('yearLabel：前 300', C.yearLabel(-300) === '前 300', C.yearLabel(-300));

const groups = C.groupByChapter(D.entries, D.chapters);
check('分卷件数 3,2,4,5,3,5,5,4,5', groups.map((g) => g.entries.length).join(',') === '3,2,4,5,3,5,5,4,5', groups.map((g) => g.entries.length).join(','));
check('画河节点都能对上作品', (D.river || []).every((r) => D.entries.some((e) => e.id === r.id)),
  (D.river || []).filter((r) => !D.entries.some((e) => e.id === r.id)).map((r) => r.id).join(','));
check('画河节点 34 个', (D.river || []).length === 34, (D.river || []).length);
check('第一卷是战国帛画', groups[0].entries[0].id === 'chuphoenix', groups[0].entries[0].id);
check('唐卷按年代排（游春图在步辇图前）', groups[3].entries.map((e) => e.id).slice(0, 2).join(',') === 'youchun,bunian');

/* 关键原文抽查（防止手滑改错） */
function hasLine(id, line) {
  const e = D.entries.filter((x) => x.id === id)[0];
  return !!e && e.work.lines.some((l) => l.indexOf(line) >= 0);
}
check('《兰亭序》"信可乐也"', hasLine('lanting', '是日也，天朗气清，惠风和畅。仰观宇宙之大，俯察品类之盛，所以游目骋怀，足以极视听之娱，信可乐也。'));
check('《祭侄文稿》"父陷子死"', hasLine('jizhi', '天不悔祸，谁为荼毒。念尔遘残，百身何赎。呜呼哀哉！'));
check('《自叙帖》"满座失声"', hasLine('huaisu', '驰毫骤墨剧奔驷，满座失声看不及。'));
check('《黄州寒食帖》"君门深九重"', hasLine('hanshi', '那知是寒食，但见乌衔纸。君门深九重，坟墓在万里。'));
check('《墨梅图》"只留清气满乾坤"', hasLine('momei', '右下自题诗："不要人夸好颜色，只留清气满乾坤。"'));
check('《竹石图》"咬定青山"', hasLine('zhushi', '题诗："咬定青山不放松，立根原在破岩中。千磨万击还坚劲，任尔东西南北风。"'));
check('《墨葡萄图》"笔底明珠无处卖"', hasLine('putao', '上有长题："半生落魄已成翁，独立书斋啸晚风。笔底明珠无处卖，闲抛闲掷野藤中。"'));
check('《容膝斋图》"屋角春来绿"', hasLine('rongxi', '右上倪瓒自题："屋角春来绿，瓶中酒满香。"并署"赵孟頫评"字样。'));
check('明卷在元与清之间', D.chapters.map((c) => c.id).indexOf('ming') === D.chapters.map((c) => c.id).indexOf('yuan') + 1, D.chapters.map((c) => c.id).join(','));
check('清卷顺延为卷九', D.chapters.filter((c) => c.id === 'qing')[0].no === 9);

/* ------------------------------------------------------------------ *
 * 3. 图片与署名
 * ------------------------------------------------------------------ */
const imgs = D.entries.map((e) => e.image);
check('36 张配图路径唯一', new Set(imgs).size === 36);
check('配图文件都存在', imgs.every((p) => exists(p)), imgs.filter((p) => !exists(p)).join(','));
check('hero 图存在', exists('assets/images/hero.jpg'));
check('每条都有署名', D.entries.every((e) => !!CR[e.creditId || e.id]));
check('署名都有作者与许可', Object.keys(CR).every((k) => CR[k].author && CR[k].license));
check('许可只用 PD / CC0 / CC BY(-SA)', Object.keys(CR).every((k) => /^(public domain|pd|cc0|cc[- ]by)/i.test(CR[k].license)),
  Object.keys(CR).map((k) => CR[k].license).filter((l) => !/^(public domain|pd|cc0|cc[- ]by)/i.test(l)).join(','));
check('署名都有 Commons 原链', Object.keys(CR).every((k) => /^https:\/\/commons\.wikimedia\.org\//.test(CR[k].sourceUrl || '')));
check('没有 HTML 标签混进文案', D.entries.every((e) => !/[<>]/.test(JSON.stringify(e))));
check('没有夹带英文单词的占位符', !/\b(livelihood|Success|urban|bear|farmers|fgashy|doubly|corbo)\b/i.test(fs.readFileSync(path.join(ROOT, 'src/data.js'), 'utf8')));

/* ------------------------------------------------------------------ *
 * 4. 纯逻辑
 * ------------------------------------------------------------------ */
check('splitTitle：带副题', JSON.stringify(C.splitTitle('千里江山图 · 卷首')) === JSON.stringify({ title: '千里江山图', sub: '卷首' }));
check('splitTitle：无副题', C.splitTitle('兰亭序').title === '兰亭序' && C.splitTitle('兰亭序').sub === '');
check('escapeHtml 转义尖括号', C.escapeHtml('<b>"x"</b>') === '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
check('lineHtml 弱化标点', C.lineHtml('于是乎，纸上生烟。').indexOf('<i class="punct">，</i>') > 0);
check('neighbor 循环：末件 → 首件', C.neighbor(D.entries, 'baijun', 1).id === 'chuphoenix');
check('neighbor 循环：首件 → 末件', C.neighbor(D.entries, 'chuphoenix', -1).id === 'baijun');

check('筛选「书法」= 5', C.filterEntries(D.entries, { kind: '书法' }).length === 5);
check('筛选「山水」= 14', C.filterEntries(D.entries, { kind: '山水' }).length === 14);
check('筛选「人物」= 10', C.filterEntries(D.entries, { kind: '人物' }).length === 10);
check('筛选「全部」= 36', C.filterEntries(D.entries, {}).length === 36);
check('搜索「王羲之」命中 1 件', C.filterEntries(D.entries, { q: '王羲之' }).length === 1, C.filterEntries(D.entries, { q: '王羲之' }).map((e) => e.id).join(','));
check('搜索「墨」跨作品命中 ≥ 5', C.filterEntries(D.entries, { q: '墨' }).length >= 5, C.filterEntries(D.entries, { q: '墨' }).length);
check('搜索「兰亭」命中《兰亭序》', C.filterEntries(D.entries, { q: '兰亭' }).map((e) => e.id).join(',') === 'lanting');
check('搜索英文 wang xizhi 命中', C.filterEntries(D.entries, { q: 'wang xizhi' }).length === 1);
check('筛选 + 搜索叠加', C.filterEntries(D.entries, { kind: '书法', q: '寒食' }).map((e) => e.id).join(',') === 'hanshi');

// 体检能抓错
const broken = JSON.parse(JSON.stringify(D));
broken.entries[0].keyLine = '这句不在释读里';
check('validate 能抓出「题眼不在释读」', C.validate(broken).some((p) => p.indexOf('keyLine 不在释读里') >= 0));
const broken2 = JSON.parse(JSON.stringify(D));
broken2.entries[1].chapter = 'nope';
check('validate 能抓出「章节不存在」', C.validate(broken2).some((p) => p.indexOf('章节不存在') >= 0));
const broken3 = JSON.parse(JSON.stringify(D));
broken3.entries[2].work.read = ['只有一段'];
check('validate 能抓出「读法少于 2 段」', C.validate(broken3).some((p) => p.indexOf('读法少于 2 段') >= 0));

/* ------------------------------------------------------------------ *
 * 5. 提问与检索解析
 * ------------------------------------------------------------------ */
const prompt = C.buildAskPrompt(D.entries.filter((e) => e.id === 'lanting')[0], '为什么是天下第一行书？', D.meta);
check('提问带作品名', prompt.indexOf('兰亭序') >= 0);
check('提问带作者', prompt.indexOf('王羲之') >= 0);
check('提问带原文', prompt.indexOf('信可乐也') >= 0);
check('提问带背景', prompt.indexOf('书画长河') >= 0 && prompt.indexOf('前 300') >= 0);
check('提问带用户问题', prompt.indexOf('为什么是天下第一行书？') >= 0);
check('normalizeQuery 截断到 300', C.normalizeQuery('字'.repeat(400)).length === 300);
check('validateQuestion 空问题报错', C.validateQuestion('  ').length > 0);
check('validateQuestion 正常通过', C.validateQuestion('这幅画好在哪里？') === '');

const sample = '3 result(s) for: 千里江山图\n\n[1] 千里江山图 - 百度百科\n    url: https://baike.baidu.com/item/千里江山图\n    score: 0.92\n    summary: 北宋王希孟作。\n\n[2] 画谱\n    url: https://example.org/qianli\n    score: 0.71\n    authority: 3\n    summary: 青绿设色。';
const parsed = C.parseSearchOutput(sample);
check('parseSearchOutput 解析两条', parsed.length === 2, parsed.length);
check('parseSearchOutput 标题与 URL', parsed[0].title === '千里江山图 - 百度百科' && parsed[0].url.indexOf('baike.baidu.com') > 0);
const srcs = C.mergeSources(parsed, C.extractUrls('见 https://baike.baidu.com/item/千里江山图 与 https://zh.wikipedia.org/wiki/千里江山图'));
check('mergeSources 去重', srcs.length === 3, srcs.length);
check('extractUrls 去尾标点', C.extractUrls('见 https://a.example/x.')[0].url === 'https://a.example/x');
check('parseSources 跳过失败调用', C.parseSources([{ ok: false, output: sample }]).length === 0);

check('renderAnswer 转义脚本', C.renderAnswer('<script>alert(1)</script>').indexOf('<script') < 0);
check('renderAnswer 粗体', C.renderAnswer('**结论**').indexOf('<strong>结论</strong>') > 0);
check('renderAnswer 有序列表', C.renderAnswer('1. 甲\n2. 乙').indexOf('<ol><li>甲</li><li>乙</li></ol>') === 0);

check('normalizeBase 补协议', O.normalizeBase('localhost:8383/') === 'http://localhost:8383');
check('chatUrl 正确', O.chatUrl('http://127.0.0.1:8383/') === 'http://127.0.0.1:8383/api/llm/chat');
check('errorText 有中文提示', O.errorText('offline').indexOf('tea_a2') > 0);
check('startHint 带 serve.mjs', O.startHint('http://localhost:8383').indexOf('shuhua-river/tools/serve.mjs') > 0);

/* ------------------------------------------------------------------ *
 * 6. 声音引擎（Node 没有 AudioContext，应优雅降级）
 * ------------------------------------------------------------------ */
check('Node 下 isSupported = false', A.isSupported === false);
check('Node 下 createEngine() = null', A.createEngine() === null);
check('volumeToGain 单调', A.volumeToGain(0) === 0 && A.volumeToGain(50) < A.volumeToGain(100));
check('pickNote 可注入随机源', A.pickNote(() => 0).name === A.SCALE[0].name && A.pickNote(() => 0.999).name === A.SCALE[A.SCALE.length - 1].name);
check('五声音阶 10 个音', A.SCALE.length === 10);

/* ------------------------------------------------------------------ *
 * 7. 文件齐备
 * ------------------------------------------------------------------ */
['index.html', 'src/styles.css', 'src/app.js', 'src/online.js', 'tools/serve.mjs', 'tools/build-single.mjs', 'README.md'].forEach((f) => {
  check('存在 ' + f, exists(f));
});
if (exists('shuhua-river.html')) {
  const size = fs.statSync(path.join(ROOT, 'shuhua-river.html')).size;
  check('单文件版 > 1MB（图片已内联）', size > 1024 * 1024, size);
}

console.log('\n' + (fail ? '✗ ' : '✓ ') + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
