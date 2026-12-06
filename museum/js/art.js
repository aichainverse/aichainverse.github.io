// Canvas painters: every caption, sign, plaque and placeholder in the museum is
// drawn here onto a canvas and used as a texture, so text stays crisp. Cover and
// Short thumbnails are loaded from the site and scaled down here too.
import * as THREE from 'three';

// The site's own colours (assets/css/site.css).
export const PALETTE = {
  bg: '#0b112f', bg2: '#0f1a47', surface: '#11183b', border: '#1e2a5a',
  cyan: '#35dee5', violet: '#a855f7', violet2: '#c99bfb', blue: '#2b94fd',
  green: '#49dc7f', red: '#f77070', amber: '#f5c46b',
  text: '#f2f5fe', dim: '#c9cfea', muted: '#9aa1c4',
};

export const HEAD = 'Poppins, Inter, "Segoe UI", system-ui, sans-serif';
export const SANS = 'Inter, "Segoe UI", system-ui, sans-serif';

// Each hall has its accent colour.
export const HALLS = {
  ai: { label: 'AI & Data Science', short: 'AI & Data', accent: PALETTE.cyan, accentHex: 0x35dee5 },
  web3: { label: 'Web3 & Blockchain', short: 'Web3', accent: PALETTE.violet, accentHex: 0xa855f7 },
};

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

export function toTexture(c, renderer) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function wrap(ctx, str, maxW) {
  const words = String(str || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

// Draws wrapped text; returns the y after the last line. Adds an ellipsis past maxLines.
export function text(ctx, str, x, y, maxW, lh, maxLines = 99) {
  let lines = wrap(ctx, str, maxW);
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    let last = lines[maxLines - 1];
    while (ctx.measureText(last + '…').width > maxW && last.length) last = last.slice(0, -1);
    lines[maxLines - 1] = last + '…';
  }
  for (const l of lines) { ctx.fillText(l, x, y); y += lh; }
  return y;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function chips(ctx, labels, x, y, maxW, { size = 26, fg = '#fff', bg = 'rgba(255,255,255,.12)', gap = 12, maxRows = 99 } = {}) {
  ctx.font = `600 ${size}px ${SANS}`;
  const h = size * 1.75;
  let cx = x, row = 0;
  for (const label of labels) {
    const w = ctx.measureText(label).width + size * 1.1;
    if (cx + w > x + maxW && cx > x) { cx = x; y += h + gap; row++; }
    if (row >= maxRows) break;
    ctx.fillStyle = bg; roundRect(ctx, cx, y, w, h, h / 2); ctx.fill();
    ctx.fillStyle = fg; ctx.textBaseline = 'middle';
    ctx.fillText(label, cx + size * 0.55, y + h / 2 + 1);
    ctx.textBaseline = 'alphabetic';
    cx += w + gap;
  }
  return y + h;
}

// Small seeded RNG so generated patterns are stable between visits.
export function rng(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
}

// The logo motif: a network of nodes and links.
function network(ctx, seed, x, y, w, h, color) {
  const r = rng(seed);
  const n = 12 + Math.floor(r() * 8);
  const pts = Array.from({ length: n }, () => [x + r() * w, y + r() * h]);
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.globalAlpha = 0.3;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) < w * 0.25) { ctx.beginPath(); ctx.moveTo(...pts[i]); ctx.lineTo(...pts[j]); ctx.stroke(); }
  }
  ctx.globalAlpha = 0.8;
  for (const [px, py] of pts) {
    ctx.strokeStyle = color; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(px, py, 7 + r() * 8, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function gradient(ctx, w, h, a = PALETTE.bg2, b = PALETTE.bg) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, a); g.addColorStop(1, b);
  return g;
}

function playBadge(ctx, cx, cy, r) {
  ctx.fillStyle = 'rgba(11,17,47,.55)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = r * 0.08;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.moveTo(cx - r * 0.3, cy - r * 0.45); ctx.lineTo(cx + r * 0.5, cy); ctx.lineTo(cx - r * 0.3, cy + r * 0.45); ctx.closePath(); ctx.fill();
}

// Load an image from the site and draw it onto a canvas of the given size (cover-fit),
// so big thumbnails don't waste GPU memory. Resolves null when it can't be loaded.
export function loadPicture(url, W, H, { play = false } = {}) {
  return new Promise((resolve) => {
    if (!url) { resolve(null); return; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      const [c, ctx] = canvas(W, H);
      const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      const w = img.naturalWidth * s, h = img.naturalHeight * s;
      ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
      if (play) playBadge(ctx, W / 2, H / 2, Math.min(W, H) * 0.11);
      resolve(c);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// Stand-in shown on a screen until (or instead of) the real cover.
export function paintPlaceholder(title, hall, { w = 1024, h = 576, vertical = false } = {}) {
  const [c, ctx] = canvas(w, h);
  const acc = (HALLS[hall] || HALLS.ai).accent;
  ctx.fillStyle = gradient(ctx, w, h); ctx.fillRect(0, 0, w, h);
  network(ctx, title, 30, 30, w - 60, h - 60, acc);
  ctx.fillStyle = '#fff'; ctx.font = `700 ${vertical ? 52 : 56}px ${HEAD}`;
  text(ctx, title, 50, vertical ? h * 0.35 : 110, w - 100, vertical ? 64 : 68, 4);
  playBadge(ctx, w / 2, h * (vertical ? 0.7 : 0.72), Math.min(w, h) * 0.1);
  return c;
}

const fmtDate = (d) => {
  if (!d) return '';
  const [y, m, day] = d.split('-').map(Number);
  return `${day} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`;
};
export { fmtDate };

// The plaque under each screen: kicker, title, the article's one-line summary.
export function paintCaption(story, { w = 1400, h = 620 } = {}) {
  const [c, ctx] = canvas(w, h);
  const hall = HALLS[story.hall] || HALLS.ai;
  ctx.fillStyle = 'rgba(17,24,59,.96)'; roundRect(ctx, 0, 0, w, h, 26); ctx.fill();
  ctx.fillStyle = hall.accent; ctx.fillRect(0, 26, 10, h - 52);
  ctx.fillStyle = hall.accent; ctx.font = `700 30px ${SANS}`;
  const kicker = [story.kind === 'video' ? 'VIDEO' : 'ARTICLE + VIDEO', fmtDate(story.date)].filter(Boolean).join('  ·  ');
  ctx.fillText(kicker, 56, 78);
  ctx.fillStyle = '#fff';
  let size = 58;
  ctx.font = `700 ${size}px ${HEAD}`;
  while (wrap(ctx, story.title, w - 112).length > 3 && size > 40) { size -= 4; ctx.font = `700 ${size}px ${HEAD}`; }
  let y = text(ctx, story.title, 56, 160, w - 112, size * 1.18, 3);
  ctx.fillStyle = PALETTE.dim; ctx.font = `400 31px ${SANS}`;
  y = text(ctx, story.description, 56, y + 24, w - 112, 44, 3);
  ctx.fillStyle = hall.accent; ctx.font = `600 28px ${SANS}`;
  ctx.fillText(story.kind === 'video' ? '▶  Click to watch' : '▶  Click to watch  ·  read the article', 56, h - 46);
  return c;
}

// Text painted straight onto a wall (transparent background).
export function paintWallText({ kicker, title, body, align = 'left', w = 1600, h = 1000, titleSize = 92, bodySize = 38, accent = PALETTE.cyan }) {
  const [c, ctx] = canvas(w, h);
  const x = align === 'center' ? w / 2 : 40;
  ctx.textAlign = align;
  let y = 40;
  if (kicker) {
    ctx.fillStyle = accent;
    ctx.font = `700 ${Math.round(bodySize * 0.8)}px ${SANS}`;
    y += bodySize; ctx.fillText(kicker.toUpperCase(), x, y); y += bodySize * 0.6;
  }
  if (title) {
    ctx.fillStyle = PALETTE.text; ctx.font = `700 ${titleSize}px ${HEAD}`;
    y += titleSize; y = text(ctx, title, x, y, w - 80, titleSize * 1.15, 3) + 10;
  }
  if (body) {
    ctx.fillStyle = PALETTE.dim; ctx.font = `400 ${bodySize}px ${SANS}`;
    for (const para of [].concat(body)) {
      y += bodySize * 0.4;
      y = text(ctx, para, x, y + bodySize, w - 80, bodySize * 1.45);
    }
  }
  return c;
}

export function paintSign(label, sub, { w = 1400, h = 300, accent = PALETTE.cyan } = {}) {
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = PALETTE.bg; roundRect(ctx, 0, 0, w, h, 24); ctx.fill();
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, '#04ecf8'); g.addColorStop(0.55, '#2b94fd'); g.addColorStop(1, '#9a2cff');
  ctx.strokeStyle = g; ctx.lineWidth = 7; roundRect(ctx, 14, 14, w - 28, h - 28, 16); ctx.stroke();
  ctx.textAlign = 'center';
  if (sub) { ctx.fillStyle = accent; ctx.font = `700 44px ${SANS}`; ctx.fillText(sub.toUpperCase(), w / 2, 108); }
  ctx.fillStyle = '#fff'; ctx.font = `700 ${sub ? 82 : 96}px ${HEAD}`;
  ctx.fillText(label, w / 2, sub ? 212 : 182);
  return c;
}

export function paintLink({ icon, label, detail, color = PALETTE.cyan }) {
  const W = 900, H = 560;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = PALETTE.surface; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(W / 2, 170, 92, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = `800 ${icon.length > 2 ? 58 : 80}px ${SANS}`; ctx.fillText(icon, W / 2, 198);
  ctx.font = `700 60px ${HEAD}`; ctx.fillText(label, W / 2, 365);
  ctx.fillStyle = PALETTE.muted; ctx.font = `500 30px ${SANS}`;
  text(ctx, detail, W / 2, 425, W - 100, 40, 2);
  return c;
}

export function paintStats(stats) {
  const W = 1400, H = 520;
  const [c, ctx] = canvas(W, H);
  ctx.textAlign = 'center';
  const colW = W / stats.length;
  stats.forEach((s, i) => {
    const x = colW * i + colW / 2;
    const g = ctx.createLinearGradient(x - 120, 0, x + 120, 0);
    g.addColorStop(0, '#04ecf8'); g.addColorStop(1, '#9a2cff');
    ctx.fillStyle = g; ctx.font = `800 150px ${HEAD}`; ctx.fillText(s.value, x, 230);
    ctx.fillStyle = PALETTE.text; ctx.font = `600 40px ${SANS}`; ctx.fillText(s.label.toUpperCase(), x, 310);
    if (s.sub) { ctx.fillStyle = PALETTE.muted; ctx.font = `400 30px ${SANS}`; ctx.fillText(s.sub, x, 360); }
  });
  return c;
}

export function paintDemoLabel(title, stages, current) {
  const W = 1400, H = 520;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = 'rgba(11,17,47,.95)'; roundRect(ctx, 0, 0, W, H, 28); ctx.fill();
  ctx.fillStyle = PALETTE.cyan; ctx.font = `700 32px ${SANS}`; ctx.fillText('INTERACTIVE MODEL · CLICK TO EXPLORE', 50, 70);
  ctx.fillStyle = '#fff';
  let size = 60;
  do { ctx.font = `700 ${size}px ${HEAD}`; size -= 2; } while (ctx.measureText(title).width > W - 100 && size > 30);
  ctx.fillText(title, 50, 148);
  stages.forEach((s, i) => {
    const y = 215 + i * 58;
    const on = i === current;
    ctx.fillStyle = on ? PALETTE.violet : 'rgba(255,255,255,.18)';
    ctx.beginPath(); ctx.arc(70, y - 11, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = on ? '#fff' : 'rgba(255,255,255,.55)';
    ctx.font = `${on ? 700 : 500} 34px ${SANS}`;
    ctx.fillText(`${i + 1}. ${s.label}`, 104, y);
  });
  return c;
}

// Floor: dark tiles with thin glowing joints, like the grid on the site's hero.
export function paintGridFloor(renderer, accent = PALETTE.cyan) {
  const [c, ctx] = canvas(1024, 1024);
  const r = rng('floor' + accent);
  const n = 4, s = 1024 / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const k = Math.round((r() - 0.5) * 8);
    ctx.fillStyle = `rgb(${18 + k},${24 + k},${52 + k})`;
    ctx.fillRect(i * s, j * s, s, s);
    for (let m = 0; m < 120; m++) {
      ctx.fillStyle = `rgba(255,255,255,${r() * 0.025})`;
      ctx.fillRect(i * s + r() * s, j * s + r() * s, 2 + r() * 8, 2 + r() * 8);
    }
  }
  ctx.strokeStyle = accent; ctx.globalAlpha = 0.28; ctx.lineWidth = 3;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s, 1024); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * s); ctx.lineTo(1024, i * s); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const t = toTexture(c, renderer);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export const TOPICS = {
  ai: { label: 'AI & Data Science', accent: PALETTE.cyan },
  web3: { label: 'Web3 & Blockchain', accent: PALETTE.violet },
  tech: { label: 'Tech, Companies & Research', accent: PALETTE.amber },
};

const fmtDur = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');

// One video on a library or Shorts wall: the thumbnail (or a placeholder) over a title band.
// `pic` is an <img> already loaded, or null for the placeholder.
export function paintTile(v, pic) {
  const vertical = v.short;
  const W = vertical ? 240 : 480, IH = vertical ? 427 : 270, H = vertical ? 520 : 350;
  const acc = (TOPICS[v.topic] || TOPICS.ai).accent;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = PALETTE.surface; ctx.fillRect(0, 0, W, H);
  if (pic) {
    const s = Math.max(W / pic.naturalWidth, IH / pic.naturalHeight);
    const w = pic.naturalWidth * s, h = pic.naturalHeight * s;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, IH); ctx.clip();
    ctx.drawImage(pic, (W - w) / 2, (IH - h) / 2, w, h);
    ctx.restore();
  } else {
    ctx.fillStyle = gradient(ctx, W, IH); ctx.fillRect(0, 0, W, IH);
    network(ctx, v.id, 10, 10, W - 20, IH - 20, acc);
  }
  playBadge(ctx, W / 2, IH / 2, vertical ? 30 : 34);
  if (v.lang === 'ur') {  // from the AIChainVerse Urdu channel
    ctx.font = `800 18px ${SANS}`;
    const t = 'URDU', tw = ctx.measureText(t).width + 18;
    ctx.fillStyle = PALETTE.amber; roundRect(ctx, 10, 10, tw, 28, 14); ctx.fill();
    ctx.fillStyle = '#0b1026'; ctx.fillText(t, 19, 30);
  }
  if (!vertical && v.duration) {
    ctx.font = `700 20px ${SANS}`;
    const t = fmtDur(v.duration), tw = ctx.measureText(t).width + 16;
    ctx.fillStyle = 'rgba(0,0,0,.75)'; roundRect(ctx, W - tw - 10, IH - 38, tw, 28, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(t, W - tw - 2, IH - 17);
  }
  ctx.fillStyle = acc; ctx.fillRect(0, IH, W, 5);
  ctx.fillStyle = '#fff'; ctx.font = `600 ${vertical ? 21 : 23}px ${SANS}`;
  text(ctx, v.title, 12, IH + (vertical ? 32 : 34), W - 24, vertical ? 26 : 28, 3);
  return c;
}

// Loads a YouTube thumbnail: mqdefault (16:9) for explainers, hqdefault (centre-cropped
// to the vertical frame) for Shorts. Resolves the <img> or null.
export function loadThumb(v) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/${v.short ? 'hqdefault' : 'mqdefault'}.jpg`;
  });
}
