// Boot: load the data, build the museum, wire the HUD, run the render loop.
import * as THREE from 'three';
import { ROOMS, roomById, roomAt, layout, buildWorld } from './world.js';
import { hangAll, exhibits, animated, lazy } from './exhibits.js';
import { Controls } from './controls.js';
import { Panels, buildCatalogue } from './panels.js';
import { createNextWord } from './demos/next-word.js';
import { createBtcBlock } from './demos/btc-block.js';

const $ = (s) => document.querySelector(s);
const HASH_ROOM = { home: 'lobby', lobby: 'lobby', ai: 'ai', web3: 'web3', library: 'library', videos: 'library', explainers: 'library', shorts: 'shorts', channel: 'channel', contact: 'channel' };
// Rooms whose thumbnails start loading when you are in a room (its neighbours too).
const NEAR = { lobby: ['library'], library: ['library', 'shorts'], shorts: ['shorts', 'library'] };
const WEB3_TAGS = /blockchain|crypto|bitcoin|web3|ethereum|smart contract|defi|nft|binance|wallet|token/i;
const YT_ID = /^[\w-]{11}$/;

function setLoader(msg, pct) {
  $('#loader .msg').textContent = msg;
  if (pct !== undefined) $('#loader .bar span').style.width = `${pct}%`;
}

function hasWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); }
  catch { return false; }
}

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

// Normalise the stories: which hall, which video is the main one, which are Shorts.
function prepare(museum, yt) {
  const stories = museum.stories.map((s) => {
    const shortIds = new Set([...s.shortLinks, ...s.shorts.map((x) => x.id)]);
    const embeds = s.embeds.filter((id) => YT_ID.test(id));
    const watch = (s.watchLinks || []).filter((id) => YT_ID.test(id));
    return {
      ...s,
      hall: s.hall === 'ai' || s.hall === 'web3' ? s.hall : ((s.tags || []).some((t) => WEB3_TAGS.test(t)) ? 'web3' : 'ai'),
      video: embeds.find((id) => !shortIds.has(id)) || watch[watch.length - 1] || null,
      inlineShorts: [...new Set(embeds.filter((id) => shortIds.has(id) && !s.shorts.some((x) => x.id === id)))],
      tags: s.tags || [],
    };
  }).sort((a, b) => (a.date < b.date ? 1 : -1));
  return { site: museum.site, stories, youtube: yt.videos, youtubeUpdated: yt.updated };
}

async function main() {
  setLoader('Opening the doors…', 10);
  const [museum, yt] = await Promise.all([getJSON('data/museum.json'), getJSON('data/youtube.json')]);
  const data = prepare(museum, yt);

  const chosen = new URLSearchParams(location.search).has('list');
  if (!hasWebGL() || chosen) {
    document.body.classList.add('standalone');
    $('#loader').hidden = true;
    const root = $('#catalogue');
    root.hidden = false;
    buildCatalogue(root.querySelector('.cat-body'), data, { standalone: true, chosen: chosen && hasWebGL() });
    return;
  }

  setLoader('Warming up the screens…', 30);
  await Promise.race([
    Promise.all(['700 60px Poppins', '400 30px Inter', '700 30px Inter'].map((f) => document.fonts.load(f))),
    new Promise((r) => setTimeout(r, 2500)),
  ]).catch(() => {});

  const touch = matchMedia('(pointer: coarse)').matches;
  const quality = localStorage.getItem('museum-quality') || (touch || innerWidth < 900 ? 'fast' : 'high');
  document.body.dataset.quality = quality;
  $('#quality').textContent = quality === 'high' ? 'Graphics: High' : 'Graphics: Fast';

  const renderer = new THREE.WebGLRenderer({ antialias: quality === 'high', powerPreference: 'high-performance' });
  renderer.setPixelRatio(quality === 'high' ? Math.min(devicePixelRatio, 2) : 1);
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = quality === 'high';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('#stage').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070b22);
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.05, 150);

  setLoader('Building the halls…', 50);
  const plan = layout(data.stories, data.youtube);
  buildWorld(scene, renderer, quality);
  setLoader('Hanging the screens…', 70);
  hangAll(scene, renderer, data, plan);
  setLoader('Starting the models…', 85);
  const centre = (id) => { const r = roomById(id); return new THREE.Vector3((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2); };
  const storyTitle = (id) => data.stories.find((s) => s.id === id)?.title;
  const demos = [createNextWord(scene, renderer, centre('ai')), createBtcBlock(scene, renderer, centre('web3'))];
  for (const d of demos) {
    d.storyTitle = storyTitle;
    d.stories = (d.stories || []).filter(storyTitle);
    d.exhibit.room = roomAt(d.position.x, d.position.z).id;
    exhibits.push(d.exhibit);
  }

  // Everything the pointer can hit: exhibits and floors.
  let pickCache = [], pickCount = -1;
  const pickables = () => {
    if (pickCount !== exhibits.length) {
      pickCache = [];
      scene.traverse((o) => { if (o.isMesh && (o.userData.exhibit || o.userData.floor)) pickCache.push(o); });
      pickCount = exhibits.length;
    }
    return pickCache;
  };

  const byExId = (id) => exhibits.find((e) => e.id === id);
  const panels = new Panels({
    byId: (vid) => data.youtube.find((v) => v.id === vid),
    // Another video in the same panel, without walking anywhere.
    onPlay: (vid) => {
      const ex = byExId(`yt-${vid}`) || byExId(data.stories.find((s) => s.video === vid)?.id);
      if (ex) panels.open(ex);
      else panels.open({ id: `yt-${vid}`, kind: 'video', title: 'Video', data: { id: vid, title: 'Video', short: true, topic: 'ai' } });
    },
    onStory: (id) => { const ex = byExId(id); if (ex) goTo(ex, { teleport: true }); },
  });

  const tooltip = $('#tooltip'), prompt = $('#prompt');
  const controls = new Controls(camera, renderer.domElement, {
    pickables,
    onPick: (ex, { distance = 0, direct = false } = {}) => goTo(ex, { near: direct || distance < 4.2 }),
    onHover: (ex) => {
      tooltip.hidden = !ex;
      if (ex) tooltip.textContent = ex.title;
    },
    onFocus: (ex) => {
      prompt.hidden = !ex || panels.isOpen;
      if (ex) prompt.innerHTML = `<kbd>Enter</kbd> ${ex.title.length > 60 ? ex.title.slice(0, 58) + '…' : ex.title}`.replace(/<(?!\/?kbd>)/g, '&lt;');
    },
  });
  renderer.domElement.addEventListener('pointermove', (e) => { tooltip.style.left = `${e.clientX + 14}px`; tooltip.style.top = `${e.clientY + 16}px`; });
  renderer.domElement.addEventListener('pointerleave', () => (tooltip.hidden = true));

  // Walk to an exhibit (or jump there) and open its panel.
  function goTo(ex, { near = false, teleport = false } = {}) {
    const v = ex.view;
    if (!v) { panels.open(ex); return; }
    if (near) { controls.lookTarget = v.lookAt; panels.open(ex); return; }
    if (teleport) {
      controls.place(v.x, v.z, Math.atan2(-(v.lookAt.x - v.x), -(v.lookAt.z - v.z)));
      controls.lookTarget = v.lookAt;
      panels.open(ex);
      return;
    }
    panels.close();
    const ok = controls.walkTo(v.x, v.z, { lookAt: v.lookAt, arrive: () => panels.open(ex) });
    if (!ok) goTo(ex, { teleport: true });
  }

  function enterRoom(id) {
    const r = roomById(id);
    if (!r) return;
    panels.close();
    controls.place(r.spawn[0], r.spawn[1], r.spawn[2]);
  }

  // ---------------------------------------------------------------- HUD
  const roomList = $('#rooms');
  const SHORT_NAME = { lobby: 'Lobby', ai: 'AI', web3: 'Web3', library: 'Explainers', shorts: 'Shorts', channel: 'Channel' };
  ROOMS.forEach((r, i) => {
    const b = document.createElement('button');
    b.textContent = SHORT_NAME[r.id] || r.name;
    b.title = `${r.name} (${i + 1})`;
    b.dataset.room = r.id;
    b.addEventListener('click', () => { enterRoom(r.id); history.replaceState(null, '', `#${r.id === 'lobby' ? 'home' : r.id}`); });
    roomList.appendChild(b);
  });

  const catalogue = $('#catalogue');
  buildCatalogue(catalogue.querySelector('.cat-body'), data, {
    onPick: (id) => {
      const ex = byExId(id);
      catalogue.hidden = true;
      controls.enabled = true;
      if (ex) goTo(ex, { teleport: true });
    },
  });
  const toggle = (el, force) => { el.hidden = force !== undefined ? !force : !el.hidden; controls.enabled = catalogue.hidden && $('#help').hidden; };
  $('#btn-catalogue').addEventListener('click', () => toggle(catalogue, true));
  $('#btn-help').addEventListener('click', () => toggle($('#help'), true));
  document.querySelectorAll('.overlay .close').forEach((b) => b.addEventListener('click', () => toggle(b.closest('.overlay'), false)));
  $('#quality').addEventListener('click', () => {
    localStorage.setItem('museum-quality', quality === 'high' ? 'fast' : 'high');
    location.reload();
  });

  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea')) { if (e.key === 'Escape') toggle(catalogue, false); return; }
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (!catalogue.hidden) toggle(catalogue, false);
      else if (!$('#help').hidden) toggle($('#help'), false);
      else panels.close();
    } else if (k === 'c') toggle(catalogue);
    else if (k === 'h' || k === '?') toggle($('#help'));
    else if (/^[1-9]$/.test(k) && ROOMS[Number(k) - 1]) enterRoom(ROOMS[Number(k) - 1].id);
    else if (k === ' ' && panels.current?.demo) { e.preventDefault(); panels.current.demo.toggle(); }
  });

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  const params = new URLSearchParams(location.search);
  enterRoom(HASH_ROOM[location.hash.slice(1)] || 'lobby');
  // ?at=x,z,yaw places the camera (for sharing a view and for screenshots).
  const at = params.get('at');
  if (at) { const [x, z, yaw] = at.split(',').map(Number); controls.place(x, z, yaw || 0); }
  // ?open=<exhibit id> (a story slug, yt-<videoId>, demo-btc…) opens straight onto it.
  const openEx = params.get('open') && byExId(params.get('open'));
  if (openEx) goTo(openEx, { teleport: true });
  if (params.has('nohelp')) localStorage.setItem('museum-visited', '1');

  if (touch) document.body.classList.add('touch');
  if (!localStorage.getItem('museum-visited')) { toggle($('#help'), true); localStorage.setItem('museum-visited', '1'); }

  // Thumbnails on the video walls load the first time you come near their room.
  const loaded = new Set();
  const loadNear = (id) => {
    for (const r of NEAR[id] || []) {
      if (loaded.has(r)) continue;
      loaded.add(r);
      (lazy[r] || []).forEach((fn) => fn());
    }
  };

  // ---------------------------------------------------------------- loop
  const roomLabel = $('#room-name');
  let lastRoom = null;
  const clock = new THREE.Clock();
  renderer.compile(scene, camera);
  setLoader('Welcome', 100);
  setTimeout(() => $('#loader').classList.add('done'), 150);
  setTimeout(() => ($('#loader').hidden = true), 900);

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    controls.update(dt);
    const here = roomAt(camera.position.x, camera.position.z);
    for (const d of demos) if (here && here.id === d.exhibit.room) d.tick(dt);
    for (const fn of animated) fn(dt);
    if (here && here !== lastRoom) {
      lastRoom = here;
      roomLabel.textContent = here.name;
      roomList.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.room === here.id));
      loadNear(here.id);
    }
    renderer.render(scene, camera);
  });
}

main().catch((err) => {
  console.error(err);
  setLoader(`Something went wrong: ${err.message}. Try the main site.`);
  $('#loader').classList.add('error');
});
