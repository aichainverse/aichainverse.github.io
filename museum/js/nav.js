// Click-to-walk: A* over a 0.4 m grid of walkable cells, then the path is
// shortened by skipping corners that have a clear straight line.
import { walkable, ROOMS } from './world.js';

const CELL = 0.4;
let grid = null;

function build() {
  const x0 = Math.min(...ROOMS.map((r) => r.x0)), x1 = Math.max(...ROOMS.map((r) => r.x1));
  const z0 = Math.min(...ROOMS.map((r) => r.z0)), z1 = Math.max(...ROOMS.map((r) => r.z1));
  const w = Math.ceil((x1 - x0) / CELL), h = Math.ceil((z1 - z0) / CELL);
  const ok = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) ok[j * w + i] = walkable(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL) ? 1 : 0;
  grid = { x0, z0, w, h, ok };
}

const toCell = (x, z) => [Math.floor((x - grid.x0) / CELL), Math.floor((z - grid.z0) / CELL)];
const centre = (i, j) => [grid.x0 + (i + 0.5) * CELL, grid.z0 + (j + 0.5) * CELL];
const isOk = (i, j) => i >= 0 && j >= 0 && i < grid.w && j < grid.h && grid.ok[j * grid.w + i] === 1;

// Nearest walkable cell to (x, z), searching outward.
function nearestOk(i, j) {
  if (isOk(i, j)) return [i, j];
  for (let r = 1; r < 20; r++) {
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) === r && isOk(i + di, j + dj)) return [i + di, j + dj];
    }
  }
  return null;
}

export function lineClear(ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az);
  const n = Math.ceil(d / (CELL / 2));
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    if (!walkable(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
  }
  return true;
}

// Returns [[x, z], ...] from start (exclusive) to the goal, or null.
export function findPath(sx, sz, gx, gz) {
  if (!grid) build();
  const s = nearestOk(...toCell(sx, sz));
  const g = nearestOk(...toCell(gx, gz));
  if (!s || !g) return null;
  const goal = isOk(...toCell(gx, gz)) && walkable(gx, gz) ? [gx, gz] : centre(...g);
  if (lineClear(sx, sz, goal[0], goal[1])) return [goal];

  const W = grid.w, idx = (i, j) => j * W + i;
  const gScore = new Float32Array(W * grid.h).fill(Infinity);
  const came = new Int32Array(W * grid.h).fill(-1);
  const closed = new Uint8Array(W * grid.h);
  const open = [[0, idx(...s)]]; // tiny binary heap of [f, index]
  const push = (n) => { open.push(n); let k = open.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (open[p][0] <= open[k][0]) break; [open[p], open[k]] = [open[k], open[p]]; k = p; } };
  const pop = () => { const top = open[0], last = open.pop(); if (open.length) { open[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < open.length && open[l][0] < open[m][0]) m = l; if (r < open.length && open[r][0] < open[m][0]) m = r; if (m === k) break; [open[m], open[k]] = [open[k], open[m]]; k = m; } } return top; };
  const hFn = (i, j) => Math.hypot(i - g[0], j - g[1]);
  gScore[idx(...s)] = 0;
  const target = idx(...g);
  const N = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (open.length) {
    const [, cur] = pop();
    if (cur === target) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const ci = cur % W, cj = (cur - ci) / W;
    for (const [di, dj, cost] of N) {
      const ni = ci + di, nj = cj + dj;
      if (!isOk(ni, nj)) continue;
      if (di && dj && (!isOk(ci + di, cj) || !isOk(ci, cj + dj))) continue; // no corner cutting
      const n = idx(ni, nj);
      const t = gScore[cur] + cost;
      if (t < gScore[n]) { gScore[n] = t; came[n] = cur; push([t + hFn(ni, nj), n]); }
    }
  }
  if (came[target] === -1 && target !== idx(...s)) return null;

  const cells = [];
  for (let c = target; c !== -1 && c !== idx(...s); c = came[c]) cells.push(centre(c % W, Math.floor(c / W)));
  cells.reverse();
  cells[cells.length - 1] = goal;
  // String-pull: keep only the corners we need.
  const out = [];
  let ax = sx, az = sz, k = 0;
  while (k < cells.length) {
    let far = k;
    for (let m = cells.length - 1; m > k; m--) if (lineClear(ax, az, cells[m][0], cells[m][1])) { far = m; break; }
    out.push(cells[far]);
    [ax, az] = cells[far];
    k = far + 1;
  }
  return out;
}

export function resetNav() { grid = null; }
