/**
 * 诗河词海 —— 页面逻辑
 *
 * 数据：src/data.js  纯逻辑：src/core.js  联网：src/online.js  声音：src/audio.js
 * 不依赖框架；所有跨域请求只发生在 AI 抽屉里。
 */
(function () {
  'use strict';

  const DATA = window.SHICI_DATA;
  const C = window.SHICI_CORE;
  const ONLINE = window.SHICI_ONLINE;
  const AUDIO = window.SHICI_AUDIO;
  const CREDITS = window.SHICI_CREDITS || {};

  if (!DATA || !C) {
    document.body.innerHTML = '<p style="padding:40px;font:16px/1.8 sans-serif">数据或逻辑脚本没有加载成功，请检查 src/data.js 与 src/core.js。</p>';
    return;
  }

  const entries = DATA.entries;
  const chapters = DATA.chapters;
  const meta = DATA.meta;
  const chapterById = {};
  chapters.forEach(function (c) { chapterById[c.id] = c; });
  const entryById = {};
  entries.forEach(function (e) { entryById[e.id] = e; });

  const $ = function (sel, root) { return (root || document).querySelector(sel); };
  const $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  const state = {
    kind: '全部',
    q: '',
    askId: null,
    lbId: null,
    lbScale: 1,
    lbX: 0,
    lbY: 0,
    lbDragging: false,
    aiBase: '',
    aiProvider: '',
    aiModel: '',
    aiBusy: false,
    aiProbed: false,
    aiProbedBase: '',
  };

  const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

  /* ------------------------------------------------------------------ *
   * 小工具
   * ------------------------------------------------------------------ */

  let toastTimer = null;
  function toast(text) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2600);
  }

  function safeStorage() {
    try {
      const k = '__shici_test__';
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      return window.localStorage;
    } catch (e) {
      return null;
    }
  }
  const store = safeStorage();

  function stored(key, fallback) {
    if (!store) return fallback;
    try {
      const v = store.getItem(key);
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function storeSet(key, val) {
    if (!store) return;
    try { store.setItem(key, val); } catch (e) {}
  }

  function fallbackSrc(label) {
    const text = String(label || '图').slice(0, 6);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000">' +
      '<rect width="800" height="1000" fill="#ece2d0"/>' +
      '<text x="400" y="470" text-anchor="middle" font-size="40" fill="#a53a2a" font-family="serif">配图缺失</text>' +
      '<text x="400" y="540" text-anchor="middle" font-size="28" fill="#6f6250" font-family="serif">' + C.escapeHtml(text) + '</text>' +
      '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function creditOf(id) { return CREDITS[id] || null; }

  function creditLine(id) {
    const c = creditOf(id);
    const text = C.creditText(c);
    if (c && c.sourceUrl) {
      return C.escapeHtml(text) + ' · <a href="' + C.escapeHtml(c.sourceUrl) + '" target="_blank" rel="noopener noreferrer">原图</a>';
    }
    return C.escapeHtml(text);
  }

  function chapterLabel(e) {
    const ch = chapterById[e.chapter] || {};
    return '卷' + (CN_NUM[(ch.no || 1) - 1] || ch.no) + ' · ' + (ch.short || e.dynasty);
  }

  /* ------------------------------------------------------------------ *
   * 首屏
   * ------------------------------------------------------------------ */

  function renderHero() {
    const st = C.stats(DATA);
    $('#heroSub').textContent = meta.sub || '';
    $('#heroIntro').textContent = meta.intro || '';
    $('#heroStats').innerHTML = [
      '<li><b>' + st.poets + '</b><span>位诗人词人</span></li>',
      '<li><b>' + st.chapters + '</b><span>卷时代</span></li>',
      '<li><b>' + st.works + '</b><span>首代表作</span></li>',
      '<li><b>' + st.span + '</b><span>年跨度</span></li>',
    ].join('');

    const hp = meta.heroPoem || {};
    if (hp.tune) $('#heroTune').textContent = hp.tune;
    if (hp.text) {
      const hl = hp.highlight || '浪淘尽';
      const safe = C.escapeHtml(hp.text);
      $('#heroVerse').innerHTML = safe.replace(C.escapeHtml(hl), '<span class="hl">' + C.escapeHtml(hl) + '</span>');
    }
    if (hp.from) $('#heroFrom').textContent = hp.from;
    if (hp.seal) $('#heroSeal').textContent = hp.seal;

    const kinds = st.kinds;
    $('#footerMeta').textContent =
      '共 ' + st.poets + ' 位 · ' + st.works + ' 首代表作（' +
      [kinds.诗 ? kinds.诗 + ' 首诗' : '', kinds.词 ? kinds.词 + ' 首词' : '',
        kinds.曲 ? kinds.曲 + ' 支曲' : '', kinds.楚辞 ? kinds.楚辞 + ' 篇楚辞' : ''].filter(Boolean).join(' · ') +
      '）· 配图 ' + Object.keys(CREDITS).length + ' 张，来自 Wikimedia Commons · 背景声为 Web Audio 合成 · 页面生成于 2026-11';
  }

  /* ------------------------------------------------------------------ *
   * 八卷 / 诗河
   * ------------------------------------------------------------------ */

  function renderEras() {
    $('#eraGrid').innerHTML = chapters.map(function (c) {
      const own = entries.filter(function (e) { return e.chapter === c.id; });
      return '<li>' +
        '<a class="era-card" href="#ch-' + C.escapeHtml(c.id) + '" data-chapter="' + C.escapeHtml(c.id) + '">' +
          '<span class="era-no">卷' + CN_NUM[c.no - 1] + '</span>' +
          '<h3>' + C.escapeHtml(c.name) + '</h3>' +
          '<p class="era-years">' + C.escapeHtml(c.years) + '</p>' +
          '<p class="era-title">' + C.escapeHtml(c.title) + '</p>' +
          '<p class="era-blurb">' + C.escapeHtml(c.blurb) + '</p>' +
          '<p class="era-count">' + own.length + ' 位 · ' + own.length + ' 首</p>' +
        '</a>' +
      '</li>';
    }).join('');
  }

  function renderRiver() {
    $('#riverTrack').innerHTML = (DATA.river || []).map(function (r) {
      const e = entries.filter(function (x) { return x.name === r.name; })[0];
      const href = e ? '#p-' + e.id : '#timeline';
      return '<a class="river-item" href="' + href + '" title="' + C.escapeHtml(r.name + ' · ' + r.note + ' · ' + r.at) + '">' +
        '<b>' + C.escapeHtml(r.name) + '</b>' +
        '<i></i>' +
        '<span>' + C.escapeHtml(r.at) + '</span>' +
        '<em>' + C.escapeHtml(r.note) + '</em>' +
      '</a>';
    }).join('');
  }

  /* ------------------------------------------------------------------ *
   * 筛选条
   * ------------------------------------------------------------------ */

  function renderRail() {
    $('#railList').innerHTML = chapters.map(function (c) {
      return '<a href="#ch-' + C.escapeHtml(c.id) + '" data-rail="' + C.escapeHtml(c.id) + '" title="' + C.escapeHtml(c.name) + '">' +
        C.escapeHtml(c.short) + '</a>';
    }).join('');

    const kinds = C.countByKind(entries);
    const order = ['全部'].concat(C.KINDS);
    $('#kindChips').innerHTML = order.map(function (k) {
      return '<button class="chip" type="button" data-kind="' + C.escapeHtml(k) + '" aria-pressed="' + (k === state.kind) + '">' +
        C.escapeHtml(k) + '<b>' + kinds[k] + '</b></button>';
    }).join('');
  }

  /* ------------------------------------------------------------------ *
   * 正文
   * ------------------------------------------------------------------ */

  function verseHtml(e) {
    const w = e.work;
    const t = C.splitTitle(w.title);
    const filled = w.lines.filter(Boolean);
    const long = filled.length > 8;
    const lines = w.lines.map(function (line) {
      if (!line) return '<p class="verse-line gap"></p>';
      return '<p class="verse-line">' + C.poemLineHtml(line) + '</p>';
    }).join('');
    const left = t.tune || e.kind;
    const right = t.tune ? t.title : w.sub;
    return '<div class="verse-card' + (long ? ' long' : '') + '">' +
      '<div class="verse-head"><span class="tune">' + C.escapeHtml(left) + '</span><span>' + C.escapeHtml(right) + '</span></div>' +
      '<div class="verse-body">' + lines + '</div>' +
      '<span class="verse-seal">' + C.escapeHtml(e.kind) + '</span>' +
    '</div>';
  }

  function rowHtml(e, i) {
    const w = e.work;
    const notes = w.notes.map(function (n) {
      return '<dt>' + C.escapeHtml(n.term) + '</dt><dd>' + C.escapeHtml(n.text) + '</dd>';
    }).join('');
    const body = w.read.map(function (p) {
      return '<p>' + C.escapeHtml(p) + '</p>';
    }).join('');
    const famous = w.famous.map(function (line) {
      return '<li>“' + C.escapeHtml(line) + '”</li>';
    }).join('');
    const tags = w.tags.map(function (t) {
      return '<span>' + C.escapeHtml(t) + '</span>';
    }).join('');
    const alt = e.name + ' · ' + w.title + ' 配图（' + e.imageCaption + '）';

    return '<article class="row reveal" id="p-' + C.escapeHtml(e.id) + '" data-id="' + C.escapeHtml(e.id) + '">' +
      '<div class="col-era">' +
        '<p class="chapter-tag">' + C.escapeHtml(chapterLabel(e)) + '</p>' +
        '<h3 class="era-name">' + C.escapeHtml(e.dynasty) + '</h3>' +
        '<p class="era-years">' + C.escapeHtml(e.years) + '</p>' +
        '<p class="era-honor">' + C.escapeHtml(e.honor) + '</p>' +
        '<p class="era-count">第 ' + (i + 1) + ' / ' + entries.length + ' 位</p>' +
      '</div>' +
      '<figure class="col-media">' +
        '<button class="shot" type="button" data-open="' + C.escapeHtml(e.id) + '" data-fit="' + C.escapeHtml(e.imgFit || 'wide') + '"' + (e.tone ? ' data-tone="' + C.escapeHtml(e.tone) + '"' : '') + ' ' +
          'aria-label="放大查看：' + C.escapeHtml(e.name + '《' + w.title + '》的配图') + '">' +
          '<img src="' + C.escapeHtml(e.image) + '" alt="' + C.escapeHtml(alt) + '" ' +
            'loading="' + (i < 2 ? 'eager' : 'lazy') + '" decoding="async" ' +
            'style="object-position:' + C.escapeHtml(e.imgPos || 'center 50%') + '" data-title="' + C.escapeHtml(e.name) + '" />' +
          '<span class="zoom-badge">⤢ 点击放大</span>' +
        '</button>' +
        (e.keyLine
          ? '<blockquote class="media-quote"><p>“' + C.escapeHtml(e.keyLine) + '”</p>' +
            '<cite>' + C.escapeHtml(e.name + ' · ' + w.title) + '</cite></blockquote>'
          : '') +
        '<figcaption><span class="cap">' + C.escapeHtml(e.imageCaption) + '</span>' +
          '<span class="credit">' + creditLine(e.creditId || e.id) + '</span></figcaption>' +
      '</figure>' +
      '<div class="col-text">' +
        '<div class="title-row">' +
          '<span class="kind-badge" data-kind="' + C.escapeHtml(e.kind) + '">' + C.escapeHtml(e.kind) + '</span>' +
          '<h2>' + C.escapeHtml(e.name) + '<small>' + C.escapeHtml(e.en) + '</small></h2>' +
        '</div>' +
        '<p class="subtitle">' + C.escapeHtml(e.alias + ' · ' + e.dynasty + ' · ' + e.honor) + '</p>' +
        '<p class="lead">' + C.escapeHtml(e.tagline) + '</p>' +
        '<div class="bio">' + e.bio.map(function (p) { return '<p>' + C.escapeHtml(p) + '</p>'; }).join('') + '</div>' +
        verseHtml(e) +
        '<details class="notes"><summary>词语注释 · ' + w.notes.length + ' 条</summary><dl>' + notes + '</dl></details>' +
        '<div class="block plain"><h3>白话串讲</h3><p>' + C.escapeHtml(w.plain) + '</p></div>' +
        '<div class="block read"><h3>怎么读</h3>' + body + '</div>' +
        '<div class="block famous"><h3>名句</h3><ul>' + famous + '</ul></div>' +
        '<div class="tags">' + tags + '</div>' +
        '<div class="meta">' +
          '<span><b>生卒</b> ' + C.escapeHtml(e.years) + '</span>' +
          '<span><b>朝代</b> ' + C.escapeHtml(e.dynasty) + '</span>' +
          '<span><b>体裁</b> ' + C.escapeHtml(e.genre) + '</span>' +
          '<span><b>篇目</b> ' + C.escapeHtml(w.title) + '</span>' +
        '</div>' +
        '<div class="row-actions">' +
          '<button class="btn ask-ai" type="button" data-ask="' + C.escapeHtml(e.id) + '">✦ 问 AI：' + C.escapeHtml(C.splitTitle(w.title).tune || w.title) + '</button>' +
          (e.link ? '<a class="btn link-card" href="' + C.escapeHtml(e.link.href) + '">' + C.escapeHtml(e.link.label) + ' →</a>' : '') +
        '</div>' +
        (e.link && e.link.note ? '<p class="muted" style="margin:10px 0 0;font-size:12px">' + C.escapeHtml(e.link.note) + '</p>' : '') +
      '</div>' +
    '</article>';
  }

  function chapterHtml(group, startIndex) {
    const c = group.chapter;
    const list = group.entries;
    return '<section class="chapter" id="ch-' + C.escapeHtml(c.id) + '" data-chapter="' + C.escapeHtml(c.id) + '" data-no="' + c.no + '">' +
      '<header class="chapter-head">' +
        '<div class="chapter-head-inner">' +
          '<span class="chapter-seal">卷' + CN_NUM[c.no - 1] + '</span>' +
          '<h2 class="chapter-name">' + C.escapeHtml(c.name) + '<small>' + C.escapeHtml(c.years) + '</small></h2>' +
          '<p class="chapter-title">' + C.escapeHtml(c.title) + '</p>' +
          '<p class="chapter-blurb">' + C.escapeHtml(c.blurb) + '</p>' +
          '<p class="chapter-side"><b>' + list.length + '</b> 位 · ' + list.length + ' 首<br>第 ' + (startIndex + 1) + '—' + (startIndex + list.length) + ' 位</p>' +
        '</div>' +
      '</header>' +
      '<div class="wrap">' + list.map(function (e) { return rowHtml(e, entries.indexOf(e)); }).join('') + '</div>' +
    '</section>';
  }

  function renderTimeline() {
    const groups = C.groupByChapter(entries, chapters);
    let idx = 0;
    $('#timelineList').innerHTML = groups.map(function (g) {
      const html = chapterHtml(g, idx);
      idx += g.entries.length;
      return html;
    }).join('');

    $$('#timelineList img').forEach(function (img) {
      img.addEventListener('error', function () {
        if (img.dataset.fallback) return;
        img.dataset.fallback = '1';
        img.src = fallbackSrc(img.dataset.title || '');
      });
    });

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(function (list) {
        list.forEach(function (it) {
          if (it.isIntersecting) {
            it.target.classList.add('in');
            io.unobserve(it.target);
          }
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
      $$('.reveal').forEach(function (el) { io.observe(el); });
    } else {
      $$('.reveal').forEach(function (el) { el.classList.add('in'); });
    }
  }

  /* ------------------------------------------------------------------ *
   * 筛选
   * ------------------------------------------------------------------ */

  function applyFilter() {
    const visible = C.filterEntries(entries, { kind: state.kind, q: state.q });
    const ids = {};
    visible.forEach(function (e) { ids[e.id] = true; });

    $$('#timelineList .row').forEach(function (row) {
      row.hidden = !ids[row.dataset.id];
    });

    let anyChapter = false;
    $$('#timelineList .chapter').forEach(function (sec) {
      const has = $$('.row', sec).some(function (r) { return !r.hidden; });
      sec.hidden = !has;
      if (has) anyChapter = true;
    });

    // 八卷卡片跟着变淡，避免点进空章节
    const perChapter = {};
    visible.forEach(function (e) { perChapter[e.chapter] = (perChapter[e.chapter] || 0) + 1; });
    $$('#eraGrid .era-card').forEach(function (card) {
      const n = perChapter[card.dataset.chapter] || 0;
      card.style.opacity = n ? '' : '0.35';
      card.setAttribute('aria-disabled', n ? 'false' : 'true');
      card.title = n ? '' : '当前筛选下这一卷没有作品';
    });

    $('#empty').hidden = anyChapter;
    const count = visible.length;
    const desc = (state.kind === '全部' ? '' : '「' + state.kind + '」') + (state.q ? '「' + state.q + '」' : '');
    if (desc && count) toast('筛出 ' + count + ' 位' + desc);
  }

  function initFilter() {
    $('#kindChips').addEventListener('click', function (ev) {
      const btn = ev.target.closest('[data-kind]');
      if (!btn) return;
      state.kind = btn.dataset.kind;
      $$('#kindChips .chip').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.kind === state.kind));
      });
      applyFilter();
    });

    let timer = null;
    $('#q').addEventListener('input', function (ev) {
      const v = ev.target.value;
      clearTimeout(timer);
      timer = setTimeout(function () {
        state.q = v.trim();
        applyFilter();
      }, 140);
    });
  }

  /* ------------------------------------------------------------------ *
   * 滚动：进度、导航高亮、锚点
   * ------------------------------------------------------------------ */

  function initScroll() {
    const bar = $('#progressBar');
    const railLinks = $$('#railList a');
    const sections = $$('#timelineList .chapter');
    let ticking = false;

    function update() {
      ticking = false;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      if (bar) bar.style.width = (p * 100).toFixed(2) + '%';

      const y = window.scrollY + 150;
      let active = null;
      sections.forEach(function (sec) {
        if (!sec.hidden && sec.offsetTop <= y) active = sec.dataset.chapter;
      });
      railLinks.forEach(function (a) {
        if (a.dataset.rail === active) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    }
    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();

    // 首屏渲染后如果 URL 带锚点，再滚一次（脚本渲染晚于浏览器解析）
    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target) setTimeout(function () { target.scrollIntoView({ block: 'start' }); }, 60);
    }
  }

  /* ------------------------------------------------------------------ *
   * 灯箱
   * ------------------------------------------------------------------ */

  const lb = {
    box: null,
    stage: null,
    img: null,
    openedFrom: null,
  };

  function lbRender() {
    const e = entryById[state.lbId];
    if (!e) return;
    const i = entries.indexOf(e);
    lb.img.src = e.image;
    lb.img.alt = e.name + ' · ' + e.work.title + ' 配图';
    $('#lbTitle').textContent = e.name + ' · ' + e.work.title;
    $('#lbSub').textContent = e.imageCaption;
    const cr = creditOf(e.creditId || e.id);
    $('#lbCredit').innerHTML = creditLine(e.creditId || e.id) +
      (cr && cr.sourceUrl ? ' · <a href="' + C.escapeHtml(cr.sourceUrl) + '" target="_blank" rel="noopener noreferrer">原图与署名</a>' : '');
    $('#lbCount').textContent = '第 ' + (i + 1) + ' / ' + entries.length + ' 位';
    lbReset();
  }

  function lbReset() {
    state.lbScale = 1;
    state.lbX = 0;
    state.lbY = 0;
    lbApply();
  }

  function lbApply() {
    if (!lb.img) return;
    lb.img.style.transform = 'translate(' + state.lbX + 'px,' + state.lbY + 'px) scale(' + state.lbScale + ')';
    lb.stage.classList.toggle('zoomed', state.lbScale > 1.01);
  }

  function lbOpen(id, opener) {
    state.lbId = id;
    lb.openedFrom = opener || null;
    $('#lightbox').hidden = false;
    document.body.style.overflow = 'hidden';
    lbRender();
  }

  function lbClose() {
    $('#lightbox').hidden = true;
    document.body.style.overflow = '';
    if (lb.openedFrom && lb.openedFrom.focus) lb.openedFrom.focus();
  }

  function lbGo(delta) {
    const e = entryById[state.lbId];
    if (!e) return;
    const next = C.neighbor(entries, e.id, delta);
    if (!next) return;
    state.lbId = next.id;
    lbRender();
  }

  function initLightbox() {
    lb.box = $('#lightbox');
    lb.stage = $('#lbStage');
    lb.img = $('#lbImg');

    document.addEventListener('click', function (ev) {
      const openBtn = ev.target.closest('[data-open]');
      if (openBtn) {
        lbOpen(openBtn.dataset.open, openBtn);
        return;
      }
      const act = ev.target.closest('[data-lb]');
      if (!act) return;
      const what = act.dataset.lb;
      if (what === 'close') lbClose();
      if (what === 'prev') lbGo(-1);
      if (what === 'next') lbGo(1);
    });

    lb.box.addEventListener('click', function (ev) {
      if (ev.target === lb.box) lbClose();
    });

    lb.img.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (state.lbScale > 1.01) { lbReset(); return; }
      state.lbScale = 2.6;
      lbApply();
    });
    lb.img.addEventListener('dblclick', function (ev) { ev.preventDefault(); lbReset(); });

    lb.stage.addEventListener('wheel', function (ev) {
      if (lb.box.hidden) return;
      ev.preventDefault();
      const dir = ev.deltaY < 0 ? 1 : -1;
      state.lbScale = Math.min(5, Math.max(1, state.lbScale + dir * 0.25));
      if (state.lbScale <= 1.01) { state.lbX = 0; state.lbY = 0; }
      lbApply();
    }, { passive: false });

    lb.stage.addEventListener('pointerdown', function (ev) {
      if (state.lbScale <= 1.01) return;
      state.lbDragging = true;
      lb.stage.classList.add('dragging');
      lb.stage.setPointerCapture(ev.pointerId);
      lb.dragX = ev.clientX - state.lbX;
      lb.dragY = ev.clientY - state.lbY;
    });
    lb.stage.addEventListener('pointermove', function (ev) {
      if (!state.lbDragging) return;
      state.lbX = ev.clientX - lb.dragX;
      state.lbY = ev.clientY - lb.dragY;
      lbApply();
    });
    function endDrag() {
      state.lbDragging = false;
      lb.stage.classList.remove('dragging');
    }
    lb.stage.addEventListener('pointerup', endDrag);
    lb.stage.addEventListener('pointercancel', endDrag);

    document.addEventListener('keydown', function (ev) {
      if (lb.box.hidden) return;
      if (ev.key === 'Escape') { ev.preventDefault(); lbClose(); }
      else if (ev.key === 'ArrowLeft') { ev.preventDefault(); lbGo(-1); }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); lbGo(1); }
    });
  }

  /* ------------------------------------------------------------------ *
   * AI 抽屉
   * ------------------------------------------------------------------ */

  const AI_KEY = 'shici.ai.settings';

  function aiDefaults() {
    return {
      base: (ONLINE && ONLINE.DEFAULT_BASE) || 'http://localhost:8383',
      provider: (ONLINE && ONLINE.PROVIDER) || 'deepseek',
      model: (ONLINE && ONLINE.MODEL) || 'deepseek-flash',
    };
  }

  function aiLoad() {
    const d = aiDefaults();
    let s = {};
    try { s = JSON.parse(stored(AI_KEY, '{}')) || {}; } catch (e) { s = {}; }
    state.aiBase = s.base || d.base;
    state.aiProvider = s.provider || d.provider;
    state.aiModel = s.model || d.model;
    $('#aiBase').value = state.aiBase;
    $('#aiProvider').value = state.aiProvider;
    $('#aiModel').value = state.aiModel;
  }

  function aiSave() {
    const base = $('#aiBase').value.trim() || aiDefaults().base;
    const provider = $('#aiProvider').value.trim() || aiDefaults().provider;
    const model = $('#aiModel').value.trim() || aiDefaults().model;
    state.aiBase = base;
    state.aiProvider = provider;
    state.aiModel = model;
    storeSet(AI_KEY, JSON.stringify({ base: base, provider: provider, model: model }));
  }

  function setAiStatus(kind, text) {
    const el = $('#aiStatus');
    el.dataset.state = kind;
    el.textContent = text;
  }

  async function aiProbe(force) {
    if (!ONLINE) { setAiStatus('bad', '未启用'); return; }
    if (state.aiProbed && !force) return;
    setAiStatus('busy', '检测中…');
    const r = await ONLINE.probe(state.aiBase);
    state.aiProbed = true;
    if (r.ok) {
      setAiStatus('ok', '已连接' + (r.model ? ' · ' + r.model : ''));
      state.aiProbedBase = state.aiBase;
    } else {
      setAiStatus('bad', r.error === 'timeout' ? '连接超时' : '未连接');
    }
  }

  function aiEmpty(text) {
    $('#aiBody').innerHTML = '<div class="ai-empty"><p>' + C.escapeHtml(text) + '</p></div>';
  }

  function openAi(entryId) {
    state.askId = entryId || null;
    $('#ai').hidden = false;
    $('#aiFab').setAttribute('aria-expanded', 'true');
    const e = state.askId ? entryById[state.askId] : null;
    if (e) {
      $('#aiQuery').value = '《' + e.work.title + '》好在哪里？';
      $('#aiTitle').textContent = '问 AI · ' + e.name;
    } else {
      $('#aiQuery').value = '';
      $('#aiTitle').textContent = '问 AI';
    }
    aiLoad();
    aiProbe(false);
    setTimeout(function () { $('#aiQuery').focus(); }, 80);
  }

  function closeAi() {
    $('#ai').hidden = true;
    $('#aiFab').setAttribute('aria-expanded', 'false');
  }

  function renderAiAnswer(r) {
    const body = $('#aiBody');
    let html = '<div class="ai-answer">' + C.renderAnswer(r.content || '') + '</div>';
    if (r.sources && r.sources.length) {
      html += '<div class="ai-sources"><h3>检索来源</h3><ol>' +
        r.sources.map(function (s) {
          const title = s.title || s.url;
          return '<li><a href="' + C.escapeHtml(s.url) + '" target="_blank" rel="noopener noreferrer">' +
            C.escapeHtml(title) + '</a>' + (s.summary ? '<br>' + C.escapeHtml(s.summary.slice(0, 140)) : '') + '</li>';
        }).join('') + '</ol></div>';
    }
    body.innerHTML = html;
    $('#aiMeta').textContent = 'AI 生成 · 未经审核 · ' +
      (r.model || state.aiModel) + (r.elapsedMs ? ' · ' + (r.elapsedMs / 1000).toFixed(1) + 's' : '');
    body.scrollTop = 0;
  }

  function renderAiError(kind, detail) {
    const text = (ONLINE && ONLINE.errorText(kind)) || '联网查询失败。';
    $('#aiBody').innerHTML = '<div class="ai-empty"><p>' + C.escapeHtml(text) + '</p>' +
      '<p class="ai-hint">' + C.escapeHtml((ONLINE && ONLINE.startHint(state.aiBase)) || '') + '</p>' +
      (detail ? '<p class="muted" style="font-size:11.5px">' + C.escapeHtml(String(detail).slice(0, 200)) + '</p>' : '') +
      '</div>';
    setAiStatus('bad', kind === 'timeout' ? '请求超时' : '未连接');
  }

  async function aiSubmit() {
    if (state.aiBusy) return;
    if (!ONLINE) { toast('联网脚本没有加载'); return; }
    const q = C.normalizeQuery($('#aiQuery').value);
    const err = C.validateQuestion(q);
    if (err) { toast(err); return; }
    if (state.aiProbedBase !== state.aiBase) {
      state.aiProbed = false;
      await aiProbe(true);
    }
    state.aiBusy = true;
    const btn = $('#aiSubmit');
    btn.disabled = true;
    btn.textContent = '思考中…';
    setAiStatus('busy', '检索中…');
    $('#aiBody').innerHTML = '<div class="ai-empty"><p>正在让本机 tea_a2 检索并组织答案……</p><p>通常 5–30 秒；连不上时页面其他部分不受影响。</p></div>';

    const e = state.askId ? entryById[state.askId] : null;
    const r = await ONLINE.search(q, {
      entry: e,
      meta: meta,
      base: state.aiBase,
      provider: state.aiProvider,
      model: state.aiModel,
    });

    state.aiBusy = false;
    btn.disabled = false;
    btn.textContent = '提问';
    if (r.ok) {
      setAiStatus('ok', '已连接 · ' + (r.model || state.aiModel));
      renderAiAnswer(r);
    } else {
      renderAiError(r.kind, r.detail);
    }
  }

  function initAi() {
    aiLoad();
    $('#aiFab').addEventListener('click', function () { openAi(null); });
    $$('#ai [data-ai="close"]').forEach(function (el) { el.addEventListener('click', closeAi); });
    $('#aiForm').addEventListener('submit', function (ev) { ev.preventDefault(); aiSubmit(); });
    $('#aiQuery').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); aiSubmit(); }
    });
    $('#aiClear').addEventListener('click', function () {
      aiEmpty('问一首诗、一个人，或一个「为什么」。');
      $('#aiMeta').textContent = 'AI 生成 · 未经审核';
    });
    $('#aiSaveSettings').addEventListener('click', function () {
      aiSave();
      state.aiProbed = false;
      aiProbe(true);
      toast('已保存连接设置');
    });
    $('#aiResetSettings').addEventListener('click', function () {
      const d = aiDefaults();
      $('#aiBase').value = d.base;
      $('#aiProvider').value = d.provider;
      $('#aiModel').value = d.model;
      aiSave();
      state.aiProbed = false;
      aiProbe(true);
      toast('已恢复默认');
    });

    document.addEventListener('click', function (ev) {
      const ask = ev.target.closest('[data-ask]');
      if (ask) openAi(ask.dataset.ask);
    });

    // 打开页面就静默探一次，状态胶囊不会一直停在「检测中」
    setTimeout(function () { aiProbe(false); }, 800);
  }

  /* ------------------------------------------------------------------ *
   * 背景声
   * ------------------------------------------------------------------ */

  const VOL_KEY = 'shici.audio.volume';
  let engine = null;

  function audioPaint() {
    const playing = !!(engine && engine.isPlaying());
    const btn = $('#musicBtn');
    const play = $('#musicPlay');
    if (btn) {
      btn.setAttribute('aria-pressed', String(playing));
      btn.querySelector('.play-ico').textContent = playing ? '❚❚' : '▶';
    }
    if (play) {
      play.setAttribute('aria-pressed', String(playing));
      play.textContent = playing ? '❚❚' : '▶';
      play.setAttribute('aria-label', playing ? '暂停背景声' : '播放背景声');
    }
  }

  function initAudio() {
    if (!AUDIO) return;
    const vol0 = Math.max(0, Math.min(100, Number(stored(VOL_KEY, '45')) || 45));
    $('#musicVol').value = String(vol0);
    $('#musicVolOut').textContent = vol0 + '%';

    function ensure() {
      if (engine) return engine;
      engine = AUDIO.createEngine();
      if (engine) engine.setVolume(Number($('#musicVol').value));
      return engine;
    }

    function toggle() {
      const e = ensure();
      if (!e) { toast('当前浏览器不支持 Web Audio'); return; }
      if (e.isPlaying()) e.stop();
      else e.start();
      audioPaint();
    }

    $('#musicBtn').addEventListener('click', toggle);
    $('#musicPlay').addEventListener('click', toggle);

    $('#musicMore').addEventListener('click', function () {
      const pop = $('#musicPop');
      pop.hidden = !pop.hidden;
      $('#musicMore').setAttribute('aria-expanded', String(!pop.hidden));
    });
    $('#musicHintClose').addEventListener('click', function () {
      $('#musicPop').hidden = true;
      $('#musicMore').setAttribute('aria-expanded', 'false');
    });
    $('#musicVol').addEventListener('input', function (ev) {
      const v = Number(ev.target.value);
      $('#musicVolOut').textContent = v + '%';
      storeSet(VOL_KEY, String(v));
      if (engine) engine.setVolume(v);
    });

    audioPaint();
    document.addEventListener('visibilitychange', function () {
      if (!engine) return;
      engine.setDuck(document.hidden ? 0.25 : 1);
    });
  }

  /* ------------------------------------------------------------------ *
   * 启动
   * ------------------------------------------------------------------ */

  function init() {
    const problems = C.validate(DATA);
    if (problems.length) console.warn('[诗河词海] 数据问题：', problems);

    renderHero();
    renderEras();
    renderRiver();
    renderRail();
    renderTimeline();
    initFilter();
    initScroll();
    initLightbox();
    initAi();
    initAudio();

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !$('#ai').hidden) closeAi();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
