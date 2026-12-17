/* 절차적 텍스처 라이브러리 — 외부 이미지 없이 캔버스로 재질을 만든다 */
import * as THREE from 'three';

const TAU = Math.PI * 2;

function cv(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h || w;
  return c;
}
function cx(c) {
  return c.getContext('2d');
}
function rand(a, b) {
  return a + Math.random() * (b - a);
}
function tex(c, { repeat = [1, 1], srgb = false, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
/* 캔버스에 미세 잡음을 뿌린다 (재질의 '손때' 느낌) */
function grain(c, count, alpha, size, tint) {
  const g = cx(c);
  const W = c.width,
    H = c.height;
  for (let i = 0; i < count; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const r = rand(0.3, size);
    const v = tint ? tint : Math.random() * 255;
    g.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},${alpha * Math.random()})`;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
}

/* ───────────── 바닥: 어두운 회색 대형 사각 타일 ───────────── */
function floorMaps(aniso) {
  const S = 1024;
  const t = S / 2; // 1.8m 안에 타일 2장
  const c = cv(S);
  const g = cx(c);
  g.fillStyle = '#565b61';
  g.fillRect(0, 0, S, S);

  // 타일별 밝기 차이
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      const v = rand(80, 96);
      g.fillStyle = `rgba(${v},${v + 4},${v + 9},0.30)`;
      g.fillRect(i * t + 2, j * t + 2, t - 4, t - 4);
    }
  }
  // 얼룩·물때
  for (let i = 0; i < 240; i++) {
    const x = Math.random() * S,
      y = Math.random() * S,
      r = rand(8, 90);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = Math.random() > 0.5;
    grd.addColorStop(0, dark ? 'rgba(36,40,45,0.14)' : 'rgba(138,145,152,0.10)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  grain(c, 9000, 0.10, 1.6, 120);
  // 걸레 자국 (대각선)
  for (let i = 0; i < 22; i++) {
    g.strokeStyle = `rgba(190,198,205,${rand(0.015, 0.05)})`;
    g.lineWidth = rand(2, 9);
    g.beginPath();
    const x = Math.random() * S,
      y = Math.random() * S;
    g.moveTo(x, y);
    g.bezierCurveTo(x + 120, y + 30, x + 220, y - 20, x + 380, y + 40);
    g.stroke();
  }
  // 줄눈
  for (let i = 0; i <= 2; i++) {
    const p = i * t;
    g.strokeStyle = 'rgba(33,36,40,0.95)';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(p, 0);
    g.lineTo(p, S);
    g.moveTo(0, p);
    g.lineTo(S, p);
    g.stroke();
    g.strokeStyle = 'rgba(138,145,152,0.30)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(p + 4, 0);
    g.lineTo(p + 4, S);
    g.moveTo(0, p + 4);
    g.lineTo(S, p + 4);
    g.stroke();
  }

  // 거칠기: 반광택 바닥의 얼룩
  const rc = cv(S);
  const rg = cx(rc);
  rg.fillStyle = '#8a8a8a';
  rg.fillRect(0, 0, S, S);
  for (let i = 0; i < 120; i++) {
    const x = Math.random() * S,
      y = Math.random() * S,
      r = rand(20, 150);
    const grd = rg.createRadialGradient(x, y, 0, x, y, r);
    const v = rand(95, 175) | 0;
    grd.addColorStop(0, `rgba(${v},${v},${v},0.5)`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    rg.fillStyle = grd;
    rg.fillRect(x - r, y - r, r * 2, r * 2);
  }
  grain(rc, 6000, 0.25, 2, 160);
  rg.strokeStyle = 'rgba(210,210,210,0.55)';
  rg.lineWidth = 5;
  for (let i = 0; i <= 2; i++) {
    rg.beginPath();
    rg.moveTo(i * t, 0);
    rg.lineTo(i * t, S);
    rg.moveTo(0, i * t);
    rg.lineTo(S, i * t);
    rg.stroke();
  }
  return {
    map: tex(c, { repeat: [26 / 1.8, 15 / 1.8], srgb: true, aniso }),
    rough: tex(rc, { repeat: [26 / 1.8, 15 / 1.8], aniso }),
  };
}

/* ───────────── 천장: 흡음 텍셀 타일 ───────────── */
function ceilingMaps(aniso) {
  const S = 512;
  const c = cv(S);
  const g = cx(c);
  g.fillStyle = '#f2f1ee';
  g.fillRect(0, 0, S, S);
  grain(c, 14000, 0.18, 1.4, 205);
  // 텍셀 구멍 패턴
  for (let i = 0; i < 2200; i++) {
    const x = Math.random() * S,
      y = Math.random() * S;
    g.fillStyle = `rgba(160,158,152,${rand(0.05, 0.22)})`;
    g.beginPath();
    g.arc(x, y, rand(0.4, 1.3), 0, TAU);
    g.fill();
  }
  // 타일 격자 (600mm)
  g.strokeStyle = 'rgba(176,174,168,0.85)';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(0, 0.5);
  g.lineTo(S, 0.5);
  g.moveTo(0.5, 0);
  g.lineTo(0.5, S);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 4);
  g.lineTo(S, 4);
  g.moveTo(4, 0);
  g.lineTo(4, S);
  g.stroke();
  return { map: tex(c, { repeat: [26 / 1.2, 15 / 1.2], srgb: true, aniso }) };
}

/* ───────────── 벽: 미색 페인트 ───────────── */
function wallMaps(aniso) {
  const S = 512;
  const c = cv(S);
  const g = cx(c);
  g.fillStyle = '#f4f3f0';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * S,
      y = Math.random() * S,
      r = rand(10, 90);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(255,255,255,${rand(0.05, 0.18)})`);
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  grain(c, 5000, 0.05, 1.2, 200);
  return { map: tex(c, { repeat: [3, 2], srgb: true, aniso }) };
}

/* ───────────── 원목 (카운터·테이블) ───────────── */
function woodMaps(aniso) {
  const S = 512;
  const c = cv(S);
  const g = cx(c);
  const base = g.createLinearGradient(0, 0, 0, S);
  base.addColorStop(0, '#b98a55');
  base.addColorStop(0.5, '#c3945e');
  base.addColorStop(1, '#ab7d49');
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  // 나뭇결
  for (let i = 0; i < 260; i++) {
    const y = Math.random() * S;
    g.strokeStyle = `rgba(${rand(70, 120) | 0},${rand(45, 75) | 0},${rand(25, 45) | 0},${rand(0.04, 0.2)})`;
    g.lineWidth = rand(0.5, 2.6);
    g.beginPath();
    g.moveTo(-10, y);
    g.bezierCurveTo(S * 0.3, y + rand(-9, 9), S * 0.6, y + rand(-9, 9), S + 10, y + rand(-6, 6));
    g.stroke();
  }
  // 옹이
  for (let i = 0; i < 3; i++) {
    const x = Math.random() * S,
      y = Math.random() * S;
    for (let k = 0; k < 7; k++) {
      g.strokeStyle = `rgba(90,58,32,${0.18 - k * 0.02})`;
      g.lineWidth = 1.2;
      g.beginPath();
      g.ellipse(x, y, 6 + k * 4, 3 + k * 2, 0, 0, TAU);
      g.stroke();
    }
  }
  grain(c, 4000, 0.06, 1, 170);

  const rc = cv(S);
  const rg = cx(rc);
  rg.fillStyle = '#7d7d7d';
  rg.fillRect(0, 0, S, S);
  for (let i = 0; i < 220; i++) {
    const y = Math.random() * S;
    rg.strokeStyle = `rgba(${rand(110, 190) | 0},${rand(110, 190) | 0},${rand(110, 190) | 0},0.5)`;
    rg.lineWidth = rand(0.6, 2.2);
    rg.beginPath();
    rg.moveTo(0, y);
    rg.lineTo(S, y + rand(-8, 8));
    rg.stroke();
  }
  return {
    map: tex(c, { repeat: [2, 1], srgb: true, aniso }),
    rough: tex(rc, { repeat: [2, 1], aniso }),
  };
}

/* ───────────── 스테인리스 브러시드 ───────────── */
function metalMaps(aniso) {
  const S = 512;
  const c = cv(S);
  const g = cx(c);
  g.fillStyle = '#c8ccd1';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 4200; i++) {
    const y = Math.random() * S;
    const x = Math.random() * S;
    const len = rand(20, S);
    g.strokeStyle = `rgba(${rand(150, 255) | 0},${rand(155, 255) | 0},${rand(160, 255) | 0},${rand(0.02, 0.09)})`;
    g.lineWidth = rand(0.4, 1.4);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + len, y + rand(-0.6, 0.6));
    g.stroke();
  }
  // 손자국 얼룩
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * S,
      y = Math.random() * S,
      r = rand(14, 70);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(255,255,255,0.12)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const rc = cv(S);
  const rg = cx(rc);
  rg.fillStyle = '#6e6e6e';
  rg.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const y = Math.random() * S,
      x = Math.random() * S;
    rg.strokeStyle = `rgba(${rand(90, 200) | 0},${rand(90, 200) | 0},${rand(90, 200) | 0},0.35)`;
    rg.lineWidth = rand(0.4, 2);
    rg.beginPath();
    rg.moveTo(x, y);
    rg.lineTo(x + rand(10, 240), y);
    rg.stroke();
  }
  return {
    map: tex(c, { repeat: [1, 1], srgb: true, aniso }),
    rough: tex(rc, { repeat: [1, 1], aniso }),
  };
}

/* ───────────── 흰 플라스틱 (테이블 상판·의자) ───────────── */
function plasticMaps(aniso) {
  const S = 256;
  const c = cv(S);
  const g = cx(c);
  g.fillStyle = '#f1efeb';
  g.fillRect(0, 0, S, S);
  // 사출 성형의 미세 요철
  for (let i = 0; i < 5200; i++) {
    const x = Math.random() * S,
      y = Math.random() * S;
    g.fillStyle = `rgba(${rand(200, 255) | 0},${rand(198, 250) | 0},${rand(192, 244) | 0},${rand(0.1, 0.4)})`;
    g.beginPath();
    g.arc(x, y, rand(0.4, 1.1), 0, TAU);
    g.fill();
  }
  // 성형 자국(점 무늬)
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * S,
      y = Math.random() * S;
    g.strokeStyle = 'rgba(190,188,182,0.28)';
    g.lineWidth = 0.8;
    g.beginPath();
    g.arc(x, y, rand(2, 6), 0, TAU);
    g.stroke();
  }
  return { map: tex(c, { repeat: [1, 1], srgb: true, aniso }) };
}

/* ───────────── 반투명 롤 블라인드 ───────────── */
function blindMaps(aniso) {
  const W = 256,
    H = 512;
  const c = cv(W, H);
  const g = cx(c);
  g.fillStyle = '#f7f7f5';
  g.fillRect(0, 0, W, H);
  const slats = 12;
  const sh = H / slats;
  for (let i = 0; i < slats; i++) {
    const y = i * sh;
    const grd = g.createLinearGradient(0, y, 0, y + sh);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(0.55, '#f0f0ee');
    grd.addColorStop(0.82, '#d9d9d6');
    grd.addColorStop(1, '#c3c3c0');
    g.fillStyle = grd;
    g.fillRect(0, y, W, sh);
    // 슬랫 사이 그늘
    g.fillStyle = 'rgba(120,120,118,0.55)';
    g.fillRect(0, y + sh - 2.2, W, 2.2);
    // 슬랫 가로 결
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, y + 2);
    g.lineTo(W, y + 2);
    g.stroke();
  }
  // 줄(코드)
  g.fillStyle = 'rgba(180,180,175,0.45)';
  g.fillRect(W * 0.5 - 1, 0, 2, H);
  return {
    map: tex(c, { repeat: [1, 1], srgb: true, aniso }),
    bump: tex(c, { repeat: [1, 1], aniso }),
  };
}

/* ───────────── 벽시계 ───────────── */
function clockMap() {
  const S = 512;
  const c = cv(S);
  const g = cx(c);
  const r = S / 2 - 8;
  g.fillStyle = '#fbfbfa';
  g.beginPath();
  g.arc(S / 2, S / 2, r, 0, TAU);
  g.fill();
  g.strokeStyle = '#e6e6e2';
  g.lineWidth = 6;
  g.stroke();
  g.translate(S / 2, S / 2);
  g.strokeStyle = '#2b2b2b';
  g.fillStyle = '#2b2b2b';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    const big = i % 5 === 0;
    g.lineWidth = big ? 5 : 2;
    g.beginPath();
    g.moveTo(Math.sin(a) * (r - (big ? 26 : 15)), -Math.cos(a) * (r - (big ? 26 : 15)));
    g.lineTo(Math.sin(a) * (r - 8), -Math.cos(a) * (r - 8));
    g.stroke();
  }
  g.font = 'bold 52px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [['12', 0, -1], ['3', 1, 0], ['6', 0, 1], ['9', -1, 0]].forEach(([n, x, y]) => {
    g.fillText(n, x * (r - 62), y * (r - 62));
  });
  // 10시 10분
  const hand = (angle, len, w) => {
    g.save();
    g.rotate(angle);
    g.fillRect(-w / 2, -len, w, len + 14);
    g.restore();
  };
  hand((10 / 12) * TAU + (10 / 60) * (TAU / 12), r * 0.52, 11);
  hand((10 / 60) * TAU, r * 0.76, 7);
  g.fillStyle = '#b5342f';
  g.fillRect(-2, -r * 0.8, 4, r * 0.86);
  g.fillStyle = '#222';
  g.beginPath();
  g.arc(0, 0, 9, 0, TAU);
  g.fill();
  return tex(c, { srgb: true });
}

/* ───────────── 비상구 유도등 ───────────── */
function exitSignMap() {
  const W = 512,
    H = 160;
  const c = cv(W, H);
  const g = cx(c);
  g.fillStyle = '#0f9d58';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#e8fff2';
  // 달리는 사람 픽토그램
  g.save();
  g.translate(96, 24);
  g.beginPath();
  g.arc(26, 14, 11, 0, TAU);
  g.fill();
  g.lineWidth = 11;
  g.strokeStyle = '#e8fff2';
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(28, 30);
  g.lineTo(16, 62);
  g.stroke();
  g.beginPath();
  g.moveTo(24, 40);
  g.lineTo(56, 50);
  g.stroke();
  g.beginPath();
  g.moveTo(18, 62);
  g.lineTo(2, 96);
  g.stroke();
  g.beginPath();
  g.moveTo(18, 62);
  g.lineTo(48, 90);
  g.stroke();
  g.beginPath();
  g.moveTo(26, 34);
  g.lineTo(2, 46);
  g.stroke();
  g.restore();
  // 문 + 화살표
  g.fillStyle = '#e8fff2';
  g.fillRect(196, 28, 74, 104);
  g.fillStyle = '#0f9d58';
  g.fillRect(210, 42, 46, 76);
  g.fillStyle = '#e8fff2';
  g.beginPath();
  g.moveTo(310, 80);
  g.lineTo(400, 80);
  g.lineTo(400, 54);
  g.lineTo(452, 80);
  g.lineTo(400, 106);
  g.lineTo(400, 80);
  g.fill();
  g.font = 'bold 34px system-ui, sans-serif';
  g.fillText('비상구', 310, 140);
  return tex(c, { srgb: true });
}

/* ───────────── 성경책 표지 ───────────── */
function bibleMap() {
  const S = 512;
  const c = cv(S);
  const g = cx(c);
  const grd = g.createLinearGradient(0, 0, S, S);
  grd.addColorStop(0, '#1d2c4d');
  grd.addColorStop(0.5, '#26385f');
  grd.addColorStop(1, '#182440');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  // 가죽 질감
  grain(c, 9000, 0.16, 1.4, 90);
  g.strokeStyle = 'rgba(214,182,110,0.75)';
  g.lineWidth = 5;
  g.strokeRect(70, 40, S - 140, S - 100);
  g.lineWidth = 2;
  g.strokeRect(82, 52, S - 164, S - 124);
  // 금장 십자가
  g.fillStyle = '#d8b96c';
  g.fillRect(S / 2 - 13, 168, 26, 150);
  g.fillRect(S / 2 - 58, 206, 116, 26);
  g.font = 'bold 62px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = '#e6cd8f';
  g.fillText('성경', S / 2, 390);
  g.font = '26px system-ui, sans-serif';
  g.fillText('개역개정', S / 2, 430);
  return tex(c, { srgb: true });
}

/* ───────────── 노트북 화면 ───────────── */
function screenMap() {
  const W = 512,
    H = 320;
  const c = cv(W, H);
  const g = cx(c);
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#04122c');
  bg.addColorStop(0.55, '#0a3a86');
  bg.addColorStop(1, '#1367c8');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // macOS 느낌의 파도
  for (let i = 0; i < 14; i++) {
    g.beginPath();
    g.moveTo(-40, H);
    g.bezierCurveTo(W * 0.3, H - i * 18 - 30, W * 0.55, i * 12, W + 40, H - 60 + i * 6);
    g.strokeStyle = `rgba(${60 + i * 8},${130 + i * 6},${230},${0.10 + i * 0.02})`;
    g.lineWidth = 10;
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.fillRect(0, 0, W, 12);
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(0, H - 30, W, 30);
  return tex(c, { srgb: true });
}

/* ───────────── 벽면 안내문 / 메뉴판 ───────────── */
function posterMap(kind) {
  const W = 384,
    H = 512;
  const c = cv(W, H);
  const g = cx(c);
  g.fillStyle = kind === 'menu' ? '#20272b' : '#fdfdfb';
  g.fillRect(0, 0, W, H);
  if (kind === 'menu') {
    g.fillStyle = '#f0e6cf';
    g.font = 'bold 46px system-ui, sans-serif';
    g.fillText('COFFEE', 40, 90);
    g.font = '30px system-ui, sans-serif';
    g.fillStyle = '#cfd6d3';
    ['아메리카노 2,500', '카페라떼 3,500', '바닐라라떼 4,000', '아이스티 3,000'].forEach((s, i) => {
      g.fillText(s, 40, 170 + i * 60);
    });
    g.strokeStyle = 'rgba(240,230,207,0.4)';
    g.beginPath();
    g.moveTo(40, 118);
    g.lineTo(W - 40, 118);
    g.stroke();
  } else {
    g.fillStyle = '#b5342f';
    g.fillRect(0, 0, W, 86);
    g.fillStyle = '#fff';
    g.font = 'bold 42px system-ui, sans-serif';
    g.fillText('안내', 34, 60);
    g.fillStyle = '#3c3c3c';
    g.font = '24px system-ui, sans-serif';
    const lines = ['친교실 사용 안내', '', '· 식사 후 자리 정리 부탁드립니다', '· 주방 기구는 원래 자리에', '· 소음은 조금만', '', '세종월드교회'];
    lines.forEach((s, i) => g.fillText(s, 34, 150 + i * 44));
    g.strokeStyle = '#dcdcd6';
    g.strokeRect(16, 16, W - 32, H - 32);
  }
  return tex(c, { srgb: true });
}

/* ───────────── 대리석 (중문 너머) ───────────── */
function marbleMap(aniso) {
  const S = 512;
  const c = cv(S);
  const g = cx(c);
  g.fillStyle = '#b9b1a8';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(${rand(120, 180) | 0},${rand(112, 170) | 0},${rand(104, 160) | 0},${rand(0.12, 0.4)})`;
    g.lineWidth = rand(0.6, 3.4);
    g.beginPath();
    let x = Math.random() * S,
      y = -10;
    g.moveTo(x, y);
    while (y < S + 10) {
      x += rand(-40, 40);
      y += rand(20, 50);
      g.lineTo(x, y);
    }
    g.stroke();
  }
  grain(c, 6000, 0.08, 1.2, 190);
  return { map: tex(c, { repeat: [3, 3], srgb: true, aniso }) };
}

/* ───────────── 알루미늄 호일 (가스레인지 방열판) ───────────── */
function foilMap(aniso) {
  const S = 512;
  const c = cv(S);
  const g = cx(c);
  g.fillStyle = '#e4e6e8';
  g.fillRect(0, 0, S, S);
  // 구김: 밝고 어두운 면이 번갈아
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * S,
      y = Math.random() * S,
      r = rand(10, 55);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const v = rand(200, 255) | 0;
    grd.addColorStop(0, `rgba(${v},${v},${v},0.5)`);
    grd.addColorStop(1, 'rgba(200,200,200,0)');
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(${rand(120, 190) | 0},${rand(125, 195) | 0},${rand(130, 200) | 0},0.5)`;
    g.lineWidth = rand(0.6, 2.2);
    g.beginPath();
    let x = Math.random() * S,
      y = Math.random() * S;
    g.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += rand(-70, 70);
      y += rand(-35, 35);
      g.lineTo(x, y);
    }
    g.stroke();
  }
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * S,
      y = Math.random() * S;
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = rand(0.6, 1.6);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + rand(-60, 60), y + rand(-40, 40));
    g.stroke();
  }
  return {
    map: tex(c, { repeat: [1, 1], srgb: true, aniso }),
    bump: tex(c, { repeat: [1, 1], aniso }),
  };
}

/* ───────────── 접촉 그림자 (부드러운 타원) ───────────── */
function blobMap() {
  const S = 256;
  const c = cv(S);
  const g = cx(c);
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)');
  grd.addColorStop(0.55, 'rgba(0,0,0,0.26)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ───────────── 바닥 가장자리 AO 오버레이 ───────────── */
function floorAOMap() {
  const W = 512,
    H = 320;
  const c = cv(W, H);
  const g = cx(c);
  const grd = g.createRadialGradient(W / 2, H / 2, H * 0.18, W / 2, H / 2, H * 0.78);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.6, 'rgba(232,232,232,1)');
  grd.addColorStop(1, 'rgba(150,150,150,1)');
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  // 벽 쪽을 더 어둡게
  const edge = g.createLinearGradient(0, 0, 0, H);
  edge.addColorStop(0, 'rgba(110,110,110,0.5)');
  edge.addColorStop(0.12, 'rgba(255,255,255,0)');
  edge.addColorStop(0.88, 'rgba(255,255,255,0)');
  edge.addColorStop(1, 'rgba(110,110,110,0.5)');
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ───────────── 종이(성경 펼친 면) ───────────── */
function pageMap() {
  const W = 512,
    H = 384;
  const c = cv(W, H);
  const g = cx(c);
  g.fillStyle = '#fbf8ef';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(190,185,170,0.5)';
  g.lineWidth = 1;
  for (let i = 0; i < 30; i++) {
    const y = 26 + i * 11.4;
    g.beginPath();
    g.moveTo(26, y);
    g.lineTo(W - 26, y);
    g.stroke();
  }
  g.fillStyle = 'rgba(120,90,70,0.35)';
  for (let i = 0; i < 3; i++) {
    g.fillStyle = 'rgba(150,120,100,0.35)';
    g.fillRect(30, 40 + i * 132, 120, 6);
  }
  g.strokeStyle = 'rgba(160,150,130,0.4)';
  g.beginPath();
  g.moveTo(W / 2, 10);
  g.lineTo(W / 2, H - 10);
  g.stroke();
  return tex(c, { srgb: true });
}

/* ───────────── 나무 테이블 상판 (원형 카페) ───────────── */
function cafeWoodMaps(aniso) {
  const m = woodMaps(aniso);
  m.map.repeat.set(1, 1);
  m.rough.repeat.set(1, 1);
  return m;
}

/* ───────────── 화이트 대리석 (카페 원형 테이블) ───────────── */
function whiteMarbleMaps(aniso) {
  const S = 512;
  const c = cv(S);
  const g = cx(c);
  g.fillStyle = '#f8f8f6';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 22; i++) {
    g.strokeStyle = `rgba(${rand(180, 214) | 0},${rand(182, 214) | 0},${rand(184, 216) | 0},${rand(0.18, 0.42)})`;
    g.lineWidth = rand(0.5, 2.2);
    g.beginPath();
    let x = Math.random() * S,
      y = -10;
    g.moveTo(x, y);
    while (y < S + 10) {
      x += rand(-34, 34);
      y += rand(18, 46);
      g.lineTo(x, y);
    }
    g.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const x = Math.random() * S,
      y = Math.random() * S,
      r = rand(40, 110);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(228,228,224,0.35)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  grain(c, 2600, 0.05, 1, 220);
  return {
    map: tex(c, { repeat: [1, 1], srgb: true, aniso }),
  };
}

/* ───────────── 카페 붉은 노을 액자 ───────────── */
function sunsetMap() {
  const W = 512,
    H = 352;
  const c = cv(W, H);
  const g = cx(c);
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#3a0f16');
  grd.addColorStop(0.28, '#8d1f22');
  grd.addColorStop(0.52, '#d5492c');
  grd.addColorStop(0.72, '#f0913f');
  grd.addColorStop(0.86, '#f7c88f');
  grd.addColorStop(1, '#6d4a3a');
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  // 구름 띠
  for (let i = 0; i < 9; i++) {
    const y = H * (0.18 + Math.random() * 0.4);
    g.fillStyle = `rgba(${rand(60, 130) | 0},${rand(20, 45) | 0},${rand(25, 45) | 0},${rand(0.12, 0.3)})`;
    g.beginPath();
    g.ellipse(Math.random() * W, y, rand(70, 190), rand(5, 16), 0, 0, TAU);
    g.fill();
  }
  // 해
  const sx = W * 0.62,
    sy = H * 0.63;
  const glow = g.createRadialGradient(sx, sy, 0, sx, sy, 130);
  glow.addColorStop(0, 'rgba(255,236,190,0.95)');
  glow.addColorStop(0.35, 'rgba(255,190,120,0.5)');
  glow.addColorStop(1, 'rgba(255,160,90,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  // 지평선 언덕
  g.fillStyle = 'rgba(45,28,26,0.85)';
  g.beginPath();
  g.moveTo(0, H * 0.82);
  for (let x = 0; x <= W; x += 16) {
    g.lineTo(x, H * 0.82 - Math.sin(x * 0.018) * 9 - Math.sin(x * 0.05) * 4);
  }
  g.lineTo(W, H);
  g.lineTo(0, H);
  g.fill();
  grain(c, 3000, 0.06, 1.2, 90);
  return tex(c, { srgb: true });
}

/* ───────────── 카페 카펫 타일 ───────────── */
function carpetMaps(aniso) {
  const S = 512;
  const c = cv(S);
  const g = cx(c);
  g.fillStyle = '#4a4e55';
  g.fillRect(0, 0, S, S);
  // 파일 섬유
  for (let i = 0; i < 26000; i++) {
    const x = Math.random() * S,
      y = Math.random() * S;
    const v = rand(56, 104) | 0;
    g.fillStyle = `rgba(${v},${v + 2},${v + 6},${rand(0.2, 0.6)})`;
    g.fillRect(x, y, rand(1, 2.4), rand(1, 2.4));
  }
  // 타일 격자 (50cm)
  g.strokeStyle = 'rgba(30,33,37,0.55)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 0.5);
  g.lineTo(S, 0.5);
  g.moveTo(0.5, 0);
  g.lineTo(0.5, S);
  g.stroke();
  return { map: tex(c, { repeat: [6, 15], srgb: true, aniso }) };
}

/* ───────────── 빨간 기와지붕 ───────────── */
function roofTileMaps(aniso) {
  const S = 512;
  const c = cv(S);
  const g = cx(c);
  g.fillStyle = '#a8352a';
  g.fillRect(0, 0, S, S);
  const rows = 8;
  const rh = S / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    // 기와 한 줄
    const grd = g.createLinearGradient(0, y, 0, y + rh);
    grd.addColorStop(0, '#c24a37');
    grd.addColorStop(0.45, '#b03a2c');
    grd.addColorStop(0.9, '#8e2a22');
    grd.addColorStop(1, '#6d1f19');
    g.fillStyle = grd;
    g.fillRect(0, y, S, rh);
    // 기와 이음새 (세로)
    for (let i = 0; i < 10; i++) {
      const x = (i / 10) * S + (r % 2) * (S / 20);
      g.strokeStyle = 'rgba(90,28,22,0.55)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y + rh);
      g.stroke();
      g.strokeStyle = 'rgba(255,170,140,0.18)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x + 3, y);
      g.lineTo(x + 3, y + rh);
      g.stroke();
    }
    // 아래 그늘
    g.fillStyle = 'rgba(60,18,14,0.35)';
    g.fillRect(0, y + rh - 4, S, 4);
  }
  grain(c, 6000, 0.08, 1.3, 120);
  return { map: tex(c, { repeat: [3, 2], srgb: true, aniso }) };
}

/* ───────────── 잔디·아스팔트 ───────────── */
function groundMaps(aniso) {
  const S = 256;
  const c = cv(S);
  const g = cx(c);
  g.fillStyle = '#7e8772';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * S, y = Math.random() * S;
    const v = rand(70, 150) | 0;
    g.fillStyle = `rgba(${v * 0.8 | 0},${v | 0},${v * 0.72 | 0},${rand(0.1, 0.4)})`;
    g.fillRect(x, y, rand(1, 2.2), rand(1, 2.2));
  }
  return { map: tex(c, { repeat: [40, 40], srgb: true, aniso }) };
}

/* ───────────── 복도·계단실 바닥: 회색 물방울 무늬 테라조 대형 타일 (60cm) ───────────── */
function corridorTileMaps(aniso) {
  const S = 1024;
  const t = S / 2;
  const c = cv(S);
  const g = cx(c);
  g.fillStyle = '#6f6d70';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      const v = rand(158, 176) | 0;
      g.fillStyle = `rgb(${v + 6},${v},${v - 2})`;
      g.fillRect(i * t + 4, j * t + 4, t - 8, t - 8);
    }
  }
  // 물방울(테라조 자갈) 무늬
  for (let i = 0; i < 7000; i++) {
    const x = Math.random() * S,
      y = Math.random() * S;
    const r = rand(1.2, 5.2);
    const tone = Math.random();
    g.fillStyle = tone > 0.55 ? `rgba(232,226,224,${rand(0.25, 0.6)})` : `rgba(${rand(70, 110) | 0},${rand(64, 100) | 0},${rand(68, 104) | 0},${rand(0.25, 0.5)})`;
    g.beginPath();
    g.ellipse(x, y, r, r * rand(0.6, 1), rand(0, 3), 0, TAU);
    g.fill();
  }
  grain(c, 12000, 0.07, 1.4, 170);
  // 줄눈 (60cm)
  for (let i = 0; i <= 2; i++) {
    const p = i * 512;
    g.strokeStyle = 'rgba(96,92,94,0.9)';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(p, 0);
    g.lineTo(p, S);
    g.moveTo(0, p);
    g.lineTo(S, p);
    g.stroke();
  }
  // 거칠기 (반광택)
  const rc = cv(S);
  const rg = cx(rc);
  rg.fillStyle = '#787878';
  rg.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * S,
      y = Math.random() * S,
      r = rand(30, 170);
    const grd = rg.createRadialGradient(x, y, 0, x, y, r);
    const v = rand(100, 150) | 0;
    grd.addColorStop(0, `rgba(${v},${v},${v},0.45)`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    rg.fillStyle = grd;
    rg.fillRect(x - r, y - r, r * 2, r * 2);
  }
  grain(rc, 5000, 0.2, 2, 150);
  return {
    map: tex(c, { repeat: [1, 1], srgb: true, aniso }),
    rough: tex(rc, { repeat: [1, 1], aniso }),
  };
}

/* ───────────── 복도 천장: 원형 요철이 있는 흰 천장판 ───────────── */
function corrCeilMaps(aniso) {
  const S = 512;
  const c = cv(S);
  const g = cx(c);
  g.fillStyle = '#e9e7e1';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      const x = i * (S / 2),
        y = j * (S / 2);
      g.strokeStyle = 'rgba(168,164,156,0.95)';
      g.lineWidth = 4;
      g.strokeRect(x + 2, y + 2, S / 2 - 4, S / 2 - 4);
      const cx0 = x + S / 4,
        cy0 = y + S / 4;
      const grd = g.createRadialGradient(cx0 - 14, cy0 - 14, 4, cx0, cy0, S / 5);
      grd.addColorStop(0, 'rgba(255,255,255,0.95)');
      grd.addColorStop(0.55, 'rgba(222,219,212,0.75)');
      grd.addColorStop(1, 'rgba(176,172,164,0.9)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(cx0, cy0, S / 5.2, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(150,146,138,0.55)';
      g.lineWidth = 3;
      g.stroke();
    }
  }
  grain(c, 4000, 0.04, 1.2, 215);
  return { map: tex(c, { repeat: [1, 1], srgb: true, aniso }) };
}

/* ───────────── 벽: 흰색 직사각형 타일 (30 x 60cm) ───────────── */
function wallTileMaps(aniso) {
  const W = 512,
    H = 1024;
  const c = cv(W, H);
  const g = cx(c);
  g.fillStyle = '#cfcdc6';
  g.fillRect(0, 0, W, H);
  // 타일 2열 x 4행 (0.6m x 2.4m)
  const tw = W / 2,
    th = H / 4;
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 4; j++) {
      const v = rand(246, 252) | 0;
      g.fillStyle = `rgb(${v},${v},${v - 2})`;
      g.fillRect(i * tw + 2, j * th + 2, tw - 4, th - 4);
      // 유약의 미세한 광택 그라데이션
      const grd = g.createLinearGradient(i * tw, j * th, i * tw + tw, j * th + th);
      grd.addColorStop(0, 'rgba(255,255,255,0.10)');
      grd.addColorStop(0.55, 'rgba(230,232,234,0.06)');
      grd.addColorStop(1, 'rgba(255,255,255,0.02)');
      g.fillStyle = grd;
      g.fillRect(i * tw + 2, j * th + 2, tw - 4, th - 4);
      g.strokeStyle = 'rgba(196,196,190,0.5)';
      g.lineWidth = 1;
      g.strokeRect(i * tw + 3, j * th + 3, tw - 6, th - 6);
    }
  }
  grain(c, 5000, 0.05, 1.4, 210);
  return { map: tex(c, { repeat: [1, 1], srgb: true, aniso }) };
}

/* ───────────── 가로 줄무늬 흰 벽 패널 ───────────── */
function louverMap(aniso) {
  const W = 512,
    H = 512;
  const c = cv(W, H);
  const g = cx(c);
  g.fillStyle = '#f2f1ed';
  g.fillRect(0, 0, W, H);
  const n = 12;
  for (let i = 0; i <= n; i++) {
    const y = (i * H) / n;
    const grd = g.createLinearGradient(0, y - 6, 0, y + 6);
    grd.addColorStop(0, 'rgba(214,212,206,0.0)');
    grd.addColorStop(0.45, 'rgba(178,175,168,0.55)');
    grd.addColorStop(0.6, 'rgba(232,230,224,0.9)');
    grd.addColorStop(1, 'rgba(250,249,246,0.0)');
    g.fillStyle = grd;
    g.fillRect(0, y - 6, W, 12);
  }
  grain(c, 6000, 0.05, 1.4, 205);
  return { map: tex(c, { repeat: [1, 1], srgb: true, aniso }) };
}

/* ───────────── 자동문 버튼 (검은 판 + AUTO + 열림 스티커) ───────────── */
function autoPanelMap() {
  const W = 256,
    H = 700;
  const c = cv(W, H);
  const g = cx(c);
  g.fillStyle = '#1b1d1f';
  g.fillRect(0, 0, W, H);
  const sh = g.createLinearGradient(0, 0, W, 0);
  sh.addColorStop(0, 'rgba(255,255,255,0.10)');
  sh.addColorStop(0.45, 'rgba(255,255,255,0.02)');
  sh.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = sh;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#f2f2f2';
  g.font = 'bold 60px Helvetica, Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('AUTO', W / 2, 96);
  // 손바닥 아이콘 박스
  g.strokeStyle = 'rgba(226,226,226,0.85)';
  g.lineWidth = 4;
  g.strokeRect(64, 130, 128, 128);
  g.beginPath();
  g.moveTo(104, 226);
  g.lineTo(104, 190);
  g.quadraticCurveTo(104, 172, 118, 172);
  g.quadraticCurveTo(132, 172, 132, 190);
  g.lineTo(132, 200);
  g.lineTo(132, 180);
  g.quadraticCurveTo(132, 164, 146, 164);
  g.quadraticCurveTo(160, 164, 160, 182);
  g.lineTo(160, 196);
  g.quadraticCurveTo(162, 182, 174, 182);
  g.quadraticCurveTo(186, 182, 186, 198);
  g.lineTo(186, 232);
  g.lineTo(150, 232);
  g.closePath();
  g.lineWidth = 5;
  g.stroke();
  // 물리 버튼
  g.fillStyle = '#0e0f10';
  g.fillRect(70, 286, 116, 74);
  g.strokeStyle = 'rgba(150,150,150,0.55)';
  g.lineWidth = 3;
  g.strokeRect(70, 286, 116, 74);
  // 흰 스티커 (열림)
  g.save();
  g.translate(W / 2, 470);
  g.rotate(-0.04);
  g.fillStyle = '#f4f2ea';
  g.fillRect(-78, -96, 156, 192);
  g.fillStyle = '#2b2b2b';
  g.font = 'bold 46px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('열', 0, -22);
  g.fillText('림', 0, 34);
  g.fillStyle = '#8a8a86';
  g.font = '20px system-ui, sans-serif';
  g.fillText('버튼을 누르세요', 0, 76);
  g.restore();
  return tex(c, { srgb: true });
}

/* ───────────── 초록 로고 매트 (세상을 섬기는 자성교회) ───────────── */
function matLogoMap() {
  const W = 768,
    H = 448;
  const c = cv(W, H);
  const g = cx(c);
  g.fillStyle = '#15161a';
  g.fillRect(0, 0, W, H);
  grain(c, 9000, 0.14, 1.6, 70);
  g.strokeStyle = 'rgba(80,84,90,0.9)';
  g.lineWidth = 8;
  g.strokeRect(14, 14, W - 28, H - 28);
  // 초록 로고 마크
  g.fillStyle = '#3f9a5f';
  g.beginPath();
  g.arc(W / 2 - 168, H / 2 - 34, 44, 0, TAU);
  g.fill();
  g.fillStyle = '#15161a';
  g.fillRect(W / 2 - 176, H / 2 - 78, 16, 88);
  g.fillRect(W / 2 - 200, H / 2 - 44, 64, 16);
  // 교회 이름
  g.fillStyle = '#2f8f55';
  g.font = 'bold 62px system-ui, sans-serif';
  g.textAlign = 'left';
  g.fillText('세상을 섬기는', W / 2 - 92, H / 2 - 40);
  g.fillText('자성교회', W / 2 - 92, H / 2 + 40);
  g.fillStyle = 'rgba(120,200,150,0.55)';
  g.font = '24px system-ui, sans-serif';
  g.fillText('JASUNG CHURCH', W / 2 - 90, H / 2 + 88);
  return tex(c, { srgb: true });
}

/* ───────────── 계단실 안내 표지 (빨간 바탕) ───────────── */
function stairSignMap() {
  const W = 512,
    H = 160;
  const c = cv(W, H);
  const g = cx(c);
  g.fillStyle = '#b1262b';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fdf7f2';
  g.font = 'bold 66px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('계단 · 엘리베이터', W / 2, 100);
  g.strokeStyle = 'rgba(255,255,255,0.65)';
  g.lineWidth = 4;
  g.strokeRect(12, 12, W - 24, H - 24);
  return tex(c, { srgb: true });
}

export function createTextureLibrary(maxAniso = 8) {
  const a = Math.min(8, maxAniso || 8);
  return {
    floor: floorMaps(a),
    ceiling: ceilingMaps(a),
    wall: wallMaps(a),
    wood: woodMaps(a),
    metal: metalMaps(a),
    plastic: plasticMaps(a),
    blind: blindMaps(a),
    clock: clockMap(),
    exit: exitSignMap(),
    bible: bibleMap(),
    screen: screenMap(),
    poster: posterMap('notice'),
    menu: posterMap('menu'),
    marble: marbleMap(a),
    foil: foilMap(a),
    blob: blobMap(),
    floorAO: floorAOMap(),
    page: pageMap(),
    cafeWood: cafeWoodMaps(a),
    whiteMarble: whiteMarbleMaps(a),
    sunset: sunsetMap(),
    carpet: carpetMaps(a),
    roof: roofTileMaps(a),
    ground: groundMaps(a),
    corridor: corridorTileMaps(a),
    corrCeil: corrCeilMaps(a),
    wallTile: wallTileMaps(a),
    louver: louverMap(a),
    autoPanel: autoPanelMap(),
    matLogo: matLogoMap(),
    stairSign: stairSignMap(),
  };
}
