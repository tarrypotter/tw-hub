/* 하늘열차 3D — 실측 정렬(대전–세종) 위의 인도 하늘 정거장
   1층 차도 · 2층 인도 위 하늘 정거장 · 곡선 선로 · 하천 · 시가지 */
import * as THREE from './three.module.js';
import {
  makeSky, makeRoadBase, makeLaneMarks, makeSidewalk, makeFacade, makeStationSign,
  makeLED, makeShopSign, makeGrass, makeConcrete,
} from './textures.js';
import { mergeGeometries } from './BufferGeometryUtils.js';
import { ROUTES as GEO } from './route-geo.js';

/* ── 단면 좌표 (m, 진행 방향 기준 오른쪽 = +u) ──
   u -7.4 ~ 6.0 = 1층 차도 / 6.0 ~ 16.6 = 인도 / 그 위 2층 하늘 정거장 */
export const ROAD = { z0: -7.4, z1: 6.0 };
export const WALK = { z0: 6.0, z1: 16.6 };
export const DECK = { y: 5.2, thick: 0.42, z0: 6.5, z1: 16.1 };
export const TRACK = { a: 9.5, b: 12.4, gauge: 1.45 };
export const RAIL_TOP = DECK.y + 0.31;
export const ROUTES = GEO;
export const SCALE = 1 / 16;

const UP = new THREE.Vector3(0, 1, 0);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* ── 정렬(라인) ───────────────────────────────────────────── */
function makeLine(geo) {
  const pts = geo.pts.map((p) => V3(p[0], 0, p[1]));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
  curve.arcLengthDivisions = Math.min(6000, Math.max(800, pts.length * 3));
  const len = curve.getLength();
  const tmp = new THREE.Vector3();
  const api = {
    curve, len, pts,
    pos(s, out = new THREE.Vector3()) {
      const t = Math.min(1, Math.max(0, s / len));
      return curve.getPointAt(t, out);
    },
    tan(s, out = new THREE.Vector3()) {
      const t = Math.min(1, Math.max(0, s / len));
      const v = curve.getTangentAt(t, out);
      v.y = 0;
      return v.normalize();
    },
    /* 진행 방향 기준 오른쪽(인도·승강장 쪽) 단위 벡터 */
    side(s, out = new THREE.Vector3()) {
      api.tan(s, tmp);
      return out.set(-tmp.z, 0, tmp.x);
    },
    /* 그룹 회전각: 로컬 +X = 진행, 로컬 +Z = 오른쪽 */
    heading(s) {
      api.tan(s, tmp);
      return Math.atan2(-tmp.z, tmp.x);
    },
    frame(s) {
      const p = api.pos(s);
      const t = api.tan(s).clone();
      const side = V3(-t.z, 0, t.x);
      return { p, t, side, h: Math.atan2(-t.z, t.x) };
    },
  };
  return api;
}

/* ── 샘플링 (리본 정점을 모든 표면이 공유) ───────────────── */
function sampleLine(line, step = 3.0) {
  const n = Math.max(2, Math.ceil(line.len / step));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const s = (line.len * i) / n;
    const p = line.pos(s);
    const t = line.tan(s);
    out.push({ s, p, t, side: V3(-t.z, 0, t.x) });
  }
  // 곡률 반경 → 단면 폭 계수 (급곡선에서 자연스럽게 좁아짐)
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(0, i - 2)].t;
    const b = out[Math.min(out.length - 1, i + 2)].t;
    const ds = out[Math.min(out.length - 1, i + 2)].s - out[Math.max(0, i - 2)].s || 1;
    const k = a.angleTo(b) / ds;
    const R = k > 1e-6 ? 1 / k : 1e6;
    out[i].R = R;
    out[i].wf = Math.max(0.6, Math.min(1, R / 34));
  }
  // 계수 스무딩
  for (let pass = 0; pass < 3; pass++) {
    let prev = out[0].wf;
    for (let i = 1; i < out.length - 1; i++) {
      const cur = out[i].wf;
      out[i].wf = (prev + cur * 2 + out[i + 1].wf) / 4;
      prev = cur;
    }
  }
  return out;
}

/* ── 리본 지오메트리 ─────────────────────────────────────── */
function geoFrom(samples, rows, opts = {}) {
  /* rows: [{u, y, uv}] 순서대로, 인접 row 사이를 삼각형으로 잇는다 */
  const pos = [];
  const uv = [];
  const idx = [];
  const R = rows.length;
  for (let i = 0; i < samples.length; i++) {
    const sm = samples[i];
    const wf = opts.wf === false ? 1 : sm.wf;
    for (let r = 0; r < R; r++) {
      const row = rows[r];
      const u = row.u * wf;
      pos.push(sm.p.x + sm.side.x * u, row.y, sm.p.z + sm.side.z * u);
      const uu = row.uvAlong === 'u' ? (row.u / (opts.acrossLen || 10)) : sm.s / (opts.tileLen || 24);
      uv.push(uu, r / (R - 1));
    }
  }
  const up = opts.flip !== true;
  for (let i = 0; i < samples.length - 1; i++) {
    for (let r = 0; r < R - 1; r++) {
      const a = i * R + r;
      const b = i * R + r + 1;
      const c = (i + 1) * R + r;
      const d = (i + 1) * R + r + 1;
      if (up) {
        idx.push(a, b, c, b, d, c);
      } else {
        idx.push(a, c, b, b, c, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function surface(samples, u0, u1, y, tileLen = 24, opts = {}) {
  return geoFrom(samples, [{ u: u0, y }, { u: u1, y }], { tileLen, ...opts });
}

/* 위가 뚫린 박스형 띠 (상판·차도 턱 등) */
function slab(samples, u0, u1, yTop, yBot, tileLen = 24, opts = {}) {
  const top = surface(samples, u0, u1, yTop, tileLen, opts);
  const bot = surface(samples, u0, u1, yBot, tileLen, { ...opts, flip: true });
  const s0 = geoFrom(samples, [{ u: u0, y: yBot }, { u: u0, y: yTop }], { tileLen, flip: true, ...opts });
  const s1 = geoFrom(samples, [{ u: u1, y: yBot }, { u: u1, y: yTop }], { tileLen, flip: false, ...opts });
  let merged = null;
  try {
    merged = mergeGeometries([top, bot, s0, s1], false);
  } catch (e) {
    merged = null;
  }
  return merged || top;
}

/* 수직 벽 (방음벽·난간 유리 등) */
function wall(samples, u, y0, y1, tileLen = 24, opts = {}) {
  return geoFrom(samples, [{ u, y: y0 }, { u, y: y1 }], { tileLen, flip: !!opts.flip, ...opts });
}

/* ── 정적 메시 병합 ──────────────────────────────────────── */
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
  }
}

function archGeometry(len, span, rise, seg = 10) {
  const g = new THREE.PlaneGeometry(len, span, 1, seg);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const t = (z + span / 2) / span;
    pos.setY(i, Math.sin(Math.PI * t) * rise);
  }
  g.computeVertexNormals();
  return g;
}

const PALETTE = [0xe4572e, 0x2e86ab, 0xf2c53d, 0x6a4c93, 0x3f8f5a, 0xc44569, 0x475b63, 0xd98c33];

/* ══════════════════ 월드 ══════════════════ */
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
  tex.road.repeat.set(1, 1);
  tex.marks.repeat.set(1, 1);
  tex.walk.repeat.set(1, 1);
  tex.grass.repeat.set(40, 40);
  tex.concrete.repeat.set(1, 1);
  tex.walk.wrapS = tex.walk.wrapT = THREE.RepeatWrapping;
  tex.road.wrapS = tex.road.wrapT = THREE.RepeatWrapping;
  tex.marks.wrapS = tex.marks.wrapT = THREE.RepeatWrapping;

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
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.5, metalness: 0.7, side: THREE.DoubleSide }),
    rail: new THREE.MeshStandardMaterial({ color: 0xc6d2d9, roughness: 0.22, metalness: 1 }),
    sleeper: new THREE.MeshStandardMaterial({ color: 0x6c7378, roughness: 0.9 }),
    ballast: new THREE.MeshStandardMaterial({ color: 0x585d61, roughness: 1 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xbfe9f4, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.2,
      side: THREE.DoubleSide, depthWrite: false,
    }),
    archGlass: new THREE.MeshPhysicalMaterial({
      color: 0xa9dcef, roughness: 0.1, metalness: 0.12, transparent: true, opacity: 0.32,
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
    wall: new THREE.MeshStandardMaterial({ color: 0x8e9aa2, roughness: 0.9, side: THREE.DoubleSide }),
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
    const m = new THREE.MeshStandardMaterial({
      color: 0x2a2f33, emissive: 0xffe9b8, emissiveIntensity: 0.14, roughness: 0.4,
    });
    lamps.push(m);
    return m;
  })();
  const signMat = (map, inten = 0.2) => {
    const m = new THREE.MeshStandardMaterial({
      map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: inten, roughness: 0.5,
    });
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
  sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 1; sc.far = 320;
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

  /* ══════════════ 한 노선 ══════════════ */
  function buildCorridor(geo) {
    const root = new THREE.Group();
    scene.add(root);
    const line = makeLine(geo);
    const S = sampleLine(line, mobile ? 3.6 : 3.0);
    const stations = [];
    const treeSpots = [];
    const people = [];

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
    /* 정렬에서 min 이상 떨어졌는지 (건물이 선로를 덮지 않게) */
    const linePts = line.pts.filter((_, i) => i % 5 === 0);
    const clearOf = (x, z, min) => {
      const m2 = min * min;
      for (let i = 0; i < linePts.length; i++) {
        const p = linePts[i];
        const dx = p.x - x;
        const dz = p.z - z;
        if (dx * dx + dz * dz < m2) return false;
      }
      return true;
    };
    const addMesh = (g, mat, shadow = false) => {
      const m = new THREE.Mesh(g, mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      root.add(m);
      return m;
    };

    /* ── 바닥 ── */
    {
      const b = geo.bounds;
      const w = b.maxX - b.minX + 1900;
      const d = b.maxZ - b.minZ + 1900;
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2);
      const gt = tex.grass.clone();
      gt.repeat.set(w / 26, d / 26);
      gt.needsUpdate = true;
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: gt, roughness: 1 }));
      m.position.set((b.minX + b.maxX) / 2, -0.08, (b.minZ + b.maxZ) / 2);
      m.receiveShadow = true;
      root.add(m);
    }

    /* ── 1층 차도 ── */
    addMesh(surface(S, ROAD.z0, ROAD.z1, 0, 26), M.asphalt);
    {
      const g = surface(S, ROAD.z0, ROAD.z1, 0.014, 24);
      const m = new THREE.Mesh(g, M.marks);
      m.renderOrder = 1;
      m.receiveShadow = false;
      root.add(m);
    }
    // 차도 가장자리 턱
    addMesh(slab(S, ROAD.z0 - 0.45, ROAD.z0, 0.2, 0, 20), M.deckEdge);
    addMesh(slab(S, ROAD.z1, ROAD.z1 + 0.45, 0.2, 0, 20), M.deckEdge);

    /* ── 인도 (양쪽) ── */
    addMesh(surface(S, WALK.z0, WALK.z1, 0.02, 2.2), M.walk);
    addMesh(surface(S, ROAD.z0 - 4.9, ROAD.z0 - 0.45, 0.02, 2.2), M.walk);
    addMesh(slab(S, WALK.z1 - 0.3, WALK.z1, 0.09, 0.02, 20), M.deckEdge);

    /* ── 2층 상판 ── */
    addMesh(slab(S, DECK.z0, DECK.z1, DECK.y, DECK.y - DECK.thick, 12), M.deck);
    addMesh(surface(S, DECK.z0 + 0.05, DECK.z1 - 0.05, DECK.y + 0.006, 3), M.deckTop);
    addMesh(slab(S, DECK.z0, DECK.z0 + 0.2, DECK.y + 0.1, DECK.y, 20), M.deckEdge);
    addMesh(slab(S, DECK.z1 - 0.2, DECK.z1, DECK.y + 0.1, DECK.y, 20), M.deckEdge);

    // 난간 (유리 + 레일 + LED)
    for (const u of [DECK.z0 + 0.06, DECK.z1 - 0.06]) {
      addMesh(wall(S, u, DECK.y + 0.18, DECK.y + 1.06, 10), M.glass);
      addMesh(slab(S, u - 0.06, u + 0.06, DECK.y + 1.14, DECK.y + 1.08, 20), M.steel);
      addMesh(slab(S, u - 0.03, u + 0.03, DECK.y + 1.2, DECK.y + 1.17, 20), M.cyanSoft);
    }

    /* ── 교각 (인도 위 슬림 기둥) ── */
    {
      const colGeo = new THREE.BoxGeometry(0.85, DECK.y - DECK.thick, 0.85);
      const headGeo = new THREE.BoxGeometry(0.8, 0.55, 7.2);
      const n = Math.ceil(line.len / 21) + 2;
      const cols = new THREE.InstancedMesh(colGeo, M.concrete, n);
      const heads = new THREE.InstancedMesh(headGeo, M.concrete, n);
      cols.castShadow = heads.castShadow = true;
      cols.receiveShadow = heads.receiveShadow = true;
      const mtx = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const n3 = new THREE.Vector3();
      let i = 0;
      for (let s = 12; s < line.len - 6 && i < n; s += 21) {
        const f = line.frame(s);
        n3.set(-f.t.z, 0, f.t.x);
        q.setFromAxisAngle(UP, f.h);
        const p = f.p.clone().addScaledVector(n3, 11.3);
        mtx.compose(V3(p.x, (DECK.y - DECK.thick) / 2, p.z), q, V3(1, 1, 1));
        cols.setMatrixAt(i, mtx);
        mtx.compose(V3(p.x, DECK.y - DECK.thick - 0.28, p.z), q, V3(1, 1, 1));
        heads.setMatrixAt(i, mtx);
        i++;
      }
      cols.count = heads.count = i;
      root.add(cols);
      root.add(heads);
    }

    /* ── 선로 (하늘열차) / 주행로 (광역전기버스) ── */
    const railGroup = new THREE.Group();
    const busGroup = new THREE.Group();
    railGroup.userData.noMerge = true;
    busGroup.userData.noMerge = true;
    root.add(railGroup);
    root.add(busGroup);
    {
      const rail = (g, mat) => {
        const m = new THREE.Mesh(g, mat);
        m.receiveShadow = true;
        railGroup.add(m);
      };
      const bus = (g, mat) => {
        const m = new THREE.Mesh(g, mat);
        m.receiveShadow = true;
        busGroup.add(m);
      };
      for (const u of [TRACK.a, TRACK.b]) {
        rail(slab(S, u - 1.27, u + 1.27, DECK.y + 0.15, DECK.y + 0.02, 8), M.ballast);
        for (const sgn of [-1, 1]) {
          rail(slab(S, u + (sgn * TRACK.gauge) / 2 - 0.045, u + (sgn * TRACK.gauge) / 2 + 0.045,
            DECK.y + 0.29, DECK.y + 0.15, 6), M.rail);
        }
        rail(slab(S, u - 0.045, u + 0.045, DECK.y + 0.2, DECK.y + 0.17, 8), M.cyanSoft);
        bus(slab(S, u - 1.37, u + 1.37, DECK.y + 0.11, DECK.y + 0.02, 10), M.asphalt);
        bus(slab(S, u - 1.34, u - 1.26, DECK.y + 0.13, DECK.y + 0.11, 20), M.deckEdge);
        bus(slab(S, u + 1.26, u + 1.34, DECK.y + 0.13, DECK.y + 0.11, 20), M.deckEdge);
      }
      // 침목
      const sg = new THREE.BoxGeometry(0.26, 0.07, 2.0);
      const count = Math.floor(line.len / 1.2) * 2;
      const inst = new THREE.InstancedMesh(sg, M.sleeper, count);
      const mtx = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      let i = 0;
      for (const u of [TRACK.a, TRACK.b]) {
        for (let s = 0; s < line.len - 1 && i < count; s += 1.2) {
          const f = line.frame(s);
          const n3 = V3(-f.t.z, 0, f.t.x);
          q.setFromAxisAngle(UP, f.h);
          const p = f.p.clone().addScaledVector(n3, u);
          mtx.compose(V3(p.x, DECK.y + 0.19, p.z), q, V3(1, 1, 1));
          inst.setMatrixAt(i++, mtx);
        }
      }
      inst.count = i;
      inst.receiveShadow = true;
      railGroup.add(inst);
      // 버스 차선 점선
      const dg = new THREE.BoxGeometry(1.8, 0.02, 0.1);
      const dn = Math.floor(line.len / 8) * 2;
      const dinst = new THREE.InstancedMesh(dg, M.cyanSoft, dn);
      let j = 0;
      for (const u of [TRACK.a, TRACK.b]) {
        for (let s = 2; s < line.len - 2 && j < dn; s += 8) {
          const f = line.frame(s);
          const n3 = V3(-f.t.z, 0, f.t.x);
          q.setFromAxisAngle(UP, f.h);
          const p = f.p.clone().addScaledVector(n3, u);
          mtx.compose(V3(p.x, DECK.y + 0.13, p.z), q, V3(1, 1, 1));
          dinst.setMatrixAt(j++, mtx);
        }
      }
      dinst.count = j;
      busGroup.add(dinst);
      busGroup.visible = false;
    }

    /* ── 하천 · 교량 ── */
    for (const w of geo.water) {
      const pts = w.pts;
      const half = Math.max(4, w.w / 2);
      const pos = [];
      const uv = [];
      const idx = [];
      let acc = 0;
      for (let i = 0; i < pts.length; i++) {
        const p0 = pts[Math.max(0, i - 1)];
        const p1 = pts[Math.min(pts.length - 1, i + 1)];
        let dx = p1[0] - p0[0];
        let dz = p1[1] - p0[1];
        const L = Math.hypot(dx, dz) || 1;
        dx /= L; dz /= L;
        if (i > 0) acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        const nx = -dz;
        const nz = dx;
        pos.push(pts[i][0] + nx * half, 0.06, pts[i][1] + nz * half);
        pos.push(pts[i][0] - nx * half, 0.06, pts[i][1] - nz * half);
        uv.push(acc / 40, 0, acc / 40, 1);
        if (i > 0) {
          const a = (i - 1) * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, M.water);
      m.receiveShadow = true;
      root.add(m);
    }
    // 교량 (하천을 지나는 곳: 상판 아래 거더 + 물속 교각)
    for (const rv of geo.rivers) {
      const span = Math.max(28, rv.w * 2.6);
      const s0 = Math.max(2, rv.s - span / 2);
      const s1 = Math.min(line.len - 2, rv.s + span / 2);
      const sub = S.filter((x) => x.s >= s0 && x.s <= s1);
      if (sub.length > 2) {
        addMesh(slab(sub, ROAD.z0 - 1.2, ROAD.z1 + 0.6, 0.55, -1.6, 12), M.concrete, true);
        addMesh(slab(sub, DECK.z0 - 0.6, DECK.z1 + 0.6, DECK.y - DECK.thick - 0.02,
          DECK.y - DECK.thick - 1.5, 12), M.concrete, true);
      }
      for (let k = -1; k <= 1; k++) {
        const s = rv.s + k * (rv.w * 0.75);
        if (s < 4 || s > line.len - 4) continue;
        const f = line.frame(s);
        const n3 = V3(-f.t.z, 0, f.t.x);
        const q = new THREE.Quaternion().setFromAxisAngle(UP, f.h);
        for (const u of [9.8, -1.0]) {
          const p = f.p.clone().addScaledVector(n3, u);
          const c = box(1.1, DECK.y, 1.1, M.concrete, p.x, DECK.y / 2, p.z, root, true);
          c.quaternion.copy(q);
        }
      }
    }

    /* ── 방음벽 (역 사이 · 인도 바깥 모서리) ── */
    {
      const barrierMat = new THREE.MeshPhysicalMaterial({
        color: 0x8fc0d4, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.3,
        side: THREE.DoubleSide, depthWrite: false,
      });
      const u = DECK.z1 - 0.3;
      const segs = [];
      const sts = geo.stations;
      for (let i = 0; i < sts.length - 1; i++) {
        const a = sts[i].s + 17;
        const b = sts[i + 1].s - 17;
        if (b - a > 8) segs.push([a, b]);
      }
      if (sts[0].s > 24) segs.push([4, sts[0].s - 17]);
      if (line.len - sts[sts.length - 1].s > 24) segs.push([sts[sts.length - 1].s + 17, line.len - 4]);
      const postGeo = new THREE.BoxGeometry(0.12, 2.6, 0.12);
      const nPosts = segs.reduce((n, [a, b]) => n + Math.ceil((b - a) / 3.4) + 1, 0) + 2;
      const posts = new THREE.InstancedMesh(postGeo, M.steel, nPosts);
      const mtx = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      let pi = 0;
      for (const [a, b] of segs) {
        const sub = S.filter((x) => x.s >= a && x.s <= b);
        if (sub.length < 2) continue;
        addMesh(wall(sub, u, DECK.y + 0.36, DECK.y + 2.5, 12), barrierMat);
        addMesh(slab(sub, u - 0.1, u + 0.02, DECK.y + 2.86, DECK.y + 2.52, 12), barrierMat);
        addMesh(slab(sub, u - 0.7, u + 0.7, DECK.y + 2.56, DECK.y + 2.48, 12), M.steel);
        addMesh(slab(sub, u - 0.06, u + 0.06, DECK.y + 0.36, DECK.y + 0.3, 12), M.steel);
        for (let s = a; s <= b + 0.01 && pi < nPosts; s += 3.4) {
          const f = line.frame(s);
          const n3 = V3(-f.t.z, 0, f.t.x);
          q.setFromAxisAngle(UP, f.h);
          const p = f.p.clone().addScaledVector(n3, u);
          mtx.compose(V3(p.x, DECK.y + 1.55, p.z), q, V3(1, 1, 1));
          posts.setMatrixAt(pi++, mtx);
        }
      }
      posts.count = pi;
      root.add(posts);
    }

    /* ── 하늘 정거장 ── */
    const archGeo = archGeometry(26, DECK.z1 - DECK.z0 + 0.9, 1.05, 12);
    geo.stations.forEach((st, idx) => {
      const g = new THREE.Group();
      const f = line.frame(st.s);
      g.position.copy(f.p);
      g.rotation.y = f.h;
      root.add(g);
      const D = DECK.y;
      const next = geo.stations[idx + 1] || geo.stations[idx - 1];
      const wpos = (lx, lz) => ({
        x: f.p.x + lx * Math.cos(f.h) + lz * Math.sin(f.h),
        z: f.p.z - lx * Math.sin(f.h) + lz * Math.cos(f.h),
      });

      // 승강장
      box(26, 0.05, 1.45, M.deckEdge, 0, D + 0.03, 7.35, g);
      box(26, 0.05, 2.0, M.deckEdge, 0, D + 0.03, 15.1, g);
      box(24, 0.03, 0.32, M.tactile, 0, D + 0.07, 8.0, g);
      box(24, 0.03, 0.32, M.tactile, 0, D + 0.07, 14.1, g);

      // 아치 캐노피
      const shell = new THREE.Mesh(archGeo, M.archGlass);
      shell.position.set(0, D + 3.55, (DECK.z0 + DECK.z1) / 2);
      g.add(shell);
      for (const sx of [-13, 13]) {
        const rim = new THREE.Mesh(archGeo, M.steel);
        rim.scale.set(0.006, 1, 1);
        rim.position.set(sx, D + 3.55, (DECK.z0 + DECK.z1) / 2);
        g.add(rim);
      }
      for (const rx of [-8, 0, 8]) {
        const rib = new THREE.Mesh(archGeo, M.steel);
        rib.scale.set(0.04, 1.0, 1.0);
        rib.position.set(rx, D + 3.55, (DECK.z0 + DECK.z1) / 2);
        g.add(rib);
      }
      for (const sx of [-13, 13]) {
        box(0.12, 0.12, DECK.z1 - DECK.z0, M.cyanSoft, sx, D + 3.58, (DECK.z0 + DECK.z1) / 2, g);
      }
      box(22, 0.14, 0.45, M.lampHead, 0, D + 3.4, 10.2, g);

      // 기둥
      for (const px of [-10.8, 10.8]) {
        box(0.28, 3.5, 0.28, M.steel, px, D + 1.75, 7.5, g);
        box(0.28, 3.5, 0.28, M.steel, px, D + 1.75, 15.0, g);
      }

      // 역명판
      const sMat = signMat(makeStationSign(st.name, st.en, idx, next ? next.name : '종점', aniso), 0.25);
      for (const sgn of [-1, 1]) {
        const p = plane(5.4, 1.35, sMat, 0, D + 2.85, sgn > 0 ? DECK.z1 + 0.32 : DECK.z0 - 0.32, g);
        p.rotation.y = sgn > 0 ? 0 : Math.PI;
      }
      const hb = plane(3.0, 0.75, sMat, -3.4, D + 2.6, 10.9, g);
      hb.rotation.y = Math.PI / 2;
      const hb2 = plane(3.0, 0.75, sMat, 3.4, D + 2.6, 10.9, g);
      hb2.rotation.y = -Math.PI / 2;

      // 벤치 · 키오스크
      for (const bz of [8.0, 14.8]) {
        box(2.4, 0.1, 0.48, M.steel, -5.6, D + 0.5, bz, g);
        box(2.4, 0.45, 0.1, M.steel, -5.6, D + 0.72, bz + 0.24, g);
      }
      box(0.85, 1.9, 0.36, M.darkSteel, 7.4, D + 0.95, 15.1, g);
      box(0.66, 1.0, 0.06, M.cyanSoft, 7.4, D + 1.2, 14.9, g);

      // 유리 엘리베이터
      const elev = new THREE.Group();
      elev.position.set(9.6, 0, 18.2);
      g.add(elev);
      box(2.4, D + 3.4, 2.4, M.glass, 0, (D + 3.4) / 2, 0, elev);
      box(2.6, 0.28, 2.6, M.steel, 0, D + 3.5, 0, elev);
      box(2.6, 0.3, 2.6, M.concrete, 0, 0.15, 0, elev);
      for (const cx of [-1.2, 1.2]) for (const cz of [-1.2, 1.2]) box(0.11, D + 3.4, 0.11, M.steel, cx, (D + 3.4) / 2, cz, elev);
      box(1.9, 2.0, 0.1, M.cyanSoft, 0, D - 1.5, 1.18, elev);
      box(1.2, 0.4, 0.06, M.cyan, 0, D + 3.0, 1.26, elev);

      // 에스컬레이터
      const esc = new THREE.Group();
      esc.position.set(-6.4, 0, 17.6);
      g.add(esc);
      const runLen = 11.5;
      const escAngle = Math.atan2(D, runLen);
      const belt = box(runLen / Math.cos(escAngle), 0.22, 1.2, M.darkSteel, runLen / 2, D / 2, 0, esc);
      belt.rotation.z = -escAngle;
      belt.castShadow = true;
      for (const sgn of [-1, 1]) {
        const rail = box(runLen / Math.cos(escAngle), 0.85, 0.06, M.glass, runLen / 2, D / 2 + 0.5, sgn * 0.62, esc);
        rail.rotation.z = -escAngle;
      }
      {
        const stepGeo = new THREE.BoxGeometry(0.28, 0.1, 1.1);
        const n = 16;
        const inst = new THREE.InstancedMesh(stepGeo, M.steel, n);
        const mtx = new THREE.Matrix4();
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -escAngle));
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n;
          mtx.compose(V3(runLen * t, D * t + 0.16, 0), q, V3(1, 1, 1));
          inst.setMatrixAt(i, mtx);
        }
        esc.add(inst);
      }
      box(2.6, 0.2, 1.6, M.deck, -0.6, D + 0.06, 16.0, g);
      box(2.6, 0.2, 1.6, M.deckEdge, runLen, 0.1, 0, esc);

      // 비상계단
      const stair = new THREE.Group();
      stair.position.set(-11.6, 0, 18.1);
      g.add(stair);
      const steps = 15;
      for (let i = 0; i < steps; i++) {
        const h = D - (i * D) / steps;
        const w = 4.6 / steps;
        box(w + 0.05, h, 1.5, M.concrete, 4.6 - i * w - w / 2, h / 2, 0, stair);
      }
      for (const sgn of [-1, 1]) {
        const p = box(4.8, 0.85, 0.05, M.glass, 2.4, D / 2 + 0.5, sgn * 0.78, stair);
        p.rotation.z = -Math.atan2(D, 4.6);
      }

      // 지상 광장
      const plaza = plane(34, 11, M.walk, 0, 0.03, WALK.z1 + 5.0, g);
      plaza.rotation.x = -Math.PI / 2;
      plaza.receiveShadow = true;

      // 랜드마크
      const LAND = LANDMARKS[st.land] || LANDMARKS.apart;
      LAND({
        g, st, idx, M, tex, aniso, box, plane, addTree, line,
        tower: (x, z, w, h, d, style = 0, rot = 0) => {
          const wp = wpos(x, z);
          if (!clearOf(wp.x, wp.z, 23 + Math.max(w, d) / 2)) return null;
          const tg = new THREE.Group();
          tg.position.set(x, 0, z);
          tg.rotation.y = rot;
          g.add(tg);
          const b = box(w, h, d, facadeMat(style, Math.max(2, Math.round(h / 9))), 0, h / 2, 0, tg, true);
          b.receiveShadow = true;
          box(w * 0.98, 0.5, d * 0.98, M.dark, 0, h + 0.2, 0, tg);
          box(w * 0.24, 1.3, d * 0.24, M.darkSteel, w * 0.2, h + 1.0, 0, tg);
          box(w * 0.9, 0.1, 0.1, M.cyanSoft, 0, h - 0.5, d / 2 + 0.05, tg);
          return tg;
        },
        lowBlock: (x, z, w, h, d, style, hue) => {
          const wp = wpos(x, z);
          if (!clearOf(wp.x, wp.z, 23 + Math.max(w, d) / 2)) return null;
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
        idx, name: st.name, en: st.en, s: st.s, x: st.x, z: st.z, group: g,
        look: f.p.clone().add(V3(0, DECK.y + 2.4, 0)),
      });
    });

    /* ── 시가지 (정렬을 따라) ── */
    {
      let seed = 71 + Math.round(geo.bounds.minX);
      const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      const stS = geo.stations.map((s) => s.s);
      for (let s = 24; s < line.len - 26; s += 19 + rnd() * 16) {
        if (stS.some((x) => Math.abs(x - s) < 26)) continue;
        const f = line.frame(s);
        const n3 = V3(-f.t.z, 0, f.t.x);
        for (const side of [-1, 1]) {
          if (rnd() < 0.25) continue;
          const off = side > 0 ? 40 + rnd() * 34 : 36 + rnd() * 30;
          const h = 9 + rnd() * 19;
          const w = 12 + rnd() * 11;
          const d = 12 + rnd() * 9;
          const p = f.p.clone().addScaledVector(n3, off * side);
          if (!clearOf(p.x, p.z, 27 + Math.max(w, d) / 2)) continue;
          const tg = new THREE.Group();
          tg.position.set(p.x, 0, p.z);
          tg.rotation.y = f.h + (rnd() - 0.5) * 0.25;
          root.add(tg);
          const b = box(w, h, d, facadeMat(Math.floor(rnd() * 5), Math.max(2, Math.round(h / 8))), 0, h / 2, 0, tg, true);
          b.receiveShadow = true;
          box(w + 0.6, 0.45, d + 0.6, M.dark, 0, h + 0.2, 0, tg);
          if (side > 0) {
            box(w * 0.88, 2.4, 0.2, M.glass, 0, 1.4, -d / 2 - 0.12, tg);
            const sm = signMat(makeShopSign(['카페', '약국', '분식', '편의점', '베이커리', '치과'][Math.floor(rnd() * 6)],
              Math.floor(rnd() * 360), aniso), 0.28);
            plane(w * 0.56, 1.05, sm, 0, 3.3, -d / 2 - 0.22, tg);
          }
        }
      }
      // 원경 스카이라인
      for (let s = 40; s < line.len - 40; s += 46) {
        const f = line.frame(s);
        const n3 = V3(-f.t.z, 0, f.t.x);
        for (const side of [-1, 1]) {
          if (rnd() < 0.45) continue;
          const off = 105 + rnd() * 95;
          const p = f.p.clone().addScaledVector(n3, off * side);
          const h = 20 + rnd() * 34;
          if (!clearOf(p.x, p.z, 40)) continue;
          const tg = new THREE.Group();
          tg.position.set(p.x, 0, p.z);
          tg.rotation.y = f.h + (rnd() - 0.5) * 0.5;
          root.add(tg);
          box(13 + rnd() * 12, h, 13 + rnd() * 12,
            facadeMat(Math.floor(rnd() * 5), Math.max(2, Math.round(h / 10))), 0, h / 2, 0, tg, true);
        }
      }
    }

    /* ── 가로수 ── */
    for (let s = 6; s < line.len - 6; s += 13) {
      const f = line.frame(s);
      const n3 = V3(-f.t.z, 0, f.t.x);
      const nearSt = geo.stations.some((x) => Math.abs(x.s - s) < 20);
      if (!nearSt) {
        const p = f.p.clone().addScaledVector(n3, WALK.z1 + 1.4);
        addTree(p.x, p.z, 0.85 + Math.random() * 0.25);
      }
      const p2 = f.p.clone().addScaledVector(n3, ROAD.z0 - 6.6);
      addTree(p2.x, p2.z, 0.9 + Math.random() * 0.3);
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
      treeSpots.forEach(([x, z, sc2], i) => {
        mtx.compose(V3(x, 1.15 * sc2, z), q, V3(sc2, sc2, sc2));
        trunks.setMatrixAt(i, mtx);
        mtx.compose(V3(x, 3.0 * sc2, z), q,
          V3(sc2 * (0.9 + Math.random() * 0.25), sc2 * (1.0 + Math.random() * 0.3), sc2 * (0.9 + Math.random() * 0.25)));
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
      for (let s = 18; s < line.len - 10; s += 32) {
        const f = line.frame(s);
        const n3 = V3(-f.t.z, 0, f.t.x);
        spots.push([f.p.clone().addScaledVector(n3, ROAD.z1 + 0.65), f.h, -1]);
        const f2 = line.frame(Math.min(line.len - 2, s + 16));
        const n4 = V3(-f2.t.z, 0, f2.t.x);
        spots.push([f2.p.clone().addScaledVector(n4, ROAD.z0 - 0.85), f2.h, 1]);
      }
      const poles = new THREE.InstancedMesh(poleGeo, M.steel, spots.length);
      const arms = new THREE.InstancedMesh(armGeo, M.steel, spots.length);
      const heads = new THREE.InstancedMesh(headGeo, M.lampHead, spots.length);
      const mtx = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      spots.forEach(([p, h, dir], i) => {
        q.setFromAxisAngle(UP, h);
        mtx.compose(V3(p.x, 4.5, p.z), q, V3(1, 1, 1));
        poles.setMatrixAt(i, mtx);
        const nn = V3(-Math.sin(h + Math.PI / 2), 0, -Math.cos(h + Math.PI / 2));
        const q2 = q.clone();
        const armP = p.clone().addScaledVector(nn, -dir * 1.35);
        mtx.compose(V3(armP.x, 8.85, armP.z), q2, V3(1, 1, 1));
        arms.setMatrixAt(i, mtx);
        const headP = p.clone().addScaledVector(nn, -dir * 2.6);
        mtx.compose(V3(headP.x, 8.72, headP.z), q2, V3(1, 1, 1));
        heads.setMatrixAt(i, mtx);
      });
      root.add(poles);
      root.add(arms);
      root.add(heads);
    }

    /* ── 행정 경계 표지 (대전 ↔ 세종) ── */
    {
      const s = geo.boundary.s;
      const f = line.frame(Math.min(Math.max(s, 6), line.len - 6));
      const g = new THREE.Group();
      g.position.copy(f.p);
      g.rotation.y = f.h;
      root.add(g);
      for (const px of [-11.6, 11.6]) {
        box(0.7, 9.4, 0.7, M.steel, px, 4.7, 0.2, g, true);
      }
      box(24.5, 1.1, 0.6, M.steel, 0, 9.2, 0.2, g, true);
      const sm = signMat(makeShopSign('대전광역시 ｜ 세종특별자치시', 205, aniso), 0.4);
      const p1 = plane(11.5, 1.5, sm, 0, 9.2, 0.55, g);
      const p2 = plane(11.5, 1.5, sm, 0, 9.2, -0.15, g);
      p2.rotation.y = Math.PI;
      box(24.5, 0.14, 0.1, M.cyanSoft, 0, 8.62, 0.55, g);
    }

    /* ── 인도 보행자 ── */
    {
      const bodyGeo = new THREE.CapsuleGeometry(0.21, 0.62, 4, 8);
      const headGeo = new THREE.SphereGeometry(0.13, 10, 8);
      const skin = new THREE.MeshStandardMaterial({ color: 0xd8b08a, roughness: 0.85 });
      const count = mobile ? 14 : 24;
      for (let i = 0; i < count; i++) {
        const pg = new THREE.Group();
        const bm = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({
          color: PALETTE[i % PALETTE.length], roughness: 0.85,
        }));
        bm.position.y = 0.55;
        bm.castShadow = true;
        pg.add(bm);
        const hm = new THREE.Mesh(headGeo, skin);
        hm.position.y = 1.18;
        pg.add(hm);
        pg.userData.noMerge = true;
        root.add(pg);
        const dir = Math.random() < 0.5 ? 1 : -1;
        people.push({
          obj: pg, s: 20 + Math.random() * (line.len - 40), u: 7.0 + Math.random() * 7.6,
          dir, speed: 0.9 + Math.random() * 0.7, phase: Math.random() * 6.28,
        });
      }
    }

    mergeStatic(root);

    return {
      id: geo.id, cfg: geo, root, stations, line, people,
      x0: geo.bounds.minX, x1: geo.bounds.maxX,
      railGroup, busGroup,
      setVehicleMode(mode) {
        railGroup.visible = mode === 'train';
        busGroup.visible = mode === 'bus';
      },
      update(dt) {
        for (const p of people) {
          p.s += p.speed * p.dir * dt;
          if (p.s < 12) { p.s = 12; p.dir = 1; }
          if (p.s > line.len - 12) { p.s = line.len - 12; p.dir = -1; }
          p.phase += dt * 6.4;
          const f = line.frame(p.s);
          const n3 = V3(-f.t.z, 0, f.t.x);
          const w = f.p.clone().addScaledVector(n3, p.u);
          p.obj.position.set(w.x, Math.abs(Math.sin(p.phase)) * 0.045, w.z);
          p.obj.rotation.y = f.h + (p.dir > 0 ? 0 : Math.PI) + Math.PI / 2;
        }
      },
    };
  }

  /* ══════════════ 랜드마크 (역 주변 · 로컬 좌표 x=진행, z=오른쪽) ══════════════ */
  const LANDMARKS = {
    ic(c) {
      const { g, box, plane, M, tex, addTree, signMat } = c;
      // 도로 위로 걸치는 구조물 없이, 반대편 인도 옆에 요금소
      box(16, 0.8, 8, M.steel, -6, 7.0, -15, g, true);
      box(14, 0.3, 6.6, M.lampHead, -6, 6.5, -15, g);
      for (const px of [-11, -6, -1]) {
        box(0.42, 6.2, 0.42, M.steel, px, 3.1, -12, g);
        box(2.0, 2.0, 1.4, M.cream, px, 1.1, -13.4, g);
        box(1.8, 0.7, 0.1, M.glass, px, 1.75, -12.7, g);
      }
      const sMat = signMat(makeShopSign('산내IC Sannae', 145, c.aniso), 0.35);
      plane(11, 2.7, sMat, -6, 9.2, -11.2, g);
      const ramp = plane(34, 18, new THREE.MeshStandardMaterial({ map: tex.road, roughness: 0.95 }), -10, 0.05, -26);
      ramp.rotation.x = -Math.PI / 2;
      g.add(ramp);
      for (let i = 0; i < 6; i++) addTree(-8 + (i % 3) * 7, 22 + Math.floor(i / 3) * 6, 0.95);
    },
    apart(c) {
      const { tower, addTree } = c;
      [[-16, -34], [4, -42], [22, -34], [-24, 26], [4, 30]].forEach(([dx, dz], i) => {
        tower(dx, dz, 12, 34 + (i % 3) * 8, 12, i % 5);
        addTree(dx + 8, dz + 9, 1);
      });
    },
    shops(c) {
      const { lowBlock } = c;
      for (let i = 0; i < 4; i++) {
        lowBlock(-24 + i * 15, -24 - (i % 2) * 4, 12, 8 + (i % 3) * 4, 12, i, [355, 200, 30, 270][i]);
      }
      for (let i = 0; i < 3; i++) {
        lowBlock(-16 + i * 16, 26, 13, 10, 12, i + 2, [160, 12, 330][i]);
      }
    },
    plaza(c) {
      const { g, box, plane, M, signMat } = c;
      const slabP = plane(40, 16, M.walk, 0, 0.05, -17, g);
      slabP.rotation.x = -Math.PI / 2;
      for (let i = 0; i < 3; i++) {
        const sx = -12 + i * 12;
        box(7.5, 0.28, 4.2, M.steel, sx, 3.3, -14, g, true);
        box(7.0, 0.1, 3.8, M.lampHead, sx, 3.1, -14, g);
        box(0.28, 3.1, 0.28, M.steel, sx - 3.2, 1.55, -14, g);
        box(0.28, 3.1, 0.28, M.steel, sx + 3.2, 1.55, -14, g);
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.34, 12, 30), M.steel);
      ring.position.set(14, 4.2, -20);
      ring.rotation.y = 0.3;
      g.add(ring);
      box(1.1, 1.0, 1.1, M.concrete, 14, 0.5, -20, g);
      const sm = signMat(makeShopSign('판암 환승센터', 205, c.aniso), 0.32);
      plane(10, 2.0, sm, 0, 7.4, -22, g);
    },
    subway(c) {
      const { g, box, plane, M, signMat, tower } = c;
      box(7.4, 4.0, 6.2, M.glass, -4, 2.0, -14.5, g);
      box(8.0, 0.45, 6.8, M.steel, -4, 4.2, -14.5, g);
      box(1.4, 1.4, 0.12, M.cyan, -4, 2.6, -11.3, g);
      box(0.32, 5.2, 0.32, M.darkSteel, 4.4, 2.6, -11.6, g);
      const sm = signMat(makeShopSign('대동역 Daedong', 210, c.aniso), 0.4);
      plane(6.0, 1.3, sm, 4.4, 5.6, -11.55, g);
      tower(18, -34, 14, 28, 14, 2);
      tower(-22, 28, 12, 24, 12, 3);
    },
    ktx(c) {
      const { g, box, plane, M, signMat, addTree } = c;
      const hall = box(34, 12, 16, M.glass, 0, 6, -27, g, true);
      hall.receiveShadow = true;
      box(35, 0.9, 17, M.steel, 0, 12.2, -27, g);
      box(35, 0.5, 17, M.steel, 0, 5.4, -27, g);
      const arch = new THREE.Mesh(archGeometry(32, 17, 3.0, 10), new THREE.MeshStandardMaterial({
        color: 0xc9d6dd, roughness: 0.35, metalness: 0.55, side: THREE.DoubleSide,
      }));
      arch.position.set(0, 12.6, -27);
      arch.castShadow = true;
      g.add(arch);
      box(5.6, 20, 5.6, M.cream, 16, 10, -26, g, true);
      box(6.2, 0.9, 6.2, M.steel, 16, 20.2, -26, g);
      const clock = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 0.35, 22), M.white);
      clock.rotation.x = Math.PI / 2;
      clock.position.set(16, 16.4, -23.1);
      g.add(clock);
      const face = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.3, 22), M.dark);
      face.rotation.x = Math.PI / 2;
      face.position.set(16, 16.4, -22.95);
      g.add(face);
      const sm = signMat(makeShopSign('KTX 대전역', 212, c.aniso), 0.42);
      plane(17, 2.8, sm, 0, 9.0, -18.8, g);
      const plaza = plane(50, 14, M.walk, 0, 0.04, -12, g);
      plaza.rotation.x = -Math.PI / 2;
      for (let i = 0; i < 5; i++) addTree(-24 + i * 12, -6, 1.05);
    },
    terminal(c) {
      const { g, box, plane, M, signMat } = c;
      box(26, 12, 14, facadeMat(3, 4), 0, 6, -27, g, true);
      box(34, 0.7, 16, M.steel, 0, 8.0, -19.5, g, true);
      box(32, 0.18, 14, M.lampHead, 0, 7.6, -19.5, g);
      for (const px of [-14, -7, 0, 7, 14]) {
        box(0.5, 7.6, 0.5, M.steel, px, 3.8, -13.5, g);
        box(0.5, 7.6, 0.5, M.steel, px, 3.8, -25.5, g);
      }
      const sm = signMat(makeShopSign('복합터미널', 15, c.aniso), 0.4);
      plane(16, 2.4, sm, 0, 10.4, -21.6, g);
      box(28, 0.28, 16, M.asphalt, 0, 0.07, -17, g);
    },
    campus(c) {
      const { g, box, plane, M, signMat, addTree } = c;
      [-20, 2, 22].forEach((dx, i) => {
        const bg = new THREE.Group();
        bg.position.set(dx, 0, -30 - (i % 2) * 8);
        g.add(bg);
        box(18, 11 + i * 2, 13, M.brick, 0, (11 + i * 2) / 2, 0, bg, true);
        box(18.6, 0.7, 0.7, M.cream, 0, 11 + i * 2 + 0.3, 6.6, bg);
        for (let f = 1; f < 4; f++) {
          for (let col = 0; col < 5; col++) box(1.6, 1.4, 0.12, M.dark, -7 + col * 3.4, f * 2.8, 6.55, bg);
        }
      });
      const g2 = new THREE.Group();
      g2.position.set(0, 0, -14);
      g.add(g2);
      box(1.0, 6.5, 1.0, M.cream, -7, 3.25, 0, g2);
      box(1.0, 6.5, 1.0, M.cream, 7, 3.25, 0, g2);
      box(15, 1.0, 1.0, M.cream, 0, 7.0, 0, g2);
      const sm = signMat(makeShopSign('한남대학교', 220, c.aniso), 0.36);
      plane(7.6, 1.5, sm, 0, 8.0, 0.65, g2);
      for (let i = 0; i < 8; i++) addTree(-22 + i * 6, 25 + (i % 2) * 5, 1.0);
    },
    gov(c) {
      const { g, box, plane, M, signMat } = c;
      for (let i = 0; i < 3; i++) {
        const w = 38 - i * 7;
        const h = 6.4;
        const y = i * 5.8;
        box(w, h, 17 - i * 3, facadeMat(4, 2), 0, y + h / 2, -29, g, true);
        box(w + 2, 1.0, 17 - i * 3 + 2, M.greenRoof, 0, y + h + 0.4, -29, g, true);
        box(w + 0.2, 1.4, 17 - i * 3 + 0.15, M.glass, 0, y + h - 1.0, -29, g);
      }
      for (let i = 0; i < 5; i++) box(22 - i * 2, 0.5, 1.0, M.walk, 0, 0.28 + i * 0.42, -13 - i * 1.0, g);
      for (let i = 0; i < 3; i++) {
        box(0.14, 9, 0.14, M.steel, -10 + i * 3, 4.5, -11.5, g);
        const flag = plane(1.8, 1.2, new THREE.MeshStandardMaterial({
          color: [0xffffff, 0x2b4ea2, 0xc0392b][i], roughness: 0.9, side: THREE.DoubleSide,
        }), -9 + i * 3, 8.4, -11.45, g);
        flag.rotation.y = 0.2;
      }
      const sm = signMat(makeShopSign('정부세종청사', 205, c.aniso), 0.34);
      plane(14, 2.2, sm, 0, 15.6, -19, g);
    },
    church(c) {
      const { g, box, plane, M, signMat, addTree, tower } = c;
      box(13, 9, 20, M.white, 0, 4.5, -25, g, true);
      const rl = box(7.6, 0.42, 21, M.brick, -3.5, 10.1, -25, g);
      rl.rotation.z = 0.62;
      const rr = box(7.6, 0.42, 21, M.brick, 3.5, 10.1, -25, g);
      rr.rotation.z = -0.62;
      box(4.4, 15, 4.4, M.white, 0, 10.2, -14.6, g, true);
      box(5.2, 0.55, 5.2, M.cream, 0, 18.2, -14.6, g);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(3.1, 5.8, 4), M.brick);
      spire.position.set(0, 21.4, -14.6);
      spire.rotation.y = Math.PI / 4;
      spire.castShadow = true;
      g.add(spire);
      box(0.24, 2.6, 0.24, M.white, 0, 25.7, -14.6, g);
      box(1.5, 0.24, 0.24, M.white, 0, 25.3, -14.6, g);
      box(1.2, 2.6, 0.18, M.dark, 0, 14.6, -12.2, g);
      box(8.0, 0.32, 4.2, M.cream, 0, 4.0, -11.6, g);
      const sm = signMat(makeShopSign('세종월드교회', 342, c.aniso), 0.36);
      plane(9.4, 1.7, sm, 0, 5.4, -11.4, g);
      for (let i = 0; i < 6; i++) addTree(-15 + i * 6, 24 + (i % 2) * 4, 0.95);
      tower(22, -36, 13, 22, 12, 1);
    },
    resid(c) {
      const { tower, g, box, M, addTree } = c;
      [[-18, -30], [2, -38], [20, -30], [-6, 26]].forEach(([dx, dz], i) =>
        tower(dx, dz, 12, 26 + (i % 3) * 9, 12, (i + 2) % 5));
      const pg2 = new THREE.Group();
      pg2.position.set(8, 0, -14);
      g.add(pg2);
      box(11, 0.1, 7, new THREE.MeshStandardMaterial({ color: 0x5e7d5a, roughness: 1 }), 0, 0.06, 0, pg2);
      box(0.26, 2.6, 0.26, M.red, -2.6, 1.3, 0, pg2);
      box(0.26, 2.6, 0.26, M.yellow, 2.6, 1.3, 0, pg2);
      box(5.6, 0.26, 1.2, M.red, 0, 2.7, 0, pg2);
      const slide = box(1.2, 0.18, 3.8, M.yellow, 2.6, 1.3, -2.0, pg2);
      slide.rotation.x = 0.55;
      for (let i = 0; i < 5; i++) addTree(-16 + i * 8, 24, 0.9);
    },
    mcd(c) {
      const { g, box, plane, M, tex, signMat, addTree } = c;
      const b = box(16, 5.4, 11, M.cream, 0, 2.7, -23, g, true);
      b.receiveShadow = true;
      box(17, 0.55, 12, M.red, 0, 5.7, -23, g);
      box(17, 0.9, 0.32, M.red, 0, 4.0, -17.4, g);
      box(13.5, 2.8, 0.18, M.glass, 0, 1.7, -17.5, g);
      const archMat = new THREE.MeshStandardMaterial({
        color: 0xf7c624, emissive: 0xffb726, emissiveIntensity: 0.4, roughness: 0.42, metalness: 0.25,
      });
      lamps.push(archMat);
      const ag = new THREE.Group();
      ag.position.set(-7, 0, -15.4);
      g.add(ag);
      const legH = 4.0;
      box(0.8, legH, 0.8, archMat, -2.6, legH / 2, 0, ag);
      box(0.8, legH, 0.8, archMat, 2.6, legH / 2, 0, ag);
      for (const sgn of [-1, 1]) {
        const half = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.42, 12, 26, Math.PI), archMat);
        half.position.set((sgn * 2.6) / 2, legH, 0);
        half.scale.set(0.52, 1, 1);
        ag.add(half);
        const half2 = half.clone();
        half2.rotation.z = Math.PI;
        ag.add(half2);
      }
      const loop = new THREE.Mesh(
        new THREE.TorusGeometry(9.5, 2.9, 8, 36, Math.PI * 1.45),
        new THREE.MeshStandardMaterial({ map: tex.road, roughness: 0.95 })
      );
      loop.rotation.x = -Math.PI / 2;
      loop.position.set(6, 0.06, -13.5);
      g.add(loop);
      const sm = signMat(makeShopSign("McDonald's DT", 355, c.aniso), 0.5);
      plane(9.6, 2.4, sm, 0, 7.4, -16.8, g);
      box(0.4, 6.8, 0.4, M.steel, -6, 3.4, -17, g);
      box(0.4, 6.8, 0.4, M.steel, 6, 3.4, -17, g);
      for (let i = 0; i < 4; i++) addTree(-14 + i * 8, 23, 1);
      // 종점 회차막이
      box(3.4, 1.9, 5.6, M.concrete, 11.6, DECK.y + 0.95, (TRACK.a + TRACK.b) / 2, g);
      box(0.9, 0.4, 5.4, M.red, 10.6, DECK.y + 1.4, (TRACK.a + TRACK.b) / 2, g);
    },

    govDaejeon(c) {
      const { g, box, plane, M, signMat, addTree } = c;
      box(38, 17, 17, facadeMat(2, 4), 0, 8.5, -30, g, true);
      box(40, 1.4, 19, M.blue, 0, 17.7, -30, g, true);
      box(22, 6, 10, M.glass, 0, 3, -18, g);
      box(23, 0.8, 11, M.blue, 0, 6.4, -18, g);
      for (let i = 0; i < 4; i++) box(2.8, 0.8, 2.8, M.steel, -14 + i * 9, 19.0, -30, g);
      const sm = signMat(makeShopSign('대전정부청사', 210, c.aniso), 0.4);
      plane(16, 2.4, sm, 0, 13.0, -20.6, g);
      const plaza = plane(48, 16, M.walk, 0, 0.04, -13, g);
      plaza.rotation.x = -Math.PI / 2;
      for (let i = 0; i < 6; i++) addTree(-22 + i * 9, 24, 1);
    },
    onsen(c) {
      const { g, box, plane, M, signMat, tower, addTree } = c;
      tower(-18, -36, 15, 32, 14, 1);
      tower(20, -40, 14, 26, 13, 3);
      box(20, 7, 13, M.cream, 2, 3.5, -22, g, true);
      box(21, 0.8, 14, M.red, 2, 7.4, -22, g);
      box(16, 2.4, 0.3, M.glass, 2, 2.2, -15.4, g);
      const sm = signMat(makeShopSign('유성온천', 20, c.aniso), 0.45);
      plane(11, 2.0, sm, 2, 9.2, -15.2, g);
      for (let i = 0; i < 3; i++) {
        const steam = new THREE.Mesh(
          new THREE.SphereGeometry(2.2 + i * 0.5, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.1 + i * 0.03, roughness: 1 })
        );
        steam.position.set(-4 + i * 6, 3.4 + i * 1.4, -16);
        steam.scale.y = 0.6;
        g.add(steam);
      }
      for (let i = 0; i < 6; i++) addTree(-22 + i * 8, 24, 0.95);
    },
    banseok(c) {
      const { g, box, plane, M, signMat, tower, addTree } = c;
      box(8, 4.2, 6.4, M.glass, -8, 2.1, -12.5, g);
      box(8.6, 0.5, 7.0, M.steel, -8, 4.4, -12.5, g);
      box(0.32, 5.2, 0.32, M.darkSteel, -3.4, 2.6, -9.6, g);
      const sm = signMat(makeShopSign('반석역 Banseok', 205, c.aniso), 0.42);
      plane(6.0, 1.4, sm, -3.4, 5.8, -9.55, g);
      tower(12, -32, 14, 34, 13, 0);
      tower(28, -38, 13, 28, 13, 2);
      tower(-24, -34, 12, 26, 12, 4);
      for (let i = 0; i < 6; i++) addTree(-18 + i * 7, 24, 0.9);
    },
    oesam(c) {
      const { g, box, plane, M, signMat, lowBlock, addTree } = c;
      lowBlock(-18, -19, 11, 7, 10, 3, 40);
      lowBlock(-2, -22, 10, 6.5, 10, 1, 160);
      lowBlock(14, -19, 10, 8, 11, 4, 280);
      box(20, 0.25, 11, M.asphalt, 0, 0.06, -13, g);
      const sm = signMat(makeShopSign('외삼리', 120, c.aniso), 0.3);
      plane(7, 1.6, sm, 0, 4.8, -9.4, g);
      box(0.28, 4.6, 0.28, M.steel, -3.2, 2.3, -9.5, g);
      box(0.28, 4.6, 0.28, M.steel, 3.2, 2.3, -9.5, g);
      for (let i = 0; i < 4; i++) {
        const fld = plane(14, 9, new THREE.MeshStandardMaterial({ color: 0x6d8a4f, roughness: 1 }),
          -22 + i * 14, 0.05, 24);
        fld.rotation.x = -Math.PI / 2;
        g.add(fld);
      }
      for (let i = 0; i < 8; i++) addTree(-26 + i * 7.5, -30 - (i % 2) * 7, 1.0);
    },
    geumnam(c) {
      const { g, box, plane, M, signMat, addTree } = c;
      for (let i = 0; i < 3; i++) {
        const gh = new THREE.Group();
        gh.position.set(-20 + i * 13, 0, -22);
        g.add(gh);
        const arc = new THREE.Mesh(archGeometry(12, 5.4, 1.5, 8), new THREE.MeshPhysicalMaterial({
          color: 0xdff0f7, transparent: true, opacity: 0.42, roughness: 0.5, side: THREE.DoubleSide,
        }));
        arc.position.y = 0.2;
        gh.add(arc);
        for (const sgn of [-1, 1]) box(12, 1.4, 0.1, M.glass, 0, 0.7, sgn * 2.7, gh);
      }
      box(14, 4.6, 9, M.cream, 18, 2.3, -18, g, true);
      box(15, 0.5, 10, M.darkSteel, 18, 4.8, -18, g);
      const sm = signMat(makeShopSign('금남면', 95, c.aniso), 0.3);
      plane(7, 1.6, sm, 4, 5.0, -12.4, g);
      box(0.28, 4.6, 0.28, M.steel, 0.4, 2.3, -12.5, g);
      box(0.28, 4.6, 0.28, M.steel, 7.6, 2.3, -12.5, g);
      for (let i = 0; i < 8; i++) addTree(-24 + i * 8, 24 + (i % 2) * 5, 1.05);
    },
    sejongTerminal(c) {
      LANDMARKS.terminal(c);
      const { g, plane, signMat } = c;
      const sm = signMat(makeShopSign('세종터미널', 30, c.aniso), 0.42);
      plane(13, 2.2, sm, 0, 12.2, -21.4, g);
    },
    naseong(c) {
      const { g, box, plane, M, tower, addTree } = c;
      const lake = plane(56, 34, M.water, 0, 0.04, -40);
      lake.rotation.x = -Math.PI / 2;
      g.add(lake);
      const bank = plane(60, 7, M.walk, 0, 0.05, -18);
      bank.rotation.x = -Math.PI / 2;
      g.add(bank);
      tower(-26, -24, 12, 30, 12, 2);
      tower(26, -26, 12, 34, 12, 0);
      tower(4, -21, 11, 24, 11, 4);
      for (let i = 0; i < 8; i++) box(0.1, 0.9, 0.1, M.steel, -28 + i * 8, 0.45, -20.5, g);
      box(58, 0.06, 0.06, M.steel, 0, 0.9, -20.5, g);
      for (let i = 0; i < 6; i++) addTree(-22 + i * 9, 24, 1);
    },
    govSejong(c) {
      LANDMARKS.gov(c);
    },
    default(c) {
      LANDMARKS.apart(c);
    },
  };

  /* ══════════════ 조립 ══════════════ */
  const corridors = {};
  for (const key of Object.keys(GEO)) {
    corridors[key] = buildCorridor(GEO[key]);
    corridors[key].root.visible = false;
  }

  const applyTime = (preset) => {
    const night = preset === 'night';
    const sunset = preset === 'sunset';
    scene.background = night ? tex.skyNight : sunset ? tex.skySunset : tex.skyDay;
    if (!scene.fog) scene.fog = new THREE.Fog(0xcfe0ea, 160, 900);
    scene.fog.color.set(night ? 0x0a141d : sunset ? 0xd9a583 : 0xcae0ec);
    scene.fog.near = night ? 90 : sunset ? 150 : 170;
    scene.fog.far = night ? 560 : sunset ? 760 : 940;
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
