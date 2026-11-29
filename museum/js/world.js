// The building: rooms, walls with doorways, floors, ceilings and lights.
// Coordinates are metres; +x is east, -z is north, y is up.
// The two halls grow with the number of stories, so layout(stories) runs first.
import * as THREE from 'three';
import { paintGridFloor, HALLS } from './art.js';

export const WALL_T = 0.2;

// Sizes of one story "bay" on a hall wall.
export const BAY = { screenW: 3.2, shortW: 0.62, shortStep: 0.8, gap: 1.8, margin: 1.6 };
export const bayWidth = (s) => BAY.screenW + (s.shorts.length ? 0.45 + s.shorts.length * BAY.shortStep : 0) + BAY.gap;

export const ROOMS = [];
export const DOORS = [];

// Video walls in the Explainer Library and the Shorts Gallery: two rows of tiles.
export const TILE = {
  video: { w: 2.0, h: 2.0 * 350 / 480, step: 2.4, rows: [3.55, 1.95] },
  short: { w: 0.85, h: 0.85 * 520 / 240, step: 1.05, rows: [3.75, 1.72] },
};
const TOPIC_WALL = { ai: 'w', web3: 'e', tech: 'n' };
const cols = (n) => Math.ceil(n / 2);

// Splits each hall's stories between its north and south walls (newest nearest the
// lobby) and sizes every room to fit its content. Returns the wall plan for exhibits.js.
export function layout(stories, youtube) {
  const plan = { halls: {} };
  const length = {};
  for (const hall of Object.keys(HALLS)) {
    const list = stories.filter((s) => s.hall === hall);
    const w = { n: [], s: [], nLen: 0, sLen: 0 };
    for (const s of list) {
      const side = w.nLen <= w.sLen ? 'n' : 's';
      w[side].push(s); w[side + 'Len'] += bayWidth(s);
    }
    plan.halls[hall] = w;
    length[hall] = Math.max(26, Math.ceil(Math.max(w.nLen, w.sLen) + BAY.margin * 2));
  }

  // Library (explainers) north of the lobby; Shorts Gallery north of the library.
  // AI on the west wall, Web3 on the east, tech and companies on the north wall
  // either side of the door.
  const size = (items, t, door) => {
    const by = (k) => items.filter((v) => v.topic === k).length;
    const side = Math.max(cols(by('ai')), cols(by('web3')));
    const north = Math.ceil(cols(by('tech')) / 2); // columns per stretch beside the door
    return {
      depth: Math.max(18, Math.ceil(side * t.step + 3)),
      width: Math.max(22, Math.ceil(2 * (north * t.step + 1.2) + door)),
    };
  };
  const long = youtube.filter((v) => !v.short), shorts = youtube.filter((v) => v.short);
  const lib = size(long, TILE.video, 3.6), sg = size(shorts, TILE.short, 3.6);
  plan.library = { items: long, wall: TOPIC_WALL, tile: TILE.video };
  plan.shorts = { items: shorts, wall: TOPIC_WALL, tile: TILE.short };
  const libZ0 = -10 - lib.depth;

  ROOMS.length = 0; DOORS.length = 0;
  ROOMS.push(
    { id: 'lobby', name: 'Lobby', x0: -10, x1: 10, z0: -10, z1: 10, h: 7, accent: 0x35dee5, spawn: [0, 7.5, 0] },
    { id: 'ai', name: 'AI & Data Science Hall', x0: -10 - length.ai, x1: -10, z0: -10, z1: 12, h: 6.5, accent: HALLS.ai.accentHex, spawn: [-11.6, 1, Math.PI / 2] },
    { id: 'web3', name: 'Web3 & Blockchain Hall', x0: 10, x1: 10 + length.web3, z0: -10, z1: 12, h: 6.5, accent: HALLS.web3.accentHex, spawn: [11.6, 1, -Math.PI / 2] },
    { id: 'library', name: 'Explainer Library', x0: -lib.width / 2, x1: lib.width / 2, z0: libZ0, z1: -10, h: 6, accent: 0x2b94fd, spawn: [0, -13, 0] },
    { id: 'shorts', name: 'Shorts Gallery', x0: -sg.width / 2, x1: sg.width / 2, z0: libZ0 - sg.depth, z1: libZ0, h: 5.8, accent: 0xf5c46b, spawn: [0, libZ0 - 3, 0] },
    { id: 'channel', name: 'The Channel', x0: -8, x1: 8, z0: 10, z1: 22, h: 5.4, accent: 0x2b94fd, spawn: [0, 12.5, Math.PI] },
  );
  // spawn = [x, z, yaw]; yaw 0 looks north (-z), +PI/2 looks west.
  // Doors sit on a shared wall line. axis 'x' = the wall runs along x (a north/south wall).
  DOORS.push(
    { axis: 'z', at: -10, c: 0, w: 3.6, h: 4.4, to: 'ai' },
    { axis: 'z', at: 10, c: 0, w: 3.6, h: 4.4, to: 'web3' },
    { axis: 'x', at: -10, c: 0, w: 3.6, h: 4.4, to: 'library' },
    { axis: 'x', at: libZ0, c: 0, w: 3.6, h: 4.4, to: 'shorts', from: 'library' },
    { axis: 'x', at: 10, c: 0, w: 3.6, h: 4.4, to: 'channel' },
  );
  return plan;
}

export const roomById = (id) => ROOMS.find((r) => r.id === id);
export const roomAt = (x, z) => ROOMS.find((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);

// Wall frames: where to hang things. side = 'n' | 's' | 'e' | 'w'.
// Returns origin (one end of the wall's inner face), dir along the wall, inward normal and length.
// Seen by a visitor facing the wall, s runs from left to right.
export function wallFrame(room, side) {
  const t = WALL_T;
  switch (side) {
    case 'n': return { origin: new THREE.Vector3(room.x0, 0, room.z0 + t), dir: new THREE.Vector3(1, 0, 0), normal: new THREE.Vector3(0, 0, 1), length: room.x1 - room.x0 };
    case 's': return { origin: new THREE.Vector3(room.x1, 0, room.z1 - t), dir: new THREE.Vector3(-1, 0, 0), normal: new THREE.Vector3(0, 0, -1), length: room.x1 - room.x0 };
    case 'w': return { origin: new THREE.Vector3(room.x0 + t, 0, room.z1), dir: new THREE.Vector3(0, 0, -1), normal: new THREE.Vector3(1, 0, 0), length: room.z1 - room.z0 };
    case 'e': return { origin: new THREE.Vector3(room.x1 - t, 0, room.z0), dir: new THREE.Vector3(0, 0, 1), normal: new THREE.Vector3(-1, 0, 0), length: room.z1 - room.z0 };
  }
}

// Place an object on a wall: s metres along it, y metres up, `out` metres off the face.
export function onWall(obj, frame, s, y, out = 0.03) {
  const p = frame.origin.clone().addScaledVector(frame.dir, s).addScaledVector(frame.normal, out);
  obj.position.set(p.x, y, p.z);
  obj.rotation.y = Math.atan2(frame.normal.x, frame.normal.z);
  return obj;
}

export function slots(n, from, to) {
  if (n <= 0) return [];
  const step = (to - from) / n;
  return Array.from({ length: n }, (_, i) => from + step * (i + 0.5));
}

function doorsOn(axis, at, lo, hi) {
  return DOORS.filter((d) => d.axis === axis && d.at === at && d.c > lo && d.c < hi).sort((a, b) => a.c - b.c);
}

// ---------------------------------------------------------------- walkable area
const obstacles = []; // { x, z, r } circles or { x0, z0, x1, z1 } boxes
export function addObstacle(o) { obstacles.push(o); }

const BODY = 0.35;
export function walkable(x, z) {
  let inside = false;
  for (const r of ROOMS) {
    if (x > r.x0 + WALL_T + BODY && x < r.x1 - WALL_T - BODY && z > r.z0 + WALL_T + BODY && z < r.z1 - WALL_T - BODY) { inside = true; break; }
  }
  if (!inside) {
    for (const d of DOORS) {
      const half = d.w / 2 - BODY;
      const depth = WALL_T + BODY + 0.05;
      if (d.axis === 'x' && Math.abs(x - d.c) < half && Math.abs(z - d.at) < depth) { inside = true; break; }
      if (d.axis === 'z' && Math.abs(z - d.c) < half && Math.abs(x - d.at) < depth) { inside = true; break; }
    }
  }
  if (!inside) return false;
  for (const o of obstacles) {
    if (o.r !== undefined) { if (Math.hypot(x - o.x, z - o.z) < o.r + BODY) return false; }
    else if (x > o.x0 - BODY && x < o.x1 + BODY && z > o.z0 - BODY && z < o.z1 + BODY) return false;
  }
  return true;
}

// ---------------------------------------------------------------- build
export function buildWorld(scene, renderer, quality) {
  const floorTex = {};
  const floorMat = (room, w, d) => {
    const key = room.accent;
    floorTex[key] ||= paintGridFloor(renderer, '#' + room.accent.toString(16).padStart(6, '0'));
    const t = floorTex[key].clone(); t.needsUpdate = true; t.repeat.set(w / 4, d / 4);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0.1 });
  };
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e2a5a, roughness: 0.4, metalness: 0.5 });

  for (const room of ROOMS) {
    const w = room.x1 - room.x0, d = room.z1 - room.z0;
    const cx = (room.x0 + room.x1) / 2, cz = (room.z0 + room.z1) / 2;
    const glow = new THREE.MeshBasicMaterial({ color: room.accent, toneMapped: false });

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat(room, w, d));
    floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0, cz);
    floor.receiveShadow = true;
    floor.userData.floor = true;
    scene.add(floor);

    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: 0x0a0f2a, roughness: 0.9 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, room.h, cz);
    scene.add(ceil);
    // Light lines across the ceiling.
    const n = Math.max(2, Math.round(w / 6));
    for (let i = 0; i < n; i++) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.12, d * 0.7), new THREE.MeshBasicMaterial({ color: 0xdfe9ff, toneMapped: false }));
      strip.rotation.x = Math.PI / 2; strip.position.set(room.x0 + w * (i + 0.5) / n, room.h - 0.01, cz);
      scene.add(strip);
    }

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x141c44, roughness: 0.85 });
    const addBox = (x0, x1, y0, y1, z0, z1, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      m.receiveShadow = true;
      scene.add(m);
      return m;
    };

    // Each wall is built inside its own room, so back-to-back walls never overlap.
    const walls = [
      { axis: 'x', at: room.z0, lo: room.x0, hi: room.x1, a: room.z0, b: room.z0 + WALL_T },
      { axis: 'x', at: room.z1, lo: room.x0, hi: room.x1, a: room.z1 - WALL_T, b: room.z1 },
      { axis: 'z', at: room.x0, lo: room.z0, hi: room.z1, a: room.x0, b: room.x0 + WALL_T },
      { axis: 'z', at: room.x1, lo: room.z0, hi: room.z1, a: room.x1 - WALL_T, b: room.x1 },
    ];
    for (const wl of walls) {
      let cur = wl.lo;
      const pieces = [];
      for (const door of doorsOn(wl.axis, wl.at, wl.lo, wl.hi)) {
        pieces.push([cur, door.c - door.w / 2, 0, room.h]);
        pieces.push([door.c - door.w / 2, door.c + door.w / 2, door.h, room.h]);
        cur = door.c + door.w / 2;
      }
      pieces.push([cur, wl.hi, 0, room.h]);
      for (const [s0, s1, y0, y1] of pieces) {
        if (s1 - s0 < 0.01) continue;
        // A glowing strip along the foot of the wall, 2 cm proud of its face.
        const [ba, bb] = wl.a === wl.at ? [wl.a, wl.b + 0.02] : [wl.a - 0.02, wl.b];
        if (wl.axis === 'x') {
          addBox(s0, s1, y0, y1, wl.a, wl.b, wallMat);
          if (y0 === 0) addBox(s0, s1, 0.06, 0.1, ba, bb, glow);
        } else {
          addBox(wl.a, wl.b, y0, y1, s0, s1, wallMat);
          if (y0 === 0) addBox(ba, bb, 0.06, 0.1, s0, s1, glow);
        }
      }
    }

    const fill = new THREE.PointLight(0xc8d6ff, 70, 0, 1.4);
    fill.position.set(cx, room.h - 0.6, cz);
    scene.add(fill);
    if (Math.max(w, d) > 22) {
      const along = w > d ? [[cx - w / 4, cz], [cx + w / 4, cz]] : [[cx, cz - d / 4], [cx, cz + d / 4]];
      fill.position.set(along[0][0], room.h - 0.6, along[0][1]);
      const f2 = fill.clone(); f2.position.set(along[1][0], room.h - 0.6, along[1][1]); scene.add(f2);
    }
  }

  // Frame around each doorway.
  for (const door of DOORS) {
    const t = 0.14;
    const mk = (sx, sy, sz, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), frameMat); m.position.set(x, y, z); scene.add(m); };
    const depth = WALL_T * 2 + 0.06;
    if (door.axis === 'x') {
      mk(t, door.h, depth, door.c - door.w / 2 + t / 2, door.h / 2, door.at);
      mk(t, door.h, depth, door.c + door.w / 2 - t / 2, door.h / 2, door.at);
      mk(door.w, t, depth, door.c, door.h - t / 2, door.at);
    } else {
      mk(depth, door.h, t, door.at, door.h / 2, door.c - door.w / 2 + t / 2);
      mk(depth, door.h, t, door.at, door.h / 2, door.c + door.w / 2 - t / 2);
      mk(depth, t, door.w, door.at, door.h - t / 2, door.c);
    }
  }

  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x1a1f3a, 1.35));
  const key = new THREE.DirectionalLight(0xffffff, 0.7);
  key.position.set(8, 20, 6);
  if (quality === 'high') {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 50 });
    key.shadow.bias = -0.0005;
  }
  scene.add(key);
}
