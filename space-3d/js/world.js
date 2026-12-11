/* 친교실 3D — 실제 평면도(ㄴ자)를 옮긴 공간 모델. 사람은 넣지 않는다.
   좌표: x = 동쪽(+), z = 남쪽(+). 위(북쪽)가 카페, 오른쪽 아래가 주방.
   평면: 세로획(카페 → 식당 홀) + 아래에서 동쪽으로 꺾이는 가로획(주방) = ㄴ자.
   오른쪽 위(북동)는 계단·엘베·화장실 코어라서 비어 있는 ㄴ자 홈이 된다. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

export const ROOM = {
  minX: -13,
  maxX: 13,
  minZ: -9,
  maxZ: 9,
  h: 3.32,
  hallX: 0.6, // 홀(세로획) 동쪽 끝 = 코어 서쪽 면(유리 중문 벽)
  coreZ: 2.0, // 코어 남쪽 면 = 주방(가로획) 북쪽 벽
  cafeZ: -3.1, // 카페 카펫 남쪽 경계
  kitchenX: 3.2, // 주방 설비가 시작되는 x
};
/* ㄴ자 평면 외곽 (시계방향) */
ROOM.poly = [
  [-13, -9],
  [0.6, -9],
  [0.6, 2.0],
  [13, 2.0],
  [13, 9],
  [-13, 9],
];
ROOM.inside = (x, z, m = 0) => {
  const a = x >= -13 + m && x <= 0.6 && z >= -9 + m && z <= 9 - m;
  const b = x >= 0.6 && x <= 13 - m && z >= 2.0 + m && z <= 9 - m;
  return a || b;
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
  const coreG = new THREE.Group();
  world.add(shell, ceilingG, kitchenG, cafeG, diningG, detailG, exteriorG, coreG);
  api.groups = { shell, ceilingG, kitchenG, cafeG, diningG, detailG, exteriorG, coreG };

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

  /* ══════════════════ 바닥 · 천장 ══════════════════ */
  // 평면(ㄴ자)을 두 사각형으로 나눠 깐다: 세로획(카페·식당) + 가로획(주방)
  function cloneTex(t, rx, rz) {
    const c = t.clone();
    c.needsUpdate = true;
    c.repeat.set(rx, rz);
    c.wrapS = c.wrapT = THREE.RepeatWrapping;
    return c;
  }
  const RECTS = [
    { x1: -13, x2: 0.6, z1: -9, z2: 9 },
    { x1: 0.6, x2: 13, z1: 2.0, z2: 9 },
  ];
  function aoTexture(w, h) {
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
  }
  for (const r of RECTS) {
    const w = r.x2 - r.x1;
    const d = r.z2 - r.z1;
    const cx = (r.x1 + r.x2) / 2;
    const cz = (r.z1 + r.z2) / 2;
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
    const t = new THREE.PlaneGeometry(w, d);
    const ao = new THREE.Mesh(
      t,
      new THREE.MeshBasicMaterial({ map: aoTexture(w, d), blending: THREE.MultiplyBlending, transparent: true, depthWrite: false, toneMapped: false })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.set(cx, 0.004, cz);
    ao.renderOrder = 1;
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

  // LED 패널 (천장 격자)
  const panelGeos = [];
  const frameGeos = [];
  function panelAt(x, z) {
    const f = new THREE.BoxGeometry(1.24, 0.03, 0.64);
    f.translate(x, ROOM.h - 0.018, z);
    frameGeos.push(f);
    const p = new THREE.BoxGeometry(1.14, 0.022, 0.54);
    p.translate(x, ROOM.h - 0.032, z);
    panelGeos.push(p);
  }
  for (const x of [-10.9, -7.3, -3.7]) for (const z of [-6.7, -3.1, 0.5, 4.1, 7.7]) panelAt(x, z);
  for (const x of [3.0, 6.6, 10.2]) for (const z of [4.2, 7.4]) panelAt(x, z);
  mesh(mergeAll(frameGeos), M.panelFrame, ceilingG, false, false);
  api.panelMat = M.panel;
  mesh(mergeAll(panelGeos), M.panel, ceilingG, false, false);

  // 천장 스프링클러
  const dots = [];
  for (const x of [-11.6, -8.0, -4.4, -0.8]) for (const z of [-8.2, -4.6, -1.0, 2.6, 6.2]) {
    const g = new THREE.CylinderGeometry(0.028, 0.028, 0.018, 8);
    g.translate(x, ROOM.h - 0.012, z);
    dots.push(g);
  }
  for (const x of [3.4, 7.0, 10.6]) for (const z of [4.0, 7.6]) {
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
        const f1 = box(w, 0.05, 0.07, M.alu, shell, false);
        f1.position.set(c, top + 0.02, fixed + out * 0.03);
        const f2 = box(w, 0.06, 0.09, M.alu, shell, false);
        f2.position.set(c, sill - 0.03, fixed + out * 0.03);
        const drop = blinds[i] || 0;
        if (drop > 0) {
          const bh = Math.max(0.3, Math.min(drop, top - sill));
          const bl = mesh(new THREE.PlaneGeometry(w - 0.02, bh), M.blind, shell, false, true);
          bl.position.set(c, top - bh / 2, fixed - out * 0.1);
          const rb2 = box(w, 0.09, 0.13, M.wallPlain, shell, true);
          rb2.position.set(c, top + 0.03, fixed - out * 0.11);
          const rail = box(w - 0.04, 0.028, 0.05, M.panelFrame, shell, false);
          rail.position.set(c, top - bh, fixed - out * 0.095);
        }
      } else {
        const gl = mesh(new THREE.PlaneGeometry(w, top - sill), M.glass, shell, false, false);
        gl.position.set(fixed + out * 0.02, midY, c);
        gl.rotation.y = out * Math.PI / 2;
        const f1 = box(0.07, 0.05, w, M.alu, shell, false);
        f1.position.set(fixed + out * 0.03, top + 0.02, c);
        const f2 = box(0.09, 0.06, w, M.alu, shell, false);
        f2.position.set(fixed + out * 0.03, sill - 0.03, c);
        const drop = blinds[i] || 0;
        if (drop > 0) {
          const bh = Math.max(0.3, Math.min(drop, top - sill));
          const bl = mesh(new THREE.PlaneGeometry(w - 0.02, bh), M.blind, shell, false, true);
          bl.rotation.y = out * Math.PI / 2;
          bl.position.set(fixed - out * 0.1, top - bh / 2, c);
          const rb2 = box(0.13, 0.09, w, M.wallPlain, shell, true);
          rb2.position.set(fixed - out * 0.11, top + 0.03, c);
          const rail = box(0.05, 0.028, w - 0.04, M.panelFrame, shell, false);
          rail.position.set(fixed - out * 0.095, top - bh, c);
        }
      }
    }
  }

  /* ── 북쪽 벽 (z=-9): 카페 뒷벽 + 검은 문 ── */
  const NZ = -9;
  hWall(-13, -9.9, NZ, 0, ROOM.h);
  hWall(-2.1, 0.6, NZ, 0, ROOM.h);
  windowBand('x', -9.9, -2.1, NZ, { sill: 1.05, top: 2.55, bay: 2.6, out: -1, blinds: [0, 0.35, 0] });
  // 검은 문 (카운터 왼쪽)
  const bdGroup = new THREE.Group();
  const bdFrame = box(1.16, 2.3, 0.1, M.steelDull, bdGroup, true);
  bdFrame.position.set(0, 1.15, 0);
  const bdLeaf = box(0.94, 2.12, 0.05, new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.58, metalness: 0.18 }), bdGroup, true);
  bdLeaf.position.set(0, 1.06, 0.03);
  const bdHandle = box(0.04, 0.16, 0.04, M.steel, bdGroup, false);
  bdHandle.position.set(0.36, 1.05, 0.08);
  const bdSign = mesh(new THREE.PlaneGeometry(0.42, 0.14), M.exit, bdGroup, false, false);
  bdSign.position.set(0, 2.5, 0.09);
  bdGroup.position.set(-11.5, 0, NZ + 0.16);
  cafeG.add(bdGroup);

  /* ── 서쪽 벽 (x=-13): 긴 창가 + 롤블라인드 ── */
  vWall(-9, -8.6, -13, 0, ROOM.h);
  vWall(8.6, 9, -13, 0, ROOM.h);
  windowBand('z', -8.6, 8.6, -13, { sill: 0.95, top: 2.55, bay: 2.9, out: -1, blinds: [1.1, 0.5, 1.5, 0.7, 1.2, 0.45] });

  /* ── 남쪽 벽 (z=9): 홀 창가 + 노을 벽그림 / 주방 블라인드 창 ── */
  hWall(-13, -12.6, 9, 0, ROOM.h);
  hWall(0.2, 2.6, 9, 0, ROOM.h);
  hWall(11.4, 13, 9, 0, ROOM.h);
  windowBand('x', -12.6, 0.2, 9, { sill: 0.95, top: 2.55, bay: 3.2, out: 1, blinds: [1.4, 0.6, 1.5, 0.5] });
  windowBand('x', 2.6, 11.4, 9, { sill: 0.95, top: 2.6, bay: 3.0, out: 1, blinds: [1.65, 1.65, 1.65] });
  // 노을 벽그림(홀 남쪽 벽 가운데, 사진 1052)
  const muralFrame = box(2.5, 1.5, 0.05, M.black, detailG, false);
  muralFrame.position.set(-4.6, 1.95, 9 - 0.16);
  const mural = mesh(new THREE.PlaneGeometry(2.34, 1.34), M.sunset, detailG, false, false);
  mural.position.set(-4.6, 1.95, 9 - 0.185);
  mural.rotation.y = Math.PI;

  /* ── 주방 동쪽 벽 (x=13) ── */
  vWall(2.0, 3.0, 13, 0, ROOM.h);
  vWall(5.4, 9, 13, 0, ROOM.h);
  windowBand('z', 3.0, 5.4, 13, { sill: 0.95, top: 2.55, bay: 2.4, out: 1, blinds: [0.85] });

  /* ── 코어 (계단·엘베·화장실) 박스: 내부는 만들지 않고 외벽·전실만 ── */
  const CX = 0.6; // 코어 서쪽 면(유리 중문 벽)
  // 카페 북동쪽은 액자를 거는 솔리드 벽
  vWall(-9, -6.4, CX, 0, ROOM.h, M.wall);
  const CZ = 2.0; // 코어 남쪽 면(주방 북쪽 벽)
  // 코어 바닥(대리석) + 천장
  const coreFloor = mesh(new THREE.PlaneGeometry(12.3, 10.9), M.wallPlain, coreG, false, true);
  coreFloor.rotation.x = -Math.PI / 2;
  coreFloor.position.set((0.7 + 13) / 2, 0.012, (-9 + 1.95) / 2);
  const marbleMat = new THREE.MeshStandardMaterial({ map: tex.marble.map, roughness: 0.34, metalness: 0.04, envMapIntensity: 0.8 });
  const lobbyFloor = mesh(new THREE.PlaneGeometry(3.4, 10.9), marbleMat, coreG, false, true);
  lobbyFloor.rotation.x = -Math.PI / 2;
  lobbyFloor.position.set(2.4, 0.014, -3.55);
  // 코어 벽 (북·동·남) — 남쪽 면은 주방 북벽과 같다
  const coreWallN = hWall(0.7, 13, NZ, 0, 3.55, M.wallPlain);
  coreWallN.castShadow = false;
  const coreWallE = vWall(-9, 2.0, 13, 0, 3.55, M.wallPlain);
  coreWallE.castShadow = false;
  hWall(0.7, 13, CZ, 0, ROOM.h, M.wall);
  // 코어 지붕
  const roofGray = new THREE.MeshStandardMaterial({ color: 0xd7d3cb, roughness: 0.98, metalness: 0.02 });
  const coreRoof = box(12.6, 0.22, 11.2, roofGray, coreG, true);
  coreRoof.position.set(6.85, 3.55, -3.5);
  coreRoof.castShadow = false;
  const parapet = box(12.7, 0.12, 11.3, M.steelDark, coreG, false);
  // 옥상 설비(실외기·물탱크)
  const rtMat = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.9, metalness: 0.1 });
  for (const [x, z, w, d, h] of [
    [4.2, -6.2, 2.0, 1.6, 0.9],
    [7.4, -5.4, 1.6, 1.2, 0.7],
    [10.6, -1.2, 2.2, 2.2, 1.5],
  ]) {
    const b = box(w, h, d, rtMat, coreG, true);
    b.position.set(x, 3.66 + h / 2, z);
    b.castShadow = false;
    const cap = box(w + 0.08, 0.06, d + 0.08, M.steelDark, coreG, false);
    cap.position.set(x, 3.66 + h + 0.03, z);
  }
  parapet.position.set(6.85, 3.7, -3.5);
  parapet.castShadow = false;
  // 전실(중문 너머) 조명
  for (const z of [-6.4, -4.4, 0.2]) {
    const pl = new THREE.PointLight(0xffeacc, 1.1, 6, 2);
    pl.position.set(1.9, 2.5, z);
    coreG.add(pl);
  }
  const vestLight = box(0.7, 0.02, 0.14, M.panel, coreG, false);
  vestLight.position.set(1.9, 2.72, -3.2);
  const vestCeil = mesh(new THREE.PlaneGeometry(3.2, 10.8), M.ceiling, coreG, false, true);
  vestCeil.rotation.x = Math.PI / 2;
  vestCeil.position.set(2.3, 2.8, -3.55);
  const vestCeilSide = box(0.06, 0.5, 10.8, M.wallPlain, coreG, false);
  vestCeilSide.position.set(3.9, 2.56, -3.55);

  /* 벽 걸레받이 */
  const sk = (x, z, w, d) => {
    const b = box(w, 0.1, d, M.base, shell, false);
    b.position.set(x, 0.05, z);
  };
  sk(-6.2, -8.86, 13.6, 0.03);
  sk(-12.86, 0, 0.03, 18);
  sk(0, 8.86, 26, 0.03);
  sk(12.86, 5.5, 0.03, 7);
  sk(6.8, 2.14, 12.4, 0.03);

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
  fireAlarm(-1.2, 2.7, NZ + 0.3, 0);
  fireAlarm(-12.4, 2.7, 3.4, Math.PI / 2);
  fireAlarm(3.2, 2.7, CZ + 0.3, 0);
  function switchPlate(x, y, z, ry, w = 0.09, h = 0.13) {
    const p = box(w, h, 0.012, M.white, detailG, false);
    p.position.set(x, y, z);
    p.rotation.y = ry;
  }
  switchPlate(-10.9, 1.35, NZ + 0.16, 0, 0.16, 0.22);
  switchPlate(-12.98, 1.3, -1.4, Math.PI / 2, 0.1, 0.16);
  switchPlate(2.6, 1.3, 8.83, Math.PI, 0.16, 0.22);

  const posterA = mesh(new THREE.PlaneGeometry(0.42, 0.56), M.poster, detailG, false, false);
  posterA.position.set(-4.0, 1.7, NZ + 0.16);
  const posterB = mesh(new THREE.PlaneGeometry(0.36, 0.48), M.poster, detailG, false, false);
  posterB.position.set(-12.97, 1.85, 4.6);
  posterB.rotation.y = Math.PI / 2;

  /* ══════════════════ 기둥 · 에어컨 ══════════════════ */
  function column(x, z) {
    const g = new THREE.Group();
    const w = 0.6;
    box(w, ROOM.h, w, M.wallPlain, g, true).position.set(0, ROOM.h / 2, 0);
    box(w + 0.04, 0.09, w + 0.04, M.base, g, false).position.set(0, 0.045, 0);
    g.position.set(x, 0, z);
    shell.add(g);
    addCollider(x, z, w + 0.1, w + 0.1);
    mapBlock(x, z, w, w, '#dfdcd4');
    return g;
  }
  const colDoor = column(0.6, -2.3); // 중문 사이 기둥
  column(0.6, 5.8); // 홀 ↔ 주방 경계 기둥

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
  aircon(-12.4, -8.15, Math.PI / 2); // 카페 창가 모서리(사진 1072)
  aircon(-12.45, 1.4, Math.PI / 2); // 홀 왼쪽 에어컨(평면도)

  /* ══════════════════ 카페 존 ══════════════════ */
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

  // 카펫 (카페 바닥, 청회색)
  const carpetMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.carpet.map, 13.6 / 0.98, 5.9 / 0.97),
    roughness: 0.98,
    metalness: 0,
    envMapIntensity: 0.25,
  });
  const carpet = mesh(new THREE.PlaneGeometry(13.6, 5.9), carpetMat, cafeG, false, true);
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(-6.2, 0.007, -6.05);
  carpet.renderOrder = 1;
  api.map.zones.push({ kind: 'cafe', x1: -13, x2: 0.6, z1: -9, z2: -3.1 });

  /* ── 바 카운터 (북쪽 벽, 우드 슬랫 + 검은 상판) ── */
  const CB = { x1: -9.4, x2: -2.6, z: -8.45, depth: 0.94 };
  const cbLen = CB.x2 - CB.x1;
  const counter = new THREE.Group();
  box(cbLen, 0.86, CB.depth, M.black, counter, true).position.set(0, 0.43, 0);
  mesh(rb(cbLen + 0.14, 0.06, CB.depth + 0.2, 0.02, 3), cafeMat.darkTop, counter, true).position.set(0, 0.89, 0);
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
  addCollider((CB.x1 + CB.x2) / 2, CB.z, cbLen + 0.3, CB.depth + 0.25);
  mapBlock((CB.x1 + CB.x2) / 2, CB.z, cbLen, CB.depth, '#8a6a44');

  /* ── 카운터 위 장비 ── */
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
  esp.position.set(-6.2, 0.92, CB.z + 0.02);
  cafeG.add(esp);

  const gr = new THREE.Group();
  mesh(rb(0.24, 0.32, 0.26, 0.02, 3), M.black, gr, true).position.y = 0.16;
  box(0.2, 0.02, 0.14, M.steelDull, gr, false).position.set(0, 0.02, 0.13);
  mesh(new THREE.CylinderGeometry(0.085, 0.05, 0.2, 16, 1, true), M.glassShelf, gr, false).position.y = 0.42;
  mesh(new THREE.CylinderGeometry(0.062, 0.045, 0.14, 14), new THREE.MeshStandardMaterial({ color: 0x3a2216, roughness: 0.85 }), gr, false).position.y = 0.38;
  mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.03, 16), M.black, gr, false).position.y = 0.53;
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 10), M.steel, gr, false).position.set(0, 0.22, 0.16);
  gr.position.set(-5.0, 0.92, CB.z + 0.04);
  cafeG.add(gr);

  const bl = new THREE.Group();
  mesh(rb(0.16, 0.14, 0.17, 0.02, 3), M.black, bl, true).position.y = 0.07;
  mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.26, 14, 1, true), M.glassShelf, bl, false).position.y = 0.28;
  mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.025, 14), M.black, bl, false).position.y = 0.42;
  bl.position.set(-7.5, 0.92, CB.z + 0.06);
  cafeG.add(bl);

  const menuStand = new THREE.Group();
  box(0.22, 0.3, 0.02, M.white, menuStand, false).position.set(0, 0.17, 0);
  const mCard = mesh(new THREE.PlaneGeometry(0.19, 0.26), M.menu, menuStand, false, false);
  mCard.position.set(0, 0.18, 0.013);
  box(0.24, 0.02, 0.12, M.black, menuStand, false).position.set(0, 0.01, 0.02);
  menuStand.position.set(-8.35, 0.92, CB.z + 0.3);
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
  oven.position.set(-3.15, 0.92, CB.z + 0.03);
  cafeG.add(oven);

  for (let i = 0; i < 6; i++) {
    mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.075, 12), M.white, cafeG, false).position.set(-3.9 + (i % 3) * 0.1, 0.96 + Math.floor(i / 3) * 0.01, CB.z - 0.1 + Math.floor(i / 3) * 0.14);
  }
  mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.18, 10), M.carton, cafeG, false).position.set(-4.6, 1.01, CB.z - 0.2);
  box(0.3, 0.02, 0.2, M.steelDull, cafeG, false).position.set(-8.9, 0.93, CB.z + 0.1);

  /* ── 바 스툴: 노랑 2 + 검정 1 ── */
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
  barStool(-6.9, -7.42, cafeMat.blackSeat, Math.PI);
  barStool(-5.6, -7.42, cafeMat.yellowSeat, Math.PI);
  barStool(-3.7, -7.42, cafeMat.yellowSeat, Math.PI);

  /* ── 하얀 천 소파(오른쪽 벽) + 낮은 테이블 + 노을 액자 ── */
  const sofa = new THREE.Group();
  mesh(rb(3.0, 0.4, 0.86, 0.06, 4), cafeMat.sofa, sofa, true).position.y = 0.22;
  const sBack = mesh(rb(2.94, 0.6, 0.22, 0.07, 4), cafeMat.sofa, sofa, true);
  sBack.position.set(0, 0.62, -0.34);
  sBack.rotation.x = -0.06;
  for (const s of [-1, 1]) mesh(rb(0.24, 0.5, 0.86, 0.07, 4), cafeMat.sofa, sofa, true).position.set(s * 1.38, 0.52, 0);
  for (let i = 0; i < 3; i++) {
    mesh(rb(0.92, 0.16, 0.74, 0.07, 4), cafeMat.linen, sofa, true).position.set(-0.96 + i * 0.96, 0.46, 0.04);
    const cb = mesh(rb(0.9, 0.4, 0.18, 0.08, 4), cafeMat.linen, sofa, true);
    cb.position.set(-0.96 + i * 0.96, 0.7, -0.2);
    cb.rotation.x = -0.14;
  }
  const pil = mesh(rb(0.34, 0.3, 0.14, 0.07, 4), new THREE.MeshStandardMaterial({ color: 0xd9d3c6, roughness: 0.95 }), sofa, true);
  pil.position.set(-1.3, 0.72, -0.05);
  pil.rotation.z = 0.2;
  sofa.position.set(0.05, 0, -7.35);
  sofa.rotation.y = -Math.PI / 2;
  cafeG.add(sofa);
  addCollider(0.05, -7.35, 1.0, 3.05);
  mapBlock(0.05, -7.35, 0.86, 3.0, '#efece5');

  const lowTable = new THREE.Group();
  mesh(rb(0.96, 0.06, 0.48, 0.02, 3), M.wood, lowTable, true).position.y = 0.4;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1])
      lowTable.add(
        mesh(tubeGeo(new THREE.Vector3(sx * 0.43, 0.01, sz * 0.2), new THREE.Vector3(sx * 0.43, 0.37, sz * 0.2), 0.011, 6), M.white, lowTable, true)
      );
    lowTable.add(mesh(tubeGeo(new THREE.Vector3(sx * 0.43, 0.14, -0.2), new THREE.Vector3(sx * 0.43, 0.14, 0.2), 0.01, 6), M.white, lowTable, false));
  }
  lowTable.position.set(-0.95, 0, -7.35);
  lowTable.rotation.y = Math.PI / 2;
  cafeG.add(lowTable);
  addCollider(-0.95, -7.35, 0.58, 1.05);

  // 노을 액자 (오른쪽 벽)
  const artFrame = box(0.05, 0.98, 1.46, M.black, cafeG, false);
  artFrame.position.set(0.5, 1.98, -7.7);
  const art = mesh(new THREE.PlaneGeometry(1.36, 0.88), M.sunset, cafeG, false, false);
  art.position.set(0.47, 1.98, -7.7);
  art.rotation.y = -Math.PI / 2;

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
  woodTable.position.set(-6.0, 0, -5.5);
  cafeG.add(woodTable);
  addCollider(-6.0, -5.5, 1.0, 1.0);
  mapBlock(-6.0, -5.5, 0.9, 0.9, '#a67c4e');
  oakChair(-6.0, -5.5 + 0.78, Math.PI);
  oakChair(-6.0, -5.5 - 0.78, 0);
  oakChair(-6.0 - 0.78, -5.5, Math.PI / 2);
  oakChair(-6.0 + 0.78, -5.5, -Math.PI / 2);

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
  marbleTable(-10.7, -4.4);
  goldChair(-10.7 - 0.62, -4.4, Math.PI / 2);
  goldChair(-10.7 + 0.62, -4.4, -Math.PI / 2);
  marbleTable(-2.6, -4.3);
  goldChair(-2.6, -4.3 + 0.62, Math.PI);
  goldChair(-2.6, -4.3 - 0.62, 0);
  marbleTable(-9.0, -7.9);
  goldChair(-9.0, -7.9 + 0.62, Math.PI);

  /* ── 유리 음료 쇼케이스 (흰 하부장) ── */
  const drinkCase = new THREE.Group();
  mesh(rb(1.18, 0.85, 0.66, 0.015, 3), new THREE.MeshStandardMaterial({ color: 0xf3f1eb, roughness: 0.6 }), drinkCase, true).position.y = 0.425;
  box(0.02, 0.7, 0.02, M.panelFrame, drinkCase, false).position.set(0, 0.42, 0.34);
  box(0.03, 0.16, 0.03, M.steelDull, drinkCase, false).position.set(0.3, 0.5, 0.35);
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
  drinkCase.position.set(-10.15, 0, -7.55);
  cafeG.add(drinkCase);
  addCollider(-10.15, -7.55, 1.3, 0.78);
  mapBlock(-10.15, -7.55, 1.18, 0.66, '#e8e6e0');

  /* ── 벽시계 ── */
  const wallClock = mesh(new THREE.CircleGeometry(0.3, 44), M.clock, cafeG, false, false);
  wallClock.position.set(-5.0, 2.45, NZ + 0.17);
  const clockRim = mesh(new THREE.TorusGeometry(0.305, 0.018, 8, 44), M.black, cafeG, false, false);
  clockRim.position.set(-5.0, 2.45, NZ + 0.175);

  // 흰 빈백
  const bean = mesh(new THREE.SphereGeometry(0.52, 18, 12), cafeMat.sofa, detailG, true);
  bean.scale.set(1, 0.5, 1);
  bean.position.set(-1.5, 0.26, -8.4);
  addCollider(-1.5, -8.4, 0.9, 0.9);

  /* ══════════════════ 식당 홀: 접이식 테이블 · 의자 ══════════════════ */
  const chairList = [];
  const tableList = [];
  function addChair(x, z, ry) {
    chairList.push({ x, z, ry });
    addCollider(x, z, 0.5, 0.5);
  }
  function addTable(x, z, ry = 0) {
    tableList.push({ x, z, ry });
    addCollider(x, z, 1.9, 0.92);
    mapBlock(x, z, 1.83, 0.76, '#f0eee9');
  }
  function tableWithChairs(x, z, extra) {
    addTable(x, z);
    if (extra === 'x') {
      addChair(x - 0.62, z, Math.PI / 2);
      addChair(x + 0.62, z, -Math.PI / 2);
    } else {
      addChair(x - 0.55, z + 0.62, Math.PI);
      addChair(x + 0.55, z + 0.62, Math.PI);
      addChair(x - 0.55, z - 0.62, 0);
      addChair(x + 0.55, z - 0.62, 0);
    }
  }
  /* 평면도에 그려 준 테이블 배치: 앞줄 4개 → 2+2 → 2+1 → 막줄 1개 */
  const ROWS = [
    { z: 3.4, xs: [-11.0, -8.2, -5.4, -2.6] },
    { z: 5.3, xs: [-11.0, -8.2, -1.2, 1.6] },
    { z: 7.2, xs: [-8.2, -5.4, 1.6] },
    { z: 8.35, xs: [-2.4], mode: 'x' },
  ];
  for (const row of ROWS) for (const x of row.xs) tableWithChairs(x, row.z, row.mode);
  // 카페 아래·중문 앞 테이블 (평면도 가운데 줄)
  tableWithChairs(-11.0, -0.9);
  tableWithChairs(-8.2, -0.9);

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

  /* ── 테이블 위 소품: 펼친 성경 + 노트북 + 컵 (사진의 노트북 자리) ── */
  const study = new THREE.Group();
  study.position.set(-2.6, 0.775, 3.4);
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
  const pen = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.13, 8), M.black, study, false);
  pen.rotation.z = Math.PI / 2;
  pen.rotation.y = 0.4;
  pen.position.set(-0.05, 0.01, -0.14);
  const phone = box(0.075, 0.009, 0.15, M.blackGloss, study, true);
  phone.position.set(0.62, 0.008, -0.1);
  phone.rotation.y = 0.3;

  /* ══════════════════ 주방 (ㄴ자 가로획: 남동쪽) ══════════════════ */
  api.map.zones.push({ kind: 'kitchen', x1: 3.2, x2: 13, z1: 2.0, z2: 9 });

  // 가스레인지 + 큰 솥 2개 + 은박 방열판 (남쪽 블라인드 창 앞)
  const range = new THREE.Group();
  mesh(rb(1.72, 0.86, 0.82, 0.015, 3), M.steel, range, true).position.y = 0.45;
  box(1.74, 0.04, 0.84, M.steelDull, range, false).position.y = 0.89;
  for (const x of [-0.45, 0.45]) {
    const burner = mesh(new THREE.TorusGeometry(0.15, 0.022, 6, 18), M.black, range, false);
    burner.rotation.x = Math.PI / 2;
    burner.position.set(x, 0.9, 0.05);
  }
  for (let i = 0; i < 4; i++) {
    const k = mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 10), M.black, range, false);
    k.rotation.x = Math.PI / 2;
    k.position.set(-0.55 + i * 0.36, 0.62, 0.42);
  }
  for (const [x, r] of [
    [-0.45, 0.3],
    [0.45, 0.26],
  ]) {
    mesh(new THREE.CylinderGeometry(r, r * 0.92, 0.3, 26), M.blackGloss, range, true).position.set(x, 1.06, 0.05);
    mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.98, 0.03, 26), M.steelDull, range, true).position.set(x, 1.22, 0.05);
    mesh(new THREE.SphereGeometry(0.03, 10, 8), M.black, range, false).position.set(x, 1.25, 0.05);
    for (const s of [-1, 1]) {
      const h = mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 12, Math.PI), M.black, range, false);
      h.rotation.z = Math.PI / 2;
      h.position.set(x + s * (r + 0.01), 1.12, 0.05);
    }
  }
  range.position.set(6.4, 0, 8.42);
  range.rotation.y = Math.PI;
  kitchenG.add(range);
  addCollider(6.4, 8.42, 1.8, 0.9);
  mapBlock(6.4, 8.42, 1.72, 0.82, '#b9bdc1');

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
  const foilPanel = mesh(new THREE.PlaneGeometry(2.2, 1.42), foilMat, kitchenG, false, true);
  foilPanel.position.set(6.4, 1.82, 8.84);
  foilPanel.rotation.y = Math.PI;

  // 스테인리스 개수대 2대 (코어 벽 쪽)
  function sink(x, z) {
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
    kitchenG.add(g);
    addCollider(x, z, 1.6, 0.75);
    mapBlock(x, z, 1.5, 0.66, '#b6bbc0');
  }
  sink(5.55, 2.45);
  sink(7.2, 2.45);

  // 4도어 스테인리스 냉장고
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
    const n = box(0.1 + Math.random() * 0.06, 0.13, 0.004, new THREE.MeshStandardMaterial({ color: noteColors[i], roughness: 0.9 }), fridge4, false);
    n.position.set(-0.62 + i * 0.18, 1.9 - (i % 2) * 0.2, 0.448);
    n.rotation.z = (Math.random() - 0.5) * 0.14;
  }
  fridge4.position.set(10.9, 0, 2.42);
  kitchenG.add(fridge4);
  addCollider(10.9, 2.42, 1.78, 0.92);
  mapBlock(10.9, 2.42, 1.7, 0.84, '#c2c7cc');

  // 1도어 냉장고 (주방 서쪽 끝)
  const fridge1 = new THREE.Group();
  mesh(rb(0.62, 1.68, 0.62, 0.02, 3), M.steel, fridge1, true).position.y = 0.84;
  box(0.56, 1.56, 0.04, M.steel, fridge1, false).position.set(0, 0.86, 0.31);
  box(0.04, 0.5, 0.05, M.steelDull, fridge1, false).position.set(0.22, 1.05, 0.34);
  box(0.14, 0.1, 0.004, new THREE.MeshStandardMaterial({ color: 0xe8e2c8, roughness: 0.9 }), fridge1, false).position.set(-0.12, 1.4, 0.335);
  fridge1.position.set(3.1, 0, 2.42);
  kitchenG.add(fridge1);
  addCollider(3.1, 2.42, 0.7, 0.7);
  mapBlock(3.1, 2.42, 0.62, 0.62, '#c2c7cc');

  // 조리대 (선반 3단) + 그릇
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
    mapBlock(x, z, 1.9, 0.8, '#bdc2c6');
  }
  prepTable(6.2, 5.3, 0);
  prepTable(9.4, 6.5, Math.PI / 2, true);

  // 웨건 위 큰 스팀 솥 (개수대 옆)
  const steamer = new THREE.Group();
  box(0.8, 0.05, 0.7, M.steel, steamer, true).position.y = 0.86;
  for (const xx of [-0.35, 0.35]) for (const zz of [-0.3, 0.3]) mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.84, 8), M.steelDull, steamer, true).position.set(xx, 0.43, zz);
  mesh(new THREE.CylinderGeometry(0.23, 0.2, 0.34, 22), new THREE.MeshStandardMaterial({ color: 0x5c6166, metalness: 0.85, roughness: 0.42 }), steamer, true).position.y = 1.06;
  mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.06, 22), M.steelDull, steamer, true).position.y = 1.26;
  mesh(new THREE.SphereGeometry(0.035, 10, 8), M.black, steamer, false).position.y = 1.31;
  steamer.position.set(8.9, 0, 2.45);
  steamer.rotation.y = Math.PI;
  kitchenG.add(steamer);
  addCollider(8.9, 2.45, 0.85, 0.75);
  mapBlock(8.9, 2.45, 0.8, 0.7, '#b9bdc1');

  // 빨간 이동식 3단 트롤리
  const trolley = new THREE.Group();
  for (const y of [0.12, 0.42, 0.72]) box(0.62, 0.02, 0.42, M.red, trolley, true).position.y = y;
  for (const xx of [-0.3, 0.3]) for (const zz of [-0.19, 0.19]) mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.82, 6), M.red, trolley, true).position.set(xx, 0.41, zz);
  for (const xx of [-0.3, 0.3]) box(0.02, 0.02, 0.4, M.red, trolley, false).position.set(xx, 0.82, 0);
  trolley.position.set(8.85, 0, 8.5);
  kitchenG.add(trolley);
  addCollider(8.85, 8.5, 0.7, 0.5);
  mapBlock(8.85, 8.5, 0.62, 0.42, '#c9302a');

  // 4단 화이트 선반 (동쪽 벽, 그릇·병)
  function shelf4At(x, z, ry, tall = true) {
    const g = new THREE.Group();
    const ys = tall ? [0.1, 0.55, 1.0, 1.45, 1.9] : [0.2, 0.62, 1.04];
    for (const y of ys) box(1.3, 0.03, 0.38, M.white, g, true).position.y = y;
    for (const xx of [-0.62, 0.62]) for (const zz of [-0.17, 0.17]) mesh(new THREE.CylinderGeometry(0.013, 0.013, tall ? 1.9 : 1.04, 6), M.white, g, false).position.set(xx, tall ? 0.95 : 0.52, zz);
    return { g, ys };
  }
  const s4 = shelf4At(0, 0, 0, true);
  for (let i = 0; i < 5; i++) mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 10), [M.woodDark, M.blackGloss, M.glassShelf][i % 3], s4.g, false).position.set(-0.5 + i * 0.24, 1.03, 0);
  for (let i = 0; i < 4; i++) mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 10), [M.white, M.woodDark, M.blackGloss][i % 3], s4.g, false).position.set(-0.45 + i * 0.3, 1.48, 0.02);
  mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.24, 14, 1, true), M.white, s4.g, false).position.set(0.3, 2.02, 0);
  s4.g.position.set(12.62, 0, 8.1);
  s4.g.rotation.y = Math.PI / 2;
  kitchenG.add(s4.g);
  addCollider(12.62, 8.1, 0.45, 1.35);
  mapBlock(12.62, 8.1, 0.38, 1.3, '#e9e7e2');

  // 젓가락·수저통 선반 (동쪽 창가, 사진 1058)
  const s3 = shelf4At(0, 0, 0, false);
  for (let i = 0; i < 6; i++) mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 8), M.wood, s3.g, false).position.set(-0.45 + i * 0.17, 0.71, 0.02);
  box(0.5, 0.32, 0.36, M.carton, s3.g, true).position.set(0.1, 0.4, 0);
  s3.g.position.set(12.62, 0, 3.6);
  s3.g.rotation.y = Math.PI / 2;
  kitchenG.add(s3.g);
  addCollider(12.62, 3.6, 0.45, 1.35);
  mapBlock(12.62, 3.6, 0.38, 1.3, '#e9e7e2');

  // 주방 바닥 대야·바구니
  const basinBlue = mesh(new THREE.CylinderGeometry(0.23, 0.19, 0.18, 18), M.basinBlue, kitchenG, true);
  basinBlue.position.set(4.35, 0.09, 3.5);
  const basinRed = mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.17, 18), M.red, kitchenG, false);
  basinRed.position.set(4.4, 0.26, 3.5);
  const basket = mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.26, 12, 1, true), M.white, kitchenG, false);
  basket.position.set(9.4, 0.13, 3.1);

  // 쿠쿠 밥솥 3대 (동쪽 벽 아래)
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
  riceCooker(12.24, 5.15, 0.2);
  riceCooker(12.4, 5.75, -0.35);
  riceCooker(12.2, 6.35, 0.5);
  // 밥솥 위 수저 (사진 1058)
  const scoop = box(0.09, 0.02, 0.16, M.white, kitchenG, false);
  scoop.position.set(12.32, 0.38, 5.9);
  scoop.rotation.y = 0.6;

  // 주방 시계 (냉장고 위 벽)
  const kClock = mesh(new THREE.CircleGeometry(0.24, 36), M.clock, kitchenG, false, false);
  kClock.position.set(3.1, 2.42, CZ + 0.15);
  const kRim = mesh(new THREE.TorusGeometry(0.245, 0.015, 8, 36), M.black, kitchenG, false, false);
  kRim.position.set(3.1, 2.42, CZ + 0.155);

  /* ── 빨간 날개 대형 선풍기 ── */
  function standFan(x, z, ry) {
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
      const b = new THREE.Mesh(bg, M.blade);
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
  standFan(11.35, 4.55, Math.PI + 0.35);
  standFan(-0.45, -3.35, -Math.PI / 2 + 0.2);
  standFan(-1.9, 1.7, -0.4);

  /* ══════════════════ 유리 중문 벽 (코어 서쪽 면, 두 개의 문) ══════════════════ */
  const glassWall = new THREE.Group();
  glassWall.position.set(CX - 0.05, 0, 0);
  const GZ0 = -6.4,
    GZ1 = 2.0;
  // 상·하 레일
  box(0.2, 0.12, GZ1 - GZ0, frameMat, glassWall, true).position.set(0, 2.98, (GZ0 + GZ1) / 2);
  box(0.34, ROOM.h - 3.04, GZ1 - GZ0 + 0.1, M.wallPlain, glassWall, true).position.set(0, (3.04 + ROOM.h) / 2, (GZ0 + GZ1) / 2);
  box(0.2, 0.06, GZ1 - GZ0, frameMat, glassWall, true).position.set(0, 0.03, (GZ0 + GZ1) / 2);
  // 상단 환기 유리
  const transom = mesh(new THREE.PlaneGeometry(GZ1 - GZ0 - 0.1, 0.28), M.frost, glassWall, false, false);
  transom.rotation.y = Math.PI / 2;
  transom.position.set(0, 2.82, (GZ0 + GZ1) / 2);
  // 세로 기둥(멀리언)
  const mullions = [-6.4, -5.8, -4.8, -3.8, -2.6, -2.0, -0.8, 0.2, 1.2, 2.0];
  for (const z of mullions) box(0.16, 2.95, 0.06, frameMat, glassWall, true).position.set(0, 1.5, z);
  // 고정 패널
  for (const [a, b] of [
    [-6.4, -5.8],
    [-3.8, -2.6],
    [-2.0, -0.8],
    [1.2, 2.0],
  ]) {
    const p = mesh(new THREE.PlaneGeometry(b - a - 0.1, 2.9), M.frost, glassWall, false, false);
    p.rotation.y = Math.PI / 2;
    p.position.set(0, 1.48, (a + b) / 2);
    box(0.1, 0.05, b - a, frameMat, glassWall, false).position.set(0, 1.02, (a + b) / 2);
    colliders.push({ x1: CX - 0.2, x2: CX + 0.2, z1: a, z2: b, on: true });
  }

  // 여닫는 유리 중문 2곳: 카페쪽(z -5.8~-3.8), 주방쪽(z -0.8~1.2)
  const DOOR_OPENINGS = [
    { a: -5.8, b: -3.8, name: 'cafe' },
    { a: -0.8, b: 1.2, name: 'kitchen' },
  ];
  for (const op of DOOR_OPENINGS) {
    const setIndex = doorSets.length;
    const w = (op.b - op.a) / 2;
    const panels = [];
    for (let i = 0; i < 2; i++) {
      const p = new THREE.Group();
      const gw = w - 0.04;
      const glassP = mesh(new THREE.PlaneGeometry(gw - 0.08, 2.72), M.frost, p, false, false);
      glassP.position.set(0, 1.42, 0);
      const fTop = box(gw, 0.06, 0.05, frameMat, p, true);
      fTop.position.set(0, 2.8, 0);
      const fBot = box(gw, 0.09, 0.05, frameMat, p, true);
      fBot.position.set(0, 0.06, 0);
      const fL = box(0.05, 2.82, 0.05, frameMat, p, true);
      fL.position.set(-gw / 2 + 0.025, 1.44, 0);
      const fR = box(0.05, 2.82, 0.05, frameMat, p, true);
      fR.position.set(gw / 2 - 0.025, 1.44, 0);
      const handle = box(0.035, 0.9, 0.06, frameMat, p, true);
      handle.position.set(i === 0 ? gw / 2 - 0.12 : -gw / 2 + 0.12, 1.25, 0.07);
      p.rotation.y = Math.PI / 2;
      const closedPos = op.a + (i === 0 ? w / 2 : w * 1.5);
      const openPos = closedPos + (i === 0 ? -w + 0.03 : w - 0.03);
      p.position.set(0, 0, closedPos);
      glassWall.add(p);
      panels.push({ obj: p, axis: 'z', closedPos, openPos });
      clickables.push({ mesh: glassP, type: 'door', set: setIndex });
      clickables.push({ mesh: fTop, type: 'door', set: setIndex });
      clickables.push({ mesh: fBot, type: 'door', set: setIndex });
      clickables.push({ mesh: handle, type: 'door', set: setIndex });
    }
    const c = addCollider(CX - 0.05, (op.a + op.b) / 2, 0.4, op.b - op.a, true);
    doorSets.push({ panels, open: false, name: op.name, collider: c });
    api.map.doors.push({ z1: op.a, z2: op.b, name: op.name });
  }
  // 비상구 유도등
  const exitSign = mesh(new THREE.PlaneGeometry(0.7, 0.21), M.exit, glassWall, false, false);
  exitSign.rotation.y = Math.PI / 2;
  exitSign.position.set(0.24, 3.02, -4.9);
  box(0.06, 0.23, 0.72, M.panelFrame, glassWall, false).position.set(0.2, 3.02, -4.9);
  world.add(glassWall);
  api.doorColliders = doorSets.map((d) => d.collider);
  api.doorsOpen = false;

  // 소화기 (카페 중문 옆)
  const extGroup = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.44, 16), M.red, extGroup, true).position.y = 0.22;
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10), M.black, extGroup, false).position.y = 0.47;
  const extSign = mesh(new THREE.PlaneGeometry(0.24, 0.32), new THREE.MeshBasicMaterial({ color: 0xc02a22, toneMapped: false }), extGroup, false, false);
  extSign.position.set(0, 1.35, 0.02);
  extGroup.position.set(-0.15, 0, -8.35);
  detailG.add(extGroup);
  addCollider(-0.15, -8.35, 0.3, 0.3);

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
  pad(6.5, 40, -16.2, 0);
  pad(30, 6, 10, -12.4);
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
  /* 남쪽(창밖 마당 너머) */
  house(-10, 22, 6.5, 5.5, 2.4, 0.04);
  house(-1, 24.5, 7.5, 6, 2.2, -0.03);
  house(8, 21.5, 6, 5, 2.5, 0.07);
  house(17.5, 23, 7, 5.5, 2.5, 0.09);
  house(-19, 24, 7, 6, 2.6, -0.06);
  house(-3, 32, 8, 7, 2.9, 0.02);
  house(-14, 34, 7, 6, 2.8, 0.03);
  house(13, 33, 8, 6.5, 3.0, -0.04);
  house(24, 34, 7, 6, 2.9, 0.05);
  /* 서쪽(긴 창가 너머) */
  house(-25, -4, 7, 5.5, 2.6, Math.PI / 2);
  house(-25, 5, 6.5, 5, 2.4, Math.PI / 2);
  house(-25, 13, 7, 6, 2.7, Math.PI / 2);
  house(-34, 0, 8, 6, 3.0, Math.PI / 2);
  /* 북쪽(카페 창밖) */
  house(-8, -26, 7, 5.5, 2.4, 0.02);
  house(0.5, -28, 6.5, 5, 2.2, -0.03);
  house(-17, -25, 7, 6, 2.5, 0.05);
  house(9, -25.5, 6, 5, 2.3, -0.02);
  house(18, -27, 7.5, 6, 2.6, 0.03);
  /* 낮은 담장 */
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0xc9c3b6, roughness: 0.95 });
  box(64, 0.55, 0.22, fenceMat, ext, true, false).position.set(0, 0.28, 16.2);
  box(64, 0.09, 0.34, trimMat, ext, false).position.set(0, 0.58, 16.2);
  box(0.22, 0.55, 40, fenceMat, ext, true, false).position.set(-18.6, 0.28, 0);
  box(0.34, 0.09, 40, trimMat, ext, false).position.set(-18.6, 0.58, 0);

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
  tree(-16.5, 13.4, 0.95);
  tree(22, 13.8, 1.1);
  tree(-4.5, 14.3, 0.8);
  tree(12.5, 13.6, 0.85);
  tree(30, 19, 1.2);
  tree(-27, 21, 1.1);
  tree(-17.4, -6.5, 1.0);
  tree(-17.4, 6.5, 0.9);
  tree(-6.5, -27.5, 0.8);
  tree(4.5, -28.5, 0.75);
  tree(-13, -26.5, 0.85);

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
  sun.position.set(9, 33, 20);
  sun.target.position.set(-2, 0, 0);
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
  const winLight = new THREE.RectAreaLight(0xfff3e0, 3.6, 24, 1.75);
  winLight.position.set(0, 1.8, 8.5);
  winLight.lookAt(0, 1.5, -1);
  scene.add(winLight);
  const westLight = new THREE.RectAreaLight(0xfff1da, 2.4, 17, 1.75);
  westLight.position.set(-12.5, 1.8, 0);
  westLight.lookAt(0, 1.6, 0);
  scene.add(westLight);
  const northLight = new THREE.RectAreaLight(0xdcebff, 1.3, 7.2, 1.4);
  northLight.position.set(-6, 1.7, -8.4);
  northLight.lookAt(-6, 1.4, 0);
  scene.add(northLight);
  api.areaLights = [winLight, westLight, northLight];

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
    [-9.6, -6.2],
    [-3.4, -6.2],
    [-9.6, -0.6],
    [-3.4, -0.6],
    [-9.6, 4.6],
    [-4.0, 6.6],
    [2.6, 4.4],
    [7.6, 5.0],
    [11.0, 7.6],
  ];
  for (const [x, z] of lightSpots) {
    const p = new THREE.PointLight(0xffeeda, 3.1, 18, 2);
    p.position.set(x, ROOM.h - 0.52, z);
    scene.add(p);
    points.push(p);
  }
  api.lights.points = points;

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

  /* ── 접지 그림자 (가구가 바닥에 붙어 보이게) ── */
  const blobGeos = [];
  function blob(x, z, w, d) {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(x, 0.013, z);
    blobGeos.push(g);
  }
  for (const t of tableList) blob(t.x, t.z, 2.1, 1.25);
  blob((CB.x1 + CB.x2) / 2, CB.z, cbLen + 0.4, 1.4);
  blob(-6.0, -5.5, 1.3, 1.3);
  blob(-10.7, -4.4, 1.05, 1.05);
  blob(-2.6, -4.3, 1.05, 1.05);
  blob(-9.0, -7.9, 1.05, 1.05);
  blob(-10.15, -7.55, 1.4, 0.9);
  blob(0.05, -7.35, 1.2, 3.4);
  blob(-0.95, -7.35, 0.8, 1.2);
  blob(3.1, 2.42, 0.9, 0.9);
  blob(10.9, 2.42, 2.0, 1.1);
  blob(5.55, 2.45, 1.8, 0.9);
  blob(7.2, 2.45, 1.8, 0.9);
  blob(8.9, 2.45, 0.95, 0.85);
  blob(6.4, 8.42, 2.0, 1.1);
  blob(8.85, 8.5, 0.8, 0.6);
  blob(12.62, 8.1, 1.5, 0.7);
  blob(12.62, 3.6, 1.5, 0.7);
  blob(6.2, 5.3, 2.1, 1.0);
  blob(9.4, 6.5, 2.1, 1.0);
  const blobMesh = new THREE.Mesh(
    mergeAll(blobGeos),
    new THREE.MeshBasicMaterial({ map: tex.blob, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false })
  );
  blobMesh.renderOrder = 2;
  world.add(blobMesh);

  /* ── 스팟(이동 지점): walk = [x, z, yaw, pitch] / orbit = [target, dist, azim, polar] ── */
  api.spots = {
    all: { walk: [-2.0, 8.2, 0.35, -0.02], orbit: [[-2.6, 0.4, 2.2], 33, 0.12, 0.70] },
    cafe: { walk: [-6.4, -2.4, 0.0, -0.03], orbit: [[-6.0, 1.1, -6.2], 12, 0.35, 0.9] },
    dining: { walk: [-6.9, 8.5, 0.02, -0.02], orbit: [[-7.6, 0.9, 3.2], 15, -0.3, 0.95] },
    kitchen: { walk: [2.7, 5.3, -1.78, -0.02], orbit: [[7.6, 1.0, 5.6], 11, 1.9, 1.0] },
    door: { walk: [-5.2, -2.3, -1.57, -0.01], orbit: [[0.6, 1.5, -2.3], 9, -1.45, 1.05] },
  };

  api.materials = M;
  api.map.room = { minX: ROOM.minX, maxX: ROOM.maxX, minZ: ROOM.minZ, maxZ: ROOM.maxZ, poly: ROOM.poly, hallX: ROOM.hallX, coreZ: ROOM.coreZ };
  return api;
}
