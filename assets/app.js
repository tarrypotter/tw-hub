/* TW HUB — app shell, local records, account, quests, ranking.
   Search runs in the Rust/WASM engine; Firebase handles the account + ranking. */
import { FIREBASE_CONFIG } from './firebase.js';

/* 화면(index.html)과 스크립트가 같은 빌드인지 확인하는 값. index.html의 tw-build meta와 같아야 한다. */
const BUILD = '2026-12-07T13:40Z';

/* ---------------------------------------------------------------- utils */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function fetchWithTimeout(url, opts, ms) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const t = setTimeout(() => { if (ctl) ctl.abort(); }, ms || 5000);
  return fetch(url, Object.assign({}, opts, ctl ? { signal: ctl.signal } : {}))
    .finally(() => clearTimeout(t));
}
const fmt = (n) => Math.max(0, Math.round(Number(n) || 0)).toLocaleString('ko-KR');
function toast(msg, mark) {
  const host = $('#toastStack');
  if (!host) return;
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = (mark ? '<i>' + esc(mark) + '</i>' : '') + '<span>' + esc(msg) + '</span>';
  host.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, 2100);
}
const chosung = (t) => {
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  let out = '';
  for (const c of String(t)) {
    const n = c.codePointAt(0);
    if (n >= 0xac00 && n <= 0xd7a3) out += CHO[Math.floor((n - 0xac00) / 588)];
    else if (n >= 0x3131 && n <= 0x314e) out += c;
  }
  return out;
};
const isJamo = (t) => t.length > 0 && [...t].every((c) => { const n = c.codePointAt(0); return n >= 0x3131 && n <= 0x314e; });

/* ---------------------------------------------------------------- motion */
const REDUCE = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function countUp(el, to, from) {
  if (!el) return;
  const end = Math.max(0, Number(to) || 0);
  const start = Math.max(0, Number(from == null ? end * 0.6 : from) || 0);
  if (REDUCE() || end - start < 2) { el.textContent = fmt(end); return; }
  const t0 = performance.now(), dur = 620;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(start + (end - start) * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function rememberSearch(q) {
  const v = String(q || '').trim();
  if (!v) return;
  S.settings.searches = [v, ...(S.settings.searches || []).filter((x) => x !== v)].slice(0, 6);
  saveSoon();
}
function skeletonCards(n) {
  let out = '';
  for (let i = 0; i < n; i++) out += '<div class="skel-card" aria-hidden="true"><div class="skel-poster shimmer"></div><div class="skel-lines"><i class="shimmer"></i><i class="shimmer short"></i></div></div>';
  return out;
}

/* ---------------------------------------------------------------- KST */
const KST = 9 * 3600 * 1000;
const kstDate = (shift = 0) => new Date(Date.now() + KST + shift * 86400000);
const kstDay = (shift) => kstDate(shift).toISOString().slice(0, 10);
const kstWeekKey = () => {
  const d = kstDate(0), back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * 86400000).toISOString().slice(0, 10);
};

/* ---------------------------------------------------------------- levels */
const LV_STEP = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200, 4000, 4900, 5900, 7000, 8200, 9500, 11000, 12600, 14300, 16100, 18000];
function levelOf(xp) {
  const v = Math.max(0, Math.floor(Number(xp) || 0));
  let i = 0;
  while (i + 1 < LV_STEP.length && v >= LV_STEP[i + 1]) i++;
  const base = LV_STEP[i], next = i + 1 < LV_STEP.length ? LV_STEP[i + 1] : null;
  return { lv: i + 1, base, next, need: next ? next - base : 0, into: v - base, pct: next ? clamp(((v - base) / (next - base)) * 100, 0, 100) : 100 };
}

/* ---------------------------------------------------------------- local state */
const KEY = 'twhub.v1';
const SCHEMA = 1;

function freshQ() {
  return {
    day: kstDay(), week: kstWeekKey(),
    today: { apps: [], fresh: 0, fav: 0, lab: 0, rec: 0 },
    weekC: { apps: [], lab: 0, rank: 0 },
    claimed: { day: {}, week: {} },
    login: { last: '', streak: 0 }
  };
}
function freshState() {
  return {
    v: SCHEMA, profile: { nickname: '', emoji: '🙂', bio: '' }, xp: 0, coins: 0, owned: [],
    favs: [], recent: [], lastOpen: {}, ever: [],
    settings: { theme: null, view: 'grid', sort: 0, searches: [], onboarded: false, coach: {}, seen: {} },
    rankSnap: {},
    q: freshQ(), migrate: null, createdAt: Date.now()
  };
}
function num(n) { const v = Math.round(Number(n)); return Number.isFinite(v) && v > 0 ? v : 0; }
function normalizeQ(q) {
  if (!q || typeof q !== 'object') return freshQ();
  if (!q.today || typeof q.today !== 'object') q.today = {};
  if (!q.weekC || typeof q.weekC !== 'object') q.weekC = {};
  if (!q.claimed || typeof q.claimed !== 'object') q.claimed = {};
  if (!q.claimed.day || typeof q.claimed.day !== 'object') q.claimed.day = {};
  if (!q.claimed.week || typeof q.claimed.week !== 'object') q.claimed.week = {};
  if (!q.login || typeof q.login !== 'object') q.login = { last: '', streak: 0 };
  if (!Array.isArray(q.today.apps)) q.today.apps = [];
  q.today.apps = q.today.apps.filter((x) => typeof x === 'string').slice(0, 200);
  ['fresh', 'fav', 'lab', 'rec'].forEach((k) => { q.today[k] = num(q.today[k]); });
  if (!Array.isArray(q.weekC.apps)) q.weekC.apps = [];
  q.weekC.apps = q.weekC.apps.filter((x) => typeof x === 'string').slice(0, 200);
  ['lab', 'rank'].forEach((k) => { q.weekC[k] = num(q.weekC[k]); });
  q.login.streak = num(q.login.streak);
  q.login.last = typeof q.login.last === 'string' ? q.login.last : '';
  const d = kstDay(), w = kstWeekKey();
  if (q.day !== d) { q.day = d; q.today = { apps: [], fresh: 0, fav: 0, lab: 0, rec: 0 }; q.claimed.day = {}; }
  if (q.week !== w) { q.week = w; q.weekC = { apps: [], lab: 0, rank: 0 }; q.claimed.week = {}; }
  return q;
}
function normalizeState(raw) {
  const base = freshState();
  if (!raw || typeof raw !== 'object') return base;
  const out = Object.assign(base, raw);
  out.v = SCHEMA;
  out.profile = Object.assign({ nickname: '', emoji: '🙂', bio: '' }, raw.profile || {});
  out.settings = Object.assign({ theme: null, view: 'grid', sort: 0, searches: [], onboarded: false, coach: {}, seen: {} }, raw.settings || {});
  if (!out.settings.coach || typeof out.settings.coach !== 'object') out.settings.coach = {};
  if (!out.settings.seen || typeof out.settings.seen !== 'object') out.settings.seen = {};
  if (!Array.isArray(out.settings.searches)) out.settings.searches = [];
  out.settings.searches = out.settings.searches.filter((x) => typeof x === 'string').slice(0, 6);
  out.rankSnap = raw.rankSnap && typeof raw.rankSnap === 'object' ? raw.rankSnap : {};
  out.xp = num(raw.xp);
  out.coins = num(raw.coins);
  out.owned = Array.isArray(raw.owned) ? Array.from(new Set(raw.owned.filter((x) => typeof x === 'string'))) : [];
  out.favs = Array.isArray(raw.favs) ? raw.favs.filter((x) => typeof x === 'string') : [];
  out.recent = Array.isArray(raw.recent) ? raw.recent.filter((x) => typeof x === 'string').slice(0, 12) : [];
  out.ever = Array.isArray(raw.ever) ? raw.ever.filter((x) => typeof x === 'string') : [];
  out.lastOpen = raw.lastOpen && typeof raw.lastOpen === 'object' ? raw.lastOpen : {};
  out.q = normalizeQ(raw.q);
  return out;
}
function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      /* first visit: bring back the old separate keys if this browser had them */
      const oldTheme = localStorage.getItem('twhub.theme');
      const oldFavs = localStorage.getItem('twhub.favs');
      const oldRecent = localStorage.getItem('twhub.recent');
      const s0 = freshState();
      if (oldTheme) { try { s0.settings.theme = JSON.parse(oldTheme); } catch (e) {} }
      if (oldFavs) { try { const v = JSON.parse(oldFavs); if (Array.isArray(v)) s0.favs = v; } catch (e) {} }
      if (oldRecent) { try { const v = JSON.parse(oldRecent); if (Array.isArray(v)) s0.recent = v; } catch (e) {} }
      return s0;
    }
    return normalizeState(JSON.parse(raw));
  } catch (e) { return freshState(); }
}
let S = loadState();
let saveT = 0;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
}
function saveSoon() { clearTimeout(saveT); saveT = setTimeout(save, 120); }

/* ---------------------------------------------------------------- catalog */
const CATS = ['all', 'webapp', 'game'];
const CAT_LABEL = { all: '전체', webapp: '웹앱', game: '게임', lab: '랩' };
const LAB_IDS = new Set(['lab-typerace', 'lab-typetaxi', 'lab-typedefense', 'arcade', 'orbitone']);
const app = {
  items: [], byId: new Map(), cat: 'all', q: '', sort: 0, view: 'grid',
  hits: [], ms: 0, engine: false, ready: false, loadError: false
};

/* ---------------------------------------------------------------- wasm search */
const engine = {
  ex: null, bytes: 0,
  async load() {
    const res = await fetchWithTimeout('./wasm/twhub_engine.wasm', { cache: 'force-cache' }, 5000);
    if (!res || !res.ok) throw new Error('wasm HTTP ' + (res ? res.status : 'fail'));
    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength < 8) throw new Error('wasm empty');
    const mod = await WebAssembly.instantiate(buf, {});
    this.ex = mod.instance.exports;
    this.bytes = buf.byteLength;
    return true;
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
    return 'c:' + (fl.favOnly ? 'all' : app.cat) + '|o:' + (fl.favOnly ? 1 : 0) +
      '|f:' + [...favSet()].join(',') + '|r:' + S.recent.slice(0, 8).join(',');
  },
  stats() { return JSON.parse(this.out(this.ex.stats())); },
  search(q, sort) {
    const [qp, ql, qn] = this.put(q);
    const [sp, , sn] = this.put(this.signals());
    const t0 = performance.now();
    const ptr = this.ex.search(qp, ql, sp, sn, sort | 0);
    const ms = performance.now() - t0;
    const json = this.out(ptr);
    this.ex.dealloc(qp, qn);
    this.ex.dealloc(sp, sn);
    return Object.assign(JSON.parse(json), { ms });
  }
};

/* JS mirror of the engine — used until/unless wasm is in sync with catalog.json */
function jsSearch(q, sort) {
  const t0 = performance.now();
  const toks = String(q).trim().toLowerCase().split(/\s+/).filter(Boolean);
  const favs = [...favSet()];
  const recents = S.recent.slice(0, 8);
  const list = [];
  for (const it of app.items) {
    const hay = (it.name + ' ' + it.sub + ' ' + it.tags.join(' ') + ' ' + it.stack.join(' ') + ' ' + it.kw + ' ' + it.desc + ' ' + it.cat + ' ' + it.kind).toLowerCase();
    if (!it._hay) it._hay = hay;
    if (!it._core) it._core = chosung((it.name + ' ' + it.sub + ' ' + it.tags.join(' ') + ' ' + it.stack.join(' ') + ' ' + it.kw).toLowerCase());
    let ok = true, score = 0;
    for (const t of toks) {
      if (isJamo(t)) {
        if (!it._core.includes(t)) { ok = false; break; }
        score += 20;
      } else if (it._hay.includes(t)) {
        score += it._hay.indexOf(t) === 0 ? 30 : 15;
      } else { ok = false; break; }
    }
    if (!ok) continue;
    if (app.cat !== 'all' && it.cat !== app.cat) continue;
    if (fl.favOnly && favs.indexOf(it.id) < 0) continue;
    if (!toks.length) score = 400 - (it.ord || 0) * 4;
    const fp = favs.indexOf(it.id); if (fp >= 0) score += toks.length ? 26 : 600 - fp * 10;
    const rp = recents.indexOf(it.id); if (rp >= 0) score += toks.length ? 10 : 220 - rp * 10;
    if (toks.length) score += Math.max(0, 40 - it.name.length) / 10;
    list.push({ id: it.id, s: score, date: it.date || '', name: it.name, pin: !!it.pinBottom });
  }
  const cmp = {
    1: (a, b) => String(b.date).localeCompare(String(a.date)) || (b.s - a.s),
    2: (a, b) => (b.s - a.s) || String(b.date).localeCompare(String(a.date)) || a.name.localeCompare(b.name, 'ko'),
    3: (a, b) => a.name.localeCompare(b.name, 'ko'),
    0: (a, b) => (b.s - a.s) || String(b.date).localeCompare(String(a.date)) || a.name.localeCompare(b.name, 'ko')
  }[sort] || ((a, b) => b.s - a.s);
  list.sort((a, b) => (a.pin === b.pin ? cmp(a, b) : a.pin ? 1 : -1));
  return { n: list.length, hits: list.map(({ id, s }) => ({ id, s })), ms: performance.now() - t0 };
}

function search(q, sort) {
  if (app.engine) {
    try { return engine.search(q, sort); } catch (e) { app.engine = false; }
  }
  return jsSearch(q, sort);
}
function favSet() { return S.favs; }

/* ---------------------------------------------------------------- quests */
const ATT_XP = [10, 12, 15, 18, 22, 26, 35];
const ATT_COIN = [5, 8, 10, 12, 15, 20, 30];
function dayClaimedCount(q) { return QUESTS.day.items.filter((i) => i.id !== 'bonus' && q.claimed.day[i.id]).length; }
const QUESTS = {
  day: {
    label: '일일', reset: '매일 KST 00:00', items: [
      { id: 'apps3', name: '서로 다른 앱 3개 열기', goal: 3, xp: 30, coin: 25, get: (q) => q.today.apps.length },
      { id: 'fresh1', name: '오늘 처음 연 앱 1개', goal: 1, xp: 20, coin: 20, get: (q) => q.today.fresh },
      { id: 'fav1', name: '즐겨찾기 1개 추가', goal: 1, xp: 15, coin: 15, get: (q) => q.today.fav },
      { id: 'lab1', name: '랩 앱 1개 실행', goal: 1, xp: 15, coin: 15, get: (q) => q.today.lab },
      { id: 'today1', name: '오늘의 추천 앱 열기', goal: 1, xp: 25, coin: 25, get: (q) => q.today.rec },
      { id: 'bonus', name: '일일 올클리어 보너스', goal: 5, xp: 50, coin: 30, get: (q) => dayClaimedCount(q) }
    ]
  },
  week: {
    label: '주간', reset: '매주 월요일 KST 00:00', items: [
      { id: 'wapps10', name: '서로 다른 앱 10개 열기', goal: 10, xp: 120, coin: 120, get: (q) => q.weekC.apps.length },
      { id: 'wlab3', name: '랩 앱 3회 실행', goal: 3, xp: 60, coin: 60, get: (q) => q.weekC.lab },
      { id: 'wrank1', name: '랭킹 1회 확인', goal: 1, xp: 30, coin: 60, get: (q) => q.weekC.rank }
    ]
  }
};
const QUEST_BY_ID = {};
Object.keys(QUESTS).forEach((sc) => QUESTS[sc].items.forEach((it) => { QUEST_BY_ID[sc + ':' + it.id] = it; }));

function activeQ() { return AC.on ? AC.q : S.q; }
function ensureActive() {
  if (AC.on) { AC.q = normalizeQ(AC.q); return AC.q; }
  S.q = normalizeQ(S.q); return S.q;
}

/* ---------- 코인 · 홈 화면 추가 해금 ---------- */
const UNLOCK_PRICE = {
  notes: 20, novel: 20, voice: 20, cafe: 20, qt: 20, bma: 20, medical: 20, 'medical-archive': 20,
  albalog: 25, moneylog: 25, room: 25, albajangbu: 25, nexus: 25, serviq: 25, wms: 25, devportal: 25, sermon: 25, sports: 30,
  burger: 35, typearena: 35, orbitone: 35,
  draftxi: 40, gag: 40, soccer: 40
};
function priceOf(id) { const it = app.byId.get(id); if (it && it.free) return 0; return UNLOCK_PRICE[id] || 30; }
const COST = { export: 10, signup: 50 };
function myCoins() { return AC.on && AC.ready ? num(AC.profile && AC.profile.coins) : num(S.coins); }
function ownedIds() { return new Set(AC.on && AC.ready ? ((AC.profile && Array.isArray(AC.profile.owned)) ? AC.profile.owned : []) : S.owned); }
function isUnlocked(id) {
  if (id === 'hub') return true;
  const it = app.byId.get(id);
  if (it && it.free) return true;
  return ownedIds().has(id);
}
function addLocalCoins(n) { S.coins = Math.max(0, num(S.coins) + Math.round(Number(n) || 0)); }

function noteOpen(id) {
  const it = app.byId.get(id);
  if (!it) return;
  const local = (q) => {
    q = normalizeQ(q);
    if (!q.today.apps.includes(id)) q.today.apps.push(id);
    if (!q.weekC.apps.includes(id)) q.weekC.apps.push(id);
    if (firstEver) q.today.fresh += 1;
    if (LAB_IDS.has(id) || it.cat === 'lab') { q.today.lab += 1; q.weekC.lab += 1; }
    if (todayPick() === id) q.today.rec = 1;
  };
  const firstEver = !S.ever.includes(id);
  if (firstEver) S.ever.push(id);
  S.lastOpen[id] = kstDay();
  S.recent = [id, ...S.recent.filter((x) => x !== id)].slice(0, 12);
  local(S.q);
  if (AC.on) { local(AC.q); queueAcctSave(); }
  saveSoon(); renderAll();
}
function noteFav(added) {
  if (!added) return;
  const local = (q) => { q = normalizeQ(q); q.today.fav += 1; };
  local(S.q);
  if (AC.on) { local(AC.q); queueAcctSave(); }
  saveSoon(); renderAll();
}
function noteRank() {
  const local = (q) => { q = normalizeQ(q); q.weekC.rank += 1; };
  local(S.q);
  if (AC.on) { local(AC.q); queueAcctSave(); }
  saveSoon();
}
function todayPick() {
  if (!app.items.length) return '';
  const pool = app.items;
  let h = 0; const key = kstDay();
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 100003;
  return pool[h % pool.length].id;
}

/* local claim */
function claimLocal(scope, id) {
  const q = normalizeQ(S.q);
  const item = QUEST_BY_ID[scope + ':' + id];
  if (!item) return { ok: false, msg: '없는 퀘스트입니다' };
  if (q.claimed[scope][id]) return { ok: false, msg: '이미 받았습니다' };
  if (item.get(q) < item.goal) return { ok: false, msg: '아직 조건을 채우지 못했습니다' };
  q.claimed[scope][id] = 1;
  S.xp += item.xp;
  addLocalCoins(item.coin);
  save();
  return { ok: true, msg: '+' + item.xp + ' XP · +' + (item.coin || 0) + ' 코인 · ' + item.name };
}
function claimAttLocal() {
  const q = normalizeQ(S.q);
  if (q.login.last === kstDay()) return { ok: false, msg: '오늘 출석은 이미 받았습니다' };
  q.login.streak = q.login.last === kstDay(-1) ? q.login.streak + 1 : 1;
  q.login.last = kstDay();
  const xp = ATT_XP[Math.min(q.login.streak, 7) - 1];
  const coin = ATT_COIN[Math.min(q.login.streak, 7) - 1];
  S.xp += xp;
  addLocalCoins(coin);
  save();
  return { ok: true, msg: '출석 ' + q.login.streak + '일차 · +' + xp + ' XP · +' + coin + ' 코인', xp, coin };
}

/* ---------------------------------------------------------------- firebase */
const AC = { on: false, user: null, profile: null, q: freshQ(), ready: false, db: null, auth: null, api: null, failed: false };
let fbLoading = null;

function fbError(e) {
  const code = (e && e.code) || '';
  const map = {
    'auth/invalid-email': '이메일 형식이 맞지 않습니다.',
    'auth/missing-password': '비밀번호를 입력해 주세요.',
    'auth/weak-password': '비밀번호는 6자 이상으로 정해 주세요.',
    'auth/email-already-in-use': '이미 가입된 이메일입니다. 로그인으로 들어와 주세요.',
    'auth/invalid-credential': '이메일 또는 비밀번호가 맞지 않습니다.',
    'auth/wrong-password': '비밀번호가 맞지 않습니다.',
    'auth/user-not-found': '가입된 이메일이 없습니다. 회원가입으로 시작해 주세요.',
    'auth/too-many-requests': '시도가 너무 많습니다. 잠시 뒤 다시 해 주세요.',
    'auth/network-request-failed': '네트워크에 연결하지 못했습니다. 연결을 확인해 주세요.',
    'auth/popup-closed-by-user': '구글 로그인 창을 닫았습니다.',
    'auth/popup-blocked': '브라우저가 팝업을 막았습니다. 팝업을 허용하고 다시 눌러 주세요.',
    'auth/requires-recent-login': '보안을 위해 다시 로그인한 뒤 시도해 주세요.',
    'auth/operation-not-allowed': '이 로그인 방법이 콘솔에서 꺼져 있습니다.',
    'permission-denied': '권한이 없습니다. 다시 로그인해 주세요.'
  };
  return map[code] || (e && e.message ? e.message : '알 수 없는 오류가 났습니다.');
}

async function loadFirebase() {
  if (fbLoading) return fbLoading;
  fbLoading = (async () => {
    const V = '10.13.2';
    const [appMod, authMod, fsMod] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/' + V + '/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/' + V + '/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/' + V + '/firebase-firestore.js')
    ]);
    const fapp = appMod.initializeApp(FIREBASE_CONFIG);
    const auth = authMod.getAuth(fapp);
    let db;
    try {
      db = fsMod.initializeFirestore(fapp, {
        localCache: fsMod.persistentLocalCache({ tabManager: fsMod.persistentMultipleTabManager() })
      });
    } catch (e) { db = fsMod.getFirestore(fapp); }
    AC.api = Object.assign({}, authMod, fsMod);
    AC.auth = auth; AC.db = db;
    authMod.onAuthStateChanged(auth, (u) => onAuth(u));
    authMod.setPersistence(auth, authMod.browserLocalPersistence).catch(() => {});
    return true;
  })().catch((e) => { AC.failed = true; fbLoading = null; console.warn('firebase unavailable', e); return false; });
  return fbLoading;
}

function profileRef() { return AC.api.doc(AC.db, 'hub_profiles', AC.user.uid); }
function dailyRef(day) { return AC.api.doc(AC.db, 'hub_profiles', AC.user.uid, 'daily', day || kstDay()); }

/* 가입 조건을 못 채운 Google 계정은 프로필·Auth 계정을 남기지 않고 정리한다 */
async function discardFreshAccount(u) {
  try { await AC.api.deleteDoc(AC.api.doc(AC.db, 'hub_profiles', u.uid)); } catch (e) {}
  let removed = true;
  try { await AC.api.deleteUser(u); } catch (e) { removed = false; console.warn('auth delete failed', e); }
  try { await AC.api.signOut(AC.auth); } catch (e) {}
  AC.on = false; AC.user = null; AC.profile = null; AC.q = freshQ(); AC.ready = false;
  renderAll();
  if (!removed) toast('임시 계정 정리에 실패했습니다 · 잠시 뒤 다시 시도해 주세요');
  return removed;
}

async function onAuth(u) {
  if (!u) {
    AC.on = false; AC.user = null; AC.profile = null; AC.q = freshQ(); AC.ready = false;
    renderAll();
    return;
  }
  AC.user = u; AC.on = true; AC.ready = false;
  renderAll();
  try {
    const snap = await AC.api.getDoc(profileRef());
    let p = snap.exists() ? snap.data() : null;
    if (!p) {
      const isGoogle = (u.providerData || []).some((x) => x.providerId === 'google.com');
      if (isGoogle) {
        /* Google 새 계정도 이메일 가입과 같은 50코인 규칙 */
        const bal = num(S.coins);
        if (bal < COST.signup) {
          await discardFreshAccount(u);
          openSheet(googleNeedCoinsSheet(bal));
          return;
        }
        try {
          const res = await AC.api.runTransaction(AC.db, async (tx) => {
            const ref = AC.api.doc(AC.db, 'hub_profiles', u.uid);
            const s = await tx.get(ref);
            if (s.exists()) return { doc: s.data(), created: false };
            const doc = {
              nickname: (u.displayName || (u.email || 'twhub').split('@')[0] || 'twhub').slice(0, 16),
              emoji: '🙂', bio: '', xp: 0, xpWeek: 0, weekKey: kstWeekKey(),
              weekApps: [], weekLab: 0, weekRank: 0, weekClaimed: {}, streak: 0, lastDay: '',
              coins: bal - COST.signup, owned: Array.isArray(S.owned) ? S.owned.slice() : [],
              favs: [], recent: [], email: u.email || '',
              createdAt: AC.api.serverTimestamp(), updatedAt: AC.api.serverTimestamp()
            };
            tx.set(ref, doc);
            return { doc, created: true };
          });
          p = res.doc;
          if (res.created) { S.coins = bal - COST.signup; S.signupPaid = true; save(); }
          try { const s2 = await AC.api.getDoc(profileRef()); if (s2.exists()) p = s2.data(); } catch (e) {}
        } catch (e) {
          console.warn('google signup failed', e);
          await discardFreshAccount(u);
          openSheet(googleSignupFailedSheet());
          return;
        }
      } else {
        const nick = (pendingSignup && pendingSignup.nickname) || (u.displayName || (u.email || 'twhub').split('@')[0]).slice(0, 16);
        p = {
          nickname: nick || 'twhub', emoji: (pendingSignup && pendingSignup.emoji) || '🙂', bio: '', xp: 0, xpWeek: 0, weekKey: kstWeekKey(),
          weekApps: [], weekLab: 0, weekRank: 0, weekClaimed: {}, streak: 0, lastDay: '',
          coins: Math.max(0, num(S.coins) - (num(S.coins) >= COST.signup ? COST.signup : 0)),
          owned: Array.isArray(S.owned) ? S.owned.slice() : [],
          favs: [], recent: [], createdAt: AC.api.serverTimestamp(), updatedAt: AC.api.serverTimestamp(),
          email: u.email || ''
        };
        S.coins = p.coins; S.signupPaid = true; save();
        await AC.api.setDoc(profileRef(), p);
        p = await AC.api.getDoc(profileRef()).then((s) => s.data());
      }
    }
    AC.profile = p;
    const pWeek = p.weekKey === kstWeekKey() ? p : Object.assign({}, p, { weekApps: [], weekLab: 0, weekRank: 0, weekClaimed: {} });
    const dSnap = await AC.api.getDoc(dailyRef());
    const d = dSnap.exists() ? dSnap.data() : {};
    const sameDay = d.day === kstDay();
    AC.q = normalizeQ({
      day: kstDay(), week: kstWeekKey(),
      today: {
        apps: sameDay && Array.isArray(d.opens) ? d.opens : [],
        fresh: sameDay ? d.fresh : 0, fav: sameDay ? d.favs : 0, lab: sameDay ? d.lab : 0,
        rec: sameDay ? (d.rec ? 1 : 0) : 0
      },
      weekC: { apps: pWeek.weekApps || [], lab: pWeek.weekLab || 0, rank: pWeek.weekRank || 0 },
      claimed: { day: sameDay && d.claimed ? d.claimed : {}, week: pWeek.weekClaimed || {} },
      login: { last: p.lastDay || '', streak: p.streak || 0 }
    });
    AC.ready = true;
    renderAll();
    maybeOfferMigration();
  } catch (e) {
    console.warn('profile load failed', e);
    AC.failed = true;
    AC.q = S.q;
    AC.ready = true;
    renderAll();
    toast('계정 정보를 불러오지 못했습니다 · 로컬 기록으로 계속합니다');
  }
}

let acctSaveT = 0;
function queueAcctSave() {
  if (!AC.on) return;
  clearTimeout(acctSaveT);
  acctSaveT = setTimeout(saveAcctQ, 500);
}
async function saveAcctQ() {
  if (!AC.on || !AC.ready) return;
  const q = normalizeQ(AC.q);
  try {
    await AC.api.setDoc(dailyRef(), {
      opens: q.today.apps, fresh: q.today.fresh, favs: q.today.fav, lab: q.today.lab,
      rec: !!q.today.rec, claimed: q.claimed.day, day: kstDay(), updatedAt: AC.api.serverTimestamp()
    }, { merge: true });
    await AC.api.setDoc(profileRef(), {
      weekKey: q.week, weekApps: q.weekC.apps, weekLab: q.weekC.lab, weekRank: q.weekC.rank,
      weekClaimed: q.claimed.week, lastDay: q.login.last, streak: q.login.streak,
      updatedAt: AC.api.serverTimestamp()
    }, { merge: true });
  } catch (e) { console.warn('account save failed', e); }
}

async function claimAccount(scope, id) {
  const item = QUEST_BY_ID[scope + ':' + id];
  if (!item || !AC.on || !AC.ready) return { ok: false, msg: '로그인 상태를 확인해 주세요' };
  const wk = kstWeekKey();
  try {
    const res = await AC.api.runTransaction(AC.db, async (tx) => {
      const pRef = profileRef(), dRef = dailyRef();
      const pSnap = await tx.get(pRef);
      const dSnap = await tx.get(dRef);
      if (!pSnap.exists()) throw new Error('profile');
      const p = pSnap.data();
      const d = dSnap.exists() ? dSnap.data() : {};
      const claimedDay = d.claimed && typeof d.claimed === 'object' ? Object.assign({}, d.claimed) : {};
      const claimedWeek = p.weekKey === wk && p.weekClaimed ? Object.assign({}, p.weekClaimed) : {};
      const store = scope === 'day' ? claimedDay : claimedWeek;
      if (store[id]) return { ok: false, msg: '이미 받았습니다' };
      const q = {
        day: kstDay(), week: wk,
        today: { apps: d.opens || [], fresh: d.fresh || 0, fav: d.favs || 0, lab: d.lab || 0, rec: d.rec ? 1 : 0 },
        weekC: { apps: (p.weekKey === wk && p.weekApps) || [], lab: (p.weekKey === wk && p.weekLab) || 0, rank: (p.weekKey === wk && p.weekRank) || 0 },
        claimed: { day: claimedDay, week: claimedWeek },
        login: { last: p.lastDay || '', streak: p.streak || 0 }
      };
      if (item.get(q) < item.goal) return { ok: false, msg: '아직 조건을 채우지 못했습니다' };
      const baseXp = Math.max(0, Number(p.xp) || 0);
      const baseWeek = p.weekKey === wk ? Math.max(0, Number(p.xpWeek) || 0) : 0;
      const baseCoins = Math.max(0, Number(p.coins) || 0);
      const gainCoin = Math.max(0, Math.round(Number(item.coin) || 0));
      if (scope === 'day') claimedDay[id] = 1; else claimedWeek[id] = 1;
      tx.set(dRef, { claimed: claimedDay, day: kstDay(), updatedAt: AC.api.serverTimestamp() }, { merge: true });
      tx.set(pRef, {
        xp: baseXp + item.xp, xpWeek: baseWeek + item.xp, weekKey: wk,
        coins: baseCoins + gainCoin,
        weekClaimed: claimedWeek, updatedAt: AC.api.serverTimestamp()
      }, { merge: true });
      return { ok: true, msg: '+' + item.xp + ' XP · +' + gainCoin + ' 코인 · ' + item.name, xp: item.xp, coin: gainCoin };
    });
    if (res.ok) {
      AC.profile = Object.assign({}, AC.profile, { xp: (Number(AC.profile.xp) || 0) + item.xp, coins: num(AC.profile.coins) + (item.coin || 0) });
      AC.q = normalizeQ(AC.q);
      AC.q.claimed[scope][id] = 1;
      /* the device copy follows along so a later backup still has it */
      claimLocal(scope, id);
      renderAll();
    } else toast(res.msg);
    return res;
  } catch (e) {
    console.warn(e);
    toast(fbError(e));
    return { ok: false, msg: fbError(e) };
  }
}

async function claimAttAccount() {
  if (!AC.on || !AC.ready) return { ok: false, msg: '로그인이 필요합니다' };
  if (AC.q.login.last === kstDay()) { toast('오늘 출석은 이미 받았습니다'); return { ok: false }; }
  const streak = AC.q.login.last === kstDay(-1) ? AC.q.login.streak + 1 : 1;
  const xp = ATT_XP[Math.min(streak, 7) - 1];
  const coin = ATT_COIN[Math.min(streak, 7) - 1];
  try {
    await AC.api.runTransaction(AC.db, async (tx) => {
      const pRef = profileRef();
      const pSnap = await tx.get(pRef);
      if (!pSnap.exists()) throw new Error('profile');
      const p = pSnap.data();
      if (p.lastDay === kstDay()) return;
      const wk = kstWeekKey();
      const baseWeek = p.weekKey === wk ? Math.max(0, Number(p.xpWeek) || 0) : 0;
      tx.set(pRef, {
        xp: Math.max(0, Number(p.xp) || 0) + xp, xpWeek: baseWeek + xp, weekKey: wk,
        coins: Math.max(0, Number(p.coins) || 0) + coin,
        streak, lastDay: kstDay(), updatedAt: AC.api.serverTimestamp()
      }, { merge: true });
    });
    AC.q.login = { last: kstDay(), streak };
    AC.profile = Object.assign({}, AC.profile, { xp: (Number(AC.profile.xp) || 0) + xp, coins: num(AC.profile.coins) + coin });
    claimAttLocal();
    renderAll();
    toast('출석 ' + streak + '일차 · +' + xp + ' XP · +' + coin + ' 코인');
    return { ok: true };
  } catch (e) { toast(fbError(e)); return { ok: false }; }
}

/* ---------------- auth actions */
let pendingSignup = null;
async function doSignup(email, pw, nickname, emoji) {
  if (!AC.auth) { const ok = await loadFirebase(); if (!ok) throw new Error('네트워크에 연결하지 못했습니다. 로컬 기록은 그대로 쓸 수 있습니다.'); }
  const nick = String(nickname || '').trim();
  if (nick.length < 2 || nick.length > 16) throw new Error('닉네임은 2~16자로 정해 주세요.');
  if (String(pw).length < 6) throw new Error('비밀번호는 6자 이상으로 정해 주세요.');
  const dup = await AC.api.getDocs(AC.api.query(AC.api.collection(AC.db, 'hub_profiles'), AC.api.where('nickname', '==', nick), AC.api.limit(1)));
  if (!dup.empty) throw new Error('이미 쓰고 있는 닉네임입니다. 다른 이름을 골라 주세요.');
  pendingSignup = { nickname: nick, emoji: emoji || '🙂' };
  const coinsNow = num(S.coins);
  const fee = coinsNow >= COST.signup ? COST.signup : 0;
  const cred = await AC.api.createUserWithEmailAndPassword(AC.auth, email.trim(), pw);
  const u = cred.user;
  await AC.api.setDoc(AC.api.doc(AC.db, 'hub_profiles', u.uid), {
    nickname: nick, emoji: emoji || '🙂', bio: '', xp: 0, xpWeek: 0, weekKey: kstWeekKey(),
    weekApps: [], weekLab: 0, weekRank: 0, weekClaimed: {}, streak: 0, lastDay: '',
    coins: coinsNow - fee, owned: Array.isArray(S.owned) ? S.owned.slice() : [],
    favs: [], recent: [], email: u.email || '', createdAt: AC.api.serverTimestamp(), updatedAt: AC.api.serverTimestamp()
  }, { merge: true });
  S.coins = coinsNow - fee; S.signupPaid = true; save();
  return u;
}
async function doLogin(email, pw) {
  if (!AC.auth) { const ok = await loadFirebase(); if (!ok) throw new Error('네트워크에 연결하지 못했습니다.'); }
  return AC.api.signInWithEmailAndPassword(AC.auth, email.trim(), pw);
}
async function doGoogle() {
  if (!AC.auth) { const ok = await loadFirebase(); if (!ok) throw new Error('네트워크에 연결하지 못했습니다.'); }
  const prov = new AC.api.GoogleAuthProvider();
  return AC.api.signInWithPopup(AC.auth, prov);
}
async function doLogout() {
  if (!AC.auth) return;
  meUI.mode = 'login';
  await AC.api.signOut(AC.auth);
  toast('로그아웃했습니다 · 로컬 기록은 그대로 남아 있습니다');
}
async function doReset(email) {
  if (!AC.auth) { const ok = await loadFirebase(); if (!ok) throw new Error('네트워크에 연결하지 못했습니다.'); }
  if (!String(email || '').includes('@')) throw new Error('가입한 이메일을 입력해 주세요.');
  await AC.api.sendPasswordResetEmail(AC.auth, email.trim());
}
async function doChangePassword(cur, next) {
  const u = AC.user;
  if (!u) throw new Error('로그인이 필요합니다.');
  if (!u.email) throw new Error('이 계정은 비밀번호가 없습니다.');
  if (String(next).length < 6) throw new Error('새 비밀번호는 6자 이상으로 정해 주세요.');
  const cred = AC.api.EmailAuthProvider.credential(u.email, cur);
  await AC.api.reauthenticateWithCredential(u, cred);
  await AC.api.updatePassword(u, next);
}
async function doDeleteAccount() {
  const u = AC.user;
  if (!u) throw new Error('로그인이 필요합니다.');
  try { await AC.api.deleteDoc(dailyRef()); } catch (e) {}
  try {
    const col = AC.api.collection(AC.db, 'hub_profiles', u.uid, 'daily');
    const all = await AC.api.getDocs(col);
    await Promise.all(all.docs.map((d) => AC.api.deleteDoc(d.ref)));
  } catch (e) {}
  await AC.api.deleteDoc(profileRef());
  await AC.api.deleteUser(u);
}

/* ---------------- local → account migration */
function localHasRecords() {
  const q = normalizeQ(S.q);
  return S.xp > 0 || S.favs.length > 0 || S.recent.length > 0 || q.today.apps.length > 0 ||
    Object.keys(q.claimed.day).length > 0 || q.login.streak > 0;
}
function maybeOfferMigration() {
  if (!AC.on || !AC.user) return;
  const uid = AC.user.uid;
  if (!localHasRecords()) return;
  if (S.migrate && S.migrate.uid === uid) return;
  openSheet(migrateSheet(uid));
}

async function runMigration(uid) {
  const lq = normalizeQ(S.q);
  const p = AC.profile || {};
  const wk = kstWeekKey();
  const pWeek = p.weekKey === wk ? p : { weekApps: [], weekLab: 0, weekRank: 0, weekClaimed: {} };
  try {
    const dSnap = await AC.api.getDoc(dailyRef());
    const d = dSnap.exists() ? dSnap.data() : {};
    const sameDay = d.day === kstDay();
    const mergedOpens = Array.from(new Set([...(sameDay ? d.opens || [] : []), ...lq.today.apps]));
    const mergedClaimedDay = Object.assign({}, sameDay ? d.claimed || {} : {}, lq.claimed.day);
    const mergedWeekApps = Array.from(new Set([...(pWeek.weekApps || []), ...lq.weekC.apps]));
    const mergedClaimedWeek = Object.assign({}, pWeek.weekClaimed || {}, lq.claimed.week);
    const acctXp = Math.max(0, Number(p.xp) || 0);
    const mergedXp = Math.max(acctXp, S.xp);
    const acctWeek = p.weekKey === wk ? Math.max(0, Number(p.xpWeek) || 0) : 0;
    const mergedWeek = Math.max(acctWeek, S.xp);
    const mergedStreak = Math.max(Number(p.streak) || 0, lq.login.streak);
    const lastDay = (p.lastDay || '') > lq.login.last ? p.lastDay : lq.login.last;
    const mergedFavs = Array.from(new Set([...(p.favs || []), ...S.favs]));
    const mergedRecent = Array.from(new Set([...(p.recent || []), ...S.recent])).slice(0, 12);
    const acctCoins = Math.max(0, Number(p.coins) || 0);
    const mergedCoins = S.signupPaid ? acctCoins : Math.max(acctCoins, num(S.coins));
    const mergedOwned = Array.from(new Set([...(Array.isArray(p.owned) ? p.owned : []), ...S.owned]));

    const batch = AC.api.writeBatch(AC.db);
    batch.set(dailyRef(), {
      opens: mergedOpens, fresh: Math.max(sameDay ? d.fresh || 0 : 0, lq.today.fresh),
      favs: Math.max(sameDay ? d.favs || 0 : 0, lq.today.fav), lab: Math.max(sameDay ? d.lab || 0 : 0, lq.today.lab),
      rec: !!(d.rec || lq.today.rec), claimed: mergedClaimedDay, day: kstDay(), updatedAt: AC.api.serverTimestamp()
    }, { merge: true });
    batch.set(profileRef(), {
      xp: mergedXp, xpWeek: mergedWeek, weekKey: wk, weekApps: mergedWeekApps,
      weekLab: Math.max(Number(pWeek.weekLab) || 0, lq.weekC.lab), weekRank: Math.max(Number(pWeek.weekRank) || 0, lq.weekC.rank),
      weekClaimed: mergedClaimedWeek, streak: mergedStreak, lastDay,
      favs: mergedFavs, recent: mergedRecent, coins: mergedCoins, owned: mergedOwned, updatedAt: AC.api.serverTimestamp()
    }, { merge: true });
    await batch.commit();

    AC.profile = Object.assign({}, p, { xp: mergedXp, xpWeek: mergedWeek, weekKey: wk, streak: mergedStreak, lastDay, favs: mergedFavs, recent: mergedRecent, coins: mergedCoins, owned: mergedOwned });
    S.coins = mergedCoins; S.owned = mergedOwned; S.signupPaid = false;
    AC.q = normalizeQ({
      day: kstDay(), week: wk,
      today: { apps: mergedOpens, fresh: Math.max(sameDay ? d.fresh || 0 : 0, lq.today.fresh), fav: Math.max(sameDay ? d.favs || 0 : 0, lq.today.fav), lab: Math.max(sameDay ? d.lab || 0 : 0, lq.today.lab), rec: !!(d.rec || lq.today.rec) },
      weekC: { apps: mergedWeekApps, lab: Math.max(Number(pWeek.weekLab) || 0, lq.weekC.lab), rank: Math.max(Number(pWeek.weekRank) || 0, lq.weekC.rank) },
      claimed: { day: mergedClaimedDay, week: mergedClaimedWeek },
      login: { last: lastDay, streak: mergedStreak }
    });
    S.migrate = { uid, at: Date.now(), choice: 'import' };
    save();
    closeSheet();
    renderAll();
    toast('기기 기록을 계정으로 가져왔습니다');
  } catch (e) {
    console.warn(e);
    toast('가져오기에 실패했습니다 · 기록은 그대로입니다');
  }
}

/* ---------------------------------------------------------------- first-visit guide */
const STEPS = [
  { art: '🧩', title: '여기는 TW HUB', body: '직접 쓰려고 만든 웹앱과 게임 23개를 한곳에 모았습니다. 전부 브라우저에서 바로 열립니다.' },
  { art: '🧭', title: '위아래 메뉴로 화면을 나눴어요', body: '위쪽 메뉴와 아래 탭에서 홈·작업·랭킹·퀘스트·내정보를 오갑니다. 한 화면에 한 가지만 보여 줍니다.' },
  { art: '🙂', title: '로그인 없이 다 써볼 수 있어요', body: '앱 열기·즐겨찾기·레벨·퀘스트가 이 기기에 쌓입니다. 계정을 만들면 그 기록을 그대로 가져가 랭킹에 참여합니다.' }
];
let obStep = 0;
function openOnboarding(fromMe) {
  obStep = 0;
  paintOnboarding();
  $('#onboard').hidden = false;
  document.body.classList.add('no-scroll');
}
function paintOnboarding() {
  const st = STEPS[obStep];
  $('#onboardArt').textContent = st.art;
  $('#onboardStep').textContent = (obStep + 1) + ' / ' + STEPS.length;
  $('#onboardTitle').textContent = st.title;
  $('#onboardBody').textContent = st.body;
  $('#onboardDots').innerHTML = STEPS.map((_, i) => '<i class="' + (i === obStep ? 'on' : '') + '"></i>').join('');
  const next = $('[data-onboard-next]');
  next.textContent = obStep === STEPS.length - 1 ? '시작하기' : '다음';
}
function closeOnboarding(skipped) {
  $('#onboard').hidden = true;
  document.body.classList.remove('no-scroll');
  S.settings.onboarded = true;
  saveSoon();
  if (!skipped) toast('준비됐습니다. 홈에서 바로 둘러보세요', '✦');
  renderHome();
}
function checklistState() {
  return {
    open: S.ever.length > 0,
    fav: S.favs.length > 0,
    look: !!(S.settings.seen && S.settings.seen.ranking && S.settings.seen.quests)
  };
}
function renderChecklist() {
  const host = $('#homeChecklist');
  if (!host) return;
  const st = checklistState();
  const done = Object.values(st).filter(Boolean).length;
  if (done >= 3 || S.settings.checklistDone) { host.hidden = true; return; }
  host.hidden = false;
  const row = (ok, title, sub, act) =>
    '<button type="button" class="check-row' + (ok ? ' done' : '') + '" data-nav="' + act + '"><span class="check-box">' + (ok ? '✓' : '') + '</span>' +
    '<span class="check-txt"><b>' + title + '</b><small>' + sub + '</small></span>' + (ok ? '' : '<span class="chev">›</span>') + '</button>';
  host.innerHTML = '<div class="block-head"><h2>처음이면 이 세 개부터</h2><span class="block-more">' + done + '/3</span></div>' +
    '<div class="checklist">' +
    row(st.open, '앱 하나 열어보기', '작업에서 아무 앱이나 눌러 보세요', 'works') +
    row(st.fav, '마음에 드는 앱 즐겨찾기', '카드 오른쪽 위 하트를 누르면 저장됩니다', 'works') +
    row(st.look, '랭킹·퀘스트 구경하기', '레벨과 오늘의 퀘스트를 확인해 보세요', 'quests') +
    '</div>';
}
function markSeen(key) {
  if (!S.settings.seen) S.settings.seen = {};
  if (!S.settings.seen[key]) { S.settings.seen[key] = true; saveSoon(); renderChecklist(); }
  const st = checklistState();
  if (st.open && st.fav && st.look && !S.settings.checklistDone) {
    S.settings.checklistDone = true; saveSoon();
    setTimeout(() => toast('처음 할 일을 모두 해봤습니다 · 이제 편하게 쓰세요', '🎉'), 700);
  }
}
function helpSheet() {
  return '<h2>이 화면이 처음이라면</h2><p class="sh-sub">어려운 말 없이 짧게 설명합니다.</p>' +
    '<div class="help-list">' +
    '<div><b>레벨 · XP</b><span>앱을 열고 퀘스트를 받으면 쌓이는 점수입니다. XP가 차면 레벨이 오릅니다.</span></div>' +
    '<div><b>퀘스트</b><span>오늘·이번 주에 하면 좋은 일 목록입니다. 조건을 채우면 보상을 받을 수 있습니다.</span></div>' +
    '<div><b>랭킹</b><span>로그인한 사람들의 XP 순위입니다. 로그인 전에는 내 기록만 보여 줍니다.</span></div>' +
    '<div><b>로컬 기록</b><span>로그인하지 않아도 이 기기에 쌓입니다. 계정을 만들면 그대로 가져갑니다.</span></div>' +
    '</div>' +
    '<div class="sheet-actions"><button type="button" class="btn-wide primary" data-sheet-act="onboard">소개 다시 보기</button>' +
    '<button type="button" class="btn-wide ghost" data-sheet-act="sheet-close">닫기</button></div>';
}

/* ---------------------------------------------------------------- router */
const ROUTES = ['home', 'works', 'ranking', 'quests', 'me', 'about', 'open'];
let routeName = 'home';
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const parts = h.split('/');
  const name = parts[0] || 'home';
  let param = parts[1] || '';
  try { param = decodeURIComponent(param); } catch (e) {}
  return { name: ROUTES.includes(name) ? name : 'home', param };
}
function go(name, opts) {
  if (!ROUTES.includes(name)) name = 'home';
  const hash = '#/' + name;
  if (location.hash !== hash) {
    if (opts && opts.replace) history.replaceState(null, '', hash);
    else location.hash = hash;
    return;
  }
  routeName = name;
  paintRoute();
}
const scrollMem = {};
let lastRoute = null;
function paintRoute() {
  const { name, param } = parseHash();
  if (lastRoute && lastRoute !== name) scrollMem[lastRoute] = window.scrollY;
  if (name !== 'open') VWfrom = name;
  routeName = name; lastRoute = name;
  $$('.screen').forEach((s) => s.classList.toggle('is-on', s.dataset.screen === name));
  $$('.hdr-link').forEach((a) => a.classList.toggle('is-on', a.dataset.nav === name));
  $$('.tab').forEach((a) => a.classList.toggle('is-on', a.dataset.tab === name));
  document.body.classList.toggle('has-tabbar', name !== 'open');
  document.body.classList.toggle('is-viewer', name === 'open');
  if (name === 'open') { mountViewer(param); }
  else { unmountViewer(); }
  if (name === 'works') { renderWorks(); }
  if (name === 'ranking' || name === 'quests') markSeen(name);
  if (name === 'home') { renderHome(); }
  if (name === 'quests') { renderQuests(); }
  if (name === 'ranking') { noteRank(); renderRanking(); if (AC.on) loadRanking(); }
  if (name === 'me') { renderMe(); }
  if (name !== 'open') window.scrollTo({ top: Math.min(scrollMem[name] || 0, 2000), behavior: 'auto' });
}

/* ---------------------------------------------------------------- header + home */
function acctLabel() {
  if (AC.on) {
    const p = AC.profile || {};
    return { name: p.nickname || '내 계정', ava: p.emoji || '🙂', lv: 'Lv ' + levelOf(AC.profile && AC.profile.xp).lv };
  }
  const p = S.profile;
  return { name: p.nickname || '로그인', ava: p.emoji || '?', lv: p.nickname ? 'Lv ' + levelOf(S.xp).lv + ' · 로컬' : '게스트' };
}
function renderHeader() {
  const l = acctLabel();
  $('#acctAva').textContent = l.ava;
  $('#acctName').textContent = l.name;
  $('#acctLv').textContent = l.lv;
  $('#acctChip').classList.toggle('is-on', AC.on || !!S.profile.nickname);
  const cb = $('#coinBalance');
  if (cb) cb.textContent = fmt(myCoins());
  const chip = $('#coinChip');
  if (chip) chip.title = '코인 ' + fmt(myCoins()) + '개 · 퀘스트에서 벌고 앱 홈 화면 추가에 씁니다';
}
function myXp() { return AC.on ? Math.max(0, Number(AC.profile && AC.profile.xp) || 0) : S.xp; }
function lvlCardHTML(q, xp, label) {
  const l = levelOf(xp);
  const doneToday = QUESTS.day.items.filter((i) => i.id !== 'bonus' && q.claimed.day[i.id]).length;
  return '<div class="lvl-card" style="--p:' + l.pct.toFixed(1) + '">' +
    '<div class="lvl-ring"><span>Lv ' + l.lv + '</span></div>' +
    '<div class="lvl-meta"><b>' + esc(label) + '</b><small>' + fmt(xp) + ' XP' + (l.next ? ' · 다음 레벨까지 ' + fmt(Math.max(0, l.next - xp)) : ' · 최고 레벨') + '</small>' +
    '<div class="lvl-bar"><i style="width:' + l.pct.toFixed(1) + '%"></i></div>' +
    '<div class="lvl-foot"><span>' + (q.login.streak || 0) + '일 연속</span><span>오늘 퀘스트 ' + doneToday + '/5</span></div>' +
    '</div></div>' +
    '<div class="lvl-stats">' +
    '<div class="lvl-stat"><b data-xp-live>' + fmt(xp) + '</b><small>XP</small></div>' +
    '<div class="lvl-stat"><b>' + (q.login.streak || 0) + '일</b><small>연속 출석</small></div>' +
    '<div class="lvl-stat"><b>' + doneToday + '/5</b><small>일일 완료</small></div>' +
    '</div>';
}
function renderHome() {
  const q = activeQ();
  const l = levelOf(myXp());
  $('#homeHi').textContent = AC.on ? (AC.profile.nickname || '안녕하세요') + '님, 무엇을 열까요?' : '무엇을 열까요?';
  $('#homeSub').textContent = AC.on ? '로그인 중 · 랭킹과 퀘스트가 계정에 쌓입니다.' : '로그인 없이도 기록이 이 기기에 쌓입니다.';
  const shortcuts = [
    { icon: '🗂', name: '작업 전체', sub: app.items.length + '개', nav: 'works' },
    { icon: '🏆', name: '랭킹', sub: '주간 · 전체', nav: 'ranking' },
    { icon: '✅', name: '퀘스트', sub: '오늘 ' + QUESTS.day.items.filter((i) => i.id !== 'bonus' && q.claimed.day[i.id]).length + '/5', nav: 'quests' },
    { icon: '👤', name: AC.on ? '내정보' : '로그인', sub: AC.on ? 'Lv ' + l.lv : '계정 만들기', nav: 'me' }
  ];
  $('#homeShortcuts').innerHTML = shortcuts.map((s) =>
    '<button type="button" class="short" data-nav="' + s.nav + '"><span class="s-ic">' + s.icon + '</span><b>' + esc(s.name) + '</b><small>' + esc(s.sub) + '</small></button>'
  ).join('');
  const recents = S.recent.slice(0, 5).map((id) => app.byId.get(id)).filter(Boolean);
  $('#homeRecentBlock').hidden = recents.length === 0;
  $('#homeRecent').innerHTML = recents.map((it) =>
    '<button type="button" class="recent-chip" data-open="' + it.id + '"><s>' + esc(it.glyph || '•') + '</s><b>' + esc(it.name) + '</b></button>'
  ).join('');
  /* 순서: 바로가기 → (최근 있으면 최근 연 앱) → 체크리스트 / 처음이면 체크리스트가 위로 */
  const checklist = $('#homeChecklist');
  if (checklist) {
    if (recents.length === 0) $('#homeShortcuts').insertAdjacentElement('afterend', checklist);
    else $('#homeRecentBlock').insertAdjacentElement('afterend', checklist);
  }
  renderRecentSearches();
  renderChecklist();
}
function renderRecentSearches() {
  const host = $('#homeSearches');
  if (!host) return;
  const list = (S.settings.searches || []).slice(0, 5);
  host.hidden = list.length === 0;
  host.innerHTML = list.length ? '<span class="rs-label">최근 검색</span>' + list.map((q) =>
    '<button type="button" class="rs-chip" data-search="' + esc(q) + '">' + esc(q) + '</button>').join('') +
    '<button type="button" class="rs-clear" data-search-clear aria-label="최근 검색 지우기">지우기</button>' : '';
}
function homeResultHTML(list) {
  return list.map((it) =>
    '<button type="button" class="p-row" data-open="' + it.id + '">' +
    '<span class="p-glyphbox" style="--h:' + (it.hue % 360) + '">' + esc((it.glyph || '').slice(0, 2)) + '</span>' +
    '<span class="p-txt"><b>' + esc(it.name) + '</b><span>' + esc(it.sub) + '</span></span>' +
    '<span class="p-cat">' + (CAT_LABEL[it.cat] || '') + '</span></button>'
  ).join('');
}

/* ---------------------------------------------------------------- works */
const fl = { favOnly: false };
function pillsHTML() {
  return '<span class="pill-ind" id="pillInd" aria-hidden="true"></span>' + CATS.map((c) => {
    const n = c === 'all' ? app.items.length : app.items.filter((i) => i.cat === c).length;
    return '<button type="button" class="pill' + (app.cat === c ? ' is-on' : '') + '" role="tab" aria-selected="' + (app.cat === c) + '" data-cat="' + c + '">' +
      CAT_LABEL[c] + '<i>' + n + '</i></button>';
  }).join('');
}
function movePill() {
  const active = $('#pills .pill.is-on'), ind = $('#pillInd');
  if (!active || !ind) return;
  ind.style.width = active.offsetWidth + 'px';
  ind.style.transform = 'translateX(' + (active.offsetLeft - 4 + 3) + 'px)';
}
function cardHTML(it, i) {
  const fav = S.favs.includes(it.id);
  const badge = it.status ? '<span class="status-badge">' + esc(it.status) + '</span>' : '';
  const glyphSmall = (it.glyph || '').length > 5 ? ' sm' : '';
  return '<article class="card" data-id="' + it.id + '" style="--h:' + (it.hue % 360) + ';animation-delay:' + Math.min(i * 14, 220) + 'ms">' +
    '<button type="button" class="card-open" data-open="' + it.id + '" aria-label="' + esc(it.name) + ' 자세히 보기">' +
    '<div class="poster"><span class="p-no">' + esc(it.no) + '</span>' +
    '<span class="p-glyph' + glyphSmall + '">' + esc(it.glyph) + '</span>' +
    '<span class="p-kind">' + esc(it.kind) + '</span>' + badge + '</div></button>' +
    '<button type="button" class="fav-btn' + (fav ? ' is-on' : '') + '" data-fav="' + it.id + '" aria-pressed="' + fav + '" aria-label="' + esc(it.name) + ' 즐겨찾기">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-9a4.2 4.2 0 017-2.9A4.2 4.2 0 0119 11c0 4.6-7 9-7 9z"/></svg></button>' +
    '<div class="card-body"><div class="card-meta">' + (CAT_LABEL[it.cat] || '') + (it.ver ? ' <span class="ver-chip">' + esc(it.ver) + '</span>' : '') + '</div>' +
    '<h3 class="card-title">' + esc(it.name) + '</h3><p class="card-sub">' + esc(it.sub) + '</p>' +
    '<div class="card-foot">' + it.tags.slice(0, 2).map((t) => '<span class="tech">' + esc(t) + '</span>').join('') + '</div></div></article>';
}
function catalogErrorHTML() {
  return '<p class="empty-mark">⚡</p><b>앱 목록을 불러오지 못했어요</b>' +
    '<p>연결이 잠깐 끊겼거나, 저장된 화면이 오래됐을 수 있어요. 다시 시도해 주세요.</p>' +
    '<div class="empty-actions"><button type="button" class="btn primary" data-reload="retry">다시 시도</button>' +
    '<button type="button" class="btn" data-reload="hard">새로고침</button></div>';
}
function renderWorks() {
  if (!app.ready) {
    const empty = $('#empty');
    if (app.loadError) {
      $('#grid').hidden = true; $('#grid').innerHTML = '';
      empty.hidden = false; empty.innerHTML = catalogErrorHTML();
      $('#count').textContent = '불러오지 못함';
      $('#engineLine').innerHTML = '<span class="e-dot"></span>Rust WASM <b>—</b>';
      return;
    }
    empty.hidden = true; $('#grid').hidden = false;
    $('#grid').innerHTML = skeletonCards(8);
    $('#count').textContent = '불러오는 중';
    return;
  }
  const res = search(app.q, app.sort);
  app.ms = res.ms;
  const list = res.hits.map((h) => app.byId.get(h.id)).filter(Boolean);
  const grid = $('#grid');
  grid.innerHTML = list.map(cardHTML).join('');
  grid.classList.toggle('is-list', app.view === 'list');
  const empty = $('#empty');
  empty.hidden = list.length > 0;
  grid.hidden = list.length === 0;
  if (empty.hidden === false) {
    empty.innerHTML = fl.favOnly
      ? '<p class="empty-mark">♥</p><b>아직 담아둔 앱이 없습니다</b><p>카드 오른쪽 위 하트를 누르면 여기에 모입니다.</p><button type="button" class="btn btn-ghost" data-empty-all>전체 앱 보기</button>'
      : app.q
        ? '<p class="empty-mark">⌕</p><b>"' + esc(app.q) + '"에 걸리는 게 없습니다</b><p>초성으로도 찾아보세요. 예: <button type="button" class="inline-btn" data-query="ㅇㅂㄹㄱ">ㅇㅂㄹㄱ</button> · <button type="button" class="inline-btn" data-query="ㄱㅇ">ㄱㅇ</button></p><button type="button" class="btn btn-ghost" id="resetBtn">전체 보기</button>'
        : '<p class="empty-mark">🗂</p><b>여기에 앱이 없습니다</b><p>분류를 바꾸거나 검색어를 지워 보세요.</p><button type="button" class="btn btn-ghost" data-empty-all>전체 보기</button>';
  }
  $('#count').textContent = list.length + '개' + (app.q ? ' · 검색 결과' : '');
  $('#engineLine').innerHTML = '<span class="e-dot"></span>Rust WASM <b>' + fmtMs(res.ms) + '</b>';
  $('#pills').innerHTML = pillsHTML();
  movePill();
}
function fmtMs(ms) {
  if (!ms && ms !== 0) return '—';
  if (ms < 0.01) return '<0.01ms';
  if (ms < 1) return ms.toFixed(2) + 'ms';
  return ms.toFixed(1) + 'ms';
}

/* ---------------------------------------------------------------- detail */
function openDetail(id) {
  const it = app.byId.get(id);
  if (!it) return;
  const fav = S.favs.includes(id);
  const unlocked = isUnlocked(id);
  const price = priceOf(id);
  const inPage = String(it.url).startsWith('#') || String(it.url).startsWith('./');
  const next = app.items.filter((x) => x.cat === it.cat && x.id !== it.id).slice(0, 3);
  $('#drawerScroll').innerHTML =
    '<div class="d-hero" style="--h:' + (it.hue % 360) + '">' +
    '<button type="button" class="d-close" data-close-drawer aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
    '<div class="d-glyph">' + esc(it.glyph) + '</div><div class="d-kind">' + esc(it.kind) + (it.ver ? ' · ' + esc(it.ver) : '') + (it.status ? ' · ' + esc(it.status) : '') + '</div></div>' +
    '<h2 class="d-title" id="drawerTitle">' + esc(it.name) + '</h2><p class="d-sub">' + esc(it.sub) + '</p>' +
    '<div class="d-meta"><span class="accent">' + (CAT_LABEL[it.cat] || '') + '</span>' + (it.date ? '<span>' + esc(String(it.date).replace(/-/g, '.')) + ' 업데이트</span>' : '') + '</div>' +
    '<div class="d-actions"><a class="act primary" href="#/open/' + encodeURIComponent(it.id) + '" data-launch="' + it.id + '">열기 <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg></a>' +
    '<button type="button" class="act' + (unlocked ? ' is-on' : '') + '" data-unlock="' + it.id + '">' + (unlocked ? '✓ 홈 화면에 추가' : (price === 0 ? '무료 · 바로 설치 안내' : '🔒 홈 화면에 추가 · 🪙' + price)) + '</button>' +
    '<button type="button" class="act' + (fav ? ' is-on' : '') + '" data-fav="' + it.id + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-9a4.2 4.2 0 017-2.9A4.2 4.2 0 0119 11c0 4.6-7 9-7 9z"/></svg>' + (fav ? '저장됨' : '즐겨찾기') + '</button>' +
    '<button type="button" class="act" data-copy="' + it.id + '">링크 복사</button></div>' +
    '<div class="d-sec"><h4>소개</h4><p class="d-desc">' + esc(it.desc) + '</p></div>' +
    (it.feats && it.feats.length ? '<div class="d-sec"><h4>주요 기능</h4><ul class="d-list">' + it.feats.map((f) => '<li>' + esc(f) + '</li>').join('') + '</ul></div>' : '') +
    '<div class="d-sec"><h4>스택</h4><div class="d-tags">' + (it.stack.length ? it.stack : it.tags).map((t) => '<span class="tech">' + esc(t) + '</span>').join('') + '</div></div>' +
    (next.length ? '<div class="d-sec"><h4>같은 분류</h4><div class="d-next">' + next.map((n) => '<button type="button" data-open="' + n.id + '">' + esc(n.name) + '</button>').join('') + '</div></div>' : '');
  const d = $('#drawer');
  d.hidden = false;
  requestAnimationFrame(() => d.classList.add('is-open'));
  document.body.classList.add('no-scroll');
  if (matchMedia('(max-width:820px)').matches) $('#drawerPanel').style.setProperty('--sheet-h', '86dvh');
  $('#drawerScroll').scrollTop = 0;
}
function closeDetail() {
  const d = $('#drawer');
  if (d.hidden) return;
  d.classList.remove('is-open');
  document.body.classList.remove('no-scroll');
  setTimeout(() => { if (!d.classList.contains('is-open')) d.hidden = true; }, 380);
}
function toggleFav(id, ev) {
  const on = !S.favs.includes(id);
  if (on && ev && ev.target) {
    const b = ev.target.closest('[data-fav]');
    if (b && !REDUCE()) { b.classList.add('burst'); setTimeout(() => b.classList.remove('burst'), 460); }
  }
  S.favs = on ? [id, ...S.favs] : S.favs.filter((x) => x !== id);
  if (AC.on) {
    AC.api.setDoc(profileRef(), { favs: S.favs, updatedAt: AC.api.serverTimestamp() }, { merge: true }).catch(() => {});
  }
  noteFav(on);
  save();
  toast(on ? '즐겨찾기에 담았습니다' : '즐겨찾기에서 뺐습니다', '♥');
  $$('[data-fav="' + id + '"]').forEach((b) => {
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
    if (b.classList.contains('act')) b.innerHTML = b.innerHTML.replace(on ? '즐겨찾기' : '저장됨', on ? '저장됨' : '즐겨찾기');
  });
  renderWorks();
  if (routeName === 'home') renderHome();
}
async function copyLink(id) {
  const it = app.byId.get(id);
  const url = String(it.url).startsWith('#') ? location.href.split('#')[0] : new URL(it.url, location.href).href;
  try { await navigator.clipboard.writeText(url); toast('링크를 복사했습니다', '⧉'); }
  catch (e) { toast('복사가 막혔습니다'); }
}
function launch(id, href) {
  noteOpen(id);
  if (String(href).startsWith('#')) { closeDetail(); return true; }
  return false;
}

/* ---------------------------------------------------------------- viewer (#/open/<id>) */
let VWfrom = 'works';
const VW = { id: '', timer: 0, loaded: false, fallback: false, src: '' };
function appURL(it, embed, keepFrom) {
  const u = new URL(String(it.url), location.href);
  if (embed || keepFrom) u.searchParams.set('from', 'tw-hub');
  else u.searchParams.delete('from');
  return u.href;
}
function setVwState(kind) {
  const dot = $('#vwDot'), label = $('#vwState');
  if (!dot || !label) return;
  dot.dataset.s = kind;
  label.textContent = kind === 'ok' ? '열림' : kind === 'warn' ? '새 창 필요' : '불러오는 중';
}
function openViewer(id) {
  const it = app.byId.get(id);
  if (!it) return;
  if (routeName !== 'open') VWfrom = routeName || 'works';
  noteOpen(id);
  closeDetail();
  const hash = '#/open/' + encodeURIComponent(id);
  if (location.hash === hash) { mountViewer(id); return; }
  location.hash = hash;
}
function mountViewer(id) {
  const it = app.byId.get(id);
  if (!it) { go('works', { replace: true }); return; }
  const v = $('#viewer');
  const frame = $('#vwFrame'), fb = $('#vwFallback');
  v.hidden = false;
  $('#vwName').textContent = it.name;
  document.title = it.name + ' · TW HUB';
  const embedSrc = appURL(it, true), real = appURL(it, false, true);
  $('#vwNew').href = real;
  $('#vwFbOpen').href = real;
  fb.hidden = true;
  frame.hidden = false;
  VW.loaded = false; VW.fallback = false;
  clearTimeout(VW.timer); clearInterval(VW.recover);
  setVwState('load');
  const checkBlank = () => {
    let blank = false;
    try {
      const d = frame.contentDocument;
      if (d && d.body) blank = d.body.innerText.trim().length < 2 && !d.querySelector('canvas,img,video,svg,iframe');
    } catch (e) { blank = false; }
    return blank;
  };
  const showFallback = () => {
    if (VW.fallback) return;
    VW.fallback = true;
    clearTimeout(VW.timer);
    frame.hidden = true;
    fb.hidden = false;
    setVwState('warn');
    /* 화면이 늦게 떠도 되돌아오게 잠시 지켜본다 */
    clearInterval(VW.recover);
    let n = 0;
    VW.recover = setInterval(() => {
      n += 1;
      if (!VW.fallback || n > 12 || !$('#viewer') || $('#viewer').hidden) { clearInterval(VW.recover); return; }
      if (!checkBlank()) {
        VW.fallback = false; fb.hidden = true; frame.hidden = false;
        setVwState('ok'); clearInterval(VW.recover);
      }
    }, 1200);
  };
  frame.onload = () => {
    VW.loaded = true;
    clearTimeout(VW.timer);
    if (VW.fallback) {
      /* 폴백을 보여 준 뒤에라도 실제 화면이 떴으면 되돌린다 */
      if (checkBlank()) return;
      VW.fallback = false; fb.hidden = true; frame.hidden = false;
      setVwState('ok');
      return;
    }
    if (checkBlank()) { showFallback(); return; }
    setVwState('ok');
    setTimeout(() => { if (!VW.fallback && VW.loaded && checkBlank()) showFallback(); }, 1200);
  };
  if (!VW.id || VW.src !== embedSrc) {
    VW.id = id; VW.src = embedSrc;
    frame.src = embedSrc;
  }
  frame.title = it.name;
  if (it.noEmbed) { try { frame.src = 'about:blank'; } catch (e) {} showFallback(); return; }
  VW.timer = setTimeout(() => { if (!VW.loaded) showFallback(); }, 9000);
}
function unmountViewer() {
  const v = $('#viewer');
  if (!v || v.hidden) return;
  clearTimeout(VW.timer); clearInterval(VW.recover);
  v.hidden = true;
  const frame = $('#vwFrame');
  try { frame.src = 'about:blank'; } catch (e) {}
  VW.id = ''; VW.src = ''; VW.loaded = false; VW.fallback = false;
  document.title = 'TW HUB · 태웅의 웹앱·게임';
}
function closeViewer() {
  const from = (VWfrom && VWfrom !== 'open') ? VWfrom : 'works';
  const target = '#/' + from;
  try { history.replaceState(null, '', target); } catch (e) { location.hash = target; }
  paintRoute();
}

/* ---------------------------------------------------------------- quests screen */
function questSectionHTML(scope, q) {
  const def = QUESTS[scope];
  const rows = def.items.map((it) => {
    const raw = it.get(q);
    const v = Math.min(raw, it.goal);
    const ok = raw >= it.goal;
    const claimed = !!q.claimed[scope][it.id];
    const btn = claimed ? '<div class="q-claim done">완료</div>'
      : '<button type="button" class="q-claim' + (ok ? '' : ' off') + '" data-claim="' + scope + ':' + it.id + '">' + (ok ? '+' + it.xp + ' XP · 🪙' + it.coin : it.xp + ' XP · 🪙' + it.coin) + '</button>';
    return '<div class="q' + (ok && !claimed ? ' on' : '') + '"><div class="qi"><b>' + esc(it.name) + '</b>' +
      '<span>' + fmt(v) + '/' + fmt(it.goal) + ' · <i class="rw xp">+' + it.xp + ' XP</i> <i class="rw coin">🪙 +' + it.coin + '</i></span>' +
      '<div class="q-bar"><s style="width:' + clamp((v / it.goal) * 100, 0, 100).toFixed(1) + '%"></s></div></div>' + btn + '</div>';
  }).join('');
  return '<div class="qsect"><div class="qsect-h"><div class="eyebrow-g">' + def.label + '</div><div class="tiny">' + def.reset + '</div></div>' +
    '<div class="qgrid">' + rows + '</div></div>';
}
function pendingCount(q) {
  let n = 0;
  ['day', 'week'].forEach((sc) => QUESTS[sc].items.forEach((it) => {
    if (!q.claimed[sc][it.id] && it.get(q) >= it.goal) n++;
  }));
  if (q.login.last !== kstDay()) n++;
  return n;
}
function renderQuests() {
  const q = activeQ();
  const a = { done: q.login.last === kstDay(), streak: q.login.last === kstDay() ? q.login.streak : (q.login.last === kstDay(-1) ? q.login.streak + 1 : 1) };
  const pending = pendingCount(q);
  const pick = app.byId.get(todayPick());
  const ladder = ATT_XP.map((xp, i) => {
    const day = i + 1, now = !a.done && day === Math.min(a.streak, 7), done = a.done && day <= Math.min(q.login.streak, 7);
    return '<div class="' + (now ? 'now' : done ? 'done' : '') + '"><span>' + day + '일</span><b>' + xp + '<i>🪙' + ATT_COIN[i] + '</i></b></div>';
  }).join('');
  $('#questMode').textContent = AC.on ? '계정 기록' : '로컬 기록';
  $('#questBody').innerHTML =
    '<div class="coin-bar"><span class="coin-ic" aria-hidden="true">🪙</span><div><b>' + fmt(myCoins()) + ' 코인</b>' +
    '<small>퀘스트·출석 보상으로 모아 앱의 ‘홈 화면에 추가’를 해금합니다.</small></div>' +
    '<button type="button" class="btn-sm" data-nav="works">앱 고르기</button></div>' +
    '<button type="button" class="qall' + (pending ? '' : ' off') + '"' + (pending ? '' : ' disabled') + ' data-claim-all>' +
    '<b>' + (pending ? '모두 받기 · ' + pending + '건' : '받을 보상 없음') + '</b>' +
    '<small>' + (pending ? '받을 수 있는 보상을 한 번에 수령' : '완료한 퀘스트가 생기면 열립니다') + '</small></button>' +
    '<div class="att-card"><div class="att-head"><div><b>출석체크</b><small>연속 ' + (q.login.streak || 0) + '일' + (a.done ? ' · 오늘 완료' : '') + '</small></div>' +
    '<button type="button" class="q-claim ' + (a.done ? 'done' : '') + '" data-att>' + (a.done ? '완료' : '+' + ATT_XP[Math.min(a.streak, 7) - 1] + ' XP · 🪙' + ATT_COIN[Math.min(a.streak, 7) - 1]) + '</button></div>' +
    '<div class="att-ladder">' + ladder + '</div></div>' +
    (pick ? '<div class="att-card"><div class="att-head"><div><b>오늘의 추천 앱</b><small>' + esc(pick.sub || '') + '</small></div>' +
      '<button type="button" class="q-claim ' + (q.today.rec ? 'done' : '') + '" data-open="' + pick.id + '">' + (q.today.rec ? '완료' : '열기') + '</button></div>' +
      '<p style="font-size:13px;font-weight:750;margin-top:8px">' + esc(pick.glyph) + ' ' + esc(pick.name) + '</p></div>' : '') +
    questSectionHTML('day', q) + questSectionHTML('week', q) +
    '<p class="quest-note">코인은 퀘스트·출석을 받을 때 XP와 함께 쌓입니다. 앱 상세에서 ‘홈 화면에 추가’를 열 때만 쓰고, 앱을 그냥 열어 보는 건 지금처럼 무료입니다.</p>' +
    '<p class="quest-note">진행도는 앱 열기·즐겨찾기·랩 실행 같은 실제 행동에서만 오릅니다. 모든 기간은 한국시간(KST) 기준으로 초기화됩니다.' + (AC.on ? '' : ' 지금은 이 기기에만 쌓이고, 로그인하면 계정으로 옮길 수 있습니다.') + '</p>' +
    (AC.on ? '' : '<div class="guest-banner"><p>로그인하면 같은 기록으로 전체 랭킹에 참여합니다.</p><button type="button" class="btn-sm primary" data-nav="me">로그인</button></div>');
  if (!app.ready) $('#questBody').insertAdjacentHTML('beforeend', '<div class="qgrid" style="margin-top:14px">' + skeletonCards(3) + '</div>');
}
async function claimOne(key, btn) {
  const [scope, id] = key.split(':');
  const item = QUEST_BY_ID[key];
  if (!item) return;
  if (btn) { btn.classList.add('pressed'); btn.disabled = true; }
  let ok = false;
  if (AC.on && AC.ready) {
    const r = await claimAccount(scope, id);
    if (r && r.ok) { toast(r.msg, '✦'); ok = true; }
  } else {
    const r = claimLocal(scope, id);
    toast(r.msg, r.ok ? '✦' : ''); ok = r.ok;
  }
  renderAll();
  if (ok) {
    const xpEl = document.querySelector('[data-xp-live]');
    if (xpEl) countUp(xpEl, myXp(), Math.max(0, myXp() - item.xp));
    if (btn) { btn.classList.add('claimed-pop'); setTimeout(() => btn.classList.remove('claimed-pop'), 600); }
  }
}
async function claimAll() {
  if (activeQ().login.last !== kstDay()) await claimAttendance();
  const scopes = ['day', 'week'];
  let n = 0, xp = 0, coin = 0;
  for (const sc of scopes) {
    for (const it of QUESTS[sc].items) {
      const q = activeQ();
      if (q.claimed[sc][it.id] || it.get(q) < it.goal) continue;
      if (AC.on && AC.ready) {
        const r = await claimAccount(sc, it.id);
        if (r && r.ok) { n++; xp += it.xp; coin += it.coin || 0; }
      } else {
        const r = claimLocal(sc, it.id);
        if (r.ok) { n++; xp += it.xp; coin += it.coin || 0; }
      }
    }
  }
  if (!n) { toast('받을 보상이 없습니다'); return; }
  toast('보상 ' + n + '건 · +' + xp + ' XP · +' + coin + ' 코인', '✦');
  renderAll();
}
async function claimAttendance() {
  if (AC.on && AC.ready) await claimAttAccount();
  else {
    const r = claimAttLocal();
    toast(r.msg, r.ok ? '✦' : '');
    if (r.ok) renderAll();
  }
}

/* ---------------------------------------------------------------- ranking */
const rank = { tab: 'week', rows: [], loading: false, error: '' };
function rankRowHTML(r, i, meUid) {
  const l = levelOf(r.xp);
  return '<div class="rank-row' + (r.uid === meUid ? ' me' : '') + '"><span class="rn">' + (r.rank || i + 1) + '</span>' +
    '<span class="ra">' + esc(r.emoji || '🙂') + '</span>' +
    '<span class="rname">' + esc(r.nickname || '이름 없음') + (r.uid === meUid ? ' <small style="color:var(--accent)">나</small>' : '') + '</span>' +
    '<span class="rlv">Lv ' + l.lv + '</span><span class="rxp">' + fmt(r.xp) + '</span></div>';
}
function rankPodiumHTML(rows) {
  if (!rows.length) return '';
  const order = [1, 0, 2];
  return '<div class="rank-podium">' + order.map((i) => {
    const r = rows[i];
    if (!r) return '';
    return '<div class="pod p' + (i + 1) + '"><span class="prank">' + (i + 1) + '위</span><span class="pava">' + esc(r.emoji || '🙂') + '</span>' +
      '<b class="pn">' + esc(r.nickname || '이름 없음') + '</b><span class="pv">Lv ' + levelOf(r.xp).lv + ' · ' + fmt(r.xp) + ' XP</span></div>';
  }).join('') + '</div>';
}
function renderRanking() {
  const body = $('#rankingBody');
  $$('.seg-wide .seg-btn').forEach((b) => {
    const on = b.dataset.rank === rank.tab;
    b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on));
  });
  if (!AC.on) {
    const q = activeQ();
    body.innerHTML = '<div class="rank-me">' + lvlCardHTML(q, S.xp, '내 로컬 기록') + '</div>' +
      '<div class="guest-banner"><p>로그인하면 이 기록으로 전체 랭킹에 참여하고, 주간·전체 순위를 볼 수 있습니다.</p><button type="button" class="btn-sm primary" data-nav="me">로그인</button></div>' +
      '<div class="rank-empty">로그인한 사람들의 순위가 여기에 나옵니다.<br>게스트 순위는 만들지 않습니다 — 로컬 기록은 위 카드에만 쌓입니다.</div>';
    return;
  }
  if (rank.loading) { body.innerHTML = '<div class="rank-podium">' + skeletonCards(3) + '</div><div class="loading-row" role="status"><span class="spin"></span>랭킹을 불러오는 중</div>'; return; }
  if (rank.error) { body.innerHTML = '<div class="rank-empty">' + esc(rank.error) + '<br><button type="button" class="btn-sm" style="margin-top:10px" data-rank-reload>다시 시도</button></div>'; return; }
  const rows = rank.rows;
  const meUid = AC.user && AC.user.uid;
  const myIdx = rows.findIndex((r) => r.uid === meUid);
  const snapKey = rank.tab + ':' + (rank.tab === 'week' ? kstWeekKey() : 'all');
  const prevPos = S.rankSnap[snapKey];
  const delta = (myIdx >= 0 && typeof prevPos === 'number') ? (prevPos - (myIdx + 1)) : 0;
  const me = myIdx >= 0 ? rows[myIdx] : { uid: meUid, nickname: (AC.profile && AC.profile.nickname) || '나', emoji: (AC.profile && AC.profile.emoji) || '🙂', xp: rank.tab === 'week' ? Math.max(0, Number(AC.profile && AC.profile.xpWeek) || 0) : myXp(), rank: '-' };
  body.innerHTML = (rows.length ? rankPodiumHTML(rows.slice(0, 3)) : '<div class="rank-empty">아직 이 기간에 기록한 사람이 없습니다.<br>앱을 열고 퀘스트를 받으면 순위에 올라갑니다.</div>') +
    '<div class="rank-me"><div class="rank-row me"><span class="rn">' + (myIdx >= 0 ? myIdx + 1 : '-') + '</span><span class="ra">' + esc(me.emoji || '🙂') + '</span>' +
    '<span class="rname">' + esc(me.nickname || '나') + ' <small style="color:var(--accent)">나</small>' +
    (delta ? ' <small class="rank-delta ' + (delta > 0 ? 'up' : 'down') + '">' + (delta > 0 ? '▲' + delta : '▼' + Math.abs(delta)) + '</small>' : '') + '</span><span class="rlv">Lv ' + levelOf(myXp()).lv + '</span>' +
    '<span class="rxp">' + fmt(rank.tab === 'week' ? Math.max(0, Number(AC.profile && AC.profile.xpWeek) || 0) : myXp()) + '</span></div></div>' +
    (rows.length > 3 ? '<div class="rank-list">' + rows.slice(3).map((r, i) => rankRowHTML(r, i + 3, meUid)).join('') + '</div>' : '') +
    '<p class="quest-note">' + (rank.tab === 'week' ? '주간 XP는 매주 월요일 KST 00:00에 새로 시작합니다.' : '전체 XP는 계정을 만든 뒤 쌓인 합계입니다.') + '</p>';
}
async function loadRanking() {
  if (!AC.on) { renderRanking(); return; }
  rank.loading = true; rank.error = ''; renderRanking();
  try {
    const { collection, query, where, orderBy, limit, getDocs } = AC.api;
    let rows = [];
    if (rank.tab === 'week') {
      const qs = query(collection(AC.db, 'hub_profiles'), where('weekKey', '==', kstWeekKey()), limit(200));
      const snap = await getDocs(qs);
      rows = snap.docs.map((d) => Object.assign({ uid: d.id }, d.data()))
        .map((r) => Object.assign(r, { xp: Math.max(0, Number(r.xpWeek) || 0) }))
        .sort((a, b) => b.xp - a.xp || String(a.nickname || '').localeCompare(String(b.nickname || ''), 'ko'))
        .slice(0, 100);
    } else {
      const qs = query(collection(AC.db, 'hub_profiles'), orderBy('xp', 'desc'), limit(100));
      const snap = await getDocs(qs);
      rows = snap.docs.map((d) => Object.assign({ uid: d.id }, d.data()))
        .map((r) => Object.assign(r, { xp: Math.max(0, Number(r.xp) || 0) }));
    }
    rows = rows.filter((r) => r.nickname);
    rank.rows = rows;
  } catch (e) {
    console.warn(e);
    rank.rows = [];
    rank.error = '랭킹을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
  }
  rank.loading = false;
  if (AC.on && AC.user) {
    const idx = rank.rows.findIndex((r) => r.uid === AC.user.uid);
    if (idx >= 0) S.rankSnap[rank.tab + ':' + (rank.tab === 'week' ? kstWeekKey() : 'all')] = idx + 1;
    saveSoon();
  }
  renderRanking();
}

/* ---------------------------------------------------------------- me screen */
const meUI = { mode: 'login', err: '', busy: false, emoji: '🙂' };
const EMOJIS = ['🙂', '😎', '🦊', '🐼', '🌙', '🔥', '🧩', '🎮', '🚀', '🍀', '🐧', '🪐'];
function meLoginHTML() {
  const login = meUI.mode === 'login';
  const bal = myCoins(), need = COST.signup, canSignup = bal >= need;
  return '<div class="auth-card">' +
    '<div class="auth-seg"><button type="button" class="' + (login ? 'on' : '') + '" data-auth-mode="login">로그인</button>' +
    '<button type="button" class="' + (!login ? 'on' : '') + '" data-auth-mode="signup">회원가입</button></div>' +
    (login ? '' : '<div class="coin-ask ' + (canSignup ? 'ok' : 'short') + '"><b>' + (canSignup ? '가입 준비 완료 · 🪙' + need + '코인으로 계정 만들기' : '가입에는 🪙' + need + '코인이 필요해요') + '</b>' +
      '<span>보유 🪙' + fmt(bal) + ' / 필요 🪙' + need + ' · 로그인은 무료</span>' +
      (canSignup ? '' : '<button type="button" data-nav="quests">퀘스트로 모으기</button>') + '</div>') +
    '<form id="authForm" novalidate>' +
    (login ? '' : '<div class="form-field"><label for="au-nick">닉네임</label><input id="au-nick" autocomplete="nickname" maxlength="16" placeholder="2~16자"><div class="hint">다른 사람과 겹치지 않게 정해 주세요.</div></div>' +
      '<div class="form-field"><label>아바타</label><div class="emoji-grid">' + EMOJIS.map((e) => '<button type="button" class="' + (meUI.emoji === e ? 'on' : '') + '" data-emoji="' + e + '">' + e + '</button>').join('') + '</div></div>') +
    '<div class="form-field"><label for="au-email">이메일</label><input id="au-email" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com"></div>' +
    '<div class="form-field"><label for="au-pw">비밀번호</label><input id="au-pw" type="password" autocomplete="' + (login ? 'current-password' : 'new-password') + '" placeholder="' + (login ? '비밀번호' : '6자 이상') + '"></div>' +
    '<div class="form-err" id="authErr">' + esc(meUI.err) + '</div>' +
    '<button type="submit" class="btn-wide primary" ' + (meUI.busy || (!login && !canSignup) ? 'disabled' : '') + '>' + (login ? '로그인' : '계정 만들기' + (canSignup ? '' : ' · 🪙' + need + ' 필요')) + '</button>' +
    '</form>' +
    '<button type="button" class="btn-wide plain" style="margin-top:8px" data-google>Google로 계속하기</button>' +
    (login ? '<div class="auth-alt"><button type="button" data-reset>비밀번호를 잊었나요?</button> · <button type="button" data-nav="home">가입 없이 체험</button></div>' : '<div class="auth-alt"><button type="button" data-nav="home">가입 없이 체험하기</button></div>') +
    '<p class="auth-note">로그인하지 않아도 허브의 모든 앱과 로컬 퀘스트를 쓸 수 있습니다. 계정을 만들면(XP·코인·해금 그대로) 이 기기의 기록을 그대로 가져올 수 있습니다.</p>' +
    '</div>';
}
function meProfileHTML() {
  const p = AC.profile || {};
  const q = activeQ();
  const l = levelOf(Math.max(0, Number(p.xp) || 0));
  const joined = p.createdAt && p.createdAt.toDate ? p.createdAt.toDate().toLocaleDateString('ko-KR') : '';
  return '<div class="me-card"><div class="me-head"><div class="me-ava">' + esc(p.emoji || '🙂') + '</div>' +
    '<div class="me-id"><b>' + esc(p.nickname || '이름 없음') + '</b><small>' + esc(AC.user && AC.user.email || '') + ' · Lv ' + l.lv + '</small></div>' +
    '<button type="button" class="btn-sm" data-edit-profile>수정</button></div>' +
    '<div class="lvl-bar" style="margin-top:12px"><i style="width:' + l.pct.toFixed(1) + '%"></i></div>' +
    '<div class="lvl-foot"><span>' + fmt(p.xp) + ' XP</span><span>' + (l.next ? '다음까지 ' + fmt(Math.max(0, l.next - (p.xp || 0))) : '최고 레벨') + '</span></div>' +
    (p.bio ? '<p class="me-bio">' + esc(p.bio) + '</p>' : '') +
    '<div class="chip-row" style="margin-top:10px"><span class="chip">연속 ' + (q.login.streak || 0) + '일</span><span class="chip">즐겨찾기 ' + S.favs.length + '</span>' + (joined ? '<span class="chip">가입 ' + joined + '</span>' : '') + '</div></div>' +
    meRecordsHTML() +
    priceTableHTML() +
    '<div class="me-sec"><h3>내 기록</h3>' +
    '<button type="button" class="me-row" data-act="backup"><span>백업 · 불러오기<small>기기에 쌓인 로컬 사본을 JSON으로</small></span><span class="chev">›</span></button>' +
    '<button type="button" class="me-row" data-act="help"><span>도움말 · 소개 다시 보기<small>레벨·퀘스트·랭킹이 뭐였는지 다시 확인</small></span><span class="chev">›</span></button>' +
    '<button type="button" class="me-row" data-act="migrate"><span>기기 기록 가져오기<small>이 기기의 XP·퀘스트·즐겨찾기를 계정에 합치기</small></span><span class="chev">›</span></button>' +
    '<button type="button" class="me-row" data-act="reset-pw"><span>비밀번호 변경<small>현재 비밀번호를 확인한 뒤 바꿉니다</small></span><span class="chev">›</span></button>' +
    '<button type="button" class="me-row" data-act="logout"><span>로그아웃<small>로컬 기록은 이 기기에 남습니다</small></span><span class="chev">›</span></button>' +
    '<button type="button" class="me-row danger" data-act="delete"><span>계정 삭제<small>프로필과 랭킹 기록이 지워집니다</small></span><span class="chev">›</span></button></div>';
}
function meGuestHTML() {
  const l = levelOf(S.xp);
  const p = S.profile;
  return (p.nickname ? '<div class="me-card"><div class="me-head"><div class="me-ava">' + esc(p.emoji) + '</div><div class="me-id"><b>' + esc(p.nickname) + '</b><small>이 기기 로컬 기록 · Lv ' + l.lv + '</small></div>' +
    '<button type="button" class="btn-sm" data-edit-local>수정</button></div>' +
    '<div class="lvl-bar" style="margin-top:12px"><i style="width:' + l.pct.toFixed(1) + '%"></i></div>' +
    '<div class="lvl-foot"><span>' + fmt(S.xp) + ' XP</span><span>' + (l.next ? '다음까지 ' + fmt(Math.max(0, l.next - S.xp)) : '최고 레벨') + '</span></div>' +
    (p.bio ? '<p class="me-bio">' + esc(p.bio) + '</p>' : '') + '</div>' : '') +
    meLoginHTML() +
    meRecordsHTML() +
    priceTableHTML() +
    '<div class="me-sec" style="margin-top:14px"><h3>로컬 기록</h3>' +
    '<button type="button" class="me-row" data-act="help"><span>도움말 · 소개 다시 보기<small>레벨·퀘스트·랭킹 설명</small></span><span class="chev">›</span></button>' +
    '<button type="button" class="me-row" data-act="backup"><span>백업 · 불러오기<small>XP·퀘스트·즐겨찾기·설정을 JSON 한 파일로</small></span><span class="chev">›</span></button>' +
    (p.nickname ? '' : '<button type="button" class="me-row" data-act="local-profile"><span>로컬 프로필 만들기<small>닉네임·아바타·소개 (계정 아님)</small></span><span class="chev">›</span></button>') +
    '</div>';
}
function meRecordsHTML() {
  const q = activeQ();
  return '<div class="me-rec"><div class="me-rec-head"><h3>내 기록</h3><button type="button" data-nav="quests">퀘스트 · 코인 더 모으기</button></div>' +
    lvlCardHTML(q, myXp(), AC.on ? '내 계정' : '이 기기 기록') +
    '<div class="chip-row" style="margin-top:10px">' +
    '<span class="chip coin">🪙 ' + fmt(myCoins()) + ' 코인</span>' +
    '<span class="chip">즐겨찾기 ' + S.favs.length + '</span>' +
    '<span class="chip">최근 연 앱 ' + S.recent.length + '</span>' +
    '<span class="chip">해금 ' + ownedIds().size + '/' + app.items.length + '</span></div></div>';
}
function renderMe() {
  $('#meMode').textContent = AC.on ? '계정 기록' : '로컬 기록';
  $('#meBody').innerHTML = AC.on ? meProfileHTML() : meGuestHTML();
}

/* ---------------------------------------------------------------- sheets */
function openSheet(html) {
  $('#sheet').innerHTML = '<div class="grab"></div>' + html;
  $('#sheetHost').hidden = false;
  document.body.classList.add('no-scroll');
}
function closeSheet() {
  $('#sheetHost').hidden = true;
  document.body.classList.remove('no-scroll');
}
function askSheet(title, sub, actions) {
  return '<h2>' + esc(title) + '</h2><p class="sh-sub">' + esc(sub) + '</p><div class="sheet-actions">' +
    actions.map((a) => '<button type="button" class="btn-wide ' + (a.kind || 'plain') + '" data-sheet-act="' + a.act + '">' + esc(a.label) + '</button>').join('') + '</div>';
}
function migrateSheet(uid) {
  return '<h2>기기에 쌓인 기록이 있어요</h2><p class="sh-sub">이 기기의 XP ' + fmt(S.xp) + ', 연속 ' + (normalizeQ(S.q).login.streak || 0) + '일, 즐겨찾기 ' + S.favs.length + '개, 오늘 퀘스트 기록을 계정으로 가져올까요?<br>가져오면 계정 값과 이 기기 값 중 큰 쪽으로 맞추고, 받은 퀘스트는 한 번만 인정합니다.</p>' +
    '<div class="sheet-actions"><button type="button" class="btn-wide primary" data-sheet-act="migrate-import">가져오기</button>' +
    '<button type="button" class="btn-wide ghost" data-sheet-act="migrate-skip">새로 시작</button></div>';
}
function backupSheet() {
  return '<h2>백업 · 불러오기</h2><p class="sh-sub">' +
    (AC.on ? '이 백업은 <b>이 기기의 로컬 사본</b>을 담습니다. 계정 데이터와는 섞이지 않습니다.' : 'XP·레벨 근거·퀘스트 진행/수령·스트릭·즐겨찾기·최근 연 앱·해금한 앱·설정을 JSON 한 파일에 담습니다.') +
    '</p><div class="price-inline"><span>🪙 백업 파일 받기 <b>' + COST.export + '코인</b> · 불러오기는 <b>무료</b></span><span class="bal">보유 🪙 ' + fmt(myCoins()) + '</span></div>' +
    '<div class="sheet-actions">' +
    '<button type="button" class="btn-wide primary" data-sheet-act="backup-ask">백업 파일 받기 (🪙' + COST.export + ')</button>' +
    '<label class="btn-wide plain" for="backupFile" style="cursor:pointer">불러오기 (파일 선택 · 무료)</label>' +
    '<input id="backupFile" type="file" accept=".json,application/json" hidden>' +
    '<button type="button" class="btn-wide ghost" data-sheet-act="sheet-close">닫기</button></div>';
}
function priceTableHTML() {
  return '<div class="me-sec"><h3>코인 가격표</h3>' +
    '<div class="price-row"><span>앱 홈 화면에 추가</span><b>🪙 20~40 <small>기본 30</small></b></div>' +
    '<div class="price-row"><span>백업 파일 받기</span><b>🪙 ' + COST.export + '</b></div>' +
    '<div class="price-row"><span>회원가입 <small>이메일·Google 모두 · 로그인은 무료</small></span><b>🪙 ' + COST.signup + '</b></div>' +
    '<div class="price-row"><span>백업 파일 불러오기</span><b class="free">무료</b></div>' +
    '<div class="price-row"><span>앱 열어 보기</span><b class="free">무료</b></div>' +
    '<p class="price-note">코인은 퀘스트와 출석 보상으로 모읍니다. 데이터 복구(불러오기)는 막지 않습니다.</p></div>';
}
function googleNeedCoinsSheet(bal) {
  const need = COST.signup;
  return '<h2>Google로 시작하려면 ' + need + '코인이 필요해요</h2><p class="sh-sub">처음 만드는 계정은 이메일 가입과 똑같이 🪙' + need + '코인이 필요합니다. 이미 있는 계정으로 로그인하는 건 무료입니다.</p>' +
    '<div class="coin-line"><span>보유</span><b>🪙 ' + fmt(bal) + '</b><span>필요</span><b>🪙 ' + need + '</b></div>' +
    '<div class="sheet-actions"><button type="button" class="btn-wide primary" data-nav-sheet="quests">퀘스트로 코인 모으기</button>' +
    '<button type="button" class="btn-wide ghost" data-sheet-act="sheet-close">닫기</button></div>';
}
function googleSignupFailedSheet() {
  return '<h2>Google 가입을 마치지 못했어요</h2><p class="sh-sub">코인은 그대로이고, 방금 만들어진 임시 계정도 정리했습니다. 잠시 뒤 다시 시도해 주세요.</p>' +
    '<div class="sheet-actions"><button type="button" class="btn-wide ghost" data-sheet-act="sheet-close">닫기</button></div>';
}
function needCoinsSheet(title, need) {
  const bal = myCoins();
  return '<h2>코인이 모자라요</h2><p class="sh-sub">' + esc(title) + '에는 🪙' + need + '코인이 필요합니다. 지금 보유는 🪙' + fmt(bal) + '코인입니다.</p>' +
    '<div class="coin-line"><span>보유</span><b>🪙 ' + fmt(bal) + '</b><span>필요</span><b>🪙 ' + need + '</b></div>' +
    '<div class="sheet-actions"><button type="button" class="btn-wide primary" data-nav-sheet="quests">퀘스트로 코인 모으기</button>' +
    '<button type="button" class="btn-wide ghost" data-sheet-act="sheet-close">닫기</button></div>';
}
function confirmUnlockSheet(id) {
  const it = app.byId.get(id);
  const price = priceOf(id), bal = myCoins();
  if (price === 0) { openInstallSheet(id); return; }
  if (bal < price) { openSheet(needCoinsSheet(it.name + ' 홈 화면에 추가', price)); return; }
  openSheet('<h2>홈 화면에 추가 열기</h2><p class="sh-sub"><b>' + esc(it.name) + '</b>를 폰 홈 화면에 설치할 수 있게 열까요? 한 번 열면 다시 차감하지 않습니다.</p>' +
    '<div class="coin-line"><span>보유</span><b>🪙 ' + fmt(bal) + '</b><span>사용</span><b>🪙 ' + price + '</b><span>남는 코인</span><b>🪙 ' + fmt(bal - price) + '</b></div>' +
    '<div class="sheet-actions"><button type="button" class="btn-wide primary" data-buy="' + it.id + '">🪙 ' + price + '코인 쓰고 열기</button>' +
    '<button type="button" class="btn-wide ghost" data-sheet-act="sheet-close">취소</button></div>');
}
async function chargeCoins(amount) {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  if (AC.on && AC.ready) {
    try {
      const res = await AC.api.runTransaction(AC.db, async (tx) => {
        const ref = profileRef();
        const snap = await tx.get(ref);
        const p = snap.exists() ? snap.data() : {};
        const coins = Math.max(0, Number(p.coins) || 0);
        if (coins < n) return { ok: false, coins };
        tx.set(ref, { coins: coins - n, updatedAt: AC.api.serverTimestamp() }, { merge: true });
        return { ok: true, coins: coins - n };
      });
      if (!res.ok) return false;
      AC.profile = Object.assign({}, AC.profile, { coins: res.coins });
      renderAll();
      return true;
    } catch (e) { toast(fbError(e)); return false; }
  }
  if (num(S.coins) < n) return false;
  addLocalCoins(-n); save(); renderAll();
  return true;
}
async function buyUnlock(id) {
  const it = app.byId.get(id); if (!it) return;
  const price = priceOf(id);
  if (isUnlocked(id)) { closeSheet(); openInstallSheet(id); return; }
  if (myCoins() < price) { openSheet(needCoinsSheet(it.name + ' 홈 화면에 추가', price)); return; }
  let ok = false;
  if (AC.on && AC.ready) {
    try {
      const res = await AC.api.runTransaction(AC.db, async (tx) => {
        const ref = profileRef();
        const snap = await tx.get(ref);
        const p = snap.exists() ? snap.data() : {};
        const owned = Array.isArray(p.owned) ? p.owned.slice() : [];
        if (owned.includes(id)) return { ok: true, already: true, coins: Math.max(0, Number(p.coins) || 0), owned };
        const coins = Math.max(0, Number(p.coins) || 0);
        if (coins < price) return { ok: false, coins };
        const nextOwned = owned.concat([id]);
        tx.set(ref, { coins: coins - price, owned: nextOwned, updatedAt: AC.api.serverTimestamp() }, { merge: true });
        return { ok: true, coins: coins - price, owned: nextOwned };
      });
      if (res.ok) {
        AC.profile = Object.assign({}, AC.profile, { coins: res.coins, owned: res.owned });
        if (!res.already) { S.owned = Array.from(new Set([...S.owned, id])); addLocalCoins(0); }
        ok = true;
      }
    } catch (e) { toast(fbError(e)); }
  } else {
    if (num(S.coins) >= price) {
      addLocalCoins(-price);
      S.owned = Array.from(new Set([...S.owned, id]));
      ok = true;
    }
  }
  if (!ok) { openSheet(needCoinsSheet(it.name + ' 홈 화면에 추가', price)); return; }
  save();
  renderAll();
  toast(it.name + ' · 홈 화면 추가를 열었습니다', '🎉');
  openInstallSheet(id);
}
function platformKind() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}
let installPrompt = null;
function installTips(kind) {
  if (kind === 'ios') return ['Safari로 앱을 엽니다', '아래 공유 버튼(□↑)을 누릅니다', '‘홈 화면에 추가’를 고릅니다'];
  if (kind === 'android') return ['Chrome으로 앱을 엽니다', '오른쪽 위 ⋮ 메뉴를 누릅니다', '‘앱 설치’ 또는 ‘홈 화면에 추가’를 고릅니다'];
  return ['주소창 오른쪽의 설치 아이콘을 누릅니다', '‘설치’를 고릅니다'];
}
function openInstallSheet(id) {
  const it = app.byId.get(id); if (!it) return;
  const kind = platformKind();
  const url = appURL(it, false);
  openSheet('<h2>' + esc(it.name) + ' · 홈 화면에 추가</h2><p class="sh-sub">이 앱만 설치형으로 쓸 수 있게 열렸습니다. 기기에 맞는 방법으로 추가해 보세요.</p>' +
    '<ol class="install-steps">' + installTips(kind).map((t) => '<li>' + esc(t) + '</li>').join('') + '</ol>' +
    '<div class="sheet-actions">' +
    (kind !== 'ios' && installPrompt ? '<button type="button" class="btn-wide primary" data-install-fire>설치 창 열기</button>' : '') +
    '<a class="btn-wide primary" href="' + esc(url) + '" target="_blank" rel="noopener">앱 새 창에서 열기</a>' +
    '<button type="button" class="btn-wide ghost" data-sheet-act="sheet-close">닫기</button></div>' +
    '<p class="auth-note">홈 화면에 추가해도 허브 계정·기록은 그대로 이어집니다. 허브 자체(23개가 모인 이 페이지)는 처음부터 해금되어 있습니다.</p>');
}
function profileSheet(localOnly) {
  const p = localOnly ? S.profile : (AC.profile || {});
  return '<h2>' + (localOnly ? '로컬 프로필' : '프로필 수정') + '</h2><p class="sh-sub">' + (localOnly ? '계정 없이 이 기기에만 저장되는 이름입니다.' : '랭킹과 내정보에 표시됩니다.') + '</p>' +
    '<form id="profileForm"><div class="form-field"><label for="pf-nick">닉네임</label><input id="pf-nick" maxlength="16" value="' + esc(p.nickname || '') + '" placeholder="2~16자"></div>' +
    '<div class="form-field"><label>아바타</label><div class="emoji-grid">' + EMOJIS.map((e) => '<button type="button" class="' + ((p.emoji || '🙂') === e ? 'on' : '') + '" data-emoji="' + e + '">' + e + '</button>').join('') + '</div></div>' +
    '<div class="form-field"><label for="pf-bio">한 줄 소개</label><textarea id="pf-bio" maxlength="60" placeholder="60자까지">' + esc(p.bio || '') + '</textarea></div>' +
    '<div class="form-err" id="pfErr"></div><button type="submit" class="btn-wide primary">저장</button></form>';
}

/* ---------------------------------------------------------------- backup json */
const BACKUP_FORMAT = 'tw-hub-backup';
function backupPayload() {
  const q = normalizeQ(S.q);
  return {
    format: BACKUP_FORMAT, schemaVersion: SCHEMA, exportedAt: new Date().toISOString(), app: 'TW HUB',
    local: {
      profile: S.profile, xp: S.xp, level: levelOf(S.xp),
      favs: S.favs, recent: S.recent, lastOpen: S.lastOpen, ever: S.ever,
      coins: S.coins, owned: S.owned,
      settings: S.settings,
      quests: { day: q.day, week: q.week, today: q.today, weekC: q.weekC, claimed: q.claimed, login: q.login },
      lastActivity: kstDay(), createdAt: S.createdAt
    }
  };
}
function downloadBackup() {
  try {
    const blob = new Blob([JSON.stringify(backupPayload(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const d = new Date();
    const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    a.href = url; a.download = 'tw-hub-backup-' + stamp + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 1500);
    toast('백업 파일을 받았습니다');
  } catch (e) { toast('다운로드가 막혔습니다'); }
}
function parseBackup(text) {
  let o;
  try { o = JSON.parse(String(text || '')); } catch (e) { throw new Error('JSON 형식이 아닙니다'); }
  if (!o || typeof o !== 'object') throw new Error('백업 데이터가 아닙니다');
  if (o.format !== BACKUP_FORMAT) throw new Error('TW HUB 백업 파일이 아닙니다');
  if (typeof o.schemaVersion === 'number' && o.schemaVersion > SCHEMA) throw new Error('더 새로운 버전의 백업입니다');
  const src = o.local && typeof o.local === 'object' ? o.local : o;
  if (!src || (!('xp' in src) && !('quests' in src) && !('favs' in src))) throw new Error('백업 데이터가 아닙니다');
  return src;
}
function applyBackup(src, mode) {
    const incoming = normalizeState({
    profile: src.profile, xp: src.xp, coins: src.coins, owned: src.owned, favs: src.favs, recent: src.recent, lastOpen: src.lastOpen,
    ever: src.ever, settings: src.settings, q: src.quests, createdAt: src.createdAt
  });
  if (mode === 'overwrite') {
    const keepTheme = document.documentElement.dataset.theme;
    S = incoming;
    S.settings.theme = S.settings.theme || keepTheme;
  } else {
    S.xp = Math.max(S.xp, incoming.xp);
    S.coins = Math.max(num(S.coins), num(incoming.coins));
    S.owned = Array.from(new Set([...S.owned, ...incoming.owned]));
    S.favs = Array.from(new Set([...S.favs, ...incoming.favs]));
    S.recent = Array.from(new Set([...S.recent, ...incoming.recent])).slice(0, 12);
    S.ever = Array.from(new Set([...S.ever, ...incoming.ever]));
    S.lastOpen = Object.assign({}, incoming.lastOpen, S.lastOpen);
    S.profile = Object.assign({}, incoming.profile, {
      nickname: S.profile.nickname || incoming.profile.nickname,
      emoji: S.profile.nickname ? S.profile.emoji : incoming.profile.emoji,
      bio: S.profile.bio || incoming.profile.bio
    });
    S.settings = Object.assign({}, incoming.settings, { theme: S.settings.theme });
    const a = normalizeQ(S.q), b = incoming.q;
    a.today.apps = Array.from(new Set([...a.today.apps, ...b.today.apps]));
    a.weekC.apps = Array.from(new Set([...a.weekC.apps, ...b.weekC.apps]));
    ['fresh', 'fav', 'lab', 'rec'].forEach((k) => { a.today[k] = Math.max(a.today[k], b.today[k]); });
    ['lab', 'rank'].forEach((k) => { a.weekC[k] = Math.max(a.weekC[k], b.weekC[k]); });
    a.claimed.day = Object.assign({}, b.claimed.day, a.claimed.day);
    a.claimed.week = Object.assign({}, b.claimed.week, a.claimed.week);
    a.login.streak = Math.max(a.login.streak, b.login.streak);
    a.login.last = a.login.last > b.login.last ? a.login.last : b.login.last;
    S.q = normalizeQ(a);
  }
  S.migrate = S.migrate || null;
  save();
  applyTheme(S.settings.theme || 'dark');
  renderAll();
}
function afterBackupLoaded(file) {
  const reader = new FileReader();
  reader.onload = () => {
    let src;
    try { src = parseBackup(reader.result); }
    catch (e) { toast(e.message || '백업 데이터가 아닙니다'); return; }
    openSheet('<h2>불러오기</h2><p class="sh-sub">이 파일의 기록(' + fmt(src.xp) + ' XP, 즐겨찾기 ' + ((src.favs || []).length) + '개)을 어떻게 적용할까요?</p>' +
      '<div class="sheet-actions"><button type="button" class="btn-wide primary" data-backup-mode="merge">지금 기록과 병합</button>' +
      '<button type="button" class="btn-wide plain" data-backup-mode="overwrite">파일 내용으로 덮어쓰기</button>' +
      '<button type="button" class="btn-wide ghost" data-sheet-act="sheet-close">취소</button></div>');
    $('#sheet').dataset.src = JSON.stringify(src);
  };
  reader.onerror = () => toast('파일을 읽을 수 없습니다');
  reader.readAsText(file);
}

/* ---------------------------------------------------------------- theme */
function applyTheme(t) {
  const theme = t === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  const meta = $('#metaTheme');
  if (meta) meta.content = theme === 'dark' ? '#0a0b0d' : '#f5f4f1';
  const btn = $('#themeBtn');
  if (btn) btn.setAttribute('aria-pressed', String(theme === 'light'));
  S.settings.theme = theme;
  saveSoon();
}
function toggleTheme(e) {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  const x = (e && e.clientX) || innerWidth - 40, y = (e && e.clientY) || 32;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 40;
  const el = document.createElement('div');
  el.className = 'theme-ripple';
  el.style.left = (x - r) + 'px'; el.style.top = (y - r) + 'px';
  el.style.width = (r * 2) + 'px'; el.style.height = (r * 2) + 'px';
  el.style.setProperty('--ripple-bg', next === 'light' ? '#f5f4f1' : '#0a0b0d');
  document.body.appendChild(el);
  setTimeout(() => applyTheme(next), 120);
  setTimeout(() => el.remove(), 680);
}

/* ---------------------------------------------------------------- palette */
let pIndex = 0, pRows = [];
function paletteOpen() {
  $('#palette').hidden = false;
  const inp = $('#paletteQ');
  inp.value = app.q; paletteRender(inp.value);
  document.body.classList.add('no-scroll');
  setTimeout(() => inp.focus({ preventScroll: true }), 30);
}
function paletteClose() { $('#palette').hidden = true; document.body.classList.remove('no-scroll'); }
function paletteRender(q) {
  const savedQ = app.q, savedCat = app.cat, savedFav = fl.favOnly;
  app.q = q; app.cat = 'all'; fl.favOnly = false;
  const res = search(q, 0);
  app.q = savedQ; app.cat = savedCat; fl.favOnly = savedFav;
  const hits = res.hits.map((h) => app.byId.get(h.id)).filter(Boolean).slice(0, 8);
  pRows = hits; pIndex = 0;
  $('#paletteList').innerHTML = hits.length ? hits.map((it, i) =>
    '<button type="button" class="p-row' + (i === 0 ? ' is-active' : '') + '" role="option" aria-selected="' + (i === 0) + '" data-pick="' + it.id + '">' +
    '<span class="p-glyphbox" style="--h:' + (it.hue % 360) + '">' + esc((it.glyph || '').slice(0, 2)) + '</span>' +
    '<span class="p-txt"><b>' + esc(it.name) + '</b><span>' + esc(it.sub) + '</span></span><span class="p-cat">' + (CAT_LABEL[it.cat] || '') + '</span></button>'
  ).join('') : '<div class="palette-empty">"' + esc(q) + '"에 걸리는 게 없습니다. 초성으로도 찾아보세요.</div>';
  $('#paletteEngine').innerHTML = '<span class="e-dot"></span>Rust WASM <b>' + fmtMs(res.ms) + '</b>';
}
function paletteMove(dir) {
  if (!pRows.length) return;
  pIndex = (pIndex + dir + pRows.length) % pRows.length;
  $$('#paletteList .p-row').forEach((r, i) => { r.classList.toggle('is-active', i === pIndex); r.setAttribute('aria-selected', String(i === pIndex)); });
}

/* ---------------------------------------------------------------- render all */
function renderAll() {
  renderHeader();
  if (!app.ready) { if (routeName === 'works') renderWorks(); return; }
  if (routeName === 'home') renderHome();
  if (routeName === 'works') renderWorks();
  if (routeName === 'quests') renderQuests();
  if (routeName === 'ranking') renderRanking();
  if (routeName === 'me') renderMe();
}

/* ---------------------------------------------------------------- events */
function bind() {
  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) { e.preventDefault(); go(nav.dataset.nav); return; }
    const open = e.target.closest('[data-open]');
    if (open) { e.preventDefault(); openDetail(open.dataset.open); return; }
    const fav = e.target.closest('[data-fav]');
    if (fav) { e.preventDefault(); toggleFav(fav.dataset.fav, e); return; }
    const cp = e.target.closest('[data-copy]');
    if (cp) { copyLink(cp.dataset.copy); return; }
    const claim = e.target.closest('[data-claim]');
    if (claim) { claimOne(claim.dataset.claim, claim); return; }
    if (e.target.closest('[data-claim-all]')) { claimAll(); return; }
    if (e.target.closest('[data-att]')) { claimAttendance(); return; }
    if (e.target.closest('[data-rank-reload]')) { loadRanking(); return; }
    const reloadBtn = e.target.closest('[data-reload]');
    if (reloadBtn) {
      e.preventDefault();
      if (reloadBtn.dataset.reload === 'hard') location.reload();
      else retryCatalog();
      return;
    }
    const rankBtn = e.target.closest('[data-rank]');
    if (rankBtn) { rank.tab = rankBtn.dataset.rank; loadRanking(); return; }
    const cat = e.target.closest('[data-cat]');
    if (cat) { app.cat = cat.dataset.cat; fl.favOnly = false; $('#favToggle').classList.remove('is-on'); app.q = ''; if ($('#q')) $('#q').value = ''; renderWorks(); return; }
    if (e.target.closest('#favToggle')) {
      fl.favOnly = !fl.favOnly;
      $('#favToggle').classList.toggle('is-on', fl.favOnly);
      $('#favToggle').setAttribute('aria-pressed', String(fl.favOnly));
      if (fl.favOnly) { app.cat = 'all'; app.q = ''; if ($('#q')) $('#q').value = ''; }
      renderWorks();
      if (fl.favOnly && !S.favs.length) toast('아직 담아둔 게 없습니다. 카드의 하트를 눌러 보세요');
      return;
    }
    const rs = e.target.closest('[data-search]');
    if (rs) { const v = rs.dataset.search; $('#homeQ').value = v; homeSearchLive(v); rememberSearch(v); return; }
    if (e.target.closest('[data-search-clear]')) { S.settings.searches = []; saveSoon(); renderRecentSearches(); return; }
    const qbtn = e.target.closest('[data-query]');
    if (qbtn) { if ($('#q')) $('#q').value = qbtn.dataset.query; app.q = qbtn.dataset.query; renderWorks(); return; }
    if (e.target.closest('[data-empty-all]') || e.target.closest('#resetBtn')) {
      app.q = ''; app.cat = 'all'; fl.favOnly = false;
      if ($('#q')) $('#q').value = '';
      $('#favToggle').classList.remove('is-on');
      renderWorks(); return;
    }
    const seg = e.target.closest('.seg-btn[data-view]');
    if (seg) {
      app.view = seg.dataset.view;
      S.settings.view = app.view; saveSoon();
      $$('.seg-btn[data-view]').forEach((x) => { x.classList.toggle('is-on', x === seg); x.setAttribute('aria-pressed', String(x === seg)); });
      renderWorks(); return;
    }
    const pick = e.target.closest('[data-pick]');
    if (pick) { paletteClose(); openDetail(pick.dataset.pick); return; }
    if (e.target.closest('[data-close-palette]')) { paletteClose(); return; }
    if (e.target.closest('[data-viewer-close]')) { closeViewer(); return; }
    const navSheet = e.target.closest('[data-nav-sheet]');
    if (navSheet) { closeSheet(); go(navSheet.dataset.navSheet); return; }
    const unlockBtn = e.target.closest('[data-unlock]');
    if (unlockBtn) { e.preventDefault(); const uid = unlockBtn.dataset.unlock; if (isUnlocked(uid)) openInstallSheet(uid); else confirmUnlockSheet(uid); return; }
    const buyBtn = e.target.closest('[data-buy]');
    if (buyBtn) { e.preventDefault(); buyUnlock(buyBtn.dataset.buy); return; }
    if (e.target.closest('[data-install-fire]')) {
      (async () => { try { if (installPrompt) { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; closeSheet(); toast('설치 창을 열었습니다'); } } catch (err) {} })();
      return;
    }
    if (e.target.closest('[data-close-drawer]')) { closeDetail(); return; }
    if (e.target.closest('[data-close-sheet]')) { closeSheet(); return; }
    const launchA = e.target.closest('[data-launch]');
    if (launchA) { e.preventDefault(); openViewer(launchA.dataset.launch); return; }
    /* sheet actions */
    const sa = e.target.closest('[data-sheet-act]');
    if (sa) { handleSheetAct(sa.dataset.sheetAct, sa); return; }
    const bm = e.target.closest('[data-backup-mode]');
    if (bm) {
      try { applyBackup(JSON.parse($('#sheet').dataset.src || '{}'), bm.dataset.backupMode); closeSheet(); toast('불러오기 완료'); }
      catch (err) { toast('불러오기에 실패했습니다'); }
      return;
    }
    const am = e.target.closest('[data-auth-mode]');
    if (am) { meUI.mode = am.dataset.authMode; meUI.err = ''; renderMe(); return; }
    const em = e.target.closest('[data-emoji]');
    if (em) {
      meUI.emoji = em.dataset.emoji;
      const form = em.closest('form');
      if (form && form.id === 'profileForm') { $$('[data-emoji]', form).forEach((b) => b.classList.toggle('on', b === em)); form.dataset.emoji = em.dataset.emoji; }
      else renderMe();
      return;
    }
    if (e.target.closest('[data-onboard-next]')) {
      if (obStep >= STEPS.length - 1) closeOnboarding(false);
      else { obStep++; paintOnboarding(); }
      return;
    }
    if (e.target.closest('[data-onboard-skip]')) { closeOnboarding(true); return; }
    if (e.target.closest('#helpBtn')) { openSheet(helpSheet()); return; }
    if (e.target.closest('[data-act="help"]')) { openSheet(helpSheet()); return; }
    if (e.target.closest('[data-act="onboard"]')) { closeSheet(); openOnboarding(true); return; }
    if (e.target.closest('[data-google]')) { googleFlow(); return; }
    if (e.target.closest('[data-reset]')) { openSheet(resetSheet()); return; }
    if (e.target.closest('[data-edit-profile]')) { openSheet(profileSheet(false)); return; }
    if (e.target.closest('[data-edit-local]') || e.target.closest('[data-act="local-profile"]')) { openSheet(profileSheet(true)); return; }
    const act = e.target.closest('[data-act]');
    if (act) { handleMeAct(act.dataset.act); return; }
  });

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'authForm') { authSubmit(); return; }
    if (e.target.id === 'profileForm') { profileSubmit(); return; }
    if (e.target.id === 'homeSearchForm') {
      const v = $('#homeQ').value.trim();
      if (v) { rememberSearch(v); app.q = v; go('works'); $('#q').value = v; renderWorks(); }
      return;
    }
    if (e.target.id === 'pwForm') { changePwSubmit(); return; }
    if (e.target.id === 'resetForm') { resetSubmit(); return; }
    if (e.target.id === 'deleteForm') { deleteSubmit(); return; }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'q') { app.q = t.value; $('#qClear').hidden = !t.value; renderWorks(); }
    else if (t.id === 'paletteQ') paletteRender(t.value);
    else if (t.id === 'homeQ') homeSearchLive(t.value);
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'sort') { app.sort = +e.target.value; S.settings.sort = app.sort; saveSoon(); renderWorks(); }
    if (e.target.id === 'backupFile' && e.target.files && e.target.files[0]) afterBackupLoaded(e.target.files[0]);
  });

  $('#themeBtn').addEventListener('click', toggleTheme);
  $('#searchTrigger').addEventListener('click', paletteOpen);
  $('#acctChip').addEventListener('click', () => go('me'));
  $('#qClear') && $('#qClear').addEventListener('click', () => { $('#q').value = ''; app.q = ''; $('#qClear').hidden = true; renderWorks(); $('#q').focus(); });

  document.addEventListener('keydown', (e) => {
    const pal = !$('#palette').hidden;
    if (e.key === 'Escape') {
      if (pal) paletteClose();
      else if (!$('#viewer').hidden) closeViewer();
      else if (!$('#sheetHost').hidden) closeSheet();
      else if (!$('#drawer').hidden) closeDetail();
      return;
    }
    if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); pal ? paletteClose() : paletteOpen(); return; }
    if (pal) {
      if (e.key === 'ArrowDown') { e.preventDefault(); paletteMove(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); paletteMove(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); if (pRows[pIndex]) { rememberSearch($('#paletteQ').value); paletteClose(); openDetail(pRows[pIndex].id); } }
    }
  });

  /* sheet drag (mobile) */
  (function drag() {
    const panel = $('#drawerPanel'), handle = $('#sheetHandle');
    if (!panel || !handle) return;
    let sy = 0, sh = 0, active = false;
    handle.addEventListener('pointerdown', (e) => {
      if (!matchMedia('(max-width:820px)').matches) return;
      active = true; sy = e.clientY; sh = panel.getBoundingClientRect().height;
      panel.classList.add('is-dragging'); handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (!active) return;
      const h = Math.min(Math.max(sh + (sy - e.clientY), 140), innerHeight * 0.96);
      panel.style.height = h + 'px';
    });
    handle.addEventListener('pointerup', () => {
      if (!active) return;
      active = false; panel.classList.remove('is-dragging');
      const h = panel.getBoundingClientRect().height;
      panel.style.height = '';
      if (h < innerHeight * 0.32) { closeDetail(); return; }
      panel.style.setProperty('--sheet-h', '86dvh');
    });
  })();

  /* smart header: slides away when reading down, returns on the way up (#212) */
  let lastY = scrollY, ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = window.scrollY;
      const hdr = $('#hdr');
      hdr.classList.toggle('is-stuck', y > 6);
      const busy = !$('#palette').hidden || !$('#drawer').hidden || !$('#sheetHost').hidden;
      if (!busy && y > lastY + 10 && y > 180) hdr.classList.add('is-hidden');
      else if (y < lastY - 8 || y < 120) hdr.classList.remove('is-hidden');
      lastY = y; ticking = false;
    });
  }, { passive: true });

  /* sheet: drag down to dismiss (#336) */
  (function sheetDrag() {
    const sheet = $('#sheet'), host = $('#sheetHost');
    let startY = 0, active = false;
    sheet.addEventListener('pointerdown', (e) => {
      if (e.target.closest('input,textarea,button,a,select')) return;
      startY = e.clientY; active = true; sheet.style.transition = 'none';
    });
    sheet.addEventListener('pointermove', (e) => {
      if (!active) return;
      const dy = Math.max(0, e.clientY - startY);
      sheet.style.transform = 'translateY(' + dy + 'px)';
    });
    const end = (e) => {
      if (!active) return;
      active = false;
      const dy = Math.max(0, (e.clientY || 0) - startY);
      sheet.style.transition = '';
      sheet.style.transform = '';
      if (dy > 90) closeSheet();
    };
    sheet.addEventListener('pointerup', end);
    sheet.addEventListener('pointercancel', end);
  })();

  addEventListener('hashchange', paintRoute);
  addEventListener('message', (e) => {
    const frame = $('#vwFrame');
    if (!frame || !e.data || e.data.type !== 'twhub-close') return;
    if (e.source !== frame.contentWindow) return;
    closeViewer();
  });
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
  addEventListener('resize', () => { movePill(); });
}

function homeSearchLive(v) {
  const box = $('#homeResults');
  const q = v.trim();
  if (!q) { box.hidden = true; box.innerHTML = ''; return; }
  const savedQ = app.q, savedCat = app.cat, savedFav = fl.favOnly;
  app.q = q; app.cat = 'all'; fl.favOnly = false;
  const res = search(q, 0);
  app.q = savedQ; app.cat = savedCat; fl.favOnly = savedFav;
  const hits = res.hits.map((h) => app.byId.get(h.id)).filter(Boolean).slice(0, 6);
  box.innerHTML = hits.length ? homeResultHTML(hits) : '<div class="palette-empty">걸리는 게 없습니다</div>';
  box.hidden = false;
}

function handleMeAct(act) {
  if (act === 'backup') { openSheet(backupSheet()); return; }
  if (act === 'help') { openSheet(helpSheet()); return; }
  if (act === 'onboard') { openSheet(helpSheet()); return; }
  if (act === 'migrate') {
    if (!AC.on) { toast('먼저 로그인해 주세요'); return; }
    openSheet(migrateSheet(AC.user.uid));
    return;
  }
  if (act === 'logout') { openSheet(askSheet('로그아웃', '이 기기의 로컬 기록은 그대로 남습니다.', [{ label: '로그아웃', act: 'logout-yes', kind: 'plain' }, { label: '취소', act: 'sheet-close', kind: 'ghost' }])); return; }
  if (act === 'reset-pw') { openSheet(pwSheet()); return; }
  if (act === 'delete') { openSheet(deleteSheet()); return; }
}
function exportAskSheet() {
  const bal = myCoins(), cost = COST.export;
  if (bal < cost) { openSheet(needCoinsSheet('백업 파일 받기', cost)); return; }
  openSheet('<h2>백업 파일 받기</h2><p class="sh-sub">이 기기에 쌓인 기록을 JSON 한 파일로 받습니다. 내보낼 때 🪙' + cost + '코인을 쓰고, 불러오기는 언제나 무료입니다.</p>' +
    '<div class="coin-line"><span>보유</span><b>🪙 ' + fmt(bal) + '</b><span>사용</span><b>🪙 ' + cost + '</b><span>남는 코인</span><b>🪙 ' + fmt(bal - cost) + '</b></div>' +
    '<div class="sheet-actions"><button type="button" class="btn-wide primary" data-sheet-act="backup-charge">🪙 ' + cost + '코인 쓰고 받기</button>' +
    '<button type="button" class="btn-wide ghost" data-sheet-act="sheet-close">취소</button></div>');
}
function handleSheetAct(act) {
  if (act === 'sheet-close') { closeSheet(); return; }
  if (act === 'backup-ask') { exportAskSheet(); return; }
  if (act === 'backup-charge') {
    (async () => {
      if (myCoins() < COST.export) { openSheet(needCoinsSheet('백업 파일 받기', COST.export)); return; }
      if (await chargeCoins(COST.export)) { closeSheet(); downloadBackup(); toast('🪙' + COST.export + ' 사용 · 백업 파일을 받았습니다'); }
      else toast('코인이 모자랍니다');
    })();
    return;
  }
  if (act === 'backup-download') { downloadBackup(); return; }
  if (act === 'migrate-import') { runMigration(AC.user.uid); return; }
  if (act === 'migrate-skip') {
    S.migrate = { uid: AC.user.uid, at: Date.now(), choice: 'skip' };
    save(); closeSheet(); renderAll(); toast('계정 기록으로 새로 시작합니다');
    return;
  }
  if (act === 'logout-yes') { closeSheet(); doLogout(); return; }
}

function pwSheet() {
  return '<h2>비밀번호 변경</h2><p class="sh-sub">현재 비밀번호를 확인한 뒤 새 비밀번호로 바꿉니다.</p>' +
    '<form id="pwForm"><div class="form-field"><label for="pw-cur">현재 비밀번호</label><input id="pw-cur" type="password" autocomplete="current-password"></div>' +
    '<div class="form-field"><label for="pw-new">새 비밀번호</label><input id="pw-new" type="password" autocomplete="new-password" placeholder="6자 이상"></div>' +
    '<div class="form-err" id="pwErr"></div><button type="submit" class="btn-wide primary">변경</button></form>' +
    '<p class="auth-note">현재 비밀번호가 기억나지 않으면 로그아웃한 뒤 로그인 화면의 <b>비밀번호를 잊었나요?</b>로 재설정 메일을 받을 수 있습니다.</p>';
}
function resetSheet() {
  return '<h2>비밀번호 재설정</h2><p class="sh-sub">가입한 이메일로 재설정 링크를 보냅니다.</p>' +
    '<form id="resetForm"><div class="form-field"><label for="rs-email">이메일</label><input id="rs-email" type="email" autocomplete="email" value="' + esc(AC.on && AC.user ? AC.user.email || '' : '') + '"></div>' +
    '<div class="form-err" id="rsErr"></div><button type="submit" class="btn-wide primary">재설정 메일 받기</button></form>';
}
function deleteSheet() {
  return '<h2>계정 삭제</h2><p class="sh-sub">프로필과 랭킹 기록, 계정이 지워집니다. 되돌릴 수 없습니다. 계속하려면 아래에 <b>삭제</b>라고 입력해 주세요.</p>' +
    '<form id="deleteForm"><div class="form-field"><label for="del-word">확인</label><input id="del-word" placeholder="삭제"></div>' +
    '<div class="form-err" id="delErr"></div><button type="submit" class="btn-wide" style="background:#c8353f;color:#fff">계정 삭제</button></form>';
}

async function authSubmit() {
  const email = $('#au-email').value.trim();
  const pw = $('#au-pw').value;
  const nick = meUI.mode === 'signup' ? $('#au-nick').value.trim() : '';
  meUI.err = ''; meUI.busy = true; renderMe();
  try {
    if (!email) { $('#au-email').focus(); throw new Error('이메일을 입력해 주세요.'); }
    if (!pw) { $('#au-pw').focus(); throw new Error('비밀번호를 입력해 주세요.'); }
    if (meUI.mode === 'signup' && myCoins() < COST.signup) { throw new Error('가입에는 🪙' + COST.signup + '코인이 필요합니다. 퀘스트에서 코인을 모아 주세요.'); }
    if (meUI.mode === 'signup' && String(pw).length < 6) { $('#au-pw').focus(); throw new Error('비밀번호는 6자 이상으로 정해 주세요.'); }
    if (meUI.mode === 'signup') {
    if (nick.length < 2 || nick.length > 16) { $('#au-nick').focus(); throw new Error('닉네임은 2~16자로 정해 주세요.'); }
    await doSignup(email, pw, nick, meUI.emoji);
  }
    else await doLogin(email, pw);
    const wasSignup = meUI.mode === 'signup';
    meUI.busy = false; meUI.err = ''; meUI.mode = 'login';
    renderMe();
    toast(wasSignup ? '계정을 만들었습니다' : '로그인했습니다');
  } catch (e) {
    meUI.busy = false;
    meUI.err = fbError(e);
    renderMe();
  }
}
async function googleFlow() {
  try { await doGoogle(); }
  catch (e) { meUI.err = fbError(e); renderMe(); toast(fbError(e)); }
}
async function changePwSubmit() {
  const cur = $('#pw-cur').value, next = $('#pw-new').value;
  try { await doChangePassword(cur, next); closeSheet(); toast('비밀번호를 바꿨습니다'); }
  catch (e) { const el = $('#pwErr'); if (el) el.textContent = fbError(e); }
}
async function resetSubmit() {
  try { await doReset($('#rs-email').value); closeSheet(); toast('재설정 메일을 보냈습니다'); }
  catch (e) { const el = $('#rsErr'); if (el) el.textContent = fbError(e); }
}
async function deleteSubmit() {
  const w = $('#del-word').value.trim();
  if (w !== '삭제') { $('#delErr').textContent = '"삭제"라고 입력해 주세요.'; return; }
  try {
    await doDeleteAccount();
    closeSheet(); toast('계정을 삭제했습니다'); go('home');
  } catch (e) { $('#delErr').textContent = fbError(e); }
}
async function profileSubmit() {
  const local = !AC.on;
  const nick = $('#pf-nick').value.trim();
  const bio = $('#pf-bio').value.trim().slice(0, 60);
  const form = $('#profileForm');
  const emoji = form.dataset.emoji || (local ? S.profile.emoji : (AC.profile && AC.profile.emoji)) || '🙂';
  const err = $('#pfErr');
  if (nick.length < 2 || nick.length > 16) { err.textContent = '닉네임은 2~16자로 정해 주세요.'; $('#pf-nick').focus(); return; }
  if (local) {
    S.profile = { nickname: nick, emoji, bio };
    save(); closeSheet(); renderAll(); toast('로컬 프로필을 저장했습니다');
    return;
  }
  try {
    if (nick !== (AC.profile && AC.profile.nickname)) {
      const dup = await AC.api.getDocs(AC.api.query(AC.api.collection(AC.db, 'hub_profiles'), AC.api.where('nickname', '==', nick), AC.api.limit(1)));
      if (!dup.empty) { err.textContent = '이미 쓰고 있는 닉네임입니다.'; return; }
    }
    await AC.api.updateDoc(profileRef(), { nickname: nick, emoji, bio, updatedAt: AC.api.serverTimestamp() });
    AC.profile = Object.assign({}, AC.profile, { nickname: nick, emoji, bio });
    closeSheet(); renderAll(); toast('프로필을 저장했습니다');
  } catch (e) { err.textContent = fbError(e); }
}

/* ---------------------------------------------------------------- boot */
function checkShellBuild() {
  const meta = document.querySelector('meta[name="tw-build"]');
  const shell = meta ? meta.getAttribute('content') : '';
  let flag = '';
  try { flag = sessionStorage.getItem('twhub.shell-reloaded') || ''; } catch (e) {}
  if (!shell || shell === BUILD) {
    try { sessionStorage.removeItem('twhub.shell-reloaded'); sessionStorage.removeItem('twhub.sw-reloaded'); } catch (e) {}
    return true;
  }
  if (flag === '1') return true; /* 이미 한 번 새로고침했다 — 무한 루프 방지 */
  try { sessionStorage.setItem('twhub.shell-reloaded', '1'); } catch (e) { return true; }
  console.warn('shell build mismatch', shell, BUILD);
  location.reload();
  return false;
}
function watchServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (!e.data || e.data.type !== 'sw-updated') return;
    let done = false;
    try { done = sessionStorage.getItem('twhub.sw-reloaded') === '1'; } catch (err) {}
    if (done) return;
    try { sessionStorage.setItem('twhub.sw-reloaded', '1'); } catch (err) {}
    toast('새 버전으로 바꿀게요', '↻');
    setTimeout(() => location.reload(), 900);
  });
}
function applyCatalog(data) {
  app.byId = new Map();
  app.items = (data.items || []).slice().sort((a, b) => (a.ord || 0) - (b.ord || 0));
  app.items.forEach((it, i) => {
    app.byId.set(it.id, it);
    it.ord = it.order || (i + 1);
    it.no = String(i + 1).padStart(2, '0');
    if (it.pinBottom) it.pin = true;
  });
  app.ready = app.items.length > 0;
  app.loadError = !app.ready;
}
async function loadCatalog() {
  for (const u of ['./catalog.json', './catalog.json?ts=' + Date.now()]) {
    try {
      const res = await fetchWithTimeout(u, { cache: 'no-cache' }, 5000);
      if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'fail'));
      const data = await res.json();
      if (!data || !Array.isArray(data.items) || !data.items.length) throw new Error('empty catalog');
      applyCatalog(data);
      return true;
    } catch (e) { console.warn('catalog load failed', u, e); }
  }
  app.ready = false; app.loadError = true;
  return false;
}
let catalogBusy = false;
async function retryCatalog() {
  if (catalogBusy) return;
  catalogBusy = true;
  app.loadError = false; app.ready = false;
  if (routeName === 'works') renderWorks();
  const ok = await loadCatalog();
  if (ok) {
    try {
      await engine.load();
      app.engine = Number(engine.stats().items) === app.items.length;
    } catch (e) { app.engine = false; console.warn('wasm engine unavailable', e); }
  }
  catalogBusy = false;
  renderAll();
  if (ok) toast('앱 목록을 불러왔습니다', '↻');
  else toast('아직 불러오지 못했어요 · 잠시 뒤 다시 시도해 주세요');
}
async function boot() {
  if (!checkShellBuild()) return;
  applyTheme(S.settings.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
  app.view = S.settings.view || 'grid';
  app.sort = S.settings.sort || 0;
  const themeBtn = $('#themeBtn');
  if (S.settings.theme) themeBtn.setAttribute('aria-pressed', String(S.settings.theme === 'light'));
  bind();
  paintRoute();
  watchServiceWorker();

  const catalogTask = loadCatalog();
  $('#sort').value = String(app.sort);
  $$('.seg-btn[data-view]').forEach((x) => { const on = x.dataset.view === app.view; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', String(on)); });

  /* account (works offline: the import just fails and local mode continues) */
  loadFirebase().then((ok) => { if (ok && AC.on) loadRanking(); });

  if (!S.settings.onboarded) openOnboarding(false);
  if (location.hash) paintRoute();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const reg = () => navigator.serviceWorker.register('./sw.js').catch(() => {});
    if (document.readyState === 'complete') reg(); else addEventListener('load', reg);
  }

  const ok = await catalogTask;
  if (ok) {
    try {
      await engine.load();
      const st = engine.stats();
      /* the wasm bundle carries its own catalog copy; use it only when it matches */
      app.engine = Number(st.items) === app.items.length;
    } catch (e) {
      app.engine = false;
      console.warn('wasm engine unavailable', e);
    }
  }
  renderAll();
}
boot();
