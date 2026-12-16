/* =========================================================
   SHIELD LAB · app.js
   학습 데이터(lessons.js) · 실습 데이터(challenges.js) 위에
   새 워크벤치 UI/UX 를 그리는 컨트롤러.
   저장소: localStorage (sl-*)
   ========================================================= */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  /* ── 트랙(책) 정의 ───────────────────────────────── */
  const BOOKS = [
    { n: '전공 기초', s: '수학 · C · 자료구조 · OS · DB · 네트워크', c: '#3b6ea5', d: '정보보호학과가 먼저 배우는 컴퓨터공학 기초. 이산수학, C와 포인터, 자료구조, 컴퓨터구조, 어셈블리, 운영체제, 데이터베이스, 네트워크, 정수론, 파이썬을 다룹니다.' },
    { n: '기초', s: '보안 개념 · 리눅스 · 웹 동작 · 윤리', c: '#1f8f80', d: '보안의 기본 개념과 운영체제·네트워크·웹이 어떻게 돌아가는지, 데이터 표현, 보안 원칙과 윤리를 익힙니다.' },
    { n: '초급', s: '웹 취약점 · 암호 첫걸음 · 개인정보 · 시큐어 코딩', c: '#2f9e5c', d: '가장 흔한 웹 취약점(인증, 접근 제어, XSS, SQL 인젝션 등), 암호와 로그의 첫걸음, 개인정보보호법, 시큐어 코딩입니다.' },
    { n: '중급', s: '서버 공격 · 메모리 · 리버싱 · TLS · 관리체계', c: '#b3762a', d: '서버 쪽 공격, 메모리 구조와 보호 기법, 리버싱, TLS, 네트워크·무선 보안, 관제 실무, ISMS-P와 위험 평가를 다룹니다.' },
    { n: '상급', s: '힙 · ROP · 암호 공격 · 클라우드 · 사고 대응', c: '#b8464b', d: '포맷 스트링·힙·ROP 개념, 암호 구현 실수, OAuth/JWT, 클라우드, 사고 대응, 악성코드 분석, IoT와 블록체인, 보안 평가입니다.' },
    { n: '고급', s: '위협 모델링 · 퍼징 · 공급망 · AI 보안', c: '#6b5a9e', d: '위협 모델링, 커널 보호, 퍼징, 공급망, 탐지 엔지니어링, 제로 트러스트, AI 보안, 책임 있는 공개와 커리어까지입니다.' }
  ];
  const LVN = BOOKS.map((b) => b.n);
  const CATS = [['web', '웹', '웹 해킹'], ['pwn', '시스템', '시스템 해킹'], ['rev', '리버싱', '리버싱'], ['crypto', '암호', '암호학'], ['foren', '포렌식', '포렌식'], ['misc', '기타', '기타']];
  const LCATS = ['전공기초', '기본', '웹', '시스템', '리버싱', '암호', '네트워크', '포렌식', '클라우드', '응용', '관리', '설계'];
  const CNAME = { web: '웹 해킹', pwn: '시스템 해킹', rev: '리버싱', crypto: '암호학', foren: '포렌식', misc: '기타' };
  const CLV = ['', '입문', '초급', '중급', '고급'];
  const PT = [0, 100, 200, 350, 500];
  const HPT = 140;                    // 모의 해킹 미션 1개 점수
  const LEVELS = [[0, '입문자'], [100, '견습생'], [300, '탐험가'], [600, '분석가'], [1000, '버그 헌터'], [1600, '리버서'], [2400, '방어 설계자'], [3500, '화이트햇'], [5000, '레드팀 리더'], [7000, '보안 아키텍트'], [9500, '보안 마스터']];
  const SECRETS = [
    { b: 'RkxBR3tiNHMxY19idTFsZDNyfQ==', h: 'e6b8ad64fb1b910d7d440bb8ce474cd1abef174e65722b88b2c23790a9d140f4' },
    { b: 'RkxBR3tmMXJzdF9zdDNwc19zNGZlfQ==', h: '0fadef63aed3a63c4afb79286cd95a35e539d5d9c5a9d8e7b0c874786e77641e' },
    { b: 'RkxBR3t3M2JfZDNmM25kM3J9', h: '54b12fb6e5a2119db5b70050ae43b0c9f918e9b6854a33636f4eb1f0794fdf97' },
    { b: 'RkxBR3ttM20wcnlfbTRzdDNyfQ==', h: '2296b239b23dba179b861d5ded7d9e7e16ae141ec7dc13e6b8f7c28bcf5ff96b' },
    { b: 'RkxBR3tkMzNwX2QxdjNyfQ==', h: '68382c58e249a1d45101c358cdf0ffcd190762b859ba6598481c85573865d164' },
    { b: 'RkxBR3tzM2N1cjF0eV9zNGczfQ==', h: 'ca539690e6ff0b97daebfbba96db6c79adbfd7cbe7ab8063363f6fa1a313eaa1' }
  ];

  /* ── 저장소 ─────────────────────────────────────── */
  const ld = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const sv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };

  let solved = new Set(ld('sl-solved', []).filter((id) => CH.some((c) => c.id === id)));
  let done = new Set(ld('sl-done', []).filter((id) => LESSONS.some((l) => l.id === id)));
  let known = new Set(ld('sl-known', []));
  let lastId = ld('sl-last', null), pos = ld('sl-pos', {});
  let fsize = ld('sl-fs', 17);
  const R2 = {
    xp: ld('sl-xp', 0), seen: new Set(ld('sl-seen', [])), frag: new Set(ld('sl-frag', [])),
    first: new Set(ld('sl-first', [])), tried: new Set(ld('sl-tried', [])),
    qstreak: ld('sl-qstreak', 0), xpCh: new Set(ld('sl-xpch', [])), books: new Set(ld('sl-books', [])),
    days: ld('sl-days', {}), goal: ld('sl-goal', 5), badges: ld('sl-badges', {}), name: ld('sl-name', ''),
    goalDays: new Set(ld('sl-goaldays', [])), hack: new Set(ld('sl-hack', []))
  };
  const saveAll = () => { sv('sl-solved', [...solved]); sv('sl-done', [...done]); };
  const saveR = () => {
    sv('sl-xp', R2.xp); sv('sl-seen', [...R2.seen]); sv('sl-frag', [...R2.frag]); sv('sl-first', [...R2.first]);
    sv('sl-tried', [...R2.tried]); sv('sl-qstreak', R2.qstreak); sv('sl-xpch', [...R2.xpCh]); sv('sl-books', [...R2.books]);
    sv('sl-days', R2.days); sv('sl-goal', R2.goal); sv('sl-badges', R2.badges); sv('sl-name', R2.name);
    sv('sl-goaldays', [...R2.goalDays]); sv('sl-hack', [...R2.hack]);
  };

  const byId = (id) => LESSONS.find((l) => l.id === id);
  const idxOf = (id) => LESSONS.findIndex((l) => l.id === id);
  const inBook = (b) => LESSONS.filter((l) => l.lv === b);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dkey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const lvOf = (xp) => { let i = 0; while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1][0]) i++; return i; };
  const lvInfo = () => { const i = lvOf(R2.xp), a = LEVELS[i][0], b = LEVELS[i + 1] ? LEVELS[i + 1][0] : a; return { i, t: LEVELS[i][1], cur: R2.xp - a, need: b - a, max: !LEVELS[i + 1] }; };
  const hackProg = () => (window.HACKLAB && HACKLAB.progress) ? HACKLAB.progress() : { solved: 0, total: 6 };
  const points = () => CH.filter((c) => solved.has(c.id)).reduce((a, c) => a + PT[c.l], 0) + R2.xp + hackProg().solved * HPT;

  function streak() {
    let d = new Date();
    if (!R2.days[dkey(d)]) d = addDays(d, -1);
    let n = 0, lastRest = -99, miss = 0;
    for (let k = 0; k < 400; k++) {
      const has = R2.days[dkey(d)];
      if (has) { n++; miss = 0; }
      else { if (miss || k - lastRest < 7 || n === 0) break; lastRest = k; miss = 1; }
      d = addDays(d, -1);
    }
    return n;
  }
  function piecesOf(b) {
    const s = SECRETS[b].b, ls = inBook(b), n = ls.length, base = Math.floor(s.length / n), ex = s.length % n;
    let p = 0;
    return ls.map((l, k) => { const len = base + (k < ex ? 1 : 0), c = s.slice(p, p + len); p += len; return { lid: l.id, c }; });
  }
  const fragOf = (l) => piecesOf(l.lv).find((p) => p.lid === l.id).c;
  const hsh = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  SECRETS.forEach((s, b) => CH.push({
    id: 's' + b, c: 'misc', l: 3, secret: b, n: `${b + 1}권 비밀 문제`, d: `${b + 1}권 ${LVN[b]}에서 모은 조각으로 푸는 문제.`, h: s.h,
    story: `${b + 1}권의 각 장에 숨어 있던 조각을 장 순서대로 이어 붙이면 Base64 문자열이 됩니다. 디코딩해서 나온 플래그를 제출하세요.`,
    lab: `<label>모은 조각 (장 순서)</label><pre id="frags"></pre>${b64Tool}`,
    setup: (r) => { b64Setup(r); const ps = piecesOf(b); r.querySelector('#frags').textContent = ps.map((p, k) => `${String(k + 1).padStart(2, ' ')}장  ${R2.frag.has(p.lid) ? p.c : '??'}`).join('\n') + '\n\n이어 붙이기: ' + ps.map((p) => R2.frag.has(p.lid) ? p.c : '??').join(''); },
    hint: '조각을 순서대로 이어 붙인 문자열 전체를 Base64 디코더에 넣어 보세요.',
    lesson: '흩어진 단서를 모아 순서대로 조립하는 건 포렌식과 CTF의 기본기입니다.'
  }));
  const secretOpen = (b) => piecesOf(b).every((p) => R2.frag.has(p.lid)) || solved.has('s' + b);

  /* ── 피드백 ─────────────────────────────────────── */
  let toastTimer = null;
  function toast(msg, big) {
    const box = $('#toasts'); if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast' + (big ? ' big' : '');
    el.textContent = msg;
    box.appendChild(el);
    while (box.children.length > 3) box.firstElementChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 220); }, big ? 2800 : 2000);
  }
  function flyXP(n, el) {
    if (!el || !el.getBoundingClientRect) return;
    const r = el.getBoundingClientRect(), s = document.createElement('div');
    s.className = 'xpfly'; s.textContent = `+${n} XP`;
    s.style.left = (r.left + r.width / 2 - 22) + 'px'; s.style.top = (r.top - 4) + 'px';
    document.body.appendChild(s); setTimeout(() => s.remove(), 1150);
  }
  function award(n, why, el) {
    const before = lvOf(R2.xp);
    R2.xp += n; saveR(); refreshChrome();
    if (el) flyXP(n, el); else if (why) toast(`${why} · +${n} XP`);
    const after = lvOf(R2.xp);
    if (after > before) setTimeout(() => toast(`레벨 업! Lv.${after + 1} ${LEVELS[after][1]}`, true), el ? 480 : 1200);
  }
  function countPage() {
    const k = dkey(); R2.days[k] = (R2.days[k] || 0) + 1;
    if (R2.days[k] === R2.goal && !R2.goalDays.has(k)) { R2.goalDays.add(k); saveR(); setTimeout(() => { award(20, '오늘 목표 달성'); checkBadges(); }, 650); }
    saveR();
  }

  /* ── 배지 ───────────────────────────────────────── */
  const BADGES = [
    ['page1', '첫 쪽', '첫 쪽을 넘겼어요', '#1f8f80', () => R2.seen.size >= 1],
    ['ch1', '첫 장 완독', '장 하나를 끝까지', '#2f9e5c', () => done.size >= 1],
    ['ch10', '열 장', '10장 완독', '#2f9e5c', () => done.size >= 10],
    ['ch30', '서른 장', '30장 완독', '#2f9e5c', () => done.size >= 30],
    ['chall', '완독왕', '61장 전부 완독', '#c9a227', () => done.size >= LESSONS.length],
    ['book1', '첫 트랙', '트랙 한 권 완독', '#c9a227', () => R2.books.size >= 1],
    ['book6', '전 트랙', '여섯 트랙 모두 완독', '#c9a227', () => R2.books.size >= 6],
    ['q10', '명사수', '퀴즈 10개 연속 정답', '#e0565f', () => R2.qstreak >= 10],
    ['qbook', '완벽한 트랙', '한 트랙 퀴즈 모두 한 번에', '#e0565f', () => BOOKS.some((b, i) => inBook(i).every((l) => R2.first.has(l.id)))],
    ['frag1', '보물 발견', '첫 플래그 조각', '#8b7bd8', () => R2.frag.size >= 1],
    ['fragb', '조각 수집가', '한 트랙의 조각 전부', '#8b7bd8', () => BOOKS.some((b, i) => piecesOf(i).every((p) => R2.frag.has(p.lid)))],
    ['sec1', '비밀 해제', '비밀 문제 첫 해결', '#8b7bd8', () => SECRETS.some((s, i) => solved.has('s' + i))],
    ['st3', '3일 연속', '3일 연속 학습', '#b3762a', () => streak() >= 3],
    ['st7', '일주일', '7일 연속 학습', '#b3762a', () => streak() >= 7],
    ['st30', '한 달', '30일 연속 학습', '#b3762a', () => streak() >= 30],
    ['goal1', '오늘 목표', '오늘 목표 첫 달성', '#b3762a', () => R2.goalDays.size >= 1],
    ['night', '올빼미', '자정~새벽 4시 학습', '#3b6ea5', () => false],
    ['early', '아침형', '새벽 5~7시 학습', '#3b6ea5', () => false],
    ['card50', '카드 50장', '용어 카드 50장 외움', '#1f8f80', () => known.size >= 50],
    ['chal1', '첫 해킹', '실습 문제 첫 해결', '#e0565f', () => CH.some((c) => c.secret === undefined && solved.has(c.id))],
    ['chalall', '실습 정복', '기본 실습 14문제 전부', '#e0565f', () => CH.filter((c) => c.secret === undefined).every((c) => solved.has(c.id))],
    ['hack1', '첫 침투', '모의 해킹 미션 첫 성공', '#2ee6a8', () => R2.hack.size >= 1],
    ['hack6', '풀 침투', '모의 해킹 6개 전부', '#5ec8f7', () => R2.hack.size >= 6],
    ['lv5', 'Lv.5', '레벨 5 달성', '#14181b', () => lvOf(R2.xp) >= 4],
    ['lv10', 'Lv.10', '레벨 10 달성', '#14181b', () => lvOf(R2.xp) >= 9]
  ];
  const BICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z"/></svg>';
  function checkBadges() {
    const h = new Date().getHours(), extra = { night: h < 4, early: h >= 5 && h < 7 };
    BADGES.forEach(([id, n, , , test]) => {
      if (R2.badges[id]) return;
      if ((extra[id] && R2.seen.size) || (!(id in extra) && test())) { R2.badges[id] = dkey(); saveR(); setTimeout(() => toast(`새 배지 · ${n}`, true), 320); }
    });
  }

  /* ── 상단/레일 크롬 ─────────────────────────────── */
  function refreshChrome() {
    const L = lvInfo();
    const xLv = $('#xLv'), xBar = $('#xBar'), xXp = $('#xXp');
    if (xLv) xLv.textContent = `Lv.${L.i + 1}`;
    if (xBar) xBar.style.width = (L.max ? 100 : (L.cur / L.need) * 100) + '%';
    if (xXp) xXp.textContent = R2.xp.toLocaleString('ko-KR') + ' XP';
    const rl = $('#railLevel');
    if (rl) rl.innerHTML = `<div class="rl-top"><b>Lv.${L.i + 1} ${L.t}</b><small>${R2.xp.toLocaleString('ko-KR')}</small></div>
      <div class="rl-bar"><i style="width:${L.max ? 100 : (L.cur / L.need) * 100}%"></i></div>
      <p>${L.max ? '최고 레벨' : `다음 레벨까지 ${(L.need - L.cur).toLocaleString('ko-KR')} XP`}</p>`;
    const sn = $('#streakNum'); if (sn) sn.textContent = streak();
    const nl = $('#navLearnCount'); if (nl) nl.textContent = `${done.size}/${LESSONS.length}`;
    const np = $('#navPracticeCount'); if (np) np.textContent = String(solved.size);
  }

  /* ── 페이지 머리 ────────────────────────────────── */
  const phead = (h1, lead, aside) => `<div class="phead"><div><h1>${h1}</h1>${lead ? `<p>${lead}</p>` : ''}</div>${aside || ''}</div>`;

  /* ── 홈 대시보드 ────────────────────────────────── */
  function trackRow(i, pressed) {
    const b = BOOKS[i], ls = inBook(i), d = ls.filter((l) => done.has(l.id)).length, pct = Math.round(d / ls.length * 100);
    return `<button type="button" class="trackrow${R2.books.has(i) ? ' done' : ''}${pressed ? ' on' : ''}" data-b="${i}" style="--tc:${b.c}" aria-pressed="${!!pressed}">
      <span class="tk-no">${String(i + 1).padStart(2, '0')}</span>
      <span class="tk-main"><span class="tk-name">${b.n}<small>${b.s.split(' · ')[0]}</small></span>
        <span class="tk-bar"><i style="width:${pct}%"></i></span></span>
      <span class="tk-pct">${pct}%<small>${d}/${ls.length}장</small></span></button>`;
  }
  const chapterRow = (l, cur) => `<a class="chapter${done.has(l.id) ? ' done' : ''}${cur ? ' cur' : ''}" href="#lesson-${l.id}">
      <span class="num">${done.has(l.id) ? '✓' : (l.lv + 1) + '-' + (inBook(l.lv).indexOf(l) + 1)}</span>
      <span><b>${esc(l.t)}</b><p>${esc(l.sum)}</p></span>
      <span class="c-tags"><em>${esc(l.cat)}</em><em>${l.min}분</em></span></a>`;
  const chCard = (l, meta) => `<a class="chrow" href="#lesson-${l.id}">
      <span><span class="c-meta">${meta || `${l.lv + 1}트랙 · ${esc(l.cat)} · ${l.min}분`}</span><b>${esc(l.t)}</b><p>${esc(l.sum)}</p></span>
      <span class="go">›</span></a>`;

  function renderHome() {
    const cont = $('#vHome'); if (!cont) return;
    const L = lvInfo(), st = streak(), tc = R2.days[dkey()] || 0, bc = BADGES.filter((b) => R2.badges[b[0]]).length;
    const hp = hackProg();
    let next = LESSONS.find((l) => !done.has(l.id)) || LESSONS[0];
    let cur = lastId && byId(lastId);
    const contCh = cur && !done.has(cur.id) ? cur : (next || cur);
    const readPct = contCh ? Math.round(((done.has(contCh.id) ? 1 : (pos[contCh.id] ? 0.4 : 0.05)) * 100)) : 0;
    const wk = [...Array(7)].map((_, k) => { const d = addDays(new Date(), k - 6); return { on: !!R2.days[dkey(d)], l: '일월화수목금토'[d.getDay()] }; });
    const nx = LESSONS.filter((l) => !done.has(l.id)).slice(0, 3);

    cont.innerHTML = `<div class="dash">
      <section class="hero-card">
        <span class="hero-eyebrow">● ${done.has(contCh.id) ? '다음 학습' : '이어 학습'} · ${contCh.lv + 1}트랙 ${esc(LVN[contCh.lv])}</span>
        <h1>${esc(contCh.t)}</h1>
        <p>${esc(contCh.sum)}</p>
        <div class="hero-meta"><span>${esc(contCh.cat)}</span><span>${contCh.min}분</span><span>${(inBook(contCh.lv).indexOf(contCh) + 1)}/${inBook(contCh.lv).length}장</span><span>${done.size}/${LESSONS.length} 완독</span></div>
        <div class="hero-prog"><div class="bar"><i style="width:${readPct}%"></i></div><span>${readPct}%</span></div>
        <div class="hero-actions">
          <a class="btn primary" href="#lesson-${contCh.id}">${done.has(contCh.id) ? '다음 장 열기' : '계속 읽기'} <span aria-hidden="true">→</span></a>
          <a class="btn ghost" href="#learn">트랙 전체 보기</a>
        </div>
      </section>

      <aside class="today-card">
        <div class="today-head"><b>오늘의 학습</b><span>${dkey().slice(5).replace('-', '.')}</span></div>
        <div class="goal-line"><span>읽은 쪽</span><span><b>${tc}</b> / ${R2.goal}</span></div>
        <div class="goalset" role="group" aria-label="하루 목표">${[3, 5, 10, 20].map((n) => `<button type="button" data-goal="${n}" aria-pressed="${R2.goal === n}">${n}</button>`).join('')}</div>
        <div class="bar"><i style="width:${Math.min(100, tc / R2.goal * 100)}%"></i></div>
        <div>
          <div class="wk">${wk.map((d) => `<i class="${d.on ? 'on' : ''}"></i>`).join('')}</div>
          <div class="wk-lbl">${wk.map((d) => `<span>${d.l}</span>`).join('')}</div>
        </div>
        <div class="streak-line">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3c3.2 3.4 5.5 5.9 5.5 9.2A5.5 5.5 0 016.5 12C6.5 8.7 8.8 6.2 12 3z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>
          연속 <b>${st}</b>일 · 배지 <b>${bc}</b>/${BADGES.length}
        </div>
      </aside>

      <div class="kpis">
        <div class="kpi k-acc"><span class="k-lb">레벨</span><div class="k-val">${L.i + 1}<i>${L.t}</i></div><div class="bar"><i style="width:${L.max ? 100 : L.cur / L.need * 100}%"></i></div><div class="k-sub">${L.max ? '최고 레벨' : `${(L.need - L.cur).toLocaleString('ko-KR')} XP 남음`}</div></div>
        <div class="kpi"><span class="k-lb">완독한 장</span><div class="k-val">${done.size}<i>/ ${LESSONS.length}</i></div><div class="bar"><i style="width:${done.size / LESSONS.length * 100}%"></i></div><div class="k-sub">트랙 ${R2.books.size}/6 완료</div></div>
        <div class="kpi"><span class="k-lb">플래그 조각</span><div class="k-val">${R2.frag.size}<i>/ ${LESSONS.length}</i></div><div class="bar"><i style="width:${R2.frag.size / LESSONS.length * 100}%"></i></div><div class="k-sub">챕터에 숨어 있어요</div></div>
        <div class="kpi"><span class="k-lb">모의 침투</span><div class="k-val">${hp.solved}<i>/ ${hp.total}</i></div><div class="bar"><i style="width:${hp.solved / hp.total * 100}%"></i></div><div class="k-sub">실전 샌드박스</div></div>
      </div>

      <div class="panels">
        <section class="panel">
          <div class="panel-head"><h2>트랙</h2><a href="#learn">전체 보기</a></div>
          <div class="tracklist">${BOOKS.map((b, i) => trackRow(i)).join('')}</div>
        </section>
        <section class="panel">
          <div class="panel-head"><h2>다음에 읽을 장</h2><a href="#learn">서재</a></div>
          <div class="chlist">${nx.length ? nx.map((l) => chCard(l)).join('') : '<div class="empty"><b>모든 장을 읽었어요</b><span>실습 문제로 넘어가 보세요.</span></div>'}</div>
          <div class="panel-head" style="margin-top:14px"><h2>모의 해킹</h2><a href="#hack">입장</a></div>
          <a class="hackpromo" href="#hack">
            <span class="hp-ic"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 17l5.5-5.5M14.5 6.5L20 12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="17.5" cy="5.5" r="2.2" stroke="currentColor" stroke-width="1.8"/></svg></span>
            <div><b>모의 타깃 · NEXUS STORE</b><small>6개 취약점 · 인스펙터 · 방어 코드</small>
              <span class="pips">${[...Array(hp.total)].map((_, k) => `<i class="${k < hp.solved ? 'on' : ''}"></i>`).join('')}</span></div>
            <span class="go">›</span>
          </a>
        </section>
      </div>

      <section class="panel rules">
        <div class="panel-head"><h2>꼭 지켜야 할 이용 규칙</h2><span class="tagline">연습장 밖으로 나가지 않기</span></div>
        <div class="rgrid">
          <div><h3><svg viewBox="0 0 24 24" fill="none"><path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" stroke="currentColor" stroke-width="1.8"/></svg>허가된 대상만</h3><p>이 사이트의 실습과 내 PC의 환경 외에는 시도하지 않습니다.</p></div>
          <div><h3><svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.8"/><path d="M12 8v5m0 3h.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>풀이는 끝난 뒤에</h3><p>진행 중인 대회 문제의 플래그와 풀이는 공유하지 않습니다.</p></div>
          <div><h3><svg viewBox="0 0 24 24" fill="none"><path d="M4 12h16M12 4v16" stroke="currentColor" stroke-width="1.8"/></svg>과한 요청 금지</h3><p>공용 문제 서버에 과도한 요청이나 자동 스캐너를 돌리지 않습니다.</p></div>
          <div><h3><svg viewBox="0 0 24 24" fill="none"><path d="M5 12l4 4 10-10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>찾으면 제보</h3><p>실제 서비스의 취약점을 발견하면 운영사에 비공개로 알립니다.</p></div>
        </div>
      </section>
    </div>`;
    refreshChrome();
  }

  /* ── 트랙 · 챕터 (learn) ───────────────────────── */
  let bk = 0, lcat = 'all', lstat = 'all';
  function renderLearn() {
    const cont = $('#vLearn'); if (!cont) return;
    const b = BOOKS[bk], pool = LESSONS.filter((l) => (bk < 0 || l.lv === bk) && (lcat === 'all' || l.cat === lcat) && (lstat === 'all' || (lstat === 'done') === done.has(l.id)));
    const d = pool.filter((l) => done.has(l.id)).length;
    const first = pool.find((l) => !done.has(l.id)) || pool[0];
    const ps = b ? piecesOf(bk) : null;
    const gN = ps ? ps.filter((p) => R2.frag.has(p.lid)).length : 0;
    cont.innerHTML = `${phead('트랙 · 챕터', '정보보호학과 커리큘럼 순서대로 6개 트랙 61개 챕터. 트랙을 고르면 장 목록이 열립니다.',
      `<div class="chips"><button class="chip" type="button" data-st="all" aria-pressed="${lstat === 'all'}">모든 장</button><button class="chip" type="button" data-st="todo" aria-pressed="${lstat === 'todo'}">안 읽은 장</button><button class="chip" type="button" data-st="done" aria-pressed="${lstat === 'done'}">읽은 장</button></div>`)}
      <div class="filterbar"><div class="scroller" id="catChips">
        <button class="chip" type="button" data-c="all" aria-pressed="${lcat === 'all'}">전체 분야</button>
        ${LCATS.map((c) => `<button class="chip" type="button" data-c="${c}" aria-pressed="${lcat === c}">${c}</button>`).join('')}
      </div></div>
      <div class="learn-grid">
        <div class="learn-side"><div class="tracklist">${BOOKS.map((x, i) => trackRow(i, bk === i)).join('')}</div></div>
        <div class="track-main">
          <div class="track-head" style="--tc:${b ? b.c : 'var(--acc)'}">
            <div class="th-top"><div><span class="tagline">${b ? 'TRACK ' + String(bk + 1).padStart(2, '0') : 'ALL TRACKS'}</span>
              <h2 style="margin-top:4px">${b ? b.n : esc(lcat) + ' 분야'}</h2>
              <p>${b ? b.d : `여러 트랙에 흩어진 ${esc(lcat)} 분야 챕터를 모았습니다.`}</p></div>
              ${b && R2.books.has(bk) ? '<span class="chip" aria-pressed="true" style="cursor:default">완독</span>' : ''}</div>
            <div class="th-meta"><span>완독 <b>${d}/${pool.length}</b></span><span>비밀 조각 <b>${gN}/${ps ? ps.length : 0}</b></span></div>
            ${ps ? `<div class="frag-pips">${ps.map((p) => `<i class="${R2.frag.has(p.lid) ? 'on' : ''}"></i>`).join('')}</div>` : ''}
            <div class="th-actions">
              ${first ? `<a class="btn primary" href="#lesson-${first.id}">${d && d < pool.length ? '이어 읽기' : d === pool.length ? '처음부터 다시' : '읽기 시작'}</a>` : ''}
              ${b && secretOpen(bk) ? `<button class="btn ghost" type="button" data-open="s${bk}">${solved.has('s' + bk) ? '✓ 비밀 문제 다시 보기' : '비밀 문제 풀기'}</button>` : ''}
              ${b && R2.books.has(bk) ? `<button class="btn ghost" type="button" data-cert="${bk}">수료증 보기</button>` : ''}
            </div>
          </div>
          <div class="chapter-rows">${pool.length ? pool.map((l) => chapterRow(l, first && first.id === l.id && !done.has(l.id))).join('') : '<div class="empty"><b>조건에 맞는 장이 없어요</b><span>필터를 바꿔 보세요.</span></div>'}</div>
        </div>
      </div>`;
  }

  /* ── 읽기(reader) ──────────────────────────────── */
  let cur = null, curSecs = [], curPg = -1, secObs = null;
  function sectionsOf(l) {
    const S = [];
    const fi = hsh(l.id) % l.sec.length, hv = hsh(l.id + '#');
    S.push({ t: '이 장의 시작', html: `<header class="doc-head" style="--tc:${BOOKS[l.lv].c}">
        <span class="kick">TRACK ${String(l.lv + 1).padStart(2, '0')} · ${esc(LVN[l.lv])} · ${inBook(l.lv).indexOf(l) + 1}/${inBook(l.lv).length}장</span>
        <h1>${esc(l.t)}</h1>
        <div class="sum">${esc(l.sum)}</div>
        <div class="doc-meta"><span>${esc(l.cat)}</span><span>${l.min}분</span><span>${l.sec.length + 3}개 블록</span>${done.has(l.id) ? '<span class="ok">✓ 완독</span>' : ''}${R2.frag.has(l.id) ? '<span class="ok">◆ 조각 획득</span>' : '<span class="tip">◆ 이 장에 조각이 숨어 있어요</span>'}</div>
      </header>` });
    l.sec.forEach((s, k) => {
      const hasFrag = k === fi && !R2.frag.has(l.id);
      S.push({
        t: s[0], html: `<section class="sec" data-sec="${k + 1}">
          <h2><span class="sn">${String(k + 1).padStart(2, '0')}</span>${esc(s[0])}</h2>
          <p>${esc(s[1])}</p>
          ${hasFrag ? `<button class="fragbtn" type="button" aria-label="숨은 플래그 조각" style="right:${8 + (hv >> 7) % 14}%;bottom:${14 + hv % 26}%"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M6 21V4m0 1h11l-3 4 3 4H6"/></svg></button>` : ''}
        </section>`
      });
    });
    if (l.code) S.push({
      t: '취약 코드 vs 방어 코드', html: `<section class="sec" data-sec="code">
        <h2><span class="sn">⌘</span>취약한 코드 vs 안전한 코드</h2>
        <div class="cmp">
          <div class="col bad"><div class="col-head"><span>✕ ${esc(l.code.bl)}</span><button class="cpbtn" type="button" data-copy>복사</button></div><pre>${esc(l.code.bad)}</pre></div>
          <div class="col good"><div class="col-head"><span>✓ ${esc(l.code.gl)}</span><button class="cpbtn" type="button" data-copy>복사</button></div><pre>${esc(l.code.good)}</pre></div>
        </div></section>`
    });
    if (l.terms) S.push({
      t: '핵심 용어', html: `<section class="sec terms" data-sec="terms">
        <h2><span class="sn">Aa</span>이 장의 용어 ${l.terms.length}</h2>
        <div class="tgrid">${l.terms.map(([t, d]) => `<div class="tcard2"><b>${esc(t)}</b><span>${esc(d)}</span></div>`).join('')}</div>
        <div class="pbtns"><a class="pbtn" href="#cards" data-deck="${l.lv}">이 트랙 카드로 복습 →</a></div></section>`
    });
    S.push({
      t: '확인 퀴즈', html: `<section class="sec quiz" data-sec="quiz">
        <h2><span class="sn">?</span>${esc(l.quiz.q)}</h2>
        <div class="opts">${l.quiz.o.map((o, k) => `<button class="opt" type="button" data-k="${k}">${esc(o)}</button>`).join('')}</div>
        <div class="why" id="why"></div></section>`
    });
    const rel = (l.go || []).map((c) => CH.find((x) => x.id === c)).filter(Boolean);
    const nx = LESSONS[idxOf(l.id) + 1];
    S.push({
      t: '마무리', html: `<section class="sec finish" data-sec="finish">
        <h2><span class="sn">✓</span>마무리</h2>
        ${done.has(l.id) ? `<div class="stamp" aria-hidden="true">완독<small>${dkey().slice(5).replace('-', '.')}</small></div>` : ''}
        <div class="donebox${done.has(l.id) ? ' ok' : ''}" id="donebox"><span class="big">${done.has(l.id) ? '✓' : '?'}</span>
          <div><b>${done.has(l.id) ? '이 장을 끝냈어요' : '퀴즈를 맞히면 완료됩니다'}</b>
          <div><button type="button" class="lnk" id="doneBtn">${done.has(l.id) ? '완료 취소' : '퀴즈 없이 완료로 표시'}</button></div></div></div>
        ${rel.length ? `<b style="display:block;margin-top:16px;font-size:13px;color:var(--ink)">이 원리로 직접 풀어 보기</b>
          <div class="pbtns">${rel.map((c) => `<button class="pbtn${solved.has(c.id) ? ' done' : ''}" type="button" data-open="${c.id}">${solved.has(c.id) ? '✓ ' : ''}${esc(c.n)} · ${CLV[c.l]}</button>`).join('')}</div>` : ''}
        <a class="nextch" href="#practice"><small>실전으로</small><b>실습 문제에서 직접 공격해 보기 →</b></a>
        ${nx ? `<a class="nextch" href="#lesson-${nx.id}"><small>${nx.lv !== l.lv ? '다음 트랙 · ' + (nx.lv + 1) + ' ' + LVN[nx.lv] : '다음 장'}</small><b>${esc(nx.t)} →</b></a>` : ''}
      </section>`
    });
    return S;
  }
  function renderLesson(id) {
    const l = byId(id);
    if (!l) { location.hash = 'learn'; return; }
    cur = l; lastId = id; sv('sl-last', id);
    curSecs = sectionsOf(l);
    const max = curSecs.length - 1;
    curPg = Math.min(pos[id] || 0, max);
    const cont = $('#vLesson');
    cont.innerHTML = `<div class="reader" style="--tc:${BOOKS[l.lv].c}">
      <div class="reader-bar">
        <a class="rb-back" href="#learn-${l.lv}">‹ 트랙</a>
        <div class="rb-title"><small>TRACK ${String(l.lv + 1).padStart(2, '0')} · ${esc(LVN[l.lv])}</small><b>${esc(l.t)}</b></div>
        <div class="rb-tools">
          <button type="button" id="tocBtn">목차</button>
          <div class="seg" role="group" aria-label="글자 크기">
            <button type="button" data-fs="-1" aria-label="글자 작게">가−</button>
            <button type="button" data-fs="1" aria-label="글자 크게">가+</button>
          </div>
          <button type="button" data-snd aria-pressed="false" id="sndBtn" title="페이지 넘김 소리">소리</button>
        </div>
        <div class="rb-progress"><i id="rpBar" style="width:0%"></i></div>
      </div>
      <div class="reader-body">
        <article class="doc" id="doc">${curSecs.map((s, k) => `<div class="block" data-pg="${k}">${s.html}</div>`).join('')}</article>
        <aside class="doc-aside">
          <div class="toc-inline" id="inlineToc"><b>이 장의 목차</b>${curSecs.map((s, k) => `<button type="button" data-goto="${k}" class="${k === curPg ? 'cur' : ''}"><small>${String(k + 1).padStart(2, '0')}</small><span>${esc(s.t)}</span></button>`).join('')}</div>
          <div class="toc-inline"><b>같은 트랙</b>${inBook(l.lv).map((x, k) => `<a href="#lesson-${x.id}" class="${x.id === l.id ? 'cur' : ''}"><small>${done.has(x.id) ? '✓' : k + 1}</small><span>${esc(x.t)}</span></a>`).join('')}</div>
        </aside>
      </div>
    </div>`;
    curSecs.forEach((s, k) => { if (R2.seen.has(l.id + ':' + k)) return; });
    bindReaderScroll();
    goPg(curPg, true);
    document.body.classList.add('reading');
  }
  function bindReaderScroll() {
    if (secObs) secObs.disconnect();
    const blocks = $$('#doc .block'); if (!blocks.length || !('IntersectionObserver' in window)) return;
    secObs = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        const k = +en.target.dataset.pg;
        if (k === curPg) return;
        curPg = k; markSeen();
      });
    }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
    blocks.forEach((b) => secObs.observe(b));
  }
  function markSeen() {
    if (!cur) return;
    pos[cur.id] = curPg; sv('sl-pos', pos);
    const key = cur.id + ':' + curPg;
    if (!R2.seen.has(key)) {
      R2.seen.add(key); countPage();
      const xp = 2 + curPg * 2 + (curPg === curSecs.length - 1 ? 10 : 0);
      award(xp, null, $('#rpBar'));
      checkBadges();
    }
    $('#rpBar').style.width = ((curPg + 1) / curSecs.length * 100) + '%';
    $$('#inlineToc button').forEach((b) => b.classList.toggle('cur', +b.dataset.goto === curPg));
  }
  function goPg(k, silent) {
    if (!cur) return;
    k = Math.max(0, Math.min(curSecs.length - 1, k));
    const blk = $$('#doc .block')[k];
    if (blk) {
      const top = blk.getBoundingClientRect().top + window.scrollY - 128;
      window.scrollTo({ top, behavior: silent ? 'auto' : 'smooth' });
    }
    curPg = k; markSeen();
  }
  function pageSound() { /* 장을 넘길 때의 짧은 종이 소리 */ }
  function updDone() {
    const db = $('#donebox'); if (!db || !cur) return;
    const on = done.has(cur.id);
    db.className = 'donebox' + (on ? ' ok' : '');
    db.querySelector('.big').textContent = on ? '✓' : '?';
    db.querySelector('b').textContent = on ? '이 장을 끝냈어요' : '퀴즈를 맞히면 완료됩니다';
    $('#doneBtn').textContent = on ? '완료 취소' : '퀴즈 없이 완료로 표시';
  }
  function markDone(on) {
    if (!cur) return;
    const l = cur, fresh = on && !done.has(l.id);
    if (on) done.add(l.id); else done.delete(l.id);
    saveAll(); refreshChrome();
    if (!on) toast('완료를 취소했어요');
    updDone();
    if (fresh) {
      const fin = $('.sec.finish');
      if (fin && !fin.querySelector('.stamp')) fin.insertAdjacentHTML('afterbegin', `<div class="stamp" aria-hidden="true">완독<small>${dkey().slice(5).replace('-', '.')}</small></div>`);
      onChapterDone(l, $('#doneBtn'));
    }
    if (fresh && cur.id) renderHomeQuiet();
  }
  function renderHomeQuiet() {
    if (view === 'home') renderHome();
    refreshChrome();
  }
  function onChapterDone(l, el) {
    if (!R2.xpCh.has(l.id)) { R2.xpCh.add(l.id); saveR(); award(30, '장 완독', el); }
    const b = l.lv;
    if (!R2.books.has(b) && inBook(b).every((x) => done.has(x.id))) {
      R2.books.add(b); R2.badges['book_' + b] = dkey(); saveR();
      setTimeout(() => { award(300, `${b + 1}트랙 완독`); showCert(b); }, 700);
    }
    checkBadges();
  }

  /* ── 카드 복습 ─────────────────────────────────── */
  const TERMS = LESSONS.flatMap((l) => (l.terms || []).map((t, k) => ({ key: l.id + ':' + k, t: t[0], d: t[1], lid: l.id, lv: l.lv, lt: l.t })));
  let deck = -1, queue = [], flipped = false;
  function buildQueue() {
    const only = $('#onlyNew') ? $('#onlyNew').checked : true;
    queue = TERMS.filter((t) => (deck < 0 || t.lv === deck) && (!only || !known.has(t.key)));
    for (let i = queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [queue[i], queue[j]] = [queue[j], queue[i]]; }
    flipped = false;
  }
  function renderCards(rebuild) {
    const cont = $('#vCards'); if (!cont) return;
    if (rebuild) buildQueue();
    const all = TERMS.filter((t) => deck < 0 || t.lv === deck), kn = all.filter((t) => known.has(t.key)).length;
    let body;
    if (!queue.length) {
      body = `<div class="fdone"><b>${kn === all.length ? '이 덱을 모두 외웠어요' : '이번 덱을 다 봤어요'}</b>
        <p>모르는 카드만 다시 보거나, 처음부터 전부 다시 볼 수 있어요.</p>
        <div class="ftools"><button type="button" data-act="again">모르는 카드 다시</button><button type="button" data-act="reset">외운 기록 지우고 처음부터</button></div></div>`;
    } else {
      const c = queue[0];
      body = `<div class="fcount"><span>외운 카드 ${kn} / ${all.length}</span><span>남은 카드 ${queue.length}</span></div>
        <div class="fbar bar"><i style="width:${all.length ? kn / all.length * 100 : 0}%"></i></div>
        <div class="flash${flipped ? ' on' : ''}" id="flash" role="button" tabindex="0" aria-label="카드 뒤집기" style="--bk:${BOOKS[c.lv].c}">
          <div class="inner">
            <div class="face front"><small>TRACK ${String(c.lv + 1).padStart(2, '0')} · ${esc(c.lt)}</small><div class="term">${esc(c.t)}</div><div class="tap">눌러서 뜻 보기 · Space</div></div>
            <div class="face back"><small>${esc(c.t)}</small><div class="def">${esc(c.d)}</div><a href="#lesson-${c.lid}">이 용어가 나온 장 읽기 →</a></div>
          </div></div>
        <div class="fbtns"><button type="button" data-act="no">다시 볼래요 · ←</button><button type="button" class="k" data-act="yes">알아요 · →</button></div>
        <div class="ftools"><button type="button" data-act="shuffle">섞기</button></div>`;
    }
    cont.innerHTML = `${phead('카드 복습', '챕터에 나온 용어 카드. 눌러서 뒤집고 아는 카드는 덱에서 빼면, 모르는 카드가 다시 돌아옵니다.',
      `<div class="chips"><button class="chip" type="button" data-d="-1" aria-pressed="${deck < 0}">전체</button>${BOOKS.map((b, i) => `<button class="chip" type="button" data-d="${i}" aria-pressed="${deck === i}">${i + 1} ${b.n}</button>`).join('')}</div>`)}
      <div class="deckrow"><span class="tagline">${deck < 0 ? '전체 트랙' : BOOKS[deck].n} · ${TERMS.length}개 용어</span>
        <label class="switch"><input type="checkbox" id="onlyNew" ${ld('sl-onlynew', true) ? 'checked' : ''}> 아는 카드 빼기</label></div>
      <div class="fstage">${body}</div>`;
    const on = $('#onlyNew');
    if (on) on.addEventListener('change', () => { sv('sl-onlynew', on.checked); renderCards(true); });
  }
  function cardAct(a) {
    if (a === 'flip') { flipped = !flipped; const f = $('#flash'); if (f) f.classList.toggle('on', flipped); return; }
    if (a === 'yes' && queue.length) { known.add(queue.shift().key); sv('sl-known', [...known]); flipped = false; renderCards(); checkBadges(); }
    else if (a === 'no' && queue.length) { queue.push(queue.shift()); flipped = false; renderCards(); }
    else if (a === 'shuffle' || a === 'again') renderCards(true);
    else if (a === 'reset') { TERMS.filter((t) => deck < 0 || t.lv === deck).forEach((t) => known.delete(t.key)); sv('sl-known', [...known]); renderCards(true); }
  }

  /* ── 실습 문제 ─────────────────────────────────── */
  let pcat = 'all';
  function renderPractice() {
    const cont = $('#vPractice'); if (!cont) return;
    const q = ($('#pq') && $('#pq').value.trim().toLowerCase()) || '';
    const lvv = ($('#plv') && +$('#plv').value) || 0;
    const st = ($('#pst') && $('#pst').value) || 'all';
    const rows = CH.filter((x) => (x.secret === undefined || secretOpen(x.secret)) && (pcat === 'all' || x.c === pcat) && (!lvv || x.l === lvv) && (st === 'all' || (st === 'done') === solved.has(x.id)) && (!q || (x.n + x.d + x.story + CNAME[x.c] + CLV[x.l]).toLowerCase().includes(q)));
    const hp = hackProg();
    cont.innerHTML = `${phead('실습 문제', `${CH.length}개 문제 · 브라우저 안 연습용 시뮬레이션. 문제를 열고 직접 공격해 플래그를 찾아 제출하세요.`,
      `<div class="chips">${[['all', '전체'], ...CATS.map((c) => [c[0], c[2]])].map(([v, n]) => `<button class="chip" type="button" data-c="${v}" aria-pressed="${pcat === v}">${n}</button>`).join('')}</div>`)}
      <div class="toolbar">
        <input id="pq" type="search" placeholder="문제 이름이나 키워드" aria-label="문제 검색" value="${esc(q)}">
        <select id="plv" aria-label="난이도"><option value="0">모든 난이도</option><option value="1"${lvv === 1 ? ' selected' : ''}>입문</option><option value="2"${lvv === 2 ? ' selected' : ''}>초급</option><option value="3"${lvv === 3 ? ' selected' : ''}>중급</option></select>
        <select id="pst" aria-label="풀이 상태"><option value="all">전체</option><option value="todo"${st === 'todo' ? ' selected' : ''}>안 푼 문제</option><option value="done"${st === 'done' ? ' selected' : ''}>푼 문제</option></select>
      </div>
      <div class="probgrid">${rows.length ? rows.map((x) => {
        const d = solved.has(x.id);
        return `<article class="prob${d ? ' done' : ''}">
          <div class="prob-top"><span>${CNAME[x.c]}${d ? ' · 해결' : ''}</span><span class="lvd">${[1, 2, 3, 4].map((i) => `<i class="${i <= x.l ? 'on' : ''}"></i>`).join('')} ${CLV[x.l]}</span></div>
          <h3>${esc(x.n)}</h3><p>${esc(x.d)}</p>
          <div class="prob-foot"><b>${PT[x.l]}점</b><button class="btn sm${d ? ' ghost' : ''}" type="button" data-open="${x.id}">${d ? '✓ 다시 보기' : '도전하기'}</button></div>
        </article>`;
      }).join('') : '<div class="empty" style="grid-column:1/-1"><b>조건에 맞는 문제가 없어요</b><span>필터를 바꿔 보세요.</span></div>'}</div>
      <div class="mockpromo">
        <div><span class="tagline">실전 샌드박스</span><h3 style="margin-top:4px">모의 해킹 · NEXUS STORE</h3>
          <p>모의 쇼핑몰 하나를 두고 정찰 → SQL 인젝션 → XSS → 접근 제어 우회 → IDOR → JWT 변조까지 6단계로 이어서 공격합니다. HTTP·스토리지·JWT 인스펙터와 방어 코드 비교가 함께 붙어 있습니다.</p>
          <div class="pips" style="margin-top:8px">${[...Array(hp.total)].map((_, k) => `<i class="${k < hp.solved ? 'on' : ''}"></i>`).join('')}</div></div>
        <a class="btn primary" href="#hack">모의 해킹 열기 →</a>
      </div>
      <p class="note">모든 문제는 이 브라우저 안에서만 동작하는 연습용 시뮬레이션입니다. 실제 서버나 남의 사이트로는 아무 요청도 나가지 않습니다.</p>`;
    const pq = $('#pq');
    if (pq) {
      let t; pq.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { pcat = pcat; renderPractice(); const n = $('#pq'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 220); });
    }
    ['#plv', '#pst'].forEach((s) => { const el = $(s); if (el) el.addEventListener('change', renderPractice); });
  }

  /* ── 실습 다이얼로그 ───────────────────────────── */
  const dlg = $('#dlg');
  let cch = null, lastFocus = null;
  function openCh(id, noPush) {
    cch = CH.find((x) => x.id === id); if (!cch) return;
    lastFocus = document.activeElement;
    $('#dMeta').textContent = `${CNAME[cch.c]} · ${CLV[cch.l]} · ${PT[cch.l]}점`;
    $('#dTitle').textContent = cch.n; $('#dStory').textContent = cch.story;
    $('#dLab').innerHTML = cch.lab; $('#dHint').textContent = cch.hint; $('#dHintBox').open = false;
    $('#fIn').value = '';
    const m = $('#fmsg'); m.textContent = ''; m.style.color = '';
    const les = $('#dLesson'); les.textContent = '배운 점: ' + cch.lesson; les.style.display = solved.has(cch.id) ? 'block' : 'none';
    if (solved.has(cch.id)) { m.textContent = '이미 푼 문제입니다.'; m.style.color = 'var(--acc)'; }
    const rl = LESSONS.filter((l) => (l.go || []).includes(cch.id)).slice(0, 3);
    $('#dRel').innerHTML = rl.length ? '관련 챕터: ' + rl.map((l) => `<a href="#lesson-${l.id}">${esc(l.t)}</a>`).join(', ') : '';
    if (cch.setup) cch.setup($('#dLab'));
    if (!dlg.open && !noPush) history.pushState({ m: 'ch' }, '', location.href);
    dlg.hidden = false; document.body.style.overflow = 'hidden'; $('#dClose').focus();
  }
  function closeCh(fromPop) {
    if (!dlg || dlg.hidden) return;
    dlg.hidden = true; document.body.style.overflow = '';
    if (fromPop !== true && history.state && history.state.m) history.back();
    cch = null;
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  }
  async function sha(s) {
    if (window.crypto && crypto.subtle) {
      const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
      return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
    }
    return null;
  }

  /* ── 수료증 ────────────────────────────────────── */
  const cert = $('#cert');
  function showCert(b) {
    const bk2 = BOOKS[b];
    $('#cpaper').innerHTML = `<button class="xbtn" type="button" id="certX" aria-label="닫기">✕</button>
      <div class="c-kick">SHIELD LAB CERTIFICATE</div><h2>수료증</h2>
      <div class="who" id="certName">${R2.name ? esc(R2.name) : '이름을 적어 주세요'}</div>
      <p><b>TRACK ${b + 1} · ${esc(bk2.n)}</b> 과정의<br>${inBook(b).length}개 장을 모두 읽고 확인 퀴즈를 통과했음을 증명합니다.</p>
      <p style="color:#7a6a45;font-size:12.5px">${esc(R2.books.has(b) ? (R2.badges['book_' + b] || dkey()) : dkey())} · 교육용 보안 학습 SHIELD LAB</p>
      <div class="seal">SHIELD<br>LAB</div>
      <p style="margin-top:16px"><input id="certIn" placeholder="수료증에 넣을 이름 (선택)" value="${esc(R2.name)}" aria-label="수료증 이름"></p>
      <p style="font-size:12px;color:#7a6a45">화면을 캡처해 보관하거나 공유할 수 있어요.</p>`;
    cert.hidden = false; history.pushState({ m: 'cert' }, '', location.href); $('#certX').focus();
  }
  function closeCert(fromPop) {
    if (!cert || cert.hidden) return;
    cert.hidden = true;
    if (fromPop !== true && history.state && history.state.m) history.back();
  }

  /* ── 목차 시트 ─────────────────────────────────── */
  let tocTab = 'page';
  const toc = $('#toc'), tocScrim = $('#tocScrim');
  function renderToc() {
    if (!cur) return;
    $$('#tocTabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.t === tocTab));
    $('#tocSub').textContent = `TRACK ${String(cur.lv + 1).padStart(2, '0')} · ${LVN[cur.lv]}`;
    $('#tocTitle').textContent = cur.t;
    if (tocTab === 'page') {
      $('#tocList').innerHTML = curSecs.map((s, k) => `<button type="button" class="trow${k === curPg ? ' on' : ''}" data-goto="${k}"><span class="tn">${R2.seen.has(cur.id + ':' + k) ? '✓' : k + 1}</span><span class="tt">${esc(s.t)}</span>${k === curPg ? '<span class="tg">지금</span>' : ''}</button>`).join('');
    } else {
      const ls = inBook(cur.lv);
      $('#tocList').innerHTML = ls.map((x, k) => `<button type="button" class="trow${x.id === cur.id ? ' on' : ''}${done.has(x.id) ? ' dn' : ''}" data-lid="${x.id}"><span class="tn">${done.has(x.id) ? '✓' : k + 1}</span><span class="tt">${esc(x.t)}</span>${x.id === cur.id ? '<span class="tg">읽는 중</span>' : done.has(x.id) ? '<span class="tg">완독</span>' : ''}</button>`).join('') + `<div class="tsum">${ls.filter((x) => done.has(x.id)).length} / ${ls.length}장 완독</div>`;
    }
    const on = $('#tocList .on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
  }
  function openToc() {
    if (!cur) return;
    tocTab = 'page'; renderToc();
    toc.hidden = false; tocScrim.hidden = false;
    history.pushState({ m: 'toc' }, '', location.href);
    const f = $('#tocList .on') || $('#tocX'); if (f) f.focus();
  }
  function closeToc(fromPop) {
    if (toc.hidden) return;
    toc.hidden = true; tocScrim.hidden = true;
    if (fromPop !== true && history.state && history.state.m) history.back();
    const b = $('#tocBtn'); if (b) b.focus();
  }

  /* ── 더보기 시트 ───────────────────────────────── */
  const sheet = $('#sheet'), sheetScrim = $('#sheetScrim');
  function openSheet() { sheet.hidden = false; sheetScrim.hidden = false; sheetClose.focus(); }
  const sheetClose = $('#sheetClose');
  function closeSheet() { sheet.hidden = true; sheetScrim.hidden = true; }

  /* ── 커맨드 팔레트 ─────────────────────────────── */
  const cmd = $('#cmd'), cin = $('#cin');
  let cres = [], csel = 0, cFocus = null;
  const norm = (s) => String(s).toLowerCase().replace(/\s+/g, '');
  function search(q) {
    const n = norm(q);
    const L = LESSONS.map((l) => {
      const hay = norm(l.t + l.cat + l.sum + l.sec.map((s) => s[0] + ' ' + s[1]).join(' ') + ' ' + (l.terms || []).map((t) => t.join(' ')).join(' '));
      let s = 0; if (!n) s = 1; else if (norm(l.t).includes(n)) s = 3; else if (hay.includes(n)) s = 1;
      return { k: '챕터', t: l.t, sub: `${l.lv + 1}트랙 ${LVN[l.lv]} · ${l.cat}`, go: '#lesson-' + l.id, s };
    });
    const C = CH.map((c) => { const hay = norm(c.n + c.d + c.story + CNAME[c.c]); let s = 0; if (!n) s = .5; else if (norm(c.n).includes(n)) s = 2.5; else if (hay.includes(n)) s = 1; return { k: '실습', t: c.n, sub: `${CNAME[c.c]} · ${CLV[c.l]}`, open: c.id, s }; });
    const H = (window.HACKLAB ? HACKLAB.missions : []).map((m) => { const hay = norm(m.title + m.desc + m.tag); let s = 0; if (!n) s = .4; else if (norm(m.title).includes(n)) s = 2.2; else if (hay.includes(n)) s = .9; return { k: '모의', t: m.title, sub: `모의 해킹 · ${m.level}`, go: '#hack', s }; });
    const V = [['대시보드', '#home'], ['트랙 · 챕터', '#learn'], ['카드 복습', '#cards'], ['실습 문제', '#practice'], ['모의 해킹', '#hack'], ['랭킹', '#rank'], ['기록 · 배지', '#badges'], ...LVN.map((x, i) => [`${i + 1} ${x}`, `#learn-${i}`])]
      .map(([t, go]) => ({ k: '이동', t, sub: '', go, s: !n ? 0 : norm(t).includes(n) ? 2 : 0, v: 1 }));
    return [...L, ...C, ...H, ...V].filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, n ? 30 : 14);
  }
  function drawCmd() {
    cres = search(cin.value); csel = Math.min(csel, Math.max(0, cres.length - 1));
    $('#cres').innerHTML = cres.length ? cres.map((r, i) => `<div class="cr${i === csel ? ' sel' : ''}" role="option" aria-selected="${i === csel}" data-i="${i}">
      <span class="k ${r.k === '실습' ? 'c' : r.k === '이동' ? 'v' : ''}">${r.k}</span>
      <span><b>${esc(r.t)}</b><small>${esc(r.sub || '')}</small></span>
      <span style="color:var(--faint)">↵</span></div>`).join('') : '<div class="empty" style="margin:10px"><b>찾는 결과가 없어요</b><span>다른 단어로 검색해 보세요.</span></div>';
    const s = $('#cres .sel'); if (s && s.scrollIntoView) s.scrollIntoView({ block: 'nearest' });
  }
  function openCmd() {
    cFocus = document.activeElement;
    if (cmd.hidden) history.pushState({ m: 'cmd' }, '', location.href);
    cmd.hidden = false; cin.value = ''; csel = 0; drawCmd(); cin.focus();
  }
  function closeCmd(fromPop) {
    if (cmd.hidden) return;
    cmd.hidden = true;
    if (fromPop !== true && history.state && history.state.m) history.back();
    if (cFocus && document.contains(cFocus)) cFocus.focus();
  }
  function pick(i) {
    const r = cres[i]; if (!r) return;
    closeCmd(true);
    if (r.open) { history.replaceState({ m: 'ch' }, '', location.href); openCh(r.open, true); }
    else { location.hash = r.go.replace('#', ''); }
  }

  /* ── 랭킹 ─────────────────────────────────────── */
  function renderRank() {
    const cont = $('#vRank'); if (!cont) return;
    const pts = points();
    const BOARD = [['null_byte', 4850], ['r3verser', 4300], ['sejong_sec', 3900], ['packet_dog', 3150], ['xor_kim', 2800], ['baby_pwn', 2250], ['webmin_lee', 1900]];
    const all = [...BOARD.map(([n, p]) => ({ n, p })), { n: '나', p: pts, me: 1 }].sort((a, b) => b.p - a.p);
    const top = Math.max(1, all[0].p);
    const maxPts = CH.reduce((a, c) => a + PT[c.l], 0) + LEVELS[LEVELS.length - 1][0] + hackProg().total * HPT;
    cont.innerHTML = `${phead('랭킹', '읽은 쪽·완독·퀴즈·플래그 조각으로 얻은 경험치와 실습·모의 침투 점수를 합산합니다. 다른 참가자는 예시 데이터입니다.')}
      <div class="rank-grid">
        <div class="board">${all.map((r, i) => `<div class="rrow${r.me ? ' me' : ''}"><span class="n">${i + 1}</span>
          <span><span class="mono">${esc(r.n)}</span><div class="bar"><i style="width:${r.p / top * 100}%"></i></div></span><b>${r.p.toLocaleString('ko-KR')}</b></div>`).join('')}</div>
        <aside class="mecard"><div class="lb">내 점수</div><div class="big" id="myPt">${pts.toLocaleString('ko-KR')}</div>
          <div class="bar"><i id="myBar" style="width:${Math.min(100, pts / maxPts * 100)}%"></i></div>
          <p id="myTxt">최대 ${maxPts.toLocaleString('ko-KR')}점 중 ${Math.round(pts / maxPts * 100)}%를 모았습니다.</p>
          <div class="split"><div><b>${done.size}</b><span>챕터 완독</span></div><div><b>${solved.size + hackProg().solved}</b><span>문제·미션 해결</span></div></div>
        </aside>
      </div>`;
  }

  /* ── 배지 · 기록 ───────────────────────────────── */
  function renderBadges() {
    const cont = $('#vBadges'); if (!cont) return;
    const L = lvInfo(), hp = hackProg();
    const got = BOOKS.map((b, i) => i).filter((i) => R2.books.has(i));
    cont.innerHTML = `${phead('기록 · 배지', '읽은 쪽, 완독한 장, 모은 조각과 침투 기록이 모두 여기에 쌓입니다. 기록은 이 브라우저에 저장됩니다.')}
      <div class="sumrow">
        ${[[`Lv.${L.i + 1} ` + L.t, '레벨'], [R2.xp.toLocaleString('ko-KR'), '경험치'], [`${streak()}일`, '연속 학습'], [`${done.size}/${LESSONS.length}`, '완독한 장'], [`${R2.frag.size}/${LESSONS.length}`, '플래그 조각'], [`${hp.solved}/${hp.total}`, '모의 침투']].map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('')}
      </div>
      <div class="sec-h"><h2>배지 도감</h2><span>${BADGES.filter((b) => R2.badges[b[0]]).length} / ${BADGES.length}</span></div>
      <div class="badgegrid">${BADGES.map(([id, n, d, c]) => { const on = R2.badges[id]; return `<div class="badge${on ? '' : ' off'}" style="--c:${c}"><span class="bd-ic">${BICON}</span><div><b>${n}</b><small>${d}${on ? '<br>' + on : ''}</small></div></div>`; }).join('')}</div>
      <div class="sec-h"><h2>수료증</h2><span>트랙 완독 시 발급</span></div>
      <div class="cert-list-row">${got.length ? got.map((i) => `<button class="btn" type="button" data-cert="${i}">${i + 1} ${BOOKS[i].n} 수료증</button>`).join('') : '<div class="empty" style="width:100%"><b>아직 수료증이 없어요</b><span>트랙 하나를 끝까지 읽으면 발급됩니다.</span></div>'}</div>`;
  }

  /* ── 라우터 ────────────────────────────────────── */
  let view = 'home';
  const TITLES = { home: '대시보드', learn: '트랙 · 챕터', lesson: '읽기', cards: '카드 복습', practice: '실습 문제', hack: '모의 해킹', rank: '랭킹', badges: '기록 · 배지' };
  function renderHack() {
    const root = $('#vHack'); if (!root) return;
    if (window.HACKLAB && HACKLAB.mount) HACKLAB.mount(root, api);
  }
  function route(keep) {
    const h = location.hash.slice(1) || 'home';
    let v = h, arg = null;
    if (h.startsWith('lesson-')) { v = 'lesson'; arg = h.slice(7); }
    else if (/^learn-\d$/.test(h)) { v = 'learn'; bk = +h.slice(6); if (bk > 5) bk = 0; lcat = 'all'; }
    else if (h === 'learn') { if (bk < 0 && lcat === 'all') bk = 0; }
    else if (!['home', 'learn', 'cards', 'practice', 'hack', 'rank', 'badges'].includes(h)) v = 'home';
    const prev = view; view = v;
    if (v !== 'lesson') { document.body.classList.remove('reading'); cur = null; if (secObs) { secObs.disconnect(); secObs = null; } }
    $$('[data-view]').forEach((s) => s.classList.toggle('on', s.dataset.view === v));
    const navKey = v === 'lesson' ? 'learn' : v;
    $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === navKey));
    if (v === 'home') renderHome();
    if (v === 'learn') renderLearn();
    if (v === 'cards') renderCards(!keep || prev !== 'cards');
    if (v === 'practice') renderPractice();
    if (v === 'hack') renderHack();
    if (v === 'rank') renderRank();
    if (v === 'badges') renderBadges();
    if (v === 'lesson') renderLesson(arg);
    const l = arg && byId(arg);
    const t = v === 'lesson' && l ? l.t : TITLES[v];
    const crumb = $('#crumb'), sub = $('#crumbSub');
    if (crumb) crumb.textContent = t;
    if (sub) sub.textContent = v === 'lesson' && l ? `${l.lv + 1}트랙 · ${l.cat} · ${l.min}분` : '';
    document.title = (v === 'lesson' && l ? l.t : TITLES[v]) + (v === 'home' ? ' · SHIELD LAB' : ' · SHIELD LAB');
    refreshChrome();
    if (!keep) window.scrollTo(0, 0);
  }

  /* ── 이벤트 ────────────────────────────────────── */
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-goal]')) { const g = t.closest('[data-goal]'); R2.goal = +g.dataset.goal; saveR(); renderHome(); return; }
    if (t.closest('[data-b]') && !t.closest('[data-open]')) { const b = t.closest('[data-b]'); bk = +b.dataset.b; if (view === 'learn') { location.hash = '#learn-' + bk; } else { location.hash = '#learn-' + bk; } return; }
    const st = t.closest('[data-st]'); if (st) { lstat = st.dataset.st; renderLearn(); return; }
    const c = t.closest('[data-c]'); if (c && view === 'learn') { lcat = c.dataset.c; if (lcat === 'all' && bk < 0) bk = 0; renderLearn(); return; }
    if (c && view === 'practice') { pcat = c.dataset.c; renderPractice(); return; }
    const dch = t.closest('[data-d]'); if (dch) { deck = +dch.dataset.d; renderCards(true); return; }
    const op = t.closest('[data-open]'); if (op) { e.preventDefault(); openCh(op.dataset.open); return; }
    const ce = t.closest('[data-cert]'); if (ce) { e.preventDefault(); showCert(+ce.dataset.cert); return; }
    const dk = t.closest('[data-deck]'); if (dk) { deck = +dk.dataset.deck; return; }
    const act = t.closest('[data-act]'); if (act && view === 'cards') { cardAct(act.dataset.act); return; }
    if (t.closest('#flash') && view === 'cards') { cardAct('flip'); return; }
    const cp = t.closest('[data-copy]'); if (cp) { const pre = cp.closest('.col') && cp.closest('.col').querySelector('pre'); if (pre) { navigator.clipboard.writeText(pre.textContent).then(() => toast('코드를 복사했어요'), () => toast('복사하지 못했어요')); } return; }
    const fx = t.closest('[data-fs]'); if (fx) { fsize = Math.max(15, Math.min(23, fsize + +fx.dataset.fs)); document.documentElement.style.setProperty('--fs', fsize + 'px'); sv('sl-fs', fsize); return; }
    const snd = t.closest('[data-snd]'); if (snd) { snd.setAttribute('aria-pressed', snd.getAttribute('aria-pressed') !== 'true'); pageSound(); return; }
    const tocBtn = t.closest('#tocBtn'); if (tocBtn) { openToc(); return; }
    const tg = t.closest('[data-goto]');
    if (tg) { const k = +tg.dataset.goto; if (!toc.hidden) { closeToc(); setTimeout(() => goPg(k), 80); } else goPg(k); return; }
    const lid = t.closest('[data-lid]');
    if (lid) { const id2 = lid.dataset.lid; closeToc(true); if (cur && cur.id === id2) return; location.hash = 'lesson-' + id2; return; }
    const tb = t.closest('#tocTabs [data-t]'); if (tb) { tocTab = tb.dataset.t; renderToc(); return; }
    const sw = t.closest('[data-deck]');
  });

  /* 독자(reader) 내부 클릭 */
  $('#vLesson').addEventListener('click', (e) => {
    const t = e.target;
    if (!cur) return;
    const fg = t.closest('.fragbtn');
    if (fg) {
      if (R2.frag.has(cur.id)) return;
      R2.frag.add(cur.id); saveR();
      fg.classList.add('got'); setTimeout(() => fg.remove(), 560);
      const ps = piecesOf(cur.lv), g = ps.filter((p) => R2.frag.has(p.lid)).length;
      award(15, null, fg);
      if (g === ps.length) setTimeout(() => toast(`${cur.lv + 1}트랙 조각을 모두 모았어요 · 비밀 문제가 열렸습니다`, true), 500);
      else toast(`플래그 조각 발견 · ${g}/${ps.length} · ${fragOf(cur)}`);
      checkBadges();
      return;
    }
    if (t.closest('#doneBtn')) { markDone(!done.has(cur.id)); return; }
    const dl = t.closest('[data-deck]'); if (dl) { deck = +dl.dataset.deck; }
    const op = t.closest('.opt');
    if (op && !op.disabled) {
      const k = +op.dataset.k, w = $('#why'), l = cur;
      if (k === l.quiz.a) {
        $$('.opt').forEach((b) => { b.disabled = true; if (+b.dataset.k === l.quiz.a) b.classList.add('right'); });
        w.innerHTML = `<b style="color:var(--ok)">정답입니다.</b> ${esc(l.quiz.why)}`; w.classList.add('on');
        if (!R2.tried.has(l.id) && !R2.first.has(l.id)) { R2.first.add(l.id); R2.qstreak++; saveR(); award(20, null, op); }
        markDone(true);
      } else {
        if (!R2.first.has(l.id)) { R2.tried.add(l.id); R2.qstreak = 0; saveR(); }
        op.classList.add('wrong'); op.disabled = true;
        w.innerHTML = '<b style="color:var(--danger)">아쉬워요.</b> 다른 보기를 골라 보세요.'; w.classList.add('on');
      }
    }
  });

  /* 다이얼로그 */
  $('#dClose').addEventListener('click', () => closeCh());
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) { closeCh(); return; }
    const a = e.target.closest('#dRel a');
    if (a) { e.preventDefault(); closeCh(true); location.hash = a.getAttribute('href').replace('#', ''); }
  });
  $('#fForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!cch) return;
    const m = $('#fmsg'), v = $('#fIn').value.trim();
    if (!v) { m.textContent = '플래그를 입력하세요.'; m.style.color = 'var(--danger)'; return; }
    const h = await sha(v);
    if (!h) { m.textContent = '이 브라우저에서는 정답 확인을 할 수 없어요.'; m.style.color = 'var(--danger)'; return; }
    if (h === cch.h) {
      const first = !solved.has(cch.id);
      solved.add(cch.id); saveAll();
      m.textContent = first ? `정답입니다. +${PT[cch.l]}점` : '정답입니다.';
      m.style.color = 'var(--acc)';
      $('#dLesson').style.display = 'block';
      if (first) toast(`문제 해결 · +${PT[cch.l]}점`, true);
      checkBadges(); refreshChrome();
      if (view === 'practice') renderPractice();
      if (view === 'rank') renderRank();
    } else {
      m.textContent = /^FLAG\{.*\}$/.test(v) ? '틀렸어요. 다시 살펴보세요.' : '형식은 FLAG{...} 입니다.';
      m.style.color = 'var(--danger)';
    }
  });

  /* 수료증 */
  cert.addEventListener('click', (e) => {
    if (e.target === cert || e.target.id === 'certX') { closeCert(); return; }
  });
  cert.addEventListener('input', (e) => {
    if (e.target.id === 'certIn') { R2.name = e.target.value.slice(0, 30); saveR(); const n = $('#certName'); if (n) n.textContent = R2.name || '이름을 적어 주세요'; }
  });

  /* 목차 */
  $('#tocX').addEventListener('click', () => closeToc());
  tocScrim.addEventListener('click', () => closeToc());

  /* 더보기 시트 */
  $('#moreTab').addEventListener('click', openSheet);
  sheetClose.addEventListener('click', closeSheet);
  sheetScrim.addEventListener('click', closeSheet);
  $$('[data-sheetnav]').forEach((a) => a.addEventListener('click', () => closeSheet()));
  $('#sheetSearch').addEventListener('click', () => { closeSheet(); openCmd(); });
  $('#sheetTheme').addEventListener('click', toggleTheme);

  /* 검색 */
  $('#railSearch').addEventListener('click', openCmd);
  $('#topSearch').addEventListener('click', openCmd);
  $('#cmdClose').addEventListener('click', () => closeCmd());
  cmd.addEventListener('click', (e) => { if (e.target === cmd) closeCmd(); });
  cin.addEventListener('input', () => { csel = 0; drawCmd(); });
  cin.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); csel = Math.min(cres.length - 1, csel + 1); drawCmd(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); csel = Math.max(0, csel - 1); drawCmd(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(csel); }
  });
  $('#cres').addEventListener('click', (e) => { const r = e.target.closest('[data-i]'); if (r) pick(+r.dataset.i); });

  /* 키보드 */
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); cmd.hidden ? openCmd() : closeCmd(); return; }
    if (e.key === 'Escape') {
      if (!toc.hidden) closeToc();
      else if (!cert.hidden) closeCert();
      else if (!cmd.hidden) closeCmd();
      else if (!sheet.hidden) closeSheet();
      else closeCh();
      return;
    }
    if (typing) return;
    if (e.key === '/' && !dlg.open && view !== 'hack') { e.preventDefault(); openCmd(); return; }
    if (view === 'cards') {
      if (e.key === ' ') { e.preventDefault(); cardAct('flip'); }
      else if (e.key === 'ArrowRight') cardAct('yes');
      else if (e.key === 'ArrowLeft') cardAct('no');
    }
  });

  /* 테마 */
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    const btn = $('#themeBtn'); if (btn) btn.setAttribute('aria-pressed', t === 'light');
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', t === 'light' ? '#f4f7fb' : '#070b12');
  }
  function toggleTheme() {
    const t = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    applyTheme(t); sv('sl-theme', t); toast(t === 'light' ? '라이트 테마' : '다크 테마');
  }
  $('#themeBtn').addEventListener('click', toggleTheme);
  $('#themeMini').addEventListener('click', toggleTheme);

  /* 해시/뒤로 */
  addEventListener('hashchange', () => { closeCh(true); closeCmd(true); closeCert(true); closeToc(true); route(); });
  addEventListener('popstate', () => {
    const m = history.state && history.state.m;
    if (m !== 'ch') closeCh(true);
    if (m !== 'cmd') closeCmd(true);
    if (m !== 'cert') closeCert(true);
    if (m !== 'toc') closeToc(true);
  });

  /* 스크롤 반응 헤더 (모바일) */
  let lastY = 0;
  addEventListener('scroll', () => {
    const bar = $('#topbar'); if (!bar) return;
    const y = window.scrollY;
    if (matchMedia('(max-width:1000px)').matches) bar.classList.toggle('hide', y > 120 && y > lastY + 6);
    else bar.classList.remove('hide');
    lastY = y;
  }, { passive: true });

  /* ── 외부(모의 해킹) 연동 API ──────────────────── */
  const api = {
    award, toast, esc,
    solvedSet: () => R2.hack,
    isSolved: (id) => R2.hack.has(id),
    markSolved(id, xp) {
      if (R2.hack.has(id)) return false;
      R2.hack.add(id); saveR();
      award(xp || 90, '모의 침투 성공');
      checkBadges(); refreshChrome();
      if (view === 'home') renderHome();
      return true;
    },
    onChange() { refreshChrome(); if (view === 'practice') renderPractice(); if (view === 'badges') renderBadges(); }
  };
  window.SL = api;

  /* ── 시작 ──────────────────────────────────────── */
  document.documentElement.style.setProperty('--fs', fsize + 'px');
  applyTheme(ld('sl-theme', matchMedia('(prefers-color-scheme:light)').matches ? 'light' : 'dark'));
  route();
  refreshChrome();

  /* ── PWA ─────────────────────────────────────── */
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded) return;
      reloaded = true;
      location.reload();
    });
    addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
        .then((reg) => reg.update().catch(() => { }))
        .catch(() => { });
    });
  }
})();
