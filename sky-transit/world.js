/* 하늘열차 3D — 인도 위 하늘 정거장 · 1층 차도 · 2층 하늘선로 (두 개 노선) */
import * as THREE from './three.module.js';
import {
  makeSky, makeRoadBase, makeLaneMarks, makeSidewalk, makeFacade, makeStationSign,
  makeLED, makeShopSign, makeGrass, makeConcrete,
} from './textures.js';
import { mergeGeometries } from './BufferGeometryUtils.js';

/* ── 단면 좌표 (m) ──
   Z 음수 = 건물·도로 반대편 / 6~16.6 = 인도 / 2층 하늘 정거장은 인도 바로 위 */
export const ROAD = { z0: -7.4, z1: 6.0 };
export const WALK = { z0: 6.0, z1: 16.6 };
export const DECK = { y: 5.2, thick: 0.42, z0: 6.5, z1: 16.1 };
export const TRACK = { a: 9.5, b: 12.4, gauge: 1.45 };
export const RAIL_TOP = DECK.y + 0.31;

export const ROUTES = {
  A: {
    id: 'A',
    label: '산내IC ↔ 봉안리(세종 맥날 DT)',
    sub: '산내IC · 옥계동 · 가오동 · 판암 · 대동역 · 대전역 · 복합터미널 · 한남대 · 세종 정부청사 · 풍요로운 교회 · 고운동 · 맥도날드 DT점',
    x0: -70,
    x1: 915,
    zBase: 0,
    stations: [
      { land: 'ic', name: '산내IC', en: 'Sannae IC', x: 0 },
      { land: 'apart', name: '옥계동', en: 'Okgye-dong', x: 74 },
      { land: 'shops', name: '가오동', en: 'Gao-dong', x: 152 },
      { land: 'plaza', name: '판암', en: 'Panam', x: 224 },
      { land: 'subway', name: '대동역', en: 'Daedong Stn.', x: 292 },
      { land: 'ktx', name: '대전역', en: 'Daejeon Stn.', x: 372 },
      { land: 'terminal', name: '복합터미널', en: 'Bus Terminal', x: 446 },
      { land: 'campus', name: '한남대', en: 'Hannam Univ.', x: 534 },
      { land: 'gov', name: '세종 정부청사', en: 'Sejong Gov.', x: 632 },
      { land: 'church', name: '풍요로운 교회', en: 'Church', x: 708 },
      { land: 'resid', name: '고운동', en: 'Goun-dong', x: 780 },
      { land: 'mcd', name: '세종 맥도날드 DT점', en: "McDonald's DT", x: 854 },
    ],
  },
  B: {
    id: 'B',
    label: '대전정부청사 ↔ 정부세종청사',
    sub: '대전정부청사 · 유성온천 · 반석 · 외삼 · 금남 · 세종터미널 · 나성 · 정부세종청사',
    x0: -60,
    x1: 700,
    zBase: -430,
    stations: [
      { land: 'govDaejeon', name: '대전정부청사', en: 'Daejeon Gov.', x: 0 },
      { land: 'onsen', name: '유성온천', en: 'Yuseong Oncheon', x: 88 },
      { land: 'banseok', name: '반석', en: 'Banseok', x: 172 },
      { land: 'oesam', name: '외삼', en: 'Oesam', x: 256 },
      { land: 'geumnam', name: '금남', en: 'Geumnam', x: 342 },
      { land: 'sejongTerminal', name: '세종터미널', en: 'Sejong Terminal', x: 432 },
      { land: 'naseong', name: '나성', en: 'Naseong', x: 520 },
      { land: 'govSejong', name: '정부세종청사', en: 'Sejong Gov.', x: 612 },
    ],
  },
};

const PALETTE = [0xe4572e, 0x2e86ab, 0xf2c53d, 0x6a4c93, 0x3f8f5a, 0xc44569, 0x475b63, 0xd98c33];

function archGeometry(len, span, rise, seg = 10) {
  const g = new THREE.PlaneGeometry(len, span, 1, seg);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const t = (z + span / 2) / span;          // 0..1
    pos.setY(i, Math.sin(Math.PI * t) * rise);
  }
  g.computeVertexNormals();
  return g;
}

/* 정적 메시를 재질별로 합쳐 드로우 콜을 줄인다 (모바일 프레임 확보) */
function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const removeList = [];

  const walk = (o) => {
    if (o.userData && o.userData.noMerge) return;
    if (o.isMesh && !o.isInstancedMesh && o.geometry && o.material && !Array.isArray(o.material)) {
      let g = o.geometry.clone();
      if (g.index) g = g.toNonIndexed();
      if (!g.getAttribute('uv')) {
        const n = g.getAttribute('position').count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      }
      for (const name of Object.keys(g.attributes)) {
        if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      }
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      const key = o.material.uuid;
      if (!buckets.has(key)) buckets.set(key, { mat: o.material, geos: [], cast: false, recv: false });
      const b = buckets.get(key);
      b.geos.push(g);
      b.cast = b.cast || o.castShadow;
      b.recv = b.recv || o.receiveShadow;
      removeList.push(o);
    }
    for (const c of o.children.slice()) walk(c);
  };
  walk(root);

  for (const o of removeList) {
    if (o.parent) o.parent.remove(o);
    o.geometry.dispose?.();
  }
  for (const b of buckets.values()) {
    if (!b.geos.length) continue;
    let geo;
    try {
      geo = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    } catch (e) {
      geo = null;
    }
    if (!geo) {
      for (const g of b.geos) {
        const m = new THREE.Mesh(g, b.mat);
        m.castShadow = b.cast;
        m.receiveShadow = b.recv;
        root.add(m);
      }
      continue;
    }
    const mesh = new THREE.Mesh(geo, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.recv;
    mesh.frustumCulled = false;
    root.add(mesh);
    for (const g of b.geos) if (g !== geo) g.dispose?.();
  }
}

export function buildWorld(scene, aniso, opts = {}) {
  const mobile = !!opts.mobile;
  const tex = {
    skyDay: makeSky('day'),
    skySunset: makeSky('sunset'),
    skyNight: makeSky('night'),
    road: makeRoadBase(aniso),
    marks: makeLaneMarks(aniso),
    walk: makeSidewalk(aniso),
    grass: makeGrass(aniso),
    concrete: makeConcrete(aniso),
  };
  tex.road.repeat.set(1, 4);
  tex.marks.repeat.set(1, 4);
  tex.walk.repeat.set(8, 1);
  tex.grass.repeat.set(50, 30);
  tex.concrete.repeat.set(2, 2);

  const glow = [];
  const signs = [];
  const windows = [];
  const lamps = [];

  const M = {
    asphalt: new THREE.MeshStandardMaterial({ map: tex.road, roughness: 0.94, metalness: 0.02 }),
    marks: new THREE.MeshStandardMaterial({
      map: tex.marks, transparent: true, roughness: 0.8, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
    walk: new THREE.MeshStandardMaterial({ map: tex.walk, roughness: 0.92 }),
    grass: new THREE.MeshStandardMaterial({ map: tex.grass, roughness: 1 }),
    concrete: new THREE.MeshStandardMaterial({ map: tex.concrete, roughness: 0.86 }),
    deck: new THREE.MeshStandardMaterial({ color: 0x454d55, roughness: 0.84, metalness: 0.16 }),
    deckTop: new THREE.MeshStandardMaterial({ color: 0x5a636b, roughness: 0.9 }),
    deckEdge: new THREE.MeshStandardMaterial({ color: 0xd4d9dd, roughness: 0.55, metalness: 0.28 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xa8b2ba, roughness: 0.36, metalness: 0.85 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.5, metalness: 0.7 }),
    rail: new THREE.MeshStandardMaterial({ color: 0xc6d2d9, roughness: 0.22, metalness: 1 }),
    sleeper: new THREE.MeshStandardMaterial({ color: 0x6c7378, roughness: 0.9 }),
    ballast: new THREE.MeshStandardMaterial({ color: 0x585d61, roughness: 1 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xbfe9f4, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false,
    }),
    archGlass: new THREE.MeshPhysicalMaterial({
      color: 0xa9dcef, roughness: 0.1, metalness: 0.12, transparent: true, opacity: 0.44,
      side: THREE.DoubleSide, depthWrite: false, clearcoat: 0.6,
    }),
    white: new THREE.MeshStandardMaterial({ color: 0xe9edf0, roughness: 0.55 }),
    cream: new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.8 }),
    brick: new THREE.MeshStandardMaterial({ color: 0x8d5f4c, roughness: 0.9 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1d2227, roughness: 0.7 }),
    green: new THREE.MeshStandardMaterial({ color: 0x4f7a4a, roughness: 0.95 }),
    greenRoof: new THREE.MeshStandardMaterial({ color: 0x5f8f58, roughness: 0.95 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf2c53d, roughness: 0.6 }),
    red: new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.65 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x2f5f9e, roughness: 0.6 }),
    tactile: new THREE.MeshStandardMaterial({ color: 0xe8c24a, roughness: 0.7 }),
    water: new THREE.MeshStandardMaterial({ color: 0x2f6f8a, roughness: 0.15, metalness: 0.35 }),
  };
  const cyan = (i = 0.7) => {
    const m = new THREE.MeshStandardMaterial({
      color: 0x1b6b7c, emissive: 0x36e2ff, emissiveIntensity: i, roughness: 0.4, metalness: 0.2,
    });
    glow.push(m);
    return m;
  };
  M.cyan = cyan(0.7);
  M.cyanSoft = cyan(0.5);
  M.lampHead = (() => {
    const m = new THREE.MeshStandardMaterial({ color: 0x2a2f33, emissive: 0xffe9b8, emissiveIntensity: 0.14, roughness: 0.4 });
    lamps.push(m);
    return m;
  })();
  const signMat = (map, inten = 0.2) => {
    const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: inten, roughness: 0.5 });
    signs.push(m);
    return m;
  };

  /* 조명 */
  const hemi = new THREE.HemisphereLight(0xdfeefc, 0x54574d, 1.0);
  scene.add(hemi);
  const amb = new THREE.AmbientLight(0xffffff, 0.26);
  scene.add(amb);
  const sun = new THREE.DirectionalLight(0xfff2da, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -80; sc.right = 80; sc.top = 80; sc.bottom = -80; sc.near = 1; sc.far = 300;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);

  const facadeCache = new Map();
  const facadeMat = (style, ry) => {
    const key = `${style}-${ry}`;
    if (facadeCache.has(key)) return facadeCache.get(key);
    const f = makeFacade(style, aniso);
    f.map.repeat.set(2, ry);
    f.emissive.repeat.set(2, ry);
    const m = new THREE.MeshStandardMaterial({
      map: f.map, emissiveMap: f.emissive, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.78,
    });
    windows.push(m);
    facadeCache.set(key, m);
    return m;
  };

  /* ══════════════ 한 노선(회랑) 짓기 ══════════════ */
  function buildCorridor(cfg) {
    const root = new THREE.Group();
    root.position.z = cfg.zBase;
    scene.add(root);

    const X0 = cfg.x0;
    const X1 = cfg.x1;
    const spanX = X1 - X0;
    const midX = (X0 + X1) / 2;
    const stations = [];
    const treeSpots = [];

    const box = (w, h, d, mat, x, y, z, parent = root, shadow = false) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (shadow) m.castShadow = true;
      parent.add(m);
      return m;
    };
    const plane = (w, h, mat, x, y, z, parent = root) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    const addTree = (x, z, s = 1) => treeSpots.push([x, z, s]);

    /* ── 바닥 · 도로 · 인도 ── */
    const gp = plane(spanX + 220, 300, M.grass, midX, -0.03, 0);
    gp.rotation.x = -Math.PI / 2;
    const groundTex = tex.concrete.clone();
    groundTex.needsUpdate = true;
    groundTex.repeat.set(60, 40);
    gp.material = new THREE.MeshStandardMaterial({ map: groundTex, color: 0x9aa096, roughness: 1 });
    // 건물 앞 광장 (인도 바깥쪽)
    const fore = plane(spanX, 16, M.walk, midX, 0.015, 25);
    fore.rotation.x = -Math.PI / 2;
    fore.receiveShadow = true;

    const road = plane(spanX, ROAD.z1 - ROAD.z0, M.asphalt, midX, 0, (ROAD.z0 + ROAD.z1) / 2);
    road.rotation.x = -Math.PI / 2;
    road.receiveShadow = true;
    road.material = M.asphalt;
    const marks = plane(spanX, ROAD.z1 - ROAD.z0, M.marks, midX, 0.012, (ROAD.z0 + ROAD.z1) / 2);
    marks.rotation.x = -Math.PI / 2;
    marks.renderOrder = 1;

    box(spanX, 0.2, 0.45, M.deckEdge, midX, 0.1, ROAD.z0 - 0.22);
    box(spanX, 0.2, 0.45, M.deckEdge, midX, 0.1, ROAD.z1 + 0.22);

    const walkNear = plane(spanX, WALK.z1 - WALK.z0, M.walk, midX, 0.02, (WALK.z0 + WALK.z1) / 2);
    walkNear.rotation.x = -Math.PI / 2;
    walkNear.receiveShadow = true;
    const walkFar = plane(spanX, 4.4, M.walk, midX, 0.02, ROAD.z0 - 0.45 - 2.2);
    walkFar.rotation.x = -Math.PI / 2;
    walkFar.receiveShadow = true;
    // 인도 경계 블록
    box(spanX, 0.06, 0.3, M.deckEdge, midX, 0.04, WALK.z1 - 0.15);

    /* ── 2층 상판 (인도 바로 위) ── */
    const deck = box(spanX, DECK.thick, DECK.z1 - DECK.z0, M.deck, midX, DECK.y - DECK.thick / 2, (DECK.z0 + DECK.z1) / 2, root, true);
    deck.receiveShadow = true;
    const deckTop = plane(spanX, DECK.z1 - DECK.z0 - 0.1, M.deckTop, midX, DECK.y + 0.005, (DECK.z0 + DECK.z1) / 2);
    deckTop.rotation.x = -Math.PI / 2;
    deckTop.receiveShadow = true;
    box(spanX, 0.14, 0.2, M.deckEdge, midX, DECK.y + 0.03, DECK.z0 + 0.1);
    box(spanX, 0.14, 0.2, M.deckEdge, midX, DECK.y + 0.03, DECK.z1 - 0.1);

    // 난간 (유리 + 레일 + LED)
    for (const z of [DECK.z0 + 0.06, DECK.z1 - 0.06]) {
      box(spanX, 0.9, 0.05, M.glass, midX, DECK.y + 0.62, z);
      box(spanX, 0.07, 0.12, M.steel, midX, DECK.y + 1.1, z);
      box(spanX, 0.05, 0.06, M.cyanSoft, midX, DECK.y + 1.16, z);
    }
    {
      const g = new THREE.BoxGeometry(0.09, 1.04, 0.09);
      const n = Math.ceil(spanX / 3.2) * 2 + 2;
      const inst = new THREE.InstancedMesh(g, M.steel, n);
      const mtx = new THREE.Matrix4();
      let i = 0;
      for (let x = X0; x <= X1 && i + 1 < n; x += 3.2) {
        mtx.makeTranslation(x, DECK.y + 0.55, DECK.z0 + 0.06);
        inst.setMatrixAt(i++, mtx);
        mtx.makeTranslation(x, DECK.y + 0.55, DECK.z1 - 0.06);
        inst.setMatrixAt(i++, mtx);
      }
      inst.count = i;
      root.add(inst);
    }
    // 상판 밑 조명
    box(spanX, 0.08, 0.14, M.cyanSoft, midX, DECK.y - DECK.thick - 0.03, DECK.z0 + 0.35);
    box(spanX, 0.08, 0.14, M.cyanSoft, midX, DECK.y - DECK.thick - 0.03, DECK.z1 - 0.35);

    /* ── 교각 (인도 위, 인도 폭을 크게 먹지 않는 슬림 기둥) ── */
    {
      const colGeo = new THREE.BoxGeometry(0.85, DECK.y - DECK.thick, 0.85);
      const headGeo = new THREE.BoxGeometry(0.8, 0.55, 7.2);
      for (let x = X0 + 16; x < X1; x += 21) {
        const c = new THREE.Mesh(colGeo, M.concrete);
        c.position.set(x, (DECK.y - DECK.thick) / 2, 11.3);
        c.castShadow = true;
        c.receiveShadow = true;
        root.add(c);
        const h = new THREE.Mesh(headGeo, M.concrete);
        h.position.set(x, DECK.y - DECK.thick - 0.28, 11.3);
        h.castShadow = true;
        root.add(h);
        box(0.42, 0.5, 0.06, M.cyanSoft, x, 1.5, 11.74);
      }
    }

    /* ── 선로 두 가지 모습: 하늘열차(레일) / 광역전기버스(고무바퀴 도로) ── */
    const railGroup = new THREE.Group();
    const busGroup = new THREE.Group();
    railGroup.userData.noMerge = true;
    busGroup.userData.noMerge = true;
    root.add(railGroup);
    root.add(busGroup);

    for (const z of [TRACK.a, TRACK.b]) {
      // 열차 선로
      const bed = box(spanX, 0.15, 2.55, M.ballast, midX, DECK.y + 0.075, z, railGroup);
      bed.receiveShadow = true;
      for (const s of [-1, 1]) {
        box(spanX, 0.14, 0.09, M.rail, midX, DECK.y + 0.22, z + (s * TRACK.gauge) / 2, railGroup);
      }
      box(spanX, 0.02, 0.09, M.cyanSoft, midX, DECK.y + 0.16, z, railGroup);
      const sg = new THREE.BoxGeometry(0.26, 0.07, 2.0);
      const count = Math.floor(spanX / 1.2);
      const inst = new THREE.InstancedMesh(sg, M.sleeper, count);
      const mtx = new THREE.Matrix4();
      for (let i = 0; i < count; i++) {
        mtx.makeTranslation(X0 + i * 1.2, DECK.y + 0.17, z);
        inst.setMatrixAt(i, mtx);
      }
      inst.receiveShadow = true;
      railGroup.add(inst);

      // 버스 전용 주행로 (매끈한 노면 + 차선)
      const lane = box(spanX, 0.08, 2.75, M.asphalt, midX, DECK.y + 0.04, z, busGroup);
      lane.receiveShadow = true;
      box(spanX, 0.02, 0.12, M.deckEdge, midX, DECK.y + 0.09, z - 1.28, busGroup);
      box(spanX, 0.02, 0.12, M.deckEdge, midX, DECK.y + 0.09, z + 1.28, busGroup);
      // 점선 (짧은 조각 반복)
      {
        const g2 = new THREE.BoxGeometry(2.4, 0.02, 0.1);
        const n = Math.floor(spanX / 8);
        const inst2 = new THREE.InstancedMesh(g2, M.cyanSoft, n);
        const m2 = new THREE.Matrix4();
        for (let i = 0; i < n; i++) {
          m2.makeTranslation(X0 + i * 8 + 3, DECK.y + 0.09, z);
          inst2.setMatrixAt(i, m2);
        }
        busGroup.add(inst2);
      }
    }
    busGroup.visible = false;

    /* ── 12개(노선별) 하늘 정거장 ── */
    const archGeo = archGeometry(26, DECK.z1 - DECK.z0 + 0.9, 1.05, 12);
    cfg.stations.forEach((st, idx) => {
      const next = cfg.stations[idx + 1] || cfg.stations[idx - 1];
      const g = new THREE.Group();
      g.position.x = st.x;
      root.add(g);
      const D = DECK.y;

      // 승강장 (상판 위 표시)
      box(26, 0.05, 1.45, M.deckEdge, 0, D + 0.03, 7.35, g);
      box(26, 0.05, 2.0, M.deckEdge, 0, D + 0.03, 15.1, g);
      box(24, 0.03, 0.32, M.tactile, 0, D + 0.07, 8.0, g);
      box(24, 0.03, 0.32, M.tactile, 0, D + 0.07, 14.1, g);

      // 아치형 지붕 (비·눈·햇빛 가림)
      const shell = new THREE.Mesh(archGeo, M.archGlass);
      shell.position.set(0, D + 3.55, (DECK.z0 + DECK.z1) / 2);
      g.add(shell);
      // 아치 테두리 (앞뒤)
      for (const sx of [-13, 13]) {
        const rim = new THREE.Mesh(archGeo, M.steel);
        rim.scale.set(0.006, 1, 1);
        rim.position.set(sx, D + 3.55, (DECK.z0 + DECK.z1) / 2);
        g.add(rim);
      }
      // 아치 리브 3개
      for (const rx of [-8, 0, 8]) {
        const rib = new THREE.Mesh(archGeo, M.steel);
        rib.scale.set(0.04, 1.0, 1.0);
        rib.position.set(rx, D + 3.55, (DECK.z0 + DECK.z1) / 2);
        g.add(rib);
      }
      // 처마 조명
      for (const sx of [-13, 13]) {
        box(0.12, 0.12, DECK.z1 - DECK.z0, M.cyanSoft, sx, D + 3.58, (DECK.z0 + DECK.z1) / 2, g);
      }
      // 캐노피 아래 조명 바
      box(22, 0.14, 0.45, M.lampHead, 0, D + 3.4, 10.2, g);

      // 기둥 4개 (승강장 가장자리)
      for (const px of [-10.8, 10.8]) {
        box(0.28, 3.5, 0.28, M.steel, px, D + 1.75, 7.5, g);
        box(0.28, 3.5, 0.28, M.steel, px, D + 1.75, 15.0, g);
      }

      // 역명판 (앞뒤) + 매다는 안내판
      const sMat = signMat(makeStationSign(st.name, st.en, idx, next ? next.name : '종점', aniso), 0.25);
      for (const s of [-1, 1]) {
        const p = plane(5.4, 1.35, sMat, 0, D + 2.85, s > 0 ? DECK.z1 + 0.32 : DECK.z0 - 0.32, g);
        p.rotation.y = s > 0 ? 0 : Math.PI;
      }
      const hb = plane(3.0, 0.75, sMat, -3.4, D + 2.6, 10.9, g);
      hb.rotation.y = Math.PI / 2;
      const hb2 = plane(3.0, 0.75, sMat, 3.4, D + 2.6, 10.9, g);
      hb2.rotation.y = -Math.PI / 2;

      // 벤치 · 안내 키오스크
      for (const bz of [8.0, 14.8]) {
        box(2.4, 0.1, 0.48, M.steel, -5.6, D + 0.5, bz, g);
        box(2.4, 0.45, 0.1, M.steel, -5.6, D + 0.72, bz + 0.24, g);
      }
      box(0.85, 1.9, 0.36, M.darkSteel, 7.4, D + 0.95, 15.1, g);
      box(0.66, 1.0, 0.06, M.cyanSoft, 7.4, D + 1.2, 14.9, g);

      // 유리 엘리베이터 (인도 ↔ 승강장)
      const elev = new THREE.Group();
      elev.position.set(9.6, 0, 18.2);
      g.add(elev);
      box(2.4, D + 3.4, 2.4, M.glass, 0, (D + 3.4) / 2, 0, elev);
      box(2.6, 0.28, 2.6, M.steel, 0, D + 3.5, 0, elev);
      box(2.6, 0.3, 2.6, M.concrete, 0, 0.15, 0, elev);
      for (const cx of [-1.2, 1.2]) for (const cz of [-1.2, 1.2]) box(0.11, D + 3.4, 0.11, M.steel, cx, (D + 3.4) / 2, cz, elev);
      box(1.9, 2.0, 0.1, M.cyanSoft, 0, D - 1.5, 1.18, elev);
      box(1.2, 0.4, 0.06, M.cyan, 0, D + 3.0, 1.26, elev);

      // 에스컬레이터 (인도 ↔ 승강장) — 위쪽 끝은 승강장, 아래쪽은 인도
      const esc = new THREE.Group();
      esc.position.set(-6.4, 0, 17.6);
      g.add(esc);
      const runLen = 11.5;
      const escAngle = Math.atan2(D, runLen);
      const belt = box(runLen / Math.cos(escAngle), 0.22, 1.2, M.darkSteel, runLen / 2, D / 2, 0, esc);
      belt.rotation.z = -escAngle;
      belt.castShadow = true;
      for (const s of [-1, 1]) {
        const rail = box(runLen / Math.cos(escAngle), 0.85, 0.06, M.glass, runLen / 2, D / 2 + 0.5, s * 0.62, esc);
        rail.rotation.z = -escAngle;
      }
      // 계단 홈
      {
        const stepGeo = new THREE.BoxGeometry(0.28, 0.1, 1.1);
        const n = 16;
        const inst = new THREE.InstancedMesh(stepGeo, M.steel, n);
        const mtx = new THREE.Matrix4();
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -escAngle));
        const v = new THREE.Vector3();
        const scl = new THREE.Vector3(1, 1, 1);
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n;
          v.set(runLen * t, D * t + 0.16, 0);
          mtx.compose(v, q, scl);
          inst.setMatrixAt(i, mtx);
        }
        esc.add(inst);
      }
      // 상단·하단 랜딩
      box(2.6, 0.2, 1.6, M.deck, -0.6, D + 0.06, 16.0, g);
      box(2.6, 0.2, 1.6, M.deckEdge, runLen, 0.1, 0, esc);

      // 계단 (비상용, 에스컬레이터 옆)
      const stair = new THREE.Group();
      stair.position.set(-11.6, 0, 18.1);
      g.add(stair);
      const steps = 15;
      for (let i = 0; i < steps; i++) {
        const h = D - (i * D) / steps;
        const w = 4.6 / steps;
        box(w + 0.05, h, 1.5, M.concrete, 4.6 - i * w - w / 2, h / 2, 0, stair);
      }
      for (const s of [-1, 1]) box(4.8, 0.85, 0.05, M.glass, 2.4, D / 2 + 0.5, s * 0.78, stair).rotation.z = -Math.atan2(D, 4.6);

      // 지상 광장 (역 아래 인도 확장)
      const plaza = plane(40, 11, M.walk, st.x, 0.028, WALK.z1 + 5.0);
      plaza.rotation.x = -Math.PI / 2;
      plaza.receiveShadow = true;

      // 랜드마크
      const LAND = LANDMARKS[st.land] || LANDMARKS.apart;
      LAND({
        g, st, idx, M, tex, aniso, box, plane, addTree,
        tower: (x, z, w, h, d, style = 0, rot = 0) => {
          const tg = new THREE.Group();
          tg.position.set(x, 0, z);
          tg.rotation.y = rot;
          g.add(tg);
          const b = box(w, h, d, facadeMat(style, Math.max(2, Math.round(h / 13))), 0, h / 2, 0, tg, true);
          b.receiveShadow = true;
          box(w * 0.98, 0.5, d * 0.98, M.dark, 0, h + 0.2, 0, tg);
          box(w * 0.24, 1.3, d * 0.24, M.darkSteel, w * 0.2, h + 1.0, 0, tg);
          box(w * 0.9, 0.1, 0.1, M.cyanSoft, 0, h - 0.5, d / 2 + 0.05, tg);
          return tg;
        },
        lowBlock: (x, z, w, h, d, style, hue) => {
          const bg = new THREE.Group();
          bg.position.set(x, 0, z);
          g.add(bg);
          const b = box(w, h, d, facadeMat(style, Math.max(2, Math.round(h / 6))), 0, h / 2, 0, bg, true);
          b.receiveShadow = true;
          box(w + 0.5, 0.35, d + 0.5, M.dark, 0, h + 0.12, 0, bg);
          box(w * 0.92, 2.5, 0.22, M.glass, 0, 1.45, d / 2 + 0.13, bg);
          const label = ['카페', '분식', '약국', '편의점', '치킨', '부동산'][style % 6];
          const sm = signMat(makeShopSign(label, hue, aniso), 0.3);
          plane(w * 0.66, 1.0, sm, 0, 3.2, d / 2 + 0.28, bg);
          return bg;
        },
        signMat,
      });

      stations.push({
        idx, name: st.name, en: st.en, x: st.x, group: g,
        look: new THREE.Vector3(st.x, DECK.y + 2.4, 11.0),
      });
    });

    /* ── 방음벽 (역 사이 · 건물 쪽 바깥 모서리) ── */
    {
      const barrierMat = new THREE.MeshPhysicalMaterial({
        color: 0x8fc0d4, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.3,
        side: THREE.DoubleSide, depthWrite: false,
      });
      const postGeo = new THREE.BoxGeometry(0.12, 2.6, 0.12);
      const capGeo = new THREE.BoxGeometry(1, 0.62, 0.06);
      const segs = [];
      for (let i = 0; i < cfg.stations.length - 1; i++) {
        const a = cfg.stations[i].x + 17.5;
        const b = cfg.stations[i + 1].x - 17.5;
        if (b - a > 8) segs.push([a, b]);
      }
      const first = cfg.stations[0].x - 17.5;
      if (first - X0 > 18) segs.push([X0 + 6, first]);
      const last = cfg.stations[cfg.stations.length - 1].x + 17.5;
      if (X1 - last > 18) segs.push([last, X1 - 6]);

      const postCount = segs.reduce((n, [a, b]) => n + Math.ceil((b - a) / 3.4) + 1, 0);
      const posts = new THREE.InstancedMesh(postGeo, M.steel, Math.max(1, postCount));
      const mtx = new THREE.Matrix4();
      let pi = 0;
      for (const [a, b] of segs) {
        const len = b - a;
        const cx = (a + b) / 2;
        const zOut = DECK.z1 - 0.3;
        // 패널 (반투명 흡음재)
        box(len, 2.2, 0.06, barrierMat, cx, DECK.y + 1.42, zOut);
        // 상단 경사 캡 (소음 회절 방지)
        const cap = box(len, 0.55, 0.06, barrierMat, cx, DECK.y + 2.72, zOut - 0.16);
        cap.rotation.x = 0.55;
        // 상·하 프레임
        box(len, 0.1, 0.14, M.steel, cx, DECK.y + 2.56, zOut - 0.1);
        box(len, 0.14, 0.14, M.steel, cx, DECK.y + 0.34, zOut);
        box(len, 0.07, 0.07, M.cyanSoft, cx, DECK.y + 0.2, zOut - 0.02);
        // 기둥
        for (let x = a; x <= b + 0.01; x += 3.4) {
          if (pi >= postCount) break;
          mtx.makeTranslation(x, DECK.y + 1.55, zOut);
          posts.setMatrixAt(pi++, mtx);
        }
      }
      posts.count = pi;
      root.add(posts);
    }

    /* ── 인도 바로 뒤 건물 줄 (단면도 왼쪽 건물) ── */
    {
      let seed2 = 31 + Math.round(cfg.zBase);
      const rnd2 = () => {
        seed2 = (seed2 * 16807) % 2147483647;
        return seed2 / 2147483647;
      };
      for (let i = 0; i < 18; i++) {
        const x = X0 + 30 + i * (spanX / 18) + rnd2() * 12;
        if (cfg.stations.some((st) => Math.abs(st.x - x) < 24)) continue;
        const h = 13 + rnd2() * 26;
        const w = 16 + rnd2() * 14;
        const d = 14 + rnd2() * 10;
        const z = 34 + d / 2 + rnd2() * 6;
        const tg = new THREE.Group();
        tg.position.set(x, 0, z);
        root.add(tg);
        const b = box(w, h, d, facadeMat(Math.floor(rnd2() * 5), Math.max(2, Math.round(h / 7))), 0, h / 2, 0, tg, true);
        b.receiveShadow = true;
        box(w + 0.6, 0.5, d + 0.6, M.dark, 0, h + 0.2, 0, tg);
        // 1층 상가 유리 + 간판
        box(w * 0.9, 2.6, 0.2, M.glass, 0, 1.5, -d / 2 - 0.12, tg);
        const sm = signMat(makeShopSign(['카페', '약국', '분식', '편의점', '베이커리', '치과'][i % 6], [20, 200, 330, 140, 40, 280][i % 6], aniso), 0.3);
        plane(w * 0.6, 1.15, sm, 0, 3.5, -d / 2 - 0.24, tg);
      }
    }

    /* ── 원경 빌딩 ── */
    {
      let seed = 13 + cfg.zBase;
      const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      for (let i = 0; i < 26; i++) {
        const x = X0 + 20 + rnd() * (spanX - 40);
        const z = -70 - rnd() * 60;
        const h = 16 + rnd() * 44;
        const tg = new THREE.Group();
        tg.position.set(x, 0, z);
        root.add(tg);
        box(12 + rnd() * 12, h, 12 + rnd() * 12, facadeMat(Math.floor(rnd() * 5), Math.max(2, Math.round(h / 13))), 0, h / 2, 0, tg, true);
      }
      for (let i = 0; i < 10; i++) {
        const x = X0 + 40 + rnd() * (spanX - 80);
        const z = 34 + rnd() * 20;
        const h = 9 + rnd() * 18;
        const tg = new THREE.Group();
        tg.position.set(x, 0, z);
        root.add(tg);
        box(14 + rnd() * 10, h, 12 + rnd() * 8, facadeMat(Math.floor(rnd() * 5), Math.max(2, Math.round(h / 6))), 0, h / 2, 0, tg, true);
      }
    }

    /* ── 가로수 ── */
    for (let x = X0 + 8; x < X1 - 4; x += 14) {
      const nearStation = cfg.stations.some((s) => Math.abs(s.x - x) < 26);
      if (!nearStation) addTree(x, 16.4, 0.85 + Math.random() * 0.25);
      addTree(x + 7, ROAD.z0 - 1.3, 0.9 + Math.random() * 0.3);
    }
    {
      const trunkGeo = new THREE.CylinderGeometry(0.15, 0.21, 2.3, 6);
      const leafGeo = new THREE.IcosahedronGeometry(1.65, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4636, roughness: 1 });
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x4c7a45, roughness: 1, flatShading: true });
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, treeSpots.length));
      const leaves = new THREE.InstancedMesh(leafGeo, leafMat, Math.max(1, treeSpots.length));
      const mtx = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      const pos = new THREE.Vector3();
      treeSpots.forEach(([x, z, s], i) => {
        pos.set(x, 1.15 * s, z);
        scl.set(s, s, s);
        mtx.compose(pos, q, scl);
        trunks.setMatrixAt(i, mtx);
        pos.set(x, 3.0 * s, z);
        scl.set(s * (0.9 + Math.random() * 0.25), s * (1.0 + Math.random() * 0.3), s * (0.9 + Math.random() * 0.25));
        mtx.compose(pos, q, scl);
        leaves.setMatrixAt(i, mtx);
      });
      trunks.castShadow = true;
      leaves.castShadow = true;
      root.add(trunks);
      root.add(leaves);
    }

    /* ── 가로등 ── */
    {
      const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 9, 6);
      const armGeo = new THREE.BoxGeometry(2.9, 0.13, 0.13);
      const headGeo = new THREE.BoxGeometry(1.15, 0.18, 0.45);
      const spots = [];
      for (let x = X0 + 22; x < X1; x += 32) {
        spots.push([x, ROAD.z1 + 0.65, -1]);
        spots.push([x + 16, ROAD.z0 - 0.85, 1]);
      }
      const poles = new THREE.InstancedMesh(poleGeo, M.steel, spots.length);
      const arms = new THREE.InstancedMesh(armGeo, M.steel, spots.length);
      const heads = new THREE.InstancedMesh(headGeo, M.lampHead, spots.length);
      const mtx = new THREE.Matrix4();
      spots.forEach(([x, z, dir], i) => {
        mtx.makeTranslation(x, 4.5, z);
        poles.setMatrixAt(i, mtx);
        mtx.makeTranslation(x, 8.85, z + dir * 1.35);
        arms.setMatrixAt(i, mtx);
        mtx.makeTranslation(x, 8.72, z + dir * 2.6);
        heads.setMatrixAt(i, mtx);
      });
      root.add(poles);
      root.add(arms);
      root.add(heads);
    }

    /* ── 인도 보행자 ── */
    const people = [];
    {
      const bodyGeo = new THREE.CapsuleGeometry(0.21, 0.62, 4, 8);
      const headGeo = new THREE.SphereGeometry(0.13, 10, 8);
      const skin = new THREE.MeshStandardMaterial({ color: 0xd8b08a, roughness: 0.85 });
      const count = mobile ? 16 : 26;
      for (let i = 0; i < count; i++) {
        const pg = new THREE.Group();
        const bm = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ color: PALETTE[i % PALETTE.length], roughness: 0.85 }));
        bm.position.y = 0.55;
        bm.castShadow = true;
        pg.add(bm);
        const hm = new THREE.Mesh(headGeo, skin);
        hm.position.y = 1.18;
        pg.add(hm);
        const dir = Math.random() < 0.5 ? 1 : -1;
        const x = X0 + 20 + Math.random() * (spanX - 40);
        const z = 6.6 + Math.random() * 8.6;
        pg.position.set(x, 0, z + cfg.zBase);
        pg.userData.noMerge = true;
        root.add(pg);
        people.push({ obj: pg, x, z, dir, speed: 0.9 + Math.random() * 0.7, phase: Math.random() * 6.28 });
      }
    }

    mergeStatic(railGroup);
    mergeStatic(busGroup);
    mergeStatic(root);

    return {
      id: cfg.id, cfg, root, stations,
      x0: X0, x1: X1,
      railGroup, busGroup,
      people,
      setVehicleMode(mode) {
        railGroup.visible = mode === 'train';
        busGroup.visible = mode === 'bus';
      },
      update(dt) {
        for (const p of people) {
          p.x += p.speed * p.dir * dt;
          if (p.x < X0 + 12) { p.x = X0 + 12; p.dir = 1; }
          if (p.x > X1 - 12) { p.x = X1 - 12; p.dir = -1; }
          p.phase += dt * 6.4;
          p.obj.position.x = p.x;
          p.obj.position.y = Math.abs(Math.sin(p.phase)) * 0.045;
          p.obj.rotation.y = p.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        }
      },
    };
  }

  /* ══════════════ 랜드마크 ══════════════ */
  const LANDMARKS = {
    /* A 노선 */
    ic(c) {
      const { g, box, plane, M, tex, addTree, signMat } = c;
      // 도로 위로는 아무것도 걸치지 않는다: 요금소는 반대편 인도 옆에
      box(20, 0.8, 12, M.steel, -14, 7.0, -14, g, true);
      box(18, 0.3, 10, M.lampHead, -14, 6.5, -14, g);
      for (const px of [-22, -14, -6]) {
        box(0.45, 6.2, 0.45, M.steel, px, 3.1, -9, g);
        box(2.2, 2.2, 1.5, M.cream, px, 1.1, -10.2, g);
        box(2.0, 0.8, 0.1, M.glass, px, 1.8, -9.45, g);
        box(0.22, 1.1, 0.22, M.red, px + 1.2, 2.7, -9.3, g);
      }
      const sMat = signMat(makeShopSign('산내IC Sannae', 145, c.aniso), 0.35);
      plane(13, 3.2, sMat, -14, 9.4, -8.6, g);
      box(0.4, 8, 0.4, M.steel, -20, 4, -8.7, g);
      box(0.4, 8, 0.4, M.steel, -8, 4, -8.7, g);
      const ramp = plane(44, 26, new THREE.MeshStandardMaterial({ map: tex.road, roughness: 0.95 }), -16, 0.04, -30);
      ramp.rotation.x = -Math.PI / 2;
      g.add(ramp);
      for (let i = 0; i < 7; i++) addTree(-46 + i * 5, -44, 0.9);
    },
    apart(c) {
      const { tower, addTree } = c;
      [20, 44, 68, 92, 116].forEach((dx, i) => {
        tower(dx, -34 - (i % 2) * 22, 15, 42 + (i % 3) * 9, 15, i % 5);
        addTree(dx + 9, -20, 1);
        addTree(dx - 9, -22, 0.9);
      });
    },
    shops(c) {
      const { lowBlock } = c;
      for (let i = 0; i < 7; i++) {
        lowBlock(112 + i * 17, -22 - (i % 2) * 4, 13, 9 + (i % 3) * 4, 14, i, [355, 200, 30, 270, 160, 12, 330][i]);
      }
    },
    plaza(c) {
      const { g, box, plane, M, signMat } = c;
      const slab = plane(56, 20, M.walk, 0, 0.05, -16, g);
      slab.rotation.x = -Math.PI / 2;
      for (let i = 0; i < 3; i++) {
        const sx = -17 + i * 17;
        box(8.5, 0.28, 4.2, M.steel, sx, 3.3, -13, g, true);
        box(8.0, 0.1, 3.8, M.lampHead, sx, 3.1, -13, g);
        box(0.28, 3.1, 0.28, M.steel, sx - 3.6, 1.55, -13, g);
        box(0.28, 3.1, 0.28, M.steel, sx + 3.6, 1.55, -13, g);
        box(5.6, 0.1, 0.45, M.steel, sx, 0.52, -14.6, g);
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.38, 14, 36), M.steel);
      ring.position.set(0, 4.2, -22);
      ring.rotation.y = 0.3;
      g.add(ring);
      box(1.2, 1.1, 1.2, M.concrete, 0, 0.55, -22, g);
      const sm = signMat(makeShopSign('판암 환승센터', 205, c.aniso), 0.32);
      plane(12, 2.4, sm, 0, 7.8, -25, g);
    },
    subway(c) {
      const { g, box, plane, M, signMat, tower } = c;
      box(8.4, 4.2, 6.6, M.glass, 0, 2.1, -13.5, g);
      box(9.0, 0.45, 7.2, M.steel, 0, 4.4, -13.5, g);
      box(1.5, 1.5, 0.12, M.cyan, 0, 2.9, -10.2, g);
      box(0.32, 5.4, 0.32, M.darkSteel, 5.4, 2.7, -10.6, g);
      const sm = signMat(makeShopSign('대동역 Daedong', 210, c.aniso), 0.4);
      plane(6.2, 1.4, sm, 5.4, 5.9, -10.55, g);
      const circle = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.14, 22), M.cyan);
      circle.rotation.x = Math.PI / 2;
      circle.position.set(-4.0, 5.2, -10.3);
      g.add(circle);
      tower(4, -44, 20, 30, 18, 2);
    },
    ktx(c) {
      const { g, box, plane, M, signMat, addTree } = c;
      const hall = box(58, 14, 18, M.glass, 0, 7, -32, g, true);
      hall.receiveShadow = true;
      box(59, 0.9, 19, M.steel, 0, 14.2, -32, g);
      box(59, 0.5, 19, M.steel, 0, 5.8, -32, g);
      // 지붕 아치
      const arch = new THREE.Mesh(archGeometry(56, 19, 3.4, 10), new THREE.MeshStandardMaterial({
        color: 0xc9d6dd, roughness: 0.35, metalness: 0.55, side: THREE.DoubleSide,
      }));
      arch.position.set(0, 14.6, -32);
      arch.castShadow = true;
      g.add(arch);
      // 시계탑
      box(6.6, 24, 6.6, M.cream, 25, 12, -30, g, true);
      box(7.2, 0.9, 7.2, M.steel, 25, 24.2, -30, g);
      const clock = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 0.35, 24), M.white);
      clock.rotation.x = Math.PI / 2;
      clock.position.set(25, 19.8, -26.5);
      g.add(clock);
      const face = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.3, 24), M.dark);
      face.rotation.x = Math.PI / 2;
      face.position.set(25, 19.8, -26.35);
      g.add(face);
      box(0.16, 1.3, 0.1, M.white, 25, 20.3, -26.15, g);
      box(0.1, 0.85, 0.1, M.white, 25.55, 19.8, -26.15, g);
      const sm = signMat(makeShopSign('KTX 대전역', 212, c.aniso), 0.42);
      plane(24, 3.8, sm, 0, 10.6, -22.8, g);
      const plaza = plane(84, 22, M.walk, 0, 0.04, -16, g);
      plaza.rotation.x = -Math.PI / 2;
      for (let i = 0; i < 7; i++) addTree(-36 + i * 11, -12, 1.05);
    },
    terminal(c) {
      const { g, box, plane, M, signMat } = c;
      box(32, 15, 15, facadeMat(3, 4), 0, 7.5, -32, g, true);
      box(52, 0.7, 17, M.steel, 0, 9.0, -20, g, true);
      box(50, 0.18, 15, M.lampHead, 0, 8.6, -20, g);
      for (const px of [-22, -11, 0, 11, 22]) {
        box(0.55, 8.6, 0.55, M.steel, px, 4.3, -12.5, g);
        box(0.55, 8.6, 0.55, M.steel, px, 4.3, -27.5, g);
      }
      const sm = signMat(makeShopSign('복합터미널', 15, c.aniso), 0.4);
      plane(22, 3.2, sm, 0, 11.8, -24.4, g);
      box(38, 0.28, 20, M.asphalt, 0, 0.07, -18, g);
    },
    campus(c) {
      const { g, box, plane, M, signMat, addTree } = c;
      [-32, 6, 42].forEach((dx, i) => {
        const bg = new THREE.Group();
        bg.position.set(dx, 0, -34 - (i % 2) * 10);
        g.add(bg);
        box(26, 13 + i * 2, 16, M.brick, 0, (13 + i * 2) / 2, 0, bg, true);
        box(26.6, 0.7, 0.7, M.cream, 0, 13 + i * 2 + 0.3, 8.1, bg);
        for (let f = 1; f < 4; f++) {
          for (let col = 0; col < 7; col++) box(1.9, 1.6, 0.12, M.dark, -10.5 + col * 3.5, f * 3.1, 8.05, bg);
        }
      });
      const g2 = new THREE.Group();
      g2.position.set(0, 0, -14);
      g.add(g2);
      box(1.1, 7.5, 1.1, M.cream, -8.5, 3.75, 0, g2);
      box(1.1, 7.5, 1.1, M.cream, 8.5, 3.75, 0, g2);
      box(18.5, 1.1, 1.1, M.cream, 0, 8.0, 0, g2);
      const sm = signMat(makeShopSign('한남대학교', 220, c.aniso), 0.36);
      plane(8.6, 1.7, sm, 0, 9.1, 0.7, g2);
      for (let i = 0; i < 12; i++) addTree(-28 + i * 5.5, -18 - (i % 3) * 5, 1.1);
    },
    gov(c) {
      const { g, box, plane, M, signMat } = c;
      for (let i = 0; i < 3; i++) {
        const w = 56 - i * 10;
        const h = 7;
        const y = i * 6.2;
        box(w, h, 24 - i * 4, facadeMat(4, 2), 0, y + h / 2, -32, g, true);
        box(w + 2, 1.1, 24 - i * 4 + 2, M.greenRoof, 0, y + h + 0.45, -32, g, true);
        box(w + 0.2, 1.5, 24 - i * 4 + 0.15, M.glass, 0, y + h - 1.1, -32, g);
      }
      for (let i = 0; i < 5; i++) box(28 - i * 2, 0.55, 1.1, M.walk, 0, 0.28 + i * 0.45, -12 - i * 1.1, g);
      for (let i = 0; i < 3; i++) {
        box(0.16, 11, 0.16, M.steel, -12 + i * 3, 5.5, -10, g);
        const flag = plane(2.0, 1.3, new THREE.MeshStandardMaterial({
          color: [0xffffff, 0x2b4ea2, 0xc0392b][i], roughness: 0.9, side: THREE.DoubleSide,
        }), -11 + i * 3, 10.2, -9.95, g);
        flag.rotation.y = 0.2;
      }
      const sm = signMat(makeShopSign('정부세종청사', 205, c.aniso), 0.34);
      plane(17, 2.4, sm, 0, 18.6, -21, g);
    },
    church(c) {
      const { g, box, plane, M, signMat, addTree, tower } = c;
      box(16, 10, 26, M.white, 0, 5, -26, g, true);
      const rl = box(9.2, 0.45, 27, M.brick, -4.2, 11.3, -26, g);
      rl.rotation.z = 0.62;
      const rr = box(9.2, 0.45, 27, M.brick, 4.2, 11.3, -26, g);
      rr.rotation.z = -0.62;
      box(5.2, 17, 5.2, M.white, 0, 11.5, -14.4, g, true);
      box(6.0, 0.6, 6.0, M.cream, 0, 20.4, -14.4, g);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(3.5, 6.6, 4), M.brick);
      spire.position.set(0, 24.0, -14.4);
      spire.rotation.y = Math.PI / 4;
      spire.castShadow = true;
      g.add(spire);
      box(0.28, 3.0, 0.28, M.white, 0, 28.9, -14.4, g);
      box(1.7, 0.28, 0.28, M.white, 0, 28.5, -14.4, g);
      box(1.4, 3.0, 0.18, M.dark, 0, 16.8, -11.8, g);
      box(9.4, 0.35, 4.6, M.cream, 0, 4.4, -11.4, g);
      const sm = signMat(makeShopSign('풍요로운교회', 340, c.aniso), 0.34);
      plane(10.4, 1.9, sm, 0, 5.9, -11.2, g);
      for (let i = 0; i < 7; i++) addTree(-18 + i * 5, -12, 0.95);
      tower(28, -40, 16, 24, 14, 1);
    },
    resid(c) {
      const { tower, g, box, M } = c;
      [752, 774, 796, 818].map((x) => x - 780).forEach((dx, i) => tower(dx, -30 - (i % 2) * 18, 14, 30 + (i % 3) * 10, 14, (i + 2) % 5));
      const pg2 = new THREE.Group();
      pg2.position.set(6, 0, -14);
      g.add(pg2);
      box(12, 0.1, 8, new THREE.MeshStandardMaterial({ color: 0x5e7d5a, roughness: 1 }), 0, 0.06, 0, pg2);
      box(0.28, 3, 0.28, M.red, -3, 1.5, 0, pg2);
      box(0.28, 3, 0.28, M.yellow, 3, 1.5, 0, pg2);
      box(6.4, 0.28, 1.3, M.red, 0, 3.1, 0, pg2);
      const slide = box(1.3, 0.18, 4.2, M.yellow, 3, 1.5, -2.3, pg2);
      slide.rotation.x = 0.55;
    },
    mcd(c) {
      const { g, box, plane, M, tex, signMat, addTree } = c;
      const b = box(19, 6, 12.5, M.cream, 0, 3, -25, g, true);
      b.receiveShadow = true;
      box(20, 0.6, 13.5, M.red, 0, 6.3, -25, g);
      box(20, 1.0, 0.35, M.red, 0, 4.4, -18.7, g);
      box(16, 3.0, 0.18, M.glass, 0, 1.8, -18.85, g);
      // 골든 아치
      const archMat = new THREE.MeshStandardMaterial({
        color: 0xf7c624, emissive: 0xffb726, emissiveIntensity: 0.4, roughness: 0.42, metalness: 0.25,
      });
      lamps.push(archMat);
      const ag = new THREE.Group();
      ag.position.set(-8, 0, -16.5);
      g.add(ag);
      const legH = 4.4;
      box(0.85, legH, 0.85, archMat, -2.9, legH / 2, 0, ag);
      box(0.85, legH, 0.85, archMat, 2.9, legH / 2, 0, ag);
      for (const s of [-1, 1]) {
        const half = new THREE.Mesh(new THREE.TorusGeometry(2.9, 0.44, 12, 28, Math.PI), archMat);
        half.position.set((s * 2.9) / 2, legH, 0);
        half.scale.set(0.52, 1, 1);
        ag.add(half);
        const half2 = half.clone();
        half2.rotation.z = Math.PI;
        ag.add(half2);
      }
      // 드라이브스루 회차로
      const loop = new THREE.Mesh(
        new THREE.TorusGeometry(12, 3.2, 8, 40, Math.PI * 1.5),
        new THREE.MeshStandardMaterial({ map: tex.road, roughness: 0.95 })
      );
      loop.rotation.x = -Math.PI / 2;
      loop.position.set(6, 0.05, -14);
      g.add(loop);
      const sm = signMat(makeShopSign("McDonald's DT", 355, c.aniso), 0.5);
      plane(11, 2.8, sm, 0, 8.2, -18.2, g);
      box(0.45, 7.6, 0.45, M.steel, -7, 3.8, -18.4, g);
      box(0.45, 7.6, 0.45, M.steel, 7, 3.8, -18.4, g);
      for (let i = 0; i < 5; i++) addTree(-26 + i * 8, -12, 1);
      // 종점 회차막이
      box(4, 2.0, 6.4, M.concrete, 26, DECK.y + 1.0, (TRACK.a + TRACK.b) / 2, g);
      box(1.0, 0.45, 6.2, M.red, 24.8, DECK.y + 1.5, (TRACK.a + TRACK.b) / 2, g);
    },

    /* B 노선 */
    govDaejeon(c) {
      const { g, box, plane, M, signMat, addTree } = c;
      // 웅장한 청사 (유리 커튼월 + 파란 지붕)
      box(54, 20, 22, facadeMat(2, 4), 0, 10, -34, g, true);
      box(56, 1.4, 24, M.blue, 0, 20.7, -34, g, true);
      box(30, 7, 12, M.glass, 0, 3.5, -20, g);
      box(31, 0.8, 13, M.blue, 0, 7.4, -20, g);
      for (let i = 0; i < 4; i++) box(3.2, 0.9, 3.2, M.steel, -18 + i * 12, 22.2, -34, g);
      const sm = signMat(makeShopSign('대전정부청사', 210, c.aniso), 0.4);
      plane(20, 2.8, sm, 0, 15.4, -22.6, g);
      // 넓은 광장
      const plaza = plane(70, 20, M.walk, 0, 0.04, -15, g);
      plaza.rotation.x = -Math.PI / 2;
      for (let i = 0; i < 8; i++) addTree(-30 + i * 9, -10, 1);
    },
    onsen(c) {
      const { g, box, plane, M, signMat, tower, addTree } = c;
      // 온천 호텔 두 채 + 스파
      tower(-24, -40, 18, 38, 16, 1);
      tower(30, -46, 16, 30, 14, 3);
      box(26, 8, 16, M.cream, 2, 4, -24, g, true);
      box(27, 0.8, 17, M.red, 2, 8.4, -24, g);
      box(20, 2.6, 0.3, M.glass, 2, 2.4, -15.8, g);
      const sm = signMat(makeShopSign('유성온천', 20, c.aniso), 0.45);
      plane(14, 2.4, sm, 2, 10.4, -15.6, g);
      // 김이 피어오르는 느낌 (반투명 원반)
      for (let i = 0; i < 3; i++) {
        const steam = new THREE.Mesh(
          new THREE.SphereGeometry(2.6 + i * 0.6, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.1 + i * 0.03, roughness: 1 })
        );
        steam.position.set(-4 + i * 7, 4 + i * 1.6, -18);
        steam.scale.y = 0.6;
        g.add(steam);
      }
      for (let i = 0; i < 8; i++) addTree(-30 + i * 8.5, -12, 0.95);
    },
    banseok(c) {
      const { g, box, plane, M, signMat, tower, addTree } = c;
      // 반석역 출입구 + 아파트
      box(9, 4.6, 7, M.glass, -10, 2.3, -13, g);
      box(9.6, 0.5, 7.6, M.steel, -10, 4.8, -13, g);
      box(0.34, 5.6, 0.34, M.darkSteel, -4.4, 2.8, -9.8, g);
      const sm = signMat(makeShopSign('반석역 Banseok', 205, c.aniso), 0.42);
      plane(6.4, 1.5, sm, -4.4, 6.2, -9.75, g);
      tower(16, -36, 16, 40, 15, 0);
      tower(38, -44, 15, 34, 15, 2);
      tower(-34, -40, 14, 30, 14, 4);
      for (let i = 0; i < 7; i++) addTree(-26 + i * 8, -11, 0.9);
    },
    oesam(c) {
      const { g, box, plane, M, signMat, lowBlock, addTree } = c;
      // 외삼: 낮은 마을 + 작은 교차로
      lowBlock(-26, -20, 12, 8, 11, 3, 40);
      lowBlock(-8, -24, 10, 7, 10, 1, 160);
      lowBlock(14, -21, 11, 9, 12, 4, 280);
      box(24, 0.25, 12, M.asphalt, 0, 0.06, -14, g);
      for (let i = 0; i < 4; i++) box(1.0, 3.2, 1.0, M.deckEdge, -9 + i * 6, 0.06, -14, g);
      const sm = signMat(makeShopSign('외삼리', 120, c.aniso), 0.3);
      plane(8, 1.8, sm, 0, 5.2, -9.6, g);
      box(0.3, 5, 0.3, M.steel, -3.6, 2.5, -9.7, g);
      box(0.3, 5, 0.3, M.steel, 3.6, 2.5, -9.7, g);
      // 밭
      for (let i = 0; i < 6; i++) {
        const fld = plane(16, 10, new THREE.MeshStandardMaterial({ color: 0x6d8a4f, roughness: 1 }), -34 + i * 15, 0.05, -40);
        fld.rotation.x = -Math.PI / 2;
        g.add(fld);
      }
      for (let i = 0; i < 10; i++) addTree(-34 + i * 7.5, -30 - (i % 2) * 8, 1.0);
    },
    geumnam(c) {
      const { g, box, plane, M, signMat, addTree } = c;
      // 금남: 비닐하우스 + 창고
      for (let i = 0; i < 4; i++) {
        const gh = new THREE.Group();
        gh.position.set(-28 + i * 15, 0, -26);
        g.add(gh);
        const arc = new THREE.Mesh(archGeometry(14, 6, 1.7, 8), new THREE.MeshPhysicalMaterial({
          color: 0xdff0f7, transparent: true, opacity: 0.42, roughness: 0.5, side: THREE.DoubleSide,
        }));
        arc.position.y = 0.2;
        gh.add(arc);
        for (const s of [-1, 1]) box(14, 1.6, 0.1, M.glass, 0, 0.8, s * 3, gh);
      }
      box(16, 5, 10, M.cream, 26, 2.5, -20, g, true);
      box(17, 0.5, 11, M.darkSteel, 26, 5.2, -20, g);
      const sm = signMat(makeShopSign('금남면', 95, c.aniso), 0.3);
      plane(8, 1.8, sm, 6, 5.4, -13.6, g);
      box(0.3, 5, 0.3, M.steel, 2, 2.5, -13.7, g);
      box(0.3, 5, 0.3, M.steel, 10, 2.5, -13.7, g);
      for (let i = 0; i < 9; i++) addTree(-30 + i * 8, -36 - (i % 2) * 6, 1.05);
    },
    sejongTerminal(c) {
      LANDMARKS.terminal(c);
      const { g, box, plane, M, signMat } = c;
      const sm = signMat(makeShopSign('세종터미널', 30, c.aniso), 0.42);
      plane(16, 2.4, sm, 0, 13.6, -24.3, g);
    },
    naseong(c) {
      const { g, box, plane, M, tower, addTree } = c;
      // 나성: 호수공원 + 호수 앞 아파트
      const lake = plane(70, 46, M.water, 0, 0.04, -42);
      lake.rotation.x = -Math.PI / 2;
      g.add(lake);
      const bank = plane(74, 8, M.walk, 0, 0.05, -19);
      bank.rotation.x = -Math.PI / 2;
      g.add(bank);
      tower(-34, -26, 14, 34, 14, 2);
      tower(34, -28, 14, 38, 14, 0);
      tower(6, -22, 12, 26, 12, 4);
      // 산책로 난간
      for (let i = 0; i < 10; i++) box(0.1, 1.0, 0.1, M.steel, -36 + i * 8, 0.5, -21.5, g);
      box(72, 0.06, 0.06, M.steel, 0, 1.0, -21.5, g);
      for (let i = 0; i < 8; i++) addTree(-30 + i * 9, -14, 1);
    },
    govSejong(c) {
      LANDMARKS.gov(c);
      const { g, plane, M, signMat } = c;
      const sm = signMat(makeShopSign('정부세종청사', 205, c.aniso), 0.34);
      plane(17, 2.4, sm, 0, 22.4, -2.0, g);
    },
    default(c) {
      LANDMARKS.apart(c);
    },
  };

  /* ══════════════ 조립 ══════════════ */
  const corridors = {};
  for (const key of Object.keys(ROUTES)) {
    corridors[key] = buildCorridor(ROUTES[key]);
    corridors[key].root.visible = false;
  }

  const applyTime = (preset) => {
    const night = preset === 'night';
    const sunset = preset === 'sunset';
    scene.background = night ? tex.skyNight : sunset ? tex.skySunset : tex.skyDay;
    if (!scene.fog) scene.fog = new THREE.Fog(0xcfe0ea, 120, 640);
    scene.fog.color.set(night ? 0x0a141d : sunset ? 0xd9a583 : 0xcae0ec);
    scene.fog.near = night ? 70 : sunset ? 110 : 130;
    scene.fog.far = night ? 430 : sunset ? 560 : 690;
    sun.intensity = night ? 0.25 : sunset ? 1.6 : 2.55;
    sun.color.set(night ? 0x9fc2ff : sunset ? 0xff9c5a : 0xfff2da);
    hemi.intensity = night ? 0.3 : sunset ? 0.72 : 1.0;
    hemi.color.set(night ? 0x2a3d55 : sunset ? 0xffc9a3 : 0xdfeefc);
    hemi.groundColor.set(night ? 0x14181c : sunset ? 0x4a3c34 : 0x54574d);
    amb.intensity = night ? 0.11 : 0.25;
    amb.color.set(night ? 0x8fb4d8 : 0xffffff);
    const cyanI = night ? 2.9 : sunset ? 1.5 : 0.55;
    for (const m of glow) m.emissiveIntensity = cyanI;
    const lampI = night ? 3.2 : sunset ? 1.7 : 0.12;
    for (const m of lamps) m.emissiveIntensity = lampI;
    const signI = night ? 1.5 : sunset ? 0.85 : 0.18;
    for (const m of signs) m.emissiveIntensity = signI;
    const winI = night ? 1.05 : sunset ? 0.6 : 0.0;
    for (const m of windows) m.emissiveIntensity = winI;
  };

  const sunFollow = (focus) => {
    sun.position.set(focus.x + 46, focus.y + 86, focus.z - 62);
    sun.target.position.copy(focus);
    sun.target.updateMatrixWorld();
  };

  return {
    corridors, tex, M, applyTime, sunFollow, sun,
    railTop: RAIL_TOP, deck: DECK, track: TRACK,
    setRoute(id) {
      for (const k of Object.keys(corridors)) corridors[k].root.visible = k === id;
    },
  };
}
