/*
 * 核心逻辑自测（纯 node，不依赖浏览器）：
 *   node tea-select/tools/selftest.mjs
 * core.js 不碰 DOM 也不碰 browser API，用 new Function 加载后从 globalThis.TeaCore 取。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { readManifest, chromeManifest, validateManifest, missingFiles } from './manifest.mjs';
import { renderIcon, encodePng } from './make-icons.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const corePath = path.join(here, '..', 'src', 'core.js');
const src = fs.readFileSync(corePath, 'utf8');
vm.runInThisContext(src, { filename: corePath });
const Core = globalThis.TeaCore;

let passed = 0;
let failed = 0;

function ok(name, cond, extra) {
  if (cond) {
    passed++;
    console.log('  ✓ ' + name);
  } else {
    failed++;
    console.log('  ✗ ' + name + (extra ? '  → ' + extra : ''));
  }
}

function eq(name, actual, expected) {
  ok(name, actual === expected, 'got: ' + JSON.stringify(actual) + ' want: ' + JSON.stringify(expected));
}

console.log('\n[1] 语言判断');
eq('中文 → zh', Core.detectLanguage('今天天气不错。'), 'zh');
eq('英文 → en', Core.detectLanguage('The weather is nice today.'), 'en');
eq('中英混排（中文为主）→ zh', Core.detectLanguage('这是 hello 世界'), 'zh');
eq('中英混排（英文为主）→ en', Core.detectLanguage('the quick brown fox 跳跃'), 'en');
eq('空串 → unknown', Core.detectLanguage(''), 'unknown');

console.log('\n[2] 翻译方向与系统提示词');
eq('中文选区 → 英文', Core.translateTarget('今天天气不错。'), '英文');
eq('非中文选区 → 中文', Core.translateTarget('The weather is nice today.'), '中文');
eq(
  '中文选区提示词',
  Core.translateSystemPrompt('今天天气不错。'),
  '将下面内容翻译为英文，不思考'
);
eq(
  '英文选区提示词',
  Core.translateSystemPrompt('The weather is nice today.'),
  '将下面内容翻译为中文，不思考'
);

console.log('\n[3] 请求体构造');
const settings = Core.normalizeSettings({
  apiBase: 'http://localhost:8282/',
  provider: 'deepseek',
  model: 'deepseek-flash',
});

const tr = Core.buildChatBody('translate', '今天天气不错。', settings);
eq('翻译用默认 provider', tr.provider, 'deepseek');
eq('翻译用默认 model', tr.model, 'deepseek-flash');
eq('翻译系统提示词', tr.system, '将下面内容翻译为英文，不思考');
eq('翻译不思考', tr.reasoning_effort, 'none');
eq('翻译走 messages', tr.messages[0].role, 'user');
eq('翻译带上原文', tr.messages[0].content, '今天天气不错。');
eq('翻译不流式', tr.stream, false);

const trEn = Core.buildChatBody('translate', 'The weather is nice.', settings);
eq('英文选区 → 译成中文', trEn.system, '将下面内容翻译为中文，不思考');

const sum = Core.buildChatBody('summarize', '光合作用是……', settings);
ok('总结用思考', ['low', 'medium', 'high'].includes(sum.reasoning_effort), sum.reasoning_effort);
ok('总结有系统提示词', /总结/.test(sum.system), sum.system);

const overridden = Core.normalizeSettings({
  provider: 'deepseek',
  model: 'deepseek-flash',
  summarizeProvider: 'mimo',
  summarizeModel: 'mimo-v2.6-pro',
});
const sum2 = Core.buildChatBody('summarize', '随便一段文字', overridden);
eq('总结用覆盖的 provider', sum2.provider, 'mimo');
eq('总结用覆盖的 model', sum2.model, 'mimo-v2.6-pro');
eq('翻译不受覆盖影响', Core.buildChatBody('translate', '你好', overridden).provider, 'deepseek');

console.log('\n[4] 设置归一化');
const norm = Core.normalizeSettings({ provider: 42, minChars: '7', searchAiSummary: 'no' });
eq('数字 provider 转字符串', norm.provider, '42');
eq('字符串数字转 number', norm.minChars, 7);
eq('假值布尔保持 false', norm.searchAiSummary, false);
eq('缺省补齐 apiBase', norm.apiBase, 'http://localhost:8383');
eq('尾部斜杠去掉', Core.normalizeSettings({ apiBase: 'http://x:8282///' }).apiBase, 'http://x:8282');
eq('非法搜索引擎回落', Core.normalizeSettings({ searchEngine: 'nope' }).searchEngine, 'bing');
eq('非法思考强度回落', Core.normalizeSettings({ summarizeReasoning: 'nope' }).summarizeReasoning, 'medium');

console.log('\n[5] 搜索');
eq(
  'Bing 搜索地址',
  Core.buildSearchUrl('hello world', settings),
  'https://www.bing.com/search?q=hello%20world'
);
eq(
  '自定义模板',
  Core.buildSearchUrl('tea a2', Core.normalizeSettings({ searchEngine: 'custom', searchUrlTemplate: 'https://s.example/?wd={q}' })),
  'https://s.example/?wd=tea%20a2'
);

const bingHtml = [
  '<ol id="b_results">',
  '<li class="b_algo" data-id="1"><h2 class=""><a href="https://example.com/a">标题 A</a></h2>',
  '<div class="b_caption"><p>摘要 A 的内容</p></div></li>',
  '<li class="b_algo"><h2><a href="https://example.com/b">标题 B</a></h2><p>摘要 B</p></li>',
  '<li class="b_algo"><h2><a href="javascript:void(0)">广告</a></h2><p>广告文案</p></li>',
  '</ol>',
].join('\n');
const bing = Core.parseBingResults(bingHtml);
eq('Bing 结果条数（跳过广告）', bing.length, 2);
eq('Bing 第一条标题', bing[0].title, '标题 A');
eq('Bing 第一条地址', bing[0].url, 'https://example.com/a');
eq('Bing 第一条摘要', bing[0].snippet, '摘要 A 的内容');
eq('Bing 第二条标题', bing[1].title, '标题 B');

const ddgHtml =
  '<a rel="nofollow" class="result__a" href="https://example.org/x">DDG 标题</a>' +
  '<a class="result__snippet" href="https://example.org/x">DDG 摘要</a>';
const ddg = Core.parseDuckduckgoResults(ddgHtml);
eq('DuckDuckGo 结果条数', ddg.length, 1);
eq('DuckDuckGo 标题', ddg[0].title, 'DDG 标题');
eq('DuckDuckGo 摘要', ddg[0].snippet, 'DDG 摘要');

const fmt = Core.formatSearchResults([{ title: 'T', url: 'https://u', snippet: 'S' }]);
ok('搜索结果编号', fmt.indexOf('[1] T') === 0, fmt);
ok('搜索结果带地址', fmt.indexOf('https://u') >= 0, fmt);

const extSettings = Core.normalizeSettings({ searchMode: 'extension' });
const searchBody = Core.buildSearchBody('问题是什么', [{ title: 'T', url: 'https://u', snippet: 'S' }], extSettings);
ok('搜索带上问题', searchBody.messages[0].content.indexOf('问题是什么') >= 0);
ok('搜索带上材料', searchBody.messages[0].content.indexOf('https://u') >= 0);
ok('搜索系统提示词提到来源', /标注信息来源/.test(searchBody.system), searchBody.system);
ok(
  'api 模式用「先联网搜索」那套提示词',
  /先联网搜索/.test(Core.buildSearchBody('q', [], settings).system),
  Core.buildSearchBody('q', [], settings).system
);

const rssXml =
  '<rss><channel><item><title>茶馆（老舍创作的话剧）_百度百科</title>' +
  '<link>https://baike.baidu.com/item/x</link>' +
  '<description>《茶馆》是现代文学家老舍于1956年创作的话剧</description></item></channel></rss>';
const rss = Core.parseBingRss(rssXml);
eq('RSS 结果条数', rss.length, 1);
eq('RSS 标题', rss[0].title, '茶馆（老舍创作的话剧）_百度百科');
eq('RSS 地址', rss[0].url, 'https://baike.baidu.com/item/x');
ok('RSS 摘要', rss[0].snippet.indexOf('老舍') >= 0, rss[0].snippet);
eq('parseSearchResults 认得 RSS', Core.parseSearchResults(rssXml, 'bing').length, 1);
eq(
  'Bing 抓取地址带 format=rss',
  Core.buildSearchFetchUrl('茶馆', settings),
  'https://www.bing.com/search?q=%E8%8C%B6%E9%A6%86&format=rss'
);
eq('浏览器打开用普通搜索页', Core.buildSearchUrl('茶馆', settings), 'https://www.bing.com/search?q=%E8%8C%B6%E9%A6%86');

eq('非法搜索方式回落', Core.normalizeSettings({ searchMode: 'nope' }).searchMode, 'api');
eq('默认搜索方式是 api', Core.normalizeSettings({}).searchMode, 'api');
ok('auto 模式请求带 search 标记', Core.buildSearchBody('q', [], Core.normalizeSettings({})).search === true);
ok(
  'extension 模式不带 search 标记',
  Core.buildSearchBody('q', [], Core.normalizeSettings({ searchMode: 'extension' })).search === undefined
);
ok(
  'api 模式请求带 search 标记',
  Core.buildSearchBody('q', [], Core.normalizeSettings({ searchMode: 'api' })).search === true
);
ok(
  'api 模式不带搜索材料',
  Core.buildSearchBody('q', [{ title: 'T', url: 'https://u', snippet: 'S' }], Core.normalizeSettings({ searchMode: 'api' }))
    .messages[0].content.indexOf('https://u') < 0
);

eq('auto 不发送 reasoning_effort', Core.buildChatBody('translate', '你好', Core.normalizeSettings({ translateReasoning: 'auto' })).reasoning_effort, undefined);
eq('none 仍然发送', Core.buildChatBody('translate', '你好', settings).reasoning_effort, 'none');
ok('认得出思考强度报错', Core.isReasoningError('invalid params, model "MiniMax-M3.1-Flash" requires adaptive thinking; reasoning effort none is not allowed'));
ok('普通错误不误判', !Core.isReasoningError('HTTP 500 internal error'));

eq('none 降级到 minimal', Core.nextEffort('none', []), 'minimal');
eq('minimal 降级到 low', Core.nextEffort('minimal', []), 'low');
eq('low 降级到不指定', Core.nextEffort('low', []), 'omit');
eq('high 降级到 medium', Core.nextEffort('high', []), 'medium');
eq('试过的档位会跳过', Core.nextEffort('none', ['minimal']), 'low');
eq('阶梯走完返回 null', Core.nextEffort('none', ['minimal', 'low', 'omit']), null);

console.log('\n[6] 文本工具');
eq('实体解码', Core.decodeEntities('a&lt; b&#39;c&quot;d&nbsp;e'), "a< b'c\"d e");
eq('去标签', Core.stripTags('<b>粗体</b> <i>斜体</i>'), '粗体 斜体');
eq('超长截断', Core.clampText('abcdefghij', 4), 'abcd');


console.log('\n[7] 划图（区域选择）');
eq('两个点归一化成矩形', JSON.stringify(Core.normalizeRect({ x: 100, y: 20 }, { x: 40, y: 80 })), JSON.stringify({ x: 40, y: 20, w: 60, h: 60 }));
eq('同一个点得到零面积', Core.normalizeRect({ x: 5, y: 5 }, { x: 5, y: 5 }).w, 0);

const clamped = Core.clampRect({ x: -10, y: 10, w: 100, h: 50 }, 200, 200);
eq('越界的左边被裁掉', clamped.x, 0);
eq('越界的左边宽度跟着减', clamped.w, 90);
eq('右边界不出画', Core.clampRect({ x: 150, y: 0, w: 100, h: 10 }, 200, 200).w, 50);
eq('下边界不出画', Core.clampRect({ x: 0, y: 190, w: 10, h: 100 }, 200, 200).h, 10);

// Firefox 抓回来的图：视口宽高一致才算对得上
const scaleHi = Core.computeCaptureScale(1920, 1080, { w: 960, h: 540, cw: 945, ch: 540 }, 2);
eq('2 倍屏缩放 = 2', scaleHi.sx, 2);
const scaleLo = Core.computeCaptureScale(960, 540, { w: 960, h: 540, cw: 945, ch: 540 }, 1);
eq('1 倍屏缩放 = 1', scaleLo.sx, 1);
// 图里含滚动条（宽 960 高 540，但视口高 528）→ 只有 clientHeight 那组自洽
const scaleScroll = Core.computeCaptureScale(960, 528, { w: 960, h: 540, cw: 945, ch: 528 }, 1);
eq('含滚动条时按 clientHeight 换算', scaleScroll.sy, 1);
ok('缩放不会离谱', scaleScroll.sx > 0.9 && scaleScroll.sx < 1.1);

const px = Core.cropRectToPixels({ x: 100, y: 50, w: 200, h: 100 }, { sx: 2, sy: 2 }, 1920, 1080);
eq('选区换算成像素 x', px.x, 200);
eq('选区换算成像素 y', px.y, 100);
eq('选区换算成像素宽', px.w, 400);
eq('选区换算成像素高', px.h, 200);
const pxOut = Core.cropRectToPixels({ x: 900, y: 500, w: 300, h: 200 }, { sx: 2, sy: 2 }, 1920, 1080);
eq('超出图片的部分被裁掉', pxOut.w, 120);
eq('超出图片的下边被裁掉', pxOut.h, 80);

eq('小于上限不缩放', JSON.stringify(Core.fitSide(800, 600, 1600)), JSON.stringify({ w: 800, h: 600 }));
eq('超过上限等比缩小', JSON.stringify(Core.fitSide(3200, 1600, 1600)), JSON.stringify({ w: 1600, h: 800 }));

const du = Core.parseDataUrl('data:image/png;base64,AAAA');
eq('data URL 取出 mime', du.mime, 'image/png');
eq('data URL 取出 base64', du.base64, 'AAAA');
eq('认得是 base64', du.isBase64, true);

console.log('\n[8] 识图请求');
const visionSettings = Core.normalizeSettings({
  visionProvider: 'deepseek',
  visionModel: 'deepseek-flash',
  visionWorkspace: 'ws_test',
  visionPrompt: '这是什么？',
});
const vbody = Core.buildVisionBody({ settings: visionSettings, imageBase64: 'AAAA' });
eq('用识图的提供商', vbody.provider, 'deepseek');
eq('用识图的模型', vbody.model, 'deepseek-flash');
eq('用指定的工作区', vbody.workspace_id, 'ws_test');
eq('提示词从设置来', vbody.message, '这是什么？');
eq('图片作为附件传上去', vbody.images[0].data, 'AAAA');
eq('图片只有一张', vbody.images.length, 1);
eq('不传 session_id（每次识图是一次独立问答）', vbody.session_id, undefined);
ok('不给模型任何工具', Array.isArray(vbody.tools) && vbody.tools.length === 1);
ok('工具名不是真的工具', vbody.tools[0] === '__tea_select_no_tools__');
eq('异步提交，拿到回合句柄', vbody.async, true);
eq('识图默认不思考', vbody.reasoning_effort, 'none');
const vbody2 = Core.buildVisionBody({ settings: Core.normalizeSettings({ visionReasoning: 'auto' }), imageBase64: 'x' });
eq('auto 不发送思考强度', vbody2.reasoning_effort, undefined);
eq('留空用默认提供商', Core.buildVisionBody({ settings: Core.normalizeSettings({}), imageBase64: 'x' }).provider, 'deepseek');

eq('自动挑一个能写的工作区', Core.pickWorkspaceId({ workspaces: [{ id: 'ws_a', writable: false }, { id: 'ws_b', writable: true }] }), 'ws_b');
eq('没有能写的就退而求其次', Core.pickWorkspaceId({ workspaces: [{ id: 'ws_a', writable: false }] }), 'ws_a');
eq('空列表没有工作区', Core.pickWorkspaceId({ workspaces: [] }), '');
eq('识图任务在任务表里', Core.TASKS.vision.name, '识图');


console.log('\n[9] 弹框定位（拖动 / 贴边不出画）');
const VW = 1280;
const VH = 900;
const view = { w: VW, h: VH };
const closed = { w: 210, h: 36 };          // 只有横幅
const opened = { w: 380, h: 380 };         // 横幅 + 结果面板

// 贴着鼠标：整块放在锚点上方
const above = Core.anchorPosition({ x: 600, y: 500 }, closed, view);
eq('上方放得下 → 摆在锚点上方', above.below, false);
eq('整块底边离锚点 12px', above.top, 500 - 36 - 12);
eq('水平中心对准鼠标', above.left, 600);

// 视口顶部放不下 → 翻到下方
const below = Core.anchorPosition({ x: 600, y: 40 }, closed, view);
eq('上方放不下 → 摆在下方', below.below, true);
eq('摆在下方时顶边在锚点下 16px', below.top, 40 + 16);

// 贴着窗口右边滑、面板又宽 → 整块被拉回视口内，不会被切掉
const rightEdge = Core.anchorPosition({ x: VW - 10, y: 500 }, opened, view);
eq('右边缘：右边留 8px', rightEdge.left + opened.w / 2, VW - 8);
const leftEdge = Core.anchorPosition({ x: 4, y: 500 }, opened, view);
eq('左边缘：左边留 8px', leftEdge.left - opened.w / 2, 8);

// 面板比视口还宽 → 居中（左右各让一半）
const tinyView = { w: 320, h: 600 };
eq('弹框比视口宽 → 居中', Core.clampPosition({ left: 999, top: 10 }, opened, tinyView).left, 160);

// 整块比视口还高 → 顶到上边距，别往上跑出屏幕
eq('比视口高 → 顶边贴住上边距', Core.clampPosition({ left: 600, top: -200 }, opened, view).top, 8);

// 拖动只做钳制，位置基本按手走的
const dragged = Core.clampPosition({ left: 700, top: 300, below: false }, opened, view);
eq('拖动后位置跟手', dragged.left, 700);
eq('拖动后位置跟手（纵向）', dragged.top, 300);
eq('拖动保留 below 标记', dragged.below, false);
const dragOut = Core.clampPosition({ left: -500, top: -500 }, opened, view);
eq('拖出左上角 → 拉回视口', dragOut.left - opened.w / 2, 8);
eq('拖出左上角 → 顶边拉回视口', dragOut.top, 8);
const dragBottom = Core.clampPosition({ left: 700, top: 5000 }, opened, view);
eq('拖出下边 → 底边留在视口内', dragBottom.top + opened.h, VH - 8);

// 视口尺寸未知（0）时不乱来
eq(
  '视口宽高为 0 时原样返回',
  JSON.stringify(Core.clampPosition({ left: 42, top: 24 }, closed, { w: 0, h: 0 })),
  JSON.stringify({ left: 42, top: 24 })
);
ok('默认边距是 8px', Core.POPUP_MARGIN === 8, String(Core.POPUP_MARGIN));


// ────────────────────────── 浏览器适配层（Firefox / Chrome 各跑一遍）──────────────────────────

console.log('\n[9] 适配层：Chrome 的回调式 API');
const compatSrc = fs.readFileSync(path.join(here, '..', 'src', 'compat.js'), 'utf8');

function loadCompat(globals) {
  const sandbox = Object.assign({ console }, globals);
  vm.createContext(sandbox);
  vm.runInContext(compatSrc, sandbox, { filename: 'compat.js' });
  return sandbox.TeaExt;
}

function fakeChromeApi() {
  const store = {};
  const state = { lastError: null };
  const later = (fn) => setTimeout(fn, 0);
  const api = {
    calls: {},
    runtime: {
      id: 'fake-chrome',
      get lastError() {
        return state.lastError;
      },
      getURL: (p) => 'chrome-extension://fake/' + p,
      getPlatformInfo: (cb) => later(() => cb({ os: 'win' })),
      sendMessage: (msg, cb) =>
        later(() => {
          if (msg === 'no-receiver') {
            state.lastError = {
              message: 'Could not establish connection. Receiving end does not exist.',
            };
            cb(undefined);
            state.lastError = null;
          } else {
            cb({ ok: true, echo: msg });
          }
        }),
      onMessage: { addListener() {} },
      onConnect: { addListener() {} },
      onInstalled: { addListener() {} },
      connect: () => ({ name: 'tea-select-keepalive' }),
    },
    storage: {
      local: {
        get: (keys, cb) => later(() => cb({ [keys]: store[keys] })),
        set: (items, cb) =>
          later(() => {
            Object.assign(store, items);
            cb();
          }),
      },
      onChanged: { addListener() {} },
    },
    tabs: {
      // 新版 Chrome 不少 API 回调与 Promise 并行支持，两条路都得吃得下
      get: (id, cb) => {
        if (cb) later(() => cb({ id, windowId: 7, active: true }));
        return Promise.resolve({ id, windowId: 7, active: true });
      },
      update: (id, props, cb) => later(() => cb(Object.assign({ id }, props))),
      query: (info, cb) => later(() => cb([{ id: 1, windowId: 7, active: true }])),
      create: (props, cb) => later(() => cb(Object.assign({ id: 2 }, props))),
      sendMessage: (id, msg, cb) => later(() => cb({ ok: true, tabId: id })),
      captureVisibleTab: (...args) => {
        const cb = args[args.length - 1];
        api.calls.captureVisibleTab = args.slice(0, -1);
        later(() => cb('data:image/png;base64,AAAA'));
      },
      onActivated: { addListener() {} },
      onUpdated: { addListener() {} },
    },
    commands: { onCommand: { addListener() {} } },
    action: {},
  };
  return api;
}

const chromeApi = fakeChromeApi();
const cet = loadCompat({ chrome: chromeApi });
eq('认出这是 Chrome', cet.isChrome, true);
eq('不会误判成 Firefox', cet.isFirefox, false);
eq(
  'Chrome 的「当前标签页」查询用 lastFocusedWindow',
  JSON.stringify(cet.activeQuery()),
  JSON.stringify({ active: true, lastFocusedWindow: true })
);
await cet.storage.local.set({ settings: { minChars: 3 } });
eq('storage.set → get 往返', (await cet.storage.local.get('settings')).settings.minChars, 3);
eq('runtime.sendMessage 拿到回应', (await cet.runtime.sendMessage('ping')).echo, 'ping');
let chromeErr = '';
try {
  await cet.runtime.sendMessage('no-receiver');
} catch (e) {
  chromeErr = e.message;
}
ok('Chrome 的 lastError 变成 Promise 拒绝', /Receiving end does not exist/.test(chromeErr), chromeErr);
eq('回调式 API 也能等到结果（getPlatformInfo）', (await cet.runtime.getPlatformInfo()).os, 'win');
eq('同时返回 Promise 的 API 也认（tabs.get）', (await cet.tabs.get(5)).windowId, 7);
const capChrome = await cet.tabs.captureVisibleTab(7, { format: 'png' });
eq('captureVisibleTab 返回 data URL', capChrome.slice(0, 22), 'data:image/png;base64,');
eq(
  '有 windowId 时传 [id, options]',
  JSON.stringify(chromeApi.calls.captureVisibleTab),
  JSON.stringify([7, { format: 'png' }])
);
await cet.tabs.captureVisibleTab(null, { format: 'png' });
eq(
  '没有 windowId 时只传 options（避开可选参数位移）',
  JSON.stringify(chromeApi.calls.captureVisibleTab),
  JSON.stringify([{ format: 'png' }])
);

console.log('\n[10] 适配层：Firefox 的 Promise 式 API');

function fakeFirefoxApi() {
  const store = {};
  const api = {
    calls: {},
    runtime: {
      id: 'fake-firefox',
      getBrowserInfo: async () => ({ name: 'Firefox', version: '142.0' }),
      getURL: (p) => 'moz-extension://fake/' + p,
      getPlatformInfo: async () => ({ os: 'win' }),
      sendMessage: async (msg) => {
        if (msg === 'no-receiver') {
          throw new Error('Could not establish connection. Receiving end does not exist.');
        }
        return { ok: true, echo: msg };
      },
      onMessage: { addListener() {} },
      onConnect: { addListener() {} },
      onInstalled: { addListener() {} },
      connect: () => ({ name: 'tea-select-keepalive' }),
    },
    storage: {
      local: {
        get: async (keys) => ({ [keys]: store[keys] }),
        set: async (items) => {
          Object.assign(store, items);
        },
      },
      onChanged: { addListener() {} },
    },
    tabs: {
      get: async (id) => ({ id, windowId: 7, active: true }),
      update: async (id, props) => Object.assign({ id }, props),
      query: async () => [{ id: 1, windowId: 7, active: true }],
      create: async (props) => Object.assign({ id: 2 }, props),
      sendMessage: async (id) => ({ ok: true, tabId: id }),
      captureVisibleTab: (...args) => {
        api.calls.captureVisibleTab = args;
        return 'data:image/png;base64,AAAA';
      },
      onActivated: { addListener() {} },
      onUpdated: { addListener() {} },
    },
    commands: { onCommand: { addListener() {} } },
    action: {},
  };
  return api;
}

const ffApi = fakeFirefoxApi();
const fet = loadCompat({ browser: ffApi });
eq('认出这是 Firefox', fet.isFirefox, true);
eq('不会误判成 Chrome', fet.isChrome, false);
eq(
  'Firefox 的「当前标签页」查询用 currentWindow',
  JSON.stringify(fet.activeQuery()),
  JSON.stringify({ active: true, currentWindow: true })
);
await fet.storage.local.set({ settings: { minChars: 4 } });
eq('storage.set → get 往返', (await fet.storage.local.get('settings')).settings.minChars, 4);
eq('runtime.sendMessage 拿到回应', (await fet.runtime.sendMessage('ping')).echo, 'ping');
let ffErr = '';
try {
  await fet.runtime.sendMessage('no-receiver');
} catch (e) {
  ffErr = e.message;
}
ok('Firefox 的拒绝原样抛出', /Receiving end/.test(ffErr), ffErr);
await fet.tabs.captureVisibleTab(7, { format: 'png' });
eq(
  'Firefox 的 captureVisibleTab 也传 [id, options]',
  JSON.stringify(ffApi.calls.captureVisibleTab),
  JSON.stringify([7, { format: 'png' }])
);

console.log('\n[10.5] 适配层：内容脚本里拿不到 tabs');

// Chrome / Firefox 的 Content Script 只给 runtime / storage 等一部分 API，没有 tabs。
// 这层要是直接摸 raw.tabs.onActivated，内容脚本会整段挂掉（实测就是这里炸的）。
const contentApi = fakeChromeApi();
delete contentApi.tabs;
const cct = loadCompat({ chrome: contentApi });
ok('内容脚本里 compat 仍能加载', !!cct && cct.isChrome === true);
eq('认得出「这里没有 tabs」', cct.tabs.hasTabs, false);
eq('没有 tabs 时事件挂 null（调用方都判空）', cct.tabs.onActivated, null);
let tabsErr = '';
try {
  await cct.tabs.get(1);
} catch (e) {
  tabsErr = e.message;
}
ok('没有 tabs 时调用会明确报错', /tabs API/.test(tabsErr), tabsErr);
await cct.storage.local.set({ settings: { minChars: 6 } });
eq('内容脚本里 storage 照常可用', (await cct.storage.local.get('settings')).settings.minChars, 6);
eq('内容脚本里 runtime.sendMessage 照常可用', (await cct.runtime.sendMessage('hi')).echo, 'hi');

let noApiError = '';
try {
  loadCompat({});
} catch (e) {
  noApiError = e.message;
}
ok('没有 browser / chrome 时明确报错', /browser|chrome/.test(noApiError), noApiError);

console.log('\n[11] manifest：一份源，两种产物');
const pkgRoot = path.join(here, '..');
const ffManifest = readManifest(pkgRoot);
const ffErrors = validateManifest(ffManifest, 'firefox');
ok('Firefox 版 manifest 自检通过', ffErrors.length === 0, ffErrors.join('；'));
const crManifest = chromeManifest(ffManifest);
const crErrors = validateManifest(crManifest, 'chrome');
ok('Chrome 版 manifest 自检通过', crErrors.length === 0, crErrors.join('；'));
eq('Chrome 版换成 service_worker', crManifest.background.service_worker, 'src/background.js');
eq('Chrome 版不再有 background.scripts', crManifest.background.scripts, undefined);
eq('Chrome 版去掉了 browser_specific_settings', crManifest.browser_specific_settings, undefined);
eq('两边版本号一致', crManifest.version, ffManifest.version);
ok(
  'Chrome 版图标换成 PNG（Chrome 不认 SVG）',
  Object.values(crManifest.icons).every((p) => /\.png$/.test(p)),
  JSON.stringify(crManifest.icons)
);
ok(
  'Chrome 版的 action 图标也是 PNG',
  Object.values(crManifest.action.default_icon).every((p) => /\.png$/.test(p)),
  JSON.stringify(crManifest.action.default_icon)
);
ok(
  'Firefox 版图标仍是 SVG',
  Object.values(ffManifest.icons).every((p) => /\.svg$/.test(p)),
  JSON.stringify(ffManifest.icons)
);
eq(
  'Firefox 版后台脚本顺序 core → compat → background',
  JSON.stringify(ffManifest.background.scripts),
  JSON.stringify(['src/core.js', 'src/compat.js', 'src/background.js'])
);
const ffMissing = missingFiles(ffManifest, pkgRoot);
ok('Firefox 版 manifest 引用的文件都在', ffMissing.length === 0, ffMissing.join(', '));

console.log('\n[12] 三个脚本只认适配层');
for (const rel of ['src/background.js', 'src/content.js', 'src/options.js']) {
  const body = fs.readFileSync(path.join(pkgRoot, rel), 'utf8');
  ok(rel + ' 用 globalThis.TeaExt', /globalThis\.TeaExt/.test(body));
  ok(
    rel + ' 不再直接摸 browser / chrome',
    !/globalThis\.(browser|chrome)\b/.test(body),
    '仍有 globalThis.browser / chrome'
  );
}
const optionsHtml = fs.readFileSync(path.join(pkgRoot, 'src', 'options.html'), 'utf8');
ok(
  'options.html 按 core → compat → options 的顺序加载',
  optionsHtml.indexOf('core.js') >= 0 &&
    optionsHtml.indexOf('compat.js') >= 0 &&
    optionsHtml.indexOf('core.js') < optionsHtml.indexOf('compat.js') &&
    optionsHtml.indexOf('compat.js') < optionsHtml.indexOf('options.js')
);

console.log('\n[13] Chrome 的 PNG 图标生成器');
const png16 = encodePng(16, renderIcon(16));
eq('PNG 魔数正确', png16.slice(0, 4).toString('hex'), '89504e47');
eq('16px 图标的 IHDR 宽度', png16.readUInt32BE(16), 16);
const png128 = encodePng(128, renderIcon(128));
eq('128px 图标的 IHDR 宽度', png128.readUInt32BE(16), 128);
eq('PNG 以 IEND 收尾', png128.slice(-8, -4).toString('latin1'), 'IEND');
const iconBuf = renderIcon(64);
const alphaAt = (x, y) => iconBuf[(y * 64 + x) * 4 + 3];
eq('图标圆角外的左上角是透明的', alphaAt(0, 0), 0);
ok('图标中心不透明', alphaAt(32, 32) > 250, String(alphaAt(32, 32)));
ok(
  '图标中心是蓝紫色渐变（不是白）',
  iconBuf[(32 * 64 + 32) * 4] < 200 && iconBuf[(32 * 64 + 32) * 4 + 2] > 200,
  JSON.stringify(Array.from(iconBuf.slice((32 * 64 + 32) * 4, (32 * 64 + 32) * 4 + 4)))
);

console.log('\n结果：' + passed + ' 通过，' + failed + ' 失败');
process.exit(failed ? 1 : 0);
