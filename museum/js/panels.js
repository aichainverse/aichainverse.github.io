// HTML overlays: the detail panel (with the YouTube player), the searchable
// catalogue (also the whole page when WebGL is missing or with ?list) and help.
import { HALLS, TOPICS, fmtDate } from './art.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel) => document.querySelector(sel);

function btn(href, label, cls = '') {
  if (!href) return '';
  const ext = /^https?:|^mailto:/.test(href) ? ' target="_blank" rel="noopener"' : '';
  return `<a class="btn ${cls}" href="${esc(href)}"${ext}>${esc(label)}</a>`;
}
const chips = (list) => (list?.length ? `<div class="chips">${list.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : '');
const watchUrl = (id) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
const shortUrl = (id) => `https://www.youtube.com/shorts/${encodeURIComponent(id)}`;
const fmtDur = (s) => (s ? `${Math.floor(s / 60)} min` : '');

// The player: YouTube's privacy-enhanced embed, never autoplaying, so a play here
// is a real, viewer-started view on YouTube. It is removed when the panel closes.
function player(id, vertical = false) {
  if (!id) return '';
  return `<div class="player${vertical ? ' vertical' : ''}"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0&modestbranding=1"
    title="YouTube video" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
    referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`;
}

function storyHTML(s) {
  const hall = HALLS[s.hall] || HALLS.ai;
  const shorts = [...s.shorts.map((x) => ({ id: x.id, title: x.title })), ...s.inlineShorts.map((id) => ({ id, title: 'Short' }))];
  return `
    <p class="kicker">${esc(hall.label)} · ${esc(fmtDate(s.date))}</p>
    <h2>${esc(s.title)}</h2>
    ${player(s.video)}
    <p>${esc(s.description)}</p>
    <div class="actions">${s.kind === 'article' ? btn(s.url, 'Read the article', 'primary') : btn(s.url, 'Open on the site', 'primary')}${s.video ? btn(watchUrl(s.video), 'Watch on YouTube') : ''}</div>
    ${shorts.length ? `<h3>${shorts.length} Short${shorts.length > 1 ? 's' : ''} from this story</h3><ul class="plain">${shorts.map((x) =>
      `<li><a href="#" data-play="${esc(x.id)}">▶ ${esc(x.title)}</a></li>`).join('')}</ul>` : ''}
    ${chips(s.tags)}`;
}

function videoHTML(v, byId) {
  const parent = v.parent && byId(v.parent);
  return `
    <p class="kicker">${v.short ? 'Short' : 'Explainer'} · ${esc((TOPICS[v.topic] || TOPICS.ai).label)} · ${esc(fmtDate(v.date))}${v.short ? '' : ` · ${fmtDur(v.duration)}`}</p>
    <h2>${esc(v.title)}</h2>
    ${player(v.id, v.short)}
    ${v.summary ? `<p>${esc(v.summary)}</p>` : ''}
    <div class="actions">${v.article ? btn(v.article.url, 'Read the article', 'primary') : ''}${btn(v.short ? shortUrl(v.id) : watchUrl(v.id), v.short ? 'Open in YouTube Shorts' : 'Watch on YouTube', v.article ? '' : 'primary')}</div>
    ${parent ? `<h3>From the full explainer</h3><p><a href="#" data-play="${esc(parent.id)}">▶ ${esc(parent.title)}</a></p>` : ''}`;
}

function demoHTML(d) {
  const stages = d.stages.map((s, i) => `<li class="${i === d.stage ? 'on' : ''}" data-stage="${i}"><strong>${esc(s.label)}</strong><span>${esc(s.detail)}</span></li>`).join('');
  return `
    <p class="kicker">Interactive model · a simplified picture</p>
    <h2>${esc(d.title)}</h2>
    <p>${esc(d.summary)}</p>
    <div class="actions demo-controls">
      <button class="btn" data-act="prev" aria-label="Previous stage">◀ Prev</button>
      <button class="btn primary" data-act="toggle">${d.playing ? 'Pause' : 'Play'}</button>
      <button class="btn" data-act="next" aria-label="Next stage">Next ▶</button>
      <button class="btn" data-act="replay">Replay</button>
    </div>
    <ol class="stages">${stages}</ol>
    ${d.stories?.length ? `<p class="meta">The full story: ${d.stories.map((id) => `<a href="#" data-story="${esc(id)}">${esc(d.storyTitle?.(id) || id)}</a>`).join(' · ')}</p>` : ''}`;
}

export class Panels {
  // onPlay(videoId): show another video in the panel; onStory(id): go to a story.
  constructor({ onClose, onPlay, onStory, byId } = {}) {
    this.el = $('#panel');
    this.body = $('#panel .panel-body');
    Object.assign(this, { onClose, onPlay, onStory, byId });
    this.current = null;
    $('#panel .close').addEventListener('click', () => this.close());
    this.body.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      const d = this.current?.demo;
      if (act && d) { d[act](); return; }
      const st = e.target.closest('[data-stage]');
      if (st && d) { d.pause(); d.setStage(Number(st.dataset.stage)); d.t = d.stages[d.stage].dur * 0.6; return; }
      const play = e.target.closest('[data-play]');
      if (play) { e.preventDefault(); this.onPlay?.(play.dataset.play); return; }
      const story = e.target.closest('[data-story]');
      if (story) { e.preventDefault(); this.onStory?.(story.dataset.story); }
    });
  }

  get isOpen() { return !this.el.hidden; }

  open(ex) {
    this.unlisten?.();
    this.current = ex;
    this.render();
    if (ex.demo) this.unlisten = ex.demo.on(() => this.current === ex && this.render());
    this.el.hidden = false;
    this.el.scrollTop = 0;
  }

  render() {
    const ex = this.current;
    const html = ex.kind === 'story' ? storyHTML(ex.data)
      : ex.kind === 'video' ? videoHTML(ex.data, this.byId || (() => null))
      : ex.kind === 'link' ? `<p class="kicker">The channel</p><h2>${esc(ex.data.label)}</h2><p class="meta">${esc(ex.data.detail)}</p><div class="actions">${btn(ex.data.url, 'Open', 'primary')}</div>`
      : ex.kind === 'demo' ? demoHTML(ex.demo)
      : `${ex.data.kicker ? `<p class="kicker">${esc(ex.data.kicker)}</p>` : ''}<h2>${esc(ex.title)}</h2>${(ex.data.body || []).map((t) => `<p>${esc(t)}</p>`).join('')}`;
    this.body.innerHTML = html; // replacing the HTML also stops a playing video
  }

  close() {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.body.innerHTML = '';
    this.unlisten?.(); this.unlisten = null;
    this.current = null;
    this.onClose?.();
  }
}

// The catalogue lists every exhibit as plain text. With a world, entries walk you
// to the exhibit; without one (no WebGL, or ?list) it is the whole page.
export function buildCatalogue(root, data, { onPick, standalone = false, chosen = false } = {}) {
  const { site, stories, youtube } = data;
  const L = site.links;
  const sec = (title, items) => (items.length ? `<section><h3>${esc(title)}</h3><ul>${items.join('')}</ul></section>` : '');
  const pick = (id, inner) => (standalone ? `<li>${inner}</li>` : `<li><button class="pick" data-id="${esc(id)}">${inner}</button></li>`);

  const storySecs = Object.entries(HALLS).map(([id, h]) => sec(`${h.label} Hall`, stories.filter((s) => s.hall === id).map((s) =>
    pick(s.id, `<span class="t">${esc(s.title)}</span><span class="m">${esc(fmtDate(s.date))} · ${esc(s.description)}</span>${standalone
      ? `<span class="links">${btn(s.url, s.kind === 'article' ? 'Read' : 'Open')}${s.video ? btn(watchUrl(s.video), 'Watch') : ''}</span>` : ''}`))));
  const videoSecs = (short) => Object.entries(TOPICS).map(([id, t]) => sec(`${short ? 'Shorts' : 'Explainers'} · ${t.label}`,
    youtube.filter((v) => v.short === short && v.topic === id).map((v) =>
      pick(`yt-${v.id}`, `<span class="t">${esc(v.title)}</span><span class="m">${esc(fmtDate(v.date))}${short ? '' : ` · ${fmtDur(v.duration)}`}</span>${standalone
        ? `<span class="links">${btn(short ? shortUrl(v.id) : watchUrl(v.id), 'Watch')}</span>` : ''}`))));
  const linkSection = `<section><h3>The channel</h3><p class="actions">${btn(L.youtube, 'YouTube')}${btn(L.subscribe, 'Subscribe')}${btn(L.tiktok, 'TikTok')}${btn(L.facebook, 'Facebook')}${btn(L.blog, 'Blog')}${btn(L.home, 'Website')}</p></section>`;

  root.innerHTML = `
    <header>
      <h2>${standalone ? `${esc(site.title)} Museum` : 'Catalogue'}</h2>
      ${standalone ? `<p class="meta">${esc(site.tagline)}</p>
        <p class="note">${chosen ? 'Everything in the museum as a list. <a href="./">Walk through it in 3D instead</a>.' : "This browser can't show the 3D museum (WebGL is off or unsupported), so here is everything as a list."}</p>`
        : '<p class="meta">Everything in the museum. Pick one to go to it.</p>'}
      <input type="search" placeholder="Search articles, explainers, Shorts…" aria-label="Search the catalogue" />
    </header>
    ${storySecs.join('')}${videoSecs(false).join('')}${videoSecs(true).join('')}${linkSection}`;

  const input = root.querySelector('input');
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    root.querySelectorAll('section li').forEach((li) => { li.hidden = q && !li.textContent.toLowerCase().includes(q); });
    root.querySelectorAll('section').forEach((s) => { s.hidden = q && s.querySelector('li') && ![...s.querySelectorAll('li')].some((li) => !li.hidden); });
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.pick');
    if (b) onPick?.(b.dataset.id);
  });
}
