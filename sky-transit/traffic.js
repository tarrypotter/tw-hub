/* 하늘열차 3D — 1층 차도 차량 흐름 (승용차·트럭, 무인 열차와 무관) */
import * as THREE from './three.module.js';

const LANES = [
  { u: 4.3, dir: 1, speed: 15.5 },
  { u: 1.0, dir: 1, speed: 18.0 },
  { u: -2.4, dir: -1, speed: 17.0 },
  { u: -5.7, dir: -1, speed: 14.5 },
];

const COLORS = [0xf2f4f6, 0x2b2f36, 0x9aa3ab, 0x1f4f8a, 0x8e2b2b, 0xd9dde0, 0x3a4a3c, 0xc9a227];

export function buildTraffic(corridor, count = 18) {
  const group = new THREE.Group();
  corridor.root.add(group);
  const line = corridor.line;

  const carBody = new THREE.BoxGeometry(4.4, 0.85, 1.85);
  const cabinGeo = new THREE.BoxGeometry(2.3, 0.72, 1.7);
  const truckBox = new THREE.BoxGeometry(5.4, 2.3, 2.1);
  const truckCab = new THREE.BoxGeometry(2.0, 1.9, 2.0);
  const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 10);
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x16222b, roughness: 0.12, metalness: 0.6 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.95 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xfff0c0, emissiveIntensity: 0.55, roughness: 0.4 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x7e1414, emissive: 0xff2020, emissiveIntensity: 0.7, roughness: 0.4 });

  const cars = [];
  let seed = 97;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  for (let i = 0; i < count; i++) {
    const lane = LANES[i % LANES.length];
    const isTruck = i % 7 === 3;
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: COLORS[Math.floor(rnd() * COLORS.length)], roughness: 0.42, metalness: 0.35 });
    if (isTruck) {
      const bx = new THREE.Mesh(truckBox, new THREE.MeshStandardMaterial({ color: 0xe7e9ea, roughness: 0.6 }));
      bx.position.set(-1.4, 1.35, 0);
      bx.castShadow = true;
      g.add(bx);
      const cab = new THREE.Mesh(truckCab, bodyMat);
      cab.position.set(2.6, 0.95, 0);
      cab.castShadow = true;
      g.add(cab);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.7, 1.7), glassMat);
      win.position.set(3.6, 1.35, 0);
      g.add(win);
    } else {
      const body = new THREE.Mesh(carBody, bodyMat);
      body.position.y = 0.62;
      body.castShadow = true;
      g.add(body);
      const cabin = new THREE.Mesh(cabinGeo, glassMat);
      cabin.position.set(-0.15, 1.3, 0);
      g.add(cabin);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 1.6), bodyMat);
      roof.position.set(-0.15, 1.68, 0);
      g.add(roof);
    }
    for (const wx of [-1.4, 1.4]) {
      for (const wz of [-0.92, 0.92]) {
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.rotation.x = Math.PI / 2;
        w.position.set(wx, 0.34, wz);
        g.add(w);
      }
    }
    for (const sgn of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.36), headMat);
      h.position.set(2.2, 0.72, sgn * 0.62);
      g.add(h);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.34), tailMat);
      t.position.set(-2.22, 0.72, sgn * 0.62);
      g.add(t);
    }
    group.add(g);
    cars.push({
      obj: g,
      s: 10 + ((i * 53.7) % Math.max(20, line.len - 20)),
      u: lane.u,
      dir: lane.dir,
      speed: lane.speed * (0.82 + rnd() * 0.35),
    });
  }

  return {
    group, cars,
    setNight(on) {
      headMat.emissiveIntensity = on ? 2.4 : 0.5;
      tailMat.emissiveIntensity = on ? 1.8 : 0.65;
    },
    update(dt, paused) {
      if (paused || dt <= 0) return;
      const L = line.len;
      for (const c of cars) {
        c.s += c.speed * dt * c.dir;
        if (c.s > L - 6) c.s = 6;
        if (c.s < 6) c.s = L - 6;
        const f = line.frame(c.s);
        c.obj.position.set(f.p.x + f.side.x * c.u, 0.05, f.p.z + f.side.z * c.u);
        c.obj.rotation.y = f.h + (c.dir > 0 ? 0 : Math.PI);
      }
    },
  };
}
