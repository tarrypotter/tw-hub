/* ═══════════════════════════════════════════════════════════════
   SEC LAB — NEXUS STORE 모의 사이트 + 웹 해킹 실습 샌드박스
   모든 "서버"는 이 파일 안의 모의 구현입니다. 외부로 요청을 보내지 않습니다.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ────────────────────────── 기본 유틸 ────────────────────────── */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const LS_ROLE = 'nexus_user_role';
  const LS_JWT = 'nexus_jwt';
  const LS_PROG = 'sec-lab-progress-v1';
  const JWT_SECRET = 'nexus-dev-secret'; // 서버 시크릿 (/debug/env 로 노출)

  function lsGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function lsSet(key, val) {
    try { localStorage.setItem(key, String(val)); return true; } catch (e) { return false; }
  }
  function fmtPrice(n) {
    const num = Number(n);
    if (!isFinite(num)) return String(n == null ? '-' : n);
    return num.toLocaleString('ko-KR') + '원';
  }
  function pad2(n) { return String(n).padStart(2, '0'); }

  let toastTimer = null;
  function toast(msg, kind) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast' + (kind ? ' ' + kind : ''); }, 2400);
  }

  async function copyText(text, okMsg) {
    const val = String(text == null ? '' : text);
    if (!val) { toast('복사할 내용이 없습니다.', 'err'); return false; }
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(val);
        toast(okMsg || '복사했습니다.', 'ok');
        return true;
      }
      throw new Error('clipboard unavailable');
    } catch (e) {
      try {
        const ta = document.createElement('textarea');
        ta.value = val;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (!ok) throw new Error('execCommand failed');
        toast(okMsg || '복사했습니다.', 'ok');
        return true;
      } catch (e2) {
        toast('복사에 실패했습니다. 내용을 길게 눌러 직접 복사하세요.', 'err');
        return false;
      }
    }
  }

  /* 밑줄로 감싼 글자만 <code>로 바꿔 안전하게 렌더 */
  function setRichText(el, text) {
    el.textContent = '';
    const parts = String(text || '').split('`');
    parts.forEach((part, i) => {
      if (!part) return;
      if (i % 2 === 1) {
        const c = document.createElement('code');
        c.textContent = part;
        el.appendChild(c);
      } else {
        el.appendChild(document.createTextNode(part));
      }
    });
  }

  /* ────────────────────────── 요청 로그 ────────────────────────── */
  const reqLog = [];
  function logEntry(kind, label, code, bad) {
    reqLog.unshift({ t: new Date(), kind: kind, label: String(label), code: String(code), bad: !!bad });
    if (reqLog.length > 40) reqLog.length = 40;
    renderReqLog();
  }
  function renderReqLog() {
    const list = $('#reqLog');
    if (!list) return;
    list.textContent = '';
    if (!reqLog.length) {
      const li = document.createElement('li');
      li.className = 'log-empty';
      li.textContent = '아직 기록이 없습니다.';
      list.appendChild(li);
      return;
    }
    reqLog.forEach((e) => {
      const li = document.createElement('li');
      li.className = 'log-item';
      const t = document.createElement('span');
      t.className = 'log-t';
      t.textContent = e.t.toLocaleTimeString('ko-KR', { hour12: false });
      const k = document.createElement('span');
      k.className = 'log-kind ' + e.kind;
      k.textContent = e.kind.toUpperCase();
      const l = document.createElement('span');
      l.className = 'log-label';
      l.textContent = e.label;
      const c = document.createElement('span');
      c.className = 'log-code' + (e.bad ? ' bad' : '');
      c.textContent = e.code;
      li.append(t, k, l, c);
      list.appendChild(li);
    });
  }

  /* ────────────────────────── 모의 DB + SQL 엔진 ────────────────────────── */
  const FLAG_RECON = 'FLAG{r3c0n_d3bug_3nv_2026}';
  const FLAG_SQLI = 'FLAG{sql1_0r_1_3qu4ls_1}';
  const FLAG_XSS = 'FLAG{xss_s4ndb0x_4l3rt}';
  const FLAG_BAC = 'FLAG{b4c_r0l3_t4mp3r}';
  const FLAG_IDOR = 'FLAG{1d0r_0rd3r_1001}';
  const FLAG_JWT = 'FLAG{jwt_4lg_n0n3_pwn}';

  const PRODUCT_META = {
    1: { glyph: 'keyboard', tint: 'linear-gradient(145deg,#d9e5ff,#eef3ff)' },
    2: { glyph: 'mouse', tint: 'linear-gradient(145deg,#d9f4e8,#f0fbf6)' },
    3: { glyph: 'hub', tint: 'linear-gradient(145deg,#ffe4cd,#fff4e9)' },
    4: { glyph: 'arm', tint: 'linear-gradient(145deg,#e4dfff,#f3f1ff)' },
    5: { glyph: 'lamp', tint: 'linear-gradient(145deg,#ffefbe,#fff9e4)' },
    6: { glyph: 'dock', tint: 'linear-gradient(145deg,#d2ecff,#ecf8ff)' },
  };

  const GLYPHS = {
    keyboard: '<svg viewBox="0 0 64 64" fill="none" stroke="#33415c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="17" width="52" height="30" rx="6"/><path d="M13 26h3M20 26h3M27 26h3M34 26h3M41 26h3M48 26h3M13 33h3M20 33h3M27 33h10M41 33h3M48 33h3M19 40h26"/></svg>',
    mouse: '<svg viewBox="0 0 64 64" fill="none" stroke="#33415c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="18" y="7" width="28" height="50" rx="14"/><path d="M18 25h28M32 7v18"/><path d="M32 33v6"/></svg>',
    hub: '<svg viewBox="0 0 64 64" fill="none" stroke="#33415c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="22" width="52" height="20" rx="5"/><path d="M14 29v6M22 29v6M30 29v6M38 29v6M47 29v6"/><path d="M45 42c-1 8-7 13-14 13h-4"/></svg>',
    arm: '<svg viewBox="0 0 64 64" fill="none" stroke="#33415c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 55h20M20 55V33l19-11"/><rect x="35" y="10" width="22" height="13" rx="2"/><circle cx="20" cy="33" r="3.4"/><path d="M20 33l19-11"/></svg>',
    lamp: '<svg viewBox="0 0 64 64" fill="none" stroke="#33415c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 55h26M26 55V32l11-13"/><path d="M30 16l15 11-7 9-15-11z"/><path d="M49 35l2 4M53 29l4 2M56 22l1 5"/></svg>',
    dock: '<svg viewBox="0 0 64 64" fill="none" stroke="#33415c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="19" width="48" height="24" rx="5"/><circle cx="18" cy="31" r="2.4"/><circle cx="27" cy="31" r="2.4"/><path d="M36 27h12M36 35h12M32 43v11M26 50h12"/></svg>',
    box: '<svg viewBox="0 0 64 64" fill="none" stroke="#33415c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 22l22-11 22 11-22 11z"/><path d="M10 22v22l22 11 22-11V22M32 33v22"/></svg>',
  };

  const DB = {
    users: [
      { id: 3, username: 'admin', password: 'S3cur3-Adm1n!x9', role: 'admin', memo: FLAG_SQLI },
      { id: 2, username: 'qa_lead', password: 'nexus2026!', role: 'tester', memo: '스테이징 QA 계정' },
      { id: 1, username: 'minji', password: 'minji1234', role: 'user', memo: '일반 회원' },
    ],
    products: [
      { id: 1, name: 'NEXUS K1 기계식 키보드', price: 89000, tag: '키보드' },
      { id: 2, name: 'NEXUS M2 무선 마우스', price: 39000, tag: '마우스' },
      { id: 3, name: 'NEXUS H7 7-in-1 허브', price: 54000, tag: '허브' },
      { id: 4, name: 'NEXUS D4 모니터암', price: 72000, tag: '거치대' },
      { id: 5, name: 'NEXUS L1 데스크 램프', price: 31000, tag: '조명' },
      { id: 6, name: 'NEXUS C3 USB-C 도킹스테이션', price: 129000, tag: '도킹' },
    ],
  };

  /* 아주 작은 SQL 해석기: SELECT ... FROM table [WHERE expr] [LIMIT n] [UNION SELECT ...] */
  function sqlTokenize(sql) {
    const toks = [];
    const s = String(sql);
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === '-' && s[i + 1] === '-') break; // 주석
      if (ch === '/' && s[i + 1] === '*') {
        const end = s.indexOf('*/', i + 2);
        i = end === -1 ? s.length : end + 2;
        continue;
      }
      if (ch === "'") {
        let j = i + 1, val = '', closed = false;
        while (j < s.length) {
          if (s[j] === "'") {
            if (s[j + 1] === "'") { val += "'"; j += 2; continue; }
            closed = true; j++; break;
          }
          val += s[j++];
        }
        if (!closed) throw new Error('unterminated string literal');
        toks.push({ t: 'str', v: val });
        i = j; continue;
      }
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(s[i + 1] || ''))) {
        let j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        toks.push({ t: 'num', v: Number(s.slice(i, j)) });
        i = j; continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        let j = i;
        while (j < s.length && /[A-Za-z0-9_$]/.test(s[j])) j++;
        const w = s.slice(i, j);
        toks.push({ t: 'word', v: w, up: w.toUpperCase() });
        i = j; continue;
      }
      const two = s.slice(i, i + 2);
      if (two === '<>' || two === '!=' || two === '<=' || two === '>=') {
        toks.push({ t: 'op', v: two === '<>' ? '!=' : two });
        i += 2; continue;
      }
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
    const peek = () => toks[pos];
    const next = () => toks[pos++];
    const isKw = (tk, w) => !!tk && tk.t === 'word' && tk.up === w;
    const expectKw = (w) => {
      const tk = next();
      if (!isKw(tk, w)) throw new Error("syntax error: expected " + w + " near '" + (tk ? tk.v : 'EOF') + "'");
    };
    const isSym = (tk, c) => !!tk && tk.t === 'p' && tk.v === c;
    const expectSym = (c) => {
      const tk = next();
      if (!isSym(tk, c)) throw new Error("syntax error: expected '" + c + "' near '" + (tk ? tk.v : 'EOF') + "'");
    };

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
      if (isSym(peek(), '(')) {
        next();
        const e = parseExpr();
        expectSym(')');
        return e;
      }
      const left = parseValue();
      const tk = peek();
      if (tk && tk.t === 'op') {
        const op = next().v;
        const right = parseValue();
        return { type: 'cmp', op: op, left: left, right: right };
      }
      if (isKw(tk, 'LIKE')) {
        next();
        const right = parseValue();
        return { type: 'cmp', op: 'LIKE', left: left, right: right };
      }
      if (isKw(tk, 'IS')) {
        next();
        const neg = isKw(peek(), 'NOT');
        if (neg) next();
        const nul = next();
        if (!isKw(nul, 'NULL')) throw new Error('syntax error: expected NULL after IS');
        return { type: 'isnull', expr: left, negate: neg };
      }
      return { type: 'truthy', expr: left };
    }
    function parseNot() {
      if (isKw(peek(), 'NOT')) { next(); return { type: 'not', expr: parseNot() }; }
      return parsePrimary();
    }
    function parseAnd() {
      let left = parseNot();
      while (isKw(peek(), 'AND')) { next(); left = { type: 'and', left: left, right: parseNot() }; }
      return left;
    }
    function parseOr() {
      let left = parseAnd();
      while (isKw(peek(), 'OR')) { next(); left = { type: 'or', left: left, right: parseAnd() }; }
      return left;
    }
    function parseExpr() { return parseOr(); }

    function parseSelect() {
      expectKw('SELECT');
      const cols = [];
      for (;;) {
        if (isSym(peek(), '*')) {
          next();
          cols.push({ star: true });
        } else {
          cols.push(parseValue());
        }
        if (isSym(peek(), ',')) { next(); continue; }
        break;
      }
      let table = null;
      if (isKw(peek(), 'FROM')) {
        next();
        const tb = next();
        if (!tb || tb.t !== 'word') throw new Error('syntax error: expected table name');
        table = tb.v.toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(db, table)) throw new Error('no such table: ' + table);
      }
      let where = null;
      if (isKw(peek(), 'WHERE')) { next(); where = parseExpr(); }
      let limit = null;
      if (isKw(peek(), 'LIMIT')) {
        next();
        const n = next();
        if (!n || n.t !== 'num') throw new Error('syntax error: LIMIT expects a number');
        limit = n.v;
      }
      return { cols: cols, table: table, where: where, limit: limit };
    }

    function checkCols(node, sample) {
      if (!node || typeof node !== 'object') return;
      if (typeof node.col === 'string' && !Object.prototype.hasOwnProperty.call(sample, node.col)) {
        throw new Error('no such column: ' + node.col);
      }
      checkCols(node.left, sample);
      checkCols(node.right, sample);
      checkCols(node.expr, sample);
    }
    function validateSelect(sel) {
      if (!sel.table) return;
      const sample = db[sel.table][0] || {};
      sel.cols.forEach((c) => checkCols(c, sample));
      checkCols(sel.where, sample);
    }

    const parts = [parseSelect()];
    while (isKw(peek(), 'UNION')) {
      next();
      if (isKw(peek(), 'ALL')) next();
      parts.push(parseSelect());
    }
    if (pos < toks.length) throw new Error("syntax error near '" + toks[pos].v + "'");
    parts.forEach(validateSelect);

    function evalValue(node, row) {
      if (Object.prototype.hasOwnProperty.call(node, 'lit')) return node.lit;
      const key = node.col;
      if (!row || !Object.prototype.hasOwnProperty.call(row, key)) throw new Error('no such column: ' + key);
      return row[key];
    }
    function truthy(v) {
      if (v == null) return false;
      if (typeof v === 'number') return v !== 0;
      if (typeof v === 'string') return v.length > 0 && v !== '0';
      return !!v;
    }
    function likeMatch(value, pattern) {
      const re = '^' + String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '[\\s\\S]*').replace(/_/g, '[\\s\\S]') + '$';
      return new RegExp(re, 'i').test(String(value == null ? '' : value));
    }
    function isNumeric(v) {
      if (typeof v === 'number') return isFinite(v);
      if (typeof v === 'string' && v.trim() !== '') return isFinite(Number(v));
      return false;
    }
    function compare(op, a, b) {
      if (op === 'LIKE') return likeMatch(a, b);
      if (a == null || b == null) return op === '!=' && a !== b;
      const num = isNumeric(a) && isNumeric(b);
      const x = num ? Number(a) : String(a);
      const y = num ? Number(b) : String(b);
      switch (op) {
        case '=': return x === y;
        case '!=': return x !== y;
        case '<': return x < y;
        case '>': return x > y;
        case '<=': return x <= y;
        case '>=': return x >= y;
      }
      throw new Error('unsupported operator: ' + op);
    }
    function evalExpr(e, row) {
      switch (e.type) {
        case 'or': return truthy(evalExpr(e.left, row)) || truthy(evalExpr(e.right, row));
        case 'and': return truthy(evalExpr(e.left, row)) && truthy(evalExpr(e.right, row));
        case 'not': return !truthy(evalExpr(e.expr, row));
        case 'isnull': {
          const v = evalValue(e.expr, row);
          return e.negate ? v != null : v == null;
        }
        case 'truthy': return truthy(evalValue(e.expr, row));
        case 'cmp': return compare(e.op, evalValue(e.left, row), evalValue(e.right, row));
      }
      throw new Error('bad expression');
    }
    function projectCols(sel, sample) {
      if (sel.cols.length === 1 && sel.cols[0].star) return Object.keys(sample || {});
      return sel.cols.map((c, i) => {
        if (c.star) return '*';
        if (c.col) return c.col;
        return 'col' + (i + 1);
      });
    }

    const first = parts[0];
    const firstRows = first.table ? db[first.table] : [{}];
    const headers = projectCols(first, firstRows[0] || {});
    const rows = [];
    parts.forEach((sel, idx) => {
      const table = sel.table ? db[sel.table] : [{}];
      const sample = table[0] || {};
      if (sel.cols.length === 1 && sel.cols[0].star && !sel.table) throw new Error('syntax error: SELECT * needs a table');
      let matched = table.filter((r) => (sel.where ? truthy(evalExpr(sel.where, r)) : true));
      if (sel.limit != null) matched = matched.slice(0, Math.max(0, sel.limit));
      matched.forEach((r) => {
        const out = {};
        if (sel.cols.length === 1 && sel.cols[0].star) {
          Object.assign(out, r);
        } else {
          sel.cols.forEach((c, i) => {
            if (c.star) { Object.assign(out, r); return; }
            const name = idx === 0 ? (c.col || headers[i] || ('col' + (i + 1))) : (headers[i] || ('col' + (i + 1)));
            out[name] = evalValue(c, r);
          });
        }
        rows.push(out);
      });
    });
    const columns = rows.length ? Object.keys(rows[0]) : headers.filter((h) => h !== '*');
    return { columns: columns, rows: rows };
  }

  function runSqlLogged(sql) {
    try {
      const res = sqlExec(sql, DB);
      logEntry('sql', sql, res.rows.length + ' rows');
      return { ok: true, columns: res.columns, rows: res.rows, query: sql };
    } catch (err) {
      logEntry('sql', sql, 'ERROR', true);
      return { ok: false, error: err.message || String(err), query: sql };
    }
  }

  /* ────────────────────────── SHA-256 / HMAC / Base64URL / JWT ────────────────────────── */
  const K256 = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
  function sha256(bytes) {
    const len = bytes.length;
    const total = Math.ceil((len + 9) / 64) * 64;
    const buf = new Uint8Array(total);
    buf.set(bytes);
    buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    const bits = len * 8;
    dv.setUint32(total - 8, Math.floor(bits / 0x100000000));
    dv.setUint32(total - 4, bits >>> 0);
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
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    const out = new Uint8Array(32);
    const odv = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) odv.setUint32(i * 4, H[i]);
    return out;
  }
  function hmacSha256(keyBytes, msgBytes) {
    let key = keyBytes;
    if (key.length > 64) key = sha256(key);
    const k = new Uint8Array(64);
    k.set(key);
    const inner = new Uint8Array(64 + msgBytes.length);
    const outer = new Uint8Array(64 + 32);
    for (let i = 0; i < 64; i++) { inner[i] = k[i] ^ 0x36; outer[i] = k[i] ^ 0x5c; }
    inner.set(msgBytes, 64);
    outer.set(sha256(inner), 64);
    return sha256(outer);
  }
  const te = new TextEncoder();
  const td = new TextDecoder();
  function b64uFromBytes(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64uToBytes(str) {
    let s = String(str).replace(/-/g, '+').replace(/_/g, '/');
    s += '='.repeat((4 - (s.length % 4)) % 4);
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function b64uJson(obj) { return b64uFromBytes(te.encode(JSON.stringify(obj))); }
  function hmacB64u(secret, signingInput) { return b64uFromBytes(hmacSha256(te.encode(secret), te.encode(signingInput))); }

  function issueUserJwt() {
    const now = Math.floor(Date.now() / 1000);
    const header = { alg: 'HS256', typ: 'JWT' };
    const payload = { sub: 'minji', uid: 1042, role: 'user', iat: now, exp: now + 86400, iss: 'nexus.store' };
    const h = b64uJson(header);
    const p = b64uJson(payload);
    return h + '.' + p + '.' + hmacB64u(JWT_SECRET, h + '.' + p);
  }
  function decodeJwt(token) {
    const parts = String(token || '').trim().split('.');
    if (parts.length !== 3) throw new Error('JWT는 header.payload.signature 3부분이어야 합니다.');
    let header, payload;
    try { header = JSON.parse(td.decode(b64uToBytes(parts[0]))); } catch (e) { throw new Error('Header를 Base64URL/JSON으로 디코딩할 수 없습니다.'); }
    try { payload = JSON.parse(td.decode(b64uToBytes(parts[1]))); } catch (e) { throw new Error('Payload를 Base64URL/JSON으로 디코딩할 수 없습니다.'); }
    return { header: header, payload: payload, signature: parts[2], parts: parts };
  }
  /* 취약한 검증기: alg를 토큰이 시키는 대로 믿고, none이면 서명 검증을 건너뛴다 */
  function verifyJwt(token) {
    const parts = String(token || '').trim().split('.');
    if (parts.length !== 3) return { ok: false, error: 'malformed_token' };
    let header, payload;
    try {
      header = JSON.parse(td.decode(b64uToBytes(parts[0])));
      payload = JSON.parse(td.decode(b64uToBytes(parts[1])));
    } catch (e) {
      return { ok: false, error: 'invalid_encoding' };
    }
    if (!header || typeof header !== 'object' || !payload || typeof payload !== 'object') {
      return { ok: false, error: 'invalid_token' };
    }
    if (header.alg === 'none') {
      if (parts[2] !== '') return { ok: false, error: 'alg=none 토큰에 서명이 붙어 있습니다.' };
    } else if (header.alg === 'HS256') {
      const expected = hmacB64u(JWT_SECRET, parts[0] + '.' + parts[1]);
      if (expected !== parts[2]) return { ok: false, error: 'invalid_signature' };
    } else {
      return { ok: false, error: 'unsupported_alg' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === 'number' && now > payload.exp) return { ok: false, error: 'token_expired' };
    return { ok: true, header: header, payload: payload, algNone: header.alg === 'none' };
  }

  /* ────────────────────────── 모의 주문 데이터 ────────────────────────── */
  const ORDERS = {
    1001: {
      orderId: 1001, owner: 'admin', status: '내부 점검',
      items: [{ name: 'NEXUS 내부 테스트 키트', qty: 1, price: 0 }],
      total: 0, orderedAt: '2026-12-01',
      memo: FLAG_IDOR,
    },
    1042: {
      orderId: 1042, owner: 'minji', status: '배송 중',
      items: [{ name: 'NEXUS K1 기계식 키보드', qty: 1, price: 89000 }],
      total: 89000, orderedAt: '2026-12-14',
      memo: '문 앞에 두고 벨 눌러주세요',
    },
    1043: {
      orderId: 1043, owner: 'minji', status: '결제 완료',
      items: [{ name: 'NEXUS H7 7-in-1 허브', qty: 1, price: 54000 }],
      total: 54000, orderedAt: '2026-12-15',
      memo: '-',
    },
  };

  /* ────────────────────────── 가상 서버 (모의 라우터) ────────────────────────── */
  const STATUS_TEXT = { 200: 'OK', 201: 'Created', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found' };

  function virtualFetch(rawPath, opts) {
    opts = opts || {};
    const t0 = performance.now();
    let input = String(rawPath == null ? '/' : rawPath).trim();
    if (!input) input = '/';
    if (/^https?:\/\//i.test(input)) {
      try { const u0 = new URL(input); input = u0.pathname + u0.search; } catch (e) { /* ignore */ }
    }
    if (input.charAt(0) !== '/') input = '/' + input;
    let u;
    try { u = new URL(input, 'https://nexus.store'); } catch (e) { u = new URL('https://nexus.store/'); }
    const pathname = u.pathname.replace(/\/+$/, '') || '/';
    const method = (opts.method || 'GET').toUpperCase();
    let status = 404;
    let contentType = 'application/json; charset=utf-8';
    let body;

    if (pathname === '/') {
      status = 200;
      contentType = 'text/html; charset=utf-8';
      body = '<!doctype html>\n<title>NEXUS STORE</title>\n<!-- 이 응답은 모의 서버입니다. 실제 HTML은 /tw-hub/sec-lab/ 의 "소스" 탭에서 보세요. -->\n<h1>NEXUS STORE</h1>';
    } else if (pathname === '/robots.txt') {
      status = 200;
      contentType = 'text/plain; charset=utf-8';
      body = 'User-agent: *\nDisallow: /admin\nDisallow: /debug/env\n\n# staging only — 배포 전 정리할 것\n';
    } else if (pathname === '/debug/env') {
      status = 200;
      body = {
        APP_NAME: 'nexus-store',
        NODE_ENV: 'staging',
        PORT: 3000,
        DB_URL: 'postgres://nexus_app:st4ging_db_pw@10.0.4.12:5432/nexus',
        JWT_SECRET: JWT_SECRET,
        TEST_ACCOUNT: 'qa_lead / nexus2026!',
        FLAG: FLAG_RECON,
        REMOTE_DEBUG: 'enabled',
      };
    } else if (pathname === '/admin') {
      status = 403;
      body = { error: 'Forbidden', message: '관리자 권한이 필요합니다.' };
    } else if (pathname === '/api/orders') {
      const idRaw = u.searchParams.get('id');
      if (idRaw === null || idRaw === '') {
        status = 400;
        body = { error: 'Bad Request', message: 'id 파라미터가 필요합니다. 예: /api/orders?id=1042' };
      } else if (!/^\d+$/.test(idRaw)) {
        status = 400;
        body = { error: 'Bad Request', message: 'id는 숫자여야 합니다.' };
      } else {
        const id = Number(idRaw);
        const order = Object.prototype.hasOwnProperty.call(ORDERS, id) ? ORDERS[id] : null;
        if (!order) {
          status = 404;
          body = { error: 'Not Found', message: '주문 ' + id + '을(를) 찾을 수 없습니다.' };
        } else {
          status = 200;
          body = order;
        }
      }
    } else if (pathname === '/api/admin/flag') {
      const token = typeof opts.token === 'string' ? opts.token : (lsGet(LS_JWT) || '');
      if (!token) {
        status = 401;
        body = { error: 'Unauthorized', message: 'Authorization: Bearer <JWT> 헤더가 필요합니다.' };
      } else {
        const v = verifyJwt(token);
        if (!v.ok) {
          status = 401;
          body = { error: 'Unauthorized', detail: v.error, message: '토큰 검증에 실패했습니다.' };
        } else if (v.payload.role !== 'admin') {
          status = 403;
          body = { error: 'Forbidden', role: v.payload.role == null ? null : v.payload.role, message: '관리자 role이 필요합니다.' };
        } else {
          status = 200;
          body = {
            ok: true, role: 'admin', sub: v.payload.sub == null ? null : v.payload.sub,
            token_alg: v.header.alg,
            flag: FLAG_JWT,
            message: '관리자 API 접근 허용',
          };
        }
      }
    } else if (pathname === '/api/auth/token') {
      status = 200;
      body = { tokenType: 'Bearer', token: lsGet(LS_JWT) || '', expiresIn: 86400 };
    } else {
      status = 404;
      body = { error: 'Not Found', path: u.pathname };
    }

    const ms = Math.max(1, Math.round(performance.now() - t0));
    const text = typeof body === 'string' ? body : JSON.stringify(body, null, 2);
    const resp = {
      status: status,
      statusText: STATUS_TEXT[status] || '',
      contentType: contentType,
      body: text,
      ms: ms,
      path: u.pathname + u.search,
      method: method,
    };
    if (!opts.silentLog) {
      logEntry(opts.logKind || 'http', method + ' ' + resp.path, String(status), status >= 400);
    }
    return resp;
  }

  /* ────────────────────────── 상태 & 진행률 ────────────────────────── */
  const state = {
    view: 'site',
    labTab: 'missions',
    inspTab: 'network',
    defSel: 'recon',
    solved: {},
    hints: {},
    cart: 0,
    jwtInit: false,
  };

  function loadProgress() {
    try {
      const raw = lsGet(LS_PROG);
      const o = raw ? JSON.parse(raw) : null;
      state.solved = (o && o.solved && typeof o.solved === 'object') ? o.solved : {};
      state.hints = (o && o.hints && typeof o.hints === 'object') ? o.hints : {};
    } catch (e) {
      state.solved = {};
      state.hints = {};
    }
  }
  function saveProgress() {
    lsSet(LS_PROG, JSON.stringify({ solved: state.solved, hints: state.hints }));
  }
  function solvedCount() {
    return MISSIONS.filter((m) => state.solved[m.id]).length;
  }
  function updateProgressUI() {
    const n = solvedCount();
    const c = $('#solvedCount');
    if (c) c.textContent = String(n);
    const bar = $('#solvedBar');
    if (bar) bar.style.width = (n / MISSIONS.length * 100) + '%';
    const banner = $('#clearBanner');
    if (banner) banner.hidden = n < MISSIONS.length;
    document.body.dataset.solved = String(n);
  }

  /* ────────────────────────── 미션 정의 ────────────────────────── */
  const MISSIONS = [
    {
      id: 'recon', no: 1, title: '정보 노출 · 소스 정찰', cat: 'Recon', short: '정보 노출',
      flag: FLAG_RECON,
      brief: 'NEXUS STORE 어딘가에 배포 전 정리하지 않은 디버그 흔적이 남아 있습니다. 페이지 소스와 `robots.txt`를 살펴 숨은 엔드포인트를 찾고, 거기서 플래그를 확인하세요.',
      hints: [
        "인스펙터의 '소스' 탭에서 모의 사이트 하단 주석을 읽어 보세요. HTML 주석과 `window.__NEXUS_CONFIG`가 그대로 노출되어 있습니다.",
        "`robots.txt`는 인스펙터 '네트워크' 탭에서 요청할 수 있습니다. Disallow 목록에 단서가 있습니다.",
        "`/debug/env`를 요청하면 스테이징 환경 변수가 JSON으로 돌아옵니다. FLAG 항목을 그대로 제출하세요.",
      ],
      where: { label: '인스펙터 → 네트워크 열기', act: 'inspector', tab: 'network' },
      lesson: '디버그 엔드포인트는 운영 빌드에서 제거하고, robots.txt에 내부 경로 목록을 남기지 않습니다.',
      vuln: [
        '// VULN — 인증 없이 env 전체를 그대로 반환',
        "app.get('/debug/env', (req, res) => {",
        '  res.json(process.env);',
        '  // DB_URL, JWT_SECRET, FLAG ...',
        '});',
      ].join('\n'),
      patched: [
        '// PATCHED — 운영에서는 끄고, 필요하면 관리자만',
        "if (process.env.NODE_ENV !== 'production') {",
        "  app.get('/debug/env', requireAdmin, (req, res) => {",
        '    res.json({ env: process.env.NODE_ENV });',
        '  });',
        '}',
      ].join('\n'),
    },
    {
      id: 'sqli', no: 2, title: 'SQL 인젝션 · 로그인 우회', cat: 'Injection', short: 'SQL 인젝션',
      flag: FLAG_SQLI,
      brief: '로그인 폼의 쿼리는 입력값을 문자열 그대로 이어 붙여 만듭니다. 아이디 칸에 주입 구문을 넣어 `admin` 계정의 비밀 메모(플래그)를 빼내세요.',
      hints: [
        "아이디에 작은따옴표(`'`)를 넣어 보세요. 실행된 쿼리에서 WHERE 조건이 깨지는지 확인할 수 있습니다.",
        "아이디에 `' OR '1'='1' --`를 넣으면 뒤의 비밀번호 조건이 주석(`--`)으로 사라집니다.",
        "`admin' --`를 아이디에 넣고 비밀번호는 비워 두어도 됩니다. 결과 표의 `memo` 열을 확인하세요.",
      ],
      where: { label: 'NEXUS STORE 로그인 열기', act: 'login' },
      lesson: '사용자 입력은 쿼리 문자열이 아니라 플레이스홀더 바인딩 파라미터로 전달하고, 비밀번호는 해시로 비교합니다.',
      vuln: [
        '// VULN — 입력을 그대로 이어 붙인 쿼리',
        'const q = "SELECT id, username, role, memo FROM users " +',
        '  "WHERE username = \'" + id + "\' " +',
        '  "AND password = \'" + pw + "\'";',
        'const rows = db.query(q);',
      ].join('\n'),
      patched: [
        '// PATCHED — 바인딩 + 비밀번호 해시 비교',
        'const [rows] = await db.query(',
        "  'SELECT id, username, role FROM users ' +",
        "  'WHERE username = ? LIMIT 1', [id]",
        ');',
        'if (!rows[0] ||',
        '    !(await bcrypt.compare(pw, rows[0].password_hash))) {',
        "  return res.status(401).json({ error: 'invalid' });",
        '}',
      ].join('\n'),
    },
    {
      id: 'xss', no: 3, title: 'XSS · 리뷰 게시판', cat: 'XSS', short: 'XSS',
      flag: FLAG_XSS,
      brief: '리뷰·문의 게시판은 입력한 HTML을 그대로 렌더링하는 척합니다. 실제로 실행되는 대신 샌드박스에서 스크립트 실행이 시뮬레이션됩니다. 스크립트 패턴을 등록해 플래그를 얻으세요.',
      hints: [
        '내용 칸에 `<script>alert(1)</script>`나 `<img src=x onerror=alert(1)>` 같은 태그를 넣어 보세요.',
        '`onerror`·`onload` 같은 이벤트 속성이나 `javascript:` 링크도 스크립트로 처리됩니다.',
        "등록 후 뜨는 'nexus.store 내용' 시뮬레이션 창의 샌드박스 로그에 FLAG가 표시됩니다.",
      ],
      where: { label: 'NEXUS STORE 리뷰 게시판으로', act: 'scroll', target: 'nx-reviews' },
      lesson: '사용자 입력은 textContent로 텍스트만 넣고, 불가피한 HTML은 신뢰된 살균기와 CSP로 막습니다.',
      vuln: [
        '// VULN — 사용자 입력을 HTML로 해석',
        'reviewList.innerHTML +=',
        '  `<li>${review.content}</li>`;',
      ].join('\n'),
      patched: [
        '// PATCHED — 텍스트로만 렌더링',
        '// HTML이 필요하면 정제(DOMPurify) + CSP',
        "const li = document.createElement('li');",
        'li.textContent = review.content;',
        'reviewList.appendChild(li);',
      ].join('\n'),
    },
    {
      id: 'bac', no: 4, title: '접근 제어 우회 · 세션 변조', cat: 'Broken Access Control', short: '접근 제어',
      flag: FLAG_BAC,
      brief: '이 사이트는 관리자 여부를 브라우저 `localStorage` 값 하나로 판단합니다. 인스펙터의 스토리지 탭(또는 브라우저 DevTools 콘솔)에서 `nexus_user_role`을 `admin`으로 바꿔 관리자 메뉴를 여세요.',
      hints: [
        '인스펙터 → 스토리지 탭에서 `nexus_user_role` 값이 `guest`로 저장되어 있는 걸 볼 수 있습니다.',
        "값을 `admin`으로 바꿔 저장하세요. 실제 DevTools 콘솔에서는 `localStorage.setItem('nexus_user_role','admin')`으로도 됩니다.",
        '저장하면 스토어 상단 메뉴에 "관리자" 항목이 나타납니다. 눌러서 대시보드의 플래그를 확인하세요.',
      ],
      where: { label: '인스펙터 → 스토리지 열기', act: 'inspector', tab: 'storage' },
      lesson: '화면에서 숨기는 것과 접근을 막는 것은 다릅니다. 관리자 기능은 서버 세션과 권한으로 매번 확인합니다.',
      vuln: [
        '// VULN — 클라이언트 저장소 값을 그대로 신뢰',
        "const role = localStorage.getItem('nexus_user_role');",
        "if (role === 'admin') showAdminMenu();",
      ].join('\n'),
      patched: [
        '// PATCHED — 권한은 서버 세션에서 확인',
        "app.get('/admin', requireLogin, (req, res) => {",
        "  if (req.session.user?.role !== 'admin') {",
        '    return res.status(403).end();',
        '  }',
        "  res.render('admin');",
        '});',
      ].join('\n'),
    },
    {
      id: 'idor', no: 5, title: 'IDOR · 주문 조회', cat: 'Broken Access Control', short: 'IDOR',
      flag: FLAG_IDOR,
      brief: '주문 조회 API는 요청한 주문이 내 것인지 확인하지 않습니다. 내 주문 1042번 대신 다른 번호를 요청해 관리자 주문의 비밀 메모를 읽어내세요.',
      hints: [
        '내 주문 1042 응답과 요청 로그에서 요청 형식 `GET /api/orders?id=1042`를 확인하세요.',
        '주문 번호는 1001부터 순차 발급됩니다. 인스펙터 네트워크 탭 주소창이나 주문 조회의 번호 칸을 `1001`로 바꿔 요청해 보세요.',
        '`GET /api/orders?id=1001` 응답의 `memo`에 플래그가 들어 있습니다.',
      ],
      where: { label: 'NEXUS STORE 주문 조회로', act: 'scroll', target: 'nx-orders' },
      lesson: '객체 번호를 바꿔도 남의 데이터가 나오지 않도록, 조회 조건에 항상 소유자(또는 권한)를 함께 겁니다.',
      vuln: [
        '// VULN — id만 보고 돌려준다 (소유자 확인 없음)',
        "app.get('/api/orders', (req, res) => {",
        '  const order = orders.find(',
        '    o => o.orderId === Number(req.query.id)',
        '  );',
        '  res.json(order);',
        '});',
      ].join('\n'),
      patched: [
        '// PATCHED — 내 주문만 조회',
        "app.get('/api/orders', auth, (req, res) => {",
        '  const order = orders.find(o =>',
        '    o.orderId === Number(req.query.id) &&',
        '    o.ownerId === req.user.id',
        '  );',
        '  if (!order) return res.status(404).end();',
        '  res.json(order);',
        '});',
      ].join('\n'),
    },
    {
      id: 'jwt', no: 6, title: 'JWT 토큰 변조', cat: 'Authentication', short: 'JWT',
      flag: FLAG_JWT,
      brief: '관리자 API는 Authorization 헤더의 JWT를 확인합니다. 서버는 헤더의 `alg`를 그대로 믿고, 서명 비밀키도 약합니다. 토큰의 `role`을 `admin`으로 바꿔 다시 서명하고 관리자 API를 통과하세요.',
      hints: [
        '인스펙터 → JWT 탭에서 현재 토큰을 디코딩해 payload의 `role`이 `user`인지 확인하세요.',
        "payload의 `role`을 `admin`으로 바꾸고, `alg`를 `none`으로 선택한 뒤 서명을 비운 채 재서명하세요.",
        "HS256을 유지하려면 `/debug/env`에 노출된 `JWT_SECRET`(`nexus-dev-secret`)으로 서명하면 됩니다. 재서명 후 '관리자 API 호출'을 누르세요.",
      ],
      where: { label: '인스펙터 → JWT 열기', act: 'inspector', tab: 'jwt' },
      lesson: 'alg는 서버가 허용 목록으로 고정하고 none은 거부합니다. 서명 키는 충분히 길게 두고 주기적으로 교체합니다.',
      vuln: [
        '// VULN — alg를 토큰이 시키는 대로 믿는다',
        "const [h, p, s] = token.split('.');",
        'const header = JSON.parse(b64urlDecode(h));',
        "if (header.alg === 'none') {",
        '  // 서명 검증을 건너뛴다',
        '  return JSON.parse(b64urlDecode(p));',
        '}',
        "if (!verifyHmac(h + '.' + p, s, WEAK_SECRET)) {",
        "  throw new Error('bad sig');",
        '}',
      ].join('\n'),
      patched: [
        '// PATCHED — 허용 알고리즘 고정, none 거부',
        'const payload = jwt.verify(token, PUBLIC_KEY, {',
        "  algorithms: ['RS256'],",
        "  issuer: 'nexus.store',",
        '});',
        "if (payload.role !== 'admin') {",
        '  return res.status(403).end();',
        '}',
      ].join('\n'),
    },
  ];
  function missionById(id) { return MISSIONS.find((m) => m.id === id) || null; }

  /* ────────────────────────── 미션 UI ────────────────────────── */
  function renderMissions() {
    const list = $('#missionList');
    if (!list) return;
    list.textContent = '';
    MISSIONS.forEach((m, idx) => {
      const solved = !!state.solved[m.id];
      const revealed = Number(state.hints[m.id] || 0);

      const det = document.createElement('details');
      det.className = 'mission' + (solved ? ' solved' : '');
      det.dataset.id = m.id;
      if (idx === 0 && !solved) det.open = true;

      const sum = document.createElement('summary');
      sum.className = 'm-sum';
      const no = document.createElement('span');
      no.className = 'm-no';
      no.textContent = pad2(m.no);
      const titles = document.createElement('span');
      titles.className = 'm-titles';
      const tt = document.createElement('b');
      tt.className = 'm-title';
      tt.textContent = m.title;
      const cc = document.createElement('small');
      cc.className = 'm-cat';
      cc.textContent = m.cat;
      titles.append(tt, cc);
      const st = document.createElement('span');
      st.className = 'm-status';
      st.textContent = solved ? '완료' : '미완료';
      sum.append(no, titles, st);

      const body = document.createElement('div');
      body.className = 'm-body';

      const brief = document.createElement('p');
      brief.className = 'm-brief';
      setRichText(brief, m.brief);

      const actions = document.createElement('div');
      actions.className = 'm-actions';
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'lab-btn sm m-go';
      go.textContent = m.where.label + ' →';
      actions.append(go);

      const hints = document.createElement('div');
      hints.className = 'm-hints';
      m.hints.forEach((h, i) => {
        const hb = document.createElement('button');
        hb.type = 'button';
        hb.className = 'hint-btn' + (i < revealed ? ' revealed' : '');
        hb.dataset.hint = String(i);
        if (i < revealed) { hb.textContent = '힌트 ' + (i + 1) + ' ✓'; hb.disabled = true; }
        else { hb.textContent = '힌트 ' + (i + 1) + ' 보기'; hb.disabled = i > revealed; }
        const ht = document.createElement('p');
        ht.className = 'hint-text';
        ht.dataset.hintText = String(i);
        ht.textContent = h;
        ht.hidden = i >= revealed;
        hints.append(hb, ht);
      });

      const form = document.createElement('form');
      form.className = 'flag-form';
      form.noValidate = true;
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'flag-input';
      input.placeholder = 'FLAG{...}';
      input.autocomplete = 'off';
      input.autocapitalize = 'off';
      input.spellcheck = false;
      input.setAttribute('aria-label', m.title + ' 플래그');
      const submit = document.createElement('button');
      submit.type = 'submit';
      submit.className = 'lab-btn primary';
      submit.textContent = '제출';
      form.append(input, submit);
      form.hidden = solved;

      const msg = document.createElement('p');
      msg.className = 'flag-msg';
      msg.setAttribute('role', 'status');

      const box = document.createElement('div');
      box.className = 'solved-box';
      box.hidden = !solved;
      const binfo = document.createElement('div');
      const bs = document.createElement('span');
      bs.textContent = '통과한 플래그';
      const bc = document.createElement('code');
      bc.textContent = m.flag;
      binfo.append(bs, bc);
      const bcopy = document.createElement('button');
      bcopy.type = 'button';
      bcopy.className = 'copy-btn m-copy-flag';
      bcopy.dataset.copy = m.flag;
      bcopy.textContent = '복사';
      box.append(binfo, bcopy);

      const def = document.createElement('div');
      def.className = 'm-def';
      const defBtn = document.createElement('button');
      defBtn.type = 'button';
      defBtn.className = 'link-btn m-def-btn';
      defBtn.textContent = '방어 코드 보기 →';
      def.append(defBtn);

      body.append(brief, actions, hints, form, msg, box, def);
      det.append(sum, body);
      list.appendChild(det);
    });
  }

  function revealHint(btn) {
    const det = btn.closest('.mission');
    const m = missionById(det.dataset.id);
    if (!m) return;
    const level = Number(btn.dataset.hint);
    const cur = Number(state.hints[m.id] || 0);
    if (level !== cur) return; // 순서대로만
    state.hints[m.id] = level + 1;
    saveProgress();
    btn.classList.add('revealed');
    btn.textContent = '힌트 ' + (level + 1) + ' ✓';
    btn.disabled = true;
    const ht = det.querySelector('[data-hint-text="' + level + '"]');
    if (ht) ht.hidden = false;
    const next = det.querySelector('.hint-btn[data-hint="' + (level + 1) + '"]');
    if (next) next.disabled = false;
  }

  function handleFlagSubmit(form) {
    const det = form.closest('.mission');
    const m = missionById(det.dataset.id);
    if (!m) return;
    const input = $('.flag-input', form);
    const msg = $('.flag-msg', det);
    const val = input.value.trim();
    if (state.solved[m.id]) {
      msg.className = 'flag-msg ok';
      msg.textContent = '이미 완료한 미션입니다.';
      toast('이미 완료한 미션입니다.');
      return;
    }
    if (!val) {
      msg.className = 'flag-msg err';
      msg.textContent = '플래그를 먼저 입력하세요.';
      toast('플래그를 입력하세요.', 'err');
      input.focus();
      return;
    }
    if (!/^FLAG\{[^}]+\}$/i.test(val)) {
      msg.className = 'flag-msg err';
      msg.textContent = '형식이 맞지 않습니다. FLAG{...} 형식으로 입력하세요.';
      toast('플래그 형식이 아닙니다.', 'err');
      input.focus();
      return;
    }
    if (val.toLowerCase() === m.flag.toLowerCase()) {
      state.solved[m.id] = true;
      saveProgress();
      det.classList.add('solved');
      const st = $('.m-status', det);
      if (st) st.textContent = '완료';
      form.hidden = true;
      const box = $('.solved-box', det);
      if (box) box.hidden = false;
      msg.className = 'flag-msg ok';
      msg.textContent = '통과 — ' + m.title + ' 완료';
      logEntry('http', 'POST /api/ctf/verify (' + m.id + ')', '200');
      updateProgressUI();
      const n = solvedCount();
      toast(n === MISSIONS.length ? '6 / 6 완료 — 모든 미션을 클리어했습니다!' : '미션 ' + m.no + ' 완료! (' + n + '/6)', 'ok');
    } else {
      msg.className = 'flag-msg err';
      msg.textContent = '플래그가 일치하지 않습니다. 다시 확인하세요.';
      toast('플래그가 일치하지 않습니다.', 'err');
      input.select();
    }
  }

  /* ────────────────────────── 사이트: 상품 ────────────────────────── */
  function cardEl(row) {
    const meta = PRODUCT_META[row.id] || { glyph: 'box', tint: 'linear-gradient(145deg,#eef1f6,#f7f9fc)' };
    const card = document.createElement('article');
    card.className = 'nx-card';
    const thumb = document.createElement('div');
    thumb.className = 'nx-thumb';
    thumb.style.background = meta.tint;
    thumb.innerHTML = GLYPHS[meta.glyph] || GLYPHS.box; // 정적 아이콘만
    const info = document.createElement('div');
    info.className = 'nx-card-info';
    const tag = document.createElement('span');
    tag.className = 'nx-tag';
    tag.textContent = row.tag == null ? '' : String(row.tag);
    const h3 = document.createElement('h3');
    h3.textContent = row.name == null ? '(이름 없음)' : String(row.name);
    const prow = document.createElement('div');
    prow.className = 'nx-price-row';
    const price = document.createElement('b');
    price.textContent = typeof row.price === 'number' ? fmtPrice(row.price) : String(row.price == null ? '-' : row.price);
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'nx-btn sm nx-add';
    add.textContent = '담기';
    if (row.id != null) add.dataset.id = String(row.id);
    prow.append(price, add);
    info.append(tag, h3, prow);
    card.append(thumb, info);
    return card;
  }

  function renderProductGrid(rows, title, metaText) {
    const grid = $('#productGrid');
    grid.textContent = '';
    rows.forEach((r) => grid.appendChild(cardEl(r)));
    $('#productsTitle').textContent = title;
    $('#productsMeta').textContent = metaText;
    $('#productEmpty').hidden = rows.length > 0;
  }

  function handleSearch(ev) {
    if (ev) ev.preventDefault();
    const input = $('#searchInput');
    const q = input.value.trim();
    const echo = $('#searchEcho');
    const sqlCode = $('#searchSql');
    if (!q) {
      echo.hidden = true;
      echo.classList.remove('err');
      renderProductGrid(DB.products, '전체 상품', DB.products.length + '개');
      return;
    }
    const sql = "SELECT id, name, price, tag FROM products WHERE name LIKE '%" + q + "%'";
    const res = runSqlLogged(sql);
    echo.hidden = false;
    if (!res.ok) {
      echo.classList.add('err');
      sqlCode.textContent = sql + '\n-- 오류: ' + res.error;
      toast('쿼리 오류가 발생했습니다. SQL 에코를 확인하세요.', 'err');
      return;
    }
    echo.classList.remove('err');
    sqlCode.textContent = sql;
    renderProductGrid(res.rows, '검색 결과', res.rows.length + '개');
    toast(res.rows.length ? '검색 결과 ' + res.rows.length + '건' : '검색 결과가 없습니다.', res.rows.length ? 'ok' : '');
  }

  /* ────────────────────────── 사이트: 로그인 (SQLi) ────────────────────────── */
  function openLogin() {
    const dlg = $('#loginDialog');
    if (!dlg) return;
    const resBox = $('#loginResult');
    if (resBox) resBox.hidden = true;
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute('open', '');
    }
    setTimeout(() => { const u = $('#loginUser'); if (u) u.focus(); }, 30);
  }
  function closeLogin() {
    const dlg = $('#loginDialog');
    if (!dlg) return;
    if (typeof dlg.close === 'function') { if (dlg.open) dlg.close(); }
    else dlg.removeAttribute('open');
  }
  function handleLoginSubmit(ev) {
    ev.preventDefault();
    const u = $('#loginUser').value;
    const p = $('#loginPass').value;
    const sql = "SELECT id, username, role, memo FROM users WHERE username = '" + u + "' AND password = '" + p + "'";
    const res = runSqlLogged(sql);
    $('#loginResult').hidden = false;
    $('#loginSql').textContent = sql;
    const out = $('#loginOut');
    out.textContent = '';

    if (!res.ok) {
      const err = document.createElement('p');
      err.className = 'login-err';
      err.textContent = 'SQL 오류: ' + res.error;
      out.appendChild(err);
      toast('SQL 오류가 발생했습니다. 실행된 쿼리를 확인하세요.', 'err');
      return;
    }
    if (!res.rows.length) {
      const none = document.createElement('p');
      none.className = 'login-err';
      none.textContent = '일치하는 계정이 없습니다.';
      out.appendChild(none);
      toast('일치하는 계정이 없습니다.', 'err');
      return;
    }
    const ok = document.createElement('p');
    ok.className = 'login-ok';
    const first = res.rows[0];
    ok.textContent = '로그인 성공 — ' + res.rows.length + '개 계정 일치 (첫 행: ' + (first.username == null ? '?' : first.username) + ' / ' + (first.role == null ? '?' : first.role) + ')';
    const wrap = document.createElement('div');
    wrap.className = 'res-table-wrap';
    const table = document.createElement('table');
    table.className = 'res-table';
    const thead = document.createElement('thead');
    const trh = document.createElement('tr');
    res.columns.forEach((c) => {
      const th = document.createElement('th');
      th.textContent = c;
      trh.appendChild(th);
    });
    thead.appendChild(trh);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    res.rows.forEach((r) => {
      const tr = document.createElement('tr');
      res.columns.forEach((c) => {
        const td = document.createElement('td');
        const val = r[c] == null ? '' : String(r[c]);
        td.textContent = val;
        if (/FLAG\{/i.test(val)) td.className = 'flagcell';
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    out.append(ok, wrap);
    toast(res.rows.length > 1 ? '여러 계정이 반환되었습니다 — 결과 표를 확인하세요.' : '로그인 성공', 'ok');
  }

  /* ────────────────────────── 사이트: 리뷰 · XSS 샌드박스 ────────────────────────── */
  const reviews = [
    { name: '민지', time: '2026-12-14', text: 'K1 키보드 적축으로 받았습니다. 키압이 가볍고 소음이 적어요.' },
    { name: 'desk_setup', time: '2026-12-15', text: 'H7 허브는 발열이 거의 없습니다. 모니터 암에 붙여 썼어요.' },
    { name: '정훈', time: '2026-12-15', text: 'C3 도킹스테이션 듀얼 모니터 잘 됩니다. 동봉 케이블이 조금 짧아요.' },
  ];

  function renderReviewItem(rv) {
    const li = document.createElement('li');
    li.className = 'nx-review';
    const top = document.createElement('div');
    top.className = 'nx-review-top';
    const nm = document.createElement('b');
    nm.textContent = rv.name || '익명';
    const tm = document.createElement('small');
    tm.textContent = rv.time || '';
    top.append(nm, tm);
    if (rv.xss) {
      const badge = document.createElement('span');
      badge.className = 'nx-xss-badge';
      badge.textContent = '⚠ 샌드박스 실행 시뮬레이션';
      top.appendChild(badge);
    }
    const p = document.createElement('p');
    p.textContent = rv.text; // 항상 텍스트로만 — 실행하지 않음
    li.append(top, p);
    return li;
  }
  function renderReviews() {
    const list = $('#reviewList');
    if (!list) return;
    list.textContent = '';
    reviews.forEach((rv) => list.appendChild(renderReviewItem(rv)));
    const count = $('#reviewCount');
    if (count) count.textContent = String(reviews.length);
  }

  function analyzeXss(input) {
    const findings = [];
    let doc;
    try { doc = new DOMParser().parseFromString(String(input), 'text/html'); } catch (e) { return findings; }
    doc.querySelectorAll('script').forEach((s) => {
      findings.push({ pattern: '<script>', code: (s.textContent || s.getAttribute('src') || '').trim() });
    });
    doc.querySelectorAll('*').forEach((el) => {
      const tag = el.tagName.toLowerCase();
      Array.from(el.attributes).forEach((attr) => {
        const n = attr.name.toLowerCase();
        if (n.indexOf('on') === 0) {
          findings.push({ pattern: '<' + tag + ' ' + n + '>', code: attr.value.trim() });
        } else if ((n === 'href' || n === 'src' || n === 'xlink:href' || n === 'action') && /^\s*javascript:/i.test(attr.value)) {
          findings.push({ pattern: '<' + tag + ' ' + n + '="javascript:">', code: attr.value.replace(/^\s*javascript:/i, '').trim() });
        }
      });
      if (tag === 'iframe' || tag === 'object' || tag === 'embed') {
        findings.push({ pattern: '<' + tag + '>', code: (el.getAttribute('src') || el.getAttribute('data') || '').trim() });
      }
    });
    if (!findings.length && /<\s*script/i.test(input)) {
      findings.push({ pattern: '<script>', code: '' });
    }
    return findings;
  }

  function sessionCookieValue() {
    const m = document.cookie.match(/(?:^|;\s*)nexus_session=([^;]+)/);
    return m ? m[1] : 'guest_000000';
  }

  function showXssDialog(findings) {
    $('#xssPattern').textContent = findings.map((f) => f.pattern).join(', ');
    $('#xssCode').textContent = findings[0].code ? findings[0].code.slice(0, 160) : '(빈 코드)';
    $('#xssLog').textContent = [
      '[sandbox] 브라우저 DOM 파서가 스크립트 실행을 시뮬레이션했습니다.',
      '[sandbox] origin = "https://nexus.store"',
      '[sandbox] document.cookie = "nexus_session=' + sessionCookieValue() + '"',
      '[sandbox] alert("XSS") → 가상 대화상자 1회 표시',
      '[sandbox] ' + FLAG_XSS,
    ].join('\n');
    const ov = $('#xssOverlay');
    ov.hidden = false;
    setTimeout(() => { const b = $('#xssOkBtn'); if (b) b.focus(); }, 20);
  }
  function hideXssDialog(showToast) {
    const ov = $('#xssOverlay');
    if (!ov || ov.hidden) return;
    ov.hidden = true;
    if (showToast) toast('샌드박스 시뮬레이션이 끝났습니다. 플래그를 미션 카드에 제출하세요.', 'ok');
    const ta = $('#reviewText');
    if (ta) ta.focus();
  }

  function handleReviewSubmit(ev) {
    ev.preventDefault();
    const nameEl = $('#reviewName');
    const textEl = $('#reviewText');
    const text = textEl.value.trim();
    if (!text) {
      toast('리뷰 내용을 입력하세요.', 'err');
      textEl.focus();
      return;
    }
    const findings = analyzeXss(text);
    const rv = {
      name: nameEl.value.trim() || '익명',
      time: new Date().toLocaleDateString('ko-KR'),
      text: text,
      xss: findings.length > 0,
    };
    reviews.push(rv);
    const list = $('#reviewList');
    list.appendChild(renderReviewItem(rv));
    const count = $('#reviewCount');
    if (count) count.textContent = String(reviews.length);
    textEl.value = '';
    logEntry('http', 'POST /api/reviews (' + text.length + '자)', '201');
    if (findings.length) {
      logEntry('xss', '샌드박스 스크립트 실행 시뮬레이션', findings.length + ' pattern');
      showXssDialog(findings);
    } else {
      toast('리뷰를 등록했습니다.', 'ok');
    }
  }

  /* ────────────────────────── 사이트: 주문 조회 (IDOR) ────────────────────────── */
  let lastOrderResp = null;
  function lookupOrder(idRaw, opts) {
    opts = opts || {};
    const raw = String(idRaw == null ? '' : idRaw).trim();
    const path = '/api/orders?id=' + encodeURIComponent(raw);
    $('#orderReq').textContent = 'GET ' + path;
    const resp = virtualFetch(path);
    lastOrderResp = resp;
    $('#orderResp').textContent = resp.body;
    if (!opts.quiet) {
      if (resp.status === 200) toast('주문 ' + raw + ' 조회 완료', 'ok');
      else if (resp.status === 404) toast('주문 ' + raw + '을(를) 찾을 수 없습니다.', 'err');
      else toast('요청 오류: ' + resp.status + ' ' + resp.statusText, 'err');
    }
    return resp;
  }

  /* ────────────────────────── 인스펙터: 네트워크 ────────────────────────── */
  let lastNetResp = null;
  function doNetRequest(rawPath) {
    const p = String(rawPath == null ? '' : rawPath).trim() || '/';
    const resp = virtualFetch(p);
    lastNetResp = resp;
    $('#netPath').value = p;
    const st = $('#netStatus');
    st.textContent = resp.status + ' ' + resp.statusText;
    st.classList.remove('ok', 'bad');
    st.classList.add(resp.status < 400 ? 'ok' : 'bad');
    $('#netMeta').textContent = resp.contentType.split(';')[0] + ' · ' + resp.ms + 'ms';
    $('#netResp').textContent = resp.body;
    $$('#netChips .chip').forEach((c) => c.classList.toggle('on', c.dataset.path === p));
    toast(resp.status < 400 ? '응답 ' + resp.status + ' ' + resp.statusText : '응답 ' + resp.status + ' ' + resp.statusText, resp.status < 400 ? 'ok' : '');
    return resp;
  }

  /* ────────────────────────── 인스펙터: 스토리지 ────────────────────────── */
  function renderStorage() {
    const table = $('#storageTable');
    if (!table) return;
    table.textContent = '';
    let keys = [];
    try {
      for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    } catch (e) { /* ignore */ }
    keys.sort((a, b) => {
      if (a === LS_ROLE) return -1;
      if (b === LS_ROLE) return 1;
      return a.localeCompare(b);
    });
    if (!keys.length) {
      const p = document.createElement('p');
      p.className = 'lab-note';
      p.textContent = 'localStorage가 비어 있습니다.';
      table.appendChild(p);
    }
    keys.forEach((k) => {
      const v = lsGet(k) || '';
      const row = document.createElement('div');
      row.className = 'store-row' + (k === LS_ROLE ? ' hl' : '');
      const keyLine = document.createElement('div');
      keyLine.className = 'store-key';
      const code = document.createElement('code');
      code.textContent = k;
      keyLine.appendChild(code);
      if (k === LS_ROLE) {
        const hint = document.createElement('span');
        hint.className = 'store-hint';
        hint.textContent = '권한 판단에 사용됨';
        keyLine.appendChild(hint);
      }
      const val = document.createElement('div');
      val.className = 'store-val';
      val.textContent = v.length > 180 ? v.slice(0, 180) + '…' : v;
      const actions = document.createElement('div');
      actions.className = 'store-actions';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'lab-btn sm';
      edit.textContent = '수정';
      edit.addEventListener('click', () => {
        actions.textContent = '';
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.value = v;
        inp.setAttribute('aria-label', k + ' 값');
        inp.autocomplete = 'off';
        inp.autocapitalize = 'off';
        inp.spellcheck = false;
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'lab-btn primary sm';
        save.textContent = '저장';
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'lab-btn sm';
        cancel.textContent = '취소';
        save.addEventListener('click', () => {
          const nv = inp.value;
          if (!lsSet(k, nv)) { toast('저장에 실패했습니다.', 'err'); return; }
          if (k === LS_ROLE) syncRole(true); else if (k === LS_JWT) refreshJwtTab();
          else if (k === LS_PROG) { loadProgress(); renderMissions(); updateProgressUI(); }
          renderStorage();
          toast('저장했습니다: ' + k, 'ok');
        });
        cancel.addEventListener('click', () => renderStorage());
        inp.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') { ev.preventDefault(); save.click(); }
          else if (ev.key === 'Escape') { ev.preventDefault(); renderStorage(); }
        });
        actions.append(inp, save, cancel);
        inp.focus();
      });
      actions.appendChild(edit);
      row.append(keyLine, val, actions);
      table.appendChild(row);
    });
    const cb = $('#cookieBox');
    if (cb) cb.textContent = document.cookie ? document.cookie.split('; ').join('\n') : '(쿠키 없음)';
  }

  /* ────────────────────────── 인스펙터: JWT ────────────────────────── */
  function refreshJwtTab() {
    let token = lsGet(LS_JWT);
    if (!token) { token = issueUserJwt(); lsSet(LS_JWT, token); }
    const box = $('#jwtTokenBox');
    if (box) box.textContent = token;
    try {
      const d = decodeJwt(token);
      $('#jwtHeader').value = JSON.stringify(d.header, null, 2);
      $('#jwtPayload').value = JSON.stringify(d.payload, null, 2);
      const algSel = $('#jwtAlg');
      if (algSel && (d.header.alg === 'HS256' || d.header.alg === 'none')) algSel.value = d.header.alg;
    } catch (e) {
      $('#jwtHeader').value = '';
      $('#jwtPayload').value = '디코딩 오류: ' + e.message;
      toast('현재 토큰을 디코딩할 수 없습니다: ' + e.message, 'err');
    }
    state.jwtInit = true;
  }
  function ensureJwtInit() {
    if (!state.jwtInit) refreshJwtTab();
  }
  function newJwtToken() {
    const token = issueUserJwt();
    lsSet(LS_JWT, token);
    refreshJwtTab();
    const st = $('#jwtApiStatus');
    if (st) { st.textContent = '관리자 API 응답'; st.className = 'resp-status'; }
    const rp = $('#jwtApiResp');
    if (rp) rp.textContent = "'재서명 적용' 후 '관리자 API 호출'을 누르면 응답이 표시됩니다.";
    toast('새 사용자 토큰을 발급했습니다. (role: user)', 'ok');
  }
  function resignJwt() {
    let header, payload;
    try { header = JSON.parse($('#jwtHeader').value); } catch (e) { toast('Header JSON이 올바르지 않습니다.', 'err'); return; }
    try { payload = JSON.parse($('#jwtPayload').value); } catch (e) { toast('Payload JSON이 올바르지 않습니다.', 'err'); return; }
    if (!header || typeof header !== 'object' || Array.isArray(header)) { toast('Header는 JSON 객체여야 합니다.', 'err'); return; }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) { toast('Payload는 JSON 객체여야 합니다.', 'err'); return; }
    const alg = $('#jwtAlg').value === 'none' ? 'none' : 'HS256';
    header.alg = alg;
    if (!header.typ) header.typ = 'JWT';
    if (alg === 'HS256') {
      const secret = $('#jwtSecret').value;
      if (!secret) { toast('HS256 서명에는 시크릿이 필요합니다.', 'err'); $('#jwtSecret').focus(); return; }
    }
    let h, p, sig = '';
    try {
      h = b64uFromBytes(te.encode(JSON.stringify(header)));
      p = b64uFromBytes(te.encode(JSON.stringify(payload)));
    } catch (e) { toast('토큰 인코딩에 실패했습니다.', 'err'); return; }
    if (alg === 'HS256') sig = hmacB64u($('#jwtSecret').value, h + '.' + p);
    const token = h + '.' + p + '.' + sig;
    lsSet(LS_JWT, token);
    $('#jwtTokenBox').textContent = token;
    $('#jwtHeader').value = JSON.stringify(header, null, 2);
    $('#jwtPayload').value = JSON.stringify(payload, null, 2);
    logEntry('jwt', 'JWT 재서명 (alg=' + alg + ')', '200');
    toast(alg === 'none' ? 'alg: none · 빈 서명으로 재서명했습니다.' : 'HS256으로 재서명했습니다. 이제 관리자 API를 호출해 보세요.', 'ok');
  }
  function callAdminApi() {
    const token = lsGet(LS_JWT) || '';
    const resp = virtualFetch('/api/admin/flag', { token: token, logKind: 'jwt' });
    const st = $('#jwtApiStatus');
    st.textContent = resp.status + ' ' + resp.statusText;
    st.classList.remove('ok', 'bad');
    st.classList.add(resp.status < 400 ? 'ok' : 'bad');
    $('#jwtApiResp').textContent = resp.body;
    if (resp.status === 200) toast('관리자 API 통과! 응답의 flag를 미션 카드에 제출하세요.', 'ok');
    else toast('관리자 API 거부됨 (' + resp.status + ' ' + resp.statusText + ')', 'err');
  }

  /* ────────────────────────── 인스펙터: 소스 ────────────────────────── */
  function renderSource() {
    const site = $('#site');
    const box = $('#srcBox');
    const cfg = $('#configBox');
    if (box) box.textContent = site ? site.outerHTML : '';
    if (cfg) cfg.textContent = JSON.stringify(window.__NEXUS_CONFIG || {}, null, 2);
  }

  /* ────────────────────────── 인스펙터 탭 전환 ────────────────────────── */
  function setInspTab(tab) {
    if (['network', 'storage', 'jwt', 'source'].indexOf(tab) === -1) tab = 'network';
    state.inspTab = tab;
    $$('#inspTabs .seg-btn').forEach((b) => b.setAttribute('aria-selected', b.dataset.itab === tab ? 'true' : 'false'));
    $$('.insp-panel').forEach((p) => { p.hidden = p.dataset.itab !== tab; });
    if (tab === 'storage') renderStorage();
    else if (tab === 'jwt') ensureJwtInit();
    else if (tab === 'source') renderSource();
    else renderReqLog();
  }
  function openInspector(tab) {
    state.inspTab = tab || 'network';
    state.labTab = 'inspector';
    state.view = 'inspector';
    applyView();
    setInspTab(state.inspTab);
    $('#labScroll').scrollTop = 0;
  }

  /* ────────────────────────── 방어코드 ────────────────────────── */
  function highlight(code) {
    const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const re = /(\/\/[^\n]*)|(`[^`\n]*`|'[^'\n]*'|"[^"\n]*")|\b(const|let|var|function|return|if|else|new|await|async|true|false|null|require|throw)\b/g;
    let out = '', last = 0, m;
    while ((m = re.exec(code))) {
      out += esc(code.slice(last, m.index));
      if (m[1]) out += '<span class="c">' + esc(m[1]) + '</span>';
      else if (m[2]) out += '<span class="s">' + esc(m[2]) + '</span>';
      else out += '<span class="k">' + esc(m[3]) + '</span>';
      last = re.lastIndex;
    }
    out += esc(code.slice(last));
    return out;
  }
  function buildDefGrid(m) {
    const grid = document.createElement('div');
    grid.className = 'def-grid';
    [['vuln', '취약한 코드', 'VULNERABLE', m.vuln], ['patched', '안전한 방어 코드', 'PATCHED', m.patched]].forEach((cfg) => {
      const col = document.createElement('div');
      col.className = 'def-col ' + cfg[0];
      const head = document.createElement('div');
      head.className = 'def-col-head';
      const hb = document.createElement('b');
      hb.textContent = cfg[1];
      const hs = document.createElement('span');
      hs.textContent = cfg[2];
      head.append(hb, hs);
      const pre = document.createElement('pre');
      pre.innerHTML = highlight(cfg[3]);
      col.append(head, pre);
      grid.appendChild(col);
    });
    return grid;
  }
  function renderDefense() {
    const chips = $('#defChips');
    if (!chips) return;
    chips.textContent = '';
    MISSIONS.forEach((m) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (m.id === state.defSel ? ' on' : '');
      b.textContent = m.no + '. ' + m.short;
      b.addEventListener('click', () => { state.defSel = m.id; renderDefense(); });
      chips.appendChild(b);
    });
    const m = missionById(state.defSel) || MISSIONS[0];
    const sum = $('#defSummary');
    sum.textContent = '';
    const tt = document.createElement('p');
    tt.className = 'def-title';
    tt.textContent = m.no + '. ' + m.title;
    const ls = document.createElement('p');
    ls.className = 'def-lesson';
    ls.textContent = m.lesson;
    sum.append(tt, ls);
    const inline = $('#defInline');
    inline.textContent = '';
    inline.appendChild(buildDefGrid(m));
    if (!$('#defOverlay').hidden) renderDefModal();
  }
  function renderDefModal() {
    const m = missionById(state.defSel) || MISSIONS[0];
    $('#defModalTitle').textContent = '방어코드 비교 — ' + m.no + '. ' + m.title;
    const body = $('#defModalBody');
    body.textContent = '';
    const sum = document.createElement('div');
    sum.className = 'def-summary';
    const ls = document.createElement('p');
    ls.className = 'def-lesson';
    ls.textContent = m.lesson;
    sum.appendChild(ls);
    body.append(sum, buildDefGrid(m));
  }
  function openDefModal() {
    $('#defOverlay').hidden = false;
    renderDefModal();
    setTimeout(() => { const b = $('#defCloseBtn'); if (b) b.focus(); }, 20);
  }
  function closeDefModal() {
    $('#defOverlay').hidden = true;
  }

  /* ────────────────────────── 권한(localStorage) 동기화 ────────────────────────── */
  let lastRole = null;
  function applyRole(role) {
    const r = role || 'guest';
    const isAdmin = r === 'admin';
    const badge = $('#roleBadge');
    if (badge) {
      badge.textContent = isAdmin ? 'admin' : (r === 'guest' ? '게스트' : r);
      badge.classList.toggle('admin', isAdmin);
    }
    const nav = $('#adminNav');
    if (nav) nav.hidden = !isAdmin;
    const sec = $('#nx-admin');
    if (sec) sec.hidden = !isAdmin;
    document.body.dataset.role = r;
  }
  function syncRole(announce) {
    let role = 'guest';
    try { role = lsGet(LS_ROLE) || 'guest'; } catch (e) { /* ignore */ }
    if (role === lastRole) return;
    const prev = lastRole == null ? 'guest' : lastRole;
    lastRole = role;
    applyRole(role);
    logEntry('http', 'localStorage.nexus_user_role: ' + prev + ' → ' + role, '200');
    if (role === 'admin' && announce !== false) {
      toast('관리자 권한이 적용되었습니다. 상단 메뉴의 "관리자"를 눌러 대시보드를 확인하세요.', 'ok');
    }
  }

  /* ────────────────────────── 뷰 전환 ────────────────────────── */
  const mqMobile = window.matchMedia('(max-width: 979px)');

  function applyView() {
    document.body.dataset.view = state.view;
    $$('.panel').forEach((p) => p.classList.toggle('active', p.dataset.panel === state.labTab));
    $$('.lab-tab').forEach((b) => {
      const on = b.dataset.ltab === state.labTab;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.mob-tab').forEach((b) => b.classList.toggle('active', b.dataset.view === state.view));
  }

  function setView(view) {
    if (['site', 'missions', 'inspector', 'defense'].indexOf(view) === -1) view = 'site';
    const prevLab = state.labTab;
    if (view !== 'site') state.labTab = view;
    state.view = view;
    applyView();
    if (state.labTab !== prevLab) {
      const sc = $('#labScroll');
      if (sc) sc.scrollTop = 0;
    }
    if (view === 'inspector') setInspTab(state.inspTab);
    else if (view === 'defense') renderDefense();
    else if (view === 'missions') updateProgressUI();
    else if (view === 'site') syncRole(false);
  }

  function scrollSite(targetId) {
    if (state.view !== 'site') setView('site');
    const el = document.getElementById(targetId);
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /* ────────────────────────── 초기 저장소 설정 ────────────────────────── */
  function ensureStorageDefaults() {
    try {
      if (lsGet(LS_ROLE) === null) lsSet(LS_ROLE, 'guest');
    } catch (e) { /* ignore */ }
    try {
      if (!lsGet(LS_JWT)) lsSet(LS_JWT, issueUserJwt());
    } catch (e) { /* ignore */ }
    try {
      if (!/(?:^|;\s*)nexus_session=/.test(document.cookie)) {
        const bytes = new Uint8Array(3);
        if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
        else for (let i = 0; i < 3; i++) bytes[i] = Math.floor(Math.random() * 256);
        let hex = '';
        for (let i = 0; i < 3; i++) hex += pad2(bytes[i].toString(16));
        const dir = location.pathname.replace(/[^/]*$/, '') || '/';
        document.cookie = 'nexus_session=guest_' + hex + '; path=' + dir + '; SameSite=Lax';
      }
    } catch (e) { /* ignore */ }
  }

  /* ────────────────────────── 이벤트 연결 ────────────────────────── */
  let resetArmed = false;
  let resetTimer = null;
  function resetProgress() {
    state.solved = {};
    state.hints = {};
    saveProgress();
    renderMissions();
    updateProgressUI();
    toast('진행률을 초기화했습니다. 처음부터 다시 풀어 보세요.', 'ok');
  }

  function bindEvents() {
    /* HUD 초기화 (두 번 눌러 확정) */
    const btnReset = $('#btnReset');
    btnReset.addEventListener('click', () => {
      if (!resetArmed) {
        resetArmed = true;
        btnReset.classList.add('confirm');
        btnReset.textContent = '한 번 더 누르기';
        toast('한 번 더 누르면 진행률이 초기화됩니다.');
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          resetArmed = false;
          btnReset.classList.remove('confirm');
          btnReset.textContent = '초기화';
        }, 2600);
        return;
      }
      clearTimeout(resetTimer);
      resetArmed = false;
      btnReset.classList.remove('confirm');
      btnReset.textContent = '초기화';
      resetProgress();
    });

    /* data-scroll / data-copy 위임 */
    document.addEventListener('click', (ev) => {
      const sc = ev.target.closest('[data-scroll]');
      if (sc) { scrollSite(sc.dataset.scroll); return; }
      const cp = ev.target.closest('[data-copy]');
      if (cp) { copyText(cp.dataset.copy, '플래그를 복사했습니다.'); }
    });

    /* 스토어 헤더 */
    $('#cartBtn').addEventListener('click', () => {
      toast(state.cart > 0 ? '장바구니에 ' + state.cart + '개 담겨 있습니다.' : '장바구니가 비어 있습니다.');
    });
    $('#loginBtn').addEventListener('click', openLogin);
    $('#loginCloseX').addEventListener('click', closeLogin);
    $('#loginCancelBtn').addEventListener('click', closeLogin);
    $('#loginForm').addEventListener('submit', handleLoginSubmit);
    $('#loginDialog').addEventListener('click', (ev) => { if (ev.target === $('#loginDialog')) closeLogin(); });

    /* 상품 담기 (위임) */
    $('#productGrid').addEventListener('click', (ev) => {
      const add = ev.target.closest('.nx-add');
      if (!add) return;
      state.cart += 1;
      const cc = $('#cartCount');
      cc.textContent = String(state.cart);
      const cartBtn = $('#cartBtn');
      cartBtn.classList.remove('bump');
      void cartBtn.offsetWidth;
      cartBtn.classList.add('bump');
      toast('장바구니에 담았습니다 (' + state.cart + ')', 'ok');
    });

    /* 검색 */
    $('#searchForm').addEventListener('submit', handleSearch);

    /* 리뷰 */
    $('#reviewForm').addEventListener('submit', handleReviewSubmit);
    $('#xssOkBtn').addEventListener('click', () => hideXssDialog(true));
    $('#xssOverlay').addEventListener('click', (ev) => { if (ev.target === $('#xssOverlay')) hideXssDialog(true); });
    const xssCopy = $('#xssCopyBtn');
    if (xssCopy) xssCopy.addEventListener('click', () => copyText(FLAG_XSS, '플래그를 복사했습니다.'));

    /* 주문 조회 */
    $('#orderForm').addEventListener('submit', (ev) => {
      ev.preventDefault();
      lookupOrder($('#orderId').value);
    });
    $('#myOrderBtn').addEventListener('click', () => {
      $('#orderId').value = '1042';
      lookupOrder('1042');
    });
    $('#orderCopyBtn').addEventListener('click', () => {
      const text = lastOrderResp ? lastOrderResp.body : '';
      copyText(text, '응답 JSON을 복사했습니다.');
    });

    /* 미션 목록 위임 */
    const list = $('#missionList');
    list.addEventListener('submit', (ev) => {
      const form = ev.target.closest('.flag-form');
      if (!form) return;
      ev.preventDefault();
      handleFlagSubmit(form);
    });
    list.addEventListener('click', (ev) => {
      const hint = ev.target.closest('.hint-btn');
      if (hint) { revealHint(hint); return; }
      const go = ev.target.closest('.m-go');
      if (go) {
        const det = go.closest('.mission');
        const m = missionById(det.dataset.id);
        if (!m) return;
        const act = m.where || {};
        if (act.act === 'inspector') openInspector(act.tab || 'network');
        else if (act.act === 'login') openLogin();
        else if (act.act === 'scroll') scrollSite(act.target);
        return;
      }
      const defBtn = ev.target.closest('.m-def-btn');
      if (defBtn) {
        const det = defBtn.closest('.mission');
        state.defSel = det.dataset.id;
        setView('defense');
        renderDefense();
        return;
      }
      const copyFlag = ev.target.closest('.m-copy-flag');
      if (copyFlag) { copyText(copyFlag.dataset.copy, '플래그를 복사했습니다.'); }
    });

    /* 상단/하단 탭 */
    $('#howtoBtn').addEventListener('click', () => {
      const box = $('#howtoBox');
      box.hidden = !box.hidden;
      $('#howtoBtn').textContent = box.hidden ? '처음이면 여기부터 →' : '안내 접기 ↑';
    });
    $$('.lab-tab').forEach((b) => b.addEventListener('click', () => setView(b.dataset.ltab)));
    $$('.mob-tab').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

    /* 인스펙터 탭 */
    $$('#inspTabs .seg-btn').forEach((b) => b.addEventListener('click', () => setInspTab(b.dataset.itab)));

    /* 인스펙터: 네트워크 */
    $('#netForm').addEventListener('submit', (ev) => {
      ev.preventDefault();
      doNetRequest($('#netPath').value);
    });
    $('#netChips').addEventListener('click', (ev) => {
      const chip = ev.target.closest('.chip');
      if (!chip) return;
      doNetRequest(chip.dataset.path);
    });
    $('#netCopyBtn').addEventListener('click', () => {
      if (!lastNetResp) { toast('먼저 요청을 보내 주세요.', 'err'); return; }
      copyText(lastNetResp.body, '응답 본문을 복사했습니다.');
    });
    $('#logClearBtn').addEventListener('click', () => {
      reqLog.length = 0;
      renderReqLog();
      toast('요청 로그를 지웠습니다.', 'ok');
    });

    /* 인스펙터: 스토리지 */
    $('#storageRefreshBtn').addEventListener('click', () => {
      renderStorage();
      toast('localStorage를 다시 읽었습니다.', 'ok');
    });

    /* 인스펙터: JWT */
    $('#jwtCopyBtn').addEventListener('click', () => copyText(lsGet(LS_JWT) || '', '토큰을 복사했습니다.'));
    $('#jwtFreshBtn').addEventListener('click', newJwtToken);
    $('#jwtResignBtn').addEventListener('click', resignJwt);
    $('#jwtApiBtn').addEventListener('click', callAdminApi);
    $('#jwtApiCopyBtn').addEventListener('click', () => {
      const txt = $('#jwtApiResp').textContent || '';
      if (!txt || txt.indexOf('재서명 적용') === 0) { toast('먼저 관리자 API를 호출해 주세요.', 'err'); return; }
      copyText(txt, '응답을 복사했습니다.');
    });

    /* 인스펙터: 소스 */
    $('#srcRefreshBtn').addEventListener('click', () => { renderSource(); toast('소스를 다시 읽었습니다.', 'ok'); });
    $('#srcCopyBtn').addEventListener('click', () => copyText($('#srcBox').textContent, '소스를 복사했습니다.'));

    /* 방어코드 */
    $('#defExpandBtn').addEventListener('click', openDefModal);
    $('#defCloseBtn').addEventListener('click', closeDefModal);
    $('#defOverlay').addEventListener('click', (ev) => { if (ev.target === $('#defOverlay')) closeDefModal(); });

    /* 키보드 */
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape') return;
      if (!$('#defOverlay').hidden) closeDefModal();
      else if (!$('#xssOverlay').hidden) hideXssDialog(true);
    });

    /* 권한 재확인 (DevTools 콘솔에서 바꾼 경우 포함) */
    window.addEventListener('focus', () => syncRole(true));
    window.addEventListener('storage', (ev) => {
      if (ev.key === null || ev.key === LS_ROLE) syncRole(true);
      if (ev.key === null || ev.key === LS_JWT) { refreshJwtTab(); }
    });
    setInterval(() => syncRole(true), 800);

    /* 화면 폭 변경 시 스크롤 위치 보정 */
    if (mqMobile.addEventListener) mqMobile.addEventListener('change', applyView);
  }

  /* ────────────────────────── PWA 서비스 워커 ────────────────────────── */
  function initServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const reg = () => {
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloaded) return;
        reloaded = true;
        location.reload();
      });
      navigator.serviceWorker
        .register('./sw.js', { scope: './', updateViaCache: 'none' })
        .then((r) => {
          r.update().catch(() => {});
          setInterval(() => r.update().catch(() => {}), 60000);
        })
        .catch(() => {});
    };
    if (document.readyState === 'complete') reg();
    else window.addEventListener('load', reg, { once: true });
  }

  /* ────────────────────────── 부트 ────────────────────────── */
  function boot() {
    loadProgress();
    ensureStorageDefaults();
    let role = 'guest';
    try { role = lsGet(LS_ROLE) || 'guest'; } catch (e) { /* ignore */ }
    lastRole = role;
    applyRole(role);

    renderProductGrid(DB.products, '전체 상품', DB.products.length + '개');
    renderReviews();
    renderMissions();
    updateProgressUI();
    renderReqLog();
    ensureJwtInit();
    renderStorage();
    lookupOrder('1042', { quiet: true });
    setInspTab('network');
    bindEvents();
    applyView();
    initServiceWorker();

    // 테스트/디버깅용 핸들 (읽기 전용 성격)
    window.__SECLAB = {
      DB: DB, MISSIONS: MISSIONS, state: state,
      sqlExec: function (q) { return sqlExec(q, DB); },
      virtualFetch: virtualFetch,
      verifyJwt: verifyJwt,
      hmacB64u: hmacB64u,
      b64uFromBytes: b64uFromBytes,
      secret: JWT_SECRET,
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
