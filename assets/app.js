/* TW HUB — app shell, local records, account, quests, ranking.
   Search runs in the Rust/WASM engine; Firebase handles the account + ranking. */
import { FIREBASE_CONFIG } from './firebase.js';

/* 화면(index.html)과 스크립트가 같은 빌드인지 확인하는 값. index.html의 tw-build meta와 같아야 한다. */
const BUILD = '2026-12-10T08:32+09:00';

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

/* 개인 식별 코드 — DRAFT XI와 같이 # + 6자리 영숫자 대문자.
   손으로 옮겨 적기 쉬운 O·I·0·1은 빼고 30^6(약 7억) 가지를 쓴다. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LIST_KEY = 'twhub.codes';
function codeOk(v) {
  if (typeof v !== 'string' || v.length !== 6) return false;
  for (let i = 0; i < 6; i++) if (CODE_ALPHABET.indexOf(v[i]) < 0) return false;
  return true;
}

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
  /* 예전 기록에는 없던 값 — 비어 있으면 후에 자동 발급한다 */
  out.userCode = codeOk(raw.userCode) ? raw.userCode : '';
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

/* ---------------------------------------------------------------- personal code */
function codeList() {
  try {
    const v = JSON.parse(localStorage.getItem(CODE_LIST_KEY) || '[]');
    return Array.isArray(v) ? v.filter(codeOk) : [];
  } catch (e) { return []; }
}
function rememberCode(code) {
  if (!codeOk(code)) return;
  const list = codeList();
  if (list.indexOf(code) >= 0) return;
  list.push(code);
  try { localStorage.setItem(CODE_LIST_KEY, JSON.stringify(list.slice(-300))); } catch (e) {}
}
function randomCode(used) {
  const r = new Uint32Array(6);
  try { crypto.getRandomValues(r); }
  catch (e) { for (let i = 0; i < 6; i++) r[i] = Math.floor(Math.random() * CODE_ALPHABET.length); }
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[r[i] % CODE_ALPHABET.length];
  return used.has(s) ? '' : s;
}
function makeUserCode() {
  const used = new Set(codeList());
  for (let n = 0; n < 64; n++) {
    const c = randomCode(used);
    if (c) { rememberCode(c); return c; }
  }
  /* crypto가 막힌 환경이나 같은 기기에서 아주 많이 발급한 경우의 마지막 수단 */
  let seed = Date.now();
  for (let k = 0; k < 5000; k++) {
    let v = seed + k * 104729, s = '';
    for (let i = 0; i < 6; i++) { s = CODE_ALPHABET[v % CODE_ALPHABET.length] + s; v = Math.floor(v / CODE_ALPHABET.length); }
    if (!used.has(s)) { rememberCode(s); return s; }
  }
  return CODE_ALPHABET[0].repeat(6);
}
/* 기기 기록의 코드. 없으면 여기서 바로 발급해 기존 XP·퀘스트·즐겨찾기를 그대로 둔 채 붙인다. */
function userCodeOf() {
  if (!codeOk(S.userCode)) { S.userCode = makeUserCode(); save(); }
  return S.userCode;
}
/* 화면에 보이는 코드 — 계정에 코드가 있으면 계정 것이 정본 */
function myUserCode() {
  if (AC.on && AC.profile && codeOk(AC.profile.userCode)) return AC.profile.userCode;
  return userCodeOf();
}
function ensureUserCode() { const c = userCodeOf(); rememberCode(c); return c; }
function adoptUserCode(code) {
  if (!codeOk(code)) return false;
  if (S.userCode !== code) { S.userCode = code; save(); }
  rememberCode(code);
  return true;
}

/* ---------------------------------------------------------------- catalog */
const CATS = ['all', 'webapp', 'game'];
const CAT_LABEL = { all: '전체', webapp: '웹앱', game: '게임', lab: '랩' };
const LAB_IDS = new Set(['lab-typerace', 'lab-typetaxi', 'lab-typedefense', 'arcade', 'orbitone']);
/* FALLBACK-CATALOG:BEGIN — generated by tools/build_fallback.py from catalog.json. Do not edit by hand. */
/* sha256:e5302b2cf3976ca4 items:24 bytes:36369 */
const FALLBACK_CATALOG = {"format":"tw-hub-catalog","source":"embedded","schemaVersion":1,"items":[{"id":"albalog","name":"알바로그","sub":"N잡 급여·월급일 정산 · 단기·일용 알바(시급/일급·3.3%) · 유동 근무 예정 입력 · 예정 근무 시간 지나면 자동 근무 완료 · 출퇴근 캘린더 · 퇴사 알바 기록 보관","desc":"알바를 여러 개 등록하고 시급·주휴·야간·4대보험(항목별)·3.3%·휴게시간·월급 날짜를 알바마다 정해 예상 실수령액을 계산합니다. 급여일 기준 정산, 고정 근무와 유동 근무를 나눠 고정 일정은 자동으로, 유동 근무는 달력에서 날짜를 찍어 예정 근무를 넣고, 원탭 출퇴근과 야간 익일 계산, 달력 기록을 담았습니다. 쿠팡 물류·행사 스태프처럼 하루나 며칠만 나가는 단기 알바는 고정 알바로 등록하지 않고 근무명과 시급 또는 일급만 넣어 바로 기록하고, 공제 없음·3.3%·4대보험 중 골라 세전·공제·실수령을 계산합니다. 그만둔 알바는 퇴사일을 넣어 퇴사 처리하면 출근·예정 근무에서 빠지고, 지난 출퇴근과 월급 정산 내역은 그대로 보관되어 지난달·퇴사 전 기록을 다시 열어볼 수 있습니다. 홈 화면에 추가해 앱처럼 쓰는 PWA입니다.","cat":"webapp","kind":"WEB APP","tags":["Vanilla JS","HTML5","CSS3","Bootstrap 5","LocalStorage","PWA"],"stack":["Vanilla JS","Bootstrap 5","CSS3 Tokens","LocalStorage","Service Worker"],"feats":["알바별 시급·주휴·야간(22~06시 1.5배)·휴일·휴게(법정 자동)·공제(3.3% / 4대보험 항목별 / 없음) 설정","단기·일용 알바 — 고정 알바 등록 없이 근무명·시급/일급·공제(없음·3.3%·4대보험)·야간·휴일을 넣어 바로 기록, 알바 목록은 그대로, 홈·세전/공제·출퇴근·달력에 합산되고 단기 배지로 구분","월급 날짜(매월 N일)와 급여일 기준 정산 — 다음 급여에 들어올 금액","세전·주휴·야간·공제·실수령 예상 월급과 알바별 합산","고정 근무 / 유동 근무 분리 — 유동 근무는 기본 근무 시간을 저장해 날짜마다 원탭·여러 날 한 번에 예정 근무 추가","퇴사(근무 종료) 처리 — 퇴사일 입력, 출근·예정 근무·고정 일정에서 제외, 지난 출퇴근과 월별 급여 정산은 원래 알바 이름·색으로 보관, 퇴사한 알바 접힌 목록에서 복구·완전 삭제","고정 근무 일정 자동 예상과 예상 근무 직접 추가, 달력·목록 출퇴근 기록"],"ver":"v4.5","date":"2026-12-05","url":"./albalog/","glyph":"PAY","hue":1362384619,"kw":"업무·시뮬 GitHub Pages","order":1,"sortOrder":1},{"id":"draftxi","name":"DRAFT XI 26/27","sub":"랜덤 포메이션 3택 드래프트 · 레전드 컵 48팀 · 26/27 리그 · 국대전 2종","desc":"26/27 유럽 5대 리그 1부 현역 492명으로 팀을 꾸리는 드래프트 축구 시뮬레이션입니다. 판을 시작하면 4-3-3, 3-5-2, 5-3-2 같은 포메이션이 무작위로 정해지고, 11개 슬롯마다 3명씩 제시되는 선수 중 한 명을 골라 스쿼드를 완성합니다. 일반전·친선전·AI 랭킹전에서 이기면 코인이 쌓이고, 그 코인으로 슈팅·패스·스피드·수비·피지컬을 상한 없이 올려 OVR 99를 넘겨 200까지 키울 수 있습니다. 랭킹전은 브론즈부터 레전드까지 레이팅으로 오르고, 전적·최고 OVR·식별코드를 문구로 복사해 공유합니다. 레전드 48팀으로 16·32강 토너먼트를 치는 레전드 컵, 5대 리그 1부 96개 클럽 중 랜덤 3팀을 골라 20팀 38라운드·18팀 34라운드 홈·어웨이 더블 라운드로빈 실제 순위표를 돌리는 26/27 리그 순위전, 그리고 현역 국가대표 32개국으로 붙는 26/27 국대전과 2002 한국·2010 스페인·2022 아르헨티나 같은 역대 전설 32개국의 레전드 국대전까지 들어 있습니다.","cat":"game","kind":"GAME","tags":["Vanilla JS","드래프트","축구 시뮬","LocalStorage"],"stack":["HTML5","CSS3","Vanilla JS","LocalStorage"],"feats":["랜덤 포메이션 7종과 포지션별 3택 드래프트 11명","26/27 5대 리그 96개 클럽 492명 실제 선수 풀","일반전·친선전·AI 랭킹전과 실시간 문자 중계","상한 없는 능력치 강화와 OVR 200+ 성장","랭킹 티어·전적·식별코드 공유 문구 복사","26/27 리그 순위전 — 20팀 38라운드·18팀 34라운드 더블 라운드로빈, 라운드마다 갱신되는 순위표","국대전 2종 — 현역 32개국·전설 32개국, 고정 OVR·전술 6종·상성·승부차기 심리전"],"ver":"","date":"2026-12-03","url":"./draftxi/","glyph":"DXI","hue":2400447231,"kw":"게임·실험 GitHub Pages","order":2,"sortOrder":2},{"id":"burger","name":"오늘도 버거집","sub":"레트로 버거집 시뮬레이터 — 알바·손님·사장 세 역할이 가게 하나를 같이 씀","desc":"햄버거 가게를 알바, 손님, 사장 세 입장에서 굴려 보는 시뮬레이터입니다. 알바는 주문서에 적힌 순서대로 아랫빵부터 윗빵까지 재료를 쌓아 100초 안에 버거를 내보내고, 빠르고 정확하게 내면 팁이 붙습니다. 손님은 지갑 15,000원으로 메뉴를 골라 치즈를 더하거나 빼고 싶은 재료를 빼서 주문하고, 받은 버거에 별점과 리뷰를 남깁니다. 사장은 메뉴 가격과 재료 재고를 정하고 시급·실력이 다른 지원자를 뽑아 직원을 4명까지 채운 뒤 그릴 단계를 올려 하루 장사를 돌립니다. 재료비·인건비·월세를 빼고 남는 돈이 결과로 나오고, 가격을 올리면 한 개당 남는 돈은 늘지만 찾아오는 손님이 줄어듭니다. 세 역할은 같은 가게 데이터 하나를 쓰기 때문에 알바가 쌓은 버거가 재고에서 빠지고, 사장이 정한 가격으로 손님이 사 먹고, 손님이 남긴 리뷰가 평판과 다음 날 손님 수를 바꿉니다. Bootstrap 5와 localStorage만 쓰는 단일 index.html입니다.","cat":"game","kind":"GAME","tags":["단일 index.html","Bootstrap 5","localStorage","PWA","시뮬레이션","레트로"],"stack":["HTML5","CSS3","Vanilla JS","Bootstrap 5","localStorage","Web Audio API","Service Worker"],"feats":["알바 모드 — 주문서대로 재료를 쌓아 서빙, 100초 근무에 시급·팁·완벽 서빙 기록","손님 모드 — 내 지갑으로 주문하고(치즈 추가·재료 빼기) 받은 버거에 별점과 리뷰","사장 모드 — 메뉴 가격·재고·직원(시급/실력, 4명까지)·그릴 단계 관리와 하루 장사 정산(재료비·인건비·월세)","세 역할이 가게 데이터 하나 공유 — 알바가 쓴 재고·사장이 정한 가격·손님 리뷰가 평판과 다음 날 손님 수에 반영","메뉴 5종·사이드 2종·재료 10종, 손님 유형 8종과 주문 인내심","일차 진행과 지난 장사 기록, 처음부터 다시 하기, localStorage 자동 저장","상단·하단 고정 내비와 뒤로 가기 라우터, 확대 차단을 넣은 모바일 화면"],"ver":"v13","date":"2026-12-01","url":"https://tarrypotter.github.io/burger-sim/","glyph":"🍔","hue":1852401757,"kw":"게임·실험 GitHub Pages","order":3,"sortOrder":3},{"id":"notes","name":"모아노트","sub":"폴더·태그·체크리스트까지 되는 기기 저장 노트","desc":"노트를 폴더와 태그로 모으고, 체크리스트와 검색으로 다시 찾는 기기 저장 노트 앱입니다. 서버 없이 이 브라우저에만 보관하고 파일로 백업합니다.","cat":"webapp","kind":"WEB APP","tags":["HTML","CSS","JavaScript","IndexedDB"],"stack":["HTML5","CSS3","JavaScript","IndexedDB","JSON"],"feats":["노트·폴더·하위 폴더 관리","검색, 정렬, 다중 선택과 이동","기록 백업 및 복원"],"ver":"","date":"2026-12-03","url":"https://tarrypotter.github.io/localnotes/","glyph":"▤","hue":1129886976,"kw":"생산성 GitHub Pages","order":4,"sortOrder":4},{"id":"moneylog","name":"머니로그 (MoneyLog)","sub":"월 예산·분류 비중·지난달 비교, 고정비 납부까지","desc":"날짜별 수입과 지출을 적으면 이번 달 합계와 잔액을 계산하는 로컬 전용 가계부입니다. 월 예산을 정하면 남은 돈과 하루에 쓸 수 있는 금액을 보여 주고, 분류별 지출 비중과 지난달 같은 기간 비교, 무지출 일수를 함께 봅니다. 월세·통신비처럼 매달 나가는 고정지출을 결제일과 함께 등록해 두면, 결제일이 지났는데 체크하지 않은 항목을 미납으로 표시하고 오늘 결제할 항목을 상단에 알려 줍니다. 고정 항목을 끄거나 금액을 가정해 월말에 얼마 남는지도 볼 수 있습니다.","cat":"webapp","kind":"WEB APP","tags":["Vanilla JS","HTML5","CSS3","LocalStorage"],"stack":["Vanilla JS","CSS3 Tokens","LocalStorage"],"feats":["월 예산 — 남은 예산·사용률·하루 권장 금액·분류별 초과 표시","분류별 지출 비중 막대와 무지출 일수, 지난달 같은 기간 비교","날짜별 수입·지출 기록과 월 합계·잔액 자동 계산","고정수입·고정지출을 매월 결제일과 함께 등록·수정·삭제","결제일이 지난 미체크 고정지출은 미납 배지와 미납 합계로 표시","오늘·3일 안 결제 배너와 브라우저 알림","고정 항목을 끄거나 금액을 가정해 월말 예상 잔액 조절"],"ver":"v2.0","date":"2026-12-03","url":"./moneylog/","glyph":"₩","hue":2035653392,"kw":"라이프 GitHub Pages","order":5,"sortOrder":5},{"id":"novel","name":"ABYSSAL GRIMOIRE","sub":"봉인된 단편 아카이브 — 8편 수록 · 형광펜·별점·직접 집필까지 되는 단일 파일 소설 앱","desc":"직접 쓴 단편과 사진 속 원문을 한곳에 모아 읽는 로컬 소설 플랫폼입니다. 비둘기와 AK-47, 면상의 변주곡 같은 기존 단편 2편과 기발한 창작 단편 6편을 합쳐 8편이 들어 있고, 홈에서는 오늘의 픽 히어로 카드와 이어 읽기 카드(진행률 바), 장르·분위기 칩, 이번 주 인기 순위, 첫 문장으로 고르기, 실시간 검색으로 골라 읽습니다. 리더는 상·하단 바를 탭으로 접는 몰입 모드, 화이트·크림·세피아·다크 OLED 4가지 테마, 글꼴·글자 크기·줄 간격·좌우 여백 조절 시트를 갖췄고, 문단을 누르면 형광펜 3색과 한 줄 메모, 책갈피를 남길 수 있습니다. 읽은 위치는 자동 저장되어 다음에 이어 읽고, 완독한 작품에는 별점을 남깁니다. 내 서재에서는 읽는 중·찜·완독·문장·책갈피·독서 기록(총 시간, 연속일, 7일 차트)을 모아 보고, 상상 공방에서 나만의 단편을 쓰고 고치고 지울 수 있으며 JSON으로 통째로 백업·복원합니다. Bootstrap 5 CDN과 IndexedDB·localStorage만 쓰는 단일 index.html이라 로컬 파일로 열어도, 홈 화면에 추가해도 그대로 동작합니다.","cat":"webapp","kind":"WEB APP","tags":["단일 index.html","IndexedDB","Bootstrap 5","PWA","소설"],"stack":["HTML5","CSS3","Vanilla JS","Bootstrap 5","IndexedDB","localStorage","Service Worker"],"feats":["단편 8편 수록 — 비둘기와 AK-47 · 면상의 변주곡 원문 + 창작 6편(미스터리·SF·판타지·누아르·코미디)","리더 밝기 조절, 남은 읽기 시간, 목차 장별 진행률·글자 수, 본문 정렬","오늘의 픽 히어로 · 이어 읽기 진행률 카드 · 장르/분위기 칩 · 인기/최신/최근 읽은 정렬 · 문장까지 검색","몰입형 리더 — 상하단 바 탭 토글, 화이트·크림·세피아·다크 OLED 4테마, 글꼴·크기·줄간격·여백 바텀시트","문단 탭으로 형광펜 3색 · 한 줄 메모 · 책갈피, 읽은 위치 자동 저장과 완독 별점","내 서재 — 읽는 중·찜·완독·문장·책갈피·독서 통계(시간·연속일·7일 차트)","상상 공방 — 내 단편 작성·수정·삭제 에디터와 JSON 백업/복원"],"ver":"v1.1","date":"2026-12-03","url":"./novel/","glyph":"AG","hue":3594047891,"kw":"글·창작 GitHub Pages","order":6,"sortOrder":6},{"id":"voice","name":"보이스 타이머 · 스톱워치","sub":"말로 맞추는 타이머·스톱워치 — 해석만 AI, 계산·알람은 브라우저에서","desc":"말로 맞추는 타이머와 스톱워치입니다. “3분 30초 타이머”, “십오초 뒤에 알려줘”, “라면 익을 때쯤 알려줘”처럼 말하거나 입력하면 알아서 시간을 잡습니다. 문장을 명령으로 바꾸는 일만 AI(OpenAI·Gemini, 사용자가 직접 넣은 키)가 맡고, 카운트다운과 스톱워치, 알람, 음성 안내, 저장은 전부 브라우저 안의 순수 자바스크립트가 처리합니다. 키가 없거나 네트워크가 막히면 앱에 들어 있는 한국어 규칙 파서(한자어·고유어 숫자, 시간·분·초·반)로 즉시 넘어가 “3분 타이머” 같은 기본 명령은 그대로 동작합니다. 타이머는 남은 시간을 세지 않고 끝나는 시각을 잡아 두는 방식이라 화면을 내려 두거나 앱을 닫았다 열어도 오차가 없고, 앱을 닫아 둔 사이 끝난 타이머는 다시 열 때 바로 울립니다. 알람이 울리는 순간 마이크가 “알았어·오케이·꺼”를 듣고 바로 끄며, 그 밖의 말은 AI가 알람 끄기로 판단합니다. 화면 켜짐 유지(Wake Lock), 브라우저 알림, Web Audio 차임, 큰 버튼 하나로 끄기, 5분 스누즈, 스톱워치 랩 기록이 들어 있고, 해석 로그에는 [LLM]·[로컬] 배지로 어느 쪽이 처리했는지 남깁니다.","cat":"webapp","kind":"WEB APP","tags":["단일 앱 셸","PWA","LLM 의도 해석(BYOK)","Web Audio","음성 인식"],"stack":["HTML5","CSS3","Vanilla JS","Service Worker","Web Audio API","Speech Recognition","OpenAI · Gemini API"],"feats":["자연어 해석 — LLM(OpenAI gpt-4o-mini / Gemini 2.0 flash, 사용자 키)은 문장을 {\"action\":\"start_timer\",\"seconds\":240,\"label\":\"라면\"} 같은 JSON 하나로만 바꾸고 실행은 JS가 함","키가 없거나 응답이 없으면 로컬 규칙 파서로 폴백 — 한자어(삼분·십오초), 고유어(세 시간 반·두 시간), 아라비아 숫자, 반(30분)","타임스탬프(endAt·startAt) 기반 — setInterval 누적이 아니라 화면 전환·백그라운드·새로고침 뒤에도 오차 없음, 닫아 둔 사이 끝난 타이머는 복귀 즉시 울림","알람 끄기 — 울리는 순간 마이크가 “알았어·오케이·꺼·그만”을 0ms에 처리, 그 밖의 문장은 LLM이 dismiss_alarm으로 판단, 큰 버튼·5분 스누즈","Web Audio 차임 루프 + 진동 + 브라우저 알림(Service Worker), 화면 켜짐 유지(Wake Lock) 토글","스톱워치 — 시작·정지·랩·초기화, 구간/누적 시간과 최단·최장 구간 색 구분","한국어 TTS(ko-KR) 확인 응답 ON/OFF, 음성 인식(ko-KR) 입력과 텍스트 입력 동시 지원"],"ver":"","date":"2026-12-03","url":"https://tarrypotter.github.io/voice-timer/","glyph":"⏱","hue":3109451553,"kw":"생산성 GitHub Pages","order":7,"sortOrder":7},{"id":"recite","name":"말씀 암송","sub":"예배 구분 필터 · 누적 암송 현황 · 읽기·듣기 · 빈칸·타이핑 연습 · 타이핑/빈칸 채우기 테스트","desc":"한글과 영어 성경 구절을 단계별로 외우는 암송 노트입니다. 홈은 오늘의 말씀 대신 누적 암송 현황 — 전체 구절 중 외운 구절 수와 진행률, 누적 암송 횟수, 연속 암송일, 오늘 암송한 구절 — 을 보여 주고, 목록 위 예배 구분 칩(모든 예배·수요·목요·금요·토요·주일)으로 설교 본문을 골라 봅니다. 학습은 배움(읽기·듣기) → 채움(빈칸) → 익힘(타이핑 따라치기) → 확인(테스트) 네 단계입니다. 타이핑은 절 단위로 본문을 보며 따라 치거나 첫 글자 힌트·가리고 모드로 입력하고, 글자마다 초록·빨강으로 즉시 피드백하며 한 절을 다 맞히면 다음 절로 넘어갑니다. 테스트는 직접 타이핑·빈칸 채우기·문장 배열 중에 골라 채점하고, 정답률과 절별 점수·틀린 부분을 확인해 암송 완료로 기록합니다. 주보나 설교 본문이 오면 verses.json에 구절을 더해 커밋하는 것만으로 앱에 반영되고, 앱 안에서 구절을 직접 추가·수정·삭제할 수도 있습니다(localStorage). 홈 화면에 추가해 오프라인에서도 쓰는 PWA입니다.","cat":"webapp","kind":"WEB APP","tags":["Vanilla JS","PWA","성경 암송","Web Speech API","LocalStorage"],"stack":["HTML5","CSS3","Vanilla JS","Service Worker","Web Speech API","LocalStorage"],"feats":["한글 / English / 한·영 세그먼트 전환 — 목록 카드와 학습 화면 모두","읽기·듣기 — 개역개정·NIV 본문과 Web Speech API 한국어·영어 읽어주기(속도 2단계, 음성 없는 기기 안내)","누적 암송 현황 — 외운 구절 수/전체·진행률 바·누적 암송 횟수·연속 암송일·오늘 암송","예배 구분 필터 — 모든 예배·수요·목요·금요·토요·주일, 예배별 구절 수 표시(390px에서 2줄로 모두 보임)","빈칸 연습 1~3단계 — 25% / 50% / 85% 가림, 3단계는 첫 글자·초성 힌트, 빈칸 탭으로 공개","타이핑 연습 — 절 단위 따라치기, 본문 보기/첫 글자/가리기, 글자별 즉시 정오 피드백, 다 맞히면 다음 절","테스트 — 직접 타이핑·빈칸 채우기·문장 배열 선택, 정답률·절별 점수·틀린 부분 표시 후 암송 완료 기록","암송 기록 — 구절별 횟수·최근 암송일·연속 암송일·이번 주 기록·최근 테스트 점수","verses.json 커밋만으로 새 구절 자동 반영 + 앱에서 직접 추가·수정·삭제(localStorage 병합)","설치형 PWA — 오프라인으로 열기, 홈 화면 추가"],"ver":"v1.3","date":"2026-12-10","url":"./recite/","glyph":"📖","hue":2205403111,"kw":"교육 암송 성경 PWA GitHub Pages","order":0,"sortOrder":0,"pinBottom":true,"group":"교회","free":true},{"id":"room","name":"교회 실 예약","sub":"세종월드교회 두 성전(세종 성전 · 대전 자성성전) 실시간 공간 예약","desc":"세종월드교회의 두 성전(세종 성전 · 대전 자성성전) 모임 공간을 층별로 보고 원하는 시간에 예약을 신청하는 웹앱입니다. 성도는 06:00–23:30 타임라인에서 승인된 예약(실선)과 요청중(빗금)을 한눈에 보고 빈 시간을 골라 요청하고, 관리자는 PIN으로 들어가 대기 요청을 승인하거나 사유와 함께 거절합니다. 요청·승인·거절이 Firestore 실시간 리스너로 새로고침 없이 양쪽 화면에 바로 반영됩니다.","cat":"webapp","kind":"WEB APP","tags":["Firebase","Firestore","실시간","Vanilla JS"],"stack":["HTML5","CSS3","Vanilla JS","Firebase Firestore"],"feats":["세종월드교회 한 교회의 두 성전 — 세종 성전 11개 실(4F·3F·2F·1F)과 대전 자성성전 6개 실을 층별로 정리, 상단에서 성전 전환","06:00–23:30 타임라인 — 승인 실선 · 요청중 빗금 · 현재 시각 선, 7일 날짜 스트립","빈 시간 칩과 시간 선택 바텀시트, 겹치는 시간은 후보에서 미리 막아 중복 예약 방지","회원가입·로그인과 나이로 기수·부서 자동 계산(기수 = 40 − 나이, 37세 이상은 나이 표시)","관리자 PIN으로 승인 · 사유 있는 거절 · 승인 취소, 성전·상태 필터","요청·승인·거절이 onSnapshot으로 새로고침 없이 반영, 모바일 100dvh 앱 셸"],"ver":"","date":"2026-12-03","url":"https://sejong-room.joripspace.run/","glyph":"🏛","hue":4277294957,"kw":"생활·주문 JoripSpace + Firebase","order":8,"sortOrder":8,"pinBottom":true,"group":"교회","free":true,"noEmbed":true},{"id":"cafe","name":"세종월드교회 카페 (Sejong World Cafe)","sub":"폰 미리주문 · 태블릿 키오스크 · 사장님 관리 3화면 카페 주문 시스템","desc":"세종월드교회 카페의 실제 메뉴판 32종을 그대로 옮겨 만든 주문 시스템입니다. 손님은 폰에서 이름과 기수를 등록하면 14기 이상·만 37세 미만은 대학부, 13기 이하나 만 37세 이상(장년·권사·집사)은 청년처 가격이 자동 적용되고, 미리 주문이나 현장 주문으로 음료를 담아 요청 메시지를 남길 수 있습니다. 매장 카운터 태블릿에는 큰 터치 타겟의 키오스크 화면이 따로 떠서 줄 서서 10초 안에 주문하고, 결제 단말기가 없어 계좌이체·현장 현금으로 받습니다. 사장님 화면은 PIN으로 들어가 미입금·대기, 제조완료, 입금완료 주문을 건수와 함께 보고 원탭으로 제조 완료 알림·미입금 독촉·입금 확인을 처리합니다. 화면 세 개가 같은 Firestore를 실시간으로 구독해서 손님 화면에 알림이 즉시 뜹니다.","cat":"webapp","kind":"WEB APP","tags":["Firebase","Firestore","실시간","Vanilla JS"],"stack":["HTML5","CSS3","Vanilla JS","Firebase Firestore"],"feats":["손님 폰 앱 — 이름·기수 등록으로 청년처/대학부 가격 자동 분기(14기 이상+만 37세 미만=대학부)","미리 주문·현장 주문 선택과 요청 메시지, 계좌이체·현장 현금 결제 안내","제조 완료·미입금 요청을 Firestore 리스너로 배너·진동·브라우저 알림으로 즉시 수신","주문 상태 3단계 스텝바(접수 → 제조 완료 → 입금 확인)와 원탭 계좌번호 복사","카운터 태블릿 키오스크 — 큰 터치 타겟 그리드, 실시간 합계, 주문번호가 크게 뜨는 완료 화면과 자동 리셋 카운트다운","사장님 모드(PIN) — 미입금·대기/제조완료/입금완료 건수 필터와 원탭 제조완료 알림·미입금 독촉·입금 확인","메뉴 추가·청년/대학 가격 수정·품절 토글 실시간 반영, 메뉴판 사진 기준 32종 자동 시드"],"ver":"","date":"2026-12-03","url":"./cafe/","glyph":"☕","hue":3529666369,"kw":"생활·주문 GitHub Pages + Firebase","order":9,"sortOrder":9,"pinBottom":true,"group":"교회","free":true},{"id":"sermon","name":"QT & Life · Multi Note","sub":"유튜브·오디오와 큐티를 함께 보는 멀티노트","desc":"영상 또는 음성 파일, 텍스트 스크립트, QT 노트를 같은 화면에 배치해 함께 기록하는 프로젝트입니다.","cat":"webapp","kind":"WEB APP","tags":["Spring Boot","Flutter","Dart","Firebase"],"stack":["Spring Boot","Flutter","Dart","Firebase"],"feats":["유튜브 영상·음성 파일과 노트 분할 화면","자막/스크립트 확인 및 메모 연계","자동 음성인식은 실제 환경·API 설정에 따라 지원 여부가 다를 수 있음"],"ver":"","date":"2026-12-03","url":"https://qt-life-sermon-20261109.web.app/","glyph":"Q/L","hue":2328886675,"kw":"라이프 Firebase Hosting","order":10,"sortOrder":10,"pinBottom":true,"group":"교회","free":true},{"id":"qt","name":"세종월드교회 로컬큐티노트","sub":"기기 저장 큐티·설교 스크립트 · JSON 백업 · PDF/Word/이미지 공유","desc":"성경 본문과 느낀 점, 적용, 기도를 정리하고 발표문과 실천을 연결하는 기록 앱입니다.","cat":"webapp","kind":"WEB APP","tags":["HTML","CSS","JavaScript","JSON"],"stack":["HTML5","CSS3","JavaScript","IndexedDB","JSON 백업"],"feats":["QT 기록·수정·검색과 발표문 작성","암송 학습 및 실천 관리 연계","기록 백업·복원 및 공유"],"ver":"","date":"2026-12-03","url":"https://tarrypotter.github.io/QT/","glyph":"QT.","hue":3898090420,"kw":"라이프 QT 큐티 설교 GitHub Pages","order":11,"sortOrder":11,"pinBottom":true,"group":"교회","free":true},{"id":"bma","name":"말씀하루 · 60구절","sub":"암송과 테스트를 위한 60구절 학습 앱","desc":"말씀 암송과 문제 풀이를 중심으로 반복 학습할 수 있도록 구성한 성경암송 앱입니다.","cat":"webapp","kind":"WEB APP","tags":["HTML5","CSS3","JavaScript","Bootstrap 5","JSON"],"stack":["HTML5","CSS3","JavaScript","JSON","Bootstrap 5"],"feats":["60구절 말씀 암송 학습","빈칸 채우기 등 다양한 시험 방식 구상","구절 범위와 테스트 옵션 설정"],"ver":"","date":"2026-12-03","url":"https://tarrypotter.github.io/BMA/","glyph":"✦","hue":2337964617,"kw":"교육 GitHub Pages","order":12,"sortOrder":12,"pinBottom":true,"free":true},{"id":"albajangbu","name":"알바장부 (BAZE)","sub":"BAZE로 다시 만든 알바로그 — 투잡 월급 미리 계산 · 출퇴근 도장 · 퇴사 처리","desc":"BAZE로 다시 만든 알바로그입니다. 홈에서는 알바별 출근·퇴근 도장을 찍어 근무 타이머를 돌리고, 이번 달 예상 실수령 합계와 다가오는 월급날 D-day를 봅니다. 근무기록은 달력에 알바 색 점으로 찍히고, 고른 날의 기록을 넣고 고치고 지울 수 있으며 같은 시간으로 여러 날을 한 번에 넣을 수도 있습니다. 아직 오지 않은 근무는 예정으로 잡혀 예상 금액에 들어가고, 실제 퇴근 도장을 찍으면 그날 예정 기록을 대신합니다. 급여는 월·알바별로 기본급과 주휴수당(주별 보기), 야간·연장 가산, 공제, 실수령, 지급일을 계산합니다. 알바 설정에서 시급·주휴 여부·공제(없음, 3.3%, 4대보험, 고용보험만)·휴게(법정 자동, 고정 분, 없음)·야간·연장 1.5배·정산 시작일·월급날(같은 달 또는 다음 달 N일)을 정합니다. 그만둔 알바는 삭제 대신 퇴사 처리를 해서 근무기록과 급여 내역을 남기고 퇴사일 뒤 근무만 지우며, 퇴사 취소도 됩니다. 계산에는 2026년 최저시급 10,320원과 4대보험 근로자 부담 요율을 쓰고 소득세는 빼지 않습니다. 기록은 서버로 보내지 않고 이 브라우저 localStorage에만 저장하며 백업 파일을 받고 불러올 수 있습니다. Bootstrap 5와 Pretendard로 만든 단일 index.html을 BAZE로 Cloudflare Workers에 올렸습니다.","cat":"webapp","kind":"WEB APP","tags":["단일 index.html","Bootstrap 5","localStorage","PWA","BAZE"],"stack":["HTML5","CSS3","Vanilla JS","Bootstrap 5","localStorage","Cloudflare Workers","BAZE"],"feats":["홈 — 알바별 출근·퇴근 도장과 근무 타이머, 이번 달 예상 실수령 합계, 다가오는 월급날 D-day","근무기록 — 달력에 알바별 색 점, 하루 기록 추가·수정·삭제, 같은 시간으로 여러 날 한 번에 넣기","예정 근무는 예상 금액에 들어가고 실제 퇴근 도장이 그날 예정 기록을 대신","급여 — 월·알바별 기본급, 주휴수당(주별 보기), 야간·연장 가산, 공제, 실수령, 지급일","알바 설정 — 시급·주휴 여부·공제(3.3%/4대보험/고용보험만)·휴게·야간·연장 1.5배·정산 시작일·월급날","퇴사 처리 — 기록과 급여는 남기고 퇴사일 뒤 근무만 정리, 퇴사 취소 가능","localStorage 저장과 백업 파일 받기/불러오기, 예시 데이터 지우기"],"ver":"","date":"2026-12-03","url":"https://albajangbu.albajangbu-xh16.workers.dev/","glyph":"AJ","hue":1617152283,"kw":"업무·시뮬 Cloudflare Workers (BAZE)","order":13,"sortOrder":13},{"id":"medical","name":"Medical Archive","sub":"질병 정보와 연구 노트 라이브러리","desc":"278종 질병 정보와 PubMed 연구 자료를 체계적으로 탐색하고, 개인 연구 노트를 마크다운으로 기록하는 전문 의료 아카이브 웹앱입니다.","cat":"webapp","kind":"WEB APP","tags":["Vanilla JS","IndexedDB","Markdown","SPA"],"stack":["HTML5","CSS3","Vanilla JS","LocalStorage"],"feats":["278종 내장 질병 백과 및 PubMed 의학 연구 논문 연동","분야별 카테고리 필터링과 실시간 고속 통합 검색","연구 노트 작성·마크다운 서식·서지 인용 복사 기능","단일 HTML 로컬 퍼스트 아키텍처 및 JSON 백업·복원"],"ver":"","date":"2026-12-03","url":"./medical-archive/","glyph":"MED","hue":2092815593,"kw":"라이프 GitHub Pages","order":14,"sortOrder":14},{"id":"nexus","name":"NEXUS","sub":"가상 기업용 통합 업무관리 시스템","desc":"프로젝트, 업무, 승인, 마일스톤, 성과 분석을 연결하는 로컬 업무관리 플랫폼입니다.","cat":"webapp","kind":"WEB APP","tags":["HTML","CSS","JavaScript","JSON"],"stack":["HTML5","CSS3","JavaScript","로컬 저장","JSON 백업"],"feats":["프로젝트·업무·승인대기 관리","직원별 진행률과 간트 차트","마일스톤, 위험 조치 및 분석 화면"],"ver":"","date":"2026-12-03","url":"https://tarrypotter.github.io/NEXUS/","glyph":"NEXUS","hue":2919620422,"kw":"업무·시뮬 GitHub Pages","order":15,"sortOrder":15},{"id":"serviq","name":"SERVIQ","sub":"POS 운영 흐름을 체험하는 시뮬레이터","desc":"매장 운영과 주문 처리 경험을 인터랙티브 웹앱으로 모델링한 POS 시뮬레이션입니다.","cat":"webapp","kind":"WEB APP","tags":["HTML5","CSS3","JavaScript","Bootstrap 5","JSON"],"stack":["HTML5","CSS3","JavaScript","JSON","Bootstrap 5","단일 index.html"],"feats":["POS 시뮬레이션 중심의 설계","iPhone Code · Koder 앱 테스트를 염두에 둔 단일 HTML","HTML5 · CSS3 · JavaScript · JSON · Bootstrap 5 기반"],"ver":"","date":"2026-12-03","url":"https://tarrypotter.github.io/SERVIQ/","glyph":"S/Q","hue":4256171199,"kw":"업무·시뮬 GitHub Pages","order":16,"sortOrder":16},{"id":"wms","name":"WMS Simulator","sub":"물류센터의 업무 흐름을 체험하는 시스템","desc":"물류센터 운영 시나리오를 웹에서 시뮬레이션하도록 만든 Flutter 기반 프로젝트입니다.","cat":"webapp","kind":"WEB APP","tags":["Flutter Web","Dart","Firebase"],"stack":["Flutter Web","Dart","Firebase"],"feats":["물류센터 운영 시뮬레이션","Flutter Web 기반 웹앱","Firebase를 활용한 배포·서비스 구성"],"ver":"","date":"2026-12-03","url":"https://wms-program.web.app","glyph":"WMS","hue":3731971401,"kw":"업무·시뮬 Firebase Hosting","order":17,"sortOrder":17},{"id":"devportal","name":"DevPortal OS","sub":"URL과 ZIP을 앱처럼 관리하는 가상 OS","desc":"웹 주소와 ZIP으로 구성된 웹 프로그램을 설치하고, 실행하고, 관리하는 OS 스타일 앱 허브입니다.","cat":"webapp","kind":"WEB APP","tags":["HTML","CSS","JavaScript","IndexedDB"],"stack":["HTML5","CSS3","JavaScript","JSZip","IndexedDB","localStorage","Cache Storage","Service Worker","Firebase SDK"],"feats":["URL 및 ZIP 기반 웹앱 등록·실행","가상 OS 형태의 앱 관리 화면","브라우저 저장소와 오프라인 리소스 활용"],"ver":"","date":"2026-12-03","url":"https://devportal-os.web.app/","glyph":"◈","hue":2172453118,"kw":"도구 Firebase Hosting","order":18,"sortOrder":18},{"id":"sports","name":"Courtside Sports","sub":"Firebase 웹앱 · 유료 스포츠 API 미확보로 현재 중단","desc":"Firebase로 만든 스포츠 웹앱입니다. 쓸 수 있는 유료 스포츠 API를 구하지 못해 지금은 중단해 두었습니다.","cat":"webapp","kind":"WEB APP","tags":["Firebase","Web App","중단"],"stack":["Firebase Hosting","Vanilla JS"],"feats":["무료 스포츠 데이터 API 연결 테스트","스포츠 정보 연동 범위 실험","Flutter와 Firebase 기반 스포츠 웹앱"],"ver":"","date":"2026-12-03","url":"https://courtside-sports-20261027.web.app/","glyph":"CS.","hue":142906867,"kw":"스포츠 Firebase 웹앱 중단","order":19,"sortOrder":19,"status":"중단"},{"id":"gag","name":"킹받는 연구소 (Gag Hub)","sub":"눌러도 열받는 인터랙티브 개그 100종 · 설치형 PWA","desc":"상식 밖의 UX와 장난스러운 인터랙션으로 구성한 실험형 개그 앱입니다. 100가지 개그를 고르고 직접 눌러 보는 방식이고, 서버 없이 브라우저에서만 돌아갑니다. 홈 화면에 추가하면 오프라인에서도 열립니다.","cat":"game","kind":"GAME","tags":["Vanilla JS","PWA","개그","LocalStorage"],"stack":["HTML5","CSS3","JavaScript"],"feats":["개그 100종 · 전체 메뉴에서 한눈에 고르기","검색·카테고리 필터","설치형 PWA · 오프라인 재방문"],"ver":"","date":"2026-12-03","url":"https://tarrypotter.github.io/Gag-Hub/","glyph":"ಠ_ಠ","hue":2784602340,"kw":"게임·실험 GitHub Pages","order":20,"sortOrder":20},{"id":"soccer","name":"Football Simulator","sub":"선수와 팀을 육성하는 축구 시뮬레이션","desc":"선수 등급, 강화와 훈련, 랭킹, 대회 진행을 포함하는 축구 육성 게임 프로젝트입니다.","cat":"game","kind":"GAME","tags":["Flutter","Dart","Firebase"],"stack":["Flutter","Dart","Firebase"],"feats":["선수 획득, 강화·진화·훈련","랭킹전 및 챔피언스 리그 시뮬레이션 구상","Flutter + Firebase 기반 프로젝트 (사용자 제공 정보)"],"ver":"","date":"2026-12-03","url":"https://soccerapp-f988b.web.app","glyph":"⚽","hue":3661904394,"kw":"게임·실험 Firebase Hosting","order":21,"sortOrder":21},{"id":"orbitone","name":"ORBIT ONE","sub":"습관·목표·집중 · 캘린더·메모·타이머 · 월 가계부 · 더치페이 · 수면 주기 5개 앱 통합","desc":"ORBIT, 포켓데이 PLUS, 월간 가계부 PLUS, SPLITPAY, SLEEPWAVE 다섯 앱을 한 앱으로 합쳤습니다. 위 탭에서 오빗(습관·목표·집중·주간 리포트), 포켓(캘린더·메모·일정·타이머·인사이트), 가계부(예산·고정지출·소비·월말 추정), 더치페이(최소 송금 정산), 수면(수면 주기 역산·파워냅)을 오갑니다. 저장은 하나의 기록으로 합쳐지고 JSON 백업 한 파일에 다섯 영역이 모두 담깁니다. 설치형 PWA라 홈 화면에 추가해 오프라인에서도 씁니다.","cat":"webapp","kind":"WEB APP","tags":["Vanilla JS","PWA","LocalStorage","통합 앱"],"stack":["HTML5","CSS3","Vanilla JS","Service Worker","LocalStorage"],"feats":["오빗 — 습관 체크, 목표 카운터, 집중 타이머, 주간 리포트","포켓 — 캘린더, 메모, 일정, 타이머, 인사이트","가계부 — 월 예산, 고정지출, 소비 기록, 월말 추정","더치페이 — 참가자·비용 입력, 가장 적은 송금으로 정산","수면 — 수면 주기 역산, 기상 시각 계산, 파워냅 권장","기존 다섯 앱의 기록을 첫 실행 때 합쳐 들여오기, JSON 백업·불러오기"],"ver":"v1.0","date":"2026-12-07","url":"https://tarrypotter.github.io/orbit/","glyph":"ORB","hue":3430846994,"kw":"습관 가계부 더치페이 수면 PWA 생산성","order":22,"sortOrder":22},{"id":"typearena","name":"TYPE ARENA","sub":"TYPE RACER · TYPE TAXI · TYPE DEFENSE 세 타이핑 게임 통합 · 모드별 최고 기록","desc":"타이핑 게임 세 개를 한 앱에 모았습니다. 레이스(문장팩·콤보·CPM 게이지·라이벌 고스트), 택시(연속 미션·급행 보너스·피버 타임), 디펜스(웨이브·보스 단어·특수 아이템)를 위 탭에서 골라 플레이합니다. 모드와 난이도별 최고 기록은 한 파일(typearena.v1)에 모여 앱 안에서 한눈에 보입니다. 설치형 PWA라 홈 화면에 추가해 오프라인에서도 플레이됩니다.","cat":"game","kind":"GAME","tags":["Vanilla JS","PWA","타이핑 게임","LocalStorage"],"stack":["HTML5","CSS3","Vanilla JS","Service Worker","LocalStorage"],"feats":["레이스 — 문장팩, 콤보·CPM 게이지, 라이벌 고스트 대결, 초급/중급/하드","택시 — 연속 미션, 급행 보너스, 피버 타임 운행","디펜스 — 웨이브, 보스 단어, 특수 아이템 단어 방어전","모드·난이도별 최고 기록을 한 저장소에 모아 표시","설치형 PWA · 오프라인 플레이"],"ver":"v1.0","date":"2026-12-07","url":"https://tarrypotter.github.io/type-arena/","glyph":"TYP","hue":1248929801,"kw":"타이핑 게임 레이스 택시 디펜스 PWA","order":23,"sortOrder":23}]};
const FALLBACK_ITEMS = FALLBACK_CATALOG.items;
/* FALLBACK-CATALOG:END */

const app = {
  items: [], byId: new Map(), cat: 'all', q: '', sort: 0, view: 'grid',
  hits: [], pinned: new Set(), ms: 0, engine: false, ready: false, loadError: false,
  /* catalog.json을 못 받았을 때도 화면이 비지 않도록 내장 목록을 먼저 쓰고, 받은 목록으로 갈아끼운다 */
  source: 'none', catalogError: null, wasmError: null, retrying: false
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
    list.push({ id: it.id, s: score, date: it.date || '', name: it.name, pin: !!it.pin });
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

/* 하단 고정 앱은 어떤 정렬에서도 맨 아래 — 엔진(wasm)과 JS 검색 어느 쪽이 답해도
   같은 순서가 되도록 여기서 한 번 더 보정한다. wasm 바이너리의 pin 플래그가
   카탈로그와 어긋난 채로 남아 있어도 화면은 카탈로그를 따른다. */
function pinSort(res) {
  if (!res || !Array.isArray(res.hits) || res.hits.length < 2) return res;
  if (!app.pinned || !app.pinned.size) return res;
  const order = new Map(app.items.map((it, i) => [it.id, i]));
  const rest = [], tail = [];
  for (const h of res.hits) (app.pinned.has(h.id) ? tail : rest).push(h);
  if (!tail.length || !rest.length) return res;
  tail.sort((a, b) => (order.has(a.id) ? order.get(a.id) : 999) - (order.has(b.id) ? order.get(b.id) : 999));
  res.hits = rest.concat(tail);
  return res;
}
function search(q, sort) {
  if (app.engine) {
    try { return pinSort(engine.search(q, sort)); } catch (e) { app.engine = false; }
  }
  return pinSort(jsSearch(q, sort));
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
const COST = { export: 10 };   /* 코인은 ① 홈 화면에 추가 해금 ② 백업 내보내기에만 */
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
/* 오늘의 추천 앱 후보 — 하단 고정(교회·말씀) 앱은 추천으로 강요하지 않는다.
   직접 열거나 즐겨찾기하는 참여는 noteOpen 쪽 카운트라 그대로 들어간다. */
const PICK_EXCLUDE = new Set(['room', 'cafe', 'sermon', 'qt', 'bma']);
function pickPool() {
  const all = app.items.length ? app.items : FALLBACK_ITEMS;
  return (all || []).filter((it) => it && !it.pinBottom && !PICK_EXCLUDE.has(it.id));
}
function todayPick() {
  /* 카탈로그가 비어 있어도 추천 칸이 사라지지 않게 내장 목록으로 계산한다 */
  const pool = pickPool();
  if (!pool.length) return '';
  let h = 0; const key = kstDay();
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 100003;
  return pool[h % pool.length].id;
}
function pickItem(id) {
  if (!id) return null;
  return app.byId.get(id) || (FALLBACK_ITEMS || []).find((x) => x.id === id) || null;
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
        const bal = num(S.coins);
        try {
          const res = await AC.api.runTransaction(AC.db, async (tx) => {
            const ref = AC.api.doc(AC.db, 'hub_profiles', u.uid);
            const s = await tx.get(ref);
            if (s.exists()) return { doc: s.data(), created: false };
            const doc = {
              nickname: (u.displayName || (u.email || 'twhub').split('@')[0] || 'twhub').slice(0, 16),
              emoji: '🙂', bio: '', xp: 0, xpWeek: 0, weekKey: kstWeekKey(),
              weekApps: [], weekLab: 0, weekRank: 0, weekClaimed: {}, streak: 0, lastDay: '',
              coins: bal, owned: Array.isArray(S.owned) ? S.owned.slice() : [],
              favs: [], recent: [], email: u.email || '', userCode: ensureUserCode(),
              createdAt: AC.api.serverTimestamp(), updatedAt: AC.api.serverTimestamp()
            };
            tx.set(ref, doc);
            return { doc, created: true };
          });
          p = res.doc;
          if (res.created) { S.coins = bal; save(); }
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
          coins: Math.max(0, num(S.coins)),
          owned: Array.isArray(S.owned) ? S.owned.slice() : [],
          favs: [], recent: [], createdAt: AC.api.serverTimestamp(), updatedAt: AC.api.serverTimestamp(),
          email: u.email || '', userCode: ensureUserCode()
        };
        S.coins = p.coins; save();
        await AC.api.setDoc(profileRef(), p);
        p = await AC.api.getDoc(profileRef()).then((s) => s.data());
      }
    }
    AC.profile = p;
    /* 식별 코드 — 계정에 있으면 기기 코드를 계정 것으로 맞추고, 없으면 이 기기 코드를 계정에 붙인다 */
    if (codeOk(p.userCode)) {
      adoptUserCode(p.userCode);
    } else {
      const code = ensureUserCode();
      p.userCode = code;
      try { await AC.api.setDoc(profileRef(), { userCode: code }, { merge: true }); } catch (e) { console.warn('userCode save failed', e); }
    }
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
  const code = ensureUserCode();
  const cred = await AC.api.createUserWithEmailAndPassword(AC.auth, email.trim(), pw);
  const u = cred.user;
  await AC.api.setDoc(AC.api.doc(AC.db, 'hub_profiles', u.uid), {
    nickname: nick, emoji: emoji || '🙂', bio: '', xp: 0, xpWeek: 0, weekKey: kstWeekKey(),
    weekApps: [], weekLab: 0, weekRank: 0, weekClaimed: {}, streak: 0, lastDay: '',
    coins: coinsNow, owned: Array.isArray(S.owned) ? S.owned.slice() : [],
    favs: [], recent: [], email: u.email || '', userCode: code, createdAt: AC.api.serverTimestamp(), updatedAt: AC.api.serverTimestamp()
  }, { merge: true });
  S.coins = coinsNow; save();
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
    /* 식별 코드는 계정 것이 있으면 그것, 없으면 이 기기 코드를 계정에 연동 */
    const localCode = ensureUserCode();
    const mergedCode = codeOk(p.userCode) ? p.userCode : localCode;
    rememberCode(mergedCode);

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
      favs: mergedFavs, recent: mergedRecent, coins: mergedCoins, owned: mergedOwned, userCode: mergedCode, updatedAt: AC.api.serverTimestamp()
    }, { merge: true });
    await batch.commit();

    AC.profile = Object.assign({}, p, { xp: mergedXp, xpWeek: mergedWeek, weekKey: wk, streak: mergedStreak, lastDay, favs: mergedFavs, recent: mergedRecent, coins: mergedCoins, owned: mergedOwned, userCode: mergedCode });
    S.coins = mergedCoins; S.owned = mergedOwned; S.signupPaid = false;
    adoptUserCode(mergedCode);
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
  { art: '🧩', title: '여기는 TW HUB', body: '직접 쓰려고 만든 웹앱과 게임 24개를 한곳에 모았습니다. 전부 브라우저에서 바로 열립니다.' },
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
    '<div><b>코인</b><span>퀘스트·출석 보상으로 모읍니다. 코인은 <b>앱 해금(홈 화면에 추가·링크 복사·새 탭 열기)</b>과 <b>백업 파일 받기</b>에만 씁니다. 회원가입·로그인·앱 열기·백업 불러오기는 무료이고, 교회·말씀 앱(목록 하단 고정 6개)은 해금까지 무료입니다.</span></div>' +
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
    '<button type="button" class="recent-chip" data-open-app="' + it.id + '"><s>' + esc(it.glyph || '•') + '</s><b>' + esc(it.name) + '</b></button>'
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
    '<button type="button" class="p-row" data-open-app="' + it.id + '">' +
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
      paintEngineLine();
      paintCatalogState();
      return;
    }
    empty.hidden = true; $('#grid').hidden = false;
    $('#grid').innerHTML = skeletonCards(8);
    $('#count').textContent = '불러오는 중';
    paintCatalogState();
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
  paintEngineLine(res.ms);
  paintCatalogState();
  $('#pills').innerHTML = pillsHTML();
  movePill();
}
function fmtMs(ms) {
  if (!ms && ms !== 0) return '—';
  if (ms < 0.01) return '<0.01ms';
  if (ms < 1) return ms.toFixed(2) + 'ms';
  return ms.toFixed(1) + 'ms';
}
/* 화면 상단의 목록 상태 배지 — 왜 목록이 내장본인지 보이게 한다 */
function catalogErrorText(err) {
  if (!err) return '';
  const bits = [];
  if (err.code) bits.push(err.code);
  if (err.url) bits.push(err.url);
  if (err.status) bits.push('HTTP ' + err.status);
  if (err.ms || err.ms === 0) bits.push(Math.round(err.ms) + 'ms');
  if (err.message && String(err.message).indexOf(String(err.code)) < 0) bits.push(String(err.message).slice(0, 120));
  return bits.join(' · ');
}
function paintCatalogState() {
  const el = $('#catalogState');
  if (!el) return;
  const err = app.catalogError;
  if (!err) {
    el.hidden = true; el.innerHTML = ''; el.removeAttribute('title'); el.removeAttribute('data-state');
    return;
  }
  const label = app.source === 'live' ? '목록 갱신 실패' : '오프라인 목록';
  el.hidden = false;
  el.dataset.state = app.source === 'live' ? 'stale' : 'offline';
  el.innerHTML = '<i></i><span>' + esc(label) + '</span>' +
    '<button type="button" data-reload="retry"' + (app.retrying ? ' disabled' : '') + '>' + (app.retrying ? '불러오는 중' : '다시 불러오기') + '</button>';
  el.title = '앱 목록을 서버에서 받지 못했습니다 · ' + catalogErrorText(err) +
    (err.attempts ? ' · 시도 ' + err.attempts + '회' : '') + ' · 지금은 기기에 내장된 목록으로 보여줍니다';
}
function engineLabelHTML(ms) {
  return '<span class="e-dot"></span>' + (app.engine ? 'Rust WASM' : 'JS 검색') + ' <b>' + fmtMs(ms) + '</b>';
}
function paintEngineLine(ms) {
  const el = $('#engineLine');
  if (!el) return;
  el.className = 'engine' + (app.engine ? '' : ' is-js');
  el.innerHTML = app.ready ? engineLabelHTML(ms) : '<span class="e-dot"></span>' + (app.engine ? 'Rust WASM' : 'JS 검색') + ' <b>—</b>';
  if (app.wasmError) el.title = 'WASM 검색 엔진을 쓰지 못해 JS 검색으로 동작합니다 · ' + catalogErrorText(app.wasmError);
  else el.removeAttribute('title');
}

/* ---------------------------------------------------------------- detail */
function openDetail(id) {
  const it = app.byId.get(id);
  if (!it) return;
  const fav = S.favs.includes(id);
  const unlocked = isUnlocked(id);
  const price = priceOf(id);
  const inPage = String(it.url).startsWith('#');   /* 허브 안 페이지(#)만 새 탭·복사 대상에서 뺀다 */
  const next = app.items.filter((x) => x.cat === it.cat && x.id !== it.id).slice(0, 3);
  $('#drawerScroll').innerHTML =
    '<div class="d-hero" style="--h:' + (it.hue % 360) + '">' +
    '<button type="button" class="d-close" data-close-drawer aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
    '<div class="d-glyph">' + esc(it.glyph) + '</div><div class="d-kind">' + esc(it.kind) + (it.ver ? ' · ' + esc(it.ver) : '') + (it.status ? ' · ' + esc(it.status) : '') + '</div></div>' +
    '<h2 class="d-title" id="drawerTitle">' + esc(it.name) + '</h2><p class="d-sub">' + esc(it.sub) + '</p>' +
    '<div class="d-meta"><span class="accent">' + (CAT_LABEL[it.cat] || '') + '</span>' + (it.date ? '<span>' + esc(String(it.date).replace(/-/g, '.')) + ' 업데이트</span>' : '') + '</div>' +
    '<div class="d-actions"><a class="act primary" href="#/open/' + encodeURIComponent(it.id) + '" data-launch="' + it.id + '">열기 <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg></a>' +
    '<button type="button" class="act' + (unlocked ? ' is-on' : '') + '" data-unlock="' + it.id + '">' + (unlocked ? (price === 0 ? '홈 화면에 추가 · 무료' : '홈 화면에 추가 · 해금됨') : (price === 0 ? '무료 · 바로 설치 안내' : '🔒 홈 화면에 추가 · 🪙' + price)) + '</button>' +
    '<button type="button" class="act' + (fav ? ' is-on' : '') + '" data-fav="' + it.id + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-9a4.2 4.2 0 017-2.9A4.2 4.2 0 0119 11c0 4.6-7 9-7 9z"/></svg>' + (fav ? '저장됨' : '즐겨찾기') + '</button>' +
    (inPage ? '' : (unlocked
      ? '<button type="button" class="act" data-target-open="' + it.id + '">새 탭에서 열기</button>'
      : '<button type="button" class="act" data-locked-open="' + it.id + '">🔒 새 탭에서 열기 · 🪙' + price + '</button>')) +
    '<button type="button" class="act' + (unlocked ? '' : ' is-locked') + '" data-copy="' + it.id + '">' + (unlocked ? '링크 복사' : '🔒 링크 복사 · 🪙' + price) + '</button></div>' +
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
  if (!it) return;
  /* 앱을 해금해야 링크 복사·새 탭·URL이 열린다(목록 하단 고정 앱 6개는 무료 해금) */
  if (!isUnlocked(id)) { confirmUnlockSheet(id); return; }
  const url = String(it.url).startsWith('#') ? location.href.split('#')[0] : appURL(it, false, true);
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
  const vwUnlocked = isUnlocked(id);
  const vwPrice = priceOf(id);
  [[$('#vwNew'), 'vwNew'], [$('#vwFbOpen'), 'vwFbOpen']].forEach(([el]) => {
    if (!el) return;
    if (vwUnlocked) {
      el.removeAttribute('href');
      el.removeAttribute('target');
      el.textContent = '새 탭에서 열기';
      el.dataset.targetOpen = id;
      el.removeAttribute('data-locked-open');
      el.removeAttribute('aria-disabled');
    } else {
      el.removeAttribute('href');
      el.textContent = '🔒 새 탭에서 열기 · 🪙' + vwPrice;
      el.dataset.lockedOpen = id;
      el.setAttribute('aria-disabled', 'true');
    }
  });
  const fbNote = $('#vwFallback p:not(.vw-fb-mark)');
  if (fbNote) {
    fbNote.textContent = vwUnlocked
      ? '이 앱이 화면 안에 뜨는 걸 막고 있습니다. 새 탭에서 열면 그대로 쓸 수 있고, 돌아올 때는 탭을 닫으면 됩니다.'
      : '이 앱이 화면 안에 뜨는 걸 막고 있습니다. 코인으로 해금하면 새 탭에서 열 수 있어요.';
  }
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
  const pick = pickItem(todayPick());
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
      '<button type="button" class="q-claim ' + (q.today.rec ? 'done' : '') + '" data-open-app="' + pick.id + '">' + (q.today.rec ? '완료' : '열기') + '</button></div>' +
      '<p style="font-size:13px;font-weight:750;margin-top:8px">' + esc(pick.glyph) + ' ' + esc(pick.name) + '</p></div>' :
      '<div class="att-card att-pick"><div class="att-head"><div><b>오늘의 추천 앱</b><small>앱 목록을 불러오는 중</small></div>' +
      '<button type="button" class="q-claim off" disabled>준비 중</button></div>' +
      '<p class="att-pick-note">앱 목록을 받아오면 오늘의 추천 앱이 여기에 나옵니다. 칸은 그대로 두어요.</p></div>') +
    (app.catalogError ? '<p class="quest-note quest-cat-note" id="questCatalogNote">앱 목록을 서버에서 받지 못해 기기에 내장된 목록으로 보여주는 중입니다. <button type="button" class="inline-btn" data-reload="retry">다시 불러오기</button></p>' : '') +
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
  const canSignup = true;
  return '<div class="auth-card">' +
    '<div class="auth-seg"><button type="button" class="' + (login ? 'on' : '') + '" data-auth-mode="login">로그인</button>' +
    '<button type="button" class="' + (!login ? 'on' : '') + '" data-auth-mode="signup">회원가입</button></div>' +
    '<form id="authForm" novalidate>' +
    (login ? '' : '<div class="form-field"><label for="au-nick">닉네임</label><input id="au-nick" autocomplete="nickname" maxlength="16" placeholder="2~16자"><div class="hint">다른 사람과 겹치지 않게 정해 주세요.</div></div>' +
      '<div class="form-field"><label>아바타</label><div class="emoji-grid">' + EMOJIS.map((e) => '<button type="button" class="' + (meUI.emoji === e ? 'on' : '') + '" data-emoji="' + e + '">' + e + '</button>').join('') + '</div></div>') +
    '<div class="form-field"><label for="au-email">이메일</label><input id="au-email" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com"></div>' +
    '<div class="form-field"><label for="au-pw">비밀번호</label><input id="au-pw" type="password" autocomplete="' + (login ? 'current-password' : 'new-password') + '" placeholder="' + (login ? '비밀번호' : '6자 이상') + '"></div>' +
    '<div class="form-err" id="authErr">' + esc(meUI.err) + '</div>' +
    '<button type="submit" class="btn-wide primary" ' + (meUI.busy ? 'disabled' : '') + '>' + (login ? '로그인' : '계정 만들기') + '</button>' +
    '</form>' +
    '<button type="button" class="btn-wide plain" style="margin-top:8px" data-google>Google로 계속하기</button>' +
    (login ? '<div class="auth-alt"><button type="button" data-reset>비밀번호를 잊었나요?</button> · <button type="button" data-nav="home">가입 없이 체험</button></div>' : '<div class="auth-alt"><button type="button" data-nav="home">가입 없이 체험하기</button></div>') +
    '<p class="auth-note">로그인하지 않아도 허브의 모든 앱과 로컬 퀘스트를 쓸 수 있습니다. 계정을 만들면(XP·코인·해금 그대로) 이 기기의 기록을 그대로 가져올 수 있습니다.</p>' +
    '</div>';
}
function meCodeHTML(code, note) {
  const c = code || '';
  return '<div class="me-sec me-code"><h3>내 식별 코드</h3>' +
    '<div class="code-row"><b>' + (c ? '#' + esc(c) : '발급 중') + '</b>' +
    (c ? '<button type="button" class="btn-sm" data-copy-code="' + esc(c) + '">복사</button>' : '') + '</div>' +
    '<p class="price-note">' + note + '</p></div>';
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
    meCodeHTML(myUserCode(), '계정과 백업 파일에 같은 코드로 남습니다. 랭킹·공유할 때 이 코드를 쓰세요.') +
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
    meCodeHTML(userCodeOf(), '이 기기 기록에 따라붙는 코드입니다. 계정으로 가져가면 계정에도 같은 코드가 저장됩니다.') +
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
    ' 식별 코드 <b>#' + esc(backupCode() || '—') + '</b>도 같이 담겨 불러올 때 따라옵니다.' +
    '</p><div class="price-inline"><span>🪙 백업 파일 받기 <b>' + COST.export + '코인</b> · 불러오기는 <b>무료</b></span><span class="bal">보유 🪙 ' + fmt(myCoins()) + '</span></div>' +
    '<p class="price-note">해금한 앱 ' + backupScope().unlocked + '개의 기록만 담깁니다 · 미해금 앱 ' + backupScope().excluded + '개는 백업에서 빠집니다. 앱 안의 데이터는 각 앱 저장소에 있어 허브 백업에 포함되지 않습니다.</p>' +
    '<div class="sheet-actions">' +
    '<button type="button" class="btn-wide primary" data-sheet-act="backup-ask">백업 파일 받기 (🪙' + COST.export + ')</button>' +
    '<label class="btn-wide plain" for="backupFile" style="cursor:pointer">불러오기 (파일 선택 · 무료)</label>' +
    '<input id="backupFile" type="file" accept=".json,application/json" hidden>' +
    '<button type="button" class="btn-wide ghost" data-sheet-act="sheet-close">닫기</button></div>';
}
function priceTableHTML() {
  return '<div class="me-sec"><h3>코인 가격표</h3>' +
    '<div class="price-row"><span>앱 해금 <small>홈 화면에 추가 · 링크 복사 · 새 탭 열기</small></span><b>🪙 20~40 <small>기본 30</small></b></div>' +
    '<div class="price-row"><span>백업 파일 받기 <small>불러오기는 무료</small></span><b>🪙 ' + COST.export + '</b></div>' +
    '<div class="price-row"><span>교회·말씀 앱 6종 <small>카페 · 실 예약 · 멀티노트 · 로컬큐티노트 · 말씀하루 · 말씀 암송</small></span><b class="free">무료 해금</b></div>' +
    '<div class="price-row"><span>회원가입·로그인 <small>이메일·Google</small></span><b class="free">무료</b></div>' +
    '<div class="price-row"><span>앱 열어 보기</span><b class="free">무료</b></div>' +
    '<div class="price-row"><span>백업 파일 불러오기</span><b class="free">무료</b></div>' +
    '<p class="price-note">코인은 퀘스트와 출석 보상으로 모읍니다. 해금한 앱은 링크 복사·새 탭·홈 화면 추가가 모두 열리고, 백업에도 담깁니다.</p></div>';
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
let installPrompt = null;
function deviceInfo() {
  const ua = navigator.userAgent || '';
  const touchMac = /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1;
  const ios = /iPhone|iPad|iPod/i.test(ua) || touchMac;
  const android = /Android/i.test(ua);
  const inApp = /KakaoTalk|Instagram|FBAN|FBAV|FBIOS|FB_IAB|Line\/|NAVER|DaumApps|Daum\b|Twitter|Snapchat|Discord|musical_ly|BytedanceWebview|; wv\)/i.test(ua);
  let br = { key: 'other', label: '브라우저' };
  if (/KakaoTalk/i.test(ua)) br = { key: 'kakao', label: '카카오톡' };
  else if (/Instagram/i.test(ua)) br = { key: 'instagram', label: '인스타그램' };
  else if (/FBAN|FBAV|FB_IAB/i.test(ua)) br = { key: 'facebook', label: '페이스북' };
  else if (/Line\//i.test(ua)) br = { key: 'line', label: '라인' };
  else if (/NAVER\(|NAVER /i.test(ua)) br = { key: 'naver', label: '네이버 앱' };
  else if (/DaumApps|Daum\//i.test(ua)) br = { key: 'daum', label: '다음 앱' };
  else if (/CriOS/i.test(ua)) br = { key: 'chrome', label: 'Chrome' };
  else if (/EdgiOS|EdgA|Edg\//i.test(ua)) br = { key: 'edge', label: 'Edge' };
  else if (/FxiOS|Firefox/i.test(ua)) br = { key: 'firefox', label: 'Firefox' };
  else if (/SamsungBrowser/i.test(ua)) br = { key: 'samsung', label: '삼성 인터넷' };
  else if (/OPiOS|OPR\/|Opera/i.test(ua)) br = { key: 'opera', label: 'Opera' };
  else if (/Chrome\/|Chromium/i.test(ua)) br = { key: 'chrome', label: 'Chrome' };
  else if (/Safari\//i.test(ua)) br = { key: 'safari', label: 'Safari' };
  /* iOS는 Safari 엔진이면 다 Safari지만, 홈 화면 추가는 Safari 앱에서만 된다 */
  const safari = ios && br.key === 'safari';
  const standalone = (matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true || (matchMedia && matchMedia('(display-mode: fullscreen)').matches);
  return { ua, ios, android, inApp, browser: br.key, label: br.label, safari, standalone };
}
/* d.standalone은 ‘허브를 홈 화면 PWA로 열었다’는 뜻일 뿐, 이 앱을 설치했다는 뜻이 아니다.
   그래서 설치 안내는 언제나 ‘이 앱은 아직 홈 화면에 없다’를 전제로 쓴다. */
function installTips(d) {
  if (d.standalone) {
    if (d.ios) return ['‘Safari에서 열기’를 누릅니다', 'Safari의 공유(□↑) → ‘홈 화면에 추가’를 고릅니다', '이름을 확인하고 ‘추가’를 누릅니다'];
    if (d.android) return ['‘링크 복사’를 누릅니다', 'Chrome 주소창에 붙여넣어 엽니다', 'Chrome의 ⋮ → ‘홈 화면에 추가’ → ‘추가’'];
    return ['‘링크 복사’를 누릅니다', '브라우저 주소창에 붙여넣어 엽니다', '주소창 오른쪽 설치 아이콘 또는 메뉴의 ‘앱 설치’'];
  }
  if (d.ios) {
    if (d.safari) return ['아래 공유 버튼(□↑)을 누릅니다', '목록에서 ‘홈 화면에 추가’를 고릅니다', '이름을 확인하고 ‘추가’를 누릅니다'];
    return ['‘Safari에서 열기’를 누릅니다', 'Safari의 공유(□↑) → ‘홈 화면에 추가’를 고릅니다', '이름을 확인하고 ‘추가’를 누릅니다'];
  }
  if (d.android) {
    if (d.browser === 'chrome') return ['오른쪽 위 ⋮ 메뉴를 누릅니다', '‘앱 설치’ 또는 ‘홈 화면에 추가’를 고릅니다', '‘설치’를 누릅니다'];
    return ['‘링크 복사’를 눌러 주소를 복사합니다', 'Chrome 주소창에 붙여넣어 엽니다', 'Chrome의 ⋮ → ‘홈 화면에 추가’ → ‘추가’'];
  }
  return ['주소창 오른쪽의 설치 아이콘을 누릅니다', '‘설치’를 누릅니다', '설치가 안 보이면 메뉴의 ‘앱 설치’를 씁니다'];
}
function installStateLine(d) {
  if (d.standalone) {
    if (d.ios) return '홈 화면 앱 안에서는 Safari 공유 메뉴가 뜨지 않아요. ‘Safari에서 열기’로 Safari에서 연 뒤 공유(□↑) → ‘홈 화면에 추가’를 눌러 주세요.';
    if (d.android) return '허브 앱 안에서는 설치 메뉴가 뜨지 않아요. ‘링크 복사’로 주소를 복사해 Chrome에서 연 뒤 홈 화면에 추가해 주세요.';
    return '허브 앱 창에서는 설치 메뉴가 뜨지 않아요. ‘링크 복사’로 주소를 복사해 브라우저에서 연 뒤 설치해 주세요.';
  }
  if (d.ios) {
    if (d.safari) return '지금 Safari예요. 아래 순서대로 하면 홈 화면에 추가됩니다.';
    return '지금 ' + d.label + (d.inApp ? ' 안이에요' : '이에요') + '. 아이폰은 Safari에서만 홈 화면에 추가할 수 있어요. ‘Safari에서 열기’를 눌러 Safari에서 열어 주세요.';
  }
  if (d.android) {
    if (d.browser === 'chrome') return '지금 Chrome이에요. 아래 순서대로 하면 홈 화면에 추가됩니다.';
    return '지금 ' + d.label + '이에요. Chrome에서 열어야 설치 메뉴가 나옵니다. ‘링크 복사’로 주소를 복사해 주세요.';
  }
  return '지금 ' + d.label + '이에요. 주소창의 설치 아이콘으로 추가합니다.';
}
function setInstallStatus(text, tone) {
  const el = $('#installStatus');
  if (!el) return;
  el.hidden = !text;
  el.textContent = text || '';
  el.dataset.tone = tone || '';
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select(); ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) { return false; }
}
/* 식별 코드 원탭 복사 — 실패해도 코드를 토스트에 남겨 직접 적을 수 있게 한다 */
async function copyUserCode(code) {
  if (!codeOk(code)) { toast('식별 코드가 아직 없습니다'); return; }
  const ok = await copyText('#' + code);
  toast(ok ? '식별 코드 #' + code + ' 복사했습니다' : '복사가 막혔습니다 · #' + code + ' 를 직접 적어 주세요', ok ? '🔗' : '');
  const btn = document.querySelector('[data-copy-code="' + code + '"]');
  if (ok && btn) {
    const was = btn.textContent;
    btn.textContent = '복사됨';
    setTimeout(() => { btn.textContent = was; }, 1600);
  }
}
function jumpTo(href, url, onFail) {
  /* 1.5초 안에 화면을 떠나지 않으면 실패로 보고, 링크를 복사해 onFail(떠났는지, 복사됐는지)로 알린다. */
  let left = false;
  const mark = () => { left = true; };
  document.addEventListener('visibilitychange', mark, { once: true });
  window.addEventListener('pagehide', mark, { once: true });
  try { location.href = href; } catch (e) {}
  setTimeout(async () => {
    if (left || document.visibilityState === 'hidden') { onFail(true, false); return; }
    const ok = await copyText(url);
    onFail(false, ok);
  }, 1500);
}
function safariJump(url, onFail) {
  /* 홈 화면 PWA(standalone) 안에서는 window.open이 Safari 앱이 아니라 같은 웹뷰에 창을 띄운다.
     x-safari-<https 주소> 스킴만이 Safari 앱으로 넘긴다. */
  jumpTo('x-safari-' + url, url, onFail);
}
function openSafariFromInstall(url) {
  setInstallStatus('Safari로 여는 중…', 'busy');
  safariJump(url, (left, ok) => {
    if (left) { setInstallStatus('Safari로 넘어갑니다. Safari에서 공유(□↑) → ‘홈 화면에 추가’를 누르세요.', 'warn'); return; }
    setInstallStatus('자동으로 열리지 않았어요. ' + (ok
      ? '주소를 복사했으니 Safari 주소창에 붙여넣어 주세요.'
      : '아래 주소를 길게 눌러 복사한 뒤 Safari 주소창에 붙여넣어 주세요.'), 'warn');
    toast(ok ? '링크를 복사했어요 · Safari 주소창에 붙여넣어 주세요' : '아래 주소를 길게 눌러 복사해 주세요', ok ? '🔗' : '');
  });
}
function installSheetHTML(it) {
  const d = deviceInfo();
  const url = appURL(it, false, true);   /* ?from=tw-hub 유지 — 우리 앱이면 ✕로 허브 복귀 */
  const np = installPrompt;
  /* 시트에서 가장 먼저 보이는 버튼: iOS는 Safari로 넘기기, 그 밑에 링크 복사(클립보드) · 공유(Web Share) */
  let html = '<h2>' + esc(it.name) + ' · 홈 화면에 추가</h2>' +
    '<p class="sh-sub">' + esc(installStateLine(d)) + '</p>' +
    '<div class="inst-core">';
  if (d.ios) {
    html += '<button type="button" class="btn-wide primary" data-install-safari="' + esc(url) + '">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><circle cx="12" cy="12" r="8.4" stroke="currentColor" stroke-width="1.9"/><path d="M15.2 8.8l-1.9 4.5-4.5 1.9 1.9-4.5 4.5-1.9z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>' +
      'Safari에서 열기</button>';
  }
  html += '<button type="button" class="btn-wide plain" data-copy-url="' + esc(url) + '">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><rect x="9" y="9" width="11" height="11" rx="2.4" stroke="currentColor" stroke-width="1.9"/><path d="M15 6.5V5.4A1.4 1.4 0 0013.6 4H5.4A1.4 1.4 0 004 5.4v8.2A1.4 1.4 0 005.4 15h1.1" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>' +
    '링크 복사</button>' +
    '<button type="button" class="btn-wide share" data-share-app="' + it.id + '">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><path d="M12 15V4m0 0L8.4 7.6M12 4l3.6 3.6M5.5 13.2v5.1A1.7 1.7 0 007.2 20h9.6a1.7 1.7 0 001.7-1.7v-5.1" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
    '공유</button>' +
    '</div>' +
    '<p class="inst-status" id="installStatus" role="status" aria-live="polite" hidden></p>';
  /* 붙여넣기까지 막힌 경우의 마지막 수단: 길게 눌러 직접 선택하는 한 줄 주소 (잠긴 앱은 주소를 보여주지 않는다) */
  if (isUnlocked(it.id)) {
    html += '<div class="inst-url"><span class="inst-url-k">주소</span><span class="inst-url-v" tabindex="0" role="textbox" aria-readonly="true" aria-label="앱 주소, 길게 눌러 선택">' + esc(url) + '</span></div>';
  }
  html += '<ol class="install-steps">' + installTips(d).map((t) => '<li>' + esc(t) + '</li>').join('') + '</ol>' +
    '<div class="inst-actions">';
  /* Android·데스크톱: 브라우저가 설치 창을 직접 열어 줄 때만 */
  if (!d.ios && np && !d.standalone) {
    html += '<button type="button" class="btn-wide primary" data-install-fire>설치 창 열기</button>';
  }
  html += '<button type="button" class="btn-wide ghost" data-sheet-act="sheet-close">닫기</button>' +
    '</div>' +
    '<p class="auth-note">홈 화면에 추가해도 허브 계정·기록은 그대로 이어집니다. 허브 자체(24개가 모인 이 페이지)는 처음부터 해금되어 있습니다.</p>';
  return html;
}
function openInstallSheet(id) {
  const it = app.byId.get(id); if (!it) return;
  openSheet(installSheetHTML(it));
}
/* 공유 — navigator.share가 진짜 공유 창을 연다. 없거나 실패하면 링크를 대신 복사한다 */
async function shareFallback(url) {
  const ok = await copyText(url);
  setInstallStatus(ok
    ? '이 브라우저는 공유 창을 지원하지 않아 링크를 대신 복사했어요'
    : '이 브라우저는 공유 창도 복사도 열어 주지 않아요. 주소를 길게 눌러 직접 복사해 주세요.', 'warn');
  toast(ok ? '이 브라우저는 공유를 지원하지 않아 링크를 대신 복사했어요' : '공유도 복사도 막혔어요. 주소를 직접 복사해 주세요', ok ? '🔗' : '');
}
async function shareAppLink(id) {
  const it = app.byId.get(id); if (!it) return;
  const url = appURL(it, false, true);
  /* 공유 창에는 긴 소개 대신 한 줄 요약만 보낸다 */
  const data = { title: it.name, text: it.sub || it.name, url };
  if (typeof navigator.share !== 'function') { await shareFallback(url); return; }
  try {
    await navigator.share(data);
    setInstallStatus('공유를 완료했어요', '');
    toast('공유를 완료했어요', '📤');
  } catch (err) {
    if (err && err.name === 'AbortError') {
      setInstallStatus('공유를 취소했어요', 'warn');
      toast('공유를 취소했어요');
      return;
    }
    await shareFallback(url);
  }
}

/* ── '새 탭에서 열기' 브라우저 선택 시트 (공유 시트처럼) ── */
const TARGET_BROWSERS = [
  { id: 'chrome', name: 'Chrome', icon: '🌐', pkg: 'com.android.chrome', ios: 'googlechrome' },
  { id: 'edge', name: 'Edge', icon: '🌊', pkg: 'com.microsoft.emmx', ios: 'microsoft-edge' },
  { id: 'firefox', name: 'Firefox', icon: '🦊', pkg: 'org.mozilla.firefox', ios: 'firefox' },
  { id: 'samsung', name: '삼성 인터넷', icon: '📱', pkg: 'com.sec.android.app.sbrowser', ios: '' },
  { id: 'whale', name: '네이버 웨일', icon: '🐳', pkg: 'com.naver.whale', ios: '' }
];
const TGT = { id: '', url: '' };
function currentTarget(d) {
  if (d.ios) return d.safari ? 'safari' : (d.browser === 'chrome' ? 'chrome' : d.browser === 'edge' ? 'edge' : d.browser === 'firefox' ? 'firefox' : 'safari');
  if (d.android) return ['chrome', 'edge', 'firefox', 'samsung', 'whale'].indexOf(d.browser) >= 0 ? d.browser : 'chrome';
  return 'desktop';
}
function targetLabel(id, d) {
  if (id === 'safari') return 'Safari';
  if (id === 'newwin') return '새 창';
  if (id === 'desktop') return d.label;
  const b = TARGET_BROWSERS.filter((x) => x.id === id)[0];
  return b ? b.name : d.label;
}
function setTargetStatus(text, tone) {
  const el = $('#targetStatus');
  if (!el) return;
  el.hidden = !text; el.textContent = text || ''; el.dataset.tone = tone || '';
}
function openTargetSheet(id) {
  const it = app.byId.get(id); if (!it) return;
  const d = deviceInfo();
  const price = priceOf(id);
  if (!isUnlocked(id)) {
    openSheet('<h2>🔒 링크가 잠겨 있어요</h2><p class="sh-sub"><b>' + esc(it.name) + '</b>는 아직 해금하지 않았어요. 코인으로 해금하면 링크 복사·새 탭 열기·홈 화면 추가가 모두 열립니다.</p>' +
      '<div class="coin-line"><span>가격</span><b>🪙 ' + price + '</b><span>보유</span><b>🪙 ' + fmt(myCoins()) + '</b></div>' +
      '<div class="sheet-actions"><button type="button" class="btn-wide primary" data-buy="' + id + '">🪙 ' + price + '코인으로 해금</button>' +
      '<button type="button" class="btn-wide ghost" data-sheet-act="sheet-close">닫기</button></div>');
    return;
  }
  /* d.standalone은 ‘허브를 홈 화면 PWA로 열었다’는 뜻일 뿐이다. 브라우저 선택은 그대로 보여 주고,
     현재 행을 ‘지금 앱’으로 정확히 표시한다. */
  const cur = currentTarget(d);
  const rows = [];
  if (d.standalone) {
    rows.push({ current: true, name: d.ios ? '지금 앱(Safari 엔진)' : '지금 앱', icon: '📱', state: '홈 화면에서 연 허브' });
  } else {
    rows.push({ id: cur, name: targetLabel(cur, d), icon: d.ios ? '🧭' : d.android ? '🌐' : '🖥', state: '지금 브라우저' });
  }
  const pool = d.ios ? ['safari', 'chrome', 'edge', 'firefox']
    : d.android ? ['chrome', 'edge', 'firefox', 'samsung', 'whale']
      : ['newwin'];
  pool.forEach((b) => {
    if (!d.standalone && b === cur) return;
    const meta = TARGET_BROWSERS.filter((x) => x.id === b)[0] || {};
    rows.push({ id: b, name: targetLabel(b, d), icon: meta.icon || (b === 'newwin' ? '🪟' : b === 'safari' ? '🧭' : '🌐'), state: b === 'newwin' ? '지금 브라우저의 새 창' : b === 'safari' ? 'Safari 앱으로 넘깁니다' : '설치돼 있으면 열립니다' });
  });
  const rowHTML = (r) => r.current
    ? '<div class="target is-cur"><span class="ti">' + r.icon + '</span>' +
      '<span class="tt"><b>' + esc(r.name) + '</b><small>' + esc(r.state) + '</small></span><span class="go">지금</span></div>'
    : '<button type="button" class="target" data-target="' + r.id + '"><span class="ti">' + r.icon + '</span>' +
      '<span class="tt"><b>' + esc(r.name) + '</b><small>' + esc(r.state) + '</small></span><span class="go">열기</span></button>';
  openSheet('<h2>' + esc(it.name) + ' · 어디서 열까요?</h2><p class="sh-sub">' +
    (d.ios
      ? (d.standalone ? '홈 화면 앱 안에서는 Safari로 바로 넘깁니다. 넘어가지 않으면 링크를 복사해 주세요.' : '아이폰은 다른 브라우저를 앱에서 직접 띄울 수 없어 링크를 넘기거나 복사합니다.')
      : '고른 브라우저로 링크를 넘깁니다.') + '</p>' +
    '<div class="target-list">' + rows.map(rowHTML).join('') +
    '<button type="button" class="target" data-target="copy"><span class="ti">🔗</span><span class="tt"><b>링크 복사</b><small>주소창에 붙여넣어 열기</small></span><span class="go">복사</span></button></div>' +
    '<p class="inst-status" id="targetStatus" role="status" aria-live="polite" hidden></p>' +
    '<div class="sheet-actions"><button type="button" class="btn-wide ghost" data-sheet-act="sheet-close">취소</button></div>' +
    '<p class="auth-note">새 탭·다른 브라우저로 열면 허브 밖입니다. 돌아올 때는 탭을 닫거나 뒤로 가면 됩니다.</p>');
  TGT.id = id; TGT.url = appURL(it, false, true);
}
function chromeIntentFor(url, pkg) {
  try {
    const u = new URL(url);
    const rest = (u.host + u.pathname + u.search).replace(/^\/+/, '');
    return 'intent://' + rest + '#Intent;scheme=' + u.protocol.replace(':', '') + ';package=' + pkg +
      ';S.browser_fallback_url=' + encodeURIComponent(url) + ';end';
  } catch (e) { return url; }
}
function openInTarget(target) {
  const d = deviceInfo();
  const url = TGT.url;
  if (!url) return;
  if (target === 'copy') {
    copyText(url).then((ok) => {
      setTargetStatus(ok ? '링크를 복사했어요. 브라우저 주소창에 붙여넣어 열어 주세요.' : '복사가 막혔어요. 주소를 길게 눌러 직접 복사해 주세요.', ok ? '' : 'warn');
      toast(ok ? '링크를 복사했습니다' : '복사가 막혔습니다', ok ? '🔗' : '');
    });
    return;
  }
  const name = targetLabel(target, d);
  if (!d.ios && !d.android) {
    setTargetStatus('새 창으로 엽니다.', 'busy');
    try { window.open(url, '_blank', 'noopener'); } catch (e) {}
    toast('새 창으로 열었습니다');
    return;
  }
  if (d.ios && target === 'safari') {
    setTargetStatus('Safari로 여는 중… 안 열리면 링크 복사로 주소창에 붙여넣어 주세요.', 'busy');
    safariJump(url, (left, ok) => {
      if (left) { setTargetStatus('Safari로 넘어갑니다.', 'warn'); return; }
      setTargetStatus('자동으로 열리지 않았어요. ' + (ok ? '주소를 복사했으니 Safari 주소창에 붙여넣어 주세요.' : '주소를 길게 눌러 복사한 뒤 Safari 주소창에 붙여넣어 주세요.'), 'warn');
      toast(ok ? '링크를 복사했습니다 · Safari 주소창에 붙여넣어 주세요' : 'Safari 주소창에 직접 넣어 주세요', ok ? '🔗' : '');
    });
    return;
  }
  let href = '';
  if (d.ios) {
    const b = TARGET_BROWSERS.filter((x) => x.id === target)[0];
    if (!b || !b.ios) { try { window.open(url, '_blank', 'noopener'); } catch (e) {} return; }
    href = b.ios + '://' + url.replace(/^https?:\/\//i, '');
  } else {
    const b = TARGET_BROWSERS.filter((x) => x.id === target)[0];
    if (!b) { try { window.open(url, '_blank', 'noopener'); } catch (e) {} return; }
    href = chromeIntentFor(url, b.pkg);
  }
  setTargetStatus(name + '을 여는 중… 안 열리면 링크 복사로 주소창에 붙여넣어 주세요.', 'busy');
  jumpTo(href, url, (left, ok) => {
    if (left) { setTargetStatus(name + '으로 넘어갑니다.', 'warn'); return; }
    setTargetStatus('자동으로 열리지 않았어요. ' + (ok
      ? '주소를 복사했으니 ' + name + ' 주소창에 붙여넣어 열어 주세요.'
      : name + ' 주소창에 직접 넣어 주세요.'), 'warn');
    toast(ok ? '링크를 복사했습니다 · ' + name + ' 주소창에 붙여넣어 주세요' : name + ' 주소창에 직접 넣어 주세요', ok ? '🔗' : '');
  });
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
function backupScope() {
  const ids = app.items.map((it) => it.id).filter((id) => isUnlocked(id));
  return { ids, unlocked: ids.length, excluded: app.items.length - ids.length };
}
function backupCode() {
  const c = myUserCode();
  return codeOk(c) ? c : '';
}
function backupPayload() {
  const q = normalizeQ(S.q);
  const scope = backupScope();
  const keep = (id) => id === 'hub' || scope.ids.indexOf(id) >= 0;
  const pick = (list) => (list || []).filter(keep);
  const code = backupCode();
  const scopeNote = { onlyUnlocked: true, unlockedApps: scope.unlocked, excludedApps: scope.excluded,
    note: '허브 백업에는 해금한 앱의 기록만 담깁니다. 각 앱의 내부 데이터는 그 앱 저장소에 있어 허브 백업에 포함되지 않습니다.' };
  return {
    format: BACKUP_FORMAT, schemaVersion: SCHEMA, exportedAt: new Date().toISOString(), app: 'TW HUB',
    userCode: code,
    scope: scopeNote,
    local: {
      userCode: code,
      profile: S.profile, xp: S.xp, level: levelOf(S.xp),
      favs: pick(S.favs), recent: pick(S.recent),
      lastOpen: Object.fromEntries(Object.entries(S.lastOpen || {}).filter(([id]) => keep(id))),
      ever: pick(S.ever),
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
    const code = backupCode();
    a.href = url; a.download = 'tw-hub-backup-' + stamp + (code ? '-' + code : '') + '.json';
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
    ever: src.ever, settings: src.settings, q: src.quests, createdAt: src.createdAt,
    userCode: codeOk(src.userCode) ? src.userCode : ''
  });
  /* 파일의 식별 코드: 덮어쓰기는 파일 것을 따르고, 병합은 이 기기 코드가 없을 때만 가져온다 */
  const fileCode = codeOk(src.userCode) ? src.userCode : '';
  if (fileCode) rememberCode(fileCode);
  if (mode === 'overwrite') {
    const keepTheme = document.documentElement.dataset.theme;
    S = incoming;
    S.settings.theme = S.settings.theme || keepTheme;
    if (fileCode) S.userCode = fileCode;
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
    if (fileCode && !codeOk(S.userCode)) S.userCode = fileCode;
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
    const fileCode = codeOk(src.userCode) ? src.userCode : '';
    const myCode = backupCode();
    openSheet('<h2>불러오기</h2><p class="sh-sub">이 파일의 기록(' + fmt(src.xp) + ' XP, 즐겨찾기 ' + ((src.favs || []).length) + '개' +
      (fileCode ? ', 식별 코드 <b>#' + esc(fileCode) + '</b>' : ', 식별 코드 없음') + ')을 어떻게 적용할까요?</p>' +
      '<p class="price-note">' + (myCode && fileCode && myCode !== fileCode
        ? '지금 코드는 #' + esc(myCode) + '입니다. 병합은 지금 코드를 그대로 두고, 덮어쓰기는 파일 코드 #' + esc(fileCode) + ' 로 바뀝니다.'
        : '식별 코드도 기록과 함께 따라옵니다.' + (myCode && fileCode && myCode === fileCode ? ' 같은 코드(# ' + esc(myCode) + ')입니다.' : '')) +
      (AC.on ? '<br>계정에 로그인된 동안에는 계정 코드(# ' + esc(myUserCode()) + ')가 표시됩니다.' : '') + '</p>' +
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
  $('#paletteEngine').innerHTML = engineLabelHTML(res.ms);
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
    const cc = e.target.closest('[data-copy-code]');
    if (cc) { e.preventDefault(); copyUserCode(cc.dataset.copyCode); return; }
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
    const targetOpen = e.target.closest('[data-target-open]');
    if (targetOpen) { e.preventDefault(); openTargetSheet(targetOpen.dataset.targetOpen); return; }
    const targetBtn = e.target.closest('[data-target]');
    if (targetBtn) { e.preventDefault(); openInTarget(targetBtn.dataset.target); return; }
    const lockedOpen = e.target.closest('[data-locked-open]');
    if (lockedOpen) { e.preventDefault(); confirmUnlockSheet(lockedOpen.dataset.lockedOpen); return; }
    const unlockBtn = e.target.closest('[data-unlock]');
    if (unlockBtn) { e.preventDefault(); const uid = unlockBtn.dataset.unlock; if (isUnlocked(uid)) openInstallSheet(uid); else confirmUnlockSheet(uid); return; }
    const buyBtn = e.target.closest('[data-buy]');
    if (buyBtn) { e.preventDefault(); buyUnlock(buyBtn.dataset.buy); return; }
    if (e.target.closest('[data-install-fire]')) {
      (async () => {
        if (!installPrompt) {
          setInstallStatus('이 브라우저는 설치 창을 직접 열어 주지 않아요. 메뉴의 ‘앱 설치’를 쓰거나 Chrome에서 열어 주세요.', 'warn');
          toast('이 브라우저는 설치 창을 바로 열 수 없어요');
          return;
        }
        try {
          installPrompt.prompt();
          const res = await installPrompt.userChoice;
          installPrompt = null;
          const accepted = res && res.outcome === 'accepted';
          setInstallStatus(accepted ? '설치 창에서 설치를 시작했어요. 잠시 뒤 홈 화면을 확인해 주세요.' : '설치를 취소했어요. 필요할 때 다시 누르면 됩니다.', accepted ? '' : 'warn');
          toast(accepted ? '설치를 시작했습니다' : '설치를 취소했습니다');
        } catch (err) {
          setInstallStatus('설치 창을 여는 데 실패했어요. 브라우저 메뉴의 ‘앱 설치’를 써 주세요.', 'warn');
        }
      })();
      return;
    }
    const shareAppBtn = e.target.closest('[data-share-app]');
    if (shareAppBtn) { e.preventDefault(); shareAppLink(shareAppBtn.dataset.shareApp); return; }
    const safariBtn = e.target.closest('[data-install-safari]');
    if (safariBtn) { e.preventDefault(); openSafariFromInstall(safariBtn.dataset.installSafari); return; }
    const copyUrlBtn = e.target.closest('[data-copy-url]');
    if (copyUrlBtn) {
      e.preventDefault();
      copyText(copyUrlBtn.dataset.copyUrl).then((ok) => {
        setInstallStatus(ok ? '링크를 복사했어요' : '복사가 막혔어요. 주소를 길게 눌러 직접 복사해 주세요.', ok ? '' : 'warn');
        toast(ok ? '링크를 복사했어요' : '복사가 막혔습니다', ok ? '🔗' : '');
      });
      return;
    }
    /* 앱 열기 진입점은 모두 뷰어를 거친다 — 새 창으로 튀지 않게 */
    const openApp = e.target.closest('[data-open-app]');
    if (openApp) { e.preventDefault(); closeSheet(); openViewer(openApp.dataset.openApp); return; }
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
  openSheet('<h2>백업 파일 받기</h2><p class="sh-sub">이 기기에 쌓인 기록을 JSON 한 파일로 받습니다. 내보낼 때 🪙' + cost + '코인을 쓰고, 불러오기는 언제나 무료입니다.<br>해금한 앱 ' + backupScope().unlocked + '개 기록만 담기고, 미해금 앱 ' + backupScope().excluded + '개는 빠집니다.</p>' +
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
/* 카탈로그 한 항목을 화면이 기대하는 모양으로 맞춘다.
   내장 폴백과 네트워크 응답이 같은 경로로 렌더되도록 빠진 필드를 채운다. */
function normalizeItem(it, i) {
  const str = (v) => (typeof v === 'string' ? v : '');
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);
  const n = Object.assign({}, it);
  n.id = str(it.id);
  n.name = str(it.name) || n.id;
  n.sub = str(it.sub);
  n.desc = str(it.desc);
  n.cat = str(it.cat) || 'webapp';
  n.kind = str(it.kind) || 'WEB APP';
  n.url = str(it.url) || '#';
  n.glyph = str(it.glyph) || '•';
  n.ver = str(it.ver);
  n.date = str(it.date);
  n.tags = arr(it.tags);
  n.stack = arr(it.stack);
  n.feats = arr(it.feats);
  n.kw = str(it.kw) || [n.name, n.sub, n.tags.join(' ')].join(' ');
  n.hue = Number.isFinite(Number(it.hue)) ? Number(it.hue) : (i * 37) % 360;
  /* order 0은 "새 앱 = 맨 앞"이다. 0을 falsy로 보고 i+1로 덮으면 안 된다. */
  n.ord = Number.isFinite(Number(it.order)) ? Number(it.order) : (i + 1);
  n.no = String(i + 1).padStart(2, '0');
  n.pin = !!it.pinBottom;
  return n;
}
function applyCatalog(data, source) {
  const list = (data && Array.isArray(data.items) ? data.items : [])
    .slice()
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  const items = list.map(normalizeItem).filter((it) => it.id);
  app.byId = new Map();
  app.items = items;
  app.pinned = new Set(items.filter((it) => it.pin).map((it) => it.id));
  items.forEach((it) => { if (!app.byId.has(it.id)) app.byId.set(it.id, it); });
  app.source = source || 'live';
  app.ready = items.length > 0;
  app.loadError = !app.ready;
  /* 이미 wasm이 올라와 있으면 카탈로그가 바뀐 만큼만 다시 대조한다 */
  if (engine.ex) {
    try { app.engine = Number(engine.stats().items) === app.items.length; } catch (e) { app.engine = false; }
  }
  paintCatalogState();
}
function loadFailure(e, url, ms) {
  const aborted = e && (e.name === 'AbortError' || e.code === 20);
  return {
    code: (e && e.code) || (aborted ? 'timeout' : 'network'),
    url: url,
    status: Number(e && e.status) || 0,
    ms: Math.round(ms),
    message: String((e && e.message) || e || 'unknown')
  };
}
async function loadCatalog() {
  const attempts = [];
  for (const u of ['./catalog.json', './catalog.json?ts=' + Date.now()]) {
    const t0 = performance.now();
    try {
      const res = await fetchWithTimeout(u, {
        cache: 'no-cache', credentials: 'same-origin', headers: { Accept: 'application/json' }
      }, 5000);
      if (!res) throw Object.assign(new Error('no response'), { code: 'network' });
      if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { code: 'http', status: res.status });
      let data = null;
      try { data = await res.json(); } catch (e) {
        throw Object.assign(new Error('JSON 파싱 실패: ' + e.message), { code: 'parse', status: res.status });
      }
      if (!data || !Array.isArray(data.items) || !data.items.length) {
        throw Object.assign(new Error('items 비어 있음'), { code: 'empty', status: res.status });
      }
      applyCatalog(data, 'live');
      app.catalogError = null;
      if (attempts.length) console.info('[TW HUB] catalog recovered', { failedAttempts: attempts.length });
      return true;
    } catch (e) {
      const rec = loadFailure(e, u, performance.now() - t0);
      attempts.push(rec);
      console.warn('[TW HUB] catalog load failed', rec);
    }
  }
  const last = attempts[attempts.length - 1];
  app.catalogError = Object.assign({}, last, { attempts: attempts.length });
  console.error('[TW HUB] catalog unavailable — 내장 폴백 목록으로 표시합니다', app.catalogError);
  if (!app.items.length) applyCatalog(FALLBACK_CATALOG, 'embedded');
  return false;
}
async function loadEngine() {
  const t0 = performance.now();
  try {
    await engine.load();
    const st = engine.stats();
    /* wasm은 자체 카탈로그를 들고 있다 — 개수가 다르면 섞지 않고 JS 검색으로 */
    app.engine = Number(st.items) === app.items.length;
    app.wasmError = app.engine ? null : { code: 'mismatch', items: Number(st.items), catalog: app.items.length };
    if (!app.engine) console.warn('[TW HUB] wasm catalog mismatch — JS 검색으로 동작', app.wasmError);
  } catch (e) {
    app.engine = false;
    app.wasmError = loadFailure(e, './wasm/twhub_engine.wasm', performance.now() - t0);
    console.warn('[TW HUB] wasm engine unavailable — JS 검색으로 동작', app.wasmError);
  }
  paintEngineLine();
}
let catalogBusy = false;
async function retryCatalog() {
  if (catalogBusy) return;
  catalogBusy = true;
  app.retrying = true;
  /* 지금 보이는 목록은 지우지 않고 그대로 둔 채 새 목록을 시도한다 */
  paintCatalogState();
  if (routeName === 'quests') renderQuests();
  const ok = await loadCatalog();
  if (ok) await loadEngine();
  catalogBusy = false; app.retrying = false;
  renderAll();
  if (ok) toast('앱 목록을 새로 받았습니다', '↻');
  else toast(app.items.length ? '새 목록을 못 받았어요 · 지금 목록으로 계속 볼 수 있어요' : '아직 불러오지 못했어요 · 잠시 뒤 다시 시도해 주세요');
}
async function boot() {
  if (!checkShellBuild()) return;
  /* 기존 PWA 사용자: 기록을 그대로 둔 채 식별 코드만 없으면 여기서 발급된다 */
  ensureUserCode();
  applyTheme(S.settings.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
  app.view = S.settings.view || 'grid';
  app.sort = S.settings.sort || 0;
  const themeBtn = $('#themeBtn');
  if (S.settings.theme) themeBtn.setAttribute('aria-pressed', String(S.settings.theme === 'light'));
  bind();
  /* 내장 목록으로 먼저 그린다 — 네트워크가 늦거나 실패해도 스켈레톤에 머물지 않는다 */
  applyCatalog(FALLBACK_CATALOG, 'embedded');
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

  await catalogTask;
  /* 목록을 못 받았어도 캐시된 wasm이 있으면 검색 엔진은 쓸 수 있다 */
  await loadEngine();
  renderAll();
}
boot();
