// Shared parts for the interactive models: a round plinth, a lectern that
// names the stages, play/pause/step, and small things that fly between points.
import * as THREE from 'three';
import { canvas, toTexture, paintDemoLabel, SANS, PALETTE } from './art.js';
import { addObstacle } from './world.js';

export const MAT = {
  teal: new THREE.MeshStandardMaterial({ color: 0x35dee5, emissive: 0x0b5f63, emissiveIntensity: 0.6, roughness: 0.35, metalness: 0.2 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x3d1468, emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.5 }),
  amber: new THREE.MeshStandardMaterial({ color: 0xf5c46b, emissive: 0x5a3f12, emissiveIntensity: 0.5, roughness: 0.3, metalness: 0.6 }),
  green: new THREE.MeshStandardMaterial({ color: 0x49dc7f, emissive: 0x1a5a30, emissiveIntensity: 0.7, roughness: 0.4 }),
  navy: new THREE.MeshStandardMaterial({ color: 0x1b2560, roughness: 0.5, metalness: 0.3 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x8a96a8, roughness: 0.4, metalness: 0.7 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf1f1ee, roughness: 0.6 }),
  red: new THREE.MeshStandardMaterial({ color: 0xd65a5a, emissive: 0x4a1212, emissiveIntensity: 0.5, roughness: 0.4 }),
};

export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const clamp01 = (t) => Math.min(1, Math.max(0, t));

// A text sprite that always faces the viewer; call .set(text) to change it.
export function labelSprite(str, { w = 512, h = 128, size = 44, color = '#ffffff', bg = 'rgba(11,17,47,.88)', scale = 1 } = {}) {
  const [c, ctx] = canvas(w, h);
  const tex = toTexture(c);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(scale * w / h * 0.25, scale * 0.25, 1);
  sprite.set = (s) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(4, 4, w - 8, h - 8, h / 2 - 4) : ctx.rect(4, 4, w - 8, h - 8); ctx.fill();
    ctx.fillStyle = color; ctx.font = `700 ${size}px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(s, w / 2, h / 2 + 2);
    tex.needsUpdate = true;
  };
  sprite.set(str);
  return sprite;
}

// Little glowing things that travel along a curve from a to b.
export class Flyers {
  constructor(parent, count, material, size = 0.08) {
    this.items = Array.from({ length: count }, () => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(size, 12, 8), material);
      m.visible = false; parent.add(m); return m;
    });
  }
  // routes: [{ from: Vector3, to: Vector3, lift, delay }]; p is 0..1 across the whole move
  update(routes, p) {
    this.items.forEach((m, i) => {
      const r = routes[i];
      if (!r) { m.visible = false; return; }
      const d = r.delay || 0;
      const q = clamp01((p - d) / (1 - d) * 1.15);
      m.visible = p > d && q < 1;
      const e = ease(q);
      m.position.lerpVectors(r.from, r.to, e);
      m.position.y += Math.sin(Math.PI * e) * (r.lift ?? 0.6);
    });
  }
  hide() { this.items.forEach((m) => (m.visible = false)); }
}

export class Demo {
  // opts: { id, title, summary, stages: [{ label, detail, dur }], position, radius,
  //         lectern: { offset: [x, z], facing }, build(demo), update(demo, stage, p, dt, time), renderer }
  constructor(scene, opts) {
    Object.assign(this, opts);
    this.group = new THREE.Group();
    this.group.position.copy(opts.position);
    scene.add(this.group);
    this.stage = 0; this.t = 0; this.time = 0; this.playing = true; this.round = 1;
    this.listeners = new Set();

    // Plinth: a stepped round dais with a brass edge.
    const r = opts.radius;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.25, r + 0.35, 0.18, 64), MAT.navy);
    base.position.y = 0.09; base.receiveShadow = true;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.3, 64),
      new THREE.MeshStandardMaterial({ color: 0x172056, roughness: 0.3, metalness: 0.3 }));
    top.position.y = 0.33; top.receiveShadow = true;
    this.edge = new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 8, 96), MAT.gold);
    this.edge.rotation.x = Math.PI / 2; this.edge.position.y = 0.48;
    this.group.add(base, top, this.edge);
    this.deck = 0.48; // height of the plinth's top
    addObstacle({ x: opts.position.x, z: opts.position.z, r: r + 0.3 });

    // Lectern with the stage list.
    const [lx, lz] = opts.lectern.offset;
    const lectern = new THREE.Group();
    lectern.position.set(lx, 0, lz);
    lectern.rotation.y = opts.lectern.facing;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.14), MAT.steel);
    post.position.y = 0.52;
    this.labelCanvas = paintDemoLabel(this.title, this.stages, 0);
    this.labelTex = toTexture(this.labelCanvas, opts.renderer);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.52),
      new THREE.MeshBasicMaterial({ map: this.labelTex, toneMapped: false }));
    face.position.set(0, 1.15, 0.05); face.rotation.x = -0.55;
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.58, 0.04), MAT.navy);
    back.position.set(0, 1.15, 0.02); back.rotation.x = -0.55;
    lectern.add(post, back, face);
    this.group.add(lectern);
    addObstacle({ x: opts.position.x + lx, z: opts.position.z + lz, r: 0.45 });

    // Clicking the plinth, the lectern or anything on it opens the demo's panel.
    this.exhibit = { kind: 'demo', id: opts.id, title: this.title, demo: this,
      view: this.viewPoint() };
    this.group.traverse((o) => { if (o.isMesh) o.userData.exhibit = this.exhibit; });
    this.build?.(this);
    this.group.traverse((o) => { if (o.isMesh && !o.userData.exhibit) o.userData.exhibit = this.exhibit; });
    this.setStage(0);
  }

  // Where a visitor stands to watch (opts.view = [dx, dz] from the centre).
  viewPoint() {
    const [vx, vz] = this.view;
    return { x: this.position.x + vx, z: this.position.z + vz, lookAt: this.position.clone().setY(1.3) };
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.listeners.forEach((fn) => fn(this)); }

  setStage(i) {
    const n = this.stages.length;
    if (i >= n) this.round++;
    this.stage = ((i % n) + n) % n;
    this.t = 0;
    const c = paintDemoLabel(this.title, this.stages, this.stage);
    this.labelCanvas.getContext('2d').clearRect(0, 0, c.width, c.height);
    this.labelCanvas.getContext('2d').drawImage(c, 0, 0);
    this.labelTex.needsUpdate = true;
    this.onStage?.(this, this.stage);
    this.emit();
  }

  play() { this.playing = true; this.emit(); }
  pause() { this.playing = false; this.emit(); }
  toggle() { this.playing ? this.pause() : this.play(); }
  // Stepping while paused shows the middle of the stage, not its empty start.
  step(d) { this.setStage(this.stage + d); if (!this.playing) this.t = this.stages[this.stage].dur * 0.6; }
  next() { this.step(1); }
  prev() { this.step(-1); }
  replay() { this.round = 1; this.onReset?.(this); this.setStage(0); this.play(); }

  tick(dt) {
    this.time += dt;
    if (this.playing) {
      this.t += dt;
      if (this.t >= this.stages[this.stage].dur) this.setStage(this.stage + 1);
    }
    const p = clamp01(this.t / this.stages[this.stage].dur);
    this.update?.(this, this.stage, p, dt, this.time);
  }
}
