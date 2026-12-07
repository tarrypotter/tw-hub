/* TW HUB — page logic. The search engine itself lives in wasm (Rust). */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CATS = ['all', 'webapp', 'game', 'lab', 'portfolio'];
  const CAT_LABEL = { all: '전체', webapp: '웹앱', game: '게임', lab: '랩', portfolio: '작업' };
  const K = { fav: 'twhub.favs', recent: 'twhub.recent', theme: 'twhub.theme', view: 'twhub.view', sort: 'twhub.sort' };

  const S = {
    items: [], byId: new Map(), cat: 'all', q: '', sort: 0, view: 'grid',
    favs: new Set(), recents: [], favOnly: false, theme: 'dark',
    hits: [], ms: 0, engine: false, opened: null,
  };

  /* ---------------------------------------------------------- storage */
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };

  /* ---------------------------------------------------------- helpers */
  const chosung = (t) => {
    const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
    let out = '';
    for (const c of t) {
      const n = c.codePointAt(0);
      if (n >= 0xac00 && n <= 0xd7a3) out += CHO[Math.floor((n - 0xac00) / 588)];
      else if (n >= 0x3131 && n <= 0x314e) out += c;
    }
    return out;
  };
  const isJamo = (t) => t.length > 0 && [...t].every((c) => { const n = c.codePointAt(0); return n >= 0x3131 && n <= 0x314e; });

  function toast(msg, mark) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = (mark ? '<i>' + esc(mark) + '</i>' : '') + '<span>' + esc(msg) + '</span>';
    $('#toastStack').appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, 1900);
  }

  function fmtMs(ms) {
    if (!ms && ms !== 0) return '—';
    if (ms < 0.01) return '<0.01ms';
    if (ms < 1) return ms.toFixed(2) + 'ms';
    return ms.toFixed(1) + 'ms';
  }

  /* ---------------------------------------------------------- wasm engine */
  const engine = {
    ex: null, mem: null,
    async load() {
      const res = await fetch('./wasm/twhub_engine.wasm', { cache: 'force-cache' });
      const buf = await res.arrayBuffer();
      const mod = await WebAssembly.instantiate(buf, {});
      this.ex = mod.instance.exports;
      this.bytes = buf.byteLength;
      S.engine = true;
      this.stats();
    },
    put(str) {
      const b = new TextEncoder().encode(str);
      const n = Math.max(b.length, 1);
      const p = this.ex.alloc(n);
      new Uint8Array(this.ex.memory.buffer).set(b, p);
      return [p, b.length, n];
    },
    out(p) {
      const view = new DataView(this.ex.memory.buffer);
      const len = view.getUint32(p, true);
      const txt = new TextDecoder().decode(new Uint8Array(this.ex.memory.buffer, p + 4, len));
      this.ex.dealloc(p, len + 4);
      return txt;
    },
    signals() {
      const f = [...S.favs].join(',');
      const r = S.recents.slice(0, 8).join(',');
      return 'c:' + (S.favOnly ? 'all' : S.cat) + '|o:' + (S.favOnly ? 1 : 0) + '|f:' + f + '|r:' + r;
    },
    search(q, sort) {
      const [qp, ql, qn] = this.put(q);
      const [sp, , sn] = this.put(this.signals());
      const t0 = performance.now();
      const ptr = this.ex.search(qp, ql, sp, sn, sort | 0);
      const ms = performance.now() - t0;
      const json = this.out(ptr);
      this.ex.dealloc(qp, qn);
      this.ex.dealloc(sp, sn);
      return { ...JSON.parse(json), ms };
    },
    chosung(t) {
      const [p, l, n] = this.put(t);
      const s = this.out(this.ex.to_chosung(p, l));
      this.ex.dealloc(p, n);
      return s;
    },
    bench(t, iters) {
      const [p, l, n] = this.put(t);
      const t0 = performance.now();
      const sum = this.ex.bench(p, l, iters);
      const ms = performance.now() - t0;
      this.ex.dealloc(p, n);
      return { ms, sum };
    },
    stats() {
      const s = JSON.parse(this.out(this.ex.stats()));
      s.wasmBytes = this.bytes || 0;
      return s;
    },
  };

  /* fallback so the page still browses if wasm is blocked */
  function fallbackSearch(q, sort) {
    const t0 = performance.now();
    const toks = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let list = S.items.map((it) => {
      const hay = (it.name + ' ' + it.sub + ' ' + it.tags.join(' ') + ' ' + it.stack.join(' ') + ' ' + it.kw).toLowerCase();
      const ch = it._ch || (it._ch = chosung(hay));
      let score = 10;
      for (const t of toks) {
        if (isJamo(t)) { if (!ch.includes(t)) return null; score += 20; }
        else if (!hay.includes(t)) return null;
        else score += hay.indexOf(t) === 0 ? 30 : 15;
      }
      if (S.favs.has(it.id)) score += 26;
      return { id: it.id, s: score, it };
    }).filter(Boolean);
    if (S.favOnly) list = list.filter((x) => S.favs.has(x.it.id));
    if (S.cat !== 'all' && !S.favOnly) list = list.filter((x) => x.it.cat === S.cat);
    if (sort === 3) list.sort((a, b) => a.it.name.localeCompare(b.it.name, 'ko'));
    else if (sort === 1) list.sort((a, b) => (b.it.date || '').localeCompare(a.it.date || ''));
    else list.sort((a, b) => b.s - a.s);
    return { n: list.length, hits: list.map(({ id, s }) => ({ id, s })), ms: performance.now() - t0 };
  }

  function search() {
    const res = S.engine ? engine.search(S.q, S.sort) : fallbackSearch(S.q, S.sort);
    S.ms = res.ms;
    S.hits = res.hits;
    return res;
  }

  /* ---------------------------------------------------------- render */
  function pills() {
    const box = $('#pills');
    box.innerHTML = '<span class="pill-ind" id="pillInd" aria-hidden="true"></span>' + CATS.map((c) => {
      const n = c === 'all' ? S.items.length : S.items.filter((i) => i.cat === c).length;
      return '<button type="button" class="pill' + (S.cat === c ? ' is-on' : '') + '" role="tab" aria-selected="' + (S.cat === c) + '" data-cat="' + c + '">' +
        CAT_LABEL[c] + '<i>' + n + '</i></button>';
    }).join('');
    movePill();
  }

  function movePill() {
    const active = $('#pills .pill.is-on');
    const ind = $('#pillInd');
    if (!active || !ind) return;
    ind.style.width = active.offsetWidth + 'px';
    ind.style.transform = 'translateX(' + (active.offsetLeft - 4 + 3) + 'px)';
  }

  const FEATURED = [
    { id: 'albalog', big: true },
    { id: 'draftxi' }, { id: 'burger' }, { id: 'notes' }, { id: 'rust-engine' },
  ];

  function bento() {
    const cell = (f) => {
      const it = S.byId.get(f.id);
      if (!it) return '';
      const live = it.id === 'rust-engine'
        ? '<span class="b-live"><span class="live-dot"></span>검색 <b id="bentoMs">0.03ms</b> · ' + S.items.length + '개 색인</span>'
        : '';
      return '<button type="button" class="bcell' + (f.big ? ' big' : '') + '" style="--h:' + it.hue % 360 + '" data-open="' + it.id + '">' +
        '<span class="b-kind">' + esc(it.kind) + (it.ver ? ' · ' + esc(it.ver) : '') + '</span>' +
        '<span class="b-glyph">' + esc(it.glyph) + '</span>' +
        '<span class="b-name">' + esc(it.name) + '</span>' +
        '<span class="b-sub">' + esc(it.sub) + '</span>' + live +
        '<span class="b-arrow">↗</span></button>';
    };
    const big = FEATURED.filter((f) => f.big).map(cell).join('');
    const small = FEATURED.filter((f) => !f.big).map(cell).join('');
    $('#bento').innerHTML = big + small;
  }

  function cardHTML(it, i) {
    const glyphSmall = it.glyph.length > 5 ? ' sm' : '';
    return '<article class="card" data-id="' + it.id + '" style="--h:' + (it.hue % 360) + ';animation-delay:' + Math.min(i * 14, 220) + 'ms">' +
      '<button type="button" class="card-open" data-open="' + it.id + '" aria-label="' + esc(it.name) + ' 자세히 보기">' +
        '<div class="poster"><span class="p-no">' + esc(it.no) + '</span>' +
          '<span class="p-glyph' + glyphSmall + '">' + esc(it.glyph) + '</span>' +
          '<span class="p-kind">' + esc(it.kind) + '</span></div>' +
      '</button>' +
      '<button type="button" class="fav-btn' + (S.favs.has(it.id) ? ' is-on' : '') + '" data-fav="' + it.id + '" aria-pressed="' + S.favs.has(it.id) + '" aria-label="' + esc(it.name) + ' 즐겨찾기">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-9a4.2 4.2 0 017-2.9A4.2 4.2 0 0119 11c0 4.6-7 9-7 9z"/></svg></button>' +
      '<div class="card-body">' +
        '<div class="card-meta">' + CAT_LABEL[it.cat] + (it.ver ? ' <span class="ver-chip">' + esc(it.ver) + '</span>' : '') + '</div>' +
        '<h3 class="card-title">' + esc(it.name) + '</h3>' +
        '<p class="card-sub">' + esc(it.sub) + '</p>' +
        '<div class="card-foot">' + it.tags.slice(0, 2).map((t) => '<span class="tech">' + esc(t) + '</span>').join('') + '</div>' +
      '</div></article>';
  }

  function render() {
    const res = search();
    const list = res.hits.map((h) => S.byId.get(h.id)).filter(Boolean);
    $('#grid').innerHTML = list.map(cardHTML).join('');
    $('#empty').hidden = list.length > 0;
    $('#grid').hidden = list.length === 0;
    $('#count').textContent = list.length + '개' + (S.q ? ' · 검색 결과' : '');
    $('#engineLine').innerHTML = '<span class="e-dot"></span>Rust WASM <b>' + (S.engine ? fmtMs(res.ms) : '대기') + '</b>';
    $('#liveMs').textContent = S.engine ? fmtMs(res.ms) : '엔진 로딩 중';
    const bm = document.getElementById('bentoMs');
    if (bm) bm.textContent = S.engine ? fmtMs(res.ms) : '로딩';
    $('#statFav').textContent = S.favs.size;
    if (S.view === 'list') $('#grid').classList.add('is-list');
  }

  /* ---------------------------------------------------------- detail */
  function openDetail(id, push = true) {
    const it = S.byId.get(id);
    if (!it) return;
    S.opened = id;
    const fav = S.favs.has(id);
    const inPage = it.url.startsWith('#');
    const next = S.items.filter((x) => x.cat === it.cat && x.id !== it.id).slice(0, 3);
    $('#drawerScroll').innerHTML =
      '<div class="d-hero" style="--h:' + (it.hue % 360) + '">' +
        '<button type="button" class="d-close" data-close-drawer aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
        '<div class="d-glyph">' + esc(it.glyph) + '</div>' +
        '<div class="d-kind">' + esc(it.kind) + (it.ver ? ' · ' + esc(it.ver) : '') + '</div>' +
      '</div>' +
      '<h2 class="d-title" id="drawerTitle">' + esc(it.name) + '</h2>' +
      '<p class="d-sub">' + esc(it.sub) + '</p>' +
      '<div class="d-meta"><span class="accent">' + CAT_LABEL[it.cat] + '</span>' +
        (it.date ? '<span>' + esc(it.date.replace(/-/g, '.')) + ' 업데이트</span>' : '') +
        (it.why ? '<span>' + esc(it.why) + '</span>' : '') + '</div>' +
      '<div class="d-actions">' +
        '<a class="act primary" href="' + esc(it.url) + '"' + (inPage ? '' : ' target="_blank" rel="noopener"') + ' data-launch="' + it.id + '">열기 <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg></a>' +
        '<button type="button" class="act' + (fav ? ' is-on' : '') + '" data-fav="' + it.id + '">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-9a4.2 4.2 0 017-2.9A4.2 4.2 0 0119 11c0 4.6-7 9-7 9z"/></svg>' + (fav ? '저장됨' : '즐겨찾기') + '</button>' +
        '<button type="button" class="act" data-copy="' + it.id + '">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a4 4 0 006 .5l2-2a4 4 0 00-5.7-5.7l-1 1M14 11a4 4 0 00-6-.5l-2 2a4 4 0 005.7 5.7l1-1"/></svg>링크 복사</button>' +
      '</div>' +
      '<div class="d-sec"><h4>소개</h4><p class="d-desc">' + esc(it.desc) + '</p></div>' +
      (it.feats && it.feats.length ? '<div class="d-sec"><h4>주요 기능</h4><ul class="d-list">' + it.feats.map((f) => '<li>' + esc(f) + '</li>').join('') + '</ul></div>' : '') +
      '<div class="d-sec"><h4>스택</h4><div class="d-tags">' + (it.stack.length ? it.stack : it.tags).map((t) => '<span class="tech">' + esc(t) + '</span>').join('') + '</div></div>' +
      '<div class="d-sec"><h4>정보</h4><div class="d-facts">' +
        (it.why ? '<div class="d-fact"><span>배포</span><b>' + esc(it.why) + '</b></div>' : '') +
        (it.data ? '<div class="d-fact"><span>저장</span><b>' + esc(it.data) + '</b></div>' : '') +
        (it.tags.length ? '<div class="d-fact"><span>태그</span><b>' + esc(it.tags.join(' · ')) + '</b></div>' : '') +
      '</div></div>' +
      (next.length ? '<div class="d-sec"><h4>같은 분류</h4><div class="d-next">' + next.map((n) => '<button type="button" data-open="' + n.id + '">' + esc(n.name) + '</button>').join('') + '</div></div>' : '');

    const d = $('#drawer');
    d.hidden = false;
    requestAnimationFrame(() => d.classList.add('is-open'));
    document.body.classList.add('no-scroll');
    if (matchMedia('(max-width:820px)').matches) $('#drawerPanel').style.setProperty('--sheet-h', '82dvh');
    $('#drawerScroll').scrollTop = 0;

    if (!S.recents.includes(id)) S.recents.unshift(id);
    S.recents = S.recents.slice(0, 8);
    store.set(K.recent, S.recents);
    if (push) history.replaceState(null, '', '#/app/' + encodeURIComponent(id));
  }

  function closeDetail() {
    const d = $('#drawer');
    if (d.hidden) return;
    d.classList.remove('is-open');
    document.body.classList.remove('no-scroll');
    S.opened = null;
    setTimeout(() => { if (!d.classList.contains('is-open')) d.hidden = true; }, 380);
    history.replaceState(null, '', location.pathname + location.search);
    render();
  }

  function toggleFav(id) {
    if (S.favs.has(id)) S.favs.delete(id); else S.favs.add(id);
    store.set(K.fav, [...S.favs]);
    const on = S.favs.has(id);
    $$('[data-fav="' + id + '"]').forEach((b) => {
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
      if (b.classList.contains('act')) b.innerHTML = b.innerHTML.replace(on ? /즐겨찾기|저장됨/ : /즐겨찾기|저장됨/, on ? '저장됨' : '즐겨찾기');
    });
    toast(on ? '즐겨찾기에 담았습니다 ' : '즐겨찾기에서 뺐습니다', '♥');
    if (S.favOnly) render();
  }

  async function copyLink(id) {
    const it = S.byId.get(id);
    const url = it.url.startsWith('#') ? location.href.split('#')[0] : new URL(it.url, location.href).href;
    try {
      await navigator.clipboard.writeText(url);
      toast('링크를 복사했습니다', '⧉');
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('링크를 복사했습니다', '⧉'); } catch (_) { toast('복사가 막혔습니다'); }
      ta.remove();
    }
  }

  /* ---------------------------------------------------------- palette */
  let pIndex = 0, pRows = [];

  function paletteOpen() {
    $('#palette').hidden = false;
    const inp = $('#paletteQ');
    inp.value = S.q;
    document.body.classList.add('no-scroll');
    paletteRender(inp.value);
    setTimeout(() => inp.focus({ preventScroll: true }), 30);
  }

  function paletteClose() {
    $('#palette').hidden = true;
    document.body.classList.remove('no-scroll');
  }

  function paletteRender(q) {
    const saved = S.q; S.q = q;
    const res = search();
    S.q = saved;
    let hits = res.hits.map((h) => ({ it: S.byId.get(h.id), s: h.s })).filter((x) => x.it);
    pRows = hits.slice(0, 8);
    if (q.trim() && S.cat !== 'all') pRows = hits.filter((x) => x.it.cat === S.cat).slice(0, 8);
    pIndex = 0;
    $('#paletteList').innerHTML = pRows.length ? pRows.map((r, i) =>
      '<button type="button" class="p-row' + (i === 0 ? ' is-active' : '') + '" role="option" aria-selected="' + (i === 0) + '" data-pick="' + r.it.id + '">' +
        '<span class="p-glyphbox" style="--h:' + (r.it.hue % 360) + '">' + esc(r.it.glyph.slice(0, 2)) + '</span>' +
        '<span class="p-txt"><b>' + esc(r.it.name) + '</b><span>' + esc(r.it.sub) + '</span></span>' +
        '<span class="p-cat">' + CAT_LABEL[r.it.cat] + '</span></button>'
    ).join('') : '<div class="palette-empty">"' + esc(q) + '"에 걸리는 게 없습니다. 초성으로도 찾아보세요.</div>';
    $('#paletteEngine').innerHTML = '<span class="e-dot"></span>Rust WASM <b>' + (S.engine ? fmtMs(res.ms) : '대기') + '</b>';
  }

  function paletteMove(dir) {
    if (!pRows.length) return;
    pIndex = (pIndex + dir + pRows.length) % pRows.length;
    $$('#paletteList .p-row').forEach((r, i) => {
      r.classList.toggle('is-active', i === pIndex);
      r.setAttribute('aria-selected', String(i === pIndex));
    });
  }

  /* ---------------------------------------------------------- theme */
  function applyTheme(t) {
    S.theme = t;
    document.documentElement.dataset.theme = t;
    $('#metaTheme').content = t === 'dark' ? '#0a0b0d' : '#f5f4f1';
    $('#themeBtn').setAttribute('aria-pressed', String(t === 'light'));
    store.set(K.theme, t);
  }

  function toggleTheme(e) {
    const next = S.theme === 'dark' ? 'light' : 'dark';
    const x = e.clientX || innerWidth - 40;
    const y = e.clientY || 32;
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 40;
    const el = document.createElement('div');
    el.className = 'theme-ripple';
    el.style.left = (x - r) + 'px';
    el.style.top = (y - r) + 'px';
    el.style.width = (r * 2) + 'px';
    el.style.height = (r * 2) + 'px';
    el.style.setProperty('--ripple-bg', next === 'light' ? '#f5f4f1' : '#0a0b0d');
    document.body.appendChild(el);
    setTimeout(() => applyTheme(next), 120);
    setTimeout(() => el.remove(), 680);
  }

  /* ---------------------------------------------------------- lab */
  function labStats() {
    if (!S.engine) return;
    const st = engine.stats();
    $('#labItems').textContent = st.items;
    $('#labChars').textContent = st.chars.toLocaleString('ko-KR');
    $('#labSize').textContent = Math.round(st.wasmBytes / 1024);
    $('#labLast').textContent = fmtMs(S.ms).replace('ms', '');
  }

  function labRun(q) {
    if (!S.engine) { $('#labRows').innerHTML = '<div class="crow"><b>엔진을 못 불러왔습니다</b></div>'; return; }
    const res = engine.search(q, 0);
    $('#labRows').innerHTML = res.hits.slice(0, 5).map((h, i) => {
      const it = S.byId.get(h.id);
      return '<div class="crow"><i>' + (i + 1) + '</i><b>' + esc(it ? it.name : h.id) + '</b><s>' + h.s + '</s></div>';
    }).join('') || '<div class="crow"><b>결과 없음</b></div>';
    $('#labMeta').innerHTML = '결과 ' + res.n + '개 · <b>' + res.ms.toFixed(3) + 'ms</b> (' + Math.round(res.ms * 1000) + 'µs)';
    $('#labLast').textContent = fmtMs(res.ms).replace('ms', '');
  }

  /* ---------------------------------------------------------- events */
  function bind() {
    $('#pills').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      S.cat = b.dataset.cat;
      S.favOnly = false;
      $('#favToggle').classList.remove('is-on');
      $('#favToggle').setAttribute('aria-pressed', 'false');
      $$('#pills .pill').forEach((p) => {
        const on = p.dataset.cat === S.cat;
        p.classList.toggle('is-on', on);
        p.setAttribute('aria-selected', String(on));
      });
      movePill();
      render();
    });

    $('#favToggle').addEventListener('click', () => {
      S.favOnly = !S.favOnly;
      const b = $('#favToggle');
      b.classList.toggle('is-on', S.favOnly);
      b.setAttribute('aria-pressed', String(S.favOnly));
      if (S.favOnly) { S.cat = 'all'; $$('#pills .pill').forEach((p) => p.classList.toggle('is-on', p.dataset.cat === 'all')); movePill(); }
      render();
      if (S.favOnly && !S.favs.size) toast('아직 담아둔 게 없습니다. 카드의 하트를 눌러 보세요');
    });

    let qT = 0;
    const onQuery = (v) => {
      S.q = v;
      $('#qClear').hidden = !v;
      clearTimeout(qT);
      qT = setTimeout(render, 40);
    };
    $('#q').addEventListener('input', (e) => onQuery(e.target.value));
    $('#qClear').addEventListener('click', () => { $('#q').value = ''; onQuery(''); $('#q').focus(); });

    $('#sort').addEventListener('change', (e) => {
      S.sort = +e.target.value;
      store.set(K.sort, S.sort);
      render();
    });

    $$('.seg-btn').forEach((b) => b.addEventListener('click', () => {
      S.view = b.dataset.view;
      store.set(K.view, S.view);
      $$('.seg-btn').forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      if (S.view === 'list') { $('#grid').classList.add('is-list'); }
      else { $('#grid').classList.remove('is-list'); }
    }));

    $('#grid').addEventListener('click', (e) => {
      const fav = e.target.closest('[data-fav]');
      if (fav) { toggleFav(fav.dataset.fav); e.stopPropagation(); return; }
      const open = e.target.closest('[data-open]');
      if (open) { openDetail(open.dataset.open); return; }
      const card = e.target.closest('.card');
      if (card) openDetail(card.dataset.id);
    });

    $('#bento').addEventListener('click', (e) => {
      const b = e.target.closest('[data-open]');
      if (b) openDetail(b.dataset.open);
    });

    $('#grid').addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const card = e.target.closest('.card');
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      card.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });

    $('#empty').addEventListener('click', (e) => {
      const q = e.target.closest('[data-query]');
      if (q) { $('#q').value = q.dataset.query; onQuery(q.dataset.query); }
    });
    $('#resetBtn').addEventListener('click', () => {
      $('#q').value = ''; S.q = ''; S.cat = 'all'; S.favOnly = false;
      $('#favToggle').classList.remove('is-on');
      $$('#pills .pill').forEach((p) => p.classList.toggle('is-on', p.dataset.cat === 'all'));
      movePill(); render();
    });

    $('#randomBtn').addEventListener('click', () => {
      const pool = S.items.filter((i) => i.cat !== 'portfolio');
      openDetail(pool[Math.floor(Math.random() * pool.length)].id);
    });

    $('#searchTrigger').addEventListener('click', paletteOpen);
    $('#palette').addEventListener('click', (e) => {
      if (e.target.closest('[data-close-palette]')) { paletteClose(); return; }
      const pick = e.target.closest('[data-pick]');
      if (pick) { paletteClose(); openDetail(pick.dataset.pick); }
    });
    $('#paletteQ').addEventListener('input', (e) => paletteRender(e.target.value));

    // drawer
    $('#drawer').addEventListener('click', (e) => {
      if (e.target.closest('[data-close-drawer]')) { closeDetail(); return; }
      const fav = e.target.closest('[data-fav]');
      if (fav) { toggleFav(fav.dataset.fav); return; }
      const cp = e.target.closest('[data-copy]');
      if (cp) { copyLink(cp.dataset.copy); return; }
      const open = e.target.closest('[data-open]');
      if (open) { e.preventDefault(); openDetail(open.dataset.open); return; }
      const launch = e.target.closest('[data-launch]');
      if (launch) {
        if (launch.getAttribute('href').startsWith('#')) closeDetail();
        else if (!S.recents.includes(launch.dataset.launch)) {
          S.recents.unshift(launch.dataset.launch); S.recents = S.recents.slice(0, 8); store.set(K.recent, S.recents);
        }
      }
    });

    // sheet drag
    (function sheet() {
      const panel = $('#drawerPanel'), handle = $('#sheetHandle');
      let sy = 0, sh = 0, active = false;
      const detents = () => [innerHeight * 0.46, innerHeight * 0.68, innerHeight * 0.94];
      handle.addEventListener('pointerdown', (e) => {
        if (!matchMedia('(max-width:820px)').matches) return;
        active = true; sy = e.clientY; sh = panel.getBoundingClientRect().height;
        panel.classList.add('is-dragging');
        handle.setPointerCapture(e.pointerId);
      });
      handle.addEventListener('pointermove', (e) => {
        if (!active) return;
        const h = Math.min(Math.max(sh + (sy - e.clientY), 140), innerHeight * 0.96);
        panel.style.height = h + 'px';
      });
      handle.addEventListener('pointerup', () => {
        if (!active) return;
        active = false;
        panel.classList.remove('is-dragging');
        const h = panel.getBoundingClientRect().height;
        panel.style.height = '';
        if (h < innerHeight * 0.32) { closeDetail(); return; }
        const d = detents().reduce((a, b) => Math.abs(b - h) < Math.abs(a - h) ? b : a);
        panel.style.setProperty('--sheet-h', d + 'px');
      });
      handle.addEventListener('pointercancel', () => { active = false; panel.classList.remove('is-dragging'); panel.style.height = ''; });
    })();

    $('#themeBtn').addEventListener('click', toggleTheme);

    document.addEventListener('keydown', (e) => {
      const pal = !$('#palette').hidden;
      if (e.key === 'Escape') {
        if (pal) paletteClose();
        else if (!$('#drawer').hidden) closeDetail();
        return;
      }
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); pal ? paletteClose() : paletteOpen(); return; }
      if (pal) {
        if (e.key === 'ArrowDown') { e.preventDefault(); paletteMove(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); paletteMove(-1); }
        else if (e.key === 'Enter') { e.preventDefault(); if (pRows[pIndex]) { paletteClose(); openDetail(pRows[pIndex].it.id); } }
        return;
      }
      if (e.key === '/' && !/^(input|textarea|select)$/i.test(document.activeElement.tagName)) { e.preventDefault(); paletteOpen(); }
    });

    // lab
    $('#choBtn').addEventListener('click', () => {
      const v = $('#choIn').value;
      if (!S.engine) { $('#choOut').textContent = '엔진 대기 중'; return; }
      $('#choOut').textContent = engine.chosung(v) || '—';
    });
    $('#choIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#choBtn').click(); });
    $('#benchBtn').addEventListener('click', () => {
      if (!S.engine) return;
      const seed = S.items.map((i) => i.name).join(' ');
      const iters = 200000;
      const r = engine.bench(seed, iters);
      $('#benchMs').textContent = r.ms.toFixed(1);
      const ops = Math.round((iters * seed.length) / Math.max(r.ms, 0.001) / 1000);
      $('#benchOps').textContent = ops.toLocaleString('ko-KR') + '천 바이트/초 · sum ' + r.sum;
    });
    $('#labBtn').addEventListener('click', () => labRun($('#labQ').value));
    $('#labQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') labRun($('#labQ').value); });

    $('#topBtn').addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));

    // smart header
    let lastY = scrollY, tick = false;
    addEventListener('scroll', () => {
      if (tick) return;
      tick = true;
      requestAnimationFrame(() => {
        const y = scrollY;
        const hdr = $('#hdr');
        hdr.classList.toggle('is-stuck', y > 6);
        if (y > lastY + 8 && y > 160 && $('#palette').hidden && $('#drawer').hidden) hdr.classList.add('is-hidden');
        else if (y < lastY - 8 || y < 120) hdr.classList.remove('is-hidden');
        lastY = y;
        tick = false;
      });
    }, { passive: true });

    addEventListener('resize', () => { movePill(); });
    window.addEventListener('load', movePill);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(movePill);
  }

  /* ---------------------------------------------------------- boot */
  async function boot() {
    S.theme = store.get(K.theme, matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    applyTheme(S.theme);
    S.view = store.get(K.view, 'grid');
    S.sort = store.get(K.sort, 0);
    S.favs = new Set(store.get(K.fav, []));
    S.recents = store.get(K.recent, []);
    $('#year').textContent = new Date().getFullYear();

    try {
      const res = await fetch('./catalog.json');
      const data = await res.json();
      S.items = data.items;
      S.items.forEach((it, i) => {
        S.byId.set(it.id, it);
        it.no = String(i + 1).padStart(2, '0');
      });
    } catch (e) {
      toast('카탈로그를 불러오지 못했습니다');
      return;
    }

    const count = (c) => (c === 'all' ? S.items.length : S.items.filter((i) => i.cat === c).length);
    $('#heroCount').textContent = S.items.length;
    $('#statAll').textContent = S.items.length;
    $('#statWeb').textContent = count('webapp');
    $('#statGame').textContent = count('game');
    $('#statLab').textContent = count('lab');
    $('#statFav').textContent = S.favs.size;

    pills();
    bento();
    $('#sort').value = String(S.sort);
    if (S.view === 'list') {
      $('#grid').classList.add('is-list');
      $$('.seg-btn').forEach((x) => { x.classList.toggle('is-on', x.dataset.view === 'list'); x.setAttribute('aria-pressed', String(x.dataset.view === 'list')); });
    }
    render();
    bind();

    // engine first, then re-render so timings are real
    try {
      $('#liveBadge').classList.add('is-busy');
      await engine.load();
      $('#liveBadge').classList.remove('is-busy');
      render();
      labStats();
      if ($('#choOut').textContent === '—') $('#choOut').textContent = engine.chosung('알바로그');
      labRun('ㅂㄱㅈ');
    } catch (err) {
      $('#liveBadge').classList.add('is-error');
      $('#liveMs').textContent = '엔진 없음 (JS 대체)';
      console.warn('wasm engine failed', err);
    }

    // deep link
    const m = location.hash.match(/^#\/app\/(.+)$/);
    if (m) openDetail(decodeURIComponent(m[1]), false);

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      const reg = () => navigator.serviceWorker.register('./sw.js').catch(() => {});
      if (document.readyState === 'complete') reg();
      else addEventListener('load', reg);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
