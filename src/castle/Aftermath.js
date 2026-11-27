import {
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../utils/math.js';
import { ashenProp, ashMotes, canvas, clothLayer, clothMaterial, clothTexture, crumpled, paleHalo, Smoulder } from './Remains.js';

/*
 * The aftermath of the other two Upper Moons, in the same motif as Kokushibo's
 * collapsed kimono (castle/Remains.js): burning cloth eaten away by a creeping
 * front, props crumbling with embers along the edge, ash and embers rising.
 *
 *  • Doma (on the dais of every Lotus Pond hall): his crimson patterned robe and
 *    dark trousers in a heap, his two golden war fans — one half open, one closed
 *    and fading — warm orange embers against the hall's ice, a few frost crystals
 *    and icy glints among the ash, a pale cold rim on the cloth.
 *  • Akaza (on his arena, beside the Compass Needle): his sleeveless haori and
 *    trousers, his prayer-bead bindings (wrists and ankles, one strand snapped and
 *    scattered), lying in a shallow impact crater of radial cracks and dust, lit by a
 *    stark white pool so they read as the focal point; crimson-orange embers.
 */

/* ───────────── Doma ───────────── */

const domaRobe = (x, S) => {
  // deep crimson with gold roundels and fine black brocade lines
  x.fillStyle = '#7a0e18';
  x.fillRect(0, 0, S, S);
  x.globalAlpha = 0.18;
  x.strokeStyle = '#120204';
  for (let k = 0; k < S; k += 9) {
    x.beginPath(); x.moveTo(0, k); x.lineTo(S, k + S * 0.25); x.stroke();
  }
  x.globalAlpha = 1;
  const rnd = mulberry32(13);
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 5; i++) {
      const cx = (i + 0.5 + (j % 2) * 0.5) * (S / 5), cy = (j + 0.5) * (S / 5), r = S / 15;
      x.strokeStyle = '#d6a845';
      x.lineWidth = 3;
      x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke();
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2 + rnd() * 0.2;
        x.beginPath(); x.ellipse(cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5, r * 0.36, r * 0.16, a, 0, Math.PI * 2); x.stroke();
      }
    }
};
const domaTrousers = (x, S) => {
  x.fillStyle = '#1d1a22';
  x.fillRect(0, 0, S, S);
  for (let k = 0; k < S; k += S / 8) {
    x.fillStyle = 'rgba(80,70,90,0.25)';
    x.fillRect(k, 0, 3, S);
  }
};

/** A folding war fan: pleated gold leaf between guard sticks round a rivet (open angle in radians). */
function fanGeometry(open) {
  const N = 10, r0 = 0.07, r1 = 0.42;
  const pos = [];
  for (let i = 0; i < 2 * N; i++) {
    const a0 = -open / 2 + (open * i) / (2 * N), a1 = -open / 2 + (open * (i + 1)) / (2 * N);
    const z0 = i % 2 ? 0.014 : -0.014, z1 = -z0; // the pleats' zig-zag
    const P = (a, r, z) => [Math.sin(a) * r, Math.cos(a) * r, z * (r / r1)];
    const A = P(a0, r0, 0), B = P(a1, r0, 0), C = P(a1, r1, z1), D = P(a0, r1, z0);
    pos.push(...A, ...B, ...C, ...A, ...C, ...D);
  }
  const leaf = new BufferGeometry();
  leaf.setAttribute('position', new Float32BufferAttribute(pos, 3));
  leaf.computeVertexNormals();
  const parts = [leaf];
  for (const a of [-open / 2, open / 2]) {
    // guard sticks
    const g = new CylinderGeometry(0.008, 0.01, r1 + 0.04, 6).translate(0, (r1 + 0.04) / 2, 0).rotateZ(-a);
    parts.push(g.index ? g.toNonIndexed() : g);
  }
  const rivet = new CylinderGeometry(0.018, 0.018, 0.03, 10).rotateX(Math.PI / 2);
  parts.push(rivet.toNonIndexed());
  for (const p of parts) for (const k of Object.keys(p.attributes)) if (!['position', 'normal'].includes(k)) p.deleteAttribute(k);
  return mergeGeometries(parts).rotateX(-Math.PI / 2); // lying flat
}

/**
 * Doma's remains — shared materials and geometry; `make()` builds one copy (one per
 * Lotus Pond hall). One Smoulder drives every copy.
 */
export class DomaRemains {
  constructor(env) {
    this.smoulder = new Smoulder({ burn: [0.1, 0.24], speed: 0.08 });
    const ember = new Color(1.0, 0.42, 0.14); // warm embers, against the ice
    const frostRim = new Color(0.22, 0.4, 0.55); // a pale cold rim from the hall's light
    this.robe = clothMaterial(clothTexture(61, domaRobe), this.smoulder, { ember, rim: frostRim, brightness: 2.4, self: 0.22 });
    this.trousers = clothMaterial(clothTexture(67, domaTrousers), this.smoulder, { ember, rim: frostRim, brightness: 2.0 });
    this.geos = [crumpled(2.2, 1.7, 48, 0.08, 5), crumpled(1.3, 1.0, 40, 0.09, 11), crumpled(0.9, 0.55, 32, 0.12, 17)];
    const gold = () => new MeshStandardMaterial({ color: new Color(1.0, 0.76, 0.33), metalness: 1, roughness: 0.24, envMap: env ?? null, envMapIntensity: 1.4, side: DoubleSide });
    this.fanOpen = ashenProp(gold(), this.smoulder, { range: [0.04, 0.18], ember, rim: new Color(0.3, 0.45, 0.6), scale: 22 });
    this.fanFading = ashenProp(gold(), this.smoulder, { range: [0.32, 0.56], ember, rim: new Color(0.3, 0.45, 0.6), scale: 22 });
    this.fanGeoOpen = fanGeometry(1.7);
    this.fanGeoClosed = fanGeometry(0.22);
    this.ice = new MeshStandardMaterial({ color: new Color(0.6, 0.85, 1.0), metalness: 0.2, roughness: 0.08, envMap: env ?? null, envMapIntensity: 1.6, emissive: new Color(0.04, 0.12, 0.2), transparent: true, opacity: 0.85 });
    this.crystalGeo = new CylinderGeometry(0, 0.05, 0.3, 6, 1).translate(0, 0.15, 0);
  }

  make(time) {
    const g = new Group();
    g.name = 'doma-remains';
    clothLayer(g, this.geos[0], this.robe, 0, 0, 0, 0.4); // the robe, collapsed where he stood
    clothLayer(g, this.geos[1], this.trousers, 0.45, 0.025, -0.35, -0.7);
    clothLayer(g, this.geos[2], this.robe, -0.55, 0.035, 0.4, 1.9); // a sleeve
    const fanA = new Mesh(this.fanGeoOpen, this.fanOpen); // half open, on the robe
    fanA.position.set(0.25, 0.14, 0.2);
    fanA.rotation.set(0.08, 0.6, 0);
    const fanB = new Mesh(this.fanGeoClosed, this.fanFading); // closed, resting nearby, fading away
    fanB.position.set(-1.25, 0.02, -0.5);
    fanB.rotation.y = -1.1;
    g.add(fanA, fanB);
    // frost crystals sprouting round the heap (the hall's cold winning)
    const rnd = mulberry32(71);
    const ice = new InstancedMesh(this.crystalGeo, this.ice, 14);
    const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3();
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2, r = 1.1 + rnd() * 0.6;
      q.setFromAxisAngle(new Vector3(Math.cos(a + 1.57), 0, Math.sin(a + 1.57)), (rnd() - 0.5) * 0.9);
      m.compose(p.set(Math.cos(a) * r * 1.1, 0, Math.sin(a) * r * 0.8), q, s.setScalar(0.5 + rnd() * 0.9));
      ice.setMatrixAt(i, m);
    }
    ice.computeBoundingSphere();
    g.add(ice);
    g.add(ashMotes(this.smoulder, { count: 120, rx: 1.2, rz: 0.95, ember: new Color(1.4, 0.55, 0.18), emberFrac: 0.36, glint: new Color(0.6, 0.95, 1.4), glintFrac: 0.18, ash: new Color(0.36, 0.38, 0.42), seed: 5151 }));
    g.add(paleHalo(time, 0.2, 0.12, 0.15, { r: 1.1, color: [0.55, 0.8, 1.0], strength: 0.18 }));
    return g;
  }
}

/* ───────────── Akaza ───────────── */

const akazaHaori = (x, S) => {
  // his sleeveless haori: pale magenta with indigo trim bands and a faint pattern
  x.fillStyle = '#b04a7d';
  x.fillRect(0, 0, S, S);
  x.fillStyle = '#1d2450';
  x.fillRect(0, S * 0.08, S, S * 0.07);
  x.fillRect(0, S * 0.85, S, S * 0.07);
  x.globalAlpha = 0.12;
  x.fillStyle = '#ffffff';
  for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) if ((i + j) % 3 === 0) x.fillRect(i * (S / 10) + 8, j * (S / 10) + 8, 6, 6);
  x.globalAlpha = 1;
};
const akazaTrousers = (x, S) => {
  x.fillStyle = '#1a2240';
  x.fillRect(0, 0, S, S);
  for (let k = 0; k < S; k += S / 7) {
    x.fillStyle = 'rgba(0,0,0,0.3)';
    x.fillRect(k, 0, 4, S);
  }
};

/** The impact crater: radial cracks splitting the boards, a dark dent and a ring of dust (alpha decal). */
function crackTexture() {
  const S = 512;
  const [c, x] = canvas(S, S);
  const rnd = mulberry32(919);
  x.clearRect(0, 0, S, S);
  const cx = S / 2, cy = S / 2;
  const dust = x.createRadialGradient(cx, cy, S * 0.08, cx, cy, S * 0.5);
  dust.addColorStop(0, 'rgba(25,18,16,0.55)');
  dust.addColorStop(0.6, 'rgba(70,58,50,0.22)');
  dust.addColorStop(1, 'rgba(70,58,50,0)');
  x.fillStyle = dust;
  x.fillRect(0, 0, S, S);
  x.strokeStyle = 'rgba(6,4,4,0.95)';
  x.lineCap = 'round';
  const crack = (x0, y0, a, len, w, depth) => {
    let px = x0, py = y0;
    x.lineWidth = w;
    x.beginPath();
    x.moveTo(px, py);
    const steps = 8;
    for (let k = 0; k < steps; k++) {
      a += (rnd() - 0.5) * 0.5;
      px += Math.cos(a) * (len / steps);
      py += Math.sin(a) * (len / steps);
      x.lineTo(px, py);
      if (depth > 0 && rnd() < 0.25) {
        x.stroke();
        crack(px, py, a + (rnd() < 0.5 ? 0.6 : -0.6), len * 0.4, w * 0.6, depth - 1);
        x.lineWidth = w * (1 - k / steps);
        x.beginPath();
        x.moveTo(px, py);
      }
    }
    x.stroke();
  };
  for (let i = 0; i < 14; i++) crack(cx, cy, (i / 14) * Math.PI * 2 + rnd() * 0.3, S * (0.25 + rnd() * 0.2), 5, 2);
  x.strokeStyle = 'rgba(6,4,4,0.7)';
  for (const r of [0.07, 0.13]) {
    x.lineWidth = 3;
    x.beginPath();
    for (let k = 0; k <= 24; k++) {
      const a = (k / 24) * Math.PI * 2, rr = S * r * (0.85 + rnd() * 0.3);
      if (k === 0) x.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      else x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    x.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Akaza's remains (one copy, on his arena). `group.userData.smoulder` is its clock. */
export function akazaRemains(time) {
  const g = new Group();
  g.name = 'akaza-remains';
  const smoulder = new Smoulder({ burn: [0.1, 0.25], speed: 0.1 });
  const ember = new Color(1.3, 0.32, 0.16);
  const rim = new Color(0.42, 0.42, 0.48); // stark: a crisp pale rim
  const haori = clothMaterial(clothTexture(83, akazaHaori), smoulder, { ember, rim, brightness: 1.6 });
  const trousers = clothMaterial(clothTexture(89, akazaTrousers), smoulder, { ember, rim, brightness: 2.0 });
  // the crater first, the cloth on top of it
  const crater = new Mesh(
    new PlaneGeometry(3.8, 3.8).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: crackTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  crater.position.y = 0.033; // over the compass (0.03), under the cloth (edges at ≥ 0.045)
  crater.renderOrder = 3;
  g.add(crater);
  clothLayer(g, crumpled(2.0, 1.5, 44, 0.08, 7), haori, 0.1, 0.035, 0, -0.15); // the haori, empty (lies along local x: the compass edge)
  clothLayer(g, crumpled(1.2, 0.95, 36, 0.09, 13), trousers, -0.75, 0.05, 0.3, 0.7);
  // prayer-bead bindings: wrists and ankles, one strand snapped and scattered
  const beadMat = ashenProp(new MeshStandardMaterial({ color: new Color(0.14, 0.26, 0.62), roughness: 0.22, metalness: 0.15 }), smoulder, { range: [0.06, 0.3], ember, rim: new Color(0.35, 0.45, 0.8), scale: 26 });
  const rings = [[0.55, 0.15, -0.25, 0.12, 0.3], [-0.2, 0.14, 0.45, 0.12, -0.2], [-0.95, 0.09, -0.35, 0.15, 0.15], [1.0, 0.07, 0.6, 0.15, -0.35]];
  const per = 14, loose = 12;
  const beads = new InstancedMesh(new SphereGeometry(0.042, 12, 9), beadMat, rings.length * per + loose);
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(1, 1, 1), p = new Vector3();
  const rnd = mulberry32(31);
  let n = 0;
  rings.forEach(([x0, y0, z0, r, tilt], ri) => {
    const count = ri === 3 ? per - 5 : per; // the snapped one is missing a few
    for (let k = 0; k < count; k++) {
      const a = (k / per) * Math.PI * 2;
      p.set(x0 + Math.cos(a) * r, y0 + Math.sin(a) * r * Math.sin(tilt), z0 + Math.sin(a) * r * Math.cos(tilt));
      m.compose(p, q, s.setScalar(0.9 + rnd() * 0.25));
      beads.setMatrixAt(n++, m);
    }
  });
  for (let k = 0; k < loose; k++) {
    const a = rnd() * Math.PI * 2, r = 0.3 + rnd() * 0.9;
    m.compose(p.set(0.95 + Math.cos(a) * r, 0.04, 0.55 + Math.sin(a) * r), q, s.setScalar(0.9)); // resting on the boards
    beads.setMatrixAt(n++, m);
  }
  beads.count = n;
  beads.computeBoundingSphere();
  g.add(beads);
  g.add(ashMotes(smoulder, { count: 120, rx: 1.5, rz: 0.75, ember: new Color(1.5, 0.45, 0.2), emberFrac: 0.45, ash: new Color(0.36, 0.33, 0.33), seed: 6262 }));
  g.add(paleHalo(time, 0, 0.05, 0, { r: 2.0, color: [1.0, 0.97, 0.95], strength: 0.22 })); // the stark white pool of light
  g.userData.smoulder = smoulder;
  return g;
}
