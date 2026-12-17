/* 친교실 3D — 2026-12-17 새 사진 18장 기준으로 다시 맞춘 공간 모델. 사람은 넣지 않는다.
   좌표: x = 동쪽(+), z = 남쪽(+).
   큰 직사각형 하나가 카페(북) + 식당 홀(가운데) + 주방(남쪽 벽)이고, 서쪽 전체가 블라인드 창벽.
   동쪽은 남북 일자형 유리벽(단독 유리문 → 기둥 → 넓은 자동 미닫이문 → 기둥 → 유리 파티션)이고
   그 너머로 남북으로 긴 복도, 복도 북쪽 끝 이중 유리문 너머가 계단실이다. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

export const ROOM = {
  minX: -11.8,
  maxX: 0.2,
  minZ: -7.4,
  maxZ: 8.4,
  h: 3.32,
  glassX: 0.2, // 동쪽 유리벽 라인
  cafeZ: -1.2, // 카페(회색 타일) ↔ 식당 홀(카펫)
  kitchenZ: 5.2, // 식당 홀 ↔ 주방 스트립
  doorZ1: -3.4,
  doorZ2: -0.6, // 넓은 자동 미닫이 유리문
  singleZ1: -5.6,
  singleZ2: -4.6, // 카페 소파 옆 단독 유리문
  stairDoorX1: 0.35,
  stairDoorX2: 1.85, // 복도 북쪽 끝 이중 유리문
};
export const CORR = { x1: 0.2, x2: 2.1, z1: -7.4, z2: 8.4, h: 2.82 };
export const STAIR = { x1: 0.2, x2: 3.6, z1: -10.9, z2: -7.4, h: 3.7 };

ROOM.poly = [
  [-11.8, -7.4],
  [0.2, -7.4],
  [0.2, -10.9],
  [3.6, -10.9],
  [3.6, -7.4],
  [2.1, -7.4],
  [2.1, 8.4],
  [-11.8, 8.4],
];

const inRect = (x, z, x1, x2, z1, z2, m = 0) => x >= x1 + m && x <= x2 - m && z >= z1 + m && z <= z2 - m;

ROOM.inside = (x, z, m = 0) => {
  // 홀(카페·식당·주방)
  if (inRect(x, z, -11.8, 0.2, -7.4, 8.4, m)) return true;
  // 복도 (서쪽은 유리벽 충돌체가 막는다)
  if (x >= 0.2 && x <= 2.1 - m && z >= -7.4 - m && z <= 8.4 - m) return true;
  // 계단실
  if (inRect(x, z, 0.2, 3.6, -10.9, -7.4, m)) return true;
  // 넓은 자동문 문턱 (홀 ↔ 복도)
  if (x >= 0.2 - m - 0.02 && x <= 0.2 + m + 0.02 && z >= ROOM.doorZ1 + m && z <= ROOM.doorZ2 - m) return true;
  // 복도 ↔ 계단실 이중문 문턱
  if (x >= ROOM.stairDoorX1 + m && x <= ROOM.stairDoorX2 - m && z >= -7.4 - m - 0.02 && z <= -7.4 + m + 0.02) return true;
  return false;
};

const TAU = Math.PI * 2;

/* ── 작은 도우미 ── */
function rb(w, h, d, r = 0.015, seg = 3) {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, Math.min(w, h, d) / 2 - 1e-4));
}
function tubeGeo(a, b, r, seg = 8) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, false);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const m = new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}
function mergeAll(list) {
  const geos = list.filter(Boolean);
  if (!geos.length) return null;
  return mergeGeometries(geos, false);
}

export function buildWorld(scene, tex, opts = {}) {
  const colliders = [];
  const fans = [];
  const doorSets = [];
  const clickables = [];
  const api = {
    colliders,
    fans,
    doorSets,
    clickables,
    spots: {},
    lights: {},
    map: { blocks: [], zones: [], doors: [] },
    sun: null,
    hemi: null,
    sky: {},
    panelMat: null,
    evening: false,
  };

  /* ── 재질 ── */
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xa8acb1, metalness: 0.45, roughness: 0.36, envMapIntensity: 1.0 });
  const M = {
    wall: new THREE.MeshStandardMaterial({
      map: tex.wall.map,
      color: 0xf4f3f0,
      roughness: 0.95,
      metalness: 0,
      envMapIntensity: 0.45,
      emissive: 0xf2efe8,
      emissiveIntensity: 0.02,
    }),
    wallPlain: new THREE.MeshStandardMaterial({ color: 0xf3f2ef, roughness: 0.95, envMapIntensity: 0.4, emissive: 0xf0ede6, emissiveIntensity: 0.02 }),
    ceiling: new THREE.MeshStandardMaterial({ map: tex.ceiling.map, roughness: 0.96, envMapIntensity: 0.35, emissive: 0xfbfaf6, emissiveIntensity: 0.1 }),
    base: new THREE.MeshStandardMaterial({ color: 0x45484c, roughness: 0.55, metalness: 0.08 }),
    wood: new THREE.MeshStandardMaterial({
      map: tex.wood.map,
      roughnessMap: tex.wood.rough,
      roughness: 1,
      metalness: 0.02,
      envMapIntensity: 0.55,
    }),
    woodDark: new THREE.MeshStandardMaterial({ color: 0x5b4630, roughness: 0.55 }),
    steel: new THREE.MeshStandardMaterial({
      map: tex.metal.map,
      color: 0xe9ecef,
      metalness: 0.88,
      roughnessMap: tex.metal.rough,
      roughness: 0.32,
      envMapIntensity: 1.55,
    }),
    steelDull: new THREE.MeshStandardMaterial({
      map: tex.metal.map,
      color: 0xcdd1d5,
      metalness: 0.7,
      roughness: 0.38,
      envMapIntensity: 0.9,
    }),
    steelDark: new THREE.MeshStandardMaterial({ color: 0x7c8085, metalness: 0.6, roughness: 0.38 }),
    alu: new THREE.MeshStandardMaterial({ color: 0xa7acb1, metalness: 0.6, roughness: 0.4 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xd8e8ea,
      metalness: 0,
      roughness: 0.05,
      transparent: true,
      opacity: 0.14,
      envMapIntensity: 1.8,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    glassShelf: new THREE.MeshPhysicalMaterial({
      color: 0xe7f2f2,
      metalness: 0,
      roughness: 0.08,
      transparent: true,
      opacity: 0.28,
      envMapIntensity: 1.4,
      clearcoat: 1,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    frost: new THREE.MeshPhysicalMaterial({
      color: 0xe6efef,
      metalness: 0,
      roughness: 0.38,
      transparent: true,
      opacity: 0.46,
      envMapIntensity: 1.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    // 동쪽 유리 파티션: 초록빛 도는 반투명 유리
    frostGreen: new THREE.MeshPhysicalMaterial({
      color: 0xb9d4c8,
      metalness: 0,
      roughness: 0.4,
      transparent: true,
      opacity: 0.52,
      envMapIntensity: 1.1,
      clearcoat: 0.5,
      clearcoatRoughness: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    // 계단실 이중 미닫이문: 흰 불투명 유리 필름
    frostWhite: new THREE.MeshPhysicalMaterial({
      color: 0xeef1ef,
      metalness: 0,
      roughness: 0.5,
      transparent: true,
      opacity: 0.86,
      envMapIntensity: 0.9,
      clearcoat: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    // 화장실 초록빛 반투명 유리문
    greenGlass: new THREE.MeshPhysicalMaterial({
      color: 0x86ab96,
      roughness: 0.36,
      metalness: 0,
      transparent: true,
      opacity: 0.74,
      envMapIntensity: 1.25,
      clearcoat: 0.7,
      clearcoatRoughness: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    blind: new THREE.MeshStandardMaterial({
      map: tex.blind.map,
      bumpMap: tex.blind.bump,
      bumpScale: 0.02,
      roughness: 0.82,
      metalness: 0.02,
      side: THREE.DoubleSide,
      emissive: 0xfff6e6,
      emissiveIntensity: 0.32,
    }),
    chairWhite: new THREE.MeshStandardMaterial({
      map: tex.plastic.map,
      color: 0xf4f1ec,
      roughness: 0.62,
      metalness: 0.02,
      envMapIntensity: 0.55,
    }),
    plasticTable: new THREE.MeshStandardMaterial({
      map: tex.plastic.map,
      color: 0xf6f4ef,
      roughness: 0.55,
      metalness: 0.02,
      envMapIntensity: 0.6,
    }),
    metalDark: new THREE.MeshStandardMaterial({ color: 0x2a2d31, metalness: 0.7, roughness: 0.4, envMapIntensity: 0.9 }),
    black: new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.52, metalness: 0.12 }),
    blackGloss: new THREE.MeshStandardMaterial({ color: 0x121416, roughness: 0.22, metalness: 0.35 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xe6ad1d, roughness: 0.4, metalness: 0.05, envMapIntensity: 0.7 }),
    red: new THREE.MeshStandardMaterial({ color: 0xc9302a, roughness: 0.42, metalness: 0.06 }),
    blade: new THREE.MeshPhysicalMaterial({
      color: 0xe13a2c,
      roughness: 0.32,
      metalness: 0.05,
      clearcoat: 0.8,
      clearcoatRoughness: 0.18,
      side: THREE.DoubleSide,
    }),
    white: new THREE.MeshStandardMaterial({ color: 0xf2f1ee, roughness: 0.62, metalness: 0.02 }),
    riceCooker: new THREE.MeshPhysicalMaterial({
      color: 0x2b2e32,
      roughness: 0.3,
      metalness: 0.35,
      clearcoat: 0.5,
      clearcoatRoughness: 0.25,
    }),
    foil: new THREE.MeshStandardMaterial({
      map: tex.metal.map,
      roughnessMap: tex.metal.rough,
      bumpMap: tex.foil.bump,
      bumpScale: 0.02,
      metalness: 0.9,
      roughness: 0.22,
      envMapIntensity: 1.5,
    }),
    panel: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2dc, emissiveIntensity: 1.35, roughness: 0.5, metalness: 0 }),
    panelFrame: new THREE.MeshStandardMaterial({ color: 0xdedcd7, roughness: 0.7 }),
    clock: new THREE.MeshBasicMaterial({ map: tex.clock, toneMapped: false }),
    exit: new THREE.MeshBasicMaterial({ map: tex.exit, toneMapped: false, side: THREE.DoubleSide }),
    poster: new THREE.MeshStandardMaterial({ map: tex.poster, roughness: 0.85 }),
    menu: new THREE.MeshStandardMaterial({ map: tex.menu, roughness: 0.9 }),
    bible: new THREE.MeshStandardMaterial({ map: tex.bible, roughness: 0.62 }),
    page: new THREE.MeshStandardMaterial({ map: tex.page, roughness: 0.9, side: THREE.DoubleSide }),
    screen: new THREE.MeshBasicMaterial({ map: tex.screen, toneMapped: false }),
    aluBody: new THREE.MeshStandardMaterial({ color: 0xb7bcc1, metalness: 0.85, roughness: 0.34 }),
    carton: new THREE.MeshStandardMaterial({ color: 0xa9835a, roughness: 0.92 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x2f6fbf, roughness: 0.5 }),
    basinBlue: new THREE.MeshStandardMaterial({ color: 0x2b7fbe, roughness: 0.55 }),
    sunset: new THREE.MeshBasicMaterial({ map: tex.sunset, toneMapped: false }),
    autoPanel: new THREE.MeshStandardMaterial({ map: tex.autoPanel, roughness: 0.52, metalness: 0.08, envMapIntensity: 0.7 }),
    frameBlack: new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.38, metalness: 0.55, envMapIntensity: 0.8 }),
  };

  /* ── 그룹 ── */
  const world = new THREE.Group();
  world.name = 'hall';
  scene.add(world);
  const shell = new THREE.Group();
  const ceilingG = new THREE.Group();
  const kitchenG = new THREE.Group();
  const cafeG = new THREE.Group();
  const diningG = new THREE.Group();
  const detailG = new THREE.Group();
  const exteriorG = new THREE.Group();
  const corridorG = new THREE.Group();
  world.add(shell, ceilingG, kitchenG, cafeG, diningG, detailG, exteriorG, corridorG);
  api.groups = { shell, ceilingG, kitchenG, cafeG, diningG, detailG, exteriorG, corridorG };

  function mesh(geo, mat, parent, cast = true, receive = true) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = receive;
    if (parent) parent.add(m);
    return m;
  }
  function box(w, h, d, mat, parent, cast = true) {
    return mesh(new THREE.BoxGeometry(w, h, d), mat, parent, cast, true);
  }
  function addCollider(x, z, w, d, on = true) {
    const c = { x1: x - w / 2, x2: x + w / 2, z1: z - d / 2, z2: z + d / 2, on };
    colliders.push(c);
    return c;
  }
  function mapBlock(x, z, w, d, color) {
    api.map.blocks.push({ x, z, w, d, color });
  }
  function cloneTex(t, rx, rz) {
    const c = t.clone();
    c.needsUpdate = true;
    c.repeat.set(rx, rz);
    c.wrapS = c.wrapT = THREE.RepeatWrapping;
    return c;
  }
  const HALL = { x1: -11.8, x2: 0.2, z1: -7.4, z2: 8.4 };
  const GX = ROOM.glassX;

  /* ══════════════════ 바닥 · 천장 ══════════════════ */
  const aoTexture = (w, h) => {
    const W = 512;
    const H = Math.max(64, Math.round((W * h) / w));
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.16, W / 2, H / 2, Math.max(W, H) * 0.62);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.6, 'rgba(234,234,234,1)');
    grd.addColorStop(1, 'rgba(146,146,146,1)');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    const edgeV = g.createLinearGradient(0, 0, W, 0);
    edgeV.addColorStop(0, 'rgba(96,96,96,0.55)');
    edgeV.addColorStop(0.06, 'rgba(255,255,255,0)');
    edgeV.addColorStop(0.94, 'rgba(255,255,255,0)');
    edgeV.addColorStop(1, 'rgba(96,96,96,0.55)');
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = edgeV;
    g.fillRect(0, 0, W, H);
    const edgeH = g.createLinearGradient(0, 0, 0, H);
    edgeH.addColorStop(0, 'rgba(96,96,96,0.55)');
    edgeH.addColorStop(0.1, 'rgba(255,255,255,0)');
    edgeH.addColorStop(0.9, 'rgba(255,255,255,0)');
    edgeH.addColorStop(1, 'rgba(96,96,96,0.55)');
    g.fillStyle = edgeH;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  {
    const w = HALL.x2 - HALL.x1;
    const d = HALL.z2 - HALL.z1;
    const cx = (HALL.x1 + HALL.x2) / 2;
    const cz = (HALL.z1 + HALL.z2) / 2;
    // 카페 구역: 밝은 회색 타일 (tex.floor)
    const fMat = new THREE.MeshStandardMaterial({
      map: cloneTex(tex.floor.map, w / 1.8, d / 1.8),
      roughnessMap: cloneTex(tex.floor.rough, w / 1.8, d / 1.8),
      roughness: 1,
      metalness: 0.07,
      envMapIntensity: 0.65,
    });
    const f = mesh(new THREE.PlaneGeometry(w, d), fMat, shell, false, true);
    f.rotation.x = -Math.PI / 2;
    f.position.set(cx, 0, cz);
    // 어두운 회색 카펫 타일 (식당 홀 + 주방 스트립)
    const carpetMat = new THREE.MeshStandardMaterial({
      map: cloneTex(tex.carpet.map, w / 1.0, (HALL.z2 - ROOM.cafeZ) / 1.0),
      roughness: 0.98,
      metalness: 0,
      envMapIntensity: 0.25,
    });
    const carpet = mesh(new THREE.PlaneGeometry(w, HALL.z2 - ROOM.cafeZ), carpetMat, shell, false, true);
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.set(cx, 0.007, (ROOM.cafeZ + HALL.z2) / 2);
    carpet.renderOrder = 1;
    // 바닥 AO
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: aoTexture(w, d), blending: THREE.MultiplyBlending, transparent: true, depthWrite: false, toneMapped: false })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.set(cx, 0.012, cz);
    ao.renderOrder = 2;
    shell.add(ao);
    // 천장
    const cMat = new THREE.MeshStandardMaterial({
      map: cloneTex(tex.ceiling.map, w / 1.2, d / 1.2),
      roughness: 0.96,
      envMapIntensity: 0.35,
      emissive: 0xfbfaf6,
      emissiveIntensity: 0.1,
    });
    const c = mesh(new THREE.PlaneGeometry(w, d), cMat, ceilingG, false, true);
    c.rotation.x = Math.PI / 2;
    c.position.set(cx, ROOM.h, cz);
  }

  // 천장 LED 패널 (세로로 긴 판 — 사진처럼 z 방향)
  const panelGeos = [];
  const frameGeos = [];
  function panelAt(x, z, w = 0.3, d = 1.16) {
    const f = new THREE.BoxGeometry(w + 0.1, 0.03, d + 0.1);
    f.translate(x, ROOM.h - 0.018, z);
    frameGeos.push(f);
    const p = new THREE.BoxGeometry(w, 0.022, d);
    p.translate(x, ROOM.h - 0.032, z);
    panelGeos.push(p);
  }
  for (const x of [-9.6, -6.2, -2.8]) for (const z of [-5.9, -3.1, -0.2, 2.7, 5.6, 8.2]) panelAt(x, z);
  mesh(mergeAll(frameGeos), M.panelFrame, ceilingG, false, false);
  api.panelMat = M.panel;
  mesh(mergeAll(panelGeos), M.panel, ceilingG, false, false);

  // 천장 스프링클러
  const dots = [];
  for (const x of [-10.4, -6.6, -2.8, 0.0]) for (const z of [-6.5, -3.5, -0.5, 2.5, 5.5, 8.0]) {
    const g = new THREE.CylinderGeometry(0.028, 0.028, 0.018, 8);
    g.translate(x, ROOM.h - 0.012, z);
    dots.push(g);
  }
  mesh(mergeAll(dots), M.panelFrame, ceilingG, false, false);

  /* ══════════════════ 벽 ══════════════════ */
  const T = 0.26;
  function hWall(x1, x2, z, y0, y1, mat = M.wall, thick = T) {
    const b = box(x2 - x1, y1 - y0, thick, mat, shell, true);
    b.position.set((x1 + x2) / 2, (y0 + y1) / 2, z);
    return b;
  }
  function vWall(z1, z2, x, y0, y1, mat = M.wall, thick = T) {
    const b = box(thick, y1 - y0, z2 - z1, mat, shell, true);
    b.position.set(x, (y0 + y1) / 2, (z1 + z2) / 2);
    return b;
  }
  /* 창띠(벽 안쪽에 블라인드). axis 'x' = 벽이 x축 방향, 'z' = z축 방향, out = 바깥쪽 부호 */
  function windowBand(axis, a1, a2, fixed, { sill = 0.95, top = 2.55, bay = 3.0, out = 1, blinds = [] } = {}) {
    const H = (y0, y1) => (axis === 'x' ? hWall(a1, a2, fixed, y0, y1) : vWall(a1, a2, fixed, y0, y1));
    H(0, sill);
    H(top, ROOM.h);
    const n = Math.max(1, Math.round((a2 - a1) / bay));
    const bw = (a2 - a1) / n;
    const midY = (sill + top) / 2;
    for (let i = 0; i <= n; i++) {
      const t = a1 + i * bw;
      if (i > 0 && i < n) {
        if (axis === 'x') hWall(t - 0.08, t + 0.08, fixed, sill, top);
        else vWall(t - 0.08, t + 0.08, fixed, sill, top);
      }
    }
    for (let i = 0; i < n; i++) {
      const c = a1 + bw * (i + 0.5);
      const w = bw - 0.16;
      if (axis === 'x') {
        const gl = mesh(new THREE.PlaneGeometry(w, top - sill), M.glass, shell, false, false);
        gl.position.set(c, midY, fixed + out * 0.02);
        box(w, 0.05, 0.07, M.frameBlack, shell, false).position.set(c, top + 0.02, fixed + out * 0.03);
        box(w, 0.06, 0.09, M.frameBlack, shell, false).position.set(c, sill - 0.03, fixed + out * 0.03);
        box(0.05, top - sill, 0.07, M.frameBlack, shell, false).position.set(c, midY, fixed + out * 0.03);
        const drop = blinds[i] || 0;
        if (drop > 0) {
          const bh = Math.max(0.3, Math.min(drop, top - sill));
          const bl = mesh(new THREE.PlaneGeometry(w - 0.02, bh), M.blind, shell, false, true);
          bl.position.set(c, top - bh / 2, fixed - out * 0.1);
          box(w, 0.09, 0.13, M.wallPlain, shell, true).position.set(c, top + 0.03, fixed - out * 0.11);
          box(w - 0.04, 0.028, 0.05, M.panelFrame, shell, false).position.set(c, top - bh, fixed - out * 0.095);
        }
      } else {
        const gl = mesh(new THREE.PlaneGeometry(w, top - sill), M.glass, shell, false, false);
        gl.position.set(fixed + out * 0.02, midY, c);
        gl.rotation.y = out * Math.PI / 2;
        box(0.07, 0.05, w, M.frameBlack, shell, false).position.set(fixed + out * 0.03, top + 0.02, c);
        box(0.09, 0.06, w, M.frameBlack, shell, false).position.set(fixed + out * 0.03, sill - 0.03, c);
        box(0.07, top - sill, 0.05, M.frameBlack, shell, false).position.set(fixed + out * 0.03, midY, c);
        const drop = blinds[i] || 0;
        if (drop > 0) {
          const bh = Math.max(0.3, Math.min(drop, top - sill));
          const bl = mesh(new THREE.PlaneGeometry(w - 0.02, bh), M.blind, shell, false, true);
          bl.rotation.y = out * Math.PI / 2;
          bl.position.set(fixed - out * 0.1, top - bh / 2, c);
          box(0.13, 0.09, w, M.wallPlain, shell, true).position.set(fixed - out * 0.11, top + 0.03, c);
          box(0.05, 0.028, w - 0.04, M.panelFrame, shell, false).position.set(fixed - out * 0.095, top - bh, c);
        }
      }
    }
  }

  /* ── 북쪽 벽 (z=-7.4): 카페 뒷벽 (검은 문 자리만 비워 두고 통벽) ── */
  const NZ = -7.4;
  hWall(-11.8, ROOM.stairDoorX1, NZ, 0, ROOM.h, M.wall);
  hWall(ROOM.stairDoorX2, 3.6, NZ, 0, STAIR.h, M.wall);
  // 계단실 이중문 상인방
  hWall(ROOM.stairDoorX1, ROOM.stairDoorX2, NZ, 2.2, STAIR.h, M.wall);

  // 검은 문 (카운터 왼쪽, 북벽)
  const bdGroup = new THREE.Group();
  box(1.06, 2.26, 0.1, M.steelDull, bdGroup, true).position.set(0, 1.13, 0);
  box(0.9, 2.1, 0.05, new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.58, metalness: 0.18 }), bdGroup, true).position.set(0, 1.05, 0.04);
  box(0.04, 0.16, 0.04, M.steel, bdGroup, false).position.set(0.34, 1.05, 0.09);
  box(0.3, 0.1, 0.02, M.panelFrame, bdGroup, false).position.set(0, 2.0, 0.07);
  bdGroup.position.set(-9.9, 0, NZ + 0.17);
  cafeG.add(bdGroup);
  const exitSignBlack = mesh(new THREE.PlaneGeometry(0.34, 0.14), M.exit, cafeG, false, false);
  exitSignBlack.position.set(-10.75, 2.32, NZ + 0.17);

  /* ── 서쪽 벽 (x=-11.8): 긴 블라인드 창벽 ── */
  windowBand('z', -7.4, 8.4, -11.8, { sill: 0.9, top: 2.6, bay: 3.16, out: -1, blinds: [1.2, 1.95, 0.75, 1.55, 2.25] });
  // 서쪽 창벽 기둥(필라스터)
  for (const z of [-5.25, -1.85, 1.55, 4.95]) {
    const pil = box(0.26, ROOM.h, 0.5, M.wallPlain, shell, true);
    pil.position.set(-11.72, ROOM.h / 2, z);
  }

  /* ── 남쪽 벽 (z=8.4): 주방 세로 창 2개 ── */
  const KWIN = [
    [-7.9, -7.34],
    [-5.48, -4.92],
  ];
  hWall(-11.8, KWIN[0][0], 8.4, 0, ROOM.h);
  hWall(KWIN[0][1], KWIN[1][0], 8.4, 0, ROOM.h);
  hWall(KWIN[1][1], 0.2, 8.4, 0, ROOM.h);
  for (const [a2, b2] of KWIN) {
    hWall(a2, b2, 8.4, 0, 1.15);
    hWall(a2, b2, 8.4, 2.62, ROOM.h);
    const cxm = (a2 + b2) / 2;
    const gl = mesh(new THREE.PlaneGeometry(b2 - a2 - 0.06, 2.62 - 1.15), M.glass, kitchenG, false, false);
    gl.position.set(cxm, (1.15 + 2.62) / 2, 8.4 - 0.1);
    gl.rotation.y = Math.PI;
    box(b2 - a2 + 0.1, 0.07, 0.09, M.frameBlack, kitchenG, false).position.set(cxm, 2.62, 8.4 - 0.14);
    box(b2 - a2 + 0.1, 0.07, 0.11, M.frameBlack, kitchenG, false).position.set(cxm, 1.15, 8.4 - 0.14);
    for (const sx of [-1, 1]) box(0.07, 2.62 - 1.15, 0.09, M.frameBlack, kitchenG, false).position.set(cxm + (sx * (b2 - a2)) / 2, (1.15 + 2.62) / 2, 8.4 - 0.14);
    box(b2 - a2 - 0.08, 0.05, 0.06, M.frameBlack, kitchenG, false).position.set(cxm, 1.9, 8.4 - 0.15);
  }

  /* ══════════════════ 복도(동쪽 남북 띠) 바닥·벽·천장 ══════════════════ */
  const marbleMatFor = (w, h) => {
    return new THREE.MeshStandardMaterial({
      map: cloneTex(tex.whiteMarble.map, w / 1.1, h / 2.4),
      roughness: 0.26,
      metalness: 0.03,
      envMapIntensity: 0.8,
    });
  };
  const corrW = CORR.x2 - CORR.x1;
  const corrD = CORR.z2 - CORR.z1;
  const corrFloorMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.corridor.map, corrW / 1.2, corrD / 1.2),
    roughnessMap: cloneTex(tex.corridor.rough, corrW / 1.2, corrD / 1.2),
    roughness: 1,
    metalness: 0.05,
    envMapIntensity: 0.7,
  });
  const corrFloor = mesh(new THREE.PlaneGeometry(corrW, corrD), corrFloorMat, corridorG, false, true);
  corrFloor.rotation.x = -Math.PI / 2;
  corrFloor.position.set((CORR.x1 + CORR.x2) / 2, 0.018, (CORR.z1 + CORR.z2) / 2);

  // 복도 천장 (원형 요철판, 2.82m)
  const corrCeilMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.corrCeil.map, corrW / 1.0, corrD / 1.0),
    roughness: 0.94,
    envMapIntensity: 0.3,
    emissive: 0xfdf8ef,
    emissiveIntensity: 0.28,
  });
  const corrCeil = mesh(new THREE.PlaneGeometry(corrW, corrD), corrCeilMat, corridorG, false, true);
  corrCeil.rotation.x = Math.PI / 2;
  corrCeil.position.set((CORR.x1 + CORR.x2) / 2, CORR.h, (CORR.z1 + CORR.z2) / 2);
  // 유리벽 위 소핏 (홀 천장 3.32 ↔ 복도 천장 2.82)
  const soffit = box(0.34, ROOM.h - CORR.h, corrD + 0.1, M.wallPlain, corridorG, false);
  soffit.position.set(GX, (CORR.h + ROOM.h) / 2, (CORR.z1 + CORR.z2) / 2);

  // 복도 조명面板
  for (const z of [-5.2, -1.6, 2.0, 5.6]) {
    const lf = box(0.42, 0.02, 0.42, M.panel, corridorG, false);
    lf.position.set(1.15, CORR.h - 0.02, z);
  }

  /* 복도 동쪽 벽 (x=2.1) : 흰 대리석 타일 벽 */
  vWall(CORR.z1, CORR.z2, CORR.x2, 0, ROOM.h, marbleMatFor(corrD, 3.3), T);
  // 복도 남쪽 끝 벽 (z=8.4) + 크림색 문
  {
    const wMat = marbleMatFor(corrW, 3.3);
    const b = box(corrW + 0.2, ROOM.h, T, wMat, corridorG, true);
    b.position.set((CORR.x1 + CORR.x2) / 2, ROOM.h / 2, 8.4);
    // 크림색 단독 문 (남쪽 끝)
    const dg = new THREE.Group();
    box(1.1, 0.1, 0.14, M.panelFrame, dg, true).position.set(0, 2.16, 0);
    for (const sx of [-1, 1]) box(0.08, 2.12, 0.14, M.panelFrame, dg, true).position.set((sx * 1.02) / 2, 1.06, 0);
    const leaf = mesh(rb(0.96, 2.08, 0.06, 0.01, 2), new THREE.MeshStandardMaterial({ color: 0xe8dfcd, roughness: 0.62 }), dg, true);
    leaf.position.set(0, 1.04, 0);
    box(0.04, 0.14, 0.05, M.steel, dg, false).position.set(0.34, 1.05, -0.07);
    dg.position.set(1.15, 0, 8.24);
    corridorG.add(dg);
    // 작은 분리수거함
    const binB = box(0.26, 0.36, 0.24, M.blue, corridorG, true);
    binB.position.set(0.42, 0.18, 8.02);
    const binY = box(0.24, 0.26, 0.22, M.yellow, corridorG, true);
    binY.position.set(0.68, 0.13, 8.04);
  }

  /* ══════════════════ 계단실 (z -10.9 ~ -7.4, x 0.2 ~ 3.6) ══════════════════ */
  {
    const mw = marbleMatFor(2.3, 3.7);
    // 서쪽 벽 · 동쪽 벽
    const wW = box(T, STAIR.h, STAIR.z2 - STAIR.z1, mw, corridorG, true);
    wW.position.set(STAIR.x1, STAIR.h / 2, (STAIR.z1 + STAIR.z2) / 2);
    const wE = box(T, STAIR.h, STAIR.z2 - STAIR.z1, marbleMatFor(3.5, 3.7), corridorG, true);
    wE.position.set(STAIR.x2, STAIR.h / 2, (STAIR.z1 + STAIR.z2) / 2);
    // 북쪽 벽 + 큰 격자 창
    const wx1 = 1.45, wx2 = 3.15, wy1 = 1.25, wy2 = 3.45;
    const nm = marbleMatFor(3.4, 3.7);
    const segs = [
      [0.2, wx1, 0, STAIR.h],
      [wx2, 3.6, 0, STAIR.h],
      [wx1, wx2, 0, wy1],
      [wx1, wx2, wy2, STAIR.h],
    ];
    for (const [a, b, y0, y1] of segs) {
      const s = box(b - a, y1 - y0, T, nm, corridorG, true);
      s.position.set((a + b) / 2, (y0 + y1) / 2, STAIR.z1);
    }
    // 창 (하늘빛)
    const glow = mesh(new THREE.PlaneGeometry(wx2 - wx1, wy2 - wy1), new THREE.MeshBasicMaterial({ color: 0xcfe0ee, toneMapped: false }), corridorG, false, false);
    glow.position.set((wx1 + wx2) / 2, (wy1 + wy2) / 2, STAIR.z1 + 0.15);
    // 흰 격자
    for (let i = 1; i < 3; i++) box(0.05, wy2 - wy1, 0.05, M.white, corridorG, false).position.set(wx1 + ((wx2 - wx1) * i) / 3, (wy1 + wy2) / 2, STAIR.z1 + 0.16);
    for (let i = 1; i < 4; i++) box(wx2 - wx1, 0.05, 0.05, M.white, corridorG, false).position.set((wx1 + wx2) / 2, wy1 + ((wy2 - wy1) * i) / 4, STAIR.z1 + 0.16);
    box(wx2 - wx1 + 0.1, 0.08, 0.1, M.white, corridorG, false).position.set((wx1 + wx2) / 2, wy1, STAIR.z1 + 0.16);
    box(wx2 - wx1 + 0.1, 0.08, 0.1, M.white, corridorG, false).position.set((wx1 + wx2) / 2, wy2, STAIR.z1 + 0.16);

    // 천장
    const cMat = new THREE.MeshStandardMaterial({ map: cloneTex(tex.ceiling.map, 3.4 / 1.2, 3.5 / 1.2), roughness: 0.96, envMapIntensity: 0.3, emissive: 0xfdf8ef, emissiveIntensity: 0.3 });
    const cc = mesh(new THREE.PlaneGeometry(3.4, 3.5), cMat, corridorG, false, true);
    cc.rotation.x = Math.PI / 2;
    cc.position.set(1.9, STAIR.h, -9.15);

    // 바닥 (내려가는 계단 구멍 뚫고 4조각)
    const tzMat = new THREE.MeshStandardMaterial({
      map: cloneTex(tex.corridor.map, 3.4 / 1.2, 3.5 / 1.2),
      roughnessMap: cloneTex(tex.corridor.rough, 3.4 / 1.2, 3.5 / 1.2),
      roughness: 1,
      metalness: 0.05,
      envMapIntensity: 0.7,
    });
    const hole = { x1: 2.35, x2: 3.5, z1: -9.65, z2: -7.85 };
    const fparts = [
      [0.2, hole.x1, -10.9, -7.4],
      [hole.x1, 3.6, -10.9, hole.z1],
      [hole.x1, 3.6, hole.z2, -7.4],
      [hole.x2, 3.6, hole.z1, hole.z2],
    ];
    for (const [x1, x2, z1, z2] of fparts) {
      const pm = new THREE.MeshStandardMaterial({
        map: cloneTex(tex.corridor.map, (x2 - x1) / 1.2, (z2 - z1) / 1.2),
        roughnessMap: cloneTex(tex.corridor.rough, (x2 - x1) / 1.2, (z2 - z1) / 1.2),
        roughness: 1,
        metalness: 0.05,
        envMapIntensity: 0.7,
      });
      const p = mesh(new THREE.PlaneGeometry(x2 - x1, z2 - z1), pm, corridorG, false, true);
      p.rotation.x = -Math.PI / 2;
      p.position.set((x1 + x2) / 2, 0.018, (z1 + z2) / 2);
    }

    const stone = new THREE.MeshStandardMaterial({ color: 0xb7afa2, roughness: 0.72, metalness: 0.02 });
    // 오르는 계단 (북벽 쪽, 서 → 동 상승)
    const stepD = 0.27, rise = 0.18, nStep = 9, stairZ = -10.3, stairW = 0.94;
    for (let i = 0; i < nStep; i++) {
      const h = rise * (i + 1);
      const s = box(stepD + 0.012, h, stairW, stone, corridorG, true);
      s.position.set(0.78 + stepD * (i + 0.5), h / 2, stairZ);
    }
    const land = box(0.42, rise * nStep, stairW, stone, corridorG, true);
    land.position.set(3.39, (rise * nStep) / 2, stairZ);
    addCollider(0.78 + (stepD * nStep) / 2, stairZ, stepD * nStep + 0.5, stairW);
    // 스테인리스 난간 + 파란 천
    const railZ = stairZ + stairW / 2 + 0.04;
    for (let i = 0; i <= nStep; i++) {
      const ax = 0.78 + stepD * i, ay = rise * i;
      mesh(tubeGeo(new THREE.Vector3(ax, ay, railZ), new THREE.Vector3(ax, ay + 0.94, railZ), 0.018, 6), M.steel, corridorG, false);
      if (i < nStep) {
        mesh(
          tubeGeo(new THREE.Vector3(ax, ay + 0.94, railZ), new THREE.Vector3(ax + stepD, ay + rise + 0.94, railZ), 0.024, 8),
          M.steel,
          corridorG,
          true
        );
      }
    }
    for (let i = 3; i < 6; i++) {
      const cloth = box(stepD * 0.86, 0.13, 0.085, M.blue, corridorG, false);
      cloth.position.set(0.78 + stepD * (i + 0.5), rise * (i + 0.5) + 0.95, railZ);
      cloth.rotation.z = Math.atan2(rise, stepD);
    }
    // 내려가는 계단 (동쪽 구멍 안, 남 → 북 하강) + 난간
    for (let i = 0; i < 6; i++) {
      const s = box(hole.x2 - hole.x1, 0.18, 0.27, stone, corridorG, false);
      s.position.set((hole.x1 + hole.x2) / 2, -0.17 * (i + 1) - 0.09, hole.z2 - 0.135 - 0.27 * i);
    }
    const pitFloor = mesh(new THREE.PlaneGeometry(hole.x2 - hole.x1, hole.z2 - hole.z1 - 1.62), new THREE.MeshStandardMaterial({ color: 0x6d6a68, roughness: 0.9 }), corridorG, false, true);
    pitFloor.rotation.x = -Math.PI / 2;
    pitFloor.position.set((hole.x1 + hole.x2) / 2, -1.2, hole.z1 + (hole.z2 - hole.z1 - 1.62) / 2);
    // 구멍 벽면
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x8f8c88, roughness: 0.85 });
    const hs1 = box(hole.x2 - hole.x1, 1.25, 0.04, darkMat, corridorG, false);
    hs1.position.set((hole.x1 + hole.x2) / 2, -0.62, hole.z1);
    const hs2 = box(0.04, 1.25, hole.z2 - hole.z1, darkMat, corridorG, false);
    hs2.position.set(hole.x1, -0.62, (hole.z1 + hole.z2) / 2);
    const hs3 = box(0.04, 1.25, hole.z2 - hole.z1, darkMat, corridorG, false);
    hs3.position.set(hole.x2, -0.62, (hole.z1 + hole.z2) / 2);
    // 구멍 서쪽 난간 (스테인리스 + 유리)
    const bx = hole.x1 - 0.03;
    for (const z of [hole.z1 + 0.04, (hole.z1 + hole.z2) / 2, hole.z2 - 0.04]) box(0.03, 1.0, 0.03, M.steel, corridorG, false).position.set(bx, 0.5, z);
    const rail2 = box(0.06, 0.05, hole.z2 - hole.z1 + 0.05, M.steel, corridorG, false);
    rail2.position.set(bx, 1.0, (hole.z1 + hole.z2) / 2);
    const glassGuard = mesh(new THREE.PlaneGeometry(hole.z2 - hole.z1, 0.9), M.glass, corridorG, false, false);
    glassGuard.rotation.y = Math.PI / 2;
    glassGuard.position.set(bx, 0.5, (hole.z1 + hole.z2) / 2);
    addCollider((hole.x1 + hole.x2) / 2, (hole.z1 + hole.z2) / 2, hole.x2 - hole.x1 + 0.1, hole.z2 - hole.z1 + 0.1);

    // 소화전 함 2개 (서쪽 벽면)
    const cabMat = new THREE.MeshStandardMaterial({ color: 0xd3d8dc, metalness: 0.4, roughness: 0.36, envMapIntensity: 1.1 });
    const cab = (z, w, h) => {
      const g = new THREE.Group();
      box(0.06, h, w, cabMat, g, true);
      const door = box(0.02, h - 0.1, w - 0.1, cabMat, g, false);
      door.position.x = 0.04;
      box(0.03, 0.1, 0.02, M.steelDull, g, false).position.set(0.06, 0, w / 2 - 0.12);
      box(0.01, 0.02, w - 0.14, M.steelDark, g, false).position.set(0.055, h / 2 - 0.09, 0);
      g.position.set(STAIR.x1 + 0.16, 1.25, z);
      corridorG.add(g);
    };
    cab(-9.5, 0.5, 0.62);
    cab(-8.85, 0.42, 0.4);
    // 파란 청소통 + 빗자루
    const bucket = mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.34, 18), M.blue, corridorG, true);
    bucket.position.set(0.55, 0.17, -10.45);
    for (let i = 0; i < 4; i++) {
      const stick = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 6), i % 2 ? M.red : M.yellow, corridorG, false);
      stick.position.set(0.55 + (i - 1.5) * 0.05, 0.62, -10.45 + (i % 2) * 0.04);
      stick.rotation.z = (i - 1.5) * 0.12;
      const head = box(0.12, 0.1, 0.05, i % 2 ? M.blue : M.red, corridorG, false);
      head.position.set(0.55 + (i - 1.5) * 0.16, 1.05, -10.45);
    }
    // 우산통
    const umb = mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.5, 16, 1, true), M.steelDull, corridorG, true);
    umb.position.set(0.55, 0.25, -7.86);
    const umbColors = [0x1a1c1e, 0xc9302a, 0x2f6fbf, 0x2f6fbf, 0x9aa0a6];
    for (let i = 0; i < 5; i++) {
      const u = mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.72, 8), new THREE.MeshStandardMaterial({ color: umbColors[i], roughness: 0.8 }), corridorG, false);
      u.position.set(0.5 + (i % 3) * 0.07, 0.42, -7.86 + (i % 2) * 0.06);
      u.rotation.z = (i - 2) * 0.09;
    }
    // 검은 바퀴 휴지통 2개 (내려가는 계단 난간 옆)
    for (const [bx2, bz2] of [
      [1.98, -9.55],
      [1.98, -9.1],
    ]) {
      const tb = box(0.36, 0.62, 0.36, M.black, corridorG, true);
      tb.position.set(bx2, 0.31, bz2);
      const bag = box(0.38, 0.07, 0.38, new THREE.MeshStandardMaterial({ color: 0xbcdf3a, roughness: 0.7 }), corridorG, false);
      bag.position.set(bx2, 0.56, bz2);
      addCollider(bx2, bz2, 0.4, 0.4);
    }
    // 접힌 접이식 테이블 (동벽 기대, 남쪽 모서리)
    const ft = box(0.06, 0.72, 1.0, M.white, corridorG, false);
    ft.position.set(3.4, 0.5, -7.62);
    ft.rotation.x = 0.14;
  }

  /* ══════════════════ 동쪽 유리벽(일자형) ══════════════════ */
  const glassWall = new THREE.Group();
  world.add(glassWall);
  api.groups.glassWall = glassWall;

  function glassPane(g, axis, at, a1, a2, mat = M.frostGreen, hgt = 2.9, y = 1.48) {
    const p = mesh(new THREE.PlaneGeometry(a2 - a1, hgt), mat, g, false, false);
    if (axis === 'z') {
      p.rotation.y = Math.PI / 2;
      p.position.set(at, y, (a1 + a2) / 2);
    } else {
      p.position.set((a1 + a2) / 2, y, at);
    }
    return p;
  }

  /* ── 흰 벽 조각들 (x = 0.2) ── */
  vWall(-7.4, -5.6, GX, 0, ROOM.h, M.wallPlain);
  vWall(-4.6, -4.0, GX, 0, ROOM.h, M.wallPlain);
  // 단독 유리문 위 인방
  vWall(-5.6, -4.6, GX, 2.12, ROOM.h, M.wallPlain);

  function column(x, z) {
    const g = new THREE.Group();
    const w = 0.6;
    box(w, ROOM.h, w, M.wallPlain, g, true).position.set(0, ROOM.h / 2, 0);
    box(w + 0.04, 0.09, w + 0.04, M.base, g, false).position.set(0, 0.045, 0);
    g.position.set(x, 0, z);
    shell.add(g);
    addCollider(x, z, w + 0.08, w + 0.08);
    mapBlock(x, z, w, w, '#dfdcd4');
    return g;
  }
  column(GX, -3.7); // 카페 쪽 기둥 (자동문 북쪽)
  column(GX, -0.3); // 주방 쪽 기둥 (자동문 남쪽)

  /* ── 카페 소파 옆 단독 여닫이 유리문 (z -5.6 ~ -4.6, 닫힌 고정) ── */
  {
    const g = new THREE.Group();
    const w = 0.94;
    box(0.06, 2.12, 0.09, frameMat, g, true).position.set(GX, 1.06, -5.58);
    box(0.06, 2.12, 0.09, frameMat, g, true).position.set(GX, 1.06, -4.62);
    box(0.06, 0.07, 1.02, frameMat, g, true).position.set(GX, 2.1, -5.1);
    box(0.06, 0.09, 1.02, frameMat, g, true).position.set(GX, 0.05, -5.1);
    const leaf = box(0.035, 2.0, w - 0.12, frameMat, g, true);
    leaf.position.set(GX, 1.06, -5.1);
    const gl = mesh(new THREE.PlaneGeometry(w - 0.2, 1.84), M.frostGreen, g, false, false);
    gl.rotation.y = Math.PI / 2;
    gl.position.set(GX - 0.025, 1.08, -5.1);
    const gl2 = mesh(new THREE.PlaneGeometry(w - 0.2, 1.84), M.frostGreen, g, false, false);
    gl2.rotation.y = -Math.PI / 2;
    gl2.position.set(GX + 0.025, 1.08, -5.1);
    box(0.03, 0.5, 0.035, frameMat, g, false).position.set(GX - 0.05, 1.1, -4.78);
    box(0.03, 0.5, 0.035, frameMat, g, false).position.set(GX + 0.05, 1.1, -4.78);
    glassWall.add(g);
    colliders.push({ x1: GX - 0.14, x2: GX + 0.14, z1: -5.62, z2: -4.58, on: true });
    // 위쪽 초록 비상구 유도등
    const sign = mesh(new THREE.PlaneGeometry(0.5, 0.16), M.exit, g, false, false);
    sign.rotation.y = -Math.PI / 2;
    sign.position.set(GX - 0.16, 2.5, -5.1);
    box(0.05, 0.18, 0.52, M.panelFrame, g, false).position.set(GX - 0.15, 2.5, -5.1);
  }

  /* ── 넓은 자동 미닫이 유리문 (z -3.4 ~ -0.6) : 4짝 중 가운데 2짝이 열린다 ── */
  const doorZ1 = ROOM.doorZ1,
    doorZ2 = ROOM.doorZ2,
    doorMid = (doorZ1 + doorZ2) / 2,
    doorW = doorZ2 - doorZ1; // 2.8
  {
    const g = new THREE.Group();
    glassWall.add(g);
    // 상부 스틸 헤더 + 유리 트랜섬 + 소핏
    box(0.2, 0.18, doorW + 0.1, frameMat, g, true).position.set(GX, 2.32, doorMid);
    glassPane(g, 'z', GX, doorZ1, doorZ2, M.frostGreen, 0.56, 2.69);
    box(0.24, ROOM.h - 2.98, doorW + 0.1, M.wallPlain, g, true).position.set(GX, (2.98 + ROOM.h) / 2, doorMid);
    box(0.16, 0.05, doorW, frameMat, g, false).position.set(GX, 0.03, doorMid);
    // 작은 센서 박스 (헤더 가운데)
    box(0.1, 0.07, 0.26, M.blackGloss, g, false).position.set(GX - 0.15, 2.32, doorMid);

    const setIndex = doorSets.length;
    const leafW = doorW / 4; // 0.7
    const centers = [doorZ1 + leafW * 0.5, doorZ1 + leafW * 1.5, doorZ1 + leafW * 2.5, doorZ1 + leafW * 3.5];
    const mkLeaf = (cz, isMoving, depth) => {
      const p = new THREE.Group();
      const H = 2.26;
      const gl = mesh(new THREE.PlaneGeometry(leafW - 0.08, H - 0.18), M.frostGreen, p, false, false);
      gl.position.set(0, H / 2 + 0.02, 0);
      const band = mesh(new THREE.PlaneGeometry(leafW - 0.08, 0.2), M.glass, p, false, false);
      band.position.set(0, 1.06, 0.005);
      const fT = box(leafW, 0.07, 0.05, frameMat, p, true);
      fT.position.set(0, H - 0.035, 0);
      const fB = box(leafW, 0.09, 0.05, frameMat, p, true);
      fB.position.set(0, 0.045, 0);
      for (const sx of [-1, 1]) box(0.05, H, 0.05, frameMat, p, true).position.set((sx * leafW) / 2 - sx * 0.025, H / 2 + 0.02, 0);
      box(0.03, 0.46, 0.04, frameMat, p, false).position.set(isMoving ? -Math.sign(cz - doorMid) * (leafW / 2 - 0.1) : leafW / 2 - 0.1, 1.12, 0.045);
      clickables.push({ mesh: gl, type: 'door', set: setIndex });
      clickables.push({ mesh: fT, type: 'door', set: setIndex });
      p.rotation.y = Math.PI / 2;
      p.position.set(GX + depth, 0, cz);
      g.add(p);
      return p;
    };
    const panels = [];
    mkLeaf(centers[0], false, 0.03); // 바깥 왼쪽 고정
    mkLeaf(centers[3], false, 0.03); // 바깥 오른쪽 고정
    for (const [i, dir] of [
      [1, -1],
      [2, 1],
    ]) {
      const cz = centers[i];
      const openPos = cz + dir * (leafW - 0.02);
      const leaf = mkLeaf(cz, true, -0.035);
      panels.push({ obj: leaf, axis: 'z', closedPos: cz, openPos });
    }
    // 고정짝 충돌체 + 여닫는 가운데짝 충돌체
    colliders.push({ x1: GX - 0.12, x2: GX + 0.12, z1: doorZ1, z2: doorZ1 + leafW, on: true });
    colliders.push({ x1: GX - 0.12, x2: GX + 0.12, z1: doorZ2 - leafW, z2: doorZ2, on: true });
    const c = addCollider(GX, doorMid, 0.32, leafW * 2, true);
    doorSets.push({ panels, open: false, name: 'auto', collider: c });
    api.map.doors.push({ z1: doorZ1, z2: doorZ2, axis: 'z', at: GX, name: 'auto' });

    // 비상구 유도등 (홀 쪽 · 복도 쪽)
    const s1 = mesh(new THREE.PlaneGeometry(0.62, 0.2), M.exit, g, false, false);
    s1.rotation.y = -Math.PI / 2;
    s1.position.set(GX - 0.155, 3.02, doorMid);
    box(0.05, 0.22, 0.66, M.panelFrame, g, false).position.set(GX - 0.15, 3.02, doorMid);
    const s2 = mesh(new THREE.PlaneGeometry(0.62, 0.2), M.exit, g, false, false);
    s2.rotation.y = Math.PI / 2;
    s2.position.set(GX + 0.155, 3.02, doorMid);
  }

  /* ── 남동쪽 유리 파티션 (z 0.0 ~ 8.4, x = 0.2) : 프로스트 + 가운데 투명띠 ── */
  {
    const g = new THREE.Group();
    glassWall.add(g);
    const zA = 0.0, zB = 8.4, n = 8, pw = (zB - zA) / n;
    box(0.14, 0.1, zB - zA, frameMat, g, true).position.set(GX, 2.9, (zA + zB) / 2);
    box(0.14, 0.07, zB - zA, frameMat, g, true).position.set(GX, 0.035, (zA + zB) / 2);
    for (let i = 0; i < n; i++) {
      const a = zA + i * pw + 0.025,
        b = zA + (i + 1) * pw - 0.025;
      glassPane(g, 'z', GX, a, b, M.frostGreen, 0.86, 0.52); // 아래 프로스트 0.09~0.95
      glassPane(g, 'z', GX, a, b, M.glass, 0.2, 1.05); // 가운데 투명띠 0.95~1.15
      glassPane(g, 'z', GX, a, b, M.frostGreen, 1.72, 2.01); // 위 프로스트 1.15~2.87
      box(0.05, 0.035, pw, frameMat, g, false).position.set(GX, 0.95, (a + b) / 2);
      box(0.05, 0.035, pw, frameMat, g, false).position.set(GX, 1.15, (a + b) / 2);
    }
    for (let i = 0; i <= n; i++) box(0.09, 2.86, 0.06, frameMat, g, true).position.set(GX, 1.46, zA + i * pw);
    colliders.push({ x1: GX - 0.14, x2: GX + 0.14, z1: zA, z2: zB, on: true });
  }

  /* ── 자동문 버튼 (AUTO) — 기둥 양면(홀 쪽 · 복도 쪽) ── */
  function autoPanel(x, z, axis, faceSign, setIndex) {
    const g = new THREE.Group();
    if (axis === 'z') box(0.022, 0.3, 0.11, M.black, g, false);
    else box(0.11, 0.3, 0.022, M.black, g, false);
    const face = mesh(new THREE.PlaneGeometry(0.11, 0.3), M.autoPanel, g, false, false);
    if (axis === 'z') {
      face.rotation.y = (faceSign * Math.PI) / 2;
      face.position.x = faceSign * 0.013;
    } else {
      face.rotation.y = faceSign > 0 ? 0 : Math.PI;
      face.position.z = faceSign * 0.013;
    }
    g.position.set(x, 1.26, z);
    detailG.add(g);
    clickables.push({ mesh: face, type: 'auto', set: setIndex });
    return g;
  }
  autoPanel(GX - 0.34, -0.3, 'z', -1, 0); // 홀 쪽 (남쪽 기둥 서쪽 면)
  autoPanel(GX + 0.34, -0.3, 'z', 1, 0); // 복도 쪽 (남쪽 기둥 동쪽 면)

  /* ── 복도 북쪽 끝: 계단실 이중 미닫이 불투명 유리문 (x 0.35 ~ 1.85, z = -7.4) ── */
  {
    const g = new THREE.Group();
    glassWall.add(g);
    const sx1 = ROOM.stairDoorX1,
      sx2 = ROOM.stairDoorX2,
      midX = (sx1 + sx2) / 2,
      w = sx2 - sx1; // 1.5
    box(w + 0.16, 0.2, 0.18, frameMat, g, true).position.set(midX, 2.3, NZ);
    box(0.12, 2.4, 0.12, frameMat, g, true).position.set(sx1 - 0.02, 1.2, NZ);
    box(0.12, 2.4, 0.12, frameMat, g, true).position.set(sx2 + 0.02, 1.2, NZ);
    const setIndex = doorSets.length;
    const leafW = w / 2;
    const centers = [sx1 + leafW / 2, sx1 + leafW * 1.5];
    const panels = [];
    for (let i = 0; i < 2; i++) {
      const p = new THREE.Group();
      const H = 2.16;
      const gl = mesh(new THREE.PlaneGeometry(leafW - 0.06, H - 0.14), M.frostWhite, p, false, false);
      gl.position.set(0, H / 2 + 0.02, 0);
      const band = mesh(new THREE.PlaneGeometry(leafW - 0.06, 0.34), M.glass, p, false, false);
      band.position.set(0, 1.16, 0.006);
      box(leafW, 0.06, 0.05, frameMat, p, true).position.set(0, H - 0.03, 0);
      box(leafW, 0.08, 0.05, frameMat, p, true).position.set(0, 0.04, 0);
      for (const sx of [-1, 1]) box(0.05, H, 0.05, frameMat, p, true).position.set((sx * leafW) / 2 - sx * 0.025, H / 2 + 0.02, 0);
      clickables.push({ mesh: gl, type: 'door', set: setIndex });
      const closedPos = centers[i];
      const openPos = closedPos + (i === 0 ? -(leafW - 0.06) : leafW - 0.06);
      p.position.set(closedPos, 0, NZ + 0.14);
      g.add(p);
      panels.push({ obj: p, axis: 'x', closedPos, openPos });
    }
    const c = addCollider(midX, NZ + 0.12, w, 0.3, true);
    doorSets.push({ panels, open: false, name: 'stairs', collider: c });
    api.map.doors.push({ x1: sx1, x2: sx2, axis: 'x', z1: NZ, z2: NZ, name: 'stairs' });
    // 문 위 상인방 마감
    box(w + 0.16, 0.9, 0.16, M.wall, g, false).position.set(midX, 2.86, NZ);
  }
  api.doorColliders = doorSets.map((d) => d.collider);
  api.doorsOpen = false;

  /* ── 교회 로고 매트 (자동문 앞 홀 바닥) ── */
  const doorMat = mesh(
    new THREE.PlaneGeometry(0.98, 1.8),
    new THREE.MeshStandardMaterial({ map: tex.matLogo, roughness: 0.96, metalness: 0 }),
    detailG,
    false,
    true
  );
  doorMat.rotation.x = -Math.PI / 2;
  doorMat.rotation.z = Math.PI / 2;
  doorMat.position.set(-0.82, 0.016, doorMid);
  doorMat.renderOrder = 3;

  /* ══════════════════ 복도 디테일 (엘리베이터 · 화장실 · 소화전) ══════════════════ */
  const WALLX = CORR.x2 - 0.15; // 복도 동쪽 벽 표면 (x = 1.95)
  // 엘리베이터 (z -6.8 ~ -5.6)
  {
    const g = new THREE.Group();
    const W = 1.2,
      H = 2.15;
    box(W + 0.22, 0.16, 0.1, M.steelDull, g, true).position.set(0, H + 0.08, 0);
    for (const sx of [-1, 1]) box(0.11, H, 0.1, M.steelDull, g, true).position.set((sx * (W + 0.11)) / 2, H / 2, 0);
    for (const sx of [-1, 1]) {
      const leaf = mesh(rb(W / 2 - 0.02, H - 0.03, 0.05, 0.01, 2), M.steel, g, true);
      leaf.position.set((sx * W) / 4, H / 2, 0.05);
      box(0.03, 1.9, 0.02, M.steelDark, g, false).position.set((sx * W) / 4 + sx * 0.28, H / 2, 0.08);
    }
    box(0.1, 0.14, 0.02, M.blackGloss, g, false).position.set(0, H + 0.26, 0.05);
    const lamp = mesh(new THREE.PlaneGeometry(0.07, 0.04), new THREE.MeshBasicMaterial({ color: 0xff5533, toneMapped: false }), g, false, false);
    lamp.position.set(0, H + 0.27, 0.065);
    box(0.13, 0.17, 0.01, M.yellow, g, false).position.set(0.2, 1.5, 0.08);
    box(0.13, 0.17, 0.01, M.yellow, g, false).position.set(-0.2, 1.5, 0.08);
    g.position.set(WALLX, 0, -6.2);
    g.rotation.y = -Math.PI / 2;
    corridorG.add(g);
  }
  // 엘리베이터 호출 버튼 (엘리베이터 남쪽)
  {
    const g = new THREE.Group();
    box(0.03, 0.28, 0.09, M.blackGloss, g, false);
    const led = mesh(new THREE.PlaneGeometry(0.07, 0.05), new THREE.MeshBasicMaterial({ color: 0xff4a33, toneMapped: false }), g, false, false);
    led.rotation.y = -Math.PI / 2;
    led.position.set(-0.017, 0.06, 0);
    const ring = mesh(new THREE.CircleGeometry(0.022, 14), M.steel, g, false, false);
    ring.rotation.y = -Math.PI / 2;
    ring.position.set(-0.017, -0.05, 0);
    g.position.set(WALLX, 1.28, -5.3);
    corridorG.add(g);
  }
  // 노란 점자블록 (엘리베이터 앞 바닥)
  {
    const tb = box(0.36, 0.025, 0.36, M.yellow, corridorG, false);
    tb.position.set(1.62, 0.025, -6.2);
    const bumps = [];
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const b = new THREE.SphereGeometry(0.022, 8, 6);
        b.translate(1.62 - 0.135 + i * 0.09, 0.042, -6.2 - 0.135 + j * 0.09);
        bumps.push(b);
      }
    mesh(mergeAll(bumps), M.yellow, corridorG, false, false);
  }
  // 접이식 흰 의자 (엘리베이터 옆, 벽에 기댐)
  {
    const g = new THREE.Group();
    const seat = box(0.44, 0.04, 0.42, M.plasticTable, g, true);
    seat.position.set(0, 0.48, 0);
    seat.rotation.x = 0.08;
    const back = box(0.44, 0.5, 0.035, M.plasticTable, g, true);
    back.position.set(0, 0.86, 0.2);
    back.rotation.x = -0.16;
    for (const sx of [-1, 1]) {
      mesh(tubeGeo(new THREE.Vector3(sx * 0.2, 0, 0.19), new THREE.Vector3(sx * 0.2, 0.5, 0.02), 0.012, 6), M.metalDark, g, true);
      mesh(tubeGeo(new THREE.Vector3(sx * 0.2, 0, -0.19), new THREE.Vector3(sx * 0.2, 0.5, -0.02), 0.012, 6), M.metalDark, g, true);
      mesh(tubeGeo(new THREE.Vector3(sx * 0.2, 0.5, 0.0), new THREE.Vector3(sx * 0.2, 1.06, 0.23), 0.012, 6), M.metalDark, g, true);
    }
    g.position.set(1.74, 0, -4.75);
    g.rotation.y = -Math.PI / 2 + 0.12;
    corridorG.add(g);
    addCollider(1.74, -4.75, 0.5, 0.5);
  }
  // 벽붙이 소화전 함 (유리문 금속함) · 스테인리스 함
  function wallCabinet(z, w, h, y = 1.3, withGlass = false) {
    const g = new THREE.Group();
    const cm = new THREE.MeshStandardMaterial({ color: 0xd3d8dc, metalness: 0.4, roughness: 0.36, envMapIntensity: 1.1 });
    box(0.07, h, w, cm, g, true);
    const door = box(0.015, h - 0.08, w - 0.08, withGlass ? M.glassShelf : cm, g, false);
    door.position.x = -0.045;
    box(0.02, 0.12, 0.02, M.steelDark, g, false).position.set(-0.06, 0, w / 2 - 0.1);
    g.position.set(WALLX, y, z);
    corridorG.add(g);
  }
  wallCabinet(-7.15, 0.44, 0.62, 1.3, true); // 북쪽 끝 소화전 (유리문)
  wallCabinet(-4.05, 0.5, 0.56, 1.32, false);
  wallCabinet(1.0, 0.38, 0.46, 1.35, true);
  // 화장실 문 2곳 (초록빛 반투명 유리 + 빨간 원형 스티커)
  function wcDoor(cz) {
    const g = new THREE.Group();
    const W = 0.98,
      H = 2.04;
    box(W + 0.14, 0.09, 0.08, M.steelDull, g, true).position.set(0, H + 0.045, 0.02);
    for (const sx of [-1, 1]) box(0.07, H, 0.08, M.steelDull, g, true).position.set(sx * (W / 2 + 0.035), H / 2, 0.02);
    const gl = mesh(new THREE.PlaneGeometry(W - 0.08, H - 0.1), M.greenGlass, g, false, false);
    gl.position.set(0, H / 2, 0.035);
    box(0.035, 0.72, 0.04, M.steel, g, false).position.set(W / 2 - 0.18, 1.15, 0.075);
    const st = mesh(new THREE.CircleGeometry(0.075, 22), new THREE.MeshBasicMaterial({ color: 0xc9302a, toneMapped: false }), g, false, false);
    st.position.set(-0.06, 1.62, 0.06);
    box(0.3, 0.09, 0.012, M.steelDull, g, false).position.set(0, H + 0.25, 0.05);
    g.position.set(WALLX, 0, cz);
    g.rotation.y = -Math.PI / 2;
    corridorG.add(g);
  }
  wcDoor(-2.9);
  wcDoor(-0.9);
  // 벽 스위치 · 작은 표지 · 화재경보기
  {
    const sw = box(0.02, 0.12, 0.08, M.white, corridorG, false);
    sw.position.set(WALLX - 0.01, 1.3, -1.9);
    const sw2 = box(0.02, 0.12, 0.08, M.white, corridorG, false);
    sw2.position.set(WALLX - 0.01, 1.3, 3.4);
    const fa = box(0.03, 0.16, 0.1, M.red, corridorG, false);
    fa.position.set(WALLX - 0.01, 2.5, 2.2);
    const blueSign = box(0.012, 0.07, 0.12, M.blue, corridorG, false);
    blueSign.position.set(WALLX - 0.01, 2.4, -4.9);
  }

  /* ══════════════════ 카페 존 (북쪽) ══════════════════ */
  const cafeMat = {
    gold: new THREE.MeshStandardMaterial({ color: 0xc9a34e, metalness: 1, roughness: 0.28, envMapIntensity: 1.15 }),
    ivory: new THREE.MeshPhysicalMaterial({ color: 0xece2d1, roughness: 0.5, metalness: 0, clearcoat: 0.22, clearcoatRoughness: 0.45, side: THREE.DoubleSide }),
    sofa: new THREE.MeshStandardMaterial({ color: 0xf1eee7, roughness: 0.95, metalness: 0 }),
    linen: new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.97, metalness: 0 }),
    darkTop: new THREE.MeshPhysicalMaterial({ color: 0x2a2c2f, roughness: 0.26, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.22 }),
    marble: new THREE.MeshStandardMaterial({ map: tex.whiteMarble.map, roughness: 0.22, metalness: 0.02, envMapIntensity: 0.85 }),
    yellowSeat: new THREE.MeshStandardMaterial({ color: 0xdca81c, roughness: 0.42, metalness: 0.05, side: THREE.DoubleSide }),
    blackSeat: new THREE.MeshStandardMaterial({ color: 0x232527, roughness: 0.4, metalness: 0.1, side: THREE.DoubleSide }),
  };

  /* ── 바 카운터 (북벽, 우드 슬랫 + 검은 상판) ── */
  const CB = { x1: -8.0, x2: -1.4, z: -6.98, depth: 0.62 };
  const cbLen = CB.x2 - CB.x1;
  {
    const counter = new THREE.Group();
    box(cbLen, 0.86, CB.depth, M.black, counter, true).position.set(0, 0.43, 0);
    mesh(rb(cbLen + 0.14, 0.06, CB.depth + 0.16, 0.02, 3), cafeMat.darkTop, counter, true).position.set(0, 0.89, 0);
    box(cbLen - 0.06, 0.08, CB.depth - 0.08, M.black, counter, false).position.set(0, 0.04, 0);
    const slatGeos = [];
    const slatW = 0.062,
      gap = 0.014;
    for (let x = -cbLen / 2 + slatW / 2 + 0.02; x < cbLen / 2; x += slatW + gap) {
      const g = new THREE.BoxGeometry(slatW, 0.72, 0.05);
      g.applyMatrix4(new THREE.Matrix4().makeTranslation(x, 0.5, CB.depth / 2 + 0.006));
      slatGeos.push(g);
    }
    mesh(mergeAll(slatGeos), M.wood, counter, true, true);
    counter.position.set((CB.x1 + CB.x2) / 2, 0, CB.z);
    cafeG.add(counter);
    addCollider((CB.x1 + CB.x2) / 2, CB.z, cbLen + 0.3, CB.depth + 0.2);
    mapBlock((CB.x1 + CB.x2) / 2, CB.z, cbLen, CB.depth, '#8a6a44');
  }

  /* ── 카운터 위 장비 ── */
  const TOPZ = CB.z + 0.02;
  const esp = new THREE.Group();
  mesh(rb(0.56, 0.4, 0.45, 0.016, 3), M.steel, esp, true).position.y = 0.2;
  box(0.5, 0.2, 0.02, M.blackGloss, esp, false).position.set(0, 0.31, 0.228);
  mesh(rb(0.5, 0.05, 0.36, 0.01, 2), M.steelDull, esp, false).position.set(0, 0.43, -0.02);
  for (const x of [-0.16, 0.16]) {
    mesh(new THREE.CylinderGeometry(0.036, 0.046, 0.05, 12), M.steel, esp, false).position.set(x, -0.01, 0.18);
    box(0.045, 0.04, 0.14, M.black, esp, false).position.set(x, -0.05, 0.26);
    mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.08, 8), M.steel, esp, false).position.set(x, -0.09, 0.32);
  }
  const wand = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.18, 8), M.steel, esp, false);
  wand.rotation.x = 0.5;
  wand.position.set(0.31, 0.02, 0.24);
  const gauge = mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.012, 16), M.white, esp, false);
  gauge.rotation.x = Math.PI / 2;
  gauge.position.set(-0.2, 0.32, 0.24);
  for (let i = 0; i < 3; i++) mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.05, 10), M.white, esp, false).position.set(-0.12 + i * 0.12, 0.465, 0.02);
  esp.position.set(-3.5, 0.92, TOPZ);
  cafeG.add(esp);

  const gr = new THREE.Group();
  mesh(rb(0.24, 0.32, 0.26, 0.02, 3), M.black, gr, true).position.y = 0.16;
  box(0.2, 0.02, 0.14, M.steelDull, gr, false).position.set(0, 0.02, 0.13);
  mesh(new THREE.CylinderGeometry(0.085, 0.05, 0.2, 16, 1, true), M.glassShelf, gr, false).position.y = 0.42;
  mesh(new THREE.CylinderGeometry(0.062, 0.045, 0.14, 14), new THREE.MeshStandardMaterial({ color: 0x3a2216, roughness: 0.85 }), gr, false).position.y = 0.38;
  mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.03, 16), M.black, gr, false).position.y = 0.53;
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 10), M.steel, gr, false).position.set(0, 0.22, 0.16);
  gr.position.set(-4.25, 0.92, TOPZ + 0.02);
  cafeG.add(gr);

  const bl = new THREE.Group();
  mesh(rb(0.16, 0.14, 0.17, 0.02, 3), M.black, bl, true).position.y = 0.07;
  mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.26, 14, 1, true), M.glassShelf, bl, false).position.y = 0.28;
  mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.025, 14), M.black, bl, false).position.y = 0.42;
  bl.position.set(-4.95, 0.92, TOPZ + 0.04);
  cafeG.add(bl);

  const menuStand = new THREE.Group();
  box(0.22, 0.3, 0.02, M.white, menuStand, false).position.set(0, 0.17, 0);
  const mCard = mesh(new THREE.PlaneGeometry(0.19, 0.26), M.menu, menuStand, false, false);
  mCard.position.set(0, 0.18, 0.013);
  box(0.24, 0.02, 0.12, M.black, menuStand, false).position.set(0, 0.01, 0.02);
  menuStand.position.set(-5.7, 0.92, CB.z + 0.12);
  cafeG.add(menuStand);

  const oven = new THREE.Group();
  mesh(rb(0.62, 0.46, 0.5, 0.02, 3), M.steel, oven, true).position.y = 0.23;
  box(0.5, 0.28, 0.02, M.blackGloss, oven, false).position.set(0, 0.24, 0.255);
  for (let i = 0; i < 3; i++) {
    const kn = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 10), M.red, oven, false);
    kn.rotation.x = Math.PI / 2;
    kn.position.set(-0.16 + i * 0.16, 0.41, 0.255);
  }
  box(0.44, 0.03, 0.04, M.steelDull, oven, false).position.set(0, 0.02, 0.27);
  oven.position.set(-6.55, 0.92, TOPZ);
  cafeG.add(oven);

  // 큰 스테인리스 음료·얼음 기계 (바 오른쪽 끝)
  {
    const mach = new THREE.Group();
    mesh(rb(0.52, 0.56, 0.44, 0.02, 3), M.steel, mach, true).position.y = 0.28;
    box(0.36, 0.16, 0.02, M.blackGloss, mach, false).position.set(-0.04, 0.36, 0.225);
    box(0.06, 0.08, 0.02, M.red, mach, false).position.set(0.14, 0.42, 0.23);
    mach.position.set(-1.95, 0.92, TOPZ);
    cafeG.add(mach);
  }
  for (let i = 0; i < 6; i++) {
    mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.075, 12), M.white, cafeG, false).position.set(-7.35 + (i % 3) * 0.1, 0.96 + Math.floor(i / 3) * 0.01, CB.z - 0.1 + Math.floor(i / 3) * 0.14);
  }
  mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.18, 10), M.carton, cafeG, false).position.set(-5.2, 1.01, CB.z - 0.16);
  box(0.3, 0.02, 0.2, M.steelDull, cafeG, false).position.set(-7.9, 0.93, CB.z + 0.06);

  // 바 뒤쪽 벽 선반 + 병·컵
  for (const y of [1.62, 1.95]) {
    box(2.4, 0.035, 0.22, M.wood, cafeG, true).position.set(-5.9, y, NZ + 0.28);
    for (let i = 0; i < 8; i++) {
      const m = [M.glassShelf, M.white, M.carton, M.blackGloss][i % 4];
      mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16 + (i % 3) * 0.03, 10), m, cafeG, false).position.set(-6.95 + i * 0.29, y + 0.1, NZ + 0.28);
    }
  }
  box(0.6, 0.45, 0.16, M.steelDull, cafeG, true).position.set(-1.9, 1.72, NZ + 0.25);

  /* ── 바 스툴 ── */
  function barStool(x, z, seatMat, ry = 0) {
    const g = new THREE.Group();
    mesh(new THREE.CylinderGeometry(0.185, 0.175, 0.075, 24), seatMat, g, true).position.y = 0.72;
    mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.26, 20, 1, true, Math.PI * 0.58, Math.PI * 0.84), seatMat, g, true).position.y = 0.88;
    const ring = mesh(new THREE.TorusGeometry(0.16, 0.011, 6, 22), M.metalDark, g, false);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.3;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      g.add(
        mesh(
          tubeGeo(new THREE.Vector3(Math.cos(a) * 0.15, 0.02, Math.sin(a) * 0.15), new THREE.Vector3(Math.cos(a) * 0.08, 0.69, Math.sin(a) * 0.08), 0.011, 6),
          M.metalDark,
          g,
          true
        )
      );
    }
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    cafeG.add(g);
    addCollider(x, z, 0.42, 0.42);
    mapBlock(x, z, 0.36, 0.36, '#d9a51c');
  }
  barStool(-6.5, -6.32, cafeMat.blackSeat, Math.PI);
  barStool(-5.3, -6.32, cafeMat.yellowSeat, Math.PI);
  barStool(-3.8, -6.32, cafeMat.yellowSeat, Math.PI);
  // 낮은 원목 벤치(스툴)
  {
    const b = new THREE.Group();
    box(0.42, 0.04, 0.34, M.wood, b, true).position.y = 0.36;
    for (const sx of [-1, 1]) {
      b.add(mesh(tubeGeo(new THREE.Vector3(sx * 0.17, 0.01, 0.14), new THREE.Vector3(sx * 0.17, 0.35, 0.14), 0.012, 6), M.steel, b, true));
      b.add(mesh(tubeGeo(new THREE.Vector3(sx * 0.17, 0.01, -0.14), new THREE.Vector3(sx * 0.17, 0.35, -0.14), 0.012, 6), M.steel, b, true));
      b.add(mesh(tubeGeo(new THREE.Vector3(sx * 0.17, 0.01, 0.14), new THREE.Vector3(sx * 0.17, 0.01, -0.14), 0.01, 6), M.steel, b, false));
    }
    b.position.set(-4.6, 0, -6.05);
    cafeG.add(b);
    addCollider(-4.6, -6.05, 0.46, 0.4);
  }

  /* ── 하얀 천 소파(동쪽 벽, 카페 북동) + 낮은 테이블 + 노을 액자 ── */
  {
    const sofa = new THREE.Group();
    mesh(rb(2.4, 0.4, 0.86, 0.06, 4), cafeMat.sofa, sofa, true).position.y = 0.22;
    const sBack = mesh(rb(2.34, 0.6, 0.22, 0.07, 4), cafeMat.sofa, sofa, true);
    sBack.position.set(0, 0.62, -0.34);
    sBack.rotation.x = -0.06;
    for (const s of [-1, 1]) mesh(rb(0.24, 0.5, 0.86, 0.07, 4), cafeMat.sofa, sofa, true).position.set(s * 1.2, 0.52, 0);
    for (let i = 0; i < 2; i++) {
      mesh(rb(1.05, 0.16, 0.74, 0.07, 4), cafeMat.linen, sofa, true).position.set(-0.56 + i * 1.12, 0.46, 0.04);
      const cb = mesh(rb(1.0, 0.4, 0.18, 0.08, 4), cafeMat.linen, sofa, true);
      cb.position.set(-0.56 + i * 1.12, 0.7, -0.2);
      cb.rotation.x = -0.14;
    }
    const pil = mesh(rb(0.34, 0.3, 0.14, 0.07, 4), new THREE.MeshStandardMaterial({ color: 0xd9d3c6, roughness: 0.95 }), sofa, true);
    pil.position.set(-1.0, 0.72, -0.05);
    pil.rotation.z = 0.2;
    sofa.position.set(-0.42, 0, -6.45);
    sofa.rotation.y = -Math.PI / 2;
    cafeG.add(sofa);
    addCollider(-0.42, -6.45, 1.0, 2.5);
    mapBlock(-0.42, -6.45, 0.86, 2.4, '#efece5');

    const lowTable = new THREE.Group();
    mesh(rb(0.96, 0.06, 0.48, 0.02, 3), M.wood, lowTable, true).position.y = 0.4;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1])
        lowTable.add(mesh(tubeGeo(new THREE.Vector3(sx * 0.43, 0.01, sz * 0.2), new THREE.Vector3(sx * 0.43, 0.37, sz * 0.2), 0.011, 6), M.white, lowTable, true));
      lowTable.add(mesh(tubeGeo(new THREE.Vector3(sx * 0.43, 0.14, -0.2), new THREE.Vector3(sx * 0.43, 0.14, 0.2), 0.01, 6), M.white, lowTable, false));
    }
    lowTable.position.set(-1.22, 0, -6.45);
    lowTable.rotation.y = Math.PI / 2;
    cafeG.add(lowTable);
    addCollider(-1.22, -6.45, 0.58, 1.05);

    // 노을 액자 (동쪽 벽)
    const artFrame = box(0.05, 0.9, 1.3, M.black, cafeG, false);
    artFrame.position.set(GX - 0.04, 1.95, -6.45);
    const art = mesh(new THREE.PlaneGeometry(1.2, 0.8), M.sunset, cafeG, false, false);
    art.position.set(GX - 0.07, 1.95, -6.45);
    art.rotation.y = -Math.PI / 2;
  }

  /* ── 원목 4인 테이블 + 원목 의자 ── */
  function oakChair(x, z, ry) {
    const g = new THREE.Group();
    mesh(rb(0.44, 0.045, 0.42, 0.014, 3), M.wood, g, true).position.y = 0.45;
    for (const [lx, lz] of [
      [-0.17, 0.16],
      [0.17, 0.16],
      [-0.17, -0.17],
      [0.17, -0.17],
    ])
      g.add(mesh(tubeGeo(new THREE.Vector3(lx, 0.015, lz), new THREE.Vector3(lx * 0.92, 0.44, lz * 0.92), 0.019, 6), M.wood, g, true));
    for (const s of [-1, 1])
      g.add(mesh(tubeGeo(new THREE.Vector3(s * 0.19, 0.44, -0.18), new THREE.Vector3(s * 0.2, 0.92, -0.22), 0.017, 6), M.wood, g, true));
    mesh(rb(0.44, 0.1, 0.05, 0.015, 3), M.wood, g, true).position.set(0, 0.89, -0.22);
    mesh(rb(0.4, 0.05, 0.04, 0.012, 3), M.wood, g, true).position.set(0, 0.66, -0.21);
    for (let i = -1; i <= 1; i++) box(0.05, 0.2, 0.018, M.wood, g, false).position.set(i * 0.12, 0.78, -0.213);
    for (const s of [-1, 1]) box(0.022, 0.03, 0.4, M.wood, g, false).position.set(s * 0.19, 0.28, 0);
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    cafeG.add(g);
    addCollider(x, z, 0.5, 0.5);
  }
  function woodTableAt(x, z) {
    const woodTable = new THREE.Group();
    mesh(rb(0.94, 0.055, 0.94, 0.02, 3), M.wood, woodTable, true).position.y = 0.75;
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      woodTable.add(
        mesh(tubeGeo(new THREE.Vector3(sx * 0.37, 0.02, sz * 0.37), new THREE.Vector3(sx * 0.34, 0.72, sz * 0.34), 0.028, 8), M.wood, woodTable, true)
      );
    box(0.7, 0.05, 0.04, M.wood, woodTable, false).position.set(0, 0.24, 0);
    woodTable.position.set(x, 0, z);
    cafeG.add(woodTable);
    addCollider(x, z, 1.0, 1.0);
    mapBlock(x, z, 0.9, 0.9, '#a67c4e');
    oakChair(x, z + 0.78, Math.PI);
    oakChair(x, z - 0.78, 0);
    oakChair(x - 0.78, z, Math.PI / 2);
    oakChair(x + 0.78, z, -Math.PI / 2);
  }
  woodTableAt(-6.4, -4.9);
  woodTableAt(-4.15, -4.35);

  /* ── 화이트 마블 원형 테이블 + 골드 의자 ── */
  function marbleTable(x, z) {
    const g = new THREE.Group();
    mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.035, 40), cafeMat.marble, g, true).position.y = 0.72;
    const rim = mesh(new THREE.TorusGeometry(0.38, 0.012, 6, 44), cafeMat.gold, g, false);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.722;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      g.add(
        mesh(
          tubeGeo(new THREE.Vector3(Math.cos(a) * 0.25, 0.02, Math.sin(a) * 0.25), new THREE.Vector3(Math.cos(a) * 0.09, 0.7, Math.sin(a) * 0.09), 0.016, 8),
          cafeMat.gold,
          g,
          true
        )
      );
    }
    const ring = mesh(new THREE.TorusGeometry(0.2, 0.009, 6, 24), cafeMat.gold, g, false);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.14;
    g.position.set(x, 0, z);
    cafeG.add(g);
    addCollider(x, z, 0.82, 0.82);
    mapBlock(x, z, 0.74, 0.74, '#f1f0ec');
  }
  function goldChair(x, z, ry) {
    const g = new THREE.Group();
    mesh(rb(0.46, 0.1, 0.44, 0.04, 3), cafeMat.ivory, g, true).position.y = 0.46;
    const band = mesh(new THREE.TorusGeometry(0.235, 0.011, 6, 40), cafeMat.gold, g, false);
    band.rotation.x = Math.PI / 2;
    band.scale.z = 0.94;
    band.position.y = 0.415;
    const R = 0.225;
    const th0 = Math.PI * 0.62,
      th1 = Math.PI * 1.38;
    for (let i = 0; i < 6; i++) {
      const th = th0 + ((th1 - th0) * i) / 5;
      const seg = mesh(rb(0.105, 0.33, 0.045, 0.02, 2), cafeMat.ivory, g, true);
      seg.position.set(Math.sin(th) * R, 0.66, Math.cos(th) * R);
      seg.rotation.y = th;
    }
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const th = th0 + ((th1 - th0) * i) / 14;
      pts.push(new THREE.Vector3(Math.sin(th) * R, 0.825, Math.cos(th) * R));
    }
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 6, false), cafeMat.gold, g, false);
    for (const [lx, lz] of [
      [-0.19, 0.17],
      [0.19, 0.17],
      [-0.19, -0.17],
      [0.19, -0.17],
    ])
      g.add(mesh(tubeGeo(new THREE.Vector3(lx, 0.02, lz), new THREE.Vector3(lx * 0.96, 0.41, lz * 0.96), 0.013, 6), cafeMat.gold, g, true));
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    cafeG.add(g);
    addCollider(x, z, 0.48, 0.48);
  }
  marbleTable(-10.0, -6.2);
  goldChair(-10.0, -6.2 + 0.62, Math.PI);
  goldChair(-10.0 - 0.62, -6.2, Math.PI / 2);
  marbleTable(-9.9, -3.5);
  goldChair(-9.9, -3.5 + 0.62, Math.PI);
  goldChair(-9.9 + 0.62, -3.5, -Math.PI / 2);
  marbleTable(-7.6, -2.3);
  goldChair(-7.6, -2.3 - 0.62, 0);
  goldChair(-7.6 - 0.62, -2.3, Math.PI / 2);

  /* ── 유리 음료 쇼케이스 (카운터 위) ── */
  {
    const drinkCase = new THREE.Group();
    mesh(rb(1.18, 0.85, 0.66, 0.015, 3), new THREE.MeshStandardMaterial({ color: 0xf3f1eb, roughness: 0.6 }), drinkCase, true).position.y = 0.425;
    box(0.02, 0.7, 0.02, M.panelFrame, drinkCase, false).position.set(0, 0.42, 0.34);
    mesh(rb(1.14, 0.78, 0.62, 0.008, 2), M.glassShelf, drinkCase, false).position.y = 1.24;
    for (const y of [0.86, 1.62]) box(1.16, 0.035, 0.64, M.steel, drinkCase, false).position.y = y;
    for (const x of [-0.55, 0.55]) for (const z of [-0.3, 0.3]) box(0.03, 0.78, 0.03, M.steel, drinkCase, false).position.set(x, 1.24, z);
    for (const y of [1.06, 1.34]) box(1.06, 0.015, 0.56, M.glassShelf, drinkCase, false).position.y = y;
    const drinkMats = [
      new THREE.MeshStandardMaterial({ color: 0xe07a1c, roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0xb8342c, roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0x2f6b4a, roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0x2b4f86, roughness: 0.35 }),
    ];
    for (let i = 0; i < 15; i++) {
      const b = mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.16 + (i % 2) * 0.05, 10), drinkMats[i % 4], drinkCase, false);
      b.position.set(-0.44 + Math.floor(i / 3) * 0.2, 1.76 - (i % 3) * 0.28, -0.18 + (i % 2) * 0.36);
    }
    const dcLight = mesh(new THREE.PlaneGeometry(0.9, 0.5), new THREE.MeshBasicMaterial({ color: 0xfff4dd, toneMapped: false }), drinkCase, false, false);
    dcLight.rotation.x = Math.PI / 2;
    dcLight.position.y = 1.615;
    drinkCase.position.set(-7.45, 0.92, CB.z);
    drinkCase.scale.set(0.72, 0.58, 0.8);
    cafeG.add(drinkCase);
  }

  /* ── 창가 아래 작은 흰 책장 ── */
  {
    const bookShelf = new THREE.Group();
    box(0.92, 0.03, 0.34, M.white, bookShelf, true).position.y = 0.86;
    box(0.02, 0.86, 0.34, M.white, bookShelf, true).position.set(-0.45, 0.43, 0);
    box(0.02, 0.86, 0.34, M.white, bookShelf, true).position.set(0.45, 0.43, 0);
    box(0.92, 0.02, 0.34, M.white, bookShelf, false).position.y = 0.42;
    box(0.92, 0.02, 0.34, M.white, bookShelf, false).position.y = 0.05;
    for (let i = 0; i < 9; i++) {
      const bk = box(0.055, 0.24 + (i % 3) * 0.03, 0.26, [M.blue, M.red, M.white, M.carton, M.blackGloss][i % 5], bookShelf, true);
      bk.position.set(-0.36 + i * 0.085, 0.55 + (i % 3) * 0.015, 0.02);
    }
    for (let i = 0; i < 7; i++) {
      const bk = box(0.055, 0.2, 0.24, [M.red, M.white, M.blue][i % 3], bookShelf, true);
      bk.position.set(-0.3 + i * 0.09, 0.15, 0.02);
    }
    bookShelf.position.set(-11.52, 0, -1.6);
    bookShelf.rotation.y = Math.PI / 2;
    cafeG.add(bookShelf);
    addCollider(-11.52, -1.6, 0.4, 0.95);
    mapBlock(-11.52, -1.6, 0.34, 0.92, '#f2f1ee');
  }

  /* ── 벽시계 ── */
  {
    const wallClock = mesh(new THREE.CircleGeometry(0.3, 44), M.clock, cafeG, false, false);
    wallClock.position.set(-4.9, 2.45, NZ + 0.17);
    const clockRim = mesh(new THREE.TorusGeometry(0.305, 0.018, 8, 44), M.black, cafeG, false, false);
    clockRim.position.set(-4.9, 2.45, NZ + 0.175);
  }
  // 흰 빈백
  {
    const bean = mesh(new THREE.SphereGeometry(0.5, 18, 12), cafeMat.sofa, detailG, true);
    bean.scale.set(1, 0.5, 1);
    bean.position.set(-2.1, 0.25, -6.6);
    addCollider(-2.1, -6.6, 0.9, 0.9);
  }

  /* ══════════════════ 에어컨 · 기둥 디테일 ══════════════════ */
  function aircon(x, z, ry) {
    const g = new THREE.Group();
    const body = mesh(rb(0.42, 1.78, 0.36, 0.03, 3), M.white, g, true);
    body.position.y = 0.89;
    const grille = box(0.36, 0.5, 0.02, M.panelFrame, g, false);
    grille.position.set(0, 0.5, 0.18);
    for (let i = 0; i < 12; i++) {
      const s = box(0.34, 0.012, 0.03, M.white, g, false);
      s.position.set(0, 0.28 + i * 0.038, 0.19);
    }
    const top = box(0.3, 0.03, 0.02, M.panelFrame, g, false);
    top.position.set(0, 1.6, 0.18);
    const disp = box(0.09, 0.05, 0.015, M.blackGloss, g, false);
    disp.position.set(0.11, 1.45, 0.19);
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    detailG.add(g);
    addCollider(x, z, 0.55, 0.5);
    mapBlock(x, z, 0.5, 0.45, '#e8e6e0');
    return g;
  }
  aircon(-11.38, -7.0, Math.PI / 2); // 카페 창가 모서리
  aircon(-11.38, 5.3, Math.PI / 2); // 홀 남서쪽 창가

  /* ══════════════════ 식당 홀: 접이식 테이블(남북 열) · 의자 ══════════════════ */
  const chairList = [];
  const tableList = [];
  function addChair(x, z, ry) {
    chairList.push({ x, z, ry });
    addCollider(x, z, 0.5, 0.5);
  }
  function addTableZ(x, z) {
    tableList.push({ x, z, ry: Math.PI / 2 });
    addCollider(x, z, 0.92, 1.9);
    mapBlock(x, z, 0.76, 1.83, '#f0eee9');
  }
  function tableCol(x, z) {
    addTableZ(x, z);
    addChair(x - 0.62, z - 0.52, -Math.PI / 2);
    addChair(x - 0.62, z + 0.52, -Math.PI / 2);
    addChair(x + 0.62, z - 0.52, Math.PI / 2);
    addChair(x + 0.62, z + 0.52, Math.PI / 2);
  }
  /* 사진 기준: 테이블 긴 축이 남북(열)로 놓인 4개 열 × 3장 */
  const COLS = [-9.8, -7.2, -4.6, -2.0];
  const ROWZ = [0.15, 1.99, 3.83];
  for (const x of COLS) for (const z of ROWZ) tableCol(x, z);

  // 의자 지오메트리 (플라스틱 + 검은 철제)
  function chairGeos() {
    const plastic = [];
    const metal = [];
    const seat = rb(0.445, 0.05, 0.425, 0.02, 3);
    seat.translate(0, 0.44, 0.01);
    plastic.push(seat);
    const shape = new THREE.Shape();
    const w = 0.445,
      h = 0.4;
    shape.moveTo(-w / 2, 0);
    shape.lineTo(w / 2, 0);
    shape.quadraticCurveTo(w / 2 + 0.01, h * 0.55, w / 2 - 0.02, h);
    shape.lineTo(-w / 2 + 0.02, h);
    shape.quadraticCurveTo(-w / 2 - 0.01, h * 0.55, -w / 2, 0);
    const hole = new THREE.Path();
    hole.absellipse(0, h * 0.56, 0.07, 0.042, 0, TAU, true);
    shape.holes.push(hole);
    const back = new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 14 });
    back.rotateX(-0.1);
    back.translate(0, 0.48, -0.185);
    plastic.push(back);
    const legs = [
      [[-0.185, 0, 0.16], [-0.17, 0.415, 0.14]],
      [[0.185, 0, 0.16], [0.17, 0.415, 0.14]],
      [[-0.185, 0, -0.185], [-0.17, 0.44, -0.16]],
      [[0.185, 0, -0.185], [0.17, 0.44, -0.16]],
    ];
    for (const [a, b] of legs) metal.push(tubeGeo(new THREE.Vector3(...a), new THREE.Vector3(...b), 0.0135, 6));
    metal.push(
      tubeGeo(new THREE.Vector3(-0.176, 0.34, 0.145), new THREE.Vector3(-0.176, 0.34, -0.17), 0.0095, 6),
      tubeGeo(new THREE.Vector3(0.176, 0.34, 0.145), new THREE.Vector3(0.176, 0.34, -0.17), 0.0095, 6),
      tubeGeo(new THREE.Vector3(-0.183, 0.08, 0.158), new THREE.Vector3(-0.183, 0.3, -0.183), 0.0085, 6),
      tubeGeo(new THREE.Vector3(0.183, 0.08, 0.158), new THREE.Vector3(0.183, 0.3, -0.183), 0.0085, 6),
      tubeGeo(new THREE.Vector3(-0.178, 0.085, 0.16), new THREE.Vector3(0.178, 0.085, 0.16), 0.0085, 6)
    );
    return { plastic: mergeAll(plastic), metal: mergeAll(metal) };
  }
  function tableGeos() {
    const plastic = [];
    const metal = [];
    const top = rb(1.83, 0.05, 0.76, 0.014, 3);
    top.translate(0, 0.745, 0);
    plastic.push(top);
    const P = (x, y, z) => new THREE.Vector3(x, y, z);
    for (const s of [-1, 1]) {
      metal.push(tubeGeo(P(0.78 * s, 0, 0.34), P(0.7 * s, 0.72, 0.3), 0.016, 6));
      metal.push(tubeGeo(P(0.78 * s, 0, -0.34), P(0.7 * s, 0.72, -0.3), 0.016, 6));
      metal.push(tubeGeo(P(0.745 * s, 0.08, 0.31), P(0.745 * s, 0.08, -0.31), 0.012, 6));
      metal.push(tubeGeo(P(0.71 * s, 0.66, 0.3), P(0.71 * s, 0.66, -0.3), 0.012, 6));
    }
    metal.push(tubeGeo(P(-0.7, 0.66, 0), P(0.7, 0.66, 0), 0.012, 6));
    return { plastic: mergeAll(plastic), metal: mergeAll(metal) };
  }
  const cg = chairGeos();
  const tg = tableGeos();
  function buildInstanced(geo, mat, list, cast = true) {
    if (!list.length || !geo) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    im.castShadow = cast;
    im.receiveShadow = true;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    list.forEach((it, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.ry || 0);
      p.set(it.x, 0, it.z);
      m.compose(p, q, s);
      im.setMatrixAt(i, m);
    });
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false;
    diningG.add(im);
    return im;
  }
  buildInstanced(cg.plastic, M.chairWhite, chairList);
  buildInstanced(cg.metal, M.metalDark, chairList);
  buildInstanced(tg.plastic, M.plasticTable, tableList);
  buildInstanced(tg.metal, M.metalDark, tableList);

  /* ── 테이블 위 소품: 펼친 성경 + 노트북 + 컵 + 밥솥 같은 냄비 ── */
  const study = new THREE.Group();
  study.position.set(-4.6, 0.775, 1.99);
  study.rotation.y = Math.PI / 2;
  diningG.add(study);
  const bibleBase = box(0.28, 0.035, 0.2, M.bible, study, true);
  bibleBase.position.set(-0.35, 0.018, 0.05);
  bibleBase.rotation.y = 0.12;
  for (const s of [-1, 1]) {
    const pageP = mesh(new THREE.PlaneGeometry(0.135, 0.195), M.page, study, false, true);
    pageP.rotation.x = -Math.PI / 2 + 0.04;
    pageP.rotation.z = s * 0.015;
    pageP.position.set(-0.35 + s * 0.068, 0.045, 0.05);
  }
  const laptop = new THREE.Group();
  laptop.position.set(0.28, 0, 0.02);
  laptop.rotation.y = -0.5;
  mesh(rb(0.34, 0.014, 0.235, 0.008, 3), M.aluBody, laptop, true).position.y = 0.008;
  box(0.3, 0.004, 0.1, M.blackGloss, laptop, false).position.set(0, 0.016, -0.02);
  box(0.1, 0.003, 0.06, M.steelDull, laptop, false).position.set(0, 0.016, 0.08);
  const lid = new THREE.Group();
  lid.position.set(0, 0.014, -0.117);
  lid.rotation.x = -0.32;
  mesh(rb(0.34, 0.225, 0.008, 0.006, 3), M.aluBody, lid, true).position.set(0, 0.112, 0);
  const scr = mesh(new THREE.PlaneGeometry(0.315, 0.2), M.screen, lid, false, false);
  scr.position.set(0, 0.115, 0.0052);
  laptop.add(lid);
  study.add(laptop);
  const cup = new THREE.Group();
  cup.position.set(-0.72, 0, 0.16);
  mesh(new THREE.CylinderGeometry(0.033, 0.026, 0.11, 18), M.white, cup, true).position.y = 0.055;
  mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 18), M.black, cup, false).position.y = 0.115;
  mesh(new THREE.CylinderGeometry(0.0335, 0.031, 0.045, 18, 1, true), M.carton, cup, false).position.y = 0.062;
  study.add(cup);
  // 테이블 위 검은 냄비(사진의 밥솥통)
  const potOnTable = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.2, 22), M.riceCooker, potOnTable, true).position.y = 0.1;
  mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.03, 22), M.steelDull, potOnTable, true).position.y = 0.2;
  mesh(new THREE.SphereGeometry(0.025, 10, 8), M.black, potOnTable, false).position.y = 0.235;
  potOnTable.position.set(-2.0, 0.775, 0.15);
  diningG.add(potOnTable);

  /* ══════════════════ 주방 (남쪽 벽 스트립, z 5.2 ~ 8.4) ══════════════════ */
  api.map.zones.push({ kind: 'cafe', x1: -11.8, x2: 0.2, z1: -7.4, z2: ROOM.cafeZ });
  api.map.zones.push({ kind: 'hall', x1: -11.8, x2: 0.2, z1: ROOM.cafeZ, z2: ROOM.kitchenZ });
  api.map.zones.push({ kind: 'kitchen', x1: -11.8, x2: 0.2, z1: ROOM.kitchenZ, z2: 8.4 });

  // 화이트보드 (남벽, 가스레인지 서쪽에 기대어)
  {
    const whiteBoard = new THREE.Group();
    box(1.3, 0.86, 0.04, new THREE.MeshStandardMaterial({ color: 0xfbfbf9, roughness: 0.32, metalness: 0.02 }), whiteBoard, true).position.y = 0;
    box(1.36, 0.05, 0.05, M.alu, whiteBoard, false).position.set(0, 0.44, 0.01);
    box(1.36, 0.05, 0.05, M.alu, whiteBoard, false).position.set(0, -0.44, 0.01);
    for (const sx of [-1, 1]) box(0.05, 0.9, 0.05, M.alu, whiteBoard, false).position.set((sx * 1.34) / 2, 0, 0.01);
    const note = mesh(new THREE.PlaneGeometry(0.26, 0.2), new THREE.MeshBasicMaterial({ color: 0xfff0a8, toneMapped: false }), whiteBoard, false, false);
    note.position.set(-0.3, 0.1, 0.03);
    whiteBoard.position.set(-6.62, 1.42, 8.2);
    whiteBoard.rotation.x = -0.14;
    kitchenG.add(whiteBoard);
  }

  // 가스레인지 (남벽 동쪽, 은박 방열판 앞) — 2대 이어 붙인 4버너
  function gasRange(cx, cz, ry) {
    const range = new THREE.Group();
    mesh(rb(1.3, 0.86, 0.82, 0.015, 3), M.steel, range, true).position.y = 0.45;
    box(1.32, 0.04, 0.84, M.steelDull, range, false).position.y = 0.89;
    for (const x of [-0.34, 0.34]) {
      const burner = mesh(new THREE.TorusGeometry(0.14, 0.022, 6, 18), M.black, range, false);
      burner.rotation.x = Math.PI / 2;
      burner.position.set(x, 0.9, 0.05);
    }
    for (let i = 0; i < 4; i++) {
      const k = mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 10), M.black, range, false);
      k.rotation.x = Math.PI / 2;
      k.position.set(-0.45 + i * 0.3, 0.62, 0.42);
    }
    range.position.set(cx, 0, cz);
    range.rotation.y = ry;
    kitchenG.add(range);
    addCollider(cx, cz, 1.36, 0.9);
    mapBlock(cx, cz, 1.3, 0.82, '#b9bdc1');
  }
  gasRange(-3.5, 7.95, Math.PI);
  gasRange(-4.35, 7.95, Math.PI);
  // 큰 솥 2개 (레인지 위)
  for (const [px, r] of [
    [-3.85, 0.3],
    [-4.75, 0.26],
  ]) {
    mesh(new THREE.CylinderGeometry(r, r * 0.92, 0.3, 26), M.blackGloss, kitchenG, true).position.set(px, 1.06, 7.98);
    mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.98, 0.03, 26), M.steelDull, kitchenG, true).position.set(px, 1.22, 7.98);
    mesh(new THREE.SphereGeometry(0.03, 10, 8), M.black, kitchenG, false).position.set(px, 1.25, 7.98);
  }
  // 은박 방열판 (남벽)
  {
    const foilMat = new THREE.MeshStandardMaterial({
      map: tex.metal.map,
      color: 0xe4e8ea,
      metalness: 0.5,
      roughness: 0.42,
      bumpMap: tex.foil.bump,
      bumpScale: 0.035,
      envMapIntensity: 0.8,
      emissive: 0x2a2c2e,
      emissiveIntensity: 0.25,
    });
    const foilPanel = mesh(new THREE.PlaneGeometry(2.0, 1.06), foilMat, kitchenG, false, true);
    foilPanel.position.set(-4.15, 1.62, 8.26);
    foilPanel.rotation.y = Math.PI;
  }

  // 스테인리스 싱크대 2대 (남동쪽 모서리, 동 → 서)
  function sink(x, z, ry = 0) {
    const g = new THREE.Group();
    mesh(rb(1.5, 0.9, 0.66, 0.012, 3), M.steel, g, true).position.y = 0.45;
    box(1.52, 0.03, 0.68, M.steelDull, g, false).position.y = 0.9;
    const bowl = box(0.56, 0.26, 0.42, new THREE.MeshStandardMaterial({ color: 0x8f9499, metalness: 1, roughness: 0.28 }), g, false);
    bowl.position.set(-0.18, 0.76, 0.02);
    mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.008, 12), M.steelDark, g, false).position.set(-0.18, 0.645, 0.02);
    box(1.5, 0.24, 0.03, M.steel, g, true).position.set(0, 1.02, -0.32);
    mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 10), M.steel, g, true).position.set(0.35, 1.05, -0.2);
    g.add(mesh(tubeGeo(new THREE.Vector3(0.35, 1.19, -0.2), new THREE.Vector3(0.35, 1.19, 0.02), 0.016, 10), M.steel, g, false));
    mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 10), M.steel, g, false).position.set(0.35, 1.13, 0.02);
    const lever = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.11, 8), M.steelDull, g, false);
    lever.rotation.z = -0.5;
    lever.position.set(0.29, 1.25, -0.2);
    box(1.44, 0.03, 0.6, M.steel, g, false).position.set(0, 0.18, 0);
    mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.19, 10), M.yellow, g, false).position.set(0.3, 0.28, 0.05);
    mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 10), M.white, g, false).position.set(0.5, 0.27, -0.02);
    box(0.07, 0.05, 0.1, M.blue, g, false).position.set(-0.55, 0.95, -0.24);
    box(0.06, 0.16, 0.24, M.red, g, false).position.set(-0.72, 0.97, -0.3);
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    kitchenG.add(g);
    const along = Math.abs(Math.cos(ry)) * 1.6 + Math.abs(Math.sin(ry)) * 0.75;
    const across = Math.abs(Math.sin(ry)) * 1.6 + Math.abs(Math.cos(ry)) * 0.75;
    addCollider(x, z, along, across);
    mapBlock(x, z, Math.abs(Math.cos(ry)) * 1.5 + Math.abs(Math.sin(ry)) * 0.66, Math.abs(Math.sin(ry)) * 1.5 + Math.abs(Math.cos(ry)) * 0.66, '#b6bbc0');
  }
  sink(-0.95, 8.0, Math.PI);
  sink(-2.5, 8.0, Math.PI);

  // 4도어 스테인리스 냉장고 (남벽, 창 #1 과 창 #2 사이)
  {
    const fridge4 = new THREE.Group();
    mesh(rb(1.7, 2.02, 0.84, 0.02, 3), M.steel, fridge4, true).position.y = 1.02;
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        const dx = i === 0 ? -0.42 : 0.42;
        const dy = j === 0 ? 0.52 : 1.5;
        box(0.8, 0.92, 0.035, M.steel, fridge4, false).position.set(dx, dy, 0.425);
        box(0.035, 0.42, 0.05, M.steelDull, fridge4, false).position.set(dx + (i === 0 ? 0.33 : -0.33), dy, 0.46);
        box(0.8, 0.012, 0.01, M.black, fridge4, false).position.set(dx, dy - 0.47, 0.435);
      }
    }
    box(0.34, 0.13, 0.02, M.blackGloss, fridge4, false).position.set(0.55, 1.98, 0.43);
    box(0.06, 0.02, 0.01, new THREE.MeshBasicMaterial({ color: 0x66ff99, toneMapped: false }), fridge4, false).position.set(0.42, 1.98, 0.445);
    const noteColors = [0xf6f4e8, 0xf6f4e8, 0xffe27a, 0xdff0ff];
    for (let i = 0; i < 4; i++) {
      const n = box(0.1 + (i % 2) * 0.05, 0.13, 0.004, new THREE.MeshStandardMaterial({ color: noteColors[i], roughness: 0.9 }), fridge4, false);
      n.position.set(-0.62 + i * 0.18, 1.9 - (i % 2) * 0.2, 0.448);
      n.rotation.z = (i - 1.5) * 0.06;
    }
    fridge4.position.set(-6.38, 0, 7.98);
    fridge4.rotation.y = Math.PI;
    kitchenG.add(fridge4);
    addCollider(-6.38, 7.98, 1.78, 0.92);
    mapBlock(-6.38, 7.98, 1.7, 0.84, '#c2c7cc');
  }

  /* ── 동쪽 유리벽 앞: 검은 5단 메탈 선반 · 흰 정수기 · 민트 휴지통 · 소화기 ── */
  {
    const wireRack = new THREE.Group();
    const W = 1.15,
      D = 0.46,
      Hh = 2.02;
    const wireMat = M.metalDark;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const post = mesh(new THREE.CylinderGeometry(0.017, 0.017, Hh, 8), wireMat, wireRack, true);
        post.position.set((sx * W) / 2, Hh / 2, (sz * D) / 2);
      }
    const shelfYs = [0.1, 0.58, 1.06, 1.54, 1.98];
    for (const y of shelfYs) {
      box(W, 0.022, 0.022, wireMat, wireRack, true).position.set(0, y, D / 2);
      box(W, 0.022, 0.022, wireMat, wireRack, true).position.set(0, y, -D / 2);
      for (const sx of [-1, 1]) box(0.022, 0.022, D, wireMat, wireRack, true).position.set((sx * W) / 2, y, 0);
      for (let i = 1; i < 9; i++) box(0.008, 0.008, D - 0.02, wireMat, wireRack, false).position.set(-W / 2 + (W * i) / 9, y - 0.004, 0);
      for (let i = 1; i < 4; i++) box(W - 0.02, 0.008, 0.008, wireMat, wireRack, false).position.set(0, y - 0.004, -D / 2 + (D * i) / 4);
    }
    for (let i = 0; i < 5; i++) {
      const b = mesh(new THREE.CylinderGeometry(0.085, 0.07, 0.09, 16), M.white, wireRack, true);
      b.position.set(-0.4 + (i % 3) * 0.16, 1.1 + Math.floor(i / 3) * 0.09, 0.02);
    }
    for (let i = 0; i < 4; i++) {
      const b = mesh(new THREE.CylinderGeometry(0.1, 0.085, 0.07, 18), M.steelDull, wireRack, true);
      b.position.set(-0.32 + (i % 2) * 0.24, 0.62 + Math.floor(i / 2) * 0.075, -0.05);
    }
    for (let i = 0; i < 3; i++) {
      const p = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 20), M.white, wireRack, true);
      p.position.set(0.12, 1.6 + i * 0.052, 0.02);
    }
    box(0.26, 0.3, 0.34, M.carton, wireRack, true).position.set(-0.34, 0.26, 0.02);
    box(0.24, 0.24, 0.3, new THREE.MeshStandardMaterial({ color: 0xd8dee2, roughness: 0.7 }), wireRack, true).position.set(0.36, 0.74, 0.02);
    const pot = mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.16, 20), M.blackGloss, wireRack, true);
    pot.position.set(0.38, 1.66, 0.0);
    wireRack.position.set(-0.02, 0, 1.0);
    wireRack.rotation.y = Math.PI / 2;
    kitchenG.add(wireRack);
    addCollider(-0.02, 1.0, 0.6, 1.24);
    mapBlock(-0.02, 1.0, 0.46, 1.15, '#2a2d31');
  }
  {
    const purifier = new THREE.Group();
    mesh(rb(0.36, 1.02, 0.34, 0.02, 3), M.white, purifier, true).position.y = 0.51;
    box(0.33, 0.16, 0.02, M.panelFrame, purifier, false).position.set(0, 0.72, 0.175);
    box(0.1, 0.05, 0.015, M.blackGloss, purifier, false).position.set(-0.08, 0.72, 0.19);
    mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 10), M.steel, purifier, false).position.set(0.09, 0.7, 0.19);
    box(0.28, 0.02, 0.02, M.steelDull, purifier, false).position.set(0, 0.34, 0.18);
    box(0.1, 0.09, 0.012, new THREE.MeshBasicMaterial({ color: 0x2a6fd0, toneMapped: false }), purifier, false).position.set(0.02, 0.88, 0.178);
    mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 14), M.steelDull, purifier, false).position.set(-0.11, 1.09, 0.06);
    for (let i = 0; i < 4; i++) {
      const c = mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.075, 12), new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.8 }), purifier, false);
      c.position.set(0.06 + (i % 2) * 0.075, 1.06, -0.02 + Math.floor(i / 2) * 0.075);
    }
    purifier.position.set(-0.07, 0, 2.0);
    purifier.rotation.y = -Math.PI / 2;
    kitchenG.add(purifier);
    addCollider(-0.07, 2.0, 0.4, 0.44);
    mapBlock(-0.07, 2.0, 0.34, 0.36, '#f2f1ee');
  }
  {
    const binMint = mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.42, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0x8fd3c6, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide }), kitchenG, true);
    binMint.position.set(-0.14, 0.21, 2.46);
    const binLid = mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.03, 18), new THREE.MeshStandardMaterial({ color: 0x7cc7b9, roughness: 0.5 }), kitchenG, false);
    binLid.position.set(-0.14, 0.43, 2.46);
    addCollider(-0.14, 2.46, 0.34, 0.34);
    mapBlock(-0.14, 2.46, 0.3, 0.3, '#8fd3c6');
  }
  {
    const kExt = new THREE.Group();
    mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.44, 16), M.red, kExt, true).position.y = 0.22;
    mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10), M.black, kExt, false).position.y = 0.47;
    box(0.03, 0.12, 0.03, M.black, kExt, false).position.set(0.05, 0.5, 0);
    kExt.position.set(-0.14, 0, 2.82);
    kitchenG.add(kExt);
    addCollider(-0.14, 2.82, 0.24, 0.24);
    mapBlock(-0.14, 2.82, 0.2, 0.2, '#c9302a');
  }

  // 빨간 프레임 미니 쇼케이스(책 진열) 2대 — 사진의 빨간 진열대
  function redShowcase(x, z, ry) {
    const redCart = new THREE.Group();
    box(0.82, 0.03, 0.5, M.glassShelf, redCart, false).position.y = 0.55;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const leg = box(0.04, 0.88, 0.04, M.red, redCart, true);
        leg.position.set(sx * 0.39, 0.44, sz * 0.23);
      }
    box(0.82, 0.04, 0.04, M.red, redCart, true).position.set(0, 0.86, 0.23);
    box(0.82, 0.04, 0.04, M.red, redCart, true).position.set(0, 0.86, -0.23);
    box(0.82, 0.04, 0.04, M.red, redCart, true).position.set(0, 0.24, 0.23);
    box(0.82, 0.04, 0.04, M.red, redCart, true).position.set(0, 0.24, -0.23);
    for (const sx of [-1, 1]) box(0.04, 0.04, 0.46, M.red, redCart, true).position.set(sx * 0.39, 0.86, 0);
    const gl = mesh(new THREE.PlaneGeometry(0.76, 0.6), M.glass, redCart, false, false);
    gl.position.set(0, 0.56, 0.24);
    box(0.3, 0.1, 0.2, M.white, redCart, true).position.set(-0.15, 0.92, 0);
    box(0.26, 0.06, 0.2, M.blue, redCart, true).position.set(0.2, 0.9, 0.02);
    box(0.6, 0.02, 0.4, M.black, redCart, false).position.y = 0.1;
    redCart.position.set(x, 0, z);
    redCart.rotation.y = ry;
    kitchenG.add(redCart);
    addCollider(x, z, 0.56, 0.9);
    mapBlock(x, z, 0.5, 0.86, '#c9302a');
  }
  redShowcase(-0.72, 3.35, 0);
  redShowcase(-11.15, 3.3, Math.PI / 2);

  // 스테인리스 조리대(3단 선반) + 그릇
  function prepTable(x, z, ry, withBowls = true) {
    const g = new THREE.Group();
    box(1.9, 0.05, 0.8, M.steel, g, true).position.y = 0.88;
    for (const xx of [-0.88, 0.88]) for (const zz of [-0.34, 0.34]) mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.86, 8), M.steelDull, g, true).position.set(xx, 0.43, zz);
    for (const y of [0.28, 0.56]) box(1.86, 0.03, 0.76, M.steel, g, false).position.y = y;
    if (withBowls) {
      for (let i = 0; i < 3; i++) mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.09, 18), M.steelDull, g, true).position.set(-0.55 + i * 0.42, 0.95, 0.05);
      mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.2, 18), M.blackGloss, g, true).position.set(0.5, 1.0, -0.1);
      mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.06, 20), M.blackGloss, g, true).position.set(-0.35, 0.61, 0.0);
      mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 20), M.steelDull, g, false).position.set(0.05, 0.6, 0.0);
      box(0.36, 0.04, 0.26, M.steelDull, g, false).position.set(-0.6, 0.61, 0.1);
      mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.17, 14, 1, true), M.white, g, false).position.set(0.72, 0.33, 0.2);
    }
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    kitchenG.add(g);
    addCollider(x, z, 1.95 * Math.abs(Math.cos(ry)) + 0.85 * Math.abs(Math.sin(ry)), 1.95 * Math.abs(Math.sin(ry)) + 0.85 * Math.abs(Math.cos(ry)));
    mapBlock(x, z, Math.abs(Math.cos(ry)) * 1.9 + Math.abs(Math.sin(ry)) * 0.8, Math.abs(Math.sin(ry)) * 1.9 + Math.abs(Math.cos(ry)) * 0.8, '#bdc2c6');
  }
  prepTable(-4.9, 6.35, 0);
  prepTable(-7.6, 6.45, 0, true);
  prepTable(-2.1, 6.3, 0, true);

  // 웨건 위 큰 스팀 솥
  {
    const steamer = new THREE.Group();
    box(0.8, 0.05, 0.7, M.steel, steamer, true).position.y = 0.56;
    for (const xx of [-0.35, 0.35]) for (const zz of [-0.3, 0.3]) mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.54, 8), M.steelDull, steamer, true).position.set(xx, 0.28, zz);
    mesh(new THREE.CylinderGeometry(0.23, 0.2, 0.34, 22), new THREE.MeshStandardMaterial({ color: 0x5c6166, metalness: 0.85, roughness: 0.42 }), steamer, true).position.y = 0.76;
    mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.06, 22), M.steelDull, steamer, true).position.y = 0.96;
    mesh(new THREE.SphereGeometry(0.035, 10, 8), M.black, steamer, false).position.y = 1.01;
    steamer.position.set(-0.95, 0, 6.8);
    kitchenG.add(steamer);
    addCollider(-0.95, 6.8, 0.85, 0.75);
    mapBlock(-0.95, 6.8, 0.8, 0.7, '#b9bdc1');
  }
  // 빨간 이동식 3단 트롤리
  {
    const trolley = new THREE.Group();
    for (const y of [0.12, 0.42, 0.72]) box(0.62, 0.02, 0.42, M.red, trolley, true).position.y = y;
    for (const xx of [-0.3, 0.3]) for (const zz of [-0.19, 0.19]) mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.82, 6), M.red, trolley, true).position.set(xx, 0.41, zz);
    for (const xx of [-0.3, 0.3]) box(0.02, 0.02, 0.4, M.red, trolley, false).position.set(xx, 0.82, 0);
    trolley.position.set(-8.85, 0, 5.65);
    kitchenG.add(trolley);
    addCollider(-8.85, 5.65, 0.5, 0.7);
    mapBlock(-8.85, 5.65, 0.42, 0.62, '#c9302a');
  }
  // 주방 바닥 대야·바구니
  {
    const basinBlue = mesh(new THREE.CylinderGeometry(0.23, 0.19, 0.18, 18), M.basinBlue, kitchenG, true);
    basinBlue.position.set(-0.55, 0.09, 7.35);
    const basinRed = mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.17, 18), M.red, kitchenG, false);
    basinRed.position.set(-0.5, 0.26, 7.35);
    const basket = mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.26, 12, 1, true), M.white, kitchenG, false);
    basket.position.set(-0.7, 0.13, 6.95);
  }
  // 전기밥솥 3대 (남서쪽 바닥)
  function riceCooker(x, z, ry) {
    const g = new THREE.Group();
    mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.28, 24), M.riceCooker, g, true).position.y = 0.14;
    mesh(new THREE.CylinderGeometry(0.175, 0.19, 0.09, 24), M.riceCooker, g, true).position.y = 0.32;
    const lidRing = mesh(new THREE.TorusGeometry(0.13, 0.012, 6, 24), M.steelDark, g, false);
    lidRing.rotation.x = Math.PI / 2;
    lidRing.position.y = 0.365;
    box(0.08, 0.04, 0.02, M.black, g, false).position.set(0.02, 0.25, 0.18);
    const handle = mesh(new THREE.TorusGeometry(0.1, 0.016, 6, 16, Math.PI), M.black, g, false);
    handle.position.set(0, 0.3, -0.02);
    handle.rotation.x = Math.PI / 2;
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    kitchenG.add(g);
    addCollider(x, z, 0.42, 0.42);
    mapBlock(x, z, 0.38, 0.38, '#3a3d41');
  }
  riceCooker(-9.25, 7.95, 0.2);
  riceCooker(-9.75, 8.1, -0.35);
  riceCooker(-10.25, 7.92, 0.5);

  /* ── 빨간 날개 대형 선풍기 ── */
  function standFan(x, z, ry, bladeMat = M.blade) {
    const g = new THREE.Group();
    mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.05, 28), M.white, g, true).position.y = 0.025;
    mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.85, 12), M.white, g, true).position.y = 0.47;
    mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.1, 14), M.white, g, false).position.y = 0.92;
    const head = new THREE.Group();
    head.position.y = 1.08;
    const motor = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.16, 18), M.white, head, true);
    motor.rotation.x = Math.PI / 2;
    motor.position.z = -0.08;
    const rotor = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const blade = new THREE.Group();
      const bg = rb(0.255, 0.011, 0.115, 0.028, 3);
      bg.translate(0.185, 0, 0);
      const b = new THREE.Mesh(bg, bladeMat);
      b.castShadow = true;
      b.rotation.x = 0.42;
      blade.add(b);
      blade.rotation.z = (i / 5) * TAU;
      rotor.add(blade);
    }
    const hubCap = mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.06, 20), M.red, rotor, false);
    hubCap.rotation.x = Math.PI / 2;
    head.add(rotor);
    const ringGeo = [];
    for (const [r, tilt] of [
      [0.34, 0],
      [0.3, 0.02],
      [0.2, 0.03],
      [0.1, 0.04],
    ]) {
      const t = new THREE.TorusGeometry(r, 0.0042, 4, 44);
      t.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, tilt));
      ringGeo.push(t);
    }
    const spokes = [];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU;
      spokes.push(tubeGeo(new THREE.Vector3(Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.05), new THREE.Vector3(Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0), 0.0026, 4));
    }
    const guardMesh = mesh(mergeAll([...ringGeo, ...spokes]), new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.85, roughness: 0.35 }), head, false);
    clickables.push({ mesh: guardMesh, type: 'fan' });
    rotor.position.z = 0.02;
    g.add(head);
    box(0.09, 0.16, 0.05, M.white, g, false).position.set(0, 0.75, 0.03);
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    kitchenG.add(g);
    fans.push({ rotor, group: g, speed: 6.2, spinning: true });
    addCollider(x, z, 0.62, 0.62);
    mapBlock(x, z, 0.55, 0.55, '#e1ded6');
  }
  standFan(-8.55, 7.55, Math.PI - 0.25);
  standFan(-11.1, 6.1, Math.PI * 0.75);
  /* ── 흰색 양방향(쌍둥이) 선풍기: 기둥 옆, 자동문 앞 ── */
  function twinFan(x, z, ry) {
    const g = new THREE.Group();
    mesh(new THREE.CylinderGeometry(0.29, 0.31, 0.05, 28), M.white, g, true).position.y = 0.025;
    mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.0, 14), M.white, g, true).position.y = 0.52;
    mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.09, 16), M.white, g, false).position.y = 1.04;
    for (const dir of [-1, 1]) {
      const head = new THREE.Group();
      head.position.set(0, 1.16, dir * 0.06);
      head.rotation.y = dir > 0 ? 0 : Math.PI;
      const motor = mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.16, 16), M.white, head, true);
      motor.rotation.x = Math.PI / 2;
      motor.position.z = -0.08;
      const rotor = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const blade = new THREE.Group();
        const bg = rb(0.2, 0.008, 0.095, 0.022, 3);
        bg.translate(0.145, 0, 0);
        const b = new THREE.Mesh(bg, M.white);
        b.castShadow = true;
        b.rotation.x = 0.4;
        blade.add(b);
        blade.rotation.z = (i / 5) * TAU;
        rotor.add(blade);
      }
      const hub = mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.05, 18), M.panelFrame, rotor, false);
      hub.rotation.x = Math.PI / 2;
      head.add(rotor);
      const rings = [];
      for (const [r, tz] of [
        [0.27, 0],
        [0.235, 0.016],
        [0.16, 0.026],
      ])
        rings.push(new THREE.TorusGeometry(r, 0.0036, 4, 40).applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, tz)));
      const spokes = [];
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU;
        spokes.push(tubeGeo(new THREE.Vector3(Math.cos(a) * 0.04, Math.sin(a) * 0.04, 0.04), new THREE.Vector3(Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0), 0.0022, 4));
      }
      const guard = mesh(mergeAll([...rings, ...spokes]), M.alu, head, false);
      clickables.push({ mesh: guard, type: 'fan' });
      rotor.position.z = 0.012;
      g.add(head);
      fans.push({ rotor, group: g, speed: 5.4, spinning: true });
    }
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    detailG.add(g);
    addCollider(x, z, 0.62, 0.62);
    mapBlock(x, z, 0.55, 0.55, '#f2f1ee');
  }
  twinFan(-0.55, -3.95, Math.PI / 2);

  /* ── 벽 디테일: 화재경보기·스위치·게시물 ── */
  function fireAlarm(x, y, z, ry) {
    const g = new THREE.Group();
    box(0.16, 0.24, 0.09, M.red, g, true);
    const lens = box(0.09, 0.05, 0.02, M.white, g, false);
    lens.position.set(0, 0.06, 0.05);
    g.position.set(x, y, z);
    g.rotation.y = ry;
    detailG.add(g);
  }
  fireAlarm(-0.9, 2.6, NZ + 0.16, 0);
  fireAlarm(-11.66, 2.72, 1.2, Math.PI / 2);
  fireAlarm(-6.9, 2.7, 8.26, Math.PI);
  function switchPlate(x, y, z, ry, w = 0.09, h = 0.13) {
    const p = box(w, h, 0.012, M.white, detailG, false);
    p.position.set(x, y, z);
    p.rotation.y = ry;
  }
  switchPlate(-9.1, 1.35, NZ + 0.16, 0, 0.16, 0.22);
  switchPlate(-11.66, 1.3, -2.4, Math.PI / 2, 0.1, 0.16);
  switchPlate(-0.14, 1.3, -3.1, -Math.PI / 2, 0.12, 0.18);
  const posterA = mesh(new THREE.PlaneGeometry(0.42, 0.56), M.poster, detailG, false, false);
  posterA.position.set(-8.4, 1.7, NZ + 0.16);
  const posterB = mesh(new THREE.PlaneGeometry(0.36, 0.48), M.poster, detailG, false, false);
  posterB.position.set(-11.66, 1.85, 2.6);
  posterB.rotation.y = Math.PI / 2;

  /* ══════════════════ 실외: 빨간 지붕 마을 ══════════════════ */
  const ext = exteriorG;
  const groundMat = new THREE.MeshStandardMaterial({ map: tex.ground.map, color: 0xa9b09c, roughness: 1 });
  const groundExt = mesh(new THREE.PlaneGeometry(260, 260), groundMat, ext, false, true);
  groundExt.rotation.x = -Math.PI / 2;
  groundExt.position.set(0, -0.08, 30);
  const padMat = new THREE.MeshStandardMaterial({ color: 0x9c9c98, roughness: 1 });
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x6e7174, roughness: 1 });
  function pad(w, d, x, z) {
    const p = mesh(new THREE.PlaneGeometry(w, d), padMat, ext, false, true);
    p.rotation.x = -Math.PI / 2;
    p.position.set(x, -0.02, z);
  }
  function road(w, d, x, z) {
    const r = mesh(new THREE.PlaneGeometry(w, d), roadMat, ext, false, true);
    r.rotation.x = -Math.PI / 2;
    r.position.set(x, -0.03, z);
  }
  pad(90, 6.5, 0, 12.8);
  pad(6.5, 40, -13.4, 0);
  pad(30, 6, 10, -14.5);
  road(160, 7, 0, 24);
  road(7, 60, -20.5, 0);
  const laneMat = new THREE.MeshStandardMaterial({ color: 0xd6d2c4, roughness: 0.95 });
  for (let i = -6; i <= 6; i++) {
    const l = mesh(new THREE.PlaneGeometry(3, 0.14), laneMat, ext, false, false);
    l.rotation.x = -Math.PI / 2;
    l.position.set(i * 9, -0.02, 24);
  }

  const roofMat = new THREE.MeshStandardMaterial({ map: tex.roof.map, roughness: 0.74, metalness: 0.02, emissive: 0x391410, emissiveIntensity: 0.35 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd1, roughness: 0.93, emissive: 0x3a3730, emissiveIntensity: 0.18 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xefeae0, roughness: 0.9 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x3a4650, roughness: 0.16, metalness: 0.55, envMapIntensity: 1.3 });
  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x8e3025, roughness: 0.7 });
  function house(x, z, w, d, h, ry = 0) {
    const g = new THREE.Group();
    mesh(new THREE.BoxGeometry(w, h, d), wallMat, g, true, true).position.y = h / 2;
    const rh = Math.min(1.35, w * 0.26);
    const half = w / 2 + 0.34;
    const slope = Math.hypot(half, rh);
    const ang = Math.atan2(rh, half);
    for (const sgn of [-1, 1]) {
      const slab = mesh(new THREE.BoxGeometry(slope, 0.12, d + 0.85), roofMat, g, true, true);
      slab.position.set((sgn * half) / 2, h + rh / 2, 0);
      slab.rotation.z = -sgn * ang;
      const eave = mesh(new THREE.BoxGeometry(0.16, 0.16, d + 0.9), ridgeMat, g, false, false);
      eave.position.set(sgn * half, h - 0.02, 0);
    }
    const ridge = mesh(new THREE.CylinderGeometry(0.09, 0.09, d + 0.95, 8), ridgeMat, g, false, true);
    ridge.rotation.x = Math.PI / 2;
    ridge.position.set(0, h + rh, 0);
    for (let i = 0; i < 3; i++) {
      const wx = -w / 3 + i * (w / 3);
      box(0.8, 0.9, 0.06, trimMat, g, false).position.set(wx, h * 0.62, d / 2 + 0.03);
      mesh(new THREE.PlaneGeometry(0.66, 0.76), winMat, g, false, false).position.set(wx, h * 0.62, d / 2 + 0.07);
      box(0.03, 0.76, 0.02, trimMat, g, false).position.set(wx, h * 0.62, d / 2 + 0.08);
    }
    box(0.86, 1.9, 0.07, new THREE.MeshStandardMaterial({ color: 0x4b3c31, roughness: 0.82 }), g, false).position.set(w / 4, 0.95, d / 2 + 0.05);
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    ext.add(g);
  }
  /* 남쪽(주방 창밖) */
  house(-10, 22, 6.5, 5.5, 2.4, 0.04);
  house(-1, 24.5, 7.5, 6, 2.2, -0.03);
  house(8, 21.5, 6, 5, 2.5, 0.07);
  house(17.5, 23, 7, 5.5, 2.5, 0.09);
  house(-19, 24, 7, 6, 2.6, -0.06);
  house(-3, 32, 8, 7, 2.9, 0.02);
  house(-14, 34, 7, 6, 2.8, 0.03);
  house(13, 33, 8, 6.5, 3.0, -0.04);
  house(24, 34, 7, 6, 2.9, 0.05);
  /* 서쪽(긴 블라인드 창밖 — 빨간 지붕 집들) */
  house(-18.5, -4, 7, 5.5, 2.9, Math.PI / 2);
  house(-18.5, 4.5, 6.5, 5, 2.7, Math.PI / 2);
  house(-18.5, 12.5, 7, 6, 2.9, Math.PI / 2);
  house(-27, -1, 8, 6, 3.1, Math.PI / 2);
  house(-27, 9, 7, 5.5, 2.9, Math.PI / 2);
  /* 북쪽(계단실 창밖) */
  house(-6, -25, 7, 5.5, 2.4, 0.02);
  house(2.5, -26.5, 6.5, 5, 2.2, -0.03);
  house(-15, -24, 6, 5.5, 2.5, 0.05);
  house(11, -25, 6, 5, 2.3, -0.02);
  /* 동쪽(복도·계단실 동쪽) */
  house(14.5, -2, 7, 5.5, 2.4, -Math.PI / 2);
  house(15, 6.5, 6.5, 5.2, 2.5, -Math.PI / 2);
  house(15.5, 14.5, 7, 5.5, 2.6, -Math.PI / 2);
  /* 낮은 담장 */
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0xc9c3b6, roughness: 0.95 });
  box(64, 0.55, 0.22, fenceMat, ext, true, false).position.set(0, 0.28, 16.2);
  box(64, 0.09, 0.34, trimMat, ext, false).position.set(0, 0.58, 16.2);
  box(0.22, 0.55, 40, fenceMat, ext, true, false).position.set(-13.8, 0.28, 0);
  box(0.34, 0.09, 40, trimMat, ext, false).position.set(-13.8, 0.58, 0);

  const treeMat = new THREE.MeshStandardMaterial({ color: 0x4f6d46, roughness: 1 });
  const treeMat2 = new THREE.MeshStandardMaterial({ color: 0x5d7d4f, roughness: 1 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x584431, roughness: 1 });
  function tree(x, z, s = 1) {
    const g = new THREE.Group();
    mesh(new THREE.CylinderGeometry(0.12 * s, 0.19 * s, 1.9 * s, 7), trunkMat, g, true).position.y = 0.95 * s;
    const cl = [
      [0, 2.15, 0, 1.12],
      [0.5, 2.55, 0.18, 0.8],
      [-0.45, 2.45, -0.12, 0.78],
      [0.04, 3.05, -0.06, 0.62],
    ];
    cl.forEach(([dx, dy, dz, r], i) => {
      const f = mesh(new THREE.SphereGeometry(r * s, 10, 8), i % 2 ? treeMat2 : treeMat, g, true);
      f.position.set(dx * s, dy * s, dz * s);
      f.scale.y = 0.88;
    });
    g.position.set(x, 0, z);
    ext.add(g);
  }
  tree(-14.5, 13.4, 0.95);
  tree(22, 13.8, 1.1);
  tree(-4.5, 14.3, 0.8);
  tree(12.5, 13.6, 0.85);
  tree(30, 19, 1.2);
  tree(-25, 21, 1.1);
  tree(-14.3, -6.5, 1.0);
  tree(-14.3, 6.5, 0.9);
  tree(-6.5, -27.5, 0.8);
  tree(4.5, -28.5, 0.75);
  tree(-13, -26.5, 0.85);
  tree(9.5, -8.5, 0.9);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x8d8a83, roughness: 0.95 });
  mesh(new THREE.CylinderGeometry(0.1, 0.14, 8, 8), poleMat, ext, true).position.set(-7, 4, 18.4);
  box(1.5, 0.1, 0.1, poleMat, ext, false).position.set(-7, 7.2, 18.4);
  const wireMat = new THREE.LineBasicMaterial({ color: 0x2b2b2b, transparent: true, opacity: 0.55 });
  for (let k = 0; k < 3; k++) {
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const x = -7 + (i / 14) * 24;
      pts.push(new THREE.Vector3(x, 7.05 - k * 0.22 - Math.sin((i / 14) * Math.PI) * 0.55, 18.4 + k * 0.1));
    }
    ext.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
  }
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x6e7d68, roughness: 1 });
  for (let i = 0; i < 6; i++) {
    const h = mesh(new THREE.SphereGeometry(34 + i * 7, 14, 9), hillMat, ext, false, true);
    h.scale.y = 0.2;
    h.position.set(-70 + i * 30, -2, 90 + (i % 2) * 22);
  }
  for (let i = 0; i < 3; i++) {
    const h = mesh(new THREE.SphereGeometry(40 + i * 9, 14, 9), hillMat, ext, false, true);
    h.scale.y = 0.18;
    h.position.set(-90, -2, -30 + i * 40);
  }
  ext.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = true;
    }
  });

  /* ══════════════════ 조명 ══════════════════ */
  const hemi = new THREE.HemisphereLight(0xeaf2fa, 0x8f887c, 1.05);
  scene.add(hemi);
  api.hemi = hemi;

  const sun = new THREE.DirectionalLight(0xfff0d4, 4.6);
  sun.position.set(-16, 32, 18);
  sun.target.position.set(-4, 0, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -30;
  sun.shadow.camera.right = 30;
  sun.shadow.camera.top = 24;
  sun.shadow.camera.bottom = -24;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.028;
  sun.shadow.radius = 2.2;
  scene.add(sun);
  scene.add(sun.target);
  api.sun = sun;

  RectAreaLightUniformsLib.init();
  const westLight = new THREE.RectAreaLight(0xfff1da, 3.6, 15.2, 1.75);
  westLight.position.set(-11.5, 1.8, 0.5);
  westLight.lookAt(0, 1.6, 0.5);
  scene.add(westLight);
  const hallLight = new THREE.RectAreaLight(0xfff3e6, 2.2, 9.5, 8.0);
  hallLight.position.set(-5.8, ROOM.h - 0.08, 1.2);
  hallLight.lookAt(-5.8, 0, 1.2);
  scene.add(hallLight);
  const southLight = new THREE.RectAreaLight(0xedf4ff, 1.3, 2.4, 1.5);
  southLight.position.set(-6.4, 1.9, 8.2);
  southLight.lookAt(-6.4, 1.4, 4);
  scene.add(southLight);
  api.areaLights = [westLight, hallLight, southLight];

  const amb = new THREE.AmbientLight(0xdfe8f0, 0.18);
  scene.add(amb);
  api.amb = amb;

  const skyFill = new THREE.DirectionalLight(0xdfeaf6, 1.35);
  skyFill.position.set(-6, 8, -22);
  skyFill.target.position.set(0, 1, 16);
  scene.add(skyFill);
  scene.add(skyFill.target);

  const points = [];
  const lightSpots = [
    [-8.8, -4.9],
    [-3.2, -4.9],
    [-8.8, -0.4],
    [-3.2, -0.4],
    [-8.8, 3.6],
    [-3.2, 3.6],
    [-8.8, 7.0],
    [-3.2, 7.0],
  ];
  let pi = 0;
  for (const [x, z] of lightSpots) {
    // 렌더 부담을 줄이려 고르게 6개만
    pi++;
    if (pi === 2 || pi === 7) continue;
    const p = new THREE.PointLight(0xffeeda, 3.1, 20, 2);
    p.position.set(x, ROOM.h - 0.52, z);
    scene.add(p);
    points.push(p);
  }
  api.lights.points = points;

  // 복도 · 계단실은 천장이 낮고 유리벽 그늘에 들어 별도 보광을 둔다 (main의 낮/저녁 조명 토글과 무관하게 켜 둔다)
  for (const [x, y, z, it, ds] of [
    [1.15, CORR.h - 0.5, -3.6, 8.5, 14],
    [1.15, CORR.h - 0.5, 1.6, 9.0, 14],
    [1.15, CORR.h - 0.5, 6.0, 8.0, 13],
    [1.7, STAIR.h - 0.9, -9.1, 5.8, 12],
  ]) {
    const p = new THREE.PointLight(0xfff2e2, it, ds, 2);
    p.position.set(x, y, z);
    scene.add(p);
  }

  const topLight = new THREE.DirectionalLight(0xfff6ea, 0);
  topLight.position.set(2, 26, 4);
  topLight.target.position.set(0, 0, 0);
  scene.add(topLight);
  scene.add(topLight.target);
  api.topLight = topLight;
  api.lights.ambientDay = 3.2;

  function skyTexture(evening) {
    const W = 1024,
      H = 512;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, H * 0.62);
    if (evening) {
      grd.addColorStop(0, '#1b2444');
      grd.addColorStop(0.45, '#6b5b7d');
      grd.addColorStop(0.78, '#e08b4e');
      grd.addColorStop(1, '#f6c98a');
    } else {
      grd.addColorStop(0, '#6ea6d8');
      grd.addColorStop(0.42, '#a9cbe9');
      grd.addColorStop(0.78, '#dbe9f2');
      grd.addColorStop(1, '#f2f5f4');
    }
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H * 0.66);
    g.fillStyle = evening ? '#3c4048' : '#c9d2cd';
    g.fillRect(0, H * 0.62, W, H * 0.38);
    const sx = W * 0.72,
      sy = H * 0.36;
    const glow = g.createRadialGradient(sx, sy, 0, sx, sy, 180);
    glow.addColorStop(0, evening ? 'rgba(255,214,150,0.95)' : 'rgba(255,255,240,0.9)');
    glow.addColorStop(0.25, evening ? 'rgba(255,180,110,0.4)' : 'rgba(255,250,225,0.35)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 14; i++) {
      const cx2 = Math.random() * W,
        cy = H * (0.1 + Math.random() * 0.3);
      const rw = 60 + Math.random() * 140;
      const cl = g.createRadialGradient(cx2, cy, 0, cx2, cy, rw);
      cl.addColorStop(0, evening ? 'rgba(255,205,170,0.22)' : 'rgba(255,255,255,0.5)');
      cl.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = cl;
      g.beginPath();
      g.ellipse(cx2, cy, rw, rw * 0.35, 0, 0, TAU);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.mapping = THREE.EquirectangularReflectionMapping;
    return t;
  }
  api.sky.day = skyTexture(false);
  api.sky.evening = skyTexture(true);
  scene.background = api.sky.day;
  scene.fog = new THREE.Fog(0xdce6ec, 60, 190);

  /* ── 접지 그림자 ── */
  const blobGeos = [];
  function blob(x, z, w, d) {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(x, 0.014, z);
    blobGeos.push(g);
  }
  for (const t of tableList) blob(t.x, t.z, 1.25, 2.1);
  blob((CB.x1 + CB.x2) / 2, CB.z, cbLen + 0.4, 1.1);
  blob(-6.4, -4.9, 1.9, 1.9);
  blob(-4.15, -4.35, 1.9, 1.9);
  blob(-10.0, -6.2, 1.05, 1.05);
  blob(-9.9, -3.5, 1.05, 1.05);
  blob(-7.6, -2.3, 1.05, 1.05);
  blob(-0.42, -6.45, 1.2, 2.8);
  blob(-1.22, -6.45, 0.8, 1.2);
  blob(-4.9, 6.35, 2.1, 1.0);
  blob(-7.6, 6.45, 2.1, 1.0);
  blob(-2.1, 6.3, 2.1, 1.0);
  blob(-6.38, 7.98, 1.95, 1.1);
  blob(-0.95, 8.0, 1.7, 0.9);
  blob(-2.5, 8.0, 1.7, 0.9);
  blob(-3.92, 7.95, 2.4, 1.0);
  blob(-0.02, 1.0, 0.9, 1.4);
  blob(-8.55, 7.55, 0.7, 0.7);
  blob(-11.1, 6.1, 0.7, 0.7);
  blob(-0.55, -3.95, 0.7, 0.7);
  const blobMesh = new THREE.Mesh(
    mergeAll(blobGeos),
    new THREE.MeshBasicMaterial({ map: tex.blob, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false })
  );
  blobMesh.renderOrder = 2;
  world.add(blobMesh);

  /* ── 스팟(이동 지점): walk = [x, z, yaw, pitch] / orbit = [target, dist, azim, polar] ── */
  api.spots = {
    all: { walk: [-5.8, 5.0, 0.02, -0.02], orbit: [[-5.6, 0.4, -0.2], 26, 0.12, 0.72] },
    cafe: { walk: [-5.4, -1.5, 0.0, -0.03], orbit: [[-5.4, 1.1, -4.9], 11, 0.3, 0.9] },
    dining: { walk: [-8.62, 5.0, 0.06, -0.02], orbit: [[-6.0, 0.9, 1.8], 15, -0.1, 0.95] },
    kitchen: { walk: [-4.8, 4.95, Math.PI, -0.03], orbit: [[-4.8, 1.0, 6.8], 9, 3.1, 1.0] },
    door: { walk: [-2.4, -2.0, -Math.PI / 2, -0.01], orbit: [[0.2, 1.4, -2.0], 7, -1.45, 1.05] },
    corridor: { walk: [1.15, 1.2, 0.0, -0.02], orbit: [[1.15, 1.2, -2.0], 9, 0.12, 1.02] },
    stairs: { walk: [1.15, -8.05, 0.3, -0.03], orbit: [[1.6, 1.0, -8.8], 9, 0.25, 1.02] },
  };

  api.materials = M;
  api.map.room = {
    minX: -11.8,
    maxX: 3.6,
    minZ: -10.9,
    maxZ: 8.4,
    poly: ROOM.poly,
    glassX: GX,
    corr: { ...CORR },
    stair: { ...STAIR },
    windows: {
      west: [-11.8, -7.4, -11.8, 8.4],
      south: [
        [-7.9, 8.4, -7.34, 8.4],
        [-5.48, 8.4, -4.92, 8.4],
      ],
    },
    glass: [
      [GX, -7.4, GX, 8.4],
    ],
  };
  api.map.zones.push({ kind: 'corridor', x1: CORR.x1, x2: CORR.x2, z1: CORR.z1, z2: CORR.z2 });
  api.map.zones.push({ kind: 'stair', x1: STAIR.x1, x2: STAIR.x2, z1: STAIR.z1, z2: STAIR.z2 });
  return api;
}
