// Hangs everything from data/museum.json in the rooms. Each clickable thing carries
// userData.exhibit = { id, kind, title, data, view } so controls.js can raycast it
// and panels.js can describe it.
import * as THREE from 'three';
import { DOORS, WALL_T, BAY, bayWidth, roomById, wallFrame, onWall, addObstacle } from './world.js';
import { HALLS, TOPICS, PALETTE, toTexture, loadPicture, loadThumb, paintTile, paintPlaceholder, paintCaption, paintWallText, paintSign, paintLink, paintStats } from './art.js';

const FRAME = new THREE.MeshStandardMaterial({ color: 0x05081c, roughness: 0.35, metalness: 0.4 });

export const exhibits = []; // every exhibit record, in hanging order
export const animated = []; // functions called every frame with dt
export const lazy = {};     // roomId -> loaders run when the visitor first comes near

function register(group, exhibit) {
  exhibits.push(exhibit);
  exhibit.object = group;
  group.traverse((o) => { if (o.isMesh) o.userData.exhibit = exhibit; });
  return exhibit;
}

// A screen: a thin dark bezel with a picture face. The face shows `placeholder`
// at once and swaps to the real picture when it has loaded.
function screen(renderer, w, h, placeholder, picture, { bezel = 0.06, glow } = {}) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ map: toTexture(placeholder, renderer), toneMapped: false });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  face.position.z = 0.062;
  const box = new THREE.Mesh(new THREE.BoxGeometry(w + bezel * 2, h + bezel * 2, 0.06), FRAME);
  box.position.z = 0.03;
  box.castShadow = true;
  g.add(box, face);
  if (glow !== undefined) {
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(w + bezel * 2 + 0.08, h + bezel * 2 + 0.08),
      new THREE.MeshBasicMaterial({ color: glow, toneMapped: false }));
    halo.position.z = 0.005;
    g.add(halo);
  }
  picture?.then((c) => {
    if (!c) return;
    mat.map.dispose();
    mat.map = toTexture(c, renderer);
    mat.needsUpdate = true;
  });
  return g;
}

// Text painted on the wall: an unlit transparent plane, so it reads like paint.
function wallText(c, renderer, w) {
  const h = w * c.height / c.width;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: toTexture(c, renderer), transparent: true, toneMapped: false, depthWrite: false }));
}

function viewFor(frame, s, y, dist = 2.8) {
  const p = frame.origin.clone().addScaledVector(frame.dir, s);
  const v = p.clone().addScaledVector(frame.normal, dist);
  return { x: v.x, z: v.z, lookAt: new THREE.Vector3(p.x, y, p.z) };
}

function hang(scene, room, side, s, y, obj, exhibit, dist) {
  const f = wallFrame(room, side);
  onWall(obj, f, s, y);
  scene.add(obj);
  if (exhibit) {
    if (!exhibit.object) {
      exhibit.room = room.id;
      exhibit.view = viewFor(f, s, y, dist);
      register(obj, exhibit);
    } else {
      obj.traverse((o) => { if (o.isMesh) o.userData.exhibit = exhibit; }); // a second part of the same exhibit
    }
  }
  return obj;
}

// Door gap on a wall, in that wall's own s coordinates.
function besideDoor(room, side) {
  const f = wallFrame(room, side);
  for (const d of DOORS) {
    const onThis = (side === 'n' && d.axis === 'x' && d.at === room.z0) || (side === 's' && d.axis === 'x' && d.at === room.z1)
      || (side === 'w' && d.axis === 'z' && d.at === room.x0) || (side === 'e' && d.axis === 'z' && d.at === room.x1);
    if (!onThis) continue;
    const c = side === 'n' ? d.c - room.x0 : side === 's' ? room.x1 - d.c : side === 'w' ? room.z1 - d.c : d.c - room.z0;
    return { left: (c - d.w / 2) / 2, right: (c + d.w / 2 + f.length) / 2, width: c - d.w / 2 };
  }
  return null;
}

const storyExhibit = (s) => ({ id: s.id, kind: 'story', title: s.title, data: s });

export function hangAll(scene, renderer, data, plan) {
  const { site, stories, youtube } = data;
  const walls = plan.halls;
  const lobby = roomById('lobby'), channel = roomById('channel');
  const shortsCount = stories.reduce((a, s) => a + s.shorts.length + s.inlineShorts.length, 0);
  const videoCount = stories.filter((s) => s.video).length;

  // ------------------------------------------------------------ door signs
  const nLong = youtube.filter((v) => !v.short).length, nShort = youtube.length - nLong;
  const SIGN = { ai: ['AI & Data Science', 'Hall'], web3: ['Web3 & Blockchain', 'Hall'], channel: ['The Channel', 'Links & creator'],
    library: ['Explainer Library', `${nLong} videos`], shorts: ['Shorts Gallery', `${nShort} Shorts`], lobby: ['Lobby', 'Back to the'] };
  for (const d of DOORS) {
    const [label, sub] = SIGN[d.to];
    const [backLabel, backSub] = d.from ? ['Explainer Library', 'Back to the'] : SIGN.lobby;
    const accent = HALLS[d.to]?.accent || PALETTE.blue;
    const lobby = roomById(d.from || 'lobby');
    for (const lobbySide of [true, false]) {
      const c = lobbySide ? paintSign(label, sub, { accent }) : paintSign(backLabel, backSub, { accent });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.6), new THREE.MeshBasicMaterial({ map: toTexture(c, renderer), toneMapped: false }));
      const off = WALL_T + 0.02;
      const lobbyDir = d.axis === 'x' ? Math.sign((lobby.z0 + lobby.z1) / 2 - d.at) : Math.sign((lobby.x0 + lobby.x1) / 2 - d.at);
      const dir = lobbySide ? lobbyDir : -lobbyDir;
      if (d.axis === 'x') { m.position.set(d.c, d.h + 0.55, d.at + dir * off); m.rotation.y = dir > 0 ? 0 : Math.PI; }
      else { m.position.set(d.at + dir * off, d.h + 0.55, d.c); m.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
      scene.add(m);
    }
  }

  // ------------------------------------------------------------ lobby
  {
    // North wall: the channel banner over a big screen with the newest video.
    const fN = wallFrame(lobby, 'n');
    const banner = screen(renderer, 7.2, 7.2 * 282 / 1707, paintPlaceholder(site.title, 'ai', { w: 1707, h: 282 }),
      loadPicture(site.banner, 1707, 282), { bezel: 0.02 });
    hang(scene, lobby, 'n', fN.length / 2, 6.15, banner);
    const bN = besideDoor(lobby, 'n');
    hang(scene, lobby, 'n', bN.right, 3.0, wallText(paintWallText({ kicker: 'Through this door', title: 'Every explainer',
      body: [`All ${nLong} long explainers in the Explainer Library, and ${nShort} Shorts in the gallery beyond it. Click any video to play it here.`], titleSize: 84 }), renderer, 6.2));
    const latest = stories.find((s) => s.video);
    if (latest) {
      const W = 6.0, H = W * 9 / 16;
      const big = screen(renderer, W, H, paintPlaceholder(latest.title, latest.hall),
        loadPicture(latest.image, 1280, 720, { play: true }), { bezel: 0.1, glow: 0x2b94fd });
      const ex = { id: `now-${latest.id}`, kind: 'story', title: latest.title, data: latest, ref: latest.id };
      hang(scene, lobby, 'n', bN.left, 3.0, big, ex, 5.2);
      const label = wallText(paintWallText({ kicker: 'Now showing · newest article', title: latest.title, w: 2000, h: 300, titleSize: 60, bodySize: 36 }), renderer, 5.6);
      hang(scene, lobby, 'n', bN.left - 0.2, 0.95, label);
    }

    // Centrepiece: the logo turning slowly on a plinth.
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.15, 0.9, 48), new THREE.MeshStandardMaterial({ color: 0x11183b, roughness: 0.4, metalness: 0.4 }));
    plinth.position.set(0, 0.45, 0); scene.add(plinth);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.03, 8, 96), new THREE.MeshBasicMaterial({ color: 0x35dee5, toneMapped: false }));
    ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.91, 0); scene.add(ring);
    const logo = new THREE.Group(); logo.position.set(0, 2.6, 0); scene.add(logo);
    const logoMat = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    logo.add(new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), logoMat));
    loadPicture(site.logo, 600, 600).then((c) => { if (c) { logoMat.map = toTexture(c, renderer); logoMat.needsUpdate = true; } });
    addObstacle({ x: 0, z: 0, r: 1.2 });
    const aboutEx = { id: 'about', kind: 'text', title: `About ${site.title}`, room: 'lobby',
      view: { x: 0, z: 4.2, lookAt: new THREE.Vector3(0, 2.2, 0) },
      data: { kicker: site.tagline, body: [site.description, `Made by ${site.author}. Every exhibit here comes from the site: the articles, their videos and the Shorts.`] } };
    register(new THREE.Group().add(plinth.clone()), aboutEx);
    [plinth, ring, logo].forEach((o) => o.traverse((m) => { if (m.isMesh) m.userData.exhibit = aboutEx; }));
    animated.push((dt) => { logo.rotation.y += dt * 0.35; });

    // Side walls: what each hall holds, numbers, welcome and controls.
    const count = (h) => stories.filter((s) => s.hall === h).length;
    let b = besideDoor(lobby, 'w');
    hang(scene, lobby, 'w', b.right, 3.1, wallText(paintWallText({ kicker: 'Through this door', title: 'AI & Data Science',
      body: [`${count('ai')} stories on how AI really works: neural networks, ChatGPT, AI agents, and why models fail. Each one is an article with its video, and many have Shorts.`], titleSize: 84 }), renderer, 6.2));
    hang(scene, lobby, 'w', b.left, 3.1, wallText(paintStats([
      { value: String(stories.length), label: 'Stories', sub: 'articles and videos' },
      { value: String(videoCount), label: 'Videos', sub: 'play them here' },
      { value: String(shortsCount), label: 'Shorts', sub: 'on the hall walls' },
    ]), renderer, 6.6));
    b = besideDoor(lobby, 'e');
    hang(scene, lobby, 'e', b.left, 3.1, wallText(paintWallText({ kicker: 'Through this door', title: 'Web3 & Blockchain', accent: PALETTE.violet,
      body: [`${count('web3')} stories on crypto without the hype: wallets, Bitcoin, DApps, and how $6.3 billion left an exchange. Each one is an article with its video.`], titleSize: 84 }), renderer, 6.2));
    hang(scene, lobby, 'e', b.right, 3.1, wallText(paintWallText({ kicker: 'The channel', title: site.title,
      body: [site.description], titleSize: 84 }), renderer, 6.2));
    b = besideDoor(lobby, 's');
    hang(scene, lobby, 's', b.right, 3.1, wallText(paintWallText({ kicker: 'Welcome', title: 'The AIChainVerse Museum',
      body: ['Walk through the halls of AI and Web3 explainers. Click any screen to watch its video right here, or read the full article.'], titleSize: 80 }), renderer, 6.2));
    hang(scene, lobby, 's', b.left, 3.1, wallText(paintWallText({ kicker: 'How to visit', title: 'Controls',
      body: ['W A S D or arrow keys to walk · drag to look · click the floor to walk there · click a screen or press Enter to open it · C for the catalogue · H for help'], titleSize: 80 }), renderer, 6.2));
  }

  // ------------------------------------------------------------ halls
  for (const hallId of Object.keys(HALLS)) {
    const room = roomById(hallId);
    const hall = HALLS[hallId];
    const glow = hall.accentHex;
    const lobbyAtEast = room.x1 === lobby.x0; // the AI hall is west of the lobby
    for (const side of ['n', 's']) {
      const f = wallFrame(room, side);
      // s grows eastwards on the north wall and westwards on the south wall.
      const fromLobbyHigh = (side === 'n') === lobbyAtEast;
      let a = fromLobbyHigh ? f.length - BAY.margin : BAY.margin;
      for (const story of walls[hallId][side]) {
        const bw = bayWidth(story);
        const start = fromLobbyHigh ? a - bw + BAY.gap / 2 : a + BAY.gap / 2; // left edge of the bay's content
        a = fromLobbyHigh ? a - bw : a + bw;

        const ex = storyExhibit(story);
        const W = BAY.screenW, H = W * 9 / 16;
        const sc = start + W / 2;
        const scr = screen(renderer, W, H, paintPlaceholder(story.title, hallId),
          loadPicture(story.image, 1024, 576, { play: !!story.video }), { glow });
        hang(scene, room, side, sc, 2.95, scr, ex, 3.6);
        const cap = paintCaption(story);
        hang(scene, room, side, sc, 1.3, wallText(cap, renderer, 2.7), ex);

        story.shorts.forEach((sh, k) => {
          const SW = BAY.shortW, SH = SW * 16 / 9;
          const s = start + W + 0.45 + BAY.shortStep * (k + 0.5);
          const frame = screen(renderer, SW, SH, paintPlaceholder(sh.title, hallId, { w: 360, h: 640, vertical: true }),
            loadPicture(sh.image, 360, 640, { play: true }), { bezel: 0.03, glow });
          hang(scene, room, side, s, 2.6, frame, { id: `short-${sh.id}`, kind: 'short', title: sh.title, data: { ...sh, story } }, 2.4);
        });
        if (story.shorts.length) {
          const s0 = start + W + 0.45, s1 = s0 + story.shorts.length * BAY.shortStep;
          hang(scene, room, side, (s0 + s1) / 2, 1.45, wallText(paintWallText({ kicker: 'Shorts', title: 'One idea in under a minute', w: 1400, h: 260, titleSize: 54, bodySize: 34, accent: hall.accent }), renderer, Math.min(2.6, s1 - s0)));
        }
      }
    }
    // Far wall: the hall's title and its topics.
    const far = lobbyAtEast ? 'w' : 'e';
    const fFar = wallFrame(room, far);
    const tags = [...new Set(stories.filter((s) => s.hall === hallId).flatMap((s) => s.tags))].slice(0, 10);
    // High on the far wall, so the model in the middle of the hall doesn't hide it.
    hang(scene, room, far, fFar.length / 2, 5.0, wallText(paintWallText({ kicker: 'Hall', title: hall.label, accent: hall.accent,
      body: [tags.join(' · ')], w: 1800, h: 640, titleSize: 110 }), renderer, 6.6));
    // Lobby-side wall: intro and a note on the model in the middle of the hall.
    const near = lobbyAtEast ? 'e' : 'w';
    const b = besideDoor(room, near);
    hang(scene, room, near, b.left, 3.0, wallText(paintWallText({ kicker: 'Hall', title: hall.label, accent: hall.accent,
      body: ['Each screen is one story: click it to watch the video here and find the full article. Newest stories hang nearest this door.'], titleSize: 80 }), renderer, Math.min(6.2, b.width - 0.6)));
    hang(scene, room, near, b.right, 3.0, wallText(paintWallText({ kicker: 'In the middle of the hall', title: 'An interactive model', accent: hall.accent,
      body: [hallId === 'ai' ? 'Watch a language model pick its next word, the idea behind "How ChatGPT Actually Writes".'
        : 'Follow one Bitcoin payment from a signature to a block, the idea behind "Who Checks a Bitcoin Payment?".'], titleSize: 80 }), renderer, Math.min(6.2, b.width - 0.6)));
  }

  // ------------------------------------------------------------ Explainer Library and Shorts Gallery
  const articleFor = Object.fromEntries(stories.filter((s) => s.video).map((s) => [s.video, s]));
  for (const [roomId, part] of [['library', plan.library], ['shorts', plan.shorts]]) {
    const room = roomById(roomId);
    const T = part.tile;
    const placeTiles = (side, items, ranges) => {
      // ranges: [s0, s1] stretches of free wall; fill columns (two rows each) left to right.
      const perRange = ranges.map(([a, b]) => Math.max(1, Math.floor((b - a) / T.step)));
      let k = 0;
      ranges.forEach(([a, b], r) => {
        const n = Math.min(perRange[r], Math.ceil((items.length - k) / 2));
        const used = n * T.step;
        for (let c = 0; c < n; c++) {
          const s = a + (b - a - used) / 2 + T.step * (c + 0.5);
          for (const y of T.rows) {
            const v = items[k++];
            if (!v) return;
            const mat = new THREE.MeshBasicMaterial({ map: toTexture(paintTile(v, null), renderer), toneMapped: false });
            const g = new THREE.Group();
            const face = new THREE.Mesh(new THREE.PlaneGeometry(T.w, T.h), mat);
            face.position.z = 0.032;
            const box = new THREE.Mesh(new THREE.BoxGeometry(T.w + 0.06, T.h + 0.06, 0.03), FRAME);
            box.position.z = 0.015;
            g.add(box, face);
            const ex = { id: `yt-${v.id}`, kind: 'video', title: v.title, data: { ...v, article: articleFor[v.id] } };
            hang(scene, room, side, s, y, g, ex, v.short ? 2.2 : 3.0);
            ex.view.lookAt.y = (T.rows[0] + T.rows[1]) / 2;
            (lazy[roomId] ||= []).push(() => loadThumb(v).then((img) => {
              if (!img) return;
              mat.map.dispose(); mat.map = toTexture(paintTile(v, img), renderer); mat.needsUpdate = true;
            }));
          }
        }
      });
      return k;
    };
    const header = (side, s, topicId, count, width) => {
      const t = TOPICS[topicId];
      const top = T.rows[0] + T.h / 2;
      hang(scene, room, side, s, top + 0.45, wallText(paintWallText({ kicker: `${count} ${roomId === 'shorts' ? 'Shorts' : 'explainers'}`, title: t.label,
        accent: t.accent, w: 2000, h: 260, titleSize: 64, bodySize: 34 }), renderer, Math.min(width, 6)));
    };
    for (const topicId of Object.keys(TOPICS)) {
      const items = part.items.filter((v) => v.topic === topicId);
      if (!items.length) continue;
      const side = part.wall[topicId];
      const f = wallFrame(room, side);
      const bn = side === 'n' && besideDoor(room, 'n');
      if (bn) {
        const b = bn;
        const gapEnd = f.length - b.width;
        const left = [0.6, b.width - 0.3], right = [gapEnd + 0.3, f.length - 0.6];
        // Split evenly between the two stretches beside the door.
        const half = Math.ceil(Math.ceil(items.length / 2) / 2) * 2;
        placeTiles('n', items.slice(0, half), [left]);
        placeTiles('n', items.slice(half), [right]);
        header('n', b.left, topicId, items.length, b.width);
      } else {
        placeTiles(side, items, [[1.2, f.length - 1.2]]);
        header(side, f.length / 2, topicId, items.length, f.length);
      }
    }
    // South wall, beside the way in: what this room is.
    const b = besideDoor(room, 's');
    const nItems = part.items.length;
    hang(scene, room, 's', b.right, 3.0, wallText(paintWallText({ kicker: roomId === 'shorts' ? 'Under a minute each' : 'The full explainers',
      title: roomId === 'shorts' ? 'Shorts Gallery' : 'Explainer Library', accent: roomId === 'shorts' ? PALETTE.amber : PALETTE.blue,
      body: [roomId === 'shorts'
        ? `${nItems} Shorts, newest first: one idea each, most of them cut from a full explainer. Click one to play it, then jump to its explainer.`
        : `${nItems} explainers, newest first. AI and data on the left wall, Web3 and blockchain on the right, tech companies and research ahead. Click any video to play it here.`],
      titleSize: 80 }), renderer, Math.min(6, b.width - 0.6)));
    hang(scene, room, 's', b.left, 3.0, wallText(paintWallText({ kicker: 'Updated', title: data.youtubeUpdated || '',
      body: ['Playing a video here counts as a view on YouTube, so watch as much as you like.'], titleSize: 80, accent: PALETTE.muted }), renderer, Math.min(6, b.width - 0.6)));
  }

  // ------------------------------------------------------------ the channel
  {
    const L = site.links;
    const plaque = (key, icon, label, detail, color) => L[key] && { key, icon, label, detail, url: L[key], color };
    const south = [
      plaque('youtube', '▶', 'YouTube', 'youtube.com/@AIchainVerse', '#ff0033'),
      plaque('subscribe', '+', 'Subscribe', 'New videos every week', '#ff0033'),
      plaque('youtube_urdu', '▶', 'YouTube Urdu', 'youtube.com/@AIchainVerseUrdu', '#ff0033'),
      plaque('tiktok', '♪', 'TikTok', 'tiktok.com/@aichainverse', '#111111'),
      plaque('facebook', 'f', 'Facebook', 'facebook.com/aichainverse', '#1877f2'),
    ].filter(Boolean);
    const east = [
      plaque('blog', '✎', 'Blog', 'Every article in full', PALETTE.violet),
      plaque('learn', '★', 'Learn', 'Guides, tutorials, glossary', PALETTE.cyan),
      plaque('jobs', '⌁', 'Jobs', 'Open roles in AI and Web3', PALETTE.green),
    ].filter(Boolean);
    const west = [
      plaque('about', 'i', 'About', `The channel and ${site.author}`, PALETTE.blue),
      plaque('github', 'GH', 'GitHub', 'github.com/aichainverse', '#333a45'),
      plaque('home', '⌂', 'Website', 'aichainverse.github.io', PALETTE.blue),
    ].filter(Boolean);
    const PW = 2.1, PH = PW * 560 / 900;
    const put = (side, list) => {
      const f = wallFrame(channel, side);
      const step = (f.length - 2) / list.length;
      list.forEach((p, k) => {
        hang(scene, channel, side, 1 + step * (k + 0.5), 1.7, screen(renderer, PW, PH, paintLink(p), null, { bezel: 0.04, glow: 0x2b94fd }),
          { id: `link-${p.key}`, kind: 'link', title: p.label, data: p }, 2.0);
      });
    };
    put('s', south); put('e', east); put('w', west);
    const fS = wallFrame(channel, 's');
    hang(scene, channel, 's', fS.length / 2, 3.55, wallText(paintWallText({ align: 'center', kicker: 'Follow along', title: 'Watch, read, subscribe', body: [], w: 1600, h: 420, titleSize: 92 }), renderer, 4.6));

    const desk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 0.9), new THREE.MeshStandardMaterial({ color: 0x11183b, roughness: 0.4, metalness: 0.4 }));
    desk.position.set(0, 0.5, 16.4); scene.add(desk);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.05, 1.0), new THREE.MeshBasicMaterial({ color: 0x35dee5, toneMapped: false }));
    top.position.set(0, 1.025, 16.4); scene.add(top);
    addObstacle({ x0: -1.35, x1: 1.35, z0: 15.9, z1: 16.9 });
    const deskSign = wallText(paintWallText({ align: 'center', kicker: 'Made by', title: site.author, body: [], w: 1400, h: 380, titleSize: 76 }), renderer, 2.4);
    deskSign.position.set(0, 0.6, 15.94); deskSign.rotation.y = Math.PI; scene.add(deskSign);
  }
}
