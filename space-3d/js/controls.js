/* 시점 조작: 1인칭 걷기 / 드론 오빗 / 스팟 이동 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ROOM } from './world.js';

const EYE = 1.62;

export class SpaceControls {
  constructor(camera, dom, world) {
    this.camera = camera;
    this.dom = dom;
    this.world = world;
    this.mode = 'walk';
    this.yaw = 0.35;
    this.pitch = -0.02;
    this.pos = new THREE.Vector3(-2.0, 0, 8.2);
    this.vel = new THREE.Vector2();
    this.keys = new Set();
    this.joy = new THREE.Vector2();
    this.joyActive = false;
    this.bob = 0;
    this.phase = 0;
    this.radius = 0.32;
    this.tween = null;
    this.dragging = false;
    this.dragMoved = 0;
    this.lastX = 0;
    this.lastY = 0;
    this.onTap = null;
    this.enabled = true;
    this._bindInput();

    this.orbit = new OrbitControls(camera, dom);
    this.orbit.enabled = false;
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.075;
    this.orbit.minDistance = 4;
    this.orbit.maxDistance = 55;
    this.orbit.maxPolarAngle = Math.PI * 0.495;
    this.orbit.minPolarAngle = 0.12;
    this.orbit.target.set(0, 1.1, 0);
    this.orbit.rotateSpeed = 0.55;
    this.orbit.zoomSpeed = 0.8;
    this.orbit.panSpeed = 0.6;
    this.orbit.screenSpacePanning = true;
    this.orbit.enablePan = true;

    this._setWalkCamera();
  }

  /* ── 입력 ── */
  _bindInput() {
    const dom = this.dom;
    this._onKeyDown = (e) => {
      if (e.target && /input|textarea/i.test(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      this.keys.add(k);
      if (k === 'shift') this.run = true;
    };
    this._onKeyUp = (e) => {
      const k = e.key.toLowerCase();
      this.keys.delete(k);
      if (k === 'shift') this.run = false;
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);

    dom.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'walk' || !this.enabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.dragging = true;
      this.dragMoved = 0;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      dom.setPointerCapture?.(e.pointerId);
    });
    dom.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.dragMoved += Math.abs(dx) + Math.abs(dy);
      if (this.dragMoved < 4) return;
      this.yaw -= dx * 0.0032;
      this.pitch -= dy * 0.0028;
      this.pitch = Math.max(-1.15, Math.min(1.1, this.pitch));
    });
    const endDrag = (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      dom.releasePointerCapture?.(e.pointerId);
      if (this.dragMoved < 7 && this.onTap) this.onTap(e);
    };
    dom.addEventListener('pointerup', endDrag);
    dom.addEventListener('pointercancel', () => {
      this.dragging = false;
    });
  }

  attachJoystick(el, knob) {
    this.joyEl = el;
    this.joyKnob = knob;
    const R = 46;
    let id = null;
    const start = (e) => {
      if (id !== null) return;
      id = e.pointerId;
      el.setPointerCapture?.(id);
      move(e);
    };
    const move = (e) => {
      if (e.pointerId !== id) return;
      const r = el.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy);
      if (len > R) {
        dx = (dx / len) * R;
        dy = (dy / len) * R;
      }
      this.joy.set(dx / R, dy / R);
      this.joyActive = true;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      e.preventDefault();
    };
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      this.joy.set(0, 0);
      this.joyActive = false;
      knob.style.transform = 'translate(0,0)';
    };
    el.addEventListener('pointerdown', start);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  /* ── 모드 ── */
  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === 'orbit') {
      this.orbit.enabled = true;
      this.orbit.target.set(this.pos.x, 1.1, this.pos.z);
      const off = new THREE.Vector3(0, 12, 16);
      this.camera.position.copy(this.orbit.target).add(off);
      this.orbit.update();
    } else {
      this.orbit.enabled = false;
      this._setWalkCamera();
    }
  }

  _setWalkCamera() {
    this.camera.position.set(this.pos.x, EYE + this.bob, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  setWalkPose(x, z, yaw, pitch, instant = false) {
    if (instant) {
      this.pos.set(x, 0, z);
      this.yaw = yaw;
      this.pitch = pitch;
      this._setWalkCamera();
      return;
    }
    this.tweenTo({ kind: 'walk', x, z, yaw, pitch }, 1.15);
  }

  tweenTo(to, dur = 1.2) {
    let from;
    if (to.kind === 'walk') {
      from = { x: this.pos.x, z: this.pos.z, yaw: this.yaw, pitch: this.pitch };
      // 짧은 쪽으로 회전
      let dy = to.yaw - from.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      to = { ...to, yaw: from.yaw + dy };
    } else {
      const sp = new THREE.Spherical().setFromVector3(
        this.camera.position.clone().sub(this.orbit.target)
      );
      from = {
        target: this.orbit.target.clone(),
        dist: sp.radius,
        azim: sp.theta,
        polar: sp.phi,
      };
      let da = to.azim - from.azim;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      to = { ...to, azim: from.azim + da };
    }
    this.tween = { from, to, t: 0, dur };
    if (to.kind === 'orbit') this.orbit.enabled = false;
  }

  teleport(spot) {
    if (!spot) return;
    if (this.mode === 'walk') {
      const [x, z, yaw, pitch] = spot.walk;
      this.setWalkPose(x, z, yaw, pitch);
    } else {
      const [target, dist, azim, polar] = spot.orbit;
      this.tweenTo(
        { kind: 'orbit', target: new THREE.Vector3(...target), dist, azim, polar },
        1.25
      );
    }
  }

  /* ── 충돌 ── */
  _blocked(x, z) {
    const r = this.radius;
    // ㄴ자 평면 안쪽만 걸을 수 있다
    if (!ROOM.inside(x, z, r)) return true;
    for (const c of this.world.colliders) {
      if (!c.on) continue;
      if (x + r > c.x1 && x - r < c.x2 && z + r > c.z1 && z - r < c.z2) return true;
    }
    return false;
  }

  update(dt, dtReal) {
    const dtTween = Math.min(dtReal ?? dt, 0.35);
    dt = Math.min(dt, 0.05);
    if (this.tween) {
      this.tween.t += dtTween;
      const k = Math.min(1, this.tween.t / this.tween.dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const { from, to } = this.tween;
      if (to.kind === 'walk') {
        this.pos.x = from.x + (to.x - from.x) * e;
        this.pos.z = from.z + (to.z - from.z) * e;
        this.yaw = from.yaw + (to.yaw - from.yaw) * e;
        this.pitch = from.pitch + (to.pitch - from.pitch) * e;
        this._setWalkCamera();
      } else {
        const target = new THREE.Vector3().lerpVectors(from.target, to.target, e);
        const dist = from.dist + (to.dist - from.dist) * e;
        const azim = from.azim + (to.azim - from.azim) * e;
        const polar = from.polar + (to.polar - from.polar) * e;
        const sp = new THREE.Spherical(dist, polar, azim);
        const p = new THREE.Vector3().setFromSpherical(sp).add(target);
        this.camera.position.copy(p);
        this.camera.lookAt(target);
        this.orbit.target.copy(target);
      }
      if (k >= 1) {
        if (to.kind === 'orbit') {
          this.orbit.enabled = true;
          this.orbit.update();
        }
        this.tween = null;
      }
    }

    if (this.mode === 'walk') {
      const kx = (this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0) - (this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0);
      const kz = (this.keys.has('d') || this.keys.has('arrowright') ? 1 : 0) - (this.keys.has('a') || this.keys.has('arrowleft') ? 1 : 0);
      // joy.y: 위로 밀면 -1 → 전진
      let fx = kx - this.joy.y;
      let fz = kz + this.joy.x;
      const len = Math.hypot(fx, fz);
      if (len > 1) {
        fx /= len;
        fz /= len;
      }
      const speed = this.keys.has('shift') ? 5.2 : 3.15;
      this.vel.x += (fx * speed - this.vel.x) * Math.min(1, dt * 9);
      this.vel.y += (fz * speed - this.vel.y) * Math.min(1, dt * 9);
      if (Math.hypot(this.vel.x, this.vel.y) < 0.02) {
        this.vel.set(0, 0);
      }
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      // 앞 = (-sin, -cos), 오른쪽 = (cos, -sin)
      const dx = (-sin * this.vel.x + cos * this.vel.y) * dt;
      const dz = (-cos * this.vel.x - sin * this.vel.y) * dt;
      let nx = this.pos.x + dx;
      if (!this._blocked(nx, this.pos.z)) this.pos.x = nx;
      let nz = this.pos.z + dz;
      if (!this._blocked(this.pos.x, nz)) this.pos.z = nz;

      const moving = Math.hypot(this.vel.x, this.vel.y);
      this.phase += dt * moving * 2.4;
      const targetBob = moving > 0.2 ? Math.sin(this.phase) * 0.022 : 0;
      this.bob += (targetBob - this.bob) * Math.min(1, dt * 10);
      if (!this.tween) this._setWalkCamera();
    } else {
      this.orbit.update();
    }
  }
}
