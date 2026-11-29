# 📜 诗河词海 · Rivers of Verse

> 从屈原到龚自珍：**19 位诗人词人、19 首代表作**，按时代串成一条两千年的河。
> 每首都有原文、词语注释、白话串讲、两段读法与名句，配一幅 Wikimedia Commons 古画；零构建、双击即看。

`shici-river/` · 原生 JS（`file://` 可直开） · 无框架、无 CDN、无字体文件 · 配图为公有领域 / CC0

---

## 打开方式

```bash
# 1) 最省事：双击 index.html（file:// 直开，功能完整）
# 2) 想让「问 AI」更稳（避开 file:// 的 CORS）：起一个本地静态服务器
node shici-river/tools/serve.mjs          # → http://127.0.0.1:5181/
node shici-river/tools/serve.mjs --open

# 3) 打包成单文件（图片全部内联，约 14 MB）
node shici-river/tools/build-single.mjs   # → shici-river/shici-river.html
```

根目录 `npm run dev`（Vite，5173）也能访问 `shici-river/index.html`，与本项目无关。

---

## 它是什么

一条按时代排列的长卷，而不是文学史教材。九卷、十九人、十九首：

| 卷 | 时代 | 人 | 代表作 |
|---|---|---|---|
| 一 | 先秦 · 楚辞 | 屈原 | 离骚（节选） |
| 二 | 汉魏 · 风骨 | 曹操 | 观沧海 |
| 三 | 东晋 · 田园 | 陶渊明 | 饮酒 · 其五 |
| 四 | 唐 · 诗国 | 王维 · 李白 · 杜甫 · 白居易 · 杜牧 · 李商隐 | 山居秋暝 · 将进酒 · 登高 · 琵琶行（节选）· 泊秦淮 · 锦瑟 |
| 五 | 五代 · 南唐 | 李煜 | 虞美人 · 春花秋月何时了 |
| 六 | 两宋 · 词峰 | 柳永 · 苏轼 · 李清照 · 陆游 · 辛弃疾 | 雨霖铃 · 念奴娇 · 赤壁怀古 · 声声慢 · 示儿 · 永遇乐 · 京口北固亭怀古 |
| 七 | 元 · 曲 | 马致远 | 天净沙 · 秋思 |
| 八 | 明 · 词与说部 | 杨慎 | 临江仙 · 滚滚长江东逝水 |
| 九 | 清 · 词与诗 | 纳兰性德 · 龚自珍 | 木兰花 · 拟古决绝词柬友 · 己亥杂诗 · 其五 |

每位诗人占一条「三栏」：左边是朝代 / 生卒 / 称誉 / 第几位，中间是古画 + 题眼 + 图注署名，右边是：

1. **生平**两段（不是百科全文，只留与作品有关的处境）；
2. **诗笺**：原文 + 词牌 / 体裁 + 朱印；
3. **词语注释**（可展开，3–8 条，只解决读不懂的字）；
4. **白话串讲**（一段，尽量贴着原句走）；
5. **怎么读**（两段：讲结构、讲一句为什么好）；
6. **名句**、标签、生卒 / 朝代 / 体裁 / 篇目；
7. **问 AI**：带上原文、背景与已注词语去问本机 `tea_a2`。

---

## 交互

- **筛选**：顶部吸顶条按「楚辞 / 诗 / 词 / 曲」过滤，数字由数据实时统计；再往下是关键词搜索（诗人、作品、诗句、名句、标签都能搜）。
- **时代导航**：滚动时高亮当前卷；点八卷卡片或「诗河」节点直接跳到对应条目。
- **灯箱**：点插画放大，滚轮 / 双击缩放，放大后可拖动，`←` `→` 换人，`Esc` 关闭；长卷在这里能看到全幅。
- **背景声**：右下角「琴」是 Web Audio 实时合成的五声音阶拨弦 + 很轻的风声与混响，**没有音频文件**，也不是古曲复原；切后台自动压低。
- **深色模式**：跟随系统；宣纸 / 墨 / 朱砂 / 黛青整套色板都有暗色值。
- **移动端**：单列、图片 16:10 或 4:5、筛选条吸顶、AI 抽屉全屏。
- **无障碍**：跳转链接、`aria-pressed` / `aria-current`、图片 alt、灯箱键盘操作、`prefers-reduced-motion` 降级、打印样式。

---

## 目录

```
shici-river/
├── index.html                  # 页面骨架（无内联逻辑）
├── src/
│   ├── data.js                 # 18 位诗人 + 8 卷 + 18 首作品的全部文字
│   ├── core.js                 # 纯逻辑：体检 / 分组 / 筛选 / 提问 / 检索解析 / 回答渲染
│   ├── app.js                  # 渲染、筛选、灯箱、AI 抽屉、声音、滚动
│   ├── audio.js                # Web Audio 实时合成（无音频文件）
│   ├── online.js               # 本机 tea_a2：/api/health + /api/llm/chat
│   └── styles.css              # 宣纸 / 墨 / 朱砂 / 黛青；响应式 + 深色 + 打印
├── assets/images/              # 20 张图（19 配图 + 1 首屏山水）+ sources.js 署名
├── tools/
│   ├── fetch-images.mjs        # 从 Wikimedia Commons 抓图并写 sources.js
│   ├── selftest.mjs            # 离线自检（数据 / 逻辑 / 署名 / 声音降级）
│   ├── verify.mjs              # 无头浏览器端到端 + 截图
│   ├── verify-single.mjs       # 单文件版（file://）自检
│   ├── build-single.mjs        # 单文件构建
│   └── serve.mjs               # 本地静态服务器（5181）
└── README.md
```

---

## 内容与体例

- **生卒年**：能确考写确年；只存疑的写「约」（李商隐、柳永、马致远、李清照卒年等）。
- **系年**：作品按通行说法标注写作背景；有异说的（如《锦瑟》主题、《雨霖铃》本事）在注释或读法里写明「一说」。
- **原文**：以通行本为准；长篇只取节选，《离骚》与《琵琶行》在标题与说明里都标了「节选」。
- **注释**：只注会影响理解的词（如「见」读 xiàn、「将进酒」的 qiāng），不做逐字翻译。
- **读法**：每首两段，一段讲结构 / 手法，一段讲一句为什么能流传；允许有观点，但不把传说当史实。

数据全部在 `src/data.js`，改文案不用碰渲染代码；`selftest` 会检查 id 唯一、章节存在、题眼必须能在原文里找到、注释 / 读法 / 名句不缺。

---

## 配图

- 全部来自 [Wikimedia Commons](https://commons.wikimedia.org/)，以 **Public domain** 为主，另有 **CC0**；`assets/images/sources.js` 里逐张记录作者、许可、原链与采集日期。
- 卡片里的图是「意境图」：古画与诗未必同时同地，图注写明作者与画名，不假装是现场照片。
- 长卷（《潇湘图》《浔阳送别图》《千里江山图》）在卡片里只露一个局部，点开灯箱可看全幅。
- 意境图不一定是这个人的画像（如杨慎那首《临江仙》配的是马远《寒江独钓图》，写“白发渔樵江渚上”），图注会写明。
- 重新抓图 / 换图：

```bash
node --dns-result-order=ipv4first shici-river/tools/fetch-images.mjs --only libai,sushi
node --dns-result-order=ipv4first shici-river/tools/fetch-images.mjs --meta   # 只刷新署名
```

> 本机 Node 的 `fetch` 会先试 IPv6 导致超时，必须加 `--dns-result-order=ipv4first`（curl 不需要）。

---

## 问 AI（可选）

- 默认连本机 **`http://localhost:8383`** 的 `tea_a2`，provider / model 默认 `deepseek / deepseek-flash`（支持服务端联网检索）。
- 启动：`tea_agent --port 8383 --workspace <工作区目录>`；连不上时页面完全可用，只影响抽屉。
- 请求走 `POST /api/llm/chat`，`web_tools: true`；回答里会带检索来源链接，并标注「AI 生成 · 未经审核」。
- 抽屉里可以改地址 / provider / model，存在 `localStorage`（`shici.ai.settings`）。

---

## 自检与验证

```bash
node shici-river/tools/selftest.mjs          # 95 项：数据 / 署名 / 纯逻辑 / 提问 / 解析 / 声音降级
node shici-river/tools/verify.mjs            # 59 项：真实浏览器渲染、筛选、灯箱、AI 降级、移动端、深色
node shici-river/tools/verify.mjs --online   # 额外跑一次真实 tea_a2 问答
node shici-river/tools/build-single.mjs && node shici-river/tools/verify-single.mjs   # 单文件版 8 项
```

- `selftest` 不启动浏览器；`verify` 用 `puppeteer-core` + 本机 Chrome / Edge（可用 `CHROME_PATH` 指定），截图写到 `tools/shots/`（不入库）。
- 已验证：19 张插图全部加载、筛选数字 19/10/7/1、搜索与空态、灯箱键盘、AI 离线降级、背景声开关、390px 无横向溢出、深色模式。

---

## 已知边界

- 19 位只是「代表作抽样」，不是「历代诗人排行榜」；同代只取一两位，避免变成人名辞典。
- 词牌 / 诗题的断句、个别异文（如「死去元知」与「原知」）取通行本，未做校勘记。
- 背景声是氛围合成，不是古琴演奏；页面上已明确说明，避免误当文物复原。
- 单文件版约 13 MB（图片内联），仓库里保留原图目录；不想入库可以删掉生成的 HTML 或加进 `.gitignore`。

---

## 许可

- 代码：与仓库其余项目一致，随仓库使用。
- 图片：各自许可（公有领域 / CC0），见 `assets/images/sources.js`；转载时请保留署名与原链。
- 文字（注释、串讲、读法）：本项目原创，引用原文属公有领域。
