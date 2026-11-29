// Web3 hall: one Bitcoin payment from signature to block (the idea behind "Who
// Checks a Bitcoin Payment When There's No Bank?"). No bank approves it: the
// wallet signs, nodes check, a miner packs it into a block, the chain grows.
import * as THREE from 'three';
import { Demo, Flyers, MAT, labelSprite, ease } from '../demo-kit.js';

const N = 6;

export function createBtcBlock(scene, renderer, position) {
  return new Demo(scene, {
    id: 'demo-btc',
    renderer,
    position,
    radius: 2.8,
    title: 'One Bitcoin payment, start to finish',
    summary: 'Nobody runs Bitcoin and no bank approves a payment. The wallet signs it with a private key, thousands of independent nodes check it, a miner packs it into a block by winning a guessing race, and the block joins a chain everyone keeps a copy of. Each new block on top is one more confirmation.',
    stories: ['who-checks-a-bitcoin-payment', 'your-crypto-wallet-holds-zero-crypto'],
    lectern: { offset: [-2.8, 2.8], facing: 0.6 },
    view: [0.8, 6.4],
    stages: [
      { label: 'The wallet signs the payment', detail: 'Ayesha\'s wallet signs "send 0.01 BTC" with her private key. The key never leaves the wallet.', dur: 2.6 },
      { label: 'Broadcast to the network', detail: 'The signed payment is sent to nearby nodes, which pass it on to others.', dur: 2.4 },
      { label: 'Every node checks it', detail: 'Each node checks the signature and that the coins are unspent. No one is in charge.', dur: 2.8 },
      { label: 'A miner packs it into a block', detail: 'Miners race to find a number (nonce) that gives the block a valid hash.', dur: 3.2 },
      { label: 'The block joins the chain', detail: 'The new block links to the last one. Every later block is another confirmation.', dur: 2.8 },
    ],

    build(d) {
      const g = d.group, y0 = d.deck;
      // Wallet with its key, on the near-left of the dais.
      d.wallet = new THREE.Group();
      d.wallet.position.set(-1.7, y0, 0.9);
      const phone = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.75, 0.06), MAT.navy);
      phone.position.y = 0.45;
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.6),
        new THREE.MeshStandardMaterial({ color: 0x0b112f, emissive: 0xa855f7, emissiveIntensity: 0.3 }));
      scr.position.set(0, 0.45, 0.031);
      d.walletScreen = scr.material;
      d.key = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 8, 24), MAT.amber);
      d.key.position.set(0.32, 0.6, 0);
      const wl = labelSprite("Ayesha's wallet", { scale: 0.6 });
      wl.position.set(0, 1.05, 0);
      d.wallet.add(phone, scr, d.key, wl);
      g.add(d.wallet);
      d.tx = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13, 0.04), MAT.amber);
      d.tx.position.set(-1.7, y0 + 0.5, 1.0);
      g.add(d.tx);

      // Nodes on a ring.
      d.nodes = Array.from({ length: N }, (_, i) => {
        const a = (i / N) * Math.PI * 2 + 0.3;
        const n = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.5, 0.32),
          new THREE.MeshStandardMaterial({ color: 0x1b2560, emissive: 0x49dc7f, emissiveIntensity: 0 }));
        n.position.set(Math.cos(a) * 2.2, y0 + 0.25, Math.sin(a) * 2.2 - 0.2);
        g.add(n);
        return n;
      });
      const nl = labelSprite('Nodes (anyone can run one)', { scale: 0.6, w: 760 });
      nl.position.set(2.2, y0 + 0.95, -0.2); g.add(nl);

      // The block being mined, in the middle.
      d.block = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), MAT.gold);
      d.block.position.set(0, y0 + 1.1, 0);
      g.add(d.block);
      d.nonce = labelSprite('nonce: 0', { scale: 0.6, w: 640, color: '#f5c46b' });
      d.nonce.position.set(0, y0 + 1.75, 0); g.add(d.nonce);

      // The chain behind the dais.
      d.chain = new THREE.Group(); d.chain.position.set(0, y0 + 2.4, -1.2); g.add(d.chain);
      d.blocks = [];
      d.addBlock = () => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), MAT.steel);
        d.chain.add(b); d.blocks.push(b);
        if (d.blocks.length > 6) d.chain.remove(d.blocks.shift());
        d.blocks.forEach((blk, k) => blk.position.set((k - (d.blocks.length - 1) / 2) * 0.55, 0, 0));
        return b;
      };
      for (let k = 0; k < 4; k++) d.addBlock();
      const link = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.04, 0.04), MAT.steel);
      d.chain.add(link);
      d.chainLabel = labelSprite('Bitcoin blockchain', { scale: 0.62, w: 760 });
      d.chainLabel.position.set(0, 0.45, 0); d.chain.add(d.chainLabel);

      d.out = new Flyers(g, N, MAT.amber, 0.06);
      d.in = new Flyers(g, N, MAT.amber, 0.06);
      d.confirmations = 0;
    },

    onStage(d, s) {
      if (s === 0) { d.tx.visible = true; d.block.visible = false; d.nonce.visible = false; }
      if (s === 3) { d.blocks.forEach((b) => (b.material = MAT.steel)); d.block.visible = true; d.nonce.visible = true; d.block.material = MAT.gold; }
      if (s === 4) {
        d.confirmations++;
        d.chainLabel.set(`Bitcoin blockchain · payment ${d.confirmations === 1 ? 'confirmed' : `${d.confirmations} confirmations`}`);
      }
    },
    onReset(d) { d.confirmations = 0; d.chainLabel.set('Bitcoin blockchain'); },

    update(d, s, p, dt, time) {
      d.key.rotation.y += dt * 2;
      d.walletScreen.emissiveIntensity = s === 0 ? 0.3 + 0.6 * Math.abs(Math.sin(time * 5)) : 0.3;
      d.tx.visible = s <= 1 ? (s === 0 || p < 0.15) : false;
      d.tx.rotation.y = s === 0 ? Math.sin(time * 4) * 0.4 : 0;
      const txPos = d.tx.position;
      if (s === 1) d.out.update(d.nodes.map((n, i) => ({ from: txPos, to: n.position, lift: 0.5, delay: i * 0.07 })), p);
      else d.out.hide();
      d.nodes.forEach((n, i) => {
        const lit = s === 2 ? (p * N > i ? 1 : 0) : s === 3 && p < 0.4 ? 1 : 0;
        n.material.emissiveIntensity += ((lit ? 0.9 : 0) - n.material.emissiveIntensity) * Math.min(1, dt * 8);
      });
      if (s === 3) {
        d.in.update(d.nodes.map((n, i) => ({ from: n.position, to: d.block.position, lift: 0.4, delay: i * 0.04 })), Math.min(1, p * 2));
        d.block.rotation.y += dt * (p < 0.8 ? 6 : 1);
        d.block.position.set(0, d.deck + 1.1, 0);
        d.block.scale.setScalar(1);
        if (p < 0.8) d.nonce.set(`nonce: ${Math.floor(Math.random() * 9e8)}`);
        else d.nonce.set('valid hash found!');
      } else d.in.hide();
      if (s === 4) {
        // The block rises onto the chain, then becomes part of it.
        const e = ease(Math.min(1, p * 1.3));
        const target = new THREE.Vector3((d.blocks.length / 2) * 0.55, d.chain.position.y, d.chain.position.z);
        d.block.position.lerpVectors(new THREE.Vector3(0, d.deck + 1.1, 0), target, e);
        d.block.scale.setScalar(1 - 0.35 * e);
        d.nonce.visible = false;
        if (p > 0.85 && d.block.visible) { d.block.visible = false; d.addBlock().material = MAT.gold; }
      }
    },
  });
}
