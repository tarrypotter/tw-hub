/* 하늘열차 3D — 하늘열차(무인 궤도차) 와 광역전기버스(무인 자율주행) 모델 + 운행 시뮬레이션 */
import * as THREE from './three.module.js';
import { makeLED, makeLabel } from './textures.js';
import { DECK, TRACK, RAIL_TOP } from './world.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function carShape(len, nose) {
  const s = new THREE.Shape();
  if (nose) {
    s.moveTo(0.12, 0.62);
    s.quadraticCurveTo(0.2, 1.62, 0.9, 2.16);
    s.quadraticCurveTo(1.9, 2.78, 3.1, 2.82);
    s.lineTo(len - 0.1, 2.82);
    s.quadraticCurveTo(len, 2.82, len, 2.6);
    s.lineTo(len, 0.62);
    s.lineTo(0.12, 0.62);
  } else {
    s.moveTo(0, 0.5);
    s.lineTo(len, 0.5);
    s.lineTo(len, 2.68);
    s.lineTo(0, 2.68);
    s.lineTo(0, 0.5);
  }
  // 옆면 창 개구부
  for (let w = 0; w < 4; w++) {
    const x0 = 2.7 + w * 1.35;
    const hole = new THREE.Path();
    hole.moveTo(x0, 1.47);
    hole.lineTo(x0 + 1.12, 1.47);
    hole.lineTo(x0 + 1.12, 2.43);
    hole.lineTo(x0, 2.43);
    hole.lineTo(x0, 1.47);
    s.holes.push(hole);
  }
  return s;
}

function extrudeBody(len, width, nose, depthInset = 0) {
  const geo = new THREE.ExtrudeGeometry(carShape(len, nose), {
    depth: width - 0.3, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15,
    bevelSegments: 3, curveSegments: 16, steps: 1,
  });
  geo.translate(0, 0, -(width - 0.3) / 2);
  geo.computeBoundingBox();
  return geo;
}

export function buildFleet(corridor, kind, world) {
  const isTrain = kind === 'train';
  const group = new THREE.Group();
  corridor.root.add(group);

  const stations = corridor.cfg.stations;
  const ends = `${stations[0].name} ↔ ${stations[stations.length - 1].name}`;
  const ledTex = isTrain
    ? makeLED('하늘열차', ends, 4)
    : makeLED('자율주행 광역전기버스', ends, 4);
  const ledMat = new THREE.MeshStandardMaterial({
    map: ledTex, emissiveMap: ledTex, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.4,
  });
  const capTex = makeLabel('정원 200명', '무인 자율주행 · 5분 간격', 4);
  const capMat = new THREE.MeshStandardMaterial({
    map: capTex, emissiveMap: capTex, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.45, transparent: true,
  });

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf3f6f8, roughness: 0.36, metalness: 0.16, side: THREE.DoubleSide });
  const bodyMat2 = new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.45, metalness: 0.2, side: THREE.DoubleSide });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0d1e28, roughness: 0.08, metalness: 0.72, transparent: true, opacity: 0.72 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1b2026, roughness: 0.62, metalness: 0.3, side: THREE.DoubleSide });
  const lidarMat = new THREE.MeshStandardMaterial({
    color: 0x1a6d7e, emissive: 0x3ce6ff, emissiveIntensity: 1.4, roughness: 0.35,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff6e0, emissive: 0xfff0c8, emissiveIntensity: 0.6, roughness: 0.3,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x8e1b1b, emissive: 0xff2b2b, emissiveIntensity: 0.8, roughness: 0.4,
  });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x2a4a58, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.42,
    emissive: 0xffe0b0, emissiveIntensity: 0.0, side: THREE.DoubleSide, depthWrite: false,
  });

  const box = (w, h, d, mat, x, y, z, parent, shadow = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (shadow) m.castShadow = true;
    parent.add(m);
    return m;
  };

  function makeTrain() {
    const v = new THREE.Group();
    const carLen = 8.6;
    const gap = 1.4;
    const total = carLen * 3 + gap * 2;
    const cars = [];
    const doors = [];
    for (let i = 0; i < 3; i++) {
      const car = new THREE.Group();
      const cx = total / 2 - carLen - i * (carLen + gap);
      car.position.x = cx;
      const nose = i === 0;
      const tailNose = i === 2;
      // 몸체 (앞차는 앞쪽 경사, 뒷차는 반대로)
      const body = new THREE.Mesh(extrudeBody(carLen, 2.62, nose), bodyMat);
      body.castShadow = true;
      body.receiveShadow = true;
      if (tailNose) body.rotation.y = Math.PI;
      car.add(body);
      // 실내 (바닥 · 천장 · 좌석) — 손님 시점용
      box(carLen - 0.8, 0.08, 2.3, new THREE.MeshStandardMaterial({ color: 0xd7dde2, roughness: 0.7 }), carLen * 0.5, 0.86, 0, car);
      box(carLen - 1.0, 0.06, 2.0, new THREE.MeshStandardMaterial({ color: 0xf2f6fa, emissive: 0xfff0d0, emissiveIntensity: 1.4, roughness: 0.6 }), carLen * 0.5, 2.62, 0, car);
      for (let sd = 0; sd < 5; sd++) {
        const sx = 1.5 + sd * 1.35;
        for (const s2 of [-1, 1]) {
          box(0.62, 0.42, 0.55, new THREE.MeshStandardMaterial({ color: 0x2f5f80, roughness: 0.8 }), sx, 1.16, s2 * 0.78, car);
          box(0.62, 0.55, 0.12, new THREE.MeshStandardMaterial({ color: 0x2f5f80, roughness: 0.8 }), sx, 1.42, s2 * 1.04, car);
        }
      }
      // 하부 스커트 (검정 + 시안 라인)
      box(carLen - 0.3, 0.5, 2.66, darkMat, carLen * 0.5, 0.88, 0, car);
      for (const s of [-1, 1]) {
        box(carLen - 0.5, 0.06, 0.06, lidarMat, carLen * 0.5, 1.18, s * 1.33, car);
      }
      // 옆 창 (한 칸씩, 파노라마)
      for (const s of [-1, 1]) {
        for (let w = 0; w < 4; w++) {
          const wx = 2.7 + w * 1.35;
          box(1.12, 0.95, 0.05, winMat, wx + 0.56, 1.95, s * 1.33, car);
        }
        // 창 위 실루엣 라인
        box(carLen - 1.9, 0.07, 0.05, bodyMat2, carLen * 0.52, 2.5, s * 1.33, car);
      }
      // 지붕 (둥근 지붕 띠 + 장비)
      box(carLen - 0.8, 0.1, 2.0, bodyMat2, carLen * 0.5, 2.95, 0, car);
      box(1.4, 0.24, 1.4, darkMat, carLen * 0.5, 3.09, 0, car);
      box(0.82, 0.1, 0.82, lidarMat, carLen * 0.5, 3.23, 0, car);
      // 대차
      for (const bx of [1.5, carLen - 1.9]) {
        box(1.9, 0.38, 2.0, darkMat, bx, 0.16, 0, car);
      }
      // 앞차: 운전실 없음 · 전면 유리 · 행선 LED · 라이다 · 헤드라이트
      if (nose) {
        const wsGeo = new THREE.BoxGeometry(0.08, 1.5, 2.08);
        const ws = new THREE.Mesh(wsGeo, glassMat);
        ws.position.set(0.62, 1.86, 0);
        ws.rotation.z = -0.62;
        car.add(ws);
        // 전면 행선 LED
        const led = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.46), ledMat);
        led.position.set(0.34, 2.5, 0);
        led.rotation.y = Math.PI / 2;
        led.rotation.x = Math.PI / 2;
        led.rotation.z = Math.PI / 2;
        car.add(led);
        // 라이다 스트립
        box(0.1, 0.13, 1.95, lidarMat, 0.28, 1.12, 0, car);
        box(0.16, 0.3, 0.5, lidarMat, 0.2, 2.28, 0, car);
        // 전조등
        box(0.1, 0.16, 0.42, headMat, 0.14, 1.42, 0.82, car);
        box(0.1, 0.16, 0.42, headMat, 0.14, 1.42, -0.82, car);
        // 측면 행선
        const sideLed = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.4), ledMat);
        sideLed.position.set(1.6, 2.42, 1.325);
        car.add(sideLed);
        // 정원 표시 (200명)
        const cap = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.46), capMat);
        cap.position.set(4.2, 0.95, 1.325);
        car.add(cap);
      }
      if (tailNose) {
        box(0.1, 0.18, 0.4, tailMat, 0.1, 1.4, 0.8, car);
        box(0.1, 0.18, 0.4, tailMat, 0.1, 1.4, -0.8, car);
      }
      // 문 (승강장 쪽 = 로컬 -Z)
      for (const dx of [carLen * 0.28, carLen * 0.68]) {
        box(1.0, 1.75, 0.06, darkMat, dx, 1.62, -1.32, car);
        const dg = new THREE.Group();
        dg.position.set(dx, 1.62, -1.35);
        car.add(dg);
        const p1 = box(0.48, 1.7, 0.06, bodyMat, -0.24, 0, 0, dg);
        const p2 = box(0.48, 1.7, 0.06, bodyMat, 0.24, 0, 0, dg);
        doors.push({ p1, p2 });
      }
      cars.push(car);
      v.add(car);
    }
    // 연결부 (벨로우즈)
    for (const bx of [-total / 2 + carLen + gap / 2, -total / 2 + carLen * 2 + gap * 1.5]) {
      box(1.5, 2.1, 2.1, darkMat, bx, 1.3, 0, v);
    }
    return { group: v, doors, len: total, height: 3.1 };
  }

  function makeBus() {
    const v = new THREE.Group();
    const frontLen = 6.6;
    const rearLen = 5.6;
    const gap = 0.9;
    const total = frontLen + rearLen + gap;
    const doors = [];

    const front = new THREE.Group();
    front.position.x = total / 2 - frontLen / 2;
    const fb = new THREE.Mesh(extrudeBody(frontLen, 2.55, true), bodyMat);
    fb.castShadow = true;
    fb.receiveShadow = true;
    front.add(fb);
    v.add(front);

    const rear = new THREE.Group();
    rear.position.x = -total / 2 + rearLen / 2;
    const rb = new THREE.Mesh(extrudeBody(rearLen, 2.55, false), bodyMat);
    rb.rotation.y = Math.PI;
    rb.castShadow = true;
    rear.add(rb);
    v.add(rear);

    // 파노라마 창
    for (const s of [-1, 1]) {
      box(frontLen * 0.74, 1.05, 0.05, winMat, frontLen * 0.56, 2.02, s * 1.29, front);
      box(rearLen * 0.8, 1.0, 0.05, winMat, rearLen * 0.5, 2.0, s * 1.29, rear);
      box(frontLen * 0.9, 0.14, 0.05, lidarMat, frontLen * 0.5, 1.0, s * 1.29, front);
    }
    // 전면 유리 · LED · 라이다
    const ws = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.45, 2.0), glassMat);
    ws.position.set(0.6, 2.02, 0);
    ws.rotation.z = -0.42;
    front.add(ws);
    const led = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.42), ledMat);
    led.position.set(0.22, 2.62, 0);
    led.rotation.y = Math.PI / 2;
    led.rotation.x = Math.PI / 2;
    led.rotation.z = Math.PI / 2;
    front.add(led);
    const sideLed = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.42), ledMat);
    sideLed.position.set(1.5, 2.66, 1.3);
    front.add(sideLed);
    const cap = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.48), capMat);
    cap.position.set(3.6, 1.05, 1.3);
    front.add(cap);
    box(0.1, 0.12, 1.9, lidarMat, 0.2, 1.5, 0, front);
    box(0.16, 0.26, 0.46, lidarMat, 0.14, 2.34, 0, front);
    box(0.1, 0.16, 0.4, headMat, 0.12, 1.06, 0.74, front);
    box(0.1, 0.16, 0.4, headMat, 0.12, 1.06, -0.74, front);
    box(0.1, 0.18, 0.38, tailMat, 0.06, 1.1, 0.72, rear);
    box(0.1, 0.18, 0.38, tailMat, 0.06, 1.1, -0.72, rear);

    // 지붕 (배터리 · 라이다 포드)
    box(frontLen - 0.9, 0.2, 2.2, bodyMat2, frontLen * 0.5, 3.02, 0, front);
    box(rearLen - 0.7, 0.2, 2.2, bodyMat2, rearLen * 0.5, 3.02, 0, rear);
    box(1.2, 0.26, 1.2, darkMat, frontLen * 0.5, 3.16, 0, front);
    box(0.7, 0.1, 0.7, lidarMat, frontLen * 0.5, 3.32, 0, front);

    // 바퀴 (고무 타이어 + 휠 아치)
    const wheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.34, 16);
    const rimGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.36, 12);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.95 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xaeb6bd, roughness: 0.4, metalness: 0.8 });
    const addWheel = (parent, x) => {
      for (const s of [-1, 1]) {
        const t = new THREE.Mesh(wheelGeo, tireMat);
        t.rotation.x = Math.PI / 2;
        t.position.set(x, 0.52, s * 1.06);
        parent.add(t);
        const r = new THREE.Mesh(rimGeo, rimMat);
        r.rotation.x = Math.PI / 2;
        r.position.set(x, 0.52, s * 1.12);
        parent.add(r);
        // 휠 아치
        const arch = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 8, 16, Math.PI), darkMat);
        arch.position.set(x, 0.52, s * 1.2);
        arch.rotation.y = Math.PI / 2;
        parent.add(arch);
      }
    };
    addWheel(front, frontLen * 0.72);
    addWheel(rear, rearLen * 0.24);
    addWheel(rear, rearLen * 0.74);

    // 굴절 연결부
    box(gap + 0.5, 2.4, 2.1, darkMat, 0, 1.5, 0, v);

    // 출입문 (로컬 -Z = 승강장 쪽)
    for (const [parent, dx] of [[front, frontLen * 0.5], [rear, rearLen * 0.42]]) {
      box(1.15, 2.05, 0.06, darkMat, dx, 1.35, -1.3, parent);
      const dg = new THREE.Group();
      dg.position.set(dx, 1.35, -1.33);
      parent.add(dg);
      const p1 = box(0.55, 2.0, 0.06, bodyMat, -0.28, 0, 0, dg);
      const p2 = box(0.55, 2.0, 0.06, bodyMat, 0.28, 0, 0, dg);
      doors.push({ p1, p2 });
    }

    return { group: v, doors, len: total, height: 3.4 };
  }

  const make = isTrain ? makeTrain : makeBus;
  const vehicleZ = isTrain ? TRACK.a : TRACK.a;
  const baseY = isTrain ? RAIL_TOP : DECK.y + 0.1;

  const vehicles = [];
  const starts = [0.16, 0.45, 0.66, 0.88];
  starts.forEach((f, i) => {
    const built = make();
    built.group.position.set(0, baseY, vehicleZ);
    group.add(built.group);
    const st = corridor.cfg.stations;
    const tx = corridor.x0 + (corridor.x1 - corridor.x0) * f;
    let idx = 0;
    let best = Infinity;
    st.forEach((s, k) => {
      const d = Math.abs(s.x - tx);
      if (d < best) { best = d; idx = k; }
    });
    const vehicle = {
      ...built,
      pos: tx,
      z: vehicleZ,
      v: 8,
      vmax: isTrain ? 16.5 : 14.5,
      accel: isTrain ? 0.95 : 1.1,
      decel: isTrain ? 1.25 : 1.35,
      dir: 1,
      state: 'run',
      dwell: 0,
      targetIdx: Math.min(st.length - 1, idx + 1),
      doorOpen: 0,
      doorTarget: 0,
      heading: 0,
    };
    vehicles.push(vehicle);
  });

  const api = {
    kind, group, vehicles, ledMat, winMat, lidarMat, headMat, tailMat,
    setNight(on) {
      winMat.emissiveIntensity = on ? 0.85 : 0.0;
      lidarMat.emissiveIntensity = on ? 2.4 : 1.0;
      headMat.emissiveIntensity = on ? 2.2 : 0.5;
      tailMat.emissiveIntensity = on ? 1.6 : 0.7;
      ledMat.emissiveIntensity = on ? 1.7 : 0.9;
    },
    update(dt, paused) {
      if (paused || dt <= 0) return;
      const st = corridor.cfg.stations;
      const n = st.length;
      for (const v of vehicles) {
        if (v.state === 'dwell') {
          v.dwell -= dt;
          v.doorTarget = 1;
          if (v.dwell <= 0) {
            v.state = 'run';
            v.doorTarget = 0;
            // 다음 목적지 / 종점에서 방향 전환
            if (v.dir > 0) {
              if (v.targetIdx < n - 1) v.targetIdx += 1;
              else { v.dir = -1; v.targetIdx = n - 2; v.heading = Math.PI; v.state = 'turn'; v.dwell = 2.2; }
            } else {
              if (v.targetIdx > 0) v.targetIdx -= 1;
              else { v.dir = 1; v.targetIdx = 1; v.heading = 0; v.state = 'turn'; v.dwell = 2.2; }
            }
          }
        } else if (v.state === 'turn') {
          v.dwell -= dt;
          const laneZ = v.dir > 0 ? TRACK.a : TRACK.b;
          v.z += (laneZ - v.z) * Math.min(1, dt * 2.2);
          v.heading += (Math.PI * (v.dir > 0 ? 0 : 1) - v.heading) * Math.min(1, dt * 3.2);
          if (v.dwell <= 0) { v.z = laneZ; v.state = 'run'; }
        } else {
          const target = st[v.targetIdx];
          const dist = v.dir > 0 ? target.x - v.pos : v.pos - target.x;
          const vTargetSpeed = Math.min(v.vmax, Math.sqrt(Math.max(0, 2 * v.decel * (dist - 0.6))));
          if (vTargetSpeed > v.v) v.v = Math.min(vTargetSpeed, v.v + v.accel * dt);
          else v.v = Math.max(0, v.v - v.decel * 1.35 * dt);
          v.pos += v.v * dt * v.dir;
          if (dist <= 0.6 && v.v < 0.35) {
            v.pos = target.x;
            v.v = 0;
            v.state = 'dwell';
            v.dwell = 4.4;
            v.doorTarget = 1;
          }
        }
        // 문 애니메이션
        v.doorOpen += (v.doorTarget - v.doorOpen) * Math.min(1, dt * 5.5);
        for (const d of v.doors) {
          d.p1.position.x = -0.24 - 0.4 * v.doorOpen;
          d.p2.position.x = 0.24 + 0.4 * v.doorOpen;
        }
        v.group.position.set(v.pos, v.group.position.y, v.z);
        v.group.rotation.y = v.heading;
      }
    },
    speedKmh(v) {
      return (v ? v.v : 0) * 3.6;
    },
  };
  return api;
}
