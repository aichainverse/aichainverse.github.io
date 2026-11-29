// First-person walking: keys, drag-to-look, wheel steps, click-to-walk,
// a touch joystick, and "look at a work and press Enter".
import * as THREE from 'three';
import { walkable } from './world.js';
import { findPath } from './nav.js';

const EYE = 1.65;
const SPEED = 2.6, FAST = 5.2;

export class Controls {
  constructor(camera, dom, { pickables, onPick, onHover, onFocus }) {
    this.camera = camera; this.dom = dom;
    this.pickables = pickables; this.onPick = onPick; this.onHover = onHover; this.onFocus = onFocus;
    this.pos = new THREE.Vector2(0, 0);
    this.yaw = 0; this.pitch = -0.05;
    this.keys = new Set();
    this.path = null; this.arrive = null; this.lookTarget = null;
    this.joy = new THREE.Vector2();
    this.enabled = true;
    this.ray = new THREE.Raycaster();
    this.ray.far = 40;
    this.pointer = new THREE.Vector2();
    this.drag = null;
    this.focus = null; this._focusT = 0;

    addEventListener('keydown', (e) => {
      if (e.target.closest?.('input, textarea')) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
        this.keys.add(k); this.cancelWalk();
        if (k.startsWith('arrow')) e.preventDefault();
      }
      if (k === 'r') this.pitch = 0;
      if (k === 'enter' && this.focus && this.enabled) this.onPick(this.focus, { direct: true });
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.keys.clear());

    dom.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      this.drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId };
      dom.setPointerCapture(e.pointerId);
    });
    dom.addEventListener('pointermove', (e) => {
      this.setPointer(e);
      if (this.drag && this.drag.id === e.pointerId) {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        this.drag.moved += Math.abs(dx) + Math.abs(dy);
        this.drag.x = e.clientX; this.drag.y = e.clientY;
        const k = e.pointerType === 'touch' ? 0.006 : 0.0045;
        this.yaw += dx * k; this.pitch = THREE.MathUtils.clamp(this.pitch + dy * k, -1.1, 1.1);
        if (this.drag.moved > 6) this.lookTarget = null;
      } else if (e.pointerType === 'mouse') this.hover();
    });
    dom.addEventListener('pointerup', (e) => {
      const d = this.drag; this.drag = null;
      if (!d || d.moved > 6 || !this.enabled) return;
      this.setPointer(e);
      this.click();
    });
    dom.addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.cancelWalk();
      const step = -Math.sign(e.deltaY) * 0.7;
      this.tryMove(-Math.sin(this.yaw) * step, -Math.cos(this.yaw) * step);
    }, { passive: false });

    this.setupJoystick();
  }

  setPointer(e) {
    const r = this.dom.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  hit(ndc) {
    this.ray.setFromCamera(ndc, this.camera);
    const hits = this.ray.intersectObjects(this.pickables(), false);
    return hits[0] || null;
  }

  hover() {
    const h = this.hit(this.pointer);
    const ex = h?.object.userData.exhibit || null;
    this.dom.style.cursor = ex ? 'pointer' : (h?.object.userData.floor ? 'crosshair' : 'grab');
    this.onHover?.(ex);
  }

  click() {
    const h = this.hit(this.pointer);
    if (!h) return;
    const ex = h.object.userData.exhibit;
    if (ex) this.onPick(ex, { distance: h.distance });
    else if (h.object.userData.floor) this.walkTo(h.point.x, h.point.z);
  }

  place(x, z, yaw) {
    this.cancelWalk();
    this.pos.set(x, z);
    if (yaw !== undefined) this.yaw = yaw;
    this.pitch = -0.05;
  }

  // Walk along a planned path; optionally turn to face lookAt and then call arrive().
  walkTo(x, z, { lookAt = null, arrive = null } = {}) {
    const path = findPath(this.pos.x, this.pos.y, x, z);
    this.lookTarget = null;
    if (!path) return false;
    this.path = path; this.finalLook = lookAt; this.arrive = arrive;
    return true;
  }

  cancelWalk() { this.path = null; this.arrive = null; this.finalLook = null; }

  tryMove(dx, dz) {
    const { x, y: z } = this.pos;
    if (walkable(x + dx, z + dz)) this.pos.set(x + dx, z + dz);
    else if (walkable(x + dx, z)) this.pos.x += dx;
    else if (walkable(x, z + dz)) this.pos.y += dz;
  }

  update(dt) {
    if (this.enabled) {
      const k = this.keys;
      const fwd = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0) + this.joy.y;
      const side = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0) + this.joy.x;
      const turn = (k.has('arrowright') ? 1 : 0) - (k.has('arrowleft') ? 1 : 0);
      this.yaw -= turn * dt * 1.8;
      if (fwd || side) {
        const sp = (k.has('shift') ? FAST : SPEED) * dt;
        const len = Math.min(1, Math.hypot(fwd, side)) / (Math.hypot(fwd, side) || 1);
        const sx = Math.sin(this.yaw), cz = Math.cos(this.yaw);
        this.tryMove((-sx * fwd + cz * side) * len * sp, (-cz * fwd - sx * side) * len * sp);
      }
    }

    if (this.path?.length) {
      const [tx, tz] = this.path[0];
      const dx = tx - this.pos.x, dz = tz - this.pos.y;
      const d = Math.hypot(dx, dz);
      const step = SPEED * 1.35 * dt;
      if (d <= step) {
        this.pos.set(tx, tz); this.path.shift();
        if (!this.path.length) {
          this.path = null;
          if (this.finalLook) this.lookTarget = this.finalLook;
          const cb = this.arrive; this.arrive = null; this.finalLook = null;
          cb?.();
        }
      } else {
        this.pos.x += (dx / d) * step; this.pos.y += (dz / d) * step;
        // Face the direction of travel, unless we are close to a work to look at.
        const want = Math.atan2(-dx, -dz);
        let dy = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
        this.yaw += dy * Math.min(1, dt * 5);
        this.pitch += (-0.05 - this.pitch) * Math.min(1, dt * 3);
      }
    }

    if (this.lookTarget) {
      const t = this.lookTarget;
      const dx = t.x - this.pos.x, dz = t.z - this.pos.y;
      const wantYaw = Math.atan2(-dx, -dz);
      const wantPitch = Math.atan2(t.y - EYE, Math.hypot(dx, dz));
      const dy = Math.atan2(Math.sin(wantYaw - this.yaw), Math.cos(wantYaw - this.yaw));
      const k = Math.min(1, dt * 5);
      this.yaw += dy * k;
      this.pitch += (wantPitch - this.pitch) * k;
      if (Math.abs(dy) < 0.003 && Math.abs(wantPitch - this.pitch) < 0.003) this.lookTarget = null;
    }

    this.camera.position.set(this.pos.x, EYE, this.pos.y);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    // What's in the middle of the view? (for the Enter prompt)
    this._focusT -= dt;
    if (this._focusT <= 0) {
      this._focusT = 0.15;
      const h = this.hit(new THREE.Vector2(0, 0));
      const ex = h && h.distance < 6 ? h.object.userData.exhibit || null : null;
      if (ex !== this.focus) { this.focus = ex; this.onFocus?.(ex); }
    }
  }

  setupJoystick() {
    const pad = document.getElementById('joystick');
    if (!pad) return;
    const knob = pad.querySelector('span');
    let id = null, cx = 0, cy = 0;
    const R = 46;
    pad.addEventListener('pointerdown', (e) => {
      id = e.pointerId; pad.setPointerCapture(id);
      const r = pad.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;
      this.cancelWalk(); e.stopPropagation();
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const l = Math.hypot(dx, dy); if (l > R) { dx *= R / l; dy *= R / l; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.joy.set(dx / R, -dy / R);
    });
    const end = (e) => { if (e.pointerId !== id) return; id = null; this.joy.set(0, 0); knob.style.transform = ''; };
    pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  }
}
