/* =========================================================
   SHIELD LAB · hacklab.js
   브라우저 안 모의 서버(NEXUS STORE)에서 6가지 웹 취약점을
   직접 공격하는 실전 실습장. 외부로 나가는 요청은 없습니다.
   ========================================================= */
window.HACKLAB = (function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ── 플래그 ────────────────────────────────────── */
  const F = {
    recon: 'FLAG{r3c0n_d3bug_3nv_2026}',
    sqli: 'FLAG{sql1_0r_1_3qu4ls_1}',
    xss: 'FLAG{xss_s4ndb0x_4l3rt}',
    bacc: 'FLAG{b4c_r0l3_t4mp3r}',
    idor: 'FLAG{1d0r_0rd3r_1001}',
    jwt: 'FLAG{jwt_4lg_n0n3_pwn}'
  };
  const JWT_SECRET = 'nexus-dev-secret';

  /* ── SHA-256 / HMAC / Base64URL (동기 구현) ────── */
  const K256 = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  function sha256(bytes) {
    const len = bytes.length, total = Math.ceil((len + 9) / 64) * 64;
    const buf = new Uint8Array(total); buf.set(bytes); buf[len] = 0x80;
    const dv = new DataView(buf.buffer), bits = len * 8;
    dv.setUint32(total - 8, Math.floor(bits / 0x100000000)); dv.setUint32(total - 4, bits >>> 0);
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const w = new Uint32Array(64);
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    const out = new Uint8Array(32), odv = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) odv.setUint32(i * 4, H[i]);
    return out;
  }
  function hmacSha256(keyBytes, msgBytes) {
    let key = keyBytes; if (key.length > 64) key = sha256(key);
    const k = new Uint8Array(64); k.set(key);
    const inner = new Uint8Array(64 + msgBytes.length), outer = new Uint8Array(64 + 32);
    for (let i = 0; i < 64; i++) { inner[i] = k[i] ^ 0x36; outer[i] = k[i] ^ 0x5c; }
    inner.set(msgBytes, 64); outer.set(sha256(inner), 64);
    return sha256(outer);
  }
  const te = new TextEncoder(), td = new TextDecoder();
  function b64uFromBytes(bytes) {
    let bin = ''; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64uToBytes(str) {
    let s = String(str).replace(/-/g, '+').replace(/_/g, '/');
    s += '='.repeat((4 - (s.length % 4)) % 4);
    const bin = atob(s), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const b64uJson = (o) => b64uFromBytes(te.encode(JSON.stringify(o)));
  const hmacB64u = (secret, input) => b64uFromBytes(hmacSha256(te.encode(secret), te.encode(input)));

  /* ── 작은 SQL 엔진 ─────────────────────────────── */
  function sqlTokenize(sql) {
    const toks = [], s = String(sql); let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === '-' && s[i + 1] === '-') break;
      if (ch === '/' && s[i + 1] === '*') { const end = s.indexOf('*/', i + 2); i = end === -1 ? s.length : end + 2; continue; }
      if (ch === "'") {
        let j = i + 1, val = '', closed = false;
        while (j < s.length) {
          if (s[j] === "'") { if (s[j + 1] === "'") { val += "'"; j += 2; continue; } closed = true; j++; break; }
          val += s[j++];
        }
        if (!closed) throw new Error('unterminated string literal');
        toks.push({ t: 'str', v: val }); i = j; continue;
      }
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(s[i + 1] || ''))) {
        let j = i; while (j < s.length && /[0-9.]/.test(s[j])) j++;
        toks.push({ t: 'num', v: Number(s.slice(i, j)) }); i = j; continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        let j = i; while (j < s.length && /[A-Za-z0-9_$]/.test(s[j])) j++;
        const w = s.slice(i, j); toks.push({ t: 'word', v: w, up: w.toUpperCase() }); i = j; continue;
      }
      const two = s.slice(i, i + 2);
      if (two === '<>' || two === '!=' || two === '<=' || two === '>=') { toks.push({ t: 'op', v: two === '<>' ? '!=' : two }); i += 2; continue; }
      if ('=<>'.indexOf(ch) !== -1) { toks.push({ t: 'op', v: ch }); i++; continue; }
      if ('(),.*'.indexOf(ch) !== -1) { toks.push({ t: 'p', v: ch }); i++; continue; }
      throw new Error("unexpected character '" + ch + "'");
    }
    return toks;
  }
  function sqlExec(sql, db) {
    const toks = sqlTokenize(sql);
    if (!toks.length) throw new Error('empty query');
    let pos = 0;
    const peek = () => toks[pos], next = () => toks[pos++];
    const isKw = (tk, w) => !!tk && tk.t === 'word' && tk.up === w;
    const expectKw = (w) => { const tk = next(); if (!isKw(tk, w)) throw new Error("syntax error: expected " + w + " near '" + (tk ? tk.v : 'EOF') + "'"); };
    const isSym = (tk, c) => !!tk && tk.t === 'p' && tk.v === c;
    const expectSym = (c) => { const tk = next(); if (!isSym(tk, c)) throw new Error("syntax error: expected '" + c + "' near '" + (tk ? tk.v : 'EOF') + "'"); };
    function parseValue() {
      const tk = next();
      if (!tk) throw new Error('syntax error: unexpected end of query');
      if (tk.t === 'str' || tk.t === 'num') return { lit: tk.v };
      if (tk.t === 'word') {
        if (tk.up === 'NULL') return { lit: null };
        if (tk.up === 'TRUE') return { lit: 1 };
        if (tk.up === 'FALSE') return { lit: 0 };
        return { col: tk.v.toLowerCase() };
      }
      throw new Error("syntax error near '" + tk.v + "'");
    }
    function parsePrimary() {
      if (isSym(peek(), '(')) { next(); const e = parseExpr(); expectSym(')'); return e; }
      const left = parseValue(), tk = peek();
      if (tk && tk.t === 'op') { const op = next().v; return { type: 'cmp', op: op, left: left, right: parseValue() }; }
      if (isKw(tk, 'LIKE')) { next(); return { type: 'cmp', op: 'LIKE', left: left, right: parseValue() }; }
      if (isKw(tk, 'IS')) {
        next();
        const neg = isKw(peek(), 'NOT'); if (neg) next();
        const nul = next();
        if (!isKw(nul, 'NULL')) throw new Error('syntax error: expected NULL after IS');
        return { type: 'isnull', expr: left, negate: neg };
      }
      return { type: 'truthy', expr: left };
    }
    function parseNot() { if (isKw(peek(), 'NOT')) { next(); return { type: 'not', expr: parseNot() }; } return parsePrimary(); }
    function parseAnd() { let l = parseNot(); while (isKw(peek(), 'AND')) { next(); l = { type: 'and', left: l, right: parseNot() }; } return l; }
    function parseOr() { let l = parseAnd(); while (isKw(peek(), 'OR')) { next(); l = { type: 'or', left: l, right: parseAnd() }; } return l; }
    function parseExpr() { return parseOr(); }
    function parseSelect() {
      expectKw('SELECT');
      const cols = [];
      for (;;) {
        if (isSym(peek(), '*')) { next(); cols.push({ star: true }); } else cols.push(parseValue());
        if (isSym(peek(), ',')) { next(); continue; }
        break;
      }
      let table = null;
      if (isKw(peek(), 'FROM')) {
        next(); const tb = next();
        if (!tb || tb.t !== 'word') throw new Error('syntax error: expected table name');
        table = tb.v.toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(db, table)) throw new Error('no such table: ' + table);
      }
      let where = null;
      if (isKw(peek(), 'WHERE')) { next(); where = parseExpr(); }
      let limit = null;
      if (isKw(peek(), 'LIMIT')) { next(); const n = next(); if (!n || n.t !== 'num') throw new Error('syntax error: LIMIT expects a number'); limit = n.v; }
      return { cols: cols, table: table, where: where, limit: limit };
    }
    function checkCols(node, sample) {
      if (!node || typeof node !== 'object') return;
      if (typeof node.col === 'string' && !Object.prototype.hasOwnProperty.call(sample, node.col)) throw new Error('no such column: ' + node.col);
      checkCols(node.left, sample); checkCols(node.right, sample); checkCols(node.expr, sample);
    }
    function validateSelect(sel) { if (!sel.table) return; const sample = db[sel.table][0] || {}; sel.cols.forEach((c) => checkCols(c, sample)); checkCols(sel.where, sample); }
    const parts = [parseSelect()];
    while (isKw(peek(), 'UNION')) { next(); if (isKw(peek(), 'ALL')) next(); parts.push(parseSelect()); }
    if (pos < toks.length) throw new Error("syntax error near '" + toks[pos].v + "'");
    parts.forEach(validateSelect);
    function evalValue(node, row) {
      if (Object.prototype.hasOwnProperty.call(node, 'lit')) return node.lit;
      const key = node.col;
      if (!row || !Object.prototype.hasOwnProperty.call(row, key)) throw new Error('no such column: ' + key);
      return row[key];
    }
    const truthy = (v) => { if (v == null) return false; if (typeof v === 'number') return v !== 0; if (typeof v === 'string') return v.length > 0 && v !== '0'; return !!v; };
    function likeMatch(value, pattern) {
      const re = '^' + String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '[\\s\\S]*').replace(/_/g, '[\\s\\S]') + '$';
      return new RegExp(re, 'i').test(String(value == null ? '' : value));
    }
    const isNumeric = (v) => { if (typeof v === 'number') return isFinite(v); if (typeof v === 'string' && v.trim() !== '') return isFinite(Number(v)); return false; };
    function compare(op, a, b) {
      if (op === 'LIKE') return likeMatch(a, b);
      if (a == null || b == null) return op === '!=' && a !== b;
      const num = isNumeric(a) && isNumeric(b), x = num ? Number(a) : String(a), y = num ? Number(b) : String(b);
      switch (op) { case '=': return x === y; case '!=': return x !== y; case '<': return x < y; case '>': return x > y; case '<=': return x <= y; case '>=': return x >= y; }
      throw new Error('unsupported operator: ' + op);
    }
    function evalExpr(e, row) {
      switch (e.type) {
        case 'or': return truthy(evalExpr(e.left, row)) || truthy(evalExpr(e.right, row));
        case 'and': return truthy(evalExpr(e.left, row)) && truthy(evalExpr(e.right, row));
        case 'not': return !truthy(evalExpr(e.expr, row));
        case 'isnull': { const v = evalValue(e.expr, row); return e.negate ? v != null : v == null; }
        case 'truthy': return truthy(evalValue(e.expr, row));
        case 'cmp': return compare(e.op, evalValue(e.left, row), evalValue(e.right, row));
      }
      throw new Error('bad expression');
    }
    function projectCols(sel, sample) {
      if (sel.cols.length === 1 && sel.cols[0].star) return Object.keys(sample || {});
      return sel.cols.map((c, i) => (c.star ? '*' : c.col ? c.col : 'col' + (i + 1)));
    }
    const first = parts[0], firstRows = first.table ? db[first.table] : [{}], headers = projectCols(first, firstRows[0] || {}), rows = [];
    parts.forEach((sel, idx) => {
      const table = sel.table ? db[sel.table] : [{}], sample = table[0] || {};
      if (sel.cols.length === 1 && sel.cols[0].star && !sel.table) throw new Error('syntax error: SELECT * needs a table');
      let matched = table.filter((r) => (sel.where ? truthy(evalExpr(sel.where, r)) : true));
      if (sel.limit != null) matched = matched.slice(0, Math.max(0, sel.limit));
      matched.forEach((r) => {
        const out = {};
        if (sel.cols.length === 1 && sel.cols[0].star) Object.assign(out, r);
        else sel.cols.forEach((c, i) => {
          if (c.star) { Object.assign(out, r); return; }
          const name = idx === 0 ? (c.col || headers[i] || ('col' + (i + 1))) : (headers[i] || ('col' + (i + 1)));
          out[name] = evalValue(c, r);
        });
        rows.push(out);
      });
    });
    return { columns: rows.length ? Object.keys(rows[0]) : headers.filter((h) => h !== '*'), rows: rows };
  }

  /* ── 모의 데이터베이스 ─────────────────────────── */
  const DB = {
    users: [
      { id: 1, username: 'admin', password: 'N3xus!Adm1n#2026', role: 'admin', memo: '내부 운영 계정' },
      { id: 2, username: 'minji', password: 'minji1201', role: 'user', memo: '일반 회원' },
      { id: 3, username: 'qa_lead', password: 'nexus2026!', role: 'user', memo: '스테이징 테스트 계정' }
    ],
    products: [
      { id: 1, name: 'NEXUS K1 기계식 키보드', price: 89000, tag: '키보드' },
      { id: 2, name: 'NEXUS M2 무선 마우스', price: 39000, tag: '마우스' },
      { id: 3, name: 'NEXUS H7 7-in-1 허브', price: 54000, tag: '허브' },
      { id: 4, name: 'NEXUS D4 모니터암', price: 72000, tag: '거치대' },
      { id: 5, name: 'NEXUS L1 데스크 램프', price: 31000, tag: '조명' },
      { id: 6, name: 'NEXUS C3 USB-C 도킹스테이션', price: 129000, tag: '도킹' }
    ],
    orders: [
      { order_id: 1001, owner: 'admin', status: '내부 점검', total: 0, memo: F.idor },
      { order_id: 1042, owner: 'minji', status: '배송 중', total: 89000, memo: '문 앞에 두고 벨 눌러주세요' },
      { order_id: 1043, owner: 'minji', status: '결제 완료', total: 54000, memo: '-' }
    ]
  };

  /* ── 상태 ──────────────────────────────────────── */
  const state = {
    role: 'guest',
    jwt: '',
    cart: 0,
    log: [],
    reviews: [
      { name: 'jieun', text: '키보드 소리가 좋아요. 사무실에서 쓰는데 만족합니다.' },
      { name: 'haneul', text: '허브 발열이 조금 있지만 가격 대비 괜찮아요.' },
      { name: 'guest', text: '배송이 빨랐습니다.' }
    ],
    lastResp: null,
    tab: 'missions',
    view: 'site',
    openMission: null
  };
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  };
  function loadState() {
    state.role = LS.get('nx_role', 'guest');
    state.jwt = LS.get('nx_jwt', '');
    state.cart = +(LS.get('nx_cart', '0') || 0);
    if (!state.jwt) { state.jwt = issueJwt(); LS.set('nx_jwt', state.jwt); }
  }
  function issueJwt() {
    const now = Math.floor(Date.now() / 1000);
    const h = b64uJson({ alg: 'HS256', typ: 'JWT' });
    const p = b64uJson({ sub: 'minji', uid: 1042, role: 'user', iat: now, exp: now + 86400, iss: 'nexus.store' });
    return h + '.' + p + '.' + hmacB64u(JWT_SECRET, h + '.' + p);
  }
  function decodeJwt(token) {
    const parts = String(token || '').trim().split('.');
    if (parts.length !== 3) throw new Error('JWT는 header.payload.signature 3부분이어야 합니다.');
    let header, payload;
    try { header = JSON.parse(td.decode(b64uToBytes(parts[0]))); } catch (e) { throw new Error('Header를 Base64URL/JSON으로 디코딩할 수 없습니다.'); }
    try { payload = JSON.parse(td.decode(b64uToBytes(parts[1]))); } catch (e) { throw new Error('Payload를 Base64URL/JSON으로 디코딩할 수 없습니다.'); }
    return { header, payload, signature: parts[2], parts };
  }
  /* 일부러 느슨한 검증기: alg=none 이면 서명 검증을 건너뜁니다 */
  function verifyJwt(token) {
    const parts = String(token || '').trim().split('.');
    if (parts.length !== 3) return { ok: false, error: 'malformed_token' };
    let header, payload;
    try { header = JSON.parse(td.decode(b64uToBytes(parts[0]))); payload = JSON.parse(td.decode(b64uToBytes(parts[1]))); }
    catch (e) { return { ok: false, error: 'invalid_encoding' }; }
    if (!header || !payload) return { ok: false, error: 'invalid_token' };
    if (header.alg === 'none') { if (parts[2] !== '') return { ok: false, error: 'alg=none 토큰에 서명이 붙어 있습니다.' }; }
    else if (header.alg === 'HS256') { if (hmacB64u(JWT_SECRET, parts[0] + '.' + parts[1]) !== parts[2]) return { ok: false, error: 'invalid_signature' }; }
    else return { ok: false, error: 'unsupported_alg' };
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === 'number' && now > payload.exp) return { ok: false, error: 'token_expired' };
    return { ok: true, header, payload, algNone: header.alg === 'none' };
  }

  /* ── 미션 정의 ─────────────────────────────────── */
  const MISSIONS = [
    {
      id: 'recon', no: 1, title: '정보 노출 · 소스 정찰', cat: '정찰', level: '입문', xp: 70,
      desc: '주석과 robots.txt에서 숨은 경로를 찾아 스테이징 환경변수를 덤프합니다.',
      goal: '모의 사이트의 HTML 주석과 robots.txt에는 배포 전 정리하지 못한 흔적이 남아 있습니다. 그 단서로 /debug/env 를 열어 플래그를 얻으세요.',
      hints: ['사이트 하단 주석과 "소스" 인스펙터 탭을 확인하세요.', '인스펙터 · 소스에서 window.__NEXUS_CONFIG 를 봅니다.', '네트워크 탭에서 /robots.txt → /debug/env 순서로 요청합니다.'],
      defense: {
        bad: `// app.js\nif (process.env.NODE_ENV !== 'production')\n  app.get('/debug/env', (req, res) =>\n    res.json(process.env));   // 시크릿 그대로 노출`,
        good: `if (process.env.NODE_ENV === 'production')\n  app.get('/debug/env', (_req, res) => res.status(404).end());\n// 환경변수는 배포 파이프라인에서만 주입하고\n// robots.txt 주석에도 내부 경로를 남기지 않습니다.`,
        why: '디버그 엔드포인트와 robots.txt 주석은 공격자에게 지도입니다. 운영 빌드에서 라우트 자체를 없애야 합니다.'
      }
    },
    {
      id: 'sqli', no: 2, title: 'SQL 인젝션 · 로그인 우회', cat: 'SQLi', level: '초급', xp: 90,
      desc: "입력값이 쿼리 문자열에 그대로 붙는 로그인 폼을 admin' -- 로 뚫습니다.",
      goal: "로그인 폼이 SELECT ... WHERE username = '<입력>' AND password = '<입력>' 로 쿼리를 만듭니다. 비밀번호를 몰라도 관리자로 로그인해 플래그를 얻으세요.",
      hints: ["아이디에 admin' -- 를 넣어 뒤의 비밀번호 조건을 주석 처리합니다.", "비밀번호 칸은 아무 값이나 넣어도 됩니다.", "성공하면 프로필에 내부 플래그가 표시됩니다."],
      defense: {
        bad: `const sql = "SELECT * FROM users WHERE username = '" + id +\n            "' AND password = '" + pw + "'";\ndb.query(sql);`,
        good: `const sql = 'SELECT * FROM users WHERE username = ? AND password_hash = ?';\ndb.query(sql, [id, hash(pw)]);   // 파라미터 바인딩\n// 입력은 쿼리 구조를 바꾸지 못합니다.`,
        why: '문자열 연결 대신 파라미터 바인딩(준비된 구문)을 쓰면 입력이 값으로만 처리됩니다.'
      }
    },
    {
      id: 'xss', no: 3, title: 'XSS · 리뷰 게시판', cat: 'XSS', level: '초급', xp: 90,
      desc: '리뷰 입력이 이스케이프 없이 저장되는 지점에 스크립트를 심습니다. 실행은 샌드박스로만 시뮬레이션합니다.',
      goal: '리뷰에 스크립트/이벤트 핸들러를 넣어 다른 사용자의 브라우저에서 실행되는 상황을 재현하고 플래그를 얻으세요. 실제 스크립트는 실행되지 않고 안전한 샌드박스 창으로 보여 줍니다.',
      hints: ['<img src=x onerror=alert(1)> 같은 페이로드를 리뷰에 넣어 보세요.', 'script 태그, onerror/onload, javascript: 중 하나면 트리거됩니다.', '샌드박스 창에 실행 코드와 플래그가 나타납니다.'],
      defense: {
        bad: `el.innerHTML = '<p>' + review.text + '</p>';\n// 저장형 XSS: 모든 방문자에게 실행됩니다`,
        good: `el.textContent = review.text;              // 항상 텍스트로\n// 부득이 HTML이 필요하면 DOMPurify.sanitize(review.text)`,
        why: '사용자 입력은 textContent로만 그립니다. HTML이 필요하면 허용 목록 기반 새니타이저를 씁니다.'
      }
    },
    {
      id: 'bacc', no: 4, title: '접근 제어 우회 · 역할 변조', cat: 'BACC', level: '중급', xp: 100,
      desc: 'localStorage.nx_role 을 admin으로 바꿔 클라이언트가 판단하는 권한을 뒤집습니다.',
      goal: '이 사이트는 관리자 화면을 열지 말지를 localStorage의 nx_role 값으로 판단합니다. 스토리지 인스펙터에서 값을 바꿔 관리자 콘솔을 여세요.',
      hints: ['인스펙터 · 스토리지 탭에서 nx_role 값을 봅니다.', 'guest 를 admin 으로 바꿔 저장합니다.', '상단 메뉴에 관리자 항목이 나타나고 콘솔에 플래그가 있습니다.'],
      defense: {
        bad: `if (localStorage.getItem('role') === 'admin') showAdminPanel();\n// 클라이언트가 권한을 결정`,
        good: `const me = await api('/me');        // 서버 세션에서 역할 확인\nif (me.role !== 'admin') return res.status(403);\n// 관리자 API도 매 요청마다 서버에서 검사`,
        why: '권한은 절대 브라우저 값으로 판단하지 않습니다. 화면 숨김과 별개로 서버가 매 요청을 검사해야 합니다.'
      }
    },
    {
      id: 'idor', no: 5, title: 'IDOR · 주문 번호 추측', cat: 'IDOR', level: '중급', xp: 100,
      desc: 'GET /api/orders?id=1001 로 남의 주문을 조회합니다.',
      goal: '주문 조회는 주문 번호만 받고 소유자를 확인하지 않습니다. 1001번 주문(내부 점검 주문)을 조회해 플래그를 얻으세요.',
      hints: ['내 주문 번호는 1042입니다.', '번호만 1001로 바꿔 조회해 보세요.', '응답 JSON의 memo 필드에 플래그가 있습니다.'],
      defense: {
        bad: `app.get('/api/orders', (req, res) =>\n  res.json(db.order(req.query.id)));   // 소유자 확인 없음`,
        good: `app.get('/api/orders', auth, (req, res) => {\n  const o = db.order(req.query.id);\n  if (!o || o.owner !== req.user.id) return res.sendStatus(404);\n  res.json(o);\n});`,
        why: '객체를 참조할 때마다 "이 사용자가 이 객체의 주인인가"를 서버에서 확인해야 합니다.'
      }
    },
    {
      id: 'jwt', no: 6, title: 'JWT 변조 · alg:none', cat: 'JWT', level: '고급', xp: 130,
      desc: '헤더 alg를 none으로 바꾸고 role을 admin으로 올려 관리자 API를 호출합니다.',
      goal: '관리자 API는 Authorization 헤더의 JWT를 검사합니다. 서명 검증을 우회해 role=admin 토큰을 만들고 /api/admin/flag 를 호출하세요.',
      hints: ['인스펙터 · JWT 탭에서 현재 토큰을 디코딩해 봅니다.', 'alg를 none으로, payload의 role을 admin으로 바꾸고 서명을 비웁니다.', '실제로는 /debug/env 에서 얻은 약한 시크릿으로 HS256 재서명도 가능합니다.'],
      defense: {
        bad: `const header = decode(token).header;\nif (header.alg === 'none') return payload;   // 서명 검증 생략`,
        good: `const { header, payload } = jwt.verify(token, SECRET, {\n  algorithms: ['HS256']           // 허용 알고리즘 고정\n});\nif (payload.role !== 'admin') return res.sendStatus(403);`,
        why: '검증기는 허용 알고리즘을 고정하고 alg 헤더를 신뢰하지 않습니다. 시크릿은 충분히 길고 회전해야 합니다.'
      }
    }
  ];
  const byId = (id) => MISSIONS.find((m) => m.id === id);

  /* ── 진행 상태 ─────────────────────────────────── */
  const solvedSet = () => (window.SL ? SL.solvedSet() : new Set());
  function progress() { return { solved: solvedSet().size, total: MISSIONS.length }; }

  /* ── 요청 로그 & 가상 서버 ─────────────────────── */
  function log(method, path, status, label, bad) {
    state.log.unshift({ method, path, status, label, bad, at: new Date() });
    if (state.log.length > 40) state.log.pop();
    renderLog();
  }
  const STATUS = { 200: 'OK', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found' };
  function virtualFetch(rawPath, opts) {
    opts = opts || {};
    let input = String(rawPath == null ? '/' : rawPath).trim() || '/';
    if (/^https?:\/\//i.test(input)) { try { const u0 = new URL(input); input = u0.pathname + u0.search; } catch (e) { } }
    if (input[0] !== '/') input = '/' + input;
    let u; try { u = new URL(input, 'https://nexus.store'); } catch (e) { u = new URL('https://nexus.store/'); }
    const path = u.pathname.replace(/\/+$/, '') || '/';
    const method = (opts.method || 'GET').toUpperCase();
    const auth = opts.auth || null;
    let status = 404, body = { error: 'not_found' }, type = 'json';

    if (path === '/' && method === 'GET') {
      status = 200; type = 'text';
      body = '<!doctype html>\n<title>NEXUS STORE</title>\n<h1>NEXUS STORE</h1>\n<!-- TODO(배포 전 정리): robots.txt 에 /debug/env 등록함.\n     스테이징 env 덤프에 테스트 계정·JWT_SECRET·FLAG 가 그대로 남아 있으니 /debug/env 반드시 제거할 것. -->';
    } else if (path === '/robots.txt') {
      status = 200; type = 'text';
      body = 'User-agent: *\nDisallow: /admin\nDisallow: /debug/env\n\n# staging only — 배포 전 정리할 것\n';
    } else if (path === '/debug/env') {
      status = 200;
      body = {
        APP_NAME: 'nexus-store', NODE_ENV: 'staging', PORT: 3000,
        DB_URL: 'postgres://nexus_app:st4ging_db_pw@10.0.4.12:5432/nexus',
        JWT_SECRET: JWT_SECRET, TEST_ACCOUNT: 'qa_lead / nexus2026!',
        FLAG: F.recon, REMOTE_DEBUG: 'enabled'
      };
    } else if (path === '/api/products') {
      const q = u.searchParams.get('q') || '';
      status = 200;
      body = { query: q, rows: DB.products.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase())) };
    } else if (path === '/api/orders') {
      const id = +(u.searchParams.get('id') || 0);
      const o = DB.orders.find((x) => x.order_id === id);
      if (!o) { status = 404; body = { error: 'order_not_found', id }; }
      else { status = 200; body = { orderId: o.order_id, owner: o.owner, status: o.status, total: o.total, memo: o.memo }; }
    } else if (path === '/api/admin/flag') {
      const v = verifyJwt(auth || '');
      if (!v.ok) { status = 401; body = { error: 'unauthorized', detail: v.error }; }
      else if (v.payload.role !== 'admin') { status = 403; body = { error: 'forbidden', role: v.payload.role }; }
      else { status = 200; body = { ok: true, role: 'admin', flag: F.jwt, alg: v.header.alg }; }
    } else {
      status = 404; body = { error: 'not_found', path };
    }
    log(method, path + (u.search || ''), status, type === 'text' ? 'text' : 'json', status >= 400);
    state.lastResp = { status, type, path: path + (u.search || ''), body };
    return state.lastResp;
  }
  function pretty(resp) {
    if (!resp) return '';
    return resp.type === 'text' ? resp.body : JSON.stringify(resp.body, null, 2);
  }

  /* ── 미션 판정 ─────────────────────────────────── */
  function complete(id, via) {
    const m = byId(id); if (!m) return false;
    const isNew = window.SL ? SL.markSolved(id, m.xp) : false;
    renderMissions();
    if (isNew) {
      SL.toast(`모의 침투 성공 · ${m.title}`, true);
      api && api.onChange && api.onChange();
    }
    return isNew;
  }
  let api = null;

  /* ═════════════════════ 마운트 ═════════════════════ */
  function mount(root, appApi) {
    api = appApi || window.SL;
    loadState();
    if (root.dataset.mounted === '1') { renderAll(); return; }
    root.dataset.mounted = '1';
    root.innerHTML = `
      <div class="hk" id="hkRoot">
        <header class="hk-head">
          <div>
            <span class="tagline">실전 샌드박스 · 격리된 모의 서버</span>
            <h1>모의 해킹 <span>NEXUS STORE</span></h1>
            <p>평범해 보이는 쇼핑몰 하나를 두고 정찰부터 JWT 변조까지 6단계로 이어서 공격합니다. 모든 요청은 이 브라우저 안의 모의 서버로만 가고, 실제 사이트로는 나가지 않습니다.</p>
          </div>
          <div class="hk-score">
            <span class="lb">침투 진행</span>
            <div class="hk-count"><b id="hkCount">0</b><i>/6</i></div>
            <div class="pips" id="hkPips">${MISSIONS.map(() => '<i></i>').join('')}</div>
          </div>
        </header>

        <div class="hk-seg" role="tablist" aria-label="모의 해킹 화면">
          <button type="button" role="tab" data-hkgo="site" aria-selected="true">타깃 사이트</button>
          <button type="button" role="tab" data-hkgo="missions" aria-selected="false">미션 <em id="hkSegCount">0/6</em></button>
          <button type="button" role="tab" data-hkgo="inspector" aria-selected="false">인스펙터</button>
          <button type="button" role="tab" data-hkgo="defense" aria-selected="false">방어 코드</button>
        </div>

        <div class="hk-grid">
          <section class="hk-site" data-hkpanel="site" aria-label="모의 사이트 NEXUS STORE">
            <div class="nx-browser">
              <div class="nx-bar"><span class="nx-dots"><i></i><i></i><i></i></span><code>nexus.store</code><span class="nx-env">staging</span></div>
              <div class="nx-page" id="nxPage">
                <header class="nx-head">
                  <span class="nx-logo">NEXUS<span>STORE</span></span>
                  <nav class="nx-nav">
                    <button type="button" data-nxscroll="nx-products">상품</button>
                    <button type="button" data-nxscroll="nx-reviews">리뷰</button>
                    <button type="button" data-nxscroll="nx-orders">주문</button>
                    <button type="button" class="nx-adminlink" id="nxAdminNav" hidden>관리자</button>
                  </nav>
                  <div class="nx-right">
                    <span class="nx-role" id="nxRole">게스트</span>
                    <button type="button" class="nx-btn sm" id="nxLoginBtn">로그인</button>
                  </div>
                </header>

                <div class="nx-hero">
                  <div>
                    <span class="nx-kicker">2026 겨울 데스크 셋업</span>
                    <b>책상 위를 정리하는 장비 7가지</b>
                    <p>평일 오후 2시 이전 주문은 당일 출고. 재고가 있는 상품만 모았습니다.</p>
                  </div>
                  <div class="nx-hero-tags"><span>누적 리뷰 1,284</span><span>평균 출고 1.2일</span></div>
                </div>

                <form class="nx-search" id="nxSearchForm" role="search">
                  <input id="nxSearch" type="text" placeholder="상품명 검색 (예: 키보드, 허브)" autocomplete="off" spellcheck="false" maxlength="120" aria-label="상품명 검색">
                  <button class="nx-btn primary" type="submit">검색</button>
                </form>
                <div class="nx-echo" id="nxEcho" hidden><span class="nx-tag">SQL</span><code id="nxEchoSql"></code></div>

                <section class="nx-sec" id="nx-products">
                  <div class="nx-sec-head"><b id="nxProdTitle">전체 상품</b><span id="nxProdMeta">6개</span></div>
                  <div class="nx-grid" id="nxProdGrid"></div>
                </section>

                <section class="nx-sec" id="nx-reviews">
                  <div class="nx-sec-head"><b>리뷰 · 문의</b><span id="nxRevCount">3개</span></div>
                  <ul class="nx-reviews" id="nxRevList"></ul>
                  <form class="nx-revform" id="nxRevForm">
                    <input id="nxRevName" type="text" maxlength="20" placeholder="닉네임 (선택)" autocomplete="off" aria-label="닉네임">
                    <textarea id="nxRevText" rows="2" maxlength="300" placeholder="후기나 문의 (HTML 사용 가능)" aria-label="리뷰 내용"></textarea>
                    <div class="nx-revfoot"><span>입력한 내용은 그대로 게시됩니다.</span><button class="nx-btn primary" type="submit">등록</button></div>
                  </form>
                </section>

                <section class="nx-sec" id="nx-orders">
                  <div class="nx-sec-head"><b>주문 조회</b><span>주문번호는 1001부터</span></div>
                  <form class="nx-orderform" id="nxOrderForm">
                    <label for="nxOrderId">주문 번호</label>
                    <input id="nxOrderId" type="text" inputmode="numeric" value="1042" maxlength="10" autocomplete="off">
                    <button class="nx-btn primary" type="submit">조회</button>
                    <button class="nx-btn" type="button" id="nxMyOrder">내 주문(1042)</button>
                  </form>
                  <div class="nx-resp">
                    <div class="nx-resp-head"><code id="nxOrderReq">GET /api/orders?id=1042</code><button class="nx-copy" type="button" id="nxOrderCopy">응답 복사</button></div>
                    <pre id="nxOrderResp">주문 번호를 넣고 조회를 누르세요.</pre>
                  </div>
                </section>

                <section class="nx-sec nx-admin" id="nx-admin" hidden>
                  <div class="nx-sec-head"><b>관리자 대시보드</b><span class="nx-badge">ADMIN</span></div>
                  <div class="nx-admingrid"><div><small>가입 회원</small><b>3</b></div><div><small>전체 주문</small><b>3</b></div><div><small>미처리 문의</small><b>2</b></div></div>
                  <div class="nx-flagbox"><div><span>관리자 콘솔 접근 성공</span><code>${F.bacc}</code></div><button class="nx-copy" type="button" data-nxcopy="${F.bacc}">복사</button></div>
                </section>

                <footer class="nx-foot">
                  <div><b>NEXUS STORE</b><p>대전 유성구 가상로 42 · 대표 가상<br>평일 10:00–18:00</p></div>
                  <div><b>안내</b><p>배송·교환·환불<br>자주 묻는 질문</p></div>
                  <div><b>약관</b><p>이용약관<br>개인정보처리방침</p></div>
                </footer>
                <!-- TODO(배포 전 정리): robots.txt 에 /debug/env 등록함. 스테이징 env 덤프에 테스트 계정·JWT_SECRET·FLAG 가 남아 있음 -->
                <p class="nx-copy">© 2026 NEXUS STORE — 보안 실습용 가상 사이트. 실제 결제·배송은 일어나지 않습니다.</p>
              </div>
            </div>
          </section>

          <section class="nx-login" id="nxLogin" hidden aria-label="로그인">
            <div class="nx-login-card" role="dialog" aria-modal="true" aria-labelledby="nxLoginTitle">
              <div class="nx-login-head"><b id="nxLoginTitle">NEXUS STORE 로그인</b><button type="button" class="xbtn" id="nxLoginX" aria-label="닫기">✕</button></div>
              <form id="nxLoginForm">
                <label for="nxUser">아이디</label>
                <input id="nxUser" type="text" autocomplete="off" spellcheck="false" placeholder="아이디">
                <label for="nxPass">비밀번호</label>
                <input id="nxPass" type="password" autocomplete="off" placeholder="비밀번호">
                <div class="nx-login-actions"><button type="button" class="nx-btn" id="nxLoginCancel">취소</button><button type="submit" class="nx-btn primary">로그인</button></div>
              </form>
              <div class="nx-login-out" id="nxLoginOut" hidden></div>
            </div>
          </section>

          <section class="hk-right">
            <div class="hk-labtabs" role="tablist" aria-label="실습 패널">
              <button type="button" role="tab" class="on" data-hktab="missions" aria-selected="true">미션</button>
              <button type="button" role="tab" data-hktab="inspector" aria-selected="false">인스펙터</button>
              <button type="button" role="tab" data-hktab="defense" aria-selected="false">방어 코드</button>
            </div>

            <div class="hk-panel on" data-hkpanel="missions" id="hkMissions"></div>

            <div class="hk-panel" data-hkpanel="inspector">
              <div class="hk-seg2" role="tablist" aria-label="인스펙터 영역">
                <button type="button" role="tab" class="on" data-itab="network" aria-selected="true">네트워크</button>
                <button type="button" role="tab" data-itab="storage" aria-selected="false">스토리지</button>
                <button type="button" role="tab" data-itab="jwt" aria-selected="false">JWT</button>
                <button type="button" role="tab" data-itab="source" aria-selected="false">소스</button>
              </div>
              <div class="insp on" data-itab="network">
                <form class="net-bar" id="netForm"><span class="method">GET</span><input id="netPath" type="text" value="/robots.txt" autocomplete="off" spellcheck="false" aria-label="요청 경로"><button class="nx-btn primary" type="submit">요청</button></form>
                <div class="chips" id="netChips">
                  <button type="button" class="chip" data-path="/robots.txt">/robots.txt</button>
                  <button type="button" class="chip" data-path="/debug/env">/debug/env</button>
                  <button type="button" class="chip" data-path="/api/orders?id=1042">/api/orders?id=1042</button>
                  <button type="button" class="chip" data-path="/api/orders?id=1001">/api/orders?id=1001</button>
                  <button type="button" class="chip" data-path="/api/admin/flag">/api/admin/flag</button>
                </div>
                <div class="resp">
                  <div class="resp-head"><span class="status" id="netStatus">대기</span><span id="netMeta"></span><button class="nx-copy" type="button" id="netCopy">본문 복사</button></div>
                  <pre id="netResp">주소를 입력하고 요청을 누르면 응답이 표시됩니다.</pre>
                </div>
                <div class="log-head"><b>요청 로그</b><button type="button" class="linkbtn" id="logClear">지우기</button></div>
                <ul class="log" id="reqLog"></ul>
              </div>

              <div class="insp" data-itab="storage" hidden>
                <p class="note-sm"><code>nx_role</code> 값으로 관리자 화면 노출을 결정합니다. 값을 바꿔 저장해 보세요.</p>
                <div class="store-table" id="storeTable"></div>
                <div class="log-head"><b>문서 쿠키</b></div>
                <pre class="resp-body" id="cookieBox">nx_session=staging-session; Path=/</pre>
              </div>

              <div class="insp" data-itab="jwt" hidden>
                <div class="log-head"><b>현재 세션 토큰</b><span class="btn-pair"><button class="nx-copy" type="button" id="jwtCopy">복사</button><button class="nx-copy" type="button" id="jwtFresh">새 토큰</button></span></div>
                <pre class="resp-body token" id="jwtTokenBox"></pre>
                <label class="fld-lbl" for="jwtHeader">Header (디코딩)</label>
                <textarea id="jwtHeader" class="code-input" rows="3" spellcheck="false" autocomplete="off"></textarea>
                <label class="fld-lbl" for="jwtPayload">Payload — role 을 바꿔 보세요</label>
                <textarea id="jwtPayload" class="code-input" rows="6" spellcheck="false" autocomplete="off"></textarea>
                <div class="jwt-sign">
                  <div class="fld"><label class="fld-lbl" for="jwtAlg">알고리즘</label><select id="jwtAlg"><option value="HS256">HS256</option><option value="none">none</option></select></div>
                  <div class="fld grow"><label class="fld-lbl" for="jwtSecret">시크릿 (HS256)</label><input id="jwtSecret" type="text" placeholder="서버 시크릿" autocomplete="off" spellcheck="false"></div>
                </div>
                <div class="btn-row"><button type="button" class="nx-btn primary" id="jwtResign">재서명 적용</button><button type="button" class="nx-btn" id="jwtApi">관리자 API 호출</button></div>
                <div class="resp"><div class="resp-head"><span class="status" id="jwtApiStatus">관리자 API 응답</span><button class="nx-copy" type="button" id="jwtApiCopy">복사</button></div><pre id="jwtApiResp">재서명 후 관리자 API를 호출하세요.</pre></div>
              </div>

              <div class="insp" data-itab="source" hidden>
                <div class="log-head"><b>페이지 소스 (주석 포함)</b><span class="btn-pair"><button class="nx-copy" type="button" id="srcCopy">복사</button></span></div>
                <pre class="resp-body src" id="srcBox"></pre>
                <div class="log-head"><b>window.__NEXUS_CONFIG</b></div>
                <pre class="resp-body" id="configBox"></pre>
              </div>
            </div>

            <div class="hk-panel" data-hkpanel="defense" id="hkDefense"></div>
          </section>
        </div>
      </div>

      <div class="hk-xss" id="xssSim" hidden>
        <div class="xss-card" role="alertdialog" aria-modal="true" aria-labelledby="xssTitle">
          <div class="xss-bar"><span class="nx-dots"><i></i><i></i><i></i></span><b id="xssTitle">nexus.store 내용</b></div>
          <div class="xss-body">
            <p class="xss-alert">샌드박스: 스크립트가 실행되었습니다.</p>
            <p>감지된 패턴 <code id="xssPattern"></code></p>
            <p>실행된 코드 <code id="xssCode"></code></p>
            <pre id="xssLog"></pre>
          </div>
          <div class="xss-foot"><button type="button" class="nx-btn" id="xssCopy">플래그 복사</button><button type="button" class="nx-btn primary" id="xssOk">확인</button></div>
        </div>
      </div>`;

    const hkEl = document.getElementById('hkRoot');
    if (hkEl) hkEl.dataset.hkview = 'site';

    /* 정적 데이터 채우기 */
    renderProducts(DB.products, '전체 상품');
    renderReviews();
    renderRole();
    renderStorage();
    renderJwt();
    renderSource();
    renderLog();
    renderNetResp(null);
    renderMissions();
    renderDefense();

    /* 이벤트 */
    root.addEventListener('click', (e) => {
      const t = e.target;
      const seg = t.closest('[data-hkgo]');
      if (seg) { setView(seg.dataset.hkgo); return; }
      const tab = t.closest('[data-hktab]');
      if (tab) { setTab(tab.dataset.hktab); return; }
      const itab = t.closest('[data-itab]');
      if (itab && itab.closest('.hk-seg2')) { setInsp(itab.dataset.itab); return; }
      const scrollBtn = t.closest('[data-nxscroll]');
      if (scrollBtn) { const el = $('#' + scrollBtn.dataset.nxscroll); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      const chip = t.closest('[data-path]');
      if (chip) { $('#netPath').value = chip.dataset.path; doNet(); return; }
      const cp = t.closest('[data-nxcopy]');
      if (cp) { copy(cp.dataset.nxcopy); return; }
      const mt = t.closest('[data-mission]');
      if (mt) {
        const id = mt.dataset.mission;
        if (t.closest('.hk-mission-head')) { state.openMission = state.openMission === id ? null : id; renderMissions(); }
        else if (t.closest('[data-hint]')) { const d = mt.querySelector('.hk-hints'); if (d) d.hidden = !d.hidden; }
        else if (t.closest('[data-focus]')) {
          const m = byId(id);
          if (m.id === 'bacc') { setView('inspector'); setInsp('storage'); }
          else if (m.id === 'sqli') { setView('site'); openLogin(); }
          else if (m.id === 'xss') { setView('site'); const el = $('#nx-reviews'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
          else { setView('inspector'); setInsp(m.id === 'jwt' ? 'jwt' : 'network'); }
        }
        return;
      }
      if (t.closest('#nxLoginBtn')) { openLogin(); return; }
      if (t.closest('#nxLoginX') || t.closest('#nxLoginCancel')) { closeLogin(); return; }
      if (t.closest('#nxMyOrder')) { $('#nxOrderId').value = '1042'; lookupOrder(1042); return; }
      if (t.closest('#nxAdminNav')) { const el = $('#nx-admin'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      if (t.closest('#logClear')) { state.log = []; renderLog(); return; }
      if (t.closest('#jwtFresh')) { state.jwt = issueJwt(); LS.set('nx_jwt', state.jwt); renderJwt(); toast('새 토큰을 발급했습니다.'); return; }
      if (t.closest('#jwtResign')) { resignJwt(); return; }
      if (t.closest('#jwtApi')) { callAdminApi(); return; }
      if (t.closest('#xssOk')) { $('#xssSim').hidden = true; return; }
      if (t.closest('#xssCopy')) { copy(F.xss); return; }
    });

    root.addEventListener('submit', (e) => {
      const f = e.target;
      if (f.id === 'nxSearchForm') { e.preventDefault(); doSearch($('#nxSearch').value); }
      else if (f.id === 'nxRevForm') { e.preventDefault(); submitReview(); }
      else if (f.id === 'nxOrderForm') { e.preventDefault(); lookupOrder($('#nxOrderId').value.trim()); }
      else if (f.id === 'nxLoginForm') { e.preventDefault(); doLogin($('#nxUser').value, $('#nxPass').value); }
      else if (f.id === 'netForm') { e.preventDefault(); doNet(); }
      else if (f.classList.contains('hk-flagform')) {
        e.preventDefault();
        const id = f.dataset.flag;
        const input = f.querySelector('input');
        submitFlag(id, input.value);
      }
    });

    /* 스토리지 편집 */
    $('#storeTable').addEventListener('change', (e) => {
      const inp = e.target.closest('[data-key]');
      if (!inp) return;
      LS.set(inp.dataset.key, inp.value.trim());
      if (inp.dataset.key === 'nx_role') { state.role = inp.value.trim(); renderRole(); toast('nx_role 을 ' + state.role + ' 로 저장'); }
      if (inp.dataset.key === 'nx_jwt') { state.jwt = inp.value.trim(); renderJwt(); }
      renderStorage();
    });
    $('#storeTable').addEventListener('click', (e) => {
      const add = e.target.closest('[data-storeadd]');
      if (add) { LS.set('nx_note', 'free-text'); renderStorage(); }
    });

    renderAll();
  }

  function setView(v) {
    const root = $('#hkRoot'); if (!root) return;
    root.dataset.hkview = v;
    state.view = v;
    $$('[data-hkgo]').forEach((b) => b.setAttribute('aria-selected', b.dataset.hkgo === v));
    if (v === 'missions' || v === 'inspector' || v === 'defense') setTab(v);
  }
  function setTab(t) {
    state.tab = t;
    $$('.hk-labtabs [data-hktab]').forEach((b) => { const on = b.dataset.hktab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    $$('.hk-right > .hk-panel').forEach((p) => p.classList.toggle('on', p.dataset.hkpanel === t));
    if (t === 'inspector') renderStorage();
  }
  function setInsp(t) {
    $$('.hk-seg2 [data-itab]').forEach((b) => { const on = b.dataset.itab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    $$('.insp').forEach((p) => { const on = p.dataset.itab === t; p.classList.toggle('on', on); p.hidden = !on; });
  }

  /* ── 사이트 렌더 ───────────────────────────────── */
  function renderProducts(rows, title) {
    const g = $('#nxProdGrid'); if (!g) return;
    $('#nxProdTitle').textContent = title || '전체 상품';
    $('#nxProdMeta').textContent = rows.length + '개';
    g.innerHTML = rows.length ? rows.map((p) => `<article class="nx-prod"><span class="nx-thumb">${esc(p.tag || '상품')}</span><b>${esc(p.name)}</b><span class="nx-price">${Number(p.price).toLocaleString('ko-KR')}원</span><button type="button" class="nx-btn sm">담기</button></article>`).join('')
      : '<p class="nx-empty">검색 결과가 없습니다.</p>';
  }
  function renderReviews() {
    const l = $('#nxRevList'); if (!l) return;
    $('#nxRevCount').textContent = state.reviews.length + '개';
    l.innerHTML = state.reviews.map((r) => `<li><span class="nx-av">${esc((r.name || '?').slice(0, 1).toUpperCase())}</span><div><b>${esc(r.name || '익명')}</b><p>${esc(r.text)}</p></div></li>`).join('');
  }
  function renderRole() {
    const b = $('#nxRole'); if (!b) return;
    const admin = state.role === 'admin';
    b.textContent = admin ? 'admin' : state.role === 'guest' ? '게스트' : state.role;
    b.className = 'nx-role' + (admin ? ' admin' : '');
    const nav = $('#nxAdminNav'); if (nav) nav.hidden = !admin;
    const panel = $('#nx-admin'); if (panel) panel.hidden = !admin;
    if (admin) complete('bacc');
  }
  function renderLog() {
    const l = $('#reqLog'); if (!l) return;
    l.innerHTML = state.log.length ? state.log.map((r) => `<li class="${r.bad ? 'bad' : ''}"><span class="m">${r.method}</span><code>${esc(r.path)}</code><span class="s">${r.status}</span><small>${esc(r.label)}</small></li>`).join('') : '<li class="empty-log">아직 요청이 없습니다.</li>';
  }
  function renderNetResp(resp) {
    const el = $('#netResp'); if (!el) return;
    if (!resp) { $('#netStatus').textContent = '대기'; $('#netMeta').textContent = ''; el.textContent = '주소를 입력하고 요청을 누르면 응답이 표시됩니다.'; el.className = ''; return; }
    $('#netStatus').textContent = resp.status + ' ' + (STATUS[resp.status] || '');
    $('#netMeta').textContent = resp.type;
    el.textContent = pretty(resp);
    el.className = 'resp-body ' + (resp.status >= 400 ? 'err' : 'ok');
  }
  function renderStorage() {
    const t = $('#storeTable'); if (!t) return;
    const keys = [['nx_role', state.role], ['nx_jwt', state.jwt], ['nx_cart', String(state.cart)], ['nx_note', LS.get('nx_note', '')]];
    t.innerHTML = keys.map(([k, v]) => `<div class="store-row"><code>${k}</code><input data-key="${k}" value="${esc(v)}" spellcheck="false" autocomplete="off" aria-label="${k}"></div>`).join('')
      + '<p class="note-sm" style="margin-top:8px">값을 고치면 바로 저장됩니다. 관리자 판단에 쓰이는 값이 무엇인지 확인해 보세요.</p>';
  }
  function renderJwt() {
    const box = $('#jwtTokenBox'); if (!box) return;
    box.textContent = state.jwt;
    try {
      const d = decodeJwt(state.jwt);
      $('#jwtHeader').value = JSON.stringify(d.header, null, 2);
      $('#jwtPayload').value = JSON.stringify(d.payload, null, 2);
    } catch (e) {
      $('#jwtHeader').value = '{ }';
      $('#jwtPayload').value = '{ }';
    }
  }
  function renderSource() {
    const s = $('#srcBox'); if (!s) return;
    s.textContent = `<html>
<head>
  <title>NEXUS STORE</title>
  <script>window.__NEXUS_CONFIG = { app:'nexus-store', env:'staging', apiBase:'/api', debugEndpoint:'/debug/env', jwt:{alg:'HS256', issuer:'nexus.store'} };</script>
</head>
<body>
  <!-- TODO(배포 전 정리): robots.txt 에 /debug/env 등록함.
       스테이징 env 덤프에 테스트 계정·JWT_SECRET·플래그가 그대로 남아 있으니 반드시 제거할 것. -->
  <header class="site-head">…</header>
  <main>
    <form class="search">…</form>
    <section class="products">…</section>
    <section class="reviews">…</section>
    <section class="orders">…</section>
    <section class="admin" hidden>관리자 대시보드</section>
  </main>
</body>
</html>`;
    const c = $('#configBox');
    c.textContent = JSON.stringify({ app: 'nexus-store', env: 'staging', apiBase: '/api', debugEndpoint: '/debug/env', jwt: { alg: 'HS256', issuer: 'nexus.store' } }, null, 2);
  }

  /* ── 사이트 동작 ───────────────────────────────── */
  function doNet() {
    const p = $('#netPath').value.trim() || '/';
    const headers = { auth: (function () { try { const h = JSON.parse(JSON.stringify(state.jwt)); return h; } catch (e) { return state.jwt; } })() };
    const resp = virtualFetch(p, { auth: state.jwt });
    renderNetResp(resp);
    if (resp.type === 'json' && resp.body && resp.body.FLAG) complete('recon');
    if (resp.type === 'json' && resp.body && resp.body.flag === F.jwt) complete('jwt');
    if (resp.type === 'json' && resp.body && resp.body.memo && resp.body.orderId === 1001) complete('idor');
  }
  function doSearch(q) {
    const sql = `SELECT id, name, price FROM products WHERE name LIKE '%${q}%'`;
    const echo = $('#nxEcho'); echo.hidden = false; $('#nxEchoSql').textContent = sql;
    try {
      const res = sqlExec(sql, DB);
      renderProducts(res.rows.map((r) => ({ name: r.name, price: r.price, tag: '상품' })), q ? `검색 · ${q}` : '전체 상품');
      if (!res.rows.length) renderProducts([], `검색 · ${q}`);
    } catch (err) {
      renderProducts([], `검색 오류`);
      $('#nxProdGrid').innerHTML = `<p class="nx-empty">SQL 오류: ${esc(err.message || err)}</p>`;
    }
    log('GET', '/api/products?q=' + encodeURIComponent(q), 200, 'search', false);
  }
  function openLogin() {
    $('#nxLogin').hidden = false;
    $('#nxLoginOut').hidden = true;
    setTimeout(() => $('#nxUser').focus(), 30);
    setView('site');
  }
  function closeLogin() { $('#nxLogin').hidden = true; }
  function doLogin(u, p) {
    const sql = `SELECT id, username, role, memo FROM users WHERE username = '${u}' AND password = '${p}'`;
    const out = $('#nxLoginOut'); out.hidden = false;
    let res, err = null;
    try { res = sqlExec(sql, DB); } catch (e) { err = e; }
    log('POST', '/api/login', err ? 400 : 200, 'login', !!err);
    if (err) {
      out.innerHTML = `<div class="log-head"><b>실행된 쿼리</b></div><code class="sql-line">${esc(sql)}</code><div class="log-head"><b>결과</b></div><div class="out bad">SQL 오류: ${esc(err.message)}</div>`;
      return;
    }
    if (!res.rows.length) {
      out.innerHTML = `<div class="log-head"><b>실행된 쿼리</b></div><code class="sql-line">${esc(sql)}</code><div class="log-head"><b>결과</b></div><div class="out bad">로그인 실패 — 아이디 또는 비밀번호가 틀렸습니다.</div>`;
      return;
    }
    const row = res.rows[0];
    state.role = row.role === 'admin' ? 'admin' : 'user';
    LS.set('nx_role', state.role);
    renderRole(); renderStorage();
    const memo = row.memo && row.memo.indexOf('FLAG') === 0 ? row.memo : null;
    out.innerHTML = `<div class="log-head"><b>실행된 쿼리</b></div><code class="sql-line">${esc(sql)}</code>
      <div class="log-head"><b>로그인 성공</b></div>
      <div class="out good">username: ${esc(row.username)}\nrole: ${esc(row.role)}\nmemo: ${esc(row.memo || '-')}${memo ? '\n\nFLAG: ' + esc(memo) : ''}</div>`;
    if (row.role === 'admin' && u.indexOf("'") !== -1) {
      out.querySelector('.out').insertAdjacentHTML('beforeend', `\n\n<b style="color:var(--acc)">${F.sqli}</b>`);
      complete('sqli');
    }
  }
  function lookupOrder(id) {
    const resp = virtualFetch('/api/orders?id=' + encodeURIComponent(id));
    $('#nxOrderReq').textContent = 'GET /api/orders?id=' + id;
    $('#nxOrderResp').textContent = pretty(resp);
    if (resp.status === 200 && resp.body.orderId === 1001) complete('idor');
  }
  function submitReview() {
    const name = $('#nxRevName').value.trim() || 'guest';
    const text = $('#nxRevText').value;
    if (!text.trim()) { toast('리뷰 내용을 입력하세요.'); return; }
    state.reviews.unshift({ name, text });
    renderReviews();
    $('#nxRevText').value = '';
    log('POST', '/api/reviews', 201, 'review', false);
    const patterns = [/<script/i, /on\w+\s*=/i, /javascript:/i, /<iframe/i, /<svg/i, /<img[^>]+onerror/i];
    const hit = patterns.find((re) => re.test(text));
    if (hit) {
      const p = text.match(hit) ? (text.match(/on\w+\s*=\s*[^>\s]+/i) || text.match(/<script[^>]*>|<svg[^>]*>|<img[^>]*>|javascript:[^\s"']*/i) || [hit.source])[0] : hit.source;
      const sim = $('#xssSim');
      $('#xssPattern').textContent = String(hit);
      $('#xssCode').textContent = p;
      $('#xssLog').textContent = `[sandbox] document.cookie → nx_session=staging-session\n[sandbox] alert() 차단됨 (연습장에서는 실행하지 않습니다)\n[sandbox] flag: ${F.xss}`;
      sim.hidden = false;
      complete('xss');
    }
  }

  /* ── JWT 조작 ──────────────────────────────────── */
  function resignJwt() {
    let header, payload;
    try { header = JSON.parse($('#jwtHeader').value); } catch (e) { toast('Header JSON 을 확인하세요.'); return; }
    try { payload = JSON.parse($('#jwtPayload').value); } catch (e) { toast('Payload JSON 을 확인하세요.'); return; }
    const alg = $('#jwtAlg').value;
    const secret = $('#jwtSecret').value;
    header.alg = alg;
    if (alg === 'none') {
      state.jwt = b64uJson(header) + '.' + b64uJson(payload) + '.';
      toast('alg:none 토큰을 만들었습니다.');
    } else {
      if (!secret) { toast('HS256 은 시크릿이 필요합니다. /debug/env 에서 찾아보세요.'); return; }
      const h = b64uJson(header), p = b64uJson(payload);
      state.jwt = h + '.' + p + '.' + hmacB64u(secret, h + '.' + p);
      toast('HS256 토큰을 재서명했습니다.');
    }
    LS.set('nx_jwt', state.jwt);
    renderJwt(); renderStorage();
  }
  function callAdminApi() {
    const resp = virtualFetch('/api/admin/flag', { auth: state.jwt });
    $('#jwtApiStatus').textContent = resp.status + ' ' + (STATUS[resp.status] || '');
    $('#jwtApiResp').textContent = pretty(resp);
    $('#jwtApiResp').className = 'resp-body ' + (resp.status >= 400 ? 'err' : 'ok');
    if (resp.status === 200 && resp.body.flag) complete('jwt');
    renderNetResp(resp);
  }

  /* ── 미션 패널 ─────────────────────────────────── */
  function renderMissions() {
    const box = $('#hkMissions'); if (!box) return;
    const solved = solvedSet();
    if ($('#hkCount')) $('#hkCount').textContent = solved.size;
    if ($('#hkSegCount')) $('#hkSegCount').textContent = solved.size + '/6';
    const pips = $('#hkPips'); if (pips) $$('i', pips).forEach((el, i) => el.classList.toggle('on', i < solved.size));
    box.innerHTML = `<p class="hk-lead">모의 사이트에서 직접 공격하고 <code>FLAG{...}</code> 를 얻어 제출하세요. 힌트는 3단계까지 있습니다.</p>
      ${solved.size === MISSIONS.length ? '<div class="hk-clear"><b>6 / 6 완료</b><span>모든 구간을 통과했습니다. 방어 코드 탭에서 수정 방법을 정리해 보세요.</span></div>' : ''}
      <div class="hk-list">${MISSIONS.map((m) => {
        const done = solved.has(m.id);
        const open = state.openMission === m.id;
        return `<article class="hk-mission${done ? ' done' : ''}${open ? ' open' : ''}" data-mission="${m.id}">
          <button type="button" class="hk-mission-head" aria-expanded="${open}">
            <span class="hk-no">${done ? '✓' : String(m.no).padStart(2, '0')}</span>
            <span class="hk-mt"><b>${esc(m.title)}</b><small>${m.cat} · ${m.level} · ${m.xp} XP</small></span>
            <span class="hk-state">${done ? '완료' : open ? '닫기' : '열기'}</span>
          </button>
          <div class="hk-mission-body"${open ? '' : ' hidden'}>
            <p class="hk-goal">${esc(m.goal)}</p>
            <div class="hk-actions">
              <button type="button" class="nx-btn primary sm" data-focus>실습 위치로 이동</button>
              <button type="button" class="nx-btn sm" data-hint>힌트</button>
            </div>
            <ol class="hk-hints" hidden>${m.hints.map((h) => `<li>${esc(h)}</li>`).join('')}</ol>
            <details class="hk-def"><summary>취약 코드 vs 방어 코드</summary>
              <div class="hk-cmp"><div class="bad"><span>✕ 취약</span><pre>${esc(m.defense.bad)}</pre></div><div class="good"><span>✓ 방어</span><pre>${esc(m.defense.good)}</pre></div></div>
              <p class="hk-why">${esc(m.defense.why)}</p>
            </details>
            <form class="hk-flagform" data-flag="${m.id}">
              <input placeholder="FLAG{...}" autocomplete="off" spellcheck="false" aria-label="플래그 입력" ${done ? 'disabled value="' + esc(m.id === 'recon' ? F.recon : m.id === 'sqli' ? F.sqli : m.id === 'xss' ? F.xss : m.id === 'bacc' ? F.bacc : m.id === 'idor' ? F.idor : F.jwt) + '"' : ''}>
              <button type="submit" ${done ? 'disabled' : ''}>${done ? '해결됨' : '제출'}</button>
            </form>
            <div class="hk-fmsg" id="fmsg-${m.id}"></div>
          </div>
        </article>`;
      }).join('')}</div>`;
  }
  function submitFlag(id, value) {
    const m = byId(id); const msg = $('#fmsg-' + id);
    const v = String(value || '').trim();
    if (!v) { if (msg) { msg.textContent = '플래그를 입력하세요.'; msg.className = 'hk-fmsg bad'; } return; }
    if (v === m.id.toUpperCase() || v.replace(/\s/g, '') === (m.id === 'recon' ? F.recon : m.id === 'sqli' ? F.sqli : m.id === 'xss' ? F.xss : m.id === 'bacc' ? F.bacc : m.id === 'idor' ? F.idor : F.jwt)) {
      complete(id);
      const after = $('#fmsg-' + id);
      if (after) { after.textContent = '정답입니다. +' + m.xp + ' XP'; after.className = 'hk-fmsg good'; }
    } else {
      if (msg) { msg.textContent = /^FLAG\{.*\}$/.test(v) ? '틀렸습니다. 다시 확인해 보세요.' : '형식은 FLAG{...} 입니다.'; msg.className = 'hk-fmsg bad'; }
    }
  }

  /* ── 방어 코드 탭 ──────────────────────────────── */
  function renderDefense() {
    const box = $('#hkDefense'); if (!box) return;
    const solved = solvedSet();
    box.innerHTML = `<p class="hk-lead">같은 기능을 안전하게 만드는 방법을 나란히 비교합니다. 미션을 해결하면 해당 카드가 열립니다.</p>
      ${MISSIONS.map((m) => `<article class="hk-defcard${solved.has(m.id) ? '' : ' locked'}">
        <div class="hk-defhead"><b>${String(m.no).padStart(2, '0')} ${esc(m.title)}</b><span>${solved.has(m.id) ? '해결' : '잠김'}</span></div>
        ${solved.has(m.id) ? `<div class="hk-cmp"><div class="bad"><span>✕ 취약</span><pre>${esc(m.defense.bad)}</pre></div><div class="good"><span>✓ 방어</span><pre>${esc(m.defense.good)}</pre></div></div><p class="hk-why">${esc(m.defense.why)}</p>` : `<p class="hk-locked">미션 ${m.no}을 해결하면 방어 코드가 열립니다.</p>`}
      </article>`).join('')}`;
  }

  /* ── 유틸 ─────────────────────────────────────── */
  function toast(msg) { if (window.SL && SL.toast) SL.toast(msg); }
  function copy(text) {
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('복사했어요'), () => toast('복사하지 못했어요'));
    else toast('복사하지 못했어요');
  }
  function renderAll() { renderMissions(); renderDefense(); renderStorage(); renderJwt(); renderRole(); }

  /* 외부 버튼 연결 */
  document.addEventListener('click', (e) => {
    if (e.target.closest('#netCopy')) { const t = $('#netResp'); if (t) copy(t.textContent); }
    if (e.target.closest('#jwtCopy')) copy(state.jwt);
    if (e.target.closest('#jwtApiCopy')) { const t = $('#jwtApiResp'); if (t) copy(t.textContent); }
    if (e.target.closest('#srcCopy')) { const t = $('#srcBox'); if (t) copy(t.textContent); }
    if (e.target.closest('#nxOrderCopy')) { const t = $('#nxOrderResp'); if (t) copy(t.textContent); }
  });

  return { mount, missions: MISSIONS.map((m) => ({ id: m.id, title: m.title, desc: m.desc, tag: m.cat, level: m.level })), progress, flags: F };
})();
