/**
 * 书画长河 —— 纯逻辑（不碰 DOM / fetch）
 *
 * 浏览器：<script> 引入后挂到 window.SHUHUA_CORE
 * Node  ：tools/selftest.mjs 用 vm 加载
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SHUHUA_CORE = api;
})(typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  /* 体裁：按画面/门类分 */
  const KINDS = ['山水', '人物', '花鸟', '书法', '碑帖', '造像'];
  const MAX_QUERY = 300;

  /* ------------------------------------------------------------------ *
   * 数据整形与体检
   * ------------------------------------------------------------------ */

  function byId(entries, id) {
    const list = Array.isArray(entries) ? entries : [];
    for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function indexOfId(entries, id) {
    const list = Array.isArray(entries) ? entries : [];
    for (let i = 0; i < list.length; i++) if (list[i].id === id) return i;
    return -1;
  }

  function neighbor(entries, id, delta) {
    const list = Array.isArray(entries) ? entries : [];
    if (!list.length) return null;
    let i = indexOfId(list, id);
    if (i < 0) i = 0;
    return list[(i + (delta || 0) + list.length) % list.length];
  }

  /** 数据体检：返回问题列表（空数组 = 没问题） */
  function validate(data) {
    const problems = [];
    const d = data || {};
    const list = Array.isArray(d.entries) ? d.entries : [];
    const chapters = Array.isArray(d.chapters) ? d.chapters : [];
    if (!list.length) problems.push('entries 为空');
    if (!chapters.length) problems.push('chapters 为空');
    if (!d.meta || !d.meta.title) problems.push('缺 meta.title');

    const ids = Object.create(null);
    const chapterIds = Object.create(null);
    chapters.forEach(function (c) {
      if (!c.id) problems.push('章节缺 id');
      else if (chapterIds[c.id]) problems.push('章节 id 重复：' + c.id);
      else chapterIds[c.id] = true;
      if (!c.name) problems.push('章节 ' + c.id + ' 缺 name');
      if (!c.blurb) problems.push('章节 ' + c.id + ' 缺 blurb');
    });

    list.forEach(function (e, i) {
      const where = '#' + (i + 1) + (e && e.id ? '(' + e.id + ')' : '');
      if (!e || typeof e !== 'object') { problems.push(where + ' 不是对象'); return; }
      ['id', 'title', 'artist', 'artistYears', 'year', 'dynasty', 'chapter', 'kind', 'genre', 'tagline', 'keyLine', 'image', 'creditId', 'imageCaption'].forEach(function (k) {
        if (!e[k]) problems.push(where + ' 缺 ' + k);
      });
      if (e.id) {
        if (ids[e.id]) problems.push(where + ' id 重复：' + e.id);
        else ids[e.id] = true;
      }
      if (e.chapter && !chapterIds[e.chapter]) problems.push(where + ' 章节不存在：' + e.chapter);
      if (e.kind && KINDS.indexOf(e.kind) < 0) problems.push(where + ' 门类不认识：' + e.kind);
      if (!Array.isArray(e.bio) || e.bio.length < 1) problems.push(where + ' 缺 bio');
      const w = e.work;
      if (!w || typeof w !== 'object') { problems.push(where + ' 缺 work'); return; }
      ['title', 'sub', 'readLabel', 'note', 'plain'].forEach(function (k) {
        if (!w[k]) problems.push(where + ' work 缺 ' + k);
      });
      if (!Array.isArray(w.lines) || w.lines.filter(Boolean).length < 2) problems.push(where + ' 释读/原文太短');
      if (!Array.isArray(w.notes) || w.notes.length < 3) problems.push(where + ' 注释少于 3 条');
      if (!Array.isArray(w.read) || w.read.length < 2) problems.push(where + ' 读法少于 2 段');
      if (!Array.isArray(w.famous) || !w.famous.length) problems.push(where + ' 缺名句');
      if (!Array.isArray(w.tags) || !w.tags.length) problems.push(where + ' 缺 tags');
      // 题眼必须能在释读/原文里找到，避免「引文对不上」
      if (e.keyLine && Array.isArray(w.lines)) {
        const joined = w.lines.join('');
        if (joined.indexOf(e.keyLine) < 0) problems.push(where + ' keyLine 不在释读里：' + e.keyLine);
      }
    });

    const nos = chapters.map(function (c) { return c.no; });
    for (let i = 1; i < nos.length; i++) {
      if (!(nos[i] > nos[i - 1])) problems.push('章节 no 未按顺序递增：' + chapters[i].id);
    }
    return problems;
  }

  /** 按章节分组：返回 [{chapter, entries}]，只保留有作品的章节 */
  function groupByChapter(entries, chapters) {
    const list = Array.isArray(entries) ? entries : [];
    return (Array.isArray(chapters) ? chapters : []).map(function (c) {
      return {
        chapter: c,
        entries: list.filter(function (e) { return e.chapter === c.id; }),
      };
    }).filter(function (g) { return g.entries.length > 0; });
  }

  /** 门类统计：{ 全部, 山水, 人物, ... } */
  function countByKind(entries) {
    const list = Array.isArray(entries) ? entries : [];
    const out = { 全部: list.length };
    KINDS.forEach(function (k) {
      out[k] = list.filter(function (e) { return e.kind === k; }).length;
    });
    return out;
  }

  /** 过滤：kind = '全部' 或具体门类；q 为关键词（作品 / 作者 / 形制 / 名句 / 标签） */
  function filterEntries(entries, opts) {
    const o = opts || {};
    const kind = o.kind || '全部';
    const q = String(o.q == null ? '' : o.q).trim().toLowerCase();
    return (Array.isArray(entries) ? entries : []).filter(function (e) {
      if (kind !== '全部' && e.kind !== kind) return false;
      if (!q) return true;
      const hay = [e.title, e.artist, e.artistEn, e.dynasty, e.year, e.artistYears, e.alias, e.honor,
        e.tagline, e.genre, e.kind,
        e.work && e.work.title, e.work && e.work.sub, e.keyLine,
        (e.work && e.work.famous || []).join(' '),
        (e.work && e.work.tags || []).join(' '),
        (e.work && e.work.lines || []).join(' '),
      ].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function stats(data) {
    const d = data || {};
    const list = Array.isArray(d.entries) ? d.entries : [];
    const chapters = Array.isArray(d.chapters) ? d.chapters : [];
    const start = d.meta && typeof d.meta.start === 'number' ? d.meta.start : -300;
    const end = d.meta && typeof d.meta.end === 'number' ? d.meta.end : 1755;
    return {
      works: list.length,
      chapters: chapters.length,
      artists: list.filter(function (e) { return e.artist; }).length,
      span: end - start,
      kinds: countByKind(list),
    };
  }

  /** -300 → 前 300 */
  function yearLabel(y) {
    const n = Number(y);
    if (!isFinite(n)) return String(y == null ? '' : y);
    return n < 0 ? '前 ' + Math.abs(n) : String(n);
  }

  /* ------------------------------------------------------------------ *
   * 文本
   * ------------------------------------------------------------------ */

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** 把释读/原文里的标点包一层，便于排版时弱化 */
  function lineHtml(line) {
    const safe = escapeHtml(line);
    return safe.replace(/([，。、；：？！“”‘’《》（）—…·「」])/g, '<i class="punct">$1</i>');
  }

  /** 作品名与副题拆开：返回 { title, sub } */
  function splitTitle(title) {
    const t = String(title || '');
    const m = t.match(/^(.+?)\s*[·・]\s*(.+)$/);
    if (m) return { title: m[1].trim(), sub: m[2].trim() };
    return { title: t, sub: '' };
  }

  const LICENSE_CN = {
    'Public domain': '公有领域',
    'PD': '公有领域',
    'CC0': 'CC0',
  };

  function cleanAuthor(a) {
    let s = String(a == null ? '' : a).trim();
    if (!s) return '佚名';
    s = s.replace(/^Creator:\s*/i, '');
    s = s.replace(/Unknown author(\s*Unknown author)*/gi, '佚名');
    s = s.replace(/^Unknown$/i, '佚名');
    return s.trim() || '佚名';
  }

  /**
   * 图注下方的一行小字：许可 + 来源。
   * 作者与作品名放在中文图注里（caption），完整署名见 assets/images/sources.js。
   */
  function creditText(credit) {
    if (!credit) return '图片来源：Wikimedia Commons';
    const parts = [];
    if (credit.license) parts.push(LICENSE_CN[credit.license] || credit.license);
    parts.push('Wikimedia Commons');
    return parts.join(' · ');
  }

  /* ------------------------------------------------------------------ *
   * 提问
   * ------------------------------------------------------------------ */

  function buildAskPrompt(entry, question, meta) {
    const q = String(question == null ? '' : question).trim().slice(0, MAX_QUERY);
    const m = meta || {};
    const lines = [
      '你是一位严谨的中国书画史普及作者。请用中文回答，先给结论，再给依据；',
      '涉及年代、尺寸、作者归属、收藏地与异说时要说明「通行说法」与「存疑」，不要编造画作、题跋或史料。',
      '',
    ];
    if (entry) {
      lines.push('【作品】' + entry.title + '（' + entry.year + '，' + entry.dynasty + '）');
      if (entry.artist) lines.push('【作者】' + entry.artist + '（' + entry.artistYears + '）');
      if (entry.genre) lines.push('【形制】' + entry.genre);
      if (entry.work) {
        lines.push('【著录】' + entry.work.sub);
        lines.push('【释读 / 原文】');
        (entry.work.lines || []).forEach(function (l) { if (l) lines.push(l); });
        lines.push('【背景】' + entry.work.note);
        if (entry.work.notes && entry.work.notes.length) {
          lines.push('【已注词语】' + entry.work.notes.map(function (n) { return n.term; }).join('、'));
        }
      }
    }
    if (m.title) lines.push('【背景】' + m.title + '：从' + yearLabel(m.start) + '到' + yearLabel(m.end) + '的历代书画长卷。');
    lines.push('', '【用户问题】' + (q || '这件作品好在哪里？'));
    lines.push('', '回答控制在 500 字以内，可分点；如引用了来源，请给出可核查的出处。');
    return lines.join('\n');
  }

  function normalizeQuery(q) {
    let s = String(q == null ? '' : q).replace(/\s+/g, ' ').trim();
    if (s.length > MAX_QUERY) s = s.slice(0, MAX_QUERY);
    return s;
  }

  function validateQuestion(text) {
    const q = String(text == null ? '' : text).trim();
    if (!q) return '请先写一个问题';
    if (q.length > MAX_QUERY) return '问题太长（最多 ' + MAX_QUERY + ' 字）';
    return '';
  }

  /* ------------------------------------------------------------------ *
   * 检索结果解析（tea_a2 的 web_tool_calls 输出格式）
   * ------------------------------------------------------------------ */

  function parseSearchOutput(text) {
    const src = String(text == null ? '' : text);
    const out = [];
    const blocks = src.split(/\n(?=\[\d+\]\s)/);
    blocks.forEach(function (block) {
      const head = block.match(/^\[(\d+)\]\s*(.*)$/m);
      if (!head) return;
      const urlM = block.match(/\n\s*url:\s*(\S+)/);
      if (!urlM) return;
      const scoreM = block.match(/\n\s*score:\s*([\d.]+)/);
      const authM = block.match(/\n\s*authority:\s*(\d+)/);
      const sumM = block.match(/\n\s*summary:\s*([\s\S]*)$/);
      out.push({
        index: Number(head[1]) || out.length + 1,
        title: (head[2] || '').trim() || urlM[1],
        url: urlM[1].trim(),
        score: scoreM ? Number(scoreM[1]) : null,
        authority: authM ? Number(authM[1]) : null,
        summary: sumM ? sumM[1].trim().replace(/\s+\n/g, '\n').slice(0, 400) : '',
      });
    });
    return out;
  }

  function parseSources(webToolCalls) {
    const list = [];
    const seen = Object.create(null);
    (Array.isArray(webToolCalls) ? webToolCalls : []).forEach(function (call) {
      if (!call || call.ok === false) return;
      parseSearchOutput(call.output || '').forEach(function (item) {
        if (!item.url || seen[item.url]) return;
        seen[item.url] = true;
        list.push(item);
      });
    });
    return list;
  }

  function extractUrls(text) {
    const out = [];
    const seen = Object.create(null);
    const re = /https?:\/\/[^\s<>"')，。；]+/g;
    const src = String(text == null ? '' : text);
    let m;
    while ((m = re.exec(src)) !== null) {
      const url = m[0].replace(/[.,;:]+$/, '');
      if (seen[url]) continue;
      seen[url] = true;
      out.push({ url: url, title: '', summary: '', score: null, authority: null, index: null });
    }
    return out;
  }

  function mergeSources(primary, extra) {
    const out = (primary || []).slice();
    const seen = Object.create(null);
    out.forEach(function (s) { seen[s.url] = true; });
    (extra || []).forEach(function (s) {
      if (s.url && !seen[s.url]) {
        seen[s.url] = true;
        out.push(s);
      }
    });
    return out;
  }

  /* ------------------------------------------------------------------ *
   * AI 回答渲染（先转义，再做有限的 Markdown 处理）
   * ------------------------------------------------------------------ */

  function inlineMarkup(s) {
    let t = escapeHtml(s);
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
    t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return t;
  }

  function renderAnswer(text) {
    const lines = String(text == null ? '' : text).split(/\r?\n/);
    const out = [];
    let para = [];
    let list = null;

    function flushPara() {
      if (!para.length) return;
      out.push('<p>' + para.map(inlineMarkup).join('<br>') + '</p>');
      para = [];
    }
    function flushList() {
      if (!list) return;
      out.push('<' + list.tag + '>' + list.items.map(function (i) { return '<li>' + i + '</li>'; }).join('') + '</' + list.tag + '>');
      list = null;
    }
    function flushAll() { flushPara(); flushList(); }

    lines.forEach(function (raw) {
      const line = String(raw).replace(/\s+$/, '');
      const trimmed = line.trim();
      let m;
      if (!trimmed) { flushAll(); return; }
      if ((m = trimmed.match(/^#{1,4}\s+(.*)$/))) {
        flushAll();
        out.push('<p class="ai-h">' + inlineMarkup(m[1]) + '</p>');
        return;
      }
      if ((m = trimmed.match(/^(\d{1,2})[.)]\s+(.*)$/))) {
        flushPara();
        if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; }
        list.items.push(inlineMarkup(m[2]));
        return;
      }
      if ((m = trimmed.match(/^[-*•]\s+(.*)$/))) {
        flushPara();
        if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; }
        list.items.push(inlineMarkup(m[2]));
        return;
      }
      flushList();
      para.push(trimmed);
    });
    flushAll();
    return out.join('');
  }

  return {
    KINDS: KINDS,
    MAX_QUERY: MAX_QUERY,
    byId: byId,
    indexOfId: indexOfId,
    neighbor: neighbor,
    validate: validate,
    groupByChapter: groupByChapter,
    countByKind: countByKind,
    filterEntries: filterEntries,
    stats: stats,
    yearLabel: yearLabel,
    escapeHtml: escapeHtml,
    lineHtml: lineHtml,
    splitTitle: splitTitle,
    creditText: creditText,
    cleanAuthor: cleanAuthor,
    buildAskPrompt: buildAskPrompt,
    normalizeQuery: normalizeQuery,
    validateQuestion: validateQuestion,
    parseSearchOutput: parseSearchOutput,
    parseSources: parseSources,
    extractUrls: extractUrls,
    mergeSources: mergeSources,
    inlineMarkup: inlineMarkup,
    renderAnswer: renderAnswer,
  };
});
