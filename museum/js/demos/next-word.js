// AI hall: how a language model writes, one word at a time (the idea behind
// "How ChatGPT Actually Writes"). The text is split into tokens, the tokens look
// at each other, the model scores possible next words, and one is picked.
import * as THREE from 'three';
import { Demo, Flyers, MAT, labelSprite, ease, clamp01 } from '../demo-kit.js';

const PROMPTS = [
  { tokens: ['The', 'cat', 'sat', 'on', 'the'], next: [['mat', 62], ['sofa', 21], ['roof', 9], ['moon', 3]] },
  { tokens: ['I', 'drink', 'my', 'tea', 'with'], next: [['milk', 48], ['sugar', 27], ['friends', 15], ['lemon', 6]] },
  { tokens: ['Bitcoin', 'is', 'a', 'digital'], next: [['currency', 55], ['asset', 20], ['network', 12], ['gold', 8]] },
];

export function createNextWord(scene, renderer, position) {
  return new Demo(scene, {
    id: 'demo-next-word',
    renderer,
    position,
    radius: 2.6,
    title: 'How a language model picks the next word',
    summary: 'A model like ChatGPT writes one word (token) at a time. It splits your text into tokens, lets every token look at the others (attention), scores every word it knows as the possible next one, then picks one, adds it, and does it all again. The percentages here are made up to show the idea.',
    stories: ['how-chatgpt-writes'],
    lectern: { offset: [2.6, 2.7], facing: -0.6 },
    view: [-0.8, 6.2],
    stages: [
      { label: 'Split the text into tokens', detail: 'The prompt is cut into tokens: whole words or pieces of words.', dur: 2.8 },
      { label: 'Tokens become numbers', detail: 'Each token is turned into a list of numbers the model can work with.', dur: 2.4 },
      { label: 'Attention: tokens look at each other', detail: 'Every token checks which other tokens matter for its meaning.', dur: 2.8 },
      { label: 'Score every possible next word', detail: 'The model gives each word in its vocabulary a probability.', dur: 3.0 },
      { label: 'Pick one and add it', detail: 'One word is picked (usually a likely one, not always the top) and added. Then it repeats.', dur: 2.8 },
    ],

    build(d) {
      const g = d.group, y0 = d.deck;
      d.prompt = 0;
      // The model: a glowing cube of layers.
      d.model = new THREE.Group();
      d.model.position.set(0, y0 + 1.05, 0);
      for (let k = 0; k < 4; k++) {
        const layer = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 0.9),
          new THREE.MeshStandardMaterial({ color: 0x2b94fd, emissive: 0x0d2f66, emissiveIntensity: 0.6, transparent: true, opacity: 0.75 }));
        layer.position.y = k * 0.2 - 0.3;
        d.model.add(layer);
      }
      const mLabel = labelSprite('Language model', { scale: 0.7 });
      mLabel.position.set(0, 0.62, 0);
      d.model.add(mLabel);
      g.add(d.model);

      // Sentence row above the model; up to 6 token slots.
      d.row = new THREE.Group(); d.row.position.set(0, y0 + 2.55, 0); g.add(d.row);
      d.slots = Array.from({ length: 6 }, () => {
        const s = labelSprite(' ', { scale: 0.9, w: 420, color: '#ffffff' });
        s.visible = false; d.row.add(s); return s;
      });
      // Attention lines from the last token to the others.
      d.lines = Array.from({ length: 5 }, () => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1, 6),
          new THREE.MeshBasicMaterial({ color: 0x35dee5, transparent: true, opacity: 0, toneMapped: false }));
        d.row.add(m); return m;
      });
      // Candidate bars in front of the model.
      d.bars = Array.from({ length: 4 }, (_, i) => {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1, 0.34), i === 0 ? MAT.gold : MAT.teal);
        bar.position.set(-1.2 + i * 0.8, y0, 1.35); bar.scale.y = 0.01;
        const lab = labelSprite(' ', { scale: 0.62, w: 520 });
        lab.position.set(bar.position.x, y0 + 0.25, 1.35);
        g.add(bar, lab);
        return { bar, lab };
      });
      d.vectors = new Flyers(g, 6, MAT.teal, 0.07);
      d.pickFlyer = labelSprite(' ', { scale: 0.9, w: 420, color: '#c99bfb' });
      d.pickFlyer.visible = false; g.add(d.pickFlyer);
      d.layoutRow = (n) => d.slots.forEach((s, i) => s.position.set((i - (n - 1) / 2) * 0.95, 0, 0));
    },

    onStage(d, s) {
      const P = PROMPTS[d.prompt];
      if (s === 0) {
        if (d.picked) { d.prompt = (d.prompt + 1) % PROMPTS.length; d.picked = false; }
        const Q = PROMPTS[d.prompt];
        d.slots.forEach((sl, i) => { sl.visible = false; if (Q.tokens[i]) sl.set(Q.tokens[i]); });
        d.layoutRow(Q.tokens.length + 1);
        d.bars.forEach((b, i) => { b.lab.set(`${Q.next[i][0]}`); b.bar.scale.y = 0.01; });
      }
      if (s === 3) d.bars.forEach((b, i) => b.lab.set(`${P.next[i][0]} · ${P.next[i][1]}%`));
      if (s === 4) {
        d.pickFlyer.set(P.next[0][0]);
        d.slots[P.tokens.length].set(P.next[0][0]);
        d.picked = true;
      }
    },
    onReset(d) { d.prompt = 0; d.picked = false; },

    update(d, s, p, dt, time) {
      const P = PROMPTS[d.prompt];
      const n = P.tokens.length;
      d.model.rotation.y = Math.sin(time * 0.4) * 0.25;
      d.model.children.forEach((l, k) => { if (l.material) l.material.emissiveIntensity = 0.5 + (s >= 1 && s <= 3 ? 0.5 * Math.sin(time * 6 - k) : 0); });
      // Tokens appear one by one in stage 0, stay after.
      d.slots.forEach((sl, i) => {
        if (i < n) sl.visible = s > 0 || p * (n + 0.5) > i;
        else if (i === n) sl.visible = s === 4 && p > 0.85;
      });
      // Stage 1: number vectors drop from the tokens into the model.
      const rowY = d.row.position.y;
      if (s === 1) d.vectors.update(P.tokens.map((_, i) => ({ from: d.slots[i].position.clone().setY(rowY), to: d.model.position, lift: 0.1, delay: i * 0.08 })), p);
      else d.vectors.hide();
      // Stage 2: attention lines from the last token.
      const last = d.slots[n - 1].position;
      d.lines.forEach((ln, i) => {
        const on = s === 2 && i < n - 1;
        ln.material.opacity = on ? (0.25 + 0.6 * Math.abs(Math.sin(time * 3 + i))) * ease(clamp01(p * 2)) : 0;
        if (!on) return;
        const a = d.slots[i].position, mid = a.clone().add(last).multiplyScalar(0.5);
        ln.position.set(mid.x, 0.28, 0);
        ln.scale.y = Math.abs(last.x - a.x);
        ln.rotation.z = Math.PI / 2;
      });
      // Stage 3+: bars grow to their probabilities.
      d.bars.forEach((b, i) => {
        const target = s === 3 ? 0.02 + 1.6 * (P.next[i][1] / 100) * ease(p) : s === 4 ? 0.02 + 1.6 * P.next[i][1] / 100 : 0.01;
        b.bar.scale.y = target;
        b.bar.position.y = d.deck + target / 2;
        b.lab.position.y = d.deck + target + 0.22;
        b.lab.visible = s >= 3;
      });
      // Stage 4: the picked word flies from its bar to the end of the sentence.
      d.pickFlyer.visible = s === 4 && p < 0.85;
      if (d.pickFlyer.visible) {
        const from = d.bars[0].lab.position, to = d.slots[n].position.clone().setY(rowY);
        const e = ease(clamp01(p / 0.85));
        d.pickFlyer.position.lerpVectors(from, to, e);
        d.pickFlyer.position.y += Math.sin(Math.PI * e) * 0.5;
      }
    },
  });
}
