/* 친교실 3D — 앱 셸·조명·상호작용·미니맵 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createTextureLibrary } from './textures.js';
import { buildWorld, ROOM } from './world.js';
import { SpaceControls } from './controls.js';

const $ = (s) => document.querySelector(s);
const isTouch = window.matchMedia('(pointer: coarse)').matches;

function showFallback(msg) {
  const f = $('#fallback');
  if (f) {
    f.classList.remove('hidden');
    if (msg) {
      const p = f.querySelector('.fb-reason');
      if (p) p.textContent = msg;
    }
  }
  const l = $('#loader');
  if (l) l.classList.add('gone');
}

function toast(text, ms = 1900) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

async function boot() {
  const canvas = $('#scene');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
  } catch (e) {
    showFallback('이 브라우저에서는 WebGL을 시작할 수 없습니다.');
    return;
  }
  if (!renderer || !renderer.getContext()) {
    showFallback('이 브라우저에서는 WebGL을 사용할 수 없습니다.');
    return;
  }

  const mobile = Math.min(window.innerWidth, window.innerHeight) < 620;
  const dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.8 : 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const fovFor = () => (window.innerWidth / window.innerHeight < 1 ? 79 : 53);
  const camera = new THREE.PerspectiveCamera(fovFor(), window.innerWidth / window.innerHeight, 0.05, 400);
  camera.position.set(7.2, 1.62, 4.6);

  // 환경 반사 (스테인리스·유리에 살을 붙인다)
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  let envTex = null;
  try {
    const envScene = new RoomEnvironment();
    envTex = pmrem.fromScene(envScene, 0.04).texture;
    scene.environment = envTex;
    envScene.dispose?.();
  } catch (e) {
    /* 환경맵이 없어도 렌더링은 계속한다 */
  }

  const setProgress = (n, label) => {
    const bar = $('#loader .bar span');
    const lab = $('#loader .label');
    if (bar) bar.style.width = n + '%';
    if (lab && label) lab.textContent = label;
  };
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 20)));
  setProgress(18, '재질을 만드는 중');
  const tex = createTextureLibrary(renderer.capabilities.getMaxAnisotropy());
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 20)));
  setProgress(52, '공간을 짓는 중');
  const world = buildWorld(scene, tex, { mobile });
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 20)));
  setProgress(78, '조명을 켜는 중');

  // 모바일은 그림자 해상도를 낮춰 프레임을 지킨다
  if (mobile && world.sun) {
    world.sun.shadow.mapSize.set(1024, 1024);
    world.sun.shadow.radius = 1.6;
    if (world.sun.shadow.map) {
      world.sun.shadow.map.dispose();
      world.sun.shadow.map = null;
    }
  }

  const controls = new SpaceControls(camera, renderer.domElement, world);
  controls.onTap = (e) => handleTap(e);

  /* ── 상태 ── */
  const state = {
    mode: 'walk',
    evening: false,
    ceiling: true,
    doors: false,
    fans: true,
    ceilingAuto: true,
  };

  function applyTime() {
    const ev = state.evening;
    const open = !state.ceiling || state.mode === 'orbit';
    world.sun.intensity = ev ? 0.9 : 4.6;
    world.sun.color.set(ev ? 0xff9a5c : 0xfff1d8);
    world.hemi.intensity = (ev ? 0.34 : 0.9) * (open ? 1.5 : 1);
    world.hemi.color.set(ev ? 0x4c5a78 : 0xdfeaf6);
    world.hemi.groundColor.set(ev ? 0x3a352c : 0x9a9388);
    world.amb.intensity = (ev ? 0.1 : 0.1) + (open ? 0.2 : 0);
    if (world.topLight) world.topLight.intensity = open ? (state.evening ? 3.6 : 3.4) : 0;
    world.panelMat.emissiveIntensity = ev ? 3.2 : 1.15;
    for (const p of world.lights.points) p.intensity = ev ? 9 : 2.4;
    if (world.areaLights) {
      world.areaLights[0].intensity = ev ? 0.5 : 3.6;
      world.areaLights[1].intensity = ev ? 0.3 : 1.6;
    }
    scene.background = ev ? world.sky.evening : world.sky.day;
    scene.fog.color.set(ev ? 0x333a52 : 0xdce6ec);
    renderer.toneMappingExposure = ev ? 1.24 : 1.06;
    const b = $('#btnTime');
    if (b) {
      b.querySelector('.ico').textContent = ev ? '☀' : '☾';
      b.setAttribute('aria-label', ev ? '낮 조명으로' : '저녁 조명으로');
      b.classList.toggle('active', ev);
    }
  }
  applyTime();

  function setCeiling(v) {
    state.ceiling = v;
    world.groups.ceilingG.visible = v;
    applyTime();
    const b = $('#btnCeiling');
    if (b) b.classList.toggle('active', !v);
  }
  setCeiling(true);

  function setDoors(open) {
    state.doors = open;
    for (const d of world.doorSets) d.open = open;
    world.doorCollider.on = !open;
    const b = $('#btnDoor');
    if (b) {
      b.classList.toggle('active', open);
      b.querySelector('.ico').textContent = open ? '⊟' : '⊞';
    }
    toast(open ? '유리 중문이 열렸습니다' : '유리 중문이 닫혔습니다', 1300);
  }

  function setFans(on) {
    state.fans = on;
    for (const f of world.fans) f.spinning = on;
    const b = $('#btnFan');
    if (b) {
      b.classList.toggle('active', !on);
      b.querySelector('.ico').textContent = on ? '✳' : '✕';
    }
    toast(on ? '선풍기 회전' : '선풍기 정지', 1200);
  }
  for (const f of world.fans) f.spinning = true;

  /* ── 탭: 문 · 선풍기 ── */
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  function handleTap(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const meshes = world.clickables.map((c) => c.mesh);
    const hits = raycaster.intersectObjects(meshes, false);
    if (!hits.length) return;
    const hit = hits[0].object;
    const item = world.clickables.find((c) => c.mesh === hit);
    if (!item) return;
    if (item.type === 'door') setDoors(!state.doors);
    else if (item.type === 'fan') setFans(!state.fans);
    else if (item.type === 'showcase') toast('디저트 쇼케이스 · 오늘의 케이크 3종', 1800);
  }

  /* ── 미니맵 ── */
  const mm = $('#minimap');
  const mctx = mm ? mm.getContext('2d') : null;
  const MW = mm ? mm.width : 0;
  const MH = mm ? mm.height : 0;
  const PAD = 12;
  const mapScale = Math.min((MW - PAD * 2) / 26, (MH - PAD * 2) / 15);
  function mx(x) {
    return PAD + (x - ROOM.minX) * mapScale;
  }
  function mz(z) {
    return PAD + (z - ROOM.minZ) * mapScale;
  }
  function drawMinimap() {
    if (!mctx) return;
    mctx.clearRect(0, 0, MW, MH);
    // 방
    mctx.fillStyle = 'rgba(22,24,27,0.55)';
    mctx.fillRect(mx(ROOM.minX), mz(ROOM.minZ), 26 * mapScale, 15 * mapScale);
    mctx.strokeStyle = 'rgba(255,255,255,0.35)';
    mctx.lineWidth = 2;
    mctx.strokeRect(mx(ROOM.minX), mz(ROOM.minZ), 26 * mapScale, 15 * mapScale);
    // 가구 블록
    for (const b of world.map.blocks) {
      mctx.fillStyle = b.color;
      mctx.globalAlpha = 0.85;
      mctx.fillRect(mx(b.x - b.w / 2), mz(b.z - b.d / 2), b.w * mapScale, b.d * mapScale);
      mctx.globalAlpha = 1;
    }
    // 창(남쪽)
    mctx.strokeStyle = 'rgba(150,205,235,0.9)';
    mctx.lineWidth = 4;
    mctx.beginPath();
    mctx.moveTo(mx(-13), mz(7.5));
    mctx.lineTo(mx(13), mz(7.5));
    mctx.stroke();
    // 유리 중문(북쪽)
    mctx.strokeStyle = 'rgba(120,220,200,0.95)';
    mctx.lineWidth = 4;
    mctx.beginPath();
    mctx.moveTo(mx(-1.2), mz(-7.5));
    mctx.lineTo(mx(5.6), mz(-7.5));
    mctx.stroke();
    // 시점
    let px, pz, yaw;
    if (controls.mode === 'walk') {
      px = controls.pos.x;
      pz = controls.pos.z;
      yaw = controls.yaw;
    } else {
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      px = camera.position.x;
      pz = camera.position.z;
      yaw = Math.atan2(-dir.x, -dir.z);
    }
    const cx = mx(px);
    const cz = mz(pz);
    // 시야 부채꼴
    mctx.save();
    mctx.translate(cx, cz);
    mctx.rotate(-yaw);
    const grad = mctx.createLinearGradient(0, 0, 0, -34);
    grad.addColorStop(0, 'rgba(255,196,60,0.55)');
    grad.addColorStop(1, 'rgba(255,196,60,0)');
    mctx.fillStyle = grad;
    mctx.beginPath();
    mctx.moveTo(0, 0);
    mctx.arc(0, 0, 34, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
    mctx.closePath();
    mctx.fill();
    mctx.restore();
    // 현재 위치 점
    mctx.beginPath();
    mctx.fillStyle = '#ffc23c';
    mctx.arc(cx, cz, 4.2, 0, Math.PI * 2);
    mctx.fill();
    mctx.strokeStyle = 'rgba(0,0,0,0.55)';
    mctx.lineWidth = 1.5;
    mctx.stroke();
  }

  /* ── UI 배선 ── */
  document.querySelectorAll('#modeSwitch button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.mode;
      if (m === state.mode) return;
      state.mode = m;
      document.querySelectorAll('#modeSwitch button').forEach((b) => b.classList.toggle('on', b === btn));
      controls.setMode(m);
      if (m === 'orbit') {
        setCeiling(false);
        controls.tweenTo(
          {
            kind: 'orbit',
            target: new THREE.Vector3(0, 1.0, 0),
            dist: 25,
            azim: 0.85,
            polar: 1.0,
          },
          1.15
        );
        toast('드론 뷰 · 드래그로 회전, 휠·핀치로 확대', 1800);
      } else {
        setCeiling(true);
        controls.setWalkPose(
          Math.min(11, Math.max(-11, controls.pos.x)),
          Math.min(6.4, Math.max(-6.6, controls.pos.z)),
          controls.yaw,
          -0.02
        );
        toast('1인칭 · 왼쪽 조이스틱 또는 WASD', 1800);
      }
      document.body.classList.toggle('orbit-mode', m === 'orbit');
    });
  });

  $('#btnTime')?.addEventListener('click', () => {
    state.evening = !state.evening;
    applyTime();
    toast(state.evening ? '저녁 조명' : '낮 조명', 1200);
  });
  $('#btnCeiling')?.addEventListener('click', () => {
    setCeiling(!state.ceiling);
    toast(state.ceiling ? '천장 보임' : '천장 숨김(위에서 내려보기)', 1400);
  });
  $('#btnDoor')?.addEventListener('click', () => setDoors(!state.doors));
  $('#btnFan')?.addEventListener('click', () => setFans(!state.fans));
  $('#btnHelp')?.addEventListener('click', () => $('#help')?.classList.toggle('hidden'));
  $('#help .close')?.addEventListener('click', () => $('#help')?.classList.add('hidden'));

  const spotNames = { all: '전체', cafe: '카페 바', dining: '식당 홀', kitchen: '주방', door: '유리 중문' };
  document.querySelectorAll('#spots button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.spot;
      document.querySelectorAll('#spots button').forEach((b) => b.classList.toggle('on', b === btn));
      controls.teleport(world.spots[k]);
      if (k === 'door' && !state.doors) {
        setTimeout(() => setDoors(true), 700);
      }
      toast(spotNames[k] + '로 이동', 1100);
    });
  });

  if (!isTouch) document.body.classList.add('desktop');
  if (isTouch) {
    const j = $('#joystick');
    const knob = j?.querySelector('.knob');
    if (j && knob) controls.attachJoystick(j, knob);
  }

  // 키보드 안내 문구는 데스크톱에서만
  if (!isTouch) $('#deskHint')?.classList.remove('hidden');

  /* ── 리사이즈 ── */
  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.fov = fovFor();
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Math.min(w, h) < 620 ? 1.8 : 2));
    renderer.setSize(w, h, false);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 220));

  /* ── 루프 ── */
  const clock = new THREE.Clock();
  let mmT = 0;
  let last = performance.now();
  renderer.compile(scene, camera);

  function frame() {
    const now = performance.now();
    const rawDt = (now - last) / 1000;
    const dt = Math.min(rawDt, 0.05);
    last = now;

    controls.update(dt, rawDt);

    // 문 애니메이션
    for (const d of world.doorSets) {
      for (const p of d.panels) {
        const tx = d.open ? p.openX : p.closedX;
        p.obj.position.x += (tx - p.obj.position.x) * Math.min(1, dt * 6);
      }
    }
    // 선풍기
    for (const f of world.fans) {
      if (f.spinning) f.rotor.rotation.z -= dt * 7.5;
    }

    mmT += dt;
    if (mmT > 0.1) {
      mmT = 0;
      drawMinimap();
    }

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  drawMinimap();
  frame();

  // 검증용 핸들 (앱 동작에는 관여하지 않는다)
  window.__space3d = {
    renderer, scene, camera, controls, world, state, tex,
    setPose(x, z, yaw, pitch) { controls.setWalkPose(x, z, yaw, pitch, true); },
    orbitTo(target, dist, azim, polar) {
      const sp = new THREE.Spherical(dist, polar, azim);
      controls.orbit.target.set(...target);
      camera.position.set(...target).add(new THREE.Vector3().setFromSpherical(sp));
      controls.orbit.update();
    },
    spot(k) { controls.teleport(world.spots[k]); },
    instantSpot(k) {
      const s = world.spots[k];
      if (!s) return;
      if (state.mode === 'walk') controls.setWalkPose(s.walk[0], s.walk[1], s.walk[2], s.walk[3], true);
      else this.orbitTo(s.orbit[0], s.orbit[1], s.orbit[2], s.orbit[3]);
    }
  };
  $('#loader')?.classList.add('gone');
  setTimeout(() => {
    toast(isTouch ? '화면을 드래그해 둘러보세요' : '드래그로 둘러보기 · WASD 이동', 2600);
  }, 900);

  // 서비스 워커 (부팅이 load 이후에 끝나도 등록되게)
  if ('serviceWorker' in navigator) {
    const reg = () => navigator.serviceWorker.register('./sw.js').catch(() => {});
    if (document.readyState === 'complete') reg();
    else window.addEventListener('load', reg, { once: true });
  }
}

boot().catch((err) => {
  if (window.console) console.error(err);
  showFallback('공간을 준비하는 중 문제가 생겼습니다. 새로 고침해 주세요.');
});
