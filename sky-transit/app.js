/* 하늘열차 3D — 앱 셸 · 카메라 · UI */
import * as THREE from './three.module.js';
import { OrbitControls } from './OrbitControls.js';
import { buildWorld, ROUTES, DECK } from './world.js';
import { buildFleet } from './vehicles.js';
import { buildTraffic } from './traffic.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const isTouch = window.matchMedia('(pointer: coarse)').matches;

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
  const camera = new THREE.PerspectiveCamera(mobile ? 62 : 52, window.innerWidth / window.innerHeight, 0.1, 2400);
  camera.position.set(-24, 20, -30);

  const setProgress = (n, label) => {
    const bar = $('#loader .bar span');
    const lab = $('#loader .label');
    if (bar) bar.style.width = n + '%';
    if (lab && label) lab.textContent = label;
  };

  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 16)));
  setProgress(20, '인도 위 하늘 정거장을 짓는 중');

  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const world = buildWorld(scene, aniso, { mobile });

  setProgress(62, '선로와 차량을 올리는 중');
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
  };

  /* 노선별 차량·교통 */
  const fleets = {};
  const traffics = {};
  for (const key of Object.keys(world.corridors)) {
    const c = world.corridors[key];
    fleets[key] = {
      train: buildFleet(c, 'train', world),
      bus: buildFleet(c, 'bus', world),
    };
    traffics[key] = buildTraffic(c, mobile ? 14 : 20);
    fleets[key].bus.group.visible = false;
    c.setVehicleMode('train');
  }

  const corridor = () => world.corridors[state.route];
  const fleet = () => fleets[state.route][state.veh];
  const traffic = () => traffics[state.route];
  const stations = () => corridor().stations;
  const zBase = () => corridor().cfg.zBase;

  const pointer = new THREE.Vector3();
  const lookTmp = new THREE.Vector3();
  const camTmp = new THREE.Vector3();

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.minDistance = 8;
  controls.maxDistance = 620;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.target.set(corridor().x0 + 120, DECK.y + 2, zBase() + 10);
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

  function setMode(mode, silent) {
    state.mode = mode;
    if (mode === 'chase' || mode === 'top' || mode === 'passenger' || mode === 'forward') state.camReady = false;
    $$('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    if (mode === 'section') {
      controls.enabled = true;
      const st = nearestStation();
      startFly(
        new THREE.Vector3(st.x - 34, DECK.y + 10, zBase() - 26),
        new THREE.Vector3(st.x + 2, DECK.y + 0.5, zBase() + 12),
        1.3
      );
      if (!silent) toast('단면 보기 — 건물 · 인도 · 도로 단면', 1600);
      return;
    }
    if (mode === 'free' || mode === 'station') {
      controls.enabled = true;
      if (!silent) {
        const v = fleet().vehicles[state.focus];
        const wp = new THREE.Vector3();
        v.group.getWorldPosition(wp);
        const fwd = new THREE.Vector3(Math.cos(v.heading), 0, -Math.sin(v.heading));
        const target = mode === 'free' ? wp.clone().add(fwd.multiplyScalar(40)) : controls.target.clone();
        startFly(wp.clone().add(new THREE.Vector3(-30, 26, -34)), target, 1.0);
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
      const d = Math.abs(st.x - v.pos);
      if (d < bd) { bd = d; best = st; }
    }
    return best;
  }

  function flyToStation(i) {
    const st = stations()[i];
    if (!st) return;
    const p = new THREE.Vector3(st.x - 24, DECK.y + 12, zBase() - 24);
    const t = new THREE.Vector3(st.x, DECK.y + 2.4, zBase() + 10.5);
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
    // 카메라를 새 노선 위로
    const st = cfg.stations[0];
    camera.position.set(st.x - 34, DECK.y + 22, cfg.zBase - 40);
    controls.target.set(st.x + 22, DECK.y + 2, cfg.zBase + 12);
    controls.update();
    setMode('chase', true);
    toast(`노선 ${id} · ${cfg.label}`, 1800);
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
    const nm = kind === 'train' ? '열차' : '버스';
    $('#lblChase').textContent = `${nm} 드론 추적`;
    $('#lblPass').textContent = '손님 시점';
    $('#lblFwd').textContent = kind === 'train' ? '자율주행 전방' : '자율주행 전방';
    $('#brandKind').textContent = t;
    $('#ledTitle').textContent = kind === 'train' ? '하늘열차 · 산내IC ↔ 봉안리' : '자율주행 광역전기버스';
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
    if (v.state === 'dwell') {
      curIdx = v.targetIdx;
      nextIdx = Math.min(n - 1, Math.max(0, v.targetIdx + dirIdx));
    } else {
      curIdx = Math.min(n - 1, Math.max(0, v.targetIdx - dirIdx));
      nextIdx = v.targetIdx;
    }
    $('#curStation').textContent = st[curIdx]?.name || '';
    $('#nextStation').textContent = st[nextIdx]?.name || '종점';
    $('#speed').textContent = String(Math.round(f.speedKmh(v)));
    $('#status').textContent = v.state === 'dwell' ? '정차 · 문 열림' : state.playing ? '무인 자율주행' : '일시정지';
    $('#status').classList.toggle('warn', !state.playing);
    highlightStation(curIdx);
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
  $('#btnInfo').addEventListener('click', () => {
    $('#help').classList.toggle('hidden');
  });
  $('#help .close').addEventListener('click', () => $('#help').classList.add('hidden'));
  // 역 클릭 시 카메라
  renderer.domElement.addEventListener('pointerdown', () => {
    if (state.mode === 'chase' || state.mode === 'ride') return;
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.fov = Math.min(window.innerWidth, window.innerHeight) < 620 ? 62 : 52;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  buildStrip();
  setVehicle('train');
  setNightFx('day');
  world.setRoute('A');
  setMode('chase', true);
  $('#loader')?.classList.add('gone');
  setProgress(100, '출발');

  /* ── 루프 ── */
  const clock = new THREE.Clock();
  const up = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3();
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
    v.group.getWorldPosition(pointer);
    fwd.set(Math.cos(v.heading), 0, -Math.sin(v.heading));

    const wantFov = state.mode === 'passenger' ? 70 : state.mode === 'forward' ? 66 : (Math.min(window.innerWidth, window.innerHeight) < 620 ? 62 : 52);
    if (Math.abs(camera.fov - wantFov) > 0.4) {
      camera.fov += (wantFov - camera.fov) * 0.25;
      camera.updateProjectionMatrix();
    }

    if (state.mode === 'chase') {
      desired.copy(pointer).addScaledVector(fwd, -34).addScaledVector(up, 13);
      desired.z -= 6.5;
      desiredLook.copy(pointer).addScaledVector(fwd, 3).addScaledVector(up, 0.6);
      const k = 1 - Math.exp(-raw * 2.6);
      camera.position.lerp(desired, state.camReady ? k : 1);
      smoothLook.lerp(desiredLook, state.camReady ? Math.min(1, k * 1.5) : 1);
      camera.lookAt(smoothLook);
      controls.target.copy(smoothLook);
      state.camReady = true;
    } else if (state.mode === 'passenger') {
      // 손님 시점 — 차 안에서 옆·앞 파노라마 창 너머로 정거장과 1층 차도를 본다
      camTmp.set(v.len / 2 - 4.0, 1.95, -0.6);
      v.group.localToWorld(camTmp);
      lookTmp.set(v.len / 2 - 12.5, 1.2, -30);
      v.group.localToWorld(lookTmp);
      const k = 1 - Math.exp(-raw * 8);
      camera.position.lerp(camTmp, state.camReady ? k : 1);
      smoothLook.lerp(lookTmp, state.camReady ? Math.min(1, k * 1.6) : 1);
      camera.lookAt(smoothLook);
      controls.target.copy(smoothLook);
      state.camReady = true;
    } else if (state.mode === 'forward') {
      // 자율주행 전방 — 무인 운전 시점
      camTmp.set(v.len / 2 + 1.5, 2.15, 0.0);
      v.group.localToWorld(camTmp);
      lookTmp.set(v.len / 2 + 320, 1.85, 0);
      v.group.localToWorld(lookTmp);
      const k = 1 - Math.exp(-raw * 10);
      camera.position.lerp(camTmp, state.camReady ? k : 1);
      smoothLook.lerp(lookTmp, state.camReady ? Math.min(1, k * 1.7) : 1);
      camera.lookAt(smoothLook);
      controls.target.copy(smoothLook);
      state.camReady = true;
    } else if (state.mode === 'top') {
      // 항공 탑뷰 — 하늘 정거장·방음벽·아래 차도를 내려다본다
      desired.copy(pointer).add(new THREE.Vector3(-18, 52, -30));
      desiredLook.copy(pointer).add(new THREE.Vector3(34, 0, 6));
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

    // 그림자 추적
    world.sunFollow(state.mode === 'free' || state.mode === 'section' || state.mode === 'station'
      ? controls.target
      : pointer);

    hudT += raw;
    if (hudT > 0.2) {
      hudT = 0;
      updateHud();
    }

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  updateHud();
  frame();

  window.__sky = {
    scene, camera, renderer, world, state, fleets, traffics, controls,
    setMode, setRoute, setVehicle, setNightFx, flyToStation,
    fleet, corridor,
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
