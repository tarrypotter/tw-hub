/* 하늘열차 3D — 앱 셸 · 카메라 · 실측 미니맵 · UI */
import * as THREE from './three.module.js';
import { OrbitControls } from './OrbitControls.js';
import { buildWorld, ROUTES, DECK, ROAD } from './world.js';
import { buildFleet } from './vehicles.js';
import { buildTraffic } from './traffic.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

function toast(text, ms = 1700) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

function showFallback(msg) {
  const f = $('#fallback');
  if (f) {
    f.classList.remove('hidden');
    if (msg) {
      const p = f.querySelector('.fb-reason');
      if (p) p.textContent = msg;
    }
  }
  $('#loader')?.classList.add('gone');
}

async function boot() {
  const canvas = $('#scene');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false });
  } catch (e) {
    showFallback('이 브라우저에서는 WebGL을 시작할 수 없습니다.');
    return;
  }
  if (!renderer || !renderer.getContext()) {
    showFallback('이 브라우저에서는 WebGL을 사용할 수 없습니다.');
    return;
  }

  const mobile = Math.min(window.innerWidth, window.innerHeight) < 620;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.8 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(mobile ? 62 : 52, window.innerWidth / window.innerHeight, 0.1, 5200);
  camera.position.set(-24, 20, -30);

  const setProgress = (n, label) => {
    const bar = $('#loader .bar span');
    const lab = $('#loader .label');
    if (bar) bar.style.width = n + '%';
    if (lab && label) lab.textContent = label;
  };

  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 16)));
  setProgress(18, '실측 지도에서 선로를 까는 중');

  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const world = buildWorld(scene, aniso, { mobile });

  setProgress(64, '정거장과 차량을 올리는 중');
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 16)));

  const state = {
    route: 'A',
    veh: 'train',
    mode: 'chase',
    playing: true,
    speed: 1,
    time: 'day',
    focus: 0,
    camReady: false,
    map: true,
  };

  const fleets = {};
  const traffics = {};
  for (const key of Object.keys(world.corridors)) {
    const c = world.corridors[key];
    fleets[key] = { train: buildFleet(c, 'train'), bus: buildFleet(c, 'bus') };
    traffics[key] = buildTraffic(c, mobile ? 12 : 18);
    fleets[key].bus.group.visible = false;
    c.setVehicleMode('train');
  }

  const corridor = () => world.corridors[state.route];
  const line = () => corridor().line;
  const fleet = () => fleets[state.route][state.veh];
  const traffic = () => traffics[state.route];
  const stations = () => corridor().cfg.stations;

  const pointer = new THREE.Vector3();
  const lookTmp = new THREE.Vector3();
  const camTmp = new THREE.Vector3();
  const tanV = new THREE.Vector3();
  const sideV = new THREE.Vector3();

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.minDistance = 8;
  controls.maxDistance = 700;
  controls.maxPolarAngle = Math.PI * 0.495;
  const first = line().frame(0);
  controls.target.copy(first.p).add(new THREE.Vector3(0, DECK.y + 2, 0));
  controls.enabled = false;

  /* ── 카메라 모드 ── */
  const fly = { active: false, t: 0, dur: 1.1, p0: new THREE.Vector3(), p1: new THREE.Vector3(), t0: new THREE.Vector3(), t1: new THREE.Vector3() };

  function startFly(p1, t1, dur = 1.1) {
    fly.active = true;
    fly.t = 0;
    fly.dur = dur;
    fly.p0.copy(camera.position);
    fly.t0.copy(controls.target);
    fly.p1.copy(p1);
    fly.t1.copy(t1);
    controls.enabled = false;
  }

  function frameAt(s) {
    const f = line().frame(s);
    tanV.copy(f.t);
    sideV.set(-f.t.z, 0, f.t.x);
    return f;
  }

  function setMode(mode, silent) {
    state.mode = mode;
    if (mode === 'chase' || mode === 'top' || mode === 'passenger' || mode === 'forward') state.camReady = false;
    $$('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    if (mode === 'section') {
      controls.enabled = true;
      const st = nearestStation();
      const f = frameAt(st.s);
      const p = f.p.clone().addScaledVector(tanV, -7).addScaledVector(sideV, -12.6);
      p.y = 2.3;
      const t = f.p.clone().addScaledVector(tanV, 1).addScaledVector(sideV, 11);
      t.y = DECK.y + 2.6;
      startFly(p, t, 1.3);
      if (!silent) toast('단면 보기 — 건물 · 인도 · 차도 단면', 1600);
      return;
    }
    if (mode === 'free' || mode === 'station') {
      controls.enabled = true;
      if (!silent) {
        const v = fleet().vehicles[state.focus];
        const f = frameAt(v.s);
        const wp = f.p.clone().addScaledVector(sideV, v.u);
        const target = mode === 'free'
          ? wp.clone().addScaledVector(tanV, 40)
          : controls.target.clone();
        const p = wp.clone().addScaledVector(tanV, -26).addScaledVector(sideV, -30);
        p.y = DECK.y + 22;
        startFly(p, target, 1.0);
      }
    } else {
      controls.enabled = false;
      fly.active = false;
    }
    if (!silent) {
      const label = state.veh === 'train' ? '열차' : '버스';
      const msg = mode === 'chase' ? `${label} 드론 추적`
        : mode === 'passenger' ? '손님 시점 — 창밖으로'
        : mode === 'forward' ? '자율주행 전방 시점'
        : mode === 'top' ? '항공 탑뷰'
        : '자유 시점 · 드래그로 회전';
      toast(msg, 1400);
    }
  }

  function nearestStation() {
    const v = fleet().vehicles[state.focus];
    let best = stations()[0];
    let bd = Infinity;
    for (const st of stations()) {
      const d = Math.abs(st.s - v.s);
      if (d < bd) { bd = d; best = st; }
    }
    return best;
  }

  function flyToStation(i) {
    const st = stations()[i];
    if (!st) return;
    const f = frameAt(st.s);
    const p = f.p.clone().addScaledVector(tanV, -30).addScaledVector(sideV, -30);
    p.y = DECK.y + 21;
    const t = f.p.clone().addScaledVector(tanV, 4).addScaledVector(sideV, 1);
    t.y = DECK.y + 2.4;
    state.mode = 'station';
    $$('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === 'station'));
    controls.enabled = true;
    startFly(p, t, 1.25);
    highlightStation(i);
    toast(`${st.name} 역으로 이동`, 1300);
  }

  /* ── 노선 전환 ── */
  function setRoute(id) {
    state.route = id;
    state.focus = 0;
    world.setRoute(id);
    for (const k of Object.keys(fleets)) {
      fleets[k].train.group.visible = k === id && state.veh === 'train';
      fleets[k].bus.group.visible = k === id && state.veh === 'bus';
      world.corridors[k].setVehicleMode(state.veh);
    }
    const cfg = world.corridors[id].cfg;
    $('#routeName').textContent = cfg.label;
    buildStrip();
    const f = line().frame(0);
    camera.position.copy(f.p).add(new THREE.Vector3(-24, 26, -34));
    controls.target.copy(f.p);
    controls.update();
    setMode('chase', true);
    toast(`노선 ${id} · ${cfg.label}`, 1800);
    drawMap(true);
  }

  /* ── 차량 전환 ── */
  function setVehicle(kind) {
    state.veh = kind;
    for (const k of Object.keys(fleets)) {
      fleets[k].train.group.visible = k === state.route && kind === 'train';
      fleets[k].bus.group.visible = k === state.route && kind === 'bus';
      world.corridors[k].setVehicleMode(kind);
    }
    $$('#vehicleToggle button').forEach((b) => b.classList.toggle('on', b.dataset.veh === kind));
    const t = kind === 'train' ? '하늘열차' : '광역전기버스';
    $('#brandKind').textContent = t;
    $('#ledTitle').textContent = kind === 'train'
      ? `하늘열차 · ${state.route === 'A' ? '산내IC ↔ 봉안리' : '대전정부청사 ↔ 정부세종청사'}`
      : '자율주행 광역전기버스';
    $('#lblChase').textContent = `${kind === 'train' ? '열차' : '버스'} 드론 추적`;
    setNightFx(state.time);
    toast(kind === 'train' ? '🚝 하늘열차로 전환 — 선로 위 무인 열차' : '🚌 광역전기버스로 전환 — 무인 자율주행', 1900);
  }

  /* ── 시간대 ── */
  function setNightFx(preset) {
    const night = preset === 'night';
    world.applyTime(preset);
    for (const k of Object.keys(fleets)) {
      fleets[k].train.setNight(night);
      fleets[k].bus.setNight(night);
      traffics[k].setNight(night);
    }
    $$('#timeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.time === preset));
    renderer.toneMappingExposure = night ? 1.18 : preset === 'sunset' ? 1.12 : 1.05;
  }

  /* ── 역 스트립 ── */
  function buildStrip() {
    const strip = $('#strip');
    strip.innerHTML = '';
    stations().forEach((st, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.dataset.idx = String(i);
      b.innerHTML = `<i>${i + 1}</i><span>${st.name}</span>`;
      b.addEventListener('click', () => flyToStation(i));
      strip.appendChild(b);
    });
    highlightStation(0);
  }

  function highlightStation(i) {
    $$('#strip .chip').forEach((c) => c.classList.toggle('on', Number(c.dataset.idx) === i));
  }

  /* ── HUD ── */
  let hudT = 0;
  function updateHud() {
    const f = fleet();
    const v = f.vehicles[state.focus];
    if (!v) return;
    const st = stations();
    const n = st.length;
    const dirIdx = v.dir > 0 ? 1 : -1;
    let curIdx;
    let nextIdx;
    if (v.state === 'dwell' || v.state === 'turn') {
      curIdx = v.targetIdx;
      nextIdx = Math.min(n - 1, Math.max(0, v.targetIdx + dirIdx));
    } else {
      curIdx = Math.min(n - 1, Math.max(0, v.targetIdx - dirIdx));
      nextIdx = v.targetIdx;
    }
    $('#curStation').textContent = st[curIdx]?.name || '';
    $('#nextStation').textContent = st[nextIdx]?.name || '종점';
    $('#speed').textContent = String(Math.round(f.speedKmh(v)));
    $('#status').textContent = (v.state === 'dwell') ? '정차 · 문 열림'
      : !state.playing ? '일시정지'
      : v.state === 'turn' ? '회차 중' : '무인 자율주행';
    $('#status').classList.toggle('warn', !state.playing);
    highlightStation(curIdx);
  }

  /* ── 실측 미니맵 ── */
  const mapCanvas = $('#minimap');
  const mctx = mapCanvas ? mapCanvas.getContext('2d') : null;
  let mapT = 0;

  function sizeMap() {
    if (!mapCanvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = mapCanvas.getBoundingClientRect();
    mapCanvas.width = Math.max(1, Math.round(r.width * dpr));
    mapCanvas.height = Math.max(1, Math.round(r.height * dpr));
  }

  function northVec(cfg) {
    // 역 두 곳의 (lat,lng) 과 (x,z) 로 북쪽 방향을 푼다
    const a = cfg.stations[0];
    const b = cfg.stations[1] || cfg.stations[0];
    const c = cfg.stations[2] || cfg.stations[cfg.stations.length - 1];
    const dLng1 = b.lng - a.lng;
    const dLat1 = b.lat - a.lat;
    const dX1 = b.x - a.x;
    const dZ1 = b.z - a.z;
    const dLng2 = c.lng - a.lng;
    const dLat2 = c.lat - a.lat;
    const dX2 = c.x - a.x;
    const dZ2 = c.z - a.z;
    const det = dLng1 * dLat2 - dLng2 * dLat1;
    if (Math.abs(det) < 1e-12) return { x: 0, z: -1 };
    // X = A*dLng + B*dLat  → A,B
    const ax = (dX1 * dLat2 - dX2 * dLat1) / det;
    const bx = (dLng1 * dX2 - dLng2 * dX1) / det;
    const az = (dZ1 * dLat2 - dZ2 * dLat1) / det;
    const bz = (dLng1 * dZ2 - dLng2 * dZ1) / det;
    const len = Math.hypot(bx, bz) || 1;
    return { x: bx / len, z: bz / len };
  }

  function drawMap(force) {
    if (!mctx || !state.map) return;
    const cfg = corridor().cfg;
    const W = mapCanvas.width;
    const H = mapCanvas.height;
    const pad = Math.round(Math.min(W, H) * 0.09);
    const b = cfg.bounds;
    const sx = (W - pad * 2) / Math.max(1, b.maxX - b.minX);
    const sz = (H - pad * 2) / Math.max(1, b.maxZ - b.minZ);
    const sc = Math.min(sx, sz);
    const ox = pad + ((W - pad * 2) - (b.maxX - b.minX) * sc) / 2;
    const oz = pad + ((H - pad * 2) - (b.maxZ - b.minZ) * sc) / 2;
    const P = (x, z) => [ox + (x - b.minX) * sc, oz + (z - b.minZ) * sc];

    mctx.clearRect(0, 0, W, H);
    // 배경
    mctx.fillStyle = 'rgba(6,16,24,0.55)';
    mctx.fillRect(0, 0, W, H);

    // 하천
    mctx.strokeStyle = 'rgba(70,150,190,0.55)';
    mctx.lineWidth = Math.max(1.2, W / 130);
    for (const w of cfg.water) {
      mctx.beginPath();
      w.pts.forEach((p, i) => {
        const [x, y] = P(p[0], p[1]);
        if (i === 0) mctx.moveTo(x, y);
        else mctx.lineTo(x, y);
      });
      mctx.stroke();
    }

    // 노선
    mctx.strokeStyle = 'rgba(63,224,247,0.9)';
    mctx.lineWidth = Math.max(1.6, W / 95);
    mctx.lineJoin = 'round';
    mctx.beginPath();
    const pts = cfg.pts;
    for (let i = 0; i < pts.length; i += 2) {
      const [x, y] = P(pts[i][0], pts[i][1]);
      if (i === 0) mctx.moveTo(x, y);
      else mctx.lineTo(x, y);
    }
    mctx.stroke();

    // 경계 표시
    {
      const bs = cfg.boundary.s;
      const f = line().frame(bs);
      const nx = -f.t.z;
      const nz = f.t.x;
      const [x1, y1] = P(f.p.x - nx * 26, f.p.z - nz * 26);
      const [x2, y2] = P(f.p.x + nx * 26, f.p.z + nz * 26);
      mctx.strokeStyle = 'rgba(255,255,255,0.35)';
      mctx.setLineDash([3, 3]);
      mctx.lineWidth = 1;
      mctx.beginPath();
      mctx.moveTo(x1, y1);
      mctx.lineTo(x2, y2);
      mctx.stroke();
      mctx.setLineDash([]);
    }

    // 역 점
    const cur = stations()[state.focus];
    for (const st of stations()) {
      const [x, y] = P(st.x, st.z);
      mctx.beginPath();
      mctx.arc(x, y, Math.max(1.6, W / 150), 0, Math.PI * 2);
      mctx.fillStyle = 'rgba(255,205,90,0.95)';
      mctx.fill();
    }
    if (cur) {
      const [x, y] = P(cur.x, cur.z);
      mctx.beginPath();
      mctx.arc(x, y, Math.max(2.6, W / 95), 0, Math.PI * 2);
      mctx.strokeStyle = '#fff2b0';
      mctx.lineWidth = 1.4;
      mctx.stroke();
    }

    // 차량
    for (const v of fleet().vehicles) {
      const f = line().frame(v.s);
      const [x, y] = P(f.p.x + f.side.x * v.u, f.p.z + f.side.z * v.u);
      mctx.beginPath();
      mctx.arc(x, y, Math.max(1.8, W / 120), 0, Math.PI * 2);
      mctx.fillStyle = '#ffffff';
      mctx.fill();
    }

    // 나침반
    const nv = northVec(cfg);
    const cx = W - Math.round(W * 0.12);
    const cy = Math.round(H * 0.15);
    const rr = Math.max(7, W * 0.055);
    mctx.strokeStyle = 'rgba(190,220,235,0.7)';
    mctx.fillStyle = 'rgba(190,220,235,0.9)';
    mctx.lineWidth = 1.2;
    mctx.beginPath();
    mctx.moveTo(cx + nv.x * rr, cy + nv.z * rr);
    mctx.lineTo(cx - nv.x * rr * 0.55, cy - nv.z * rr * 0.55);
    mctx.stroke();
    mctx.beginPath();
    mctx.arc(cx + nv.x * rr, cy + nv.z * rr, 2, 0, Math.PI * 2);
    mctx.fill();
    mctx.font = `${Math.max(7, Math.round(W * 0.045))}px system-ui, sans-serif`;
    mctx.fillText('N', cx + nv.x * rr * 1.28 - 3, cy + nv.z * rr * 1.28 + 3);
  }

  /* ── UI 바인딩 ── */
  $$('#modes button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $$('#vehicleToggle button').forEach((b) => b.addEventListener('click', () => setVehicle(b.dataset.veh)));
  $$('#routeToggle button').forEach((b) => {
    b.addEventListener('click', () => {
      $$('#routeToggle button').forEach((x) => x.classList.toggle('on', x === b));
      setRoute(b.dataset.route);
    });
  });
  $$('#speedSeg button').forEach((b) => {
    b.addEventListener('click', () => {
      state.speed = Number(b.dataset.speed);
      $$('#speedSeg button').forEach((x) => x.classList.toggle('on', x === b));
      toast(`재생 속도 ${b.dataset.speed}x`, 900);
    });
  });
  $$('#timeSeg button').forEach((b) => {
    b.addEventListener('click', () => {
      state.time = b.dataset.time;
      setNightFx(state.time);
      toast(b.dataset.time === 'day' ? '☀ 낮' : b.dataset.time === 'sunset' ? '🌇 노을' : '🌙 야간 — 정거장 조명·전조등 점등', 1400);
    });
  });
  $('#btnPlay').addEventListener('click', () => {
    state.playing = !state.playing;
    $('#btnPlay').textContent = state.playing ? '❚❚' : '▶';
    $('#btnPlay').setAttribute('aria-label', state.playing ? '일시정지' : '재생');
    toast(state.playing ? '재생' : '일시정지', 800);
  });
  $('#btnMap')?.addEventListener('click', () => {
    state.map = !state.map;
    const wrap = $('#mapwrap');
    if (wrap) wrap.classList.toggle('off', !state.map);
    $('#btnMap').classList.toggle('on', state.map);
    toast(state.map ? '실측 미니맵 켬' : '실측 미니맵 끔', 900);
    if (state.map) { sizeMap(); drawMap(true); }
  });
  $('#btnInfo').addEventListener('click', () => {
    $('#help').classList.toggle('hidden');
  });
  $('#help .close').addEventListener('click', () => $('#help').classList.add('hidden'));

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.fov = Math.min(window.innerWidth, window.innerHeight) < 620 ? 62 : 52;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    sizeMap();
    drawMap(true);
  });

  buildStrip();
  setVehicle('train');
  setNightFx('day');
  world.setRoute('A');
  setMode('chase', true);
  sizeMap();
  drawMap(true);
  $('#loader')?.classList.add('gone');
  setProgress(100, '출발');

  /* ── 루프 ── */
  const clock = new THREE.Clock();
  const up = new THREE.Vector3(0, 1, 0);
  const desired = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  const smoothLook = new THREE.Vector3(controls.target.x, controls.target.y, controls.target.z);

  function frame() {
    const raw = Math.min(clock.getDelta(), 0.05);
    const dt = raw * state.speed * (state.playing ? 1 : 0);

    corridor().update(raw * (state.playing ? 1 : 0));
    fleet().update(dt, !state.playing);
    traffic().update(dt, !state.playing);

    const v = fleet().vehicles[state.focus];
    const f = line().frame(v.s);
    tanV.copy(f.t);
    sideV.set(-f.t.z, 0, f.t.x);
    pointer.copy(f.p).addScaledVector(sideV, v.u);

    const wantFov = state.mode === 'passenger' ? 70 : state.mode === 'forward' ? 66
      : (Math.min(window.innerWidth, window.innerHeight) < 620 ? 62 : 52);
    if (Math.abs(camera.fov - wantFov) > 0.4) {
      camera.fov += (wantFov - camera.fov) * 0.25;
      camera.updateProjectionMatrix();
    }

    if (state.mode === 'chase') {
      desired.copy(pointer).addScaledVector(tanV, -34).addScaledVector(sideV, -5);
      desired.y += 13;
      desiredLook.copy(pointer).addScaledVector(tanV, 6);
      desiredLook.y += 0.6;
      const k = 1 - Math.exp(-raw * 2.6);
      camera.position.lerp(desired, state.camReady ? k : 1);
      smoothLook.lerp(desiredLook, state.camReady ? Math.min(1, k * 1.5) : 1);
      camera.lookAt(smoothLook);
      controls.target.copy(smoothLook);
      state.camReady = true;
    } else if (state.mode === 'passenger') {
      camTmp.set(v.len / 2 - 5.2, 2.02, -1.62);
      v.group.localToWorld(camTmp);
      lookTmp.set(v.len / 2 - 15.0, 1.1, -30);
      v.group.localToWorld(lookTmp);
      const k = 1 - Math.exp(-raw * 8);
      camera.position.lerp(camTmp, state.camReady ? k : 1);
      smoothLook.lerp(lookTmp, state.camReady ? Math.min(1, k * 1.6) : 1);
      camera.lookAt(smoothLook);
      controls.target.copy(smoothLook);
      state.camReady = true;
    } else if (state.mode === 'forward') {
      camTmp.set(v.len / 2 + 2.4, 2.3, 0.0);
      v.group.localToWorld(camTmp);
      lookTmp.set(v.len / 2 + 220, 1.6, 0);
      v.group.localToWorld(lookTmp);
      const k = 1 - Math.exp(-raw * 10);
      camera.position.lerp(camTmp, state.camReady ? k : 1);
      smoothLook.lerp(lookTmp, state.camReady ? Math.min(1, k * 1.7) : 1);
      camera.lookAt(smoothLook);
      controls.target.copy(smoothLook);
      state.camReady = true;
    } else if (state.mode === 'top') {
      desired.copy(pointer).addScaledVector(tanV, -22).addScaledVector(sideV, -34);
      desired.y += 56;
      desiredLook.copy(pointer).addScaledVector(tanV, 40).addScaledVector(sideV, 6);
      desiredLook.y += 1;
      const k = 1 - Math.exp(-raw * 3.2);
      camera.position.lerp(desired, state.camReady ? k : 1);
      smoothLook.lerp(desiredLook, state.camReady ? Math.min(1, k * 1.5) : 1);
      camera.lookAt(smoothLook);
      controls.target.copy(smoothLook);
      state.camReady = true;
    } else if (state.mode === 'station' || state.mode === 'free' || state.mode === 'section') {
      if (fly.active) {
        fly.t += raw;
        const p = Math.min(1, fly.t / fly.dur);
        const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        camera.position.lerpVectors(fly.p0, fly.p1, e);
        controls.target.lerpVectors(fly.t0, fly.t1, e);
        camera.lookAt(controls.target);
        if (p >= 1) {
          fly.active = false;
          smoothLook.copy(controls.target);
        }
      } else {
        controls.update();
      }
    }

    world.sunFollow(state.mode === 'free' || state.mode === 'section' || state.mode === 'station'
      ? controls.target
      : pointer);

    hudT += raw;
    if (hudT > 0.2) {
      hudT = 0;
      updateHud();
    }
    mapT += raw;
    if (mapT > 0.12) {
      mapT = 0;
      drawMap();
    }

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  updateHud();
  frame();

  window.__sky = {
    scene, camera, renderer, world, state, fleets, traffics, controls,
    setMode, setRoute, setVehicle, setNightFx, flyToStation, fleet, corridor, line, drawMap,
  };

  if ('serviceWorker' in navigator) {
    const reg = () => navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
      .then((r) => {
        r.update().catch(() => {});
        setInterval(() => r.update().catch(() => {}), 60000);
        return r;
      })
      .catch(() => {});
    if (document.readyState === 'complete') reg();
    else window.addEventListener('load', reg, { once: true });
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded) return;
      reloaded = true;
      location.reload();
    });
  }
}

boot().catch((err) => {
  console.error(err);
  showFallback('하늘 정거장을 준비하는 중 문제가 생겼습니다. 새로고침해 주세요.');
});
