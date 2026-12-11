/* 친교실 3D — 사진을 옮긴 공간 모델. 사람은 넣지 않는다. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

export const ROOM = { minX: -13, maxX: 13, minZ: -7.5, maxZ: 7.5, h: 3.32 };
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
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5),
    q,
    new THREE.Vector3(1, 1, 1)
  );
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
    map: { blocks: [] },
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
    floor: new THREE.MeshStandardMaterial({
      map: tex.floor.map,
      roughnessMap: tex.floor.rough,
      roughness: 1,
      metalness: 0.07,
      envMapIntensity: 0.65,
    }),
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
    chairCream: new THREE.MeshStandardMaterial({
      map: tex.plastic.map,
      color: 0xdccfb8,
      roughness: 0.6,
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
    redGloss: new THREE.MeshPhysicalMaterial({
      color: 0xd8382c,
      roughness: 0.3,
      metalness: 0.08,
      clearcoat: 0.7,
      clearcoatRoughness: 0.2,
    }),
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
    marble: new THREE.MeshStandardMaterial({
      map: tex.marble.map,
      roughness: 0.32,
      metalness: 0.03,
      envMapIntensity: 0.8,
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
    panel: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff2dc,
      emissiveIntensity: 1.35,
      roughness: 0.5,
      metalness: 0,
    }),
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
  world.add(shell, ceilingG, kitchenG, cafeG, diningG, detailG, exteriorG);
  api.groups = { shell, ceilingG, kitchenG, cafeG, diningG, detailG, exteriorG };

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
  function put(o, x, y, z, ry = 0) {
    o.position.set(x, y, z);
    if (ry) o.rotation.y = ry;
    return o;
  }
  function addCollider(x, z, w, d, on = true) {
    const c = { x1: x - w / 2, x2: x + w / 2, z1: z - d / 2, z2: z + d / 2, on };
    colliders.push(c);
    return c;
  }
  function mapBlock(x, z, w, d, color) {
    api.map.blocks.push({ x, z, w, d, color });
  }

  /* ══════════════════ 바닥 · 천장 · 벽 ══════════════════ */
  const floor = mesh(new THREE.PlaneGeometry(26, 15), M.floor, shell, false, true);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 0);

  // 벽 쪽 어두워짐 (실내 AO 느낌)
  const ao = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 15),
    new THREE.MeshBasicMaterial({
      map: tex.floorAO,
      blending: THREE.MultiplyBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
  );
  ao.rotation.x = -Math.PI / 2;
  ao.position.set(0, 0.004, 0);
  ao.renderOrder = 1;
  shell.add(ao);

  // 천장
  const ceil = mesh(new THREE.PlaneGeometry(26, 15), M.ceiling, ceilingG, false, true);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, ROOM.h, 0);

  // LED 패널 (천장에 격자로)
  const panelGeos = [];
  const frameGeos = [];
  for (let ix = 0; ix < 6; ix++) {
    for (let iz = 0; iz < 3; iz++) {
      const x = -10.3 + ix * 4.1;
      const z = -4.1 + iz * 3.9;
      const f = new THREE.BoxGeometry(1.24, 0.03, 0.64);
      f.translate(x, ROOM.h - 0.018, z);
      frameGeos.push(f);
      const p = new THREE.BoxGeometry(1.14, 0.022, 0.54);
      p.translate(x, ROOM.h - 0.032, z);
      panelGeos.push(p);
    }
  }
  mesh(mergeAll(frameGeos), M.panelFrame, ceilingG, false, false);
  api.panelMat = M.panel;
  mesh(mergeAll(panelGeos), M.panel, ceilingG, false, false);

  // 천장 디테일: 스프링클러·연기감지기
  const ceilingDots = [];
  for (let ix = 0; ix < 7; ix++) {
    for (let iz = 0; iz < 4; iz++) {
      const g = new THREE.CylinderGeometry(0.028, 0.028, 0.018, 8);
      g.translate(-11 + ix * 3.7, ROOM.h - 0.012, -5.4 + iz * 3.6);
      ceilingDots.push(g);
    }
  }
  mesh(mergeAll(ceilingDots), M.panelFrame, ceilingG, false, false);

  function wallBox(w, h, d, x, y, z, mat = M.wall) {
    const b = box(w, h, d, mat, shell, true);
    b.position.set(x, y, z);
    return b;
  }

  // ── 남쪽 벽 (z = +7.5): 큰 창 + 블라인드 + 빨간 지붕 풍경 ──
  const SZ = 7.5;
  const bays = 9;
  const bayW = 26 / bays;
  wallBox(26, 0.95, 0.26, 0, 0.475, SZ + 0.13); // 창 아래
  wallBox(26, ROOM.h - 2.55, 0.26, 0, (ROOM.h + 2.55) / 2, SZ + 0.13); // 창 위
  const blindsUp = { 1: 1.25, 2: 0.6, 4: 1.42, 5: 0.55, 7: 0.45, 8: 1.1 };
  for (let i = 0; i <= bays; i++) {
    const x = -13 + i * bayW;
    if (i > 0 && i < bays) {
      wallBox(0.16, 1.6, 0.26, x, 1.75, SZ + 0.13);
    }
    if (i < bays) {
      const cx = x + bayW / 2;
      // 창틀 + 유리
      const frameW = bayW - 0.18;
      const gl = mesh(new THREE.PlaneGeometry(frameW, 1.58), M.glass, shell, false, false);
      gl.position.set(cx, 1.75, SZ + 0.02);
      // 창틀
      const fr = new THREE.Group();
      const top = box(frameW, 0.05, 0.07, M.alu, fr, false);
      top.position.set(cx, 2.53, SZ + 0.04);
      const bot = box(frameW, 0.06, 0.09, M.alu, fr, false);
      bot.position.set(cx, 0.97, SZ + 0.04);
      shell.add(fr);
      // 블라인드
      const drop = 1.56 - (blindsUp[i] || 0);
      const bh = Math.max(0.3, drop);
      const bl = mesh(new THREE.PlaneGeometry(frameW - 0.02, bh), M.blind, shell, false, true);
      bl.position.set(cx, 2.51 - bh / 2, SZ - 0.11);
      // 블라인드 상단 롤 박스
      const rb2 = box(frameW, 0.09, 0.13, M.wallPlain, shell, true);
      rb2.position.set(cx, 2.57, SZ - 0.12);
      // 블라인드 하단 레일
      const rail = box(frameW - 0.04, 0.028, 0.05, M.panelFrame, shell, false);
      rail.position.set(cx, 2.51 - bh, SZ - 0.105);
    }
  }
  // 창가 걸레받이
  const skirtS = box(26, 0.1, 0.03, M.base, shell, false);
  skirtS.position.set(0, 0.05, SZ - 0.015);

  // ── 북쪽 벽 (z = -7.5) ──
  const NZ = -7.5;
  // 서쪽: 주방 벽 (x -13 ~ -1.2) 두 개의 세로 창
  const nWin = [
    [-6.6, -5.8],
    [-5.2, -4.4],
  ];
  wallBox(11.8, 0.95, 0.26, -7.1, 0.475, NZ - 0.13);
  wallBox(11.8, ROOM.h - 2.55, 0.26, -7.1, (ROOM.h + 2.55) / 2, NZ - 0.13);
  // 창 사이 기둥 + 나머지
  let segs = [
    [-13, -6.6],
    [-5.8, -5.2],
    [-4.4, -1.2],
  ];
  for (const [a, b] of segs) {
    wallBox(b - a, 1.6, 0.26, (a + b) / 2, 1.75, NZ - 0.13);
  }
  for (const [a, b] of nWin) {
    const gl = mesh(new THREE.PlaneGeometry(b - a - 0.12, 1.56), M.glass, shell, false, false);
    gl.position.set((a + b) / 2, 1.75, NZ + 0.02);
    const fr = box(b - a, 0.05, 0.08, M.alu, shell, false);
    fr.position.set((a + b) / 2, 0.98, NZ + 0.03);
    const fr2 = box(b - a, 0.05, 0.08, M.alu, shell, false);
    fr2.position.set((a + b) / 2, 2.52, NZ + 0.03);
  }
  // 동쪽 벽면 (x 5.6 ~ 13)
  wallBox(7.4, ROOM.h, 0.26, 9.3, ROOM.h / 2, NZ - 0.13);


  // ── 서쪽·동쪽 벽 ──
  wallBox(0.26, ROOM.h, 15, -13.13, ROOM.h / 2, 0);
  wallBox(0.26, ROOM.h, 15, 13.13, ROOM.h / 2, 0);
  const skW = box(0.03, 0.1, 15, M.base, shell, false);
  skW.position.set(-12.985, 0.05, 0);
  const skE = box(0.03, 0.1, 15, M.base, shell, false);
  skE.position.set(12.985, 0.05, 0);
  const skS2 = box(11.8, 0.1, 0.03, M.base, shell, false);
  skS2.position.set(-7.1, 0.05, NZ + 0.015);
  const skS3 = box(7.4, 0.1, 0.03, M.base, shell, false);
  skS3.position.set(9.3, 0.05, NZ + 0.015);
  // 남쪽 걸레받이는 창 아래 벽 앞
  // 외곽 충돌
  colliders.push({ x1: -13.2, x2: -12.85, z1: -7.6, z2: 7.6, on: true });
  colliders.push({ x1: 12.85, x2: 13.2, z1: -7.6, z2: 7.6, on: true });
  colliders.push({ x1: -13.2, x2: 13.2, z1: 7.28, z2: 7.7, on: true });
  colliders.push({ x1: -13.2, x2: -1.2, z1: -7.7, z2: -7.28, on: true });
  colliders.push({ x1: 5.6, x2: 13.2, z1: -7.7, z2: -7.28, on: true });

  // ── 벽 디테일: 화재경보기·스위치·콘센트·게시물 ──
  function fireAlarm(x, y, z, ry) {
    const g = new THREE.Group();
    const body = box(0.16, 0.24, 0.09, M.red, g, true);
    g.add(body);
    const lens = box(0.09, 0.05, 0.02, M.white, g, false);
    lens.position.set(0, 0.06, 0.05);
    g.position.set(x, y, z);
    g.rotation.y = ry;
    detailG.add(g);
    return g;
  }
  fireAlarm(5.3, 2.72, 7.36, 0);
  fireAlarm(-8.9, 2.62, -7.36, 0);
  fireAlarm(0.2, 2.6, -7.36, 0);

  function switchPlate(x, y, z, ry, w = 0.09, h = 0.13) {
    const p = box(w, h, 0.012, M.white, detailG, false);
    p.position.set(x, y, z);
    p.rotation.y = ry;
    return p;
  }
  switchPlate(-1.32, 1.35, -7.36, 0, 0.16, 0.22);
  switchPlate(5.72, 1.35, -7.36, 0, 0.16, 0.22);
  switchPlate(-7.2, 1.3, 7.36, 0, 0.1, 0.16);
  switchPlate(6.0, 0.35, 7.36, 0, 0.1, 0.12);

  // 게시물
  const posterL = mesh(new THREE.PlaneGeometry(0.42, 0.56), M.poster, detailG, false, false);
  posterL.position.set(12.97, 1.62, 3.4);
  posterL.rotation.y = -Math.PI / 2;
  const posterR = mesh(new THREE.PlaneGeometry(0.36, 0.48), M.poster, detailG, false, false);
  posterR.position.set(-8.6, 1.9, 7.36);
  posterR.rotation.y = Math.PI;

  /* ══════════════════ 기둥 · 에어컨 ══════════════════ */
  function column(x, z) {
    const g = new THREE.Group();
    const w = 0.6;
    const c = box(w, ROOM.h, w, M.wallPlain, g, true);
    c.position.set(0, ROOM.h / 2, 0);
    // 모서리 마감
    const baseT = box(w + 0.04, 0.09, w + 0.04, M.base, g, false);
    baseT.position.set(0, 0.045, 0);
    g.position.set(x, 0, z);
    shell.add(g);
    addCollider(x, z, w + 0.1, w + 0.1);
    mapBlock(x, z, w, w, '#dfdcd4');
    return g;
  }
  const colA = column(6.8, 3.2);
  column(6.8, -3.2);

  // 기둥 시계 (사진 속 기둥 시계)
  const colClock = mesh(new THREE.CircleGeometry(0.19, 32), M.clock, colA, false, false);
  colClock.position.set(-0.31, 2.2, 0.02);
  colClock.rotation.y = -Math.PI / 2;

  // 스탠드 에어컨
  function aircon(x, z, ry) {
    const g = new THREE.Group();
    const body = mesh(rb(0.42, 1.78, 0.36, 0.03, 3), M.white, g, true);
    body.position.y = 0.89;
    const grille = box(0.36, 0.5, 0.02, M.panelFrame, g, false);
    grille.position.set(0, 0.5, 0.18);
    // 루버
    const lv = [];
    for (let i = 0; i < 12; i++) {
      const s = box(0.34, 0.012, 0.03, M.white, g, false);
      s.position.set(0, 0.28 + i * 0.038, 0.19);
      lv.push(s);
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
  aircon(2.4, 6.75, Math.PI);
  aircon(-4.9, 6.75, Math.PI);

  /* ══════════════════ 식당 홀: 접이식 테이블 · 의자 ══════════════════ */
  const chairWhiteList = [];
  const chairCreamList = [];
  const tableList = [];
  function addChair(list, x, z, ry) {
    list.push({ x, z, ry });
    addCollider(x, z, 0.5, 0.5);
  }
  function addTable(x, z, ry = 0) {
    tableList.push({ x, z, ry });
    addCollider(x, z, 1.9, 0.92);
    mapBlock(x, z, 1.83, 0.76, '#f0eee9');
  }

  const rows = [
    { z: 5.2, xs: [-4.4, -2.35, -0.3, 1.75] },
    { z: 3.0, xs: [-4.4, -2.35, -0.3, 1.75] },
    { z: 0.8, xs: [-4.4, -2.35, -0.3, 1.75] },
    { z: -1.4, xs: [-3.35, -1.3, 0.75] },
  ];
  for (const row of rows) {
    for (const x of row.xs) {
      addTable(x, row.z);
      addChair(chairWhiteList, x - 0.55, row.z + 0.62, Math.PI);
      addChair(chairWhiteList, x + 0.55, row.z + 0.62, Math.PI);
      addChair(chairWhiteList, x - 0.55, row.z - 0.62, 0);
      addChair(chairWhiteList, x + 0.55, row.z - 0.62, 0);
    }
  }
  // 창가 쪽 추가 테이블 한 줄 (사진의 노트북 자리)
  addTable(3.9, 5.2);
  addChair(chairWhiteList, 3.35, 5.2 + 0.62, Math.PI);
  addChair(chairWhiteList, 4.45, 5.2 - 0.62, 0);

  // 의자 지오메트리 (플라스틱 + 검은 철제)
  function chairGeos() {
    const plastic = [];
    const metal = [];
    const seat = rb(0.445, 0.05, 0.425, 0.02, 3);
    seat.translate(0, 0.44, 0.01);
    plastic.push(seat);
    // 등받이 (타원 구멍)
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
    const back = new THREE.ExtrudeGeometry(shape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelSize: 0.006,
      bevelThickness: 0.006,
      bevelSegments: 2,
      curveSegments: 14,
    });
    back.rotateX(-0.1);
    back.translate(0, 0.48, -0.185);
    plastic.push(back);
    // 다리
    const legs = [
      [[-0.185, 0, 0.16], [-0.17, 0.415, 0.14]],
      [[0.185, 0, 0.16], [0.17, 0.415, 0.14]],
      [[-0.185, 0, -0.185], [-0.17, 0.44, -0.16]],
      [[0.185, 0, -0.185], [0.17, 0.44, -0.16]],
    ];
    for (const [a, b] of legs) {
      metal.push(tubeGeo(new THREE.Vector3(...a), new THREE.Vector3(...b), 0.0135, 6));
    }
    // 가로대·X자 보강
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
    // 접이식 A자 다리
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
    im.instanceMatrix.setUsage(THREE.StaticDrawUsage);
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
  buildInstanced(cg.plastic, M.chairWhite, chairWhiteList);
  buildInstanced(cg.metal, M.metalDark, chairWhiteList);
  buildInstanced(tg.plastic, M.plasticTable, tableList);
  buildInstanced(tg.metal, M.metalDark, tableList);

  /* ── 테이블 위 소품: 펼친 성경 + 노트북 + 컵 ── */
  const study = new THREE.Group();
  study.position.set(3.9, 0.775, 5.2);
  diningG.add(study);
  // 성경 (펼친 모습)
  const bibleBase = box(0.28, 0.035, 0.2, M.bible, study, true);
  bibleBase.position.set(-0.35, 0.018, 0.05);
  bibleBase.rotation.y = 0.12;
  for (const s of [-1, 1]) {
    const pageP = mesh(new THREE.PlaneGeometry(0.135, 0.195), M.page, study, false, true);
    pageP.rotation.x = -Math.PI / 2 + 0.04;
    pageP.rotation.z = s * 0.015;
    pageP.position.set(-0.35 + s * 0.068, 0.045, 0.05);
  }
  // 노트북
  const laptop = new THREE.Group();
  laptop.position.set(0.28, 0, 0.02);
  laptop.rotation.y = -0.5;
  const lbase = mesh(rb(0.34, 0.014, 0.235, 0.008, 3), M.aluBody, laptop, true);
  lbase.position.y = 0.008;
  const keys = box(0.3, 0.004, 0.1, M.blackGloss, laptop, false);
  keys.position.set(0, 0.016, -0.02);
  const track = box(0.1, 0.003, 0.06, M.steelDull, laptop, false);
  track.position.set(0, 0.016, 0.08);
  const lid = new THREE.Group();
  lid.position.set(0, 0.014, -0.117);
  lid.rotation.x = -0.32;
  const lidBody = mesh(rb(0.34, 0.225, 0.008, 0.006, 3), M.aluBody, lid, true);
  lidBody.position.set(0, 0.112, 0);
  const scr = mesh(new THREE.PlaneGeometry(0.315, 0.2), M.screen, lid, false, false);
  scr.position.set(0, 0.115, 0.0052);
  laptop.add(lid);
  study.add(laptop);
  // 테이크아웃 컵
  const cup = new THREE.Group();
  cup.position.set(-0.72, 0, 0.16);
  const cupBody = mesh(new THREE.CylinderGeometry(0.033, 0.026, 0.11, 18), M.white, cup, true);
  cupBody.position.y = 0.055;
  const cupLid = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 18), M.black, cup, false);
  cupLid.position.y = 0.115;
  const cupBand = mesh(new THREE.CylinderGeometry(0.0335, 0.031, 0.045, 18, 1, true), M.carton, cup, false);
  cupBand.position.y = 0.062;
  study.add(cup);
  // 볼펜·폰
  const pen = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.13, 8), M.black, study, false);
  pen.rotation.z = Math.PI / 2;
  pen.rotation.y = 0.4;
  pen.position.set(-0.05, 0.01, -0.14);
  const phone = box(0.075, 0.009, 0.15, M.blackGloss, study, true);
  phone.position.set(0.62, 0.008, -0.1);
  phone.rotation.y = 0.3;

  /* ══════════════════ 카페 존 (사진 1071·1072) ══════════════════ */
  const CAFE_X = 12.15;
  const cafeMat = {
    gold: new THREE.MeshStandardMaterial({ color: 0xc9a34e, metalness: 1, roughness: 0.28, envMapIntensity: 1.15 }),
    ivory: new THREE.MeshPhysicalMaterial({
      color: 0xece2d1,
      roughness: 0.5,
      metalness: 0,
      clearcoat: 0.22,
      clearcoatRoughness: 0.45,
      side: THREE.DoubleSide,
    }),
    sofa: new THREE.MeshStandardMaterial({ color: 0xf1eee7, roughness: 0.95, metalness: 0 }),
    linen: new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.97, metalness: 0 }),
    darkTop: new THREE.MeshPhysicalMaterial({
      color: 0x2a2c2f,
      roughness: 0.26,
      metalness: 0.2,
      clearcoat: 0.6,
      clearcoatRoughness: 0.22,
    }),
    marble: new THREE.MeshStandardMaterial({
      map: tex.whiteMarble.map,
      roughness: 0.22,
      metalness: 0.02,
      envMapIntensity: 0.85,
    }),
    art: new THREE.MeshBasicMaterial({ map: tex.sunset, toneMapped: false }),
    doorDark: new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.58, metalness: 0.18 }),
    yellowSeat: new THREE.MeshStandardMaterial({ color: 0xdca81c, roughness: 0.42, metalness: 0.05, side: THREE.DoubleSide }),
    blackSeat: new THREE.MeshStandardMaterial({ color: 0x232527, roughness: 0.4, metalness: 0.1, side: THREE.DoubleSide }),
    basket: new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.8 }),
  };

  // 카펫 (카페 바닥)
  const carpet = mesh(new THREE.PlaneGeometry(5.9, 14.6), new THREE.MeshStandardMaterial({
    map: tex.carpet.map,
    roughness: 0.98,
    metalness: 0,
    envMapIntensity: 0.25,
  }), cafeG, false, true);
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(10.05, 0.007, 0);
  carpet.renderOrder = 1;

  /* ── 바 카운터 (세로 우드 패널 + 검은 상판) ── */
  const BAR_Z0 = -1.55,
    BAR_Z1 = 3.55;
  const barLen = BAR_Z1 - BAR_Z0;
  const counter = new THREE.Group();
  const cBody = box(0.94, 0.86, barLen, M.black, counter, true);
  cBody.position.set(0, 0.43, 0);
  const cTop = mesh(rb(1.14, 0.06, barLen + 0.14, 0.02, 3), cafeMat.darkTop, counter, true);
  cTop.position.set(0, 0.89, 0);
  const toe = box(0.86, 0.08, barLen - 0.06, M.black, counter, false);
  toe.position.set(0, 0.04, 0);
  // 세로 우드 슬랫 (한 덩어리로 병합)
  const slatGeos = [];
  const slatW = 0.062,
    gap = 0.014;
  for (let z = -barLen / 2 + slatW / 2 + 0.02; z < barLen / 2; z += slatW + gap) {
    const g = new THREE.BoxGeometry(0.05, 0.72, slatW);
    const t = new THREE.Matrix4().makeTranslation(-0.5, 0.5, z);
    g.applyMatrix4(t);
    slatGeos.push(g);
  }
  mesh(mergeAll(slatGeos), M.wood, counter, true, true);
  counter.position.set(CAFE_X - 0.1, 0, 1.0);
  cafeG.add(counter);
  addCollider(CAFE_X - 0.1, 1.0, 1.3, barLen + 0.2);
  mapBlock(CAFE_X - 0.1, 1.0, 1.1, barLen, '#8a6a44');

  /* ── 카운터 위 장비 ── */
  // 에스프레소 머신
  const esp = new THREE.Group();
  const espBody = mesh(rb(0.56, 0.4, 0.45, 0.016, 3), M.steel, esp, true);
  espBody.position.y = 0.2;
  const espFace = box(0.5, 0.2, 0.02, M.blackGloss, esp, false);
  espFace.position.set(0, 0.31, 0.228);
  const espTop = mesh(rb(0.5, 0.05, 0.36, 0.01, 2), M.steelDull, esp, false);
  espTop.position.set(0, 0.43, -0.02);
  for (const x of [-0.16, 0.16]) {
    const gp = mesh(new THREE.CylinderGeometry(0.036, 0.046, 0.05, 12), M.steel, esp, false);
    gp.position.set(x, -0.01, 0.18);
    const pf = box(0.045, 0.04, 0.14, M.black, esp, false);
    pf.position.set(x, -0.05, 0.26);
    const sp = mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.08, 8), M.steel, esp, false);
    sp.position.set(x, -0.09, 0.32);
  }
  const wand = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.18, 8), M.steel, esp, false);
  wand.rotation.x = 0.5;
  wand.position.set(0.31, 0.02, 0.24);
  const gauge = mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.012, 16), M.white, esp, false);
  gauge.rotation.x = Math.PI / 2;
  gauge.position.set(-0.2, 0.32, 0.24);
  for (let i = 0; i < 3; i++) {
    const cup = mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.05, 10), M.white, esp, false);
    cup.position.set(-0.12 + i * 0.12, 0.465, 0.02);
  }
  esp.position.set(CAFE_X - 0.05, 0.92, 2.25);
  esp.rotation.y = -Math.PI / 2;
  cafeG.add(esp);

  // 그라인더
  const gr = new THREE.Group();
  const grBase = mesh(rb(0.24, 0.32, 0.26, 0.02, 3), M.black, gr, true);
  grBase.position.y = 0.16;
  const grTray = box(0.2, 0.02, 0.14, M.steelDull, gr, false);
  grTray.position.set(0, 0.02, 0.13);
  const grHop = mesh(new THREE.CylinderGeometry(0.085, 0.05, 0.2, 16, 1, true), M.glassShelf, gr, false);
  grHop.position.y = 0.42;
  const grBeans = mesh(
    new THREE.CylinderGeometry(0.062, 0.045, 0.14, 14),
    new THREE.MeshStandardMaterial({ color: 0x3a2216, roughness: 0.85 }),
    gr,
    false
  );
  grBeans.position.y = 0.38;
  const grTop = mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.03, 16), M.black, gr, false);
  grTop.position.y = 0.53;
  const grChute = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 10), M.steel, gr, false);
  grChute.position.set(0, 0.22, 0.16);
  gr.position.set(CAFE_X + 0.15, 0.92, 3.0);
  cafeG.add(gr);

  // 블렌더
  const bl = new THREE.Group();
  const blBase = mesh(rb(0.16, 0.14, 0.17, 0.02, 3), M.black, bl, true);
  blBase.position.y = 0.07;
  const blJar = mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.26, 14, 1, true), M.glassShelf, bl, false);
  blJar.position.y = 0.28;
  const blLid = mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.025, 14), M.black, bl, false);
  blLid.position.y = 0.42;
  bl.position.set(CAFE_X + 0.1, 0.92, 1.55);
  cafeG.add(bl);

  // 메뉴 스탠드
  const menuStand = new THREE.Group();
  const mPanel = box(0.02, 0.3, 0.22, M.white, menuStand, false);
  mPanel.position.set(0, 0.17, 0);
  const mCard = mesh(new THREE.PlaneGeometry(0.19, 0.26), M.menu, menuStand, false, false);
  mCard.rotation.y = -Math.PI / 2;
  mCard.position.set(-0.012, 0.18, 0);
  const mFoot = box(0.12, 0.02, 0.24, M.black, menuStand, false);
  mFoot.position.set(0.02, 0.01, 0);
  menuStand.position.set(CAFE_X + 0.05, 0.92, 0.85);
  cafeG.add(menuStand);

  // 오븐 / 스피커 (스테인리스 박스)
  const oven = new THREE.Group();
  const ovBody = mesh(rb(0.62, 0.46, 0.5, 0.02, 3), M.steel, oven, true);
  ovBody.position.y = 0.23;
  const ovGlass = box(0.5, 0.28, 0.02, M.blackGloss, oven, false);
  ovGlass.position.set(0, 0.24, 0.255);
  for (let i = 0; i < 3; i++) {
    const kn = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 10), M.red, oven, false);
    kn.rotation.x = Math.PI / 2;
    kn.position.set(-0.16 + i * 0.16, 0.41, 0.255);
  }
  const ovHandle = box(0.44, 0.03, 0.04, M.steelDull, oven, false);
  ovHandle.position.set(0, 0.02, 0.27);
  oven.position.set(CAFE_X + 0.04, 0.92, -0.95);
  oven.rotation.y = -Math.PI / 2;
  cafeG.add(oven);

  // 컵·소품
  const cupStack = [];
  for (let i = 0; i < 6; i++) {
    const c = mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.075, 12), M.white, cafeG, false);
    c.position.set(CAFE_X + 0.16, 0.96 + Math.floor(i / 3) * 0.01, 0.25 + (i % 3) * 0.02);
    cupStack.push(c);
  }
  const syrup = mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.18, 10), M.carton, cafeG, false);
  syrup.position.set(CAFE_X + 0.2, 1.01, -0.35);
  const tray = box(0.3, 0.02, 0.2, M.steelDull, cafeG, false);
  tray.position.set(CAFE_X + 0.05, 0.93, 1.15);

  /* ── 바 스툴: 노랑 2 + 검정 1 ── */
  function barStool(x, z, seatMat, ry = 0) {
    const g = new THREE.Group();
    const seat = mesh(new THREE.CylinderGeometry(0.185, 0.175, 0.075, 24), seatMat, g, true);
    seat.position.y = 0.72;
    const back = mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.26, 20, 1, true, Math.PI * 0.58, Math.PI * 0.84),
      seatMat,
      g,
      true
    );
    back.position.y = 0.88;
    const ring = mesh(new THREE.TorusGeometry(0.16, 0.011, 6, 22), M.metalDark, g, false);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.3;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const leg = mesh(
        tubeGeo(
          new THREE.Vector3(Math.cos(a) * 0.15, 0.02, Math.sin(a) * 0.15),
          new THREE.Vector3(Math.cos(a) * 0.08, 0.69, Math.sin(a) * 0.08),
          0.011,
          6
        ),
        M.metalDark,
        g,
        true
      );
      g.add(leg);
    }
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    cafeG.add(g);
    addCollider(x, z, 0.42, 0.42);
    mapBlock(x, z, 0.36, 0.36, '#d9a51c');
    return g;
  }
  barStool(CAFE_X - 1.25, -0.75, cafeMat.blackSeat, -Math.PI / 2);
  barStool(CAFE_X - 1.25, 0.4, cafeMat.yellowSeat, -Math.PI / 2);
  barStool(CAFE_X - 1.25, 1.55, cafeMat.yellowSeat, -Math.PI / 2);

  /* ── 하얀 천 소파 + 낮은 테이블 + 노을 액자 ── */
  const sofa = new THREE.Group();
  const sBase = mesh(rb(3.5, 0.4, 0.86, 0.06, 4), cafeMat.sofa, sofa, true);
  sBase.position.y = 0.22;
  const sBack = mesh(rb(3.44, 0.6, 0.22, 0.07, 4), cafeMat.sofa, sofa, true);
  sBack.position.set(0, 0.62, -0.34);
  sBack.rotation.x = -0.06;
  for (const s of [-1, 1]) {
    const arm = mesh(rb(0.24, 0.5, 0.86, 0.07, 4), cafeMat.sofa, sofa, true);
    arm.position.set(s * 1.63, 0.52, 0);
  }
  for (let i = 0; i < 3; i++) {
    const cu = mesh(rb(1.02, 0.16, 0.74, 0.07, 4), cafeMat.linen, sofa, true);
    cu.position.set(-1.08 + i * 1.08, 0.46, 0.04);
    const cb = mesh(rb(1.0, 0.4, 0.18, 0.08, 4), cafeMat.linen, sofa, true);
    cb.position.set(-1.08 + i * 1.08, 0.7, -0.2);
    cb.rotation.x = -0.14;
  }
  // 쿠션 하나
  const pil = mesh(rb(0.34, 0.3, 0.14, 0.07, 4), new THREE.MeshStandardMaterial({ color: 0xd9d3c6, roughness: 0.95 }), sofa, true);
  pil.position.set(-1.3, 0.72, -0.05);
  pil.rotation.z = 0.2;
  sofa.position.set(11.0, 0, -6.92);
  cafeG.add(sofa);
  addCollider(11.0, -6.92, 3.6, 1.0);
  mapBlock(11.0, -6.92, 3.5, 0.86, '#efece5');

  // 낮은 테이블 (우드 상판 + 흰 프레임)
  const lowTable = new THREE.Group();
  const ltTop = mesh(rb(0.96, 0.06, 0.48, 0.02, 3), M.wood, lowTable, true);
  ltTop.position.y = 0.4;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      lowTable.add(
        mesh(
          tubeGeo(new THREE.Vector3(sx * 0.43, 0.01, sz * 0.2), new THREE.Vector3(sx * 0.43, 0.37, sz * 0.2), 0.011, 6),
          M.white,
          lowTable,
          true
        )
      );
    }
    const rail = mesh(
      tubeGeo(new THREE.Vector3(sx * 0.43, 0.14, -0.2), new THREE.Vector3(sx * 0.43, 0.14, 0.2), 0.01, 6),
      M.white,
      lowTable,
      false
    );
    lowTable.add(rail);
  }
  lowTable.position.set(10.9, 0, -5.45);
  cafeG.add(lowTable);
  addCollider(10.9, -5.45, 1.05, 0.58);

  // 노을 액자 (북쪽 벽)
  const artFrame = box(1.46, 0.98, 0.05, M.black, cafeG, false);
  artFrame.position.set(11.0, 1.98, -7.35);
  const art = mesh(new THREE.PlaneGeometry(1.36, 0.88), cafeMat.art, cafeG, false, false);
  art.position.set(11.0, 1.98, -7.32);

  /* ── 가운데 원목 4인 테이블 + 원목 의자 4개 ── */
  function oakChair(x, z, ry) {
    const g = new THREE.Group();
    const seat = mesh(rb(0.44, 0.045, 0.42, 0.014, 3), M.wood, g, true);
    seat.position.y = 0.45;
    for (const [lx, lz] of [
      [-0.17, 0.16],
      [0.17, 0.16],
      [-0.17, -0.17],
      [0.17, -0.17],
    ]) {
      g.add(
        mesh(
          tubeGeo(new THREE.Vector3(lx, 0.015, lz), new THREE.Vector3(lx * 0.92, 0.44, lz * 0.92), 0.019, 6),
          M.wood,
          g,
          true
        )
      );
    }
    for (const s of [-1, 1]) {
      g.add(
        mesh(
          tubeGeo(new THREE.Vector3(s * 0.19, 0.44, -0.18), new THREE.Vector3(s * 0.2, 0.92, -0.22), 0.017, 6),
          M.wood,
          g,
          true
        )
      );
    }
    const tr = mesh(rb(0.44, 0.1, 0.05, 0.015, 3), M.wood, g, true);
    tr.position.set(0, 0.89, -0.22);
    const mr = mesh(rb(0.4, 0.05, 0.04, 0.012, 3), M.wood, g, true);
    mr.position.set(0, 0.66, -0.21);
    for (let i = -1; i <= 1; i++) {
      const sl = box(0.05, 0.2, 0.018, M.wood, g, false);
      sl.position.set(i * 0.12, 0.78, -0.213);
    }
    for (const s of [-1, 1]) {
      const st = box(0.022, 0.03, 0.4, M.wood, g, false);
      st.position.set(s * 0.19, 0.28, 0);
    }
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    cafeG.add(g);
    addCollider(x, z, 0.5, 0.5);
    return g;
  }
  const woodTable = new THREE.Group();
  const wtTop = mesh(rb(0.94, 0.055, 0.94, 0.02, 3), M.wood, woodTable, true);
  wtTop.position.y = 0.75;
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    woodTable.add(
      mesh(
        tubeGeo(new THREE.Vector3(sx * 0.37, 0.02, sz * 0.37), new THREE.Vector3(sx * 0.34, 0.72, sz * 0.34), 0.028, 8),
        M.wood,
        woodTable,
        true
      )
    );
  }
  const wtRail = box(0.7, 0.05, 0.04, M.wood, woodTable, false);
  wtRail.position.set(0, 0.24, 0);
  woodTable.position.set(9.2, 0, -2.7);
  cafeG.add(woodTable);
  addCollider(9.2, -2.7, 1.0, 1.0);
  mapBlock(9.2, -2.7, 0.9, 0.9, '#a67c4e');
  oakChair(9.2, -2.7 + 0.78, Math.PI);
  oakChair(9.2, -2.7 - 0.78, 0);
  oakChair(9.2 - 0.78, -2.7, Math.PI / 2);
  oakChair(9.2 + 0.78, -2.7, -Math.PI / 2);

  /* ── 화이트 마블 원형 테이블 + 골드 아이보리 의자 ── */
  function marbleTable(x, z) {
    const g = new THREE.Group();
    const top = mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.035, 40), cafeMat.marble, g, true);
    top.position.y = 0.72;
    const rim = mesh(new THREE.TorusGeometry(0.38, 0.012, 6, 44), cafeMat.gold, g, false);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.722;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      g.add(
        mesh(
          tubeGeo(
            new THREE.Vector3(Math.cos(a) * 0.25, 0.02, Math.sin(a) * 0.25),
            new THREE.Vector3(Math.cos(a) * 0.09, 0.7, Math.sin(a) * 0.09),
            0.016,
            8
          ),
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
    return g;
  }
  function goldChair(x, z, ry) {
    const g = new THREE.Group();
    // 좌판 쿠션
    const seat = mesh(rb(0.46, 0.1, 0.44, 0.04, 3), cafeMat.ivory, g, true);
    seat.position.y = 0.46;
    // 골드 좌판 테두리
    const band = mesh(new THREE.TorusGeometry(0.235, 0.011, 6, 40), cafeMat.gold, g, false);
    band.rotation.x = Math.PI / 2;
    band.scale.z = 0.94;
    band.position.y = 0.415;
    // 등받이 (곡면 패널 여러 장)
    const R = 0.225;
    const th0 = Math.PI * 0.62,
      th1 = Math.PI * 1.38;
    const N = 6;
    for (let i = 0; i < N; i++) {
      const th = th0 + ((th1 - th0) * i) / (N - 1);
      const seg = mesh(rb(0.105, 0.33, 0.045, 0.02, 2), cafeMat.ivory, g, true);
      seg.position.set(Math.sin(th) * R, 0.66, Math.cos(th) * R);
      seg.rotation.y = th;
    }
    // 등받이 상단 골드 레일 (곡선)
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const th = th0 + ((th1 - th0) * i) / 14;
      pts.push(new THREE.Vector3(Math.sin(th) * R, 0.825, Math.cos(th) * R));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const rail = mesh(new THREE.TubeGeometry(curve, 24, 0.012, 6, false), cafeMat.gold, g, false);
    // 다리 4개
    for (const [lx, lz] of [
      [-0.19, 0.17],
      [0.19, 0.17],
      [-0.19, -0.17],
      [0.19, -0.17],
    ]) {
      g.add(
        mesh(
          tubeGeo(new THREE.Vector3(lx, 0.02, lz), new THREE.Vector3(lx * 0.96, 0.41, lz * 0.96), 0.013, 6),
        cafeMat.gold,
        g,
        true
        )
      );
    }
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    cafeG.add(g);
    addCollider(x, z, 0.48, 0.48);
  }
  marbleTable(8.4, 1.15);
  marbleTable(8.5, 5.5);
  marbleTable(10.6, 6.15);
  goldChair(8.4 - 0.62, 1.15, Math.PI / 2);
  goldChair(8.4 + 0.62, 1.15, -Math.PI / 2);
  goldChair(8.5 - 0.62, 5.5, Math.PI / 2);
  goldChair(8.5 + 0.62, 5.5, -Math.PI / 2);
  goldChair(10.6, 6.15 - 0.62, 0);
  goldChair(10.6 - 0.62, 6.15, Math.PI / 2);

  /* ── 유리 음료 쇼케이스 (흰 하부장) ── */
  const drinkCase = new THREE.Group();
  const dcBase = mesh(rb(0.66, 0.85, 1.18, 0.015, 3), new THREE.MeshStandardMaterial({ color: 0xf3f1eb, roughness: 0.6 }), drinkCase, true);
  dcBase.position.y = 0.425;
  const dcDoorLine = box(0.02, 0.7, 0.02, M.panelFrame, drinkCase, false);
  dcDoorLine.position.set(-0.34, 0.42, 0);
  const dcHandle = box(0.03, 0.16, 0.03, M.steelDull, drinkCase, false);
  dcHandle.position.set(-0.35, 0.5, 0.3);
  const dcCase = mesh(rb(0.62, 0.78, 1.14, 0.008, 2), M.glassShelf, drinkCase, false);
  dcCase.position.y = 1.24;
  // 프레임
  for (const y of [0.86, 1.62]) {
    const f = box(0.64, 0.035, 1.16, M.steel, drinkCase, false);
    f.position.y = y;
  }
  for (const z of [-0.55, 0.55]) {
    for (const x of [-0.3, 0.3]) {
      const f = box(0.03, 0.78, 0.03, M.steel, drinkCase, false);
      f.position.set(x, 1.24, z);
    }
  }
  for (const y of [1.06, 1.34]) {
    const s = box(0.56, 0.015, 1.06, M.glassShelf, drinkCase, false);
    s.position.y = y;
  }
  // 음료 병·캔
  const drinkMats = [
    new THREE.MeshStandardMaterial({ color: 0xe07a1c, roughness: 0.35 }),
    new THREE.MeshStandardMaterial({ color: 0xb8342c, roughness: 0.35 }),
    new THREE.MeshStandardMaterial({ color: 0x2f6b4a, roughness: 0.35 }),
    new THREE.MeshStandardMaterial({ color: 0x2b4f86, roughness: 0.35 }),
  ];
  for (let i = 0; i < 15; i++) {
    const row = i % 3;
    const b = mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.16 + (i % 2) * 0.05, 10),
      drinkMats[i % 4],
      drinkCase,
      false
    );
    b.position.set(-0.18 + (i % 2) * 0.36, 1.76 - row * 0.28, -0.44 + Math.floor(i / 3) * 0.2);
  }
  // 케이스 조명
  const dcLight = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.9), new THREE.MeshBasicMaterial({ color: 0xfff4dd, toneMapped: false }));
  dcLight.rotation.x = Math.PI / 2;
  dcLight.position.y = 1.615;
  drinkCase.add(dcLight);
  drinkCase.position.set(CAFE_X - 0.85, 0, 3.85);
  cafeG.add(drinkCase);
  addCollider(CAFE_X - 0.85, 3.85, 0.78, 1.3);
  mapBlock(CAFE_X - 0.85, 3.85, 0.66, 1.18, '#e8e6e0');

  /* ── 벽시계 · 검은 문 · 비상구 · 소화기 ── */
  const wallClock = mesh(new THREE.CircleGeometry(0.3, 44), M.clock, cafeG, false, false);
  wallClock.position.set(12.95, 2.45, 4.15);
  wallClock.rotation.y = -Math.PI / 2;
  const clockRim = mesh(new THREE.TorusGeometry(0.305, 0.018, 8, 44), M.black, cafeG, false, false);
  clockRim.position.set(12.945, 2.45, 4.15);
  clockRim.rotation.y = -Math.PI / 2;

  // 검은 문 (동쪽 벽 남단)
  const bdGroup = new THREE.Group();
  const bdFrame = box(0.08, 2.3, 1.16, M.steelDull, bdGroup, true);
  bdFrame.position.set(12.96, 1.15, 6.8);
  const bdLeaf = box(0.05, 2.12, 0.94, cafeMat.doorDark, bdGroup, true);
  bdLeaf.position.set(12.92, 1.08, 6.8);
  const bdHandle = box(0.04, 0.16, 0.04, M.steel, bdGroup, false);
  bdHandle.position.set(12.88, 1.05, 6.42);
  const bdSign = mesh(new THREE.PlaneGeometry(0.42, 0.14), M.exit, bdGroup, false, false);
  bdSign.rotation.y = -Math.PI / 2;
  bdSign.position.set(12.88, 2.52, 6.8);
  cafeG.add(bdGroup);

  // 소화기 + 표지 (유리벽 옆)
  const extGroup = new THREE.Group();
  const extBody = mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.44, 16), M.red, extGroup, true);
  extBody.position.y = 0.22;
  const extTop = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10), M.black, extGroup, false);
  extTop.position.y = 0.47;
  const extHandle = mesh(new THREE.TorusGeometry(0.035, 0.008, 6, 12, Math.PI), M.black, extGroup, false);
  extHandle.position.y = 0.5;
  const extSign = mesh(new THREE.PlaneGeometry(0.24, 0.32), new THREE.MeshBasicMaterial({ color: 0xc02a22, toneMapped: false }), extGroup, false, false);
  extSign.rotation.y = -Math.PI / 2;
  extSign.position.set(-0.12, 1.55, 0.25);
  extGroup.position.set(5.95, 0, -7.05);
  detailG.add(extGroup);
  addCollider(5.95, -7.05, 0.3, 0.3);

  // 카페 왼쪽 스탠드 에어컨 (검은 문 옆)
  aircon(12.55, 5.3, -Math.PI / 2);

  /* ── 흰 빈백 ── */
  const bean = mesh(new THREE.SphereGeometry(0.52, 18, 12), cafeMat.sofa, detailG, true);
  bean.scale.set(1, 0.5, 1);
  bean.position.set(12.55, 0.26, -2.75);
  addCollider(12.55, -2.75, 0.9, 0.9);

  /* ══════════════════ 주방 ══════════════════ */
  // 가스레인지 + 큰 솥 + 은박 방열판
  const range = new THREE.Group();
  const rBody = mesh(rb(1.72, 0.86, 0.82, 0.015, 3), M.steel, range, true);
  rBody.position.y = 0.45;
  const rTop = box(1.74, 0.04, 0.84, M.steelDull, range, false);
  rTop.position.y = 0.89;
  for (const x of [-0.45, 0.45]) {
    const burner = mesh(new THREE.TorusGeometry(0.15, 0.022, 6, 18), M.black, range, false);
    burner.rotation.x = Math.PI / 2;
    burner.position.set(x, 0.9, 0.05);
  }
  const knobs = [];
  for (let i = 0; i < 4; i++) {
    const k = mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 10), M.black, range, false);
    k.rotation.x = Math.PI / 2;
    k.position.set(-0.55 + i * 0.36, 0.62, 0.42);
    knobs.push(k);
  }
  // 큰 솥 2개
  for (const [x, r] of [
    [-0.45, 0.3],
    [0.45, 0.26],
  ]) {
    const pot = mesh(new THREE.CylinderGeometry(r, r * 0.92, 0.3, 26), M.blackGloss, range, true);
    pot.position.set(x, 1.06, 0.05);
    const lid = mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.98, 0.03, 26), M.steelDull, range, true);
    lid.position.set(x, 1.22, 0.05);
    const knob2 = mesh(new THREE.SphereGeometry(0.03, 10, 8), M.black, range, false);
    knob2.position.set(x, 1.25, 0.05);
    for (const s of [-1, 1]) {
      const h = mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 12, Math.PI), M.black, range, false);
      h.rotation.z = Math.PI / 2;
      h.position.set(x + s * (r + 0.01), 1.12, 0.05);
    }
  }
  range.position.set(-11.55, 0, -6.9);
  kitchenG.add(range);
  addCollider(-11.55, -6.9, 1.8, 0.9);
  mapBlock(-11.55, -6.9, 1.72, 0.82, '#b9bdc1');

  // 은박 방열판
  const foilPanel = mesh(new THREE.PlaneGeometry(2.3, 1.55), M.foil, kitchenG, true, true);
  foilPanel.position.set(-11.5, 1.85, -7.36);
  foilPanel.rotation.y = 0;

  // 스테인리스 개수대 2대
  function sink(x) {
    const g = new THREE.Group();
    const body = mesh(rb(1.5, 0.9, 0.66, 0.012, 3), M.steel, g, true);
    body.position.y = 0.45;
    // 상판 + 볼
    const top = box(1.52, 0.03, 0.68, M.steelDull, g, false);
    top.position.y = 0.9;
    const bowl = box(0.56, 0.26, 0.42, new THREE.MeshStandardMaterial({ color: 0x8f9499, metalness: 1, roughness: 0.28 }), g, false);
    bowl.position.set(-0.18, 0.76, 0.02);
    // 배수구
    const drain = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.008, 12), M.steelDark, g, false);
    drain.position.set(-0.18, 0.645, 0.02);
    // 백스플래시
    const back = box(1.5, 0.24, 0.03, M.steel, g, true);
    back.position.set(0, 1.02, -0.32);
    // 수도꼭지
    const stem = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 10), M.steel, g, true);
    stem.position.set(0.35, 1.05, -0.2);
    const arm = mesh(tubeGeo(new THREE.Vector3(0.35, 1.19, -0.2), new THREE.Vector3(0.35, 1.19, 0.02), 0.016, 10), M.steel, g, false);
    g.add(arm);
    const spout = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 10), M.steel, g, false);
    spout.position.set(0.35, 1.13, 0.02);
    const lever = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.11, 8), M.steelDull, g, false);
    lever.rotation.z = -0.5;
    lever.position.set(0.29, 1.25, -0.2);
    // 하부 선반 + 세제
    const shelf = box(1.44, 0.03, 0.6, M.steel, g, false);
    shelf.position.set(0, 0.18, 0);
    const det = mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.19, 10), M.yellow, g, false);
    det.position.set(0.3, 0.28, 0.05);
    const soap = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 10), M.white, g, false);
    soap.position.set(0.5, 0.27, -0.02);
    const scrub = box(0.07, 0.05, 0.1, M.blue, g, false);
    scrub.position.set(-0.55, 0.95, -0.24);
    // 수건
    const towel = box(0.06, 0.16, 0.24, M.red, g, false);
    towel.position.set(-0.72, 0.97, -0.3);
    g.position.set(x, 0, -6.85);
    kitchenG.add(g);
    addCollider(x, -6.85, 1.6, 0.75);
    mapBlock(x, -6.85, 1.5, 0.66, '#b6bbc0');
    return g;
  }
  sink(-9.15);
  sink(-7.55);

  // 4도어 스테인리스 냉장고
  const fridge4 = new THREE.Group();
  const f4Body = mesh(rb(1.7, 2.02, 0.84, 0.02, 3), M.steel, fridge4, true);
  f4Body.position.y = 1.02;
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      const dx = i === 0 ? -0.42 : 0.42;
      const dy = j === 0 ? 0.52 : 1.5;
      const door = box(0.8, 0.92, 0.035, M.steel, fridge4, false);
      door.position.set(dx, dy, 0.425);
      const handle = box(0.035, 0.42, 0.05, M.steelDull, fridge4, false);
      handle.position.set(dx + (i === 0 ? 0.33 : -0.33), dy, 0.46);
      const gap = box(0.8, 0.012, 0.01, M.black, fridge4, false);
      gap.position.set(dx, dy - 0.47, 0.435);
    }
  }
  const f4Panel = box(0.34, 0.13, 0.02, M.blackGloss, fridge4, false);
  f4Panel.position.set(0.55, 1.98, 0.43);
  const f4Led = box(0.06, 0.02, 0.01, new THREE.MeshBasicMaterial({ color: 0x66ff99, toneMapped: false }), fridge4, false);
  f4Led.position.set(0.42, 1.98, 0.445);
  // 자석 메모
  const noteColors = [0xf6f4e8, 0xf6f4e8, 0xffe27a, 0xdff0ff];
  for (let i = 0; i < 4; i++) {
    const n = box(0.1 + Math.random() * 0.06, 0.13, 0.004, new THREE.MeshStandardMaterial({ color: noteColors[i], roughness: 0.9 }), fridge4, false);
    n.position.set(-0.62 + i * 0.18, 1.9 - (i % 2) * 0.2, 0.448);
    n.rotation.z = (Math.random() - 0.5) * 0.14;
  }
  fridge4.position.set(-3.25, 0, -6.92);
  kitchenG.add(fridge4);
  addCollider(-3.25, -6.92, 1.78, 0.92);
  mapBlock(-3.25, -6.92, 1.7, 0.84, '#c2c7cc');

  // 1도어 냉장고
  const fridge1 = new THREE.Group();
  const f1Body = mesh(rb(0.62, 1.68, 0.62, 0.02, 3), M.steel, fridge1, true);
  f1Body.position.y = 0.84;
  const f1Door = box(0.56, 1.56, 0.04, M.steel, fridge1, false);
  f1Door.position.set(0, 0.86, 0.31);
  const f1H = box(0.04, 0.5, 0.05, M.steelDull, fridge1, false);
  f1H.position.set(0.22, 1.05, 0.34);
  const f1Sticker = box(0.14, 0.1, 0.004, new THREE.MeshStandardMaterial({ color: 0xe8e2c8, roughness: 0.9 }), fridge1, false);
  f1Sticker.position.set(-0.12, 1.4, 0.335);
  fridge1.position.set(-2.05, 0, -6.95);
  kitchenG.add(fridge1);
  addCollider(-2.05, -6.95, 0.7, 0.7);
  mapBlock(-2.05, -6.95, 0.62, 0.62, '#c2c7cc');

  // 조리대 (선반 3단) + 그릇
  function prepTable(x, z, ry, withBowls = true) {
    const g = new THREE.Group();
    const top = box(1.9, 0.05, 0.8, M.steel, g, true);
    top.position.y = 0.88;
    for (const xx of [-0.88, 0.88]) {
      for (const zz of [-0.34, 0.34]) {
        const leg = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.86, 8), M.steelDull, g, true);
        leg.position.set(xx, 0.43, zz);
      }
    }
    for (const y of [0.28, 0.56]) {
      const s = box(1.86, 0.03, 0.76, M.steel, g, false);
      s.position.y = y;
    }
    if (withBowls) {
      for (let i = 0; i < 3; i++) {
        const b = mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.09, 18), M.steelDull, g, true);
        b.position.set(-0.55 + i * 0.42, 0.95, 0.05);
      }
      const pot = mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.2, 18), M.blackGloss, g, true);
      pot.position.set(0.5, 1.0, -0.1);
      const pan = mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.06, 20), M.blackGloss, g, true);
      pan.position.set(-0.35, 0.61, 0.0);
      const lid = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 20), M.steelDull, g, false);
      lid.position.set(0.05, 0.6, 0.0);
      const tray = box(0.36, 0.04, 0.26, M.steelDull, g, false);
      tray.position.set(-0.6, 0.61, 0.1);
      const basket = mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.17, 14, 1, true), M.white, g, false);
      basket.position.set(0.72, 0.33, 0.2);
    }
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    kitchenG.add(g);
    addCollider(x, z, 1.95 * Math.abs(Math.cos(ry)) + 0.85 * Math.abs(Math.sin(ry)), 1.95 * Math.abs(Math.sin(ry)) + 0.85 * Math.abs(Math.cos(ry)));
    mapBlock(x, z, 1.9, 0.8, '#bdc2c6');
    return g;
  }
  prepTable(-9.3, -4.4, 0);
  prepTable(-4.55, -4.6, 0, true);

  // 웨건 위 큰 스팀 솥 (사진 오른쪽)
  const steamer = new THREE.Group();
  const stTable = box(0.8, 0.05, 0.7, M.steel, steamer, true);
  stTable.position.y = 0.86;
  for (const xx of [-0.35, 0.35]) {
    for (const zz of [-0.3, 0.3]) {
      const leg = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.84, 8), M.steelDull, steamer, true);
      leg.position.set(xx, 0.43, zz);
    }
  }
  const stPot = mesh(new THREE.CylinderGeometry(0.23, 0.2, 0.34, 22), new THREE.MeshStandardMaterial({ color: 0x5c6166, metalness: 0.85, roughness: 0.42 }), steamer, true);
  stPot.position.y = 1.06;
  const stLid = mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.06, 22), M.steelDull, steamer, true);
  stLid.position.y = 1.26;
  const stKnob = mesh(new THREE.SphereGeometry(0.035, 10, 8), M.black, steamer, false);
  stKnob.position.y = 1.31;
  steamer.position.set(-8.1, 0, -6.15);
  steamer.rotation.y = 0.1;
  kitchenG.add(steamer);
  addCollider(-8.1, -6.15, 0.85, 0.75);

  // 빨간 이동식 3단 트롤리 (북쪽 벽, 유리벽 동쪽)
  const trolley = new THREE.Group();
  for (const y of [0.12, 0.42, 0.72]) {
    const s = box(0.62, 0.02, 0.42, M.red, trolley, true);
    s.position.y = y;
  }
  for (const xx of [-0.3, 0.3]) {
    for (const zz of [-0.19, 0.19]) {
      const leg = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.82, 6), M.red, trolley, true);
      leg.position.set(xx, 0.41, zz);
    }
  }
  for (const xx of [-0.3, 0.3]) {
    const rail = box(0.02, 0.02, 0.4, M.red, trolley, false);
    rail.position.set(xx, 0.82, 0);
  }
  trolley.position.set(8.3, 0, -6.85);
  kitchenG.add(trolley);
  addCollider(8.3, -6.85, 0.7, 0.5);
  mapBlock(8.3, -6.85, 0.62, 0.42, '#c9302a');

  // 커피 도구 선반 (4단 화이트, 유리벽 옆)
  const shelf4 = new THREE.Group();
  for (const y of [0.1, 0.55, 1.0, 1.45, 1.9]) {
    const s = box(1.3, 0.03, 0.38, M.white, shelf4, true);
    s.position.y = y;
  }
  for (const xx of [-0.62, 0.62]) {
    for (const zz of [-0.17, 0.17]) {
      const leg = mesh(new THREE.CylinderGeometry(0.013, 0.013, 1.9, 6), M.white, shelf4, false);
      leg.position.set(xx, 0.95, zz);
    }
  }
  // 병·바구니
  for (let i = 0; i < 5; i++) {
    const j = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 10), [M.woodDark, M.blackGloss, M.glassShelf][i % 3], shelf4, false);
    j.position.set(-0.5 + i * 0.24, 1.03, 0);
  }
  for (let i = 0; i < 4; i++) {
    const j = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 10), [M.white, M.woodDark, M.blackGloss][i % 3], shelf4, false);
    j.position.set(-0.45 + i * 0.3, 1.48, 0.02);
  }
  const bucket = mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.24, 14, 1, true), M.white, shelf4, false);
  bucket.position.set(0.3, 2.02, 0);
  shelf4.position.set(6.5, 0, -7.15);
  kitchenG.add(shelf4);
  addCollider(6.5, -7.15, 1.35, 0.45);
  mapBlock(6.5, -7.15, 1.3, 0.38, '#e9e7e2');

  // 주방 바닥 대야·바구니
  const basinBlue = mesh(new THREE.CylinderGeometry(0.23, 0.19, 0.18, 18), M.basinBlue, kitchenG, true);
  basinBlue.position.set(-10.4, 0.09, -6.0);
  const basinRed = mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.17, 18), M.red, kitchenG, false);
  basinRed.position.set(-10.35, 0.26, -6.0);
  const basket = mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.26, 12, 1, true), M.white, kitchenG, false);
  basket.position.set(-4.5, 0.13, -5.9);

  // 쿠쿠 밥솥 3대 (바닥)
  function riceCooker(x, z, ry) {
    const g = new THREE.Group();
    const body = mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.28, 24), M.riceCooker, g, true);
    body.position.y = 0.14;
    const top = mesh(new THREE.CylinderGeometry(0.175, 0.19, 0.09, 24), M.riceCooker, g, true);
    top.position.y = 0.32;
    const lidRing = mesh(new THREE.TorusGeometry(0.13, 0.012, 6, 24), M.steelDark, g, false);
    lidRing.rotation.x = Math.PI / 2;
    lidRing.position.y = 0.365;
    const disp = box(0.08, 0.04, 0.02, M.black, g, false);
    disp.position.set(0.02, 0.25, 0.18);
    const handle = mesh(new THREE.TorusGeometry(0.1, 0.016, 6, 16, Math.PI), M.black, g, false);
    handle.position.set(0, 0.3, -0.02);
    handle.rotation.x = Math.PI / 2;
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    kitchenG.add(g);
    addCollider(x, z, 0.42, 0.42);
    mapBlock(x, z, 0.38, 0.38, '#3a3d41');
  }
  riceCooker(-7.7, -2.9, 0.2);
  riceCooker(-7.2, -2.85, -0.35);
  riceCooker(-6.7, -2.9, 0.5);

  // 서쪽 벽 선반 (냄비·바구니)
  const potShelf = new THREE.Group();
  for (const y of [0.15, 0.62, 1.1]) {
    const s = box(0.7, 0.03, 1.7, M.steel, potShelf, true);
    s.position.y = y;
  }
  for (const zz of [-0.8, 0.8]) {
    for (const xx of [-0.3, 0.3]) {
      const leg = mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.1, 6), M.steelDull, potShelf, false);
      leg.position.set(xx, 0.55, zz);
    }
  }
  for (let i = 0; i < 3; i++) {
    const p = mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.14, 18), M.blackGloss, potShelf, true);
    p.position.set(0, 0.24, -0.5 + i * 0.5);
  }
  const bowlStack = mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.22, 18), M.white, potShelf, false);
  bowlStack.position.set(0, 0.75, 0.3);
  potShelf.position.set(-12.55, 0, -2.4);
  kitchenG.add(potShelf);
  addCollider(-12.55, -2.4, 0.8, 1.75);

  /* ── 빨간 날개 대형 선풍기 (회전) ── */
  function standFan(x, z, ry) {
    const g = new THREE.Group();
    const base = mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.05, 28), M.white, g, true);
    base.position.y = 0.025;
    const pole = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.85, 12), M.white, g, true);
    pole.position.y = 0.47;
    const neck = mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.1, 14), M.white, g, false);
    neck.position.y = 0.92;
    const head = new THREE.Group();
    head.position.y = 1.08;
    // 모터 하우징
    const motor = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.16, 18), M.white, head, true);
    motor.rotation.x = Math.PI / 2;
    motor.position.z = -0.08;
    // 날개 (회전)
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
    // 안전망 (링 + 살)
    const guard = new THREE.Group();
    const ringGeo = [];
    for (const [r, tilt] of [
      [0.34, 0],
      [0.3, 0.02],
      [0.2, 0.03],
      [0.1, 0.04],
    ]) {
      const t = new THREE.TorusGeometry(r, 0.0042, 4, 44);
      const mm = new THREE.Matrix4().makeTranslation(0, 0, tilt);
      t.applyMatrix4(mm);
      ringGeo.push(t);
    }
    const spokes = [];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU;
      const s = tubeGeo(new THREE.Vector3(Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.05), new THREE.Vector3(Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0), 0.0026, 4);
      spokes.push(s);
    }
    const guardMesh = mesh(mergeAll([...ringGeo, ...spokes]), M.steelDull, head, false);
    guardMesh.material = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.85, roughness: 0.35 });
    clickables.push({ mesh: guardMesh, type: 'fan' });
    // 회전축 방향: 정면 +Z (날개는 XY 평면에서 Z축 회전)
    rotor.position.z = 0.02;
    head.rotation.x = 0;
    g.add(head);
    // 조작부
    const ctl = box(0.09, 0.16, 0.05, M.white, g, false);
    ctl.position.set(0, 0.75, 0.03);
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    kitchenG.add(g);
    fans.push({ rotor, group: g, speed: 6.2 });
    addCollider(x, z, 0.62, 0.62);
    return g;
  }
  standFan(-3.35, -5.35, Math.PI + 0.25);
  standFan(-9.9, -5.55, Math.PI - 0.4);
  standFan(7.35, 5.35, 0.15);

  /* ══════════════════ 유리 중문 벽 (북쪽) ══════════════════ */
  const GX0 = -1.2,
    GX1 = 5.6;
  const glassWall = new THREE.Group();
  glassWall.position.set(0, 0, NZ + 0.06);
  const gwTop = box(GX1 - GX0, 0.12, 0.18, frameMat, glassWall, true);
  gwTop.position.set((GX0 + GX1) / 2, 2.98, 0);
  const gwBot = box(GX1 - GX0, 0.06, 0.18, frameMat, glassWall, true);
  gwBot.position.set((GX0 + GX1) / 2, 0.03, 0);
  // 상단 유리(환기창 느낌)
  const transom = mesh(new THREE.PlaneGeometry(GX1 - GX0 - 0.1, 0.28), M.frost, glassWall, false, false);
  transom.position.set((GX0 + GX1) / 2, 2.82, 0);
  const mullions = [-1.2, 0.2, 1.6, 3.0, 4.4, 5.6];
  for (const x of mullions) {
    const p = box(0.06, 2.95, 0.16, frameMat, glassWall, true);
    p.position.set(x, 1.5, 0);
  }
  const openings = [
    [0.2, 1.6],
    [3.0, 4.4],
  ];
  // 고정 패널
  for (const [a, b] of [
    [-1.2, 0.2],
    [1.6, 3.0],
    [4.4, 5.6],
  ]) {
    const p = mesh(new THREE.PlaneGeometry(b - a - 0.1, 2.9), M.frost, glassWall, false, false);
    p.position.set((a + b) / 2, 1.48, 0);
    const rail = box(b - a, 0.05, 0.1, frameMat, glassWall, false);
    rail.position.set((a + b) / 2, 1.02, 0);
  }
  for (const [a, b] of openings) {
    const panels = [];
    const w = (b - a) / 2;
    for (let i = 0; i < 2; i++) {
      const p = new THREE.Group();
      const gw = w - 0.05;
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
      // 손잡이
      const handle = box(0.035, 0.9, 0.06, frameMat, p, true);
      const hx = i === 0 ? gw / 2 - 0.12 : -gw / 2 + 0.12;
      handle.position.set(hx, 1.25, 0.07);
      p.position.set(a + w / 2 + (i === 0 ? 0 : 0) + (i === 0 ? -w / 2 : w / 2), 0, 0);
      // 닫힌 위치: a+w/2, 열린 위치: 중앙에서 바깥으로
      const closedX = a + (i === 0 ? w / 2 : w * 1.5);
      const openX = closedX + (i === 0 ? -w + 0.06 : w - 0.06);
      p.position.x = closedX;
      glassWall.add(p);
      panels.push({ obj: p, closedX, openX });
      clickables.push({ mesh: glassP, type: 'door' });
      clickables.push({ mesh: fTop, type: 'door' });
      clickables.push({ mesh: fBot, type: 'door' });
      clickables.push({ mesh: handle, type: 'door' });
    }
    doorSets.push({ panels, open: false });
  }
  // 비상구 유도등
  const exitSign = mesh(new THREE.PlaneGeometry(0.7, 0.21), M.exit, glassWall, false, false);
  exitSign.position.set(2.2, 3.02, 0.24);
  const exitBox = box(0.72, 0.23, 0.06, M.panelFrame, glassWall, false);
  exitBox.position.set(2.2, 3.02, 0.2);
  world.add(glassWall);
  // 유리벽 통행 차단 (복도·화장실 없음)
  colliders.push({ x1: GX0 - 0.2, x2: GX1 + 0.2, z1: NZ - 0.4, z2: NZ + 0.2, on: true });
  api.doorCollider = colliders[colliders.length - 1];
  // 전실 뒤쪽 벽
  colliders.push({ x1: GX0 - 0.45, x2: GX1 + 0.45, z1: -8.35, z2: -8.05, on: true });
  api.doorsOpen = false;

  // 중문 너머 어두운 전실 (복도·화장실은 만들지 않는다)
  const vest = new THREE.Group();
  const vFloor = mesh(new THREE.PlaneGeometry(GX1 - GX0 + 0.6, 1.1), M.marble, vest, false, true);
  vFloor.rotation.x = -Math.PI / 2;
  vFloor.position.set((GX0 + GX1) / 2, 0.01, NZ - 0.6);
  const vWall = box(GX1 - GX0 + 0.6, 3.1, 0.12, M.marble, vest, true);
  vWall.position.set((GX0 + GX1) / 2, 1.55, NZ - 1.15);
  const vSideL = box(0.12, 3.1, 1.2, M.marble, vest, true);
  vSideL.position.set(GX0 - 0.2, 1.55, NZ - 0.6);
  const vSideR = box(0.12, 3.1, 1.2, M.marble, vest, true);
  vSideR.position.set(GX1 + 0.2, 1.55, NZ - 0.6);
  const vCeil = box(GX1 - GX0 + 0.6, 0.1, 1.2, M.ceiling, vest, false);
  vCeil.position.set((GX0 + GX1) / 2, 2.62, NZ - 0.6);
  const vLight = box(0.5, 0.02, 0.12, M.panel, vest, false);
  vLight.position.set((GX0 + GX1) / 2, 2.55, NZ - 0.6);
  const vPl = new THREE.PointLight(0xffeacc, 1.4, 5, 2);
  vPl.position.set((GX0 + GX1) / 2, 2.3, NZ - 0.7);
  vest.add(vPl);
  world.add(vest);

  /* ══════════════════ 실외: 빨간 지붕 마을 ══════════════════ */
  const ext = exteriorG;
  const groundMat = new THREE.MeshStandardMaterial({ map: tex.ground.map, color: 0xa9b09c, roughness: 1 });
  const groundExt = mesh(new THREE.PlaneGeometry(240, 240), groundMat, ext, false, true);
  groundExt.rotation.x = -Math.PI / 2;
  groundExt.position.set(0, -0.08, 50);

  // 창 밖 콘크리트 마당과 길
  const pad = mesh(new THREE.PlaneGeometry(80, 6.2), new THREE.MeshStandardMaterial({ color: 0x9c9c98, roughness: 1 }), ext, false, true);
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(0, -0.02, 10.6);
  const road = mesh(new THREE.PlaneGeometry(140, 7), new THREE.MeshStandardMaterial({ color: 0x6e7174, roughness: 1 }), ext, false, true);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, -0.03, 20);
  const laneMat = new THREE.MeshStandardMaterial({ color: 0xd6d2c4, roughness: 0.95 });
  for (let i = -5; i <= 5; i++) {
    const l = mesh(new THREE.PlaneGeometry(3, 0.14), laneMat, ext, false, false);
    l.rotation.x = -Math.PI / 2;
    l.position.set(i * 9, -0.02, 20);
  }

  const roofMat = new THREE.MeshStandardMaterial({ map: tex.roof.map, roughness: 0.74, metalness: 0.02, emissive: 0x391410, emissiveIntensity: 0.35 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd1, roughness: 0.93, emissive: 0x3a3730, emissiveIntensity: 0.18 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xefeae0, roughness: 0.9 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x3a4650, roughness: 0.16, metalness: 0.55, envMapIntensity: 1.3 });
  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x8e3025, roughness: 0.7 });

  function house(x, z, w, d, h, ry = 0) {
    const g = new THREE.Group();
    const wall = mesh(new THREE.BoxGeometry(w, h, d), wallMat, g, true, true);
    wall.position.y = h / 2;
    // 기와지붕 (양쪽 경사 + 용마루)
    const rh = Math.min(1.35, w * 0.26);
    const half = w / 2 + 0.34;
    const slope = Math.hypot(half, rh);
    const ang = Math.atan2(rh, half);
    for (const sgn of [-1, 1]) {
      const slab = mesh(new THREE.BoxGeometry(slope, 0.12, d + 0.85), roofMat, g, true, true);
      slab.position.set((sgn * half) / 2, h + rh / 2, 0);
      slab.rotation.z = -sgn * ang;
      // 처마 끝 두께
      const eave = mesh(new THREE.BoxGeometry(0.16, 0.16, d + 0.9), ridgeMat, g, false, false);
      eave.position.set((sgn * (half + 0.02)) / 1, h - 0.02, 0);
    }
    const ridge = mesh(new THREE.CylinderGeometry(0.09, 0.09, d + 0.95, 8), ridgeMat, g, false, true);
    ridge.rotation.x = Math.PI / 2;
    ridge.position.set(0, h + rh, 0);
    // 창문·현관
    for (let i = 0; i < 3; i++) {
      const wx = -w / 3 + i * (w / 3);
      const wf = box(0.8, 0.9, 0.06, trimMat, g, false);
      wf.position.set(wx, h * 0.62, d / 2 + 0.03);
      const wn = mesh(new THREE.PlaneGeometry(0.66, 0.76), winMat, g, false, false);
      wn.position.set(wx, h * 0.62, d / 2 + 0.07);
      const mull = box(0.03, 0.76, 0.02, trimMat, g, false);
      mull.position.set(wx, h * 0.62, d / 2 + 0.08);
    }
    const door = box(0.86, 1.9, 0.07, new THREE.MeshStandardMaterial({ color: 0x4b3c31, roughness: 0.82 }), g, false);
    door.position.set(w / 4, 0.95, d / 2 + 0.05);
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    ext.add(g);
  }
  house(-9, 21, 6.5, 5.5, 2.4, 0.04);
  house(0.5, 23.5, 7.5, 6, 2.2, -0.03);
  house(9, 20.5, 6, 5, 2.5, 0.07);
  house(17.5, 22, 7, 5.5, 2.5, 0.09);
  house(-18, 23, 7, 6, 2.6, -0.06);
  house(-2, 31, 8, 7, 2.9, 0.02);
  house(-13, 33, 7, 6, 2.8, 0.03);
  house(13, 32, 8, 6.5, 3.0, -0.04);
  house(24, 33, 7, 6, 2.9, 0.05);
  // 가까운 쪽 낮은 담장
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0xc9c3b6, roughness: 0.95 });
  const fence = box(60, 0.55, 0.22, fenceMat, ext, true, false);
  fence.position.set(0, 0.28, 9.8);
  const fenceTop = box(60, 0.09, 0.34, trimMat, ext, false);
  fenceTop.position.set(0, 0.58, 9.8);

  // 나무
  const treeMat = new THREE.MeshStandardMaterial({ color: 0x4f6d46, roughness: 1 });
  const treeMat2 = new THREE.MeshStandardMaterial({ color: 0x5d7d4f, roughness: 1 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x584431, roughness: 1 });
  function tree(x, z, s = 1) {
    const g = new THREE.Group();
    const tr = mesh(new THREE.CylinderGeometry(0.12 * s, 0.19 * s, 1.9 * s, 7), trunkMat, g, true);
    tr.position.y = 0.95 * s;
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
  tree(-15, 12.4, 0.95);
  tree(22, 12.8, 1.1);
  tree(-4.5, 12.3, 0.8);
  tree(12.5, 12.6, 0.85);
  tree(30, 18, 1.2);
  tree(-26, 20, 1.1);

  // 전봇대 + 전선
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x8d8a83, roughness: 0.95 });
  const pole = mesh(new THREE.CylinderGeometry(0.1, 0.14, 8, 8), poleMat, ext, true);
  pole.position.set(-6, 4, 13.2);
  const cross = box(1.5, 0.1, 0.1, poleMat, ext, false);
  cross.position.set(-6, 7.2, 13.2);
  const wireMat = new THREE.LineBasicMaterial({ color: 0x2b2b2b, transparent: true, opacity: 0.55 });
  for (let k = 0; k < 3; k++) {
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const x = -6 + (i / 14) * 22;
      pts.push(new THREE.Vector3(x, 7.05 - k * 0.22 - Math.sin((i / 14) * Math.PI) * 0.55, 13.2 + k * 0.1));
    }
    ext.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
  }

  // 먼 산
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x6e7d68, roughness: 1 });
  for (let i = 0; i < 5; i++) {
    const h = mesh(new THREE.SphereGeometry(34 + i * 7, 14, 9), hillMat, ext, false, true);
    h.scale.y = 0.2;
    h.position.set(-60 + i * 32, -2, 95 + (i % 2) * 22);
  }

  ext.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = true;
    }
  });

  /* ══════════════════ 조명 ══════════════════ */
  const hemi = new THREE.HemisphereLight(0xeaf2fa, 0x8f887c, 0.9);
  scene.add(hemi);
  api.hemi = hemi;

  const sun = new THREE.DirectionalLight(0xfff0d4, 4.6);  sun.position.set(16, 17, 28);
  sun.target.position.set(-1, 0, -2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -26;
  sun.shadow.camera.right = 26;
  sun.shadow.camera.top = 20;
  sun.shadow.camera.bottom = -20;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 80;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.028;
  sun.shadow.radius = 2.2;
  scene.add(sun);
  scene.add(sun.target);
  api.sun = sun;

  // 창으로 들어오는 부드러운 자연광 (그림자는 없지만 벽·바닥에 결이 생긴다)
  RectAreaLightUniformsLib.init();
  const winLight = new THREE.RectAreaLight(0xfff3e0, 3.6, 22, 1.75);
  winLight.position.set(0, 1.8, 7.2);
  winLight.lookAt(0, 1.5, -3);
  scene.add(winLight);
  const northLight = new THREE.RectAreaLight(0xdcebff, 1.6, 6.6, 2.2);
  northLight.position.set(2.2, 1.7, -7.2);
  northLight.lookAt(2.2, 1.3, 0);
  scene.add(northLight);
  api.areaLights = [winLight, northLight];

  const amb = new THREE.AmbientLight(0xdfe8f0, 0.12);

  // 바깥(북향 벽면)을 채우는 하늘광 — 창밖이 검게 죽지 않게
  const skyFill = new THREE.DirectionalLight(0xdfeaf6, 1.35);
  skyFill.position.set(-6, 8, -22);
  skyFill.target.position.set(0, 1, 16);
  scene.add(skyFill);
  scene.add(skyFill.target);
  scene.add(amb);
  api.amb = amb;

  // 천장 패널 자리의 실내광
  const points = [];
  const lightSpots = [
    [-8.2, -3.4],
    [-8.2, 3.0],
    [0.2, -2.6],
    [0.2, 3.4],
    [8.4, -2.0],
    [8.4, 3.6],
    [-11.4, 1.2],
    [11.2, 0.2],
  ];
  for (const [x, z] of lightSpots) {
    const p = new THREE.PointLight(0xffeeda, 2.6, 17, 2);
    p.position.set(x, ROOM.h - 0.52, z);
    scene.add(p);
    points.push(p);
  }
  api.lights.points = points;

  // 천장을 숨긴 드론 뷰에서 내부를 밝히는 위쪽 광
  const topLight = new THREE.DirectionalLight(0xfff6ea, 0);
  topLight.position.set(3, 24, 5);
  topLight.target.position.set(0, 0, 0);
  scene.add(topLight);
  scene.add(topLight.target);
  api.topLight = topLight;
  api.lights.ambientDay = 3.2;

  // 스카이 (파노라마 그라디언트)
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
    // 태양
    const sx = W * 0.72,
      sy = H * 0.36;
    const glow = g.createRadialGradient(sx, sy, 0, sx, sy, 180);
    glow.addColorStop(0, evening ? 'rgba(255,214,150,0.95)' : 'rgba(255,255,240,0.9)');
    glow.addColorStop(0.25, evening ? 'rgba(255,180,110,0.4)' : 'rgba(255,250,225,0.35)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
    // 구름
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
  scene.fog = new THREE.Fog(0xdce6ec, 55, 170);

  /* ── 접줍 그림자 (가구가 바닥에 붙어 보이게) ── */
  const blobGeos = [];
  function blob(x, z, w, d) {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(x, 0.013, z);
    blobGeos.push(g);
  }
  for (const t of tableList) blob(t.x, t.z, 2.1, 1.25);
  blob(11.95, 1.0, 1.7, 5.7);
  blob(11.0, -6.92, 3.8, 1.2);
  blob(10.9, -5.45, 1.2, 0.8);
  blob(9.2, -2.7, 1.25, 1.25);
  blob(8.4, 1.15, 1.05, 1.05);
  blob(8.5, 5.5, 1.05, 1.05);
  blob(10.6, 6.15, 1.05, 1.05);
  blob(11.3, 3.85, 0.95, 1.45);
  blob(-3.25, -6.92, 2.0, 1.1);
  blob(-2.05, -6.95, 0.9, 0.9);
  blob(-9.15, -6.85, 1.8, 0.9);
  blob(-7.55, -6.85, 1.8, 0.9);
  blob(-11.55, -6.9, 2.0, 1.1);
  blob(-9.3, -4.4, 2.1, 1.0);
  blob(-4.55, -4.6, 2.1, 1.0);
  const blobMesh = new THREE.Mesh(
    mergeAll(blobGeos),
    new THREE.MeshBasicMaterial({
      map: tex.blob,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      toneMapped: false,
    })
  );
  blobMesh.renderOrder = 2;
  world.add(blobMesh);

  /* ── 스팟(이동 지점) ── */
  api.spots = {
    all: { walk: [7.2, 4.6, 1.42, -0.03], orbit: [[0, 1.1, 0], 30, 0.72, 1.02] },
    cafe: { walk: [7.3, 0.2, -2.0, 0.0], orbit: [[11.4, 1.2, 0.6], 10.5, -1.15, 1.12] },
    dining: { walk: [-6.2, 5.8, -1.37, -0.03], orbit: [[-0.6, 0.9, 2.2], 17, 2.0, 0.95] },
    kitchen: { walk: [-5.9, -3.3, 0.92, -0.04], orbit: [[-9.6, 1.0, -5.0], 12, 2.35, 1.05] },
    door: { walk: [1.9, -3.0, 0.03, 0.02], orbit: [[2.2, 1.6, -7.0], 10, 0.15, 1.15] },
  };

  api.materials = M;
  api.map.room = { minX: ROOM.minX, maxX: ROOM.maxX, minZ: ROOM.minZ, maxZ: ROOM.maxZ };
  return api;
}
