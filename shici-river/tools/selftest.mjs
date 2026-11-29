/**
 * 诗河词海 —— 离线自检
 *
 *   node shici-river/tools/selftest.mjs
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

console.log('诗河词海 —— 离线自检\n');

/* ------------------------------------------------------------------ *
 * 1. 加载
 * ------------------------------------------------------------------ */
load('assets/images/sources.js');
load('src/data.js');
load('src/core.js');
load('src/audio.js');
load('src/online.js');

const D = globalThis.SHICI_DATA;
const C = globalThis.SHICI_CORE;
const A = globalThis.SHICI_AUDIO;
const O = globalThis.SHICI_ONLINE;
const CR = globalThis.SHICI_CREDITS || {};

check('data.js 加载', !!D && Array.isArray(D.entries));
check('core.js 加载', !!C && typeof C.validate === 'function');
check('audio.js 加载', !!A && typeof A.createEngine === 'function');
check('online.js 加载', !!O && typeof O.search === 'function');
check('sources.js 加载', Object.keys(CR).length >= 19, Object.keys(CR).length);

/* ------------------------------------------------------------------ *
 * 2. 数据完整性
 * ------------------------------------------------------------------ */
const problems = C.validate(D);
check('数据体检无问题', problems.length === 0, problems.slice(0, 4).join(' / '));

check('19 位诗人词人', D.entries.length === 19, D.entries.length);
check('9 卷', D.chapters.length === 9, D.chapters.length);
check('卷号连续 1..9', D.chapters.every((c, i) => c.no === i + 1));
check('每卷都有作品', C.groupByChapter(D.entries, D.chapters).length === 9);
check('id 唯一', new Set(D.entries.map((e) => e.id)).size === 19);
check('名句至少一句', D.entries.every((e) => e.work.famous.length >= 1));
check('注释 3–8 条', D.entries.every((e) => e.work.notes.length >= 3 && e.work.notes.length <= 8));
check('读法两段', D.entries.every((e) => e.work.read.length === 2));
check('白话串讲至少 40 字', D.entries.every((e) => e.work.plain.length >= 40));
check('题眼都在原文里', D.entries.every((e) => e.work.lines.join('').indexOf(e.keyLine) >= 0));
check('体裁只有四种', D.entries.every((e) => C.KINDS.indexOf(e.kind) >= 0));

const kinds = C.countByKind(D.entries);
check('诗 10 / 词 7 / 曲 1 / 楚辞 1', kinds.诗 === 10 && kinds.词 === 7 && kinds.曲 === 1 && kinds.楚辞 === 1, JSON.stringify(kinds));

const st = C.stats(D);
check('统计：19 位 / 9 卷 / 19 首', st.poets === 19 && st.chapters === 9 && st.works === 19);
check('跨度 = 2181 年（前 340 → 1841）', st.span === 2181, st.span);
check('yearLabel：前 340', C.yearLabel(-340) === '前 340', C.yearLabel(-340));

const groups = C.groupByChapter(D.entries, D.chapters);
check('分卷人数 = 1,1,1,6,1,5,1,1,2', groups.map((g) => g.entries.length).join(',') === '1,1,1,6,1,5,1,1,2', groups.map((g) => g.entries.length).join(','));
check('诗河节点都能对上诗人', (D.river || []).every((r) => D.entries.some((e) => e.name === r.name)), (D.river || []).filter((r) => !D.entries.some((e) => e.name === r.name)).map((r) => r.name).join(','));
check('诗河节点 19 个', (D.river || []).length === 19, (D.river || []).length);
check('first 卷是屈原', groups[0].entries[0].id === 'quyuan', groups[0].entries[0].id);
check('唐卷按生年排（王维在李白前）', groups[3].entries.map((e) => e.id).slice(0, 3).join(',') === 'wangwei,libai,dufu');

// 关键原文抽查（防止手滑改错）
function hasLine(id, line) {
  const e = D.entries.filter((x) => x.id === id)[0];
  return !!e && e.work.lines.some((l) => l === line);
}
check('《声声慢》开头十四个叠字', hasLine('liqingzhao', '寻寻觅觅，冷冷清清，凄凄惨惨戚戚。'));
check('《念奴娇》第一句', hasLine('sushi', '大江东去，浪淘尽，千古风流人物。'));
check('《天净沙》断肠人在天涯', hasLine('mazhiyuan', '断肠人在天涯。'));
check('《示儿》家祭无忘告乃翁', hasLine('luyou', '王师北定中原日，家祭无忘告乃翁。'));
check('《己亥杂诗》落红', hasLine('gongzizhen', '落红不是无情物，化作春泥更护花。'));
check('明代在元与清之间', D.chapters.map((c) => c.id).indexOf('ming') === D.chapters.map((c) => c.id).indexOf('yuan') + 1, D.chapters.map((c) => c.id).join(','));
check('清卷顺延为卷九', D.chapters.filter((c) => c.id === 'qing')[0].no === 9);
check('《临江仙》开篇', hasLine('yangshen', '滚滚长江东逝水，浪花淘尽英雄。'));
check('《临江仙》结句', hasLine('yangshen', '古今多少事，都付笑谈中。'));
check('杨慎条目完整', ['yangshen'].every((id) => {
  const e = D.entries.filter((x) => x.id === id)[0];
  return !!e && e.work.lines.filter(Boolean).length === 6 && e.work.notes.length >= 6 && e.kind === '词';
}));

/* ------------------------------------------------------------------ *
 * 3. 图片与署名
 * ------------------------------------------------------------------ */
const imgs = D.entries.map((e) => e.image);
check('19 张配图路径唯一', new Set(imgs).size === 19);
check('配图文件都存在', imgs.every((p) => exists(p)), imgs.filter((p) => !exists(p)).join(','));
check('hero 图存在', exists('assets/images/hero.jpg'));
check('每条都有署名', D.entries.every((e) => !!CR[e.creditId || e.id]));
check('署名都有作者与许可', Object.keys(CR).every((k) => CR[k].author && CR[k].license));
check('许可只用 PD / CC0 / CC BY(-SA)', Object.keys(CR).every((k) => /^(public domain|pd|cc0|cc[- ]by)/i.test(CR[k].license)), Object.keys(CR).map((k) => CR[k].license).filter((l) => !/^(public domain|pd|cc0|cc[- ]by)/i.test(l)).join(','));
check('署名都有 Commons 原链', Object.keys(CR).every((k) => /^https:\/\/commons\.wikimedia\.org\//.test(CR[k].sourceUrl || '')));
check('没有 HTML 标签混进文案', D.entries.every((e) => !/[<>]/.test(JSON.stringify(e))));
check('文字里没有未转义的脚本', !/<\/script/i.test(fs.readFileSync(path.join(ROOT, 'src/data.js'), 'utf8').replace('<\/script', '')));

/* ------------------------------------------------------------------ *
 * 4. 纯逻辑
 * ------------------------------------------------------------------ */
check('splitTitle：词牌 + 题面', JSON.stringify(C.splitTitle('虞美人 · 春花秋月何时了')) === JSON.stringify({ tune: '虞美人', title: '春花秋月何时了' }));
check('splitTitle：无词牌', C.splitTitle('离骚').tune === '' && C.splitTitle('离骚').title === '离骚');
check('escapeHtml 转义尖括号', C.escapeHtml('<b>"x"</b>') === '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
check('poemLineHtml 弱化标点', C.poemLineHtml('明月，松间。').indexOf('<i class="punct">，</i>') > 0);
check('neighbor 循环：第 18 位的下一位是第 1 位', C.neighbor(D.entries, 'gongzizhen', 1).id === 'quyuan');
check('neighbor 循环：第 1 位的上一位是第 18 位', C.neighbor(D.entries, 'quyuan', -1).id === 'gongzizhen');

check('筛选「词」= 7', C.filterEntries(D.entries, { kind: '词' }).length === 7);
check('筛选「诗」= 10', C.filterEntries(D.entries, { kind: '诗' }).length === 10);
check('筛选「曲」= 1', C.filterEntries(D.entries, { kind: '曲' }).length === 1);
check('筛选「楚辞」= 1', C.filterEntries(D.entries, { kind: '楚辞' }).length === 1);
check('筛选「全部」= 19', C.filterEntries(D.entries, {}).length === 19);
check('搜索「苏轼」命中 1 位', C.filterEntries(D.entries, { q: '苏轼' }).length === 1, C.filterEntries(D.entries, { q: '苏轼' }).map((e) => e.name).join(','));
check('搜索「明月」命中王维', C.filterEntries(D.entries, { q: '明月' }).map((e) => e.id).join(',') === 'wangwei', C.filterEntries(D.entries, { q: '明月' }).map((e) => e.name).join(','));
check('搜索「月」跨作者命中 ≥ 5', C.filterEntries(D.entries, { q: '月' }).length >= 5, C.filterEntries(D.entries, { q: '月' }).length);
check('搜索英文 li bai 命中', C.filterEntries(D.entries, { q: 'li bai' }).length === 1);
check('筛选 + 搜索叠加', C.filterEntries(D.entries, { kind: '词', q: '初见' }).map((e) => e.id).join(',') === 'nalanxingde');

// 体检能抓错
const broken = JSON.parse(JSON.stringify(D));
broken.entries[0].keyLine = '这句不在原文里';
const bad = C.validate(broken);
check('validate 能抓出「题眼不在原文」', bad.some((p) => p.indexOf('keyLine 不在原文中') >= 0), bad.join(' / '));
const broken2 = JSON.parse(JSON.stringify(D));
broken2.entries[1].chapter = 'nope';
check('validate 能抓出「章节不存在」', C.validate(broken2).some((p) => p.indexOf('章节不存在') >= 0));

/* ------------------------------------------------------------------ *
 * 5. 提问与检索解析
 * ------------------------------------------------------------------ */
const prompt = C.buildAskPrompt(D.entries[12], '为什么开头要用叠字？', D.meta);
check('提问带诗人', prompt.indexOf('李清照') >= 0);
check('提问带原文', prompt.indexOf('寻寻觅觅，冷冷清清') >= 0);
check('提问带背景', prompt.indexOf('诗河词海') >= 0 && prompt.indexOf('前 340') >= 0);
check('提问带用户问题', prompt.indexOf('为什么开头要用叠字？') >= 0);
check('normalizeQuery 截断到 300', C.normalizeQuery('字'.repeat(400)).length === 300);
check('validateQuestion 空问题报错', C.validateQuestion('  ').length > 0);
check('validateQuestion 正常通过', C.validateQuestion('这首诗好在哪里？') === '');

const sample = '3 result(s) for: 声声慢 叠字\n\n[1] 声声慢 - 百度百科\n    url: https://baike.baidu.com/item/声声慢\n    score: 0.92\n    summary: 李清照词作。\n\n[2] 词学通论\n    url: https://example.org/cidianshi\n    score: 0.71\n    authority: 3\n    summary: 叠字用法。';
const parsed = C.parseSearchOutput(sample);
check('parseSearchOutput 解析两条', parsed.length === 2, parsed.length);
check('parseSearchOutput 标题与 URL', parsed[0].title === '声声慢 - 百度百科' && parsed[0].url.indexOf('baike.baidu.com') > 0);
const srcs = C.mergeSources(parsed, C.extractUrls('见 https://baike.baidu.com/item/声声慢 与 https://zh.wikipedia.org/wiki/声声慢'));
check('mergeSources 去重', srcs.length === 3, srcs.length);
check('extractUrls 去尾标点', C.extractUrls('见 https://a.example/x.')[0].url === 'https://a.example/x');
check('parseSources 跳过失败调用', C.parseSources([{ ok: false, output: sample }]).length === 0);

check('renderAnswer 转义脚本', C.renderAnswer('<script>alert(1)</script>').indexOf('<script') < 0);
check('renderAnswer 粗体', C.renderAnswer('**结论**').indexOf('<strong>结论</strong>') > 0);
check('renderAnswer 有序列表', C.renderAnswer('1. 甲\n2. 乙').indexOf('<ol><li>甲</li><li>乙</li></ol>') === 0);

check('normalizeBase 补协议', O.normalizeBase('localhost:8383/') === 'http://localhost:8383');
check('chatUrl 正确', O.chatUrl('http://127.0.0.1:8383/') === 'http://127.0.0.1:8383/api/llm/chat');
check('errorText 有中文提示', O.errorText('offline').indexOf('tea_a2') > 0);
check('startHint 带 serve.mjs', O.startHint('http://localhost:8383').indexOf('shici-river/tools/serve.mjs') > 0);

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
if (exists('shici-river.html')) {
  const size = fs.statSync(path.join(ROOT, 'shici-river.html')).size;
  check('单文件版 > 1MB（图片已内联）', size > 1024 * 1024, size);
}

console.log('\n' + (fail ? '✗ ' : '✓ ') + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
