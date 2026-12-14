/* 하늘열차 3D — 캔버스 텍스처 모음 (외부 리소스 없이 전부 코드로 그린다) */
import * as THREE from './three.module.js';

const KFONT = '"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",system-ui,sans-serif';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTex(c, { rx = 1, ry = 1, aniso = 4, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function noise(ctx, w, h, amount, alpha = 0.06, light = '#ffffff') {
  for (let i = 0; i < amount; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const r = Math.random() * 2 + 0.5;
    ctx.fillStyle = light;
    ctx.globalAlpha = alpha * Math.random();
    ctx.fillRect(x, y, r, r);
  }
  ctx.globalAlpha = 1;
}

/* ── 하늘 (equirect) ── */
export function makeSky(kind) {
  const w = 1024;
  const h = 512;
  const c = canvas(w, h);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, h);
  let horizonGlow = 'rgba(255,220,170,0)';
  if (kind === 'sunset') {
    g.addColorStop(0, '#1b2a52');
    g.addColorStop(0.34, '#3f4d80');
    g.addColorStop(0.52, '#a86a72');
    g.addColorStop(0.62, '#e58a5b');
    g.addColorStop(0.72, '#f6b977');
    g.addColorStop(0.82, '#7a5a55');
    g.addColorStop(1, '#2a2320');
    horizonGlow = 'rgba(255,190,120,0.55)';
  } else if (kind === 'night') {
    g.addColorStop(0, '#050a14');
    g.addColorStop(0.45, '#0a1526');
    g.addColorStop(0.7, '#122437');
    g.addColorStop(0.85, '#1d3a4d');
    g.addColorStop(1, '#0b1620');
    horizonGlow = 'rgba(90,180,220,0.22)';
  } else {
    g.addColorStop(0, '#2f6fb5');
    g.addColorStop(0.4, '#5b9dd8');
    g.addColorStop(0.66, '#a8cdec');
    g.addColorStop(0.78, '#dceaf5');
    g.addColorStop(0.9, '#b9cad6');
    g.addColorStop(1, '#8d9aa4');
    horizonGlow = 'rgba(255,246,220,0.5)';
  }
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);

  // 별 (야간)
  if (kind === 'night') {
    for (let i = 0; i < 420; i++) {
      const sx = Math.random() * w;
      const sy = Math.random() * h * 0.55;
      const a = Math.random() * 0.85 + 0.15;
      x.fillStyle = `rgba(255,255,255,${a})`;
      x.fillRect(sx, sy, Math.random() < 0.15 ? 2 : 1, Math.random() < 0.15 ? 2 : 1);
    }
  }

  // 구름 (낮 / 노을)
  if (kind !== 'night') {
    for (let i = 0; i < (kind === 'sunset' ? 34 : 26); i++) {
      const cx = Math.random() * w;
      const cy = h * (0.18 + Math.random() * 0.42);
      const rx = 60 + Math.random() * 150;
      const ry = 10 + Math.random() * 26;
      const grd = x.createRadialGradient(cx, cy, 1, cx, cy, rx);
      const col = kind === 'sunset' ? '255,205,170' : '255,255,255';
      grd.addColorStop(0, `rgba(${col},${0.26 + Math.random() * 0.16})`);
      grd.addColorStop(1, `rgba(${col},0)`);
      x.save();
      x.translate(cx, cy);
      x.scale(1, ry / rx);
      x.translate(-cx, -cy);
      x.fillStyle = grd;
      x.beginPath();
      x.arc(cx, cy, rx, 0, Math.PI * 2);
      x.fill();
      x.restore();
    }
  }

  // 지평선 띠
  const hz = x.createLinearGradient(0, h * 0.62, 0, h);
  hz.addColorStop(0, horizonGlow);
  hz.addColorStop(0.55, kind === 'night' ? 'rgba(20,40,55,0.85)' : 'rgba(120,140,150,0.6)');
  hz.addColorStop(1, kind === 'night' ? '#0a1119' : '#7c8b93');
  x.fillStyle = hz;
  x.fillRect(0, h * 0.62, w, h * 0.38);

  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/* ── 1층 차도 (4차로 + 중앙선) ── */
export function makeRoad(aniso) {
  const w = 256;
  const h = 512;
  const c = canvas(w, h);
  const x = c.getContext('2d');
  x.fillStyle = '#2b2d31';
  x.fillRect(0, 0, w, h);
  noise(x, w, h, 5200, 0.1, '#ffffff');
  noise(x, w, h, 3200, 0.12, '#000000');

  // v: 0 = 도로 바깥쪽(z=-7.4), 1 = 보도쪽(z=6.0). 차로 3.35m × 4
  const Z0 = -7.4;
  const Z1 = 6.0;
  const vOf = (z) => ((z - Z0) / (Z1 - Z0)) * h;

  const line = (z, col, wid, dash) => {
    x.save();
    x.strokeStyle = col;
    x.lineWidth = wid;
    if (dash) x.setLineDash([38, 34]);
    x.beginPath();
    x.moveTo(w / 2, vOf(z));
    x.lineTo(w / 2, vOf(z));
    x.stroke();
    // 세로(길이) 방향 점선이므로 실제 선은 x축 방향 띠로 그린다
    x.restore();
    x.fillStyle = col;
    if (dash) {
      for (let y = 0; y < h; y += 72) {
        x.fillRect(w * 0.5 - wid / 2, vOf(z) - 1, wid, 36);
      }
    } else {
      x.fillRect(w * 0.35, vOf(z) - wid / 2, w * 0.3, wid);
    }
  };
  // 가운데 이중 황선
  x.fillStyle = '#e8c33c';
  x.fillRect(0, vOf(-0.78) - 2.5, w, 3.5);
  x.fillRect(0, vOf(-0.62) - 1.5, w, 3.5);
  // 차선 점선 (흰색)
  x.fillStyle = '#e9eef2';
  for (const z of [-4.05, 2.65]) {
    for (let y = 0; y < h; y += 76) {
      const yy = vOf(z) - 2;
      x.fillRect(0, yy, w, 3);
      y += 0;
    }
  }
  // 점선을 길이 방향으로 끊기: 위에서 그린 띠를 지우고 다시 그린다
  x.clearRect(0, 0, 0, 0);
  // 가장자리 흰 실선
  x.fillStyle = '#e9eef2';
  x.fillRect(0, vOf(-7.0) - 2, w, 4);
  x.fillRect(0, vOf(5.6) - 2, w, 4);
  // 노면 얼룩
  for (let i = 0; i < 26; i++) {
    x.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.08})`;
    x.beginPath();
    x.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 40, 6 + Math.random() * 22, 0, 0, Math.PI * 2);
    x.fill();
  }
  return toTex(c, { aniso });
}

/* 차선 점선은 길이 방향이므로 별도 타일로 그린다 (도로는 두 겹으로 깐다) */
export function makeRoadBase(aniso) {
  const w = 256;
  const h = 512;
  const c = canvas(w, h);
  const x = c.getContext('2d');
  x.fillStyle = '#2c2e33';
  x.fillRect(0, 0, w, h);
  noise(x, w, h, 6000, 0.11, '#ffffff');
  noise(x, w, h, 4000, 0.14, '#000000');
  for (let i = 0; i < 30; i++) {
    x.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.07})`;
    x.beginPath();
    x.ellipse(Math.random() * w, Math.random() * h, 12 + Math.random() * 46, 8 + Math.random() * 26, 0, 0, Math.PI * 2);
    x.fill();
  }
  return toTex(c, { aniso });
}

export function makeLaneMarks(aniso) {
  // 타일 길이 = 24m, 폭 = 도로 폭 13.4m (UV 그대로)
  const w = 256;
  const h = 512;
  const c = canvas(w, h);
  const x = c.getContext('2d');
  const Z0 = -7.4;
  const Z1 = 6.0;
  const vOf = (z) => ((z - Z0) / (Z1 - Z0)) * h;
  x.clearRect(0, 0, w, h);
  // 흰 점선 차선
  x.fillStyle = 'rgba(238,243,247,0.94)';
  for (const z of [-4.05, 2.65]) {
    for (let k = 0; k < 3; k++) {
      x.fillRect(0, vOf(z) - 2, w, 4);
      break;
    }
  }
  // 점선을 세로로 끊으려면 각 차선을 y 구간으로 나눈다
  x.clearRect(0, 0, w, h);
  for (const z of [-4.05, 2.65]) {
    const yy = vOf(z);
    for (let k = 0; k < 3; k++) {
      const seg = h / 3;
      x.fillStyle = 'rgba(238,243,247,0.92)';
      x.fillRect(0, yy - 2 + k * seg, w, 4);
      x.clearRect(0, yy - 2 + k * seg + seg * 0.45, w, seg * 0.55);
    }
  }
  // 중앙 이중 황선
  x.fillStyle = '#e3bf3d';
  x.fillRect(0, vOf(-0.85) - 2, w, 3.5);
  x.fillRect(0, vOf(-0.55) - 2, w, 3.5);
  // 가장자리 실선
  x.fillStyle = 'rgba(238,243,247,0.9)';
  x.fillRect(0, vOf(-7.05) - 2.5, w, 5);
  x.fillRect(0, vOf(5.65) - 2.5, w, 5);
  return toTex(c, { aniso });
}

/* ── 보도 (보도블럭) ── */
export function makeSidewalk(aniso) {
  const s = 256;
  const c = canvas(s, s);
  const x = c.getContext('2d');
  x.fillStyle = '#9b9a93';
  x.fillRect(0, 0, s, s);
  const tile = 32;
  for (let gy = 0; gy < s / tile; gy++) {
    for (let gx = 0; gx < s / tile; gx++) {
      const off = gy % 2 ? tile / 2 : 0;
      const px = gx * tile + off - tile / 2;
      const v = 0.9 + Math.random() * 0.16;
      x.fillStyle = `rgb(${Math.round(150 * v)},${Math.round(149 * v)},${Math.round(142 * v)})`;
      x.fillRect(px + 1.2, gy * tile + 1.2, tile - 2.4, tile - 2.4);
    }
  }
  x.strokeStyle = 'rgba(90,90,86,0.35)';
  x.lineWidth = 1;
  for (let i = 0; i <= s; i += tile) {
    x.beginPath();
    x.moveTo(0, i);
    x.lineTo(s, i);
    x.stroke();
  }
  noise(x, s, s, 2400, 0.09, '#ffffff');
  return toTex(c, { aniso });
}

/* ── 건물 외벽 (창문 + 야간 조명) ── */
export function makeFacade(style = 0, aniso = 4) {
  const w = 256;
  const h = 256;
  const map = canvas(w, h);
  const lit = canvas(w, h);
  const m = map.getContext('2d');
  const l = lit.getContext('2d');
  l.fillStyle = '#000000';
  l.fillRect(0, 0, w, h);

  const walls = ['#b9b6ae', '#a9b0b6', '#c8c2b4', '#8f9aa4', '#d3cec4'];
  m.fillStyle = walls[style % walls.length];
  m.fillRect(0, 0, w, h);
  noise(m, w, h, 1600, 0.07, '#ffffff');

  const cols = 6;
  const rows = 8;
  const cw = w / cols;
  const ch = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c2 = 0; c2 < cols; c2++) {
      const px = c2 * cw + cw * 0.16;
      const py = r * ch + ch * 0.18;
      const ww = cw * 0.68;
      const hh = ch * 0.56;
      m.fillStyle = '#2a3742';
      m.fillRect(px, py, ww, hh);
      m.fillStyle = 'rgba(255,255,255,0.12)';
      m.fillRect(px, py, ww, hh * 0.28);
      if (Math.random() < 0.42) {
        const tone = Math.random() < 0.6 ? [255, 226, 168] : [232, 244, 255];
        const a = 0.55 + Math.random() * 0.45;
        l.fillStyle = `rgba(${tone[0]},${tone[1]},${tone[2]},${a})`;
        l.fillRect(px, py, ww, hh);
      }
    }
  }
  // 층 띠
  m.fillStyle = 'rgba(0,0,0,0.08)';
  for (let r = 0; r < rows; r++) m.fillRect(0, r * ch + ch - 3, w, 3);
  return { map: toTex(map, { aniso }), emissive: toTex(lit, { aniso }) };
}

/* ── 역명판 / 안내 사인 ── */
export function makeStationSign(name, en, idx, nextName, aniso = 4) {
  const w = 1024;
  const h = 256;
  const c = canvas(w, h);
  const x = c.getContext('2d');
  x.fillStyle = '#0c1116';
  x.fillRect(0, 0, w, h);
  x.fillStyle = '#0f2b3a';
  x.fillRect(0, h - 42, w, 42);
  // 번호 배지
  x.fillStyle = '#25d3ea';
  x.beginPath();
  x.arc(112, h * 0.46, 56, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#06222b';
  x.font = `800 ${idx >= 10 ? 54 : 62}px ${KFONT}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(String(idx + 1), 112, h * 0.47);

  x.fillStyle = '#ffffff';
  x.textAlign = 'left';
  x.font = `800 78px ${KFONT}`;
  x.fillText(name, 194, h * 0.4);
  x.fillStyle = '#7fe3f0';
  x.font = `600 34px ${KFONT}`;
  x.fillText(en, 198, h * 0.66);
  x.fillStyle = '#a9c4cf';
  x.font = `500 26px ${KFONT}`;
  x.fillText(`다음역  ${nextName}`, 198, h - 21);
  // 하늘열차 로고 라인
  x.fillStyle = '#25d3ea';
  x.fillRect(w - 250, h * 0.28, 190, 6);
  x.fillStyle = '#cfeff6';
  x.font = `600 24px ${KFONT}`;
  x.textAlign = 'right';
  x.fillText('하늘열차 SKY LINE', w - 60, h * 0.5);
  return toTex(c, { aniso });
}

/* ── 열차 행선 LED ── */
export function makeLED(text, sub, aniso = 4) {
  const w = 512;
  const h = 128;
  const c = canvas(w, h);
  const x = c.getContext('2d');
  x.fillStyle = '#05090c';
  x.fillRect(0, 0, w, h);
  x.fillStyle = '#ffb340';
  x.font = `800 44px ${KFONT}`;
  x.textAlign = 'left';
  x.textBaseline = 'middle';
  x.fillText(text, 20, sub ? 46 : h / 2);
  if (sub) {
    x.fillStyle = '#7fe3f0';
    x.font = `600 34px ${KFONT}`;
    x.fillText(sub, 20, 96);
  }
  // LED 도트 느낌
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

/* ── 작은 라벨 (차량 정원 등) ── */
export function makeLabel(text, sub, aniso = 4) {
  const w = 512;
  const h = 128;
  const c = canvas(w, h);
  const x = c.getContext('2d');
  x.clearRect(0, 0, w, h);
  x.fillStyle = 'rgba(8,20,28,0.86)';
  x.beginPath();
  x.roundRect(4, 18, w - 8, h - 36, 22);
  x.fill();
  x.strokeStyle = '#5fe6ff';
  x.lineWidth = 4;
  x.stroke();
  x.fillStyle = '#e8fbff';
  x.font = `800 46px ${KFONT}`;
  x.textAlign = 'left';
  x.textBaseline = 'middle';
  x.fillText(text, 26, sub ? 46 : h / 2);
  if (sub) {
    x.fillStyle = '#6fd8e8';
    x.font = `600 26px ${KFONT}`;
    x.fillText(sub, 26, 88);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

/* ── 광고 / 상가 간판 ── */
export function makeShopSign(text, hue = 350, aniso = 4) {
  const w = 512;
  const h = 128;
  const c = canvas(w, h);
  const x = c.getContext('2d');
  x.fillStyle = `hsl(${hue}, 62%, 42%)`;
  x.fillRect(0, 0, w, h);
  x.fillStyle = 'rgba(255,255,255,0.9)';
  x.fillRect(0, h - 10, w, 10);
  x.fillStyle = '#ffffff';
  x.font = `800 62px ${KFONT}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, w / 2, h / 2 + 2);
  return toTex(c, { aniso });
}

/* ── 잔디 / 흙 ── */
export function makeGrass(aniso) {
  const s = 256;
  const c = canvas(s, s);
  const x = c.getContext('2d');
  x.fillStyle = '#4a6b45';
  x.fillRect(0, 0, s, s);
  for (let i = 0; i < 2600; i++) {
    const g = 90 + Math.random() * 70;
    x.fillStyle = `rgba(${g * 0.6},${g},${g * 0.5},0.5)`;
    x.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
  noise(x, s, s, 900, 0.06, '#000000');
  return toTex(c, { aniso });
}

/* ── 콘크리트 (교각·역 구조물) ── */
export function makeConcrete(aniso) {
  const s = 256;
  const c = canvas(s, s);
  const x = c.getContext('2d');
  x.fillStyle = '#b3b3ad';
  x.fillRect(0, 0, s, s);
  noise(x, s, s, 3000, 0.09, '#ffffff');
  noise(x, s, s, 2400, 0.1, '#000000');
  x.strokeStyle = 'rgba(120,120,114,0.35)';
  x.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    x.beginPath();
    x.moveTo(0, i * 64 + 12);
    x.lineTo(s, i * 64 + 12);
    x.stroke();
  }
  return toTex(c, { aniso });
}
