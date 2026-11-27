import { BoxGeometry, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../utils/math.js';
import { DomaRemains } from './Aftermath.js';
import { castleUniforms } from './shaders.js';

const PILES = 2; // corners heaped with the dead
const PER_PILE = 15; // corpses per corner
const SKULLS_PER_PILE = 10; // loose skulls rolled out of each heap
const MAX_SKELETONS = PILES * PER_PILE;
const MAX_SKULLS = PILES * SKULLS_PER_PILE;

/**
 * Doma's victims, an addition to his hall that leaves its architecture,
 * lighting and ice lotuses untouched. Two random corners of the engawa hold a
 * heap of about fifteen frost-covered corpses each: stacked and tipped over one
 * another at the corner itself, thinning out along both walls, a few spilling
 * into the shallow water, loose skulls rolled out around them. Low-poly bones with
 * baked vertex colours: rime settled on every upward face, drifts half burying them.
 *
 * Placement is derived from each pond's own data (a seed from its position),
 * so it's stable per hall and needs nothing from the layout generator.
 */
export class PondExtras {
  constructor(env) {
    this.doma = new DomaRemains(env); // his own remains on the dais (shared by every hall)
    this.boneMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
    this.skullGeo = frosted(skull());
    this.skeletonGeo = frosted(skeleton());
    this._m = new Matrix4();
    this._q = new Quaternion();
    this._s = new Vector3();
    this._t = new Vector3();
  }

  /** The remains' smouldering (one clock for every hall). */
  update(time) {
    this.doma.smoulder.update(time);
  }

  /** The meshes for one pond slot (added to its group). */
  makeSlot(group) {
    const im = (geo, n) => {
      const m = new InstancedMesh(geo, this.boneMat, n);
      m.count = 0;
      group.add(m);
      return m;
    };
    const remains = this.doma.make(castleUniforms.uTime);
    group.add(remains);
    return { skulls: im(this.skullGeo, MAX_SKULLS), skeletons: im(this.skeletonGeo, MAX_SKELETONS), remains };
  }

  fill(x, pond) {
    const rnd = mulberry32(Math.floor(pond.c[0] * 13 + pond.c[1] * 7 + pond.c[2] * 3) + 99);
    const m = this._m, q = this._q, s = this._s, t = this._t;
    const Y = new Vector3(0, 1, 0), ax = new Vector3(), tilt = new Quaternion();
    const h = pond.size / 2, inner = h - pond.engawa;
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].sort(() => rnd() - 0.5).slice(0, PILES);
    let ns = 0, nk = 0;
    // where a body lies: `along` a wall from the corner, `across` out from that wall
    const spot = (sx, sz, alongX, along, across) => {
      const px = sx * (h - 0.45 - (alongX ? along : across));
      const pz = sz * (h - 0.45 - (alongX ? across : along));
      const d = Math.hypot(h - 0.45 - Math.abs(px), h - 0.45 - Math.abs(pz)); // from the corner
      const inWater = Math.abs(px) < inner && Math.abs(pz) < inner;
      // heaped highest at the corner, settling to the floor further out
      const heap = Math.max(0, 1.0 - d * 0.3);
      const y = inWater ? pond.bed + 0.03 : heap * (0.3 + 0.7 * rnd());
      return [px, y, pz, heap, inWater];
    };
    for (const [sx, sz] of corners) {
      for (let i = 0; i < PER_PILE; i++) {
        // most crowd the corner; the rest trail off along both walls, a few spill into the water
        const spill = i >= PER_PILE - 2;
        const along = spill ? 0.8 + rnd() * 2.2 : Math.pow(rnd(), 1.8) * 4.2;
        const across = spill ? pond.engawa + 0.2 + rnd() * 0.9 : Math.pow(rnd(), 1.6) * 2.4;
        const [px, y, pz, heap] = spot(sx, sz, rnd() < 0.5, along, across);
        // sprawled any which way, the ones on the heap tipped over the bodies beneath
        q.setFromAxisAngle(Y, rnd() * Math.PI * 2);
        const a = rnd() * Math.PI * 2;
        tilt.setFromAxisAngle(ax.set(Math.cos(a), 0, Math.sin(a)), (rnd() - 0.5) * (0.25 + heap * 1.4));
        q.premultiply(tilt);
        m.compose(t.set(px, y, pz), q, s.setScalar(1.0 + rnd() * 0.15));
        x.skeletons.setMatrixAt(ns++, m);
      }
      for (let i = 0; i < SKULLS_PER_PILE; i++) {
        const [px, y, pz] = spot(sx, sz, rnd() < 0.5, Math.pow(rnd(), 1.3) * 4.5, Math.pow(rnd(), 1.3) * 2.6);
        q.setFromAxisAngle(Y, rnd() * Math.PI * 2);
        tilt.setFromAxisAngle(ax.set(rnd() - 0.5, 0, rnd() - 0.5).normalize(), (rnd() - 0.5) * 0.9);
        q.premultiply(tilt);
        m.compose(t.set(px, y + 0.04, pz), q, s.setScalar(0.85 + rnd() * 0.35));
        x.skulls.setMatrixAt(nk++, m);
      }
    }
    x.skeletons.count = ns;
    x.skulls.count = nk;
    // Doma's own remains: on the dais, off the bridge's centre line
    x.remains.position.set(-2.2, pond.daisTop + 0.005, -2.1);
    for (const k of ['skulls', 'skeletons']) {
      x[k].instanceMatrix.needsUpdate = true;
      x[k].computeBoundingSphere();
    }
  }
}

/* ───────────── bones (low poly, vertex-coloured) ───────────── */

const BONE = [0.52, 0.48, 0.4];
const DARK = [0.04, 0.035, 0.05];
const RIME = [0.8, 0.9, 1.0];

function paint(g, rgb) {
  g = g.index ? g.toNonIndexed() : g;
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(rgb, i * 3);
  g.setAttribute('color', new Float32BufferAttribute(c, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}
const at = (g, x, y, z) => g.translate(x, y, z);

/** Frost settles on everything facing up: mix the baked colour toward rime by the face normal. */
function frosted(g) {
  g.computeVertexNormals();
  const n = g.attributes.normal, c = g.attributes.color;
  for (let i = 0; i < n.count; i++) {
    const k = Math.max(0, Math.min(1, (n.getY(i) - 0.15) / 0.6));
    const dark = c.getX(i) < 0.1;
    const w = dark ? k * 0.3 : k * 0.85;
    c.setXYZ(i, c.getX(i) + (RIME[0] - c.getX(i)) * w, c.getY(i) + (RIME[1] - c.getY(i)) * w, c.getZ(i) + (RIME[2] - c.getZ(i)) * w);
  }
  return g;
}

/** A skull resting on its jaw (origin at the floor), facing +z. */
function skullParts(y0 = 0) {
  return [
    paint(at(new IcosahedronGeometry(0.11, 1).scale(1, 0.92, 1.18), 0, y0 + 0.1, 0), BONE),
    paint(at(new BoxGeometry(0.13, 0.05, 0.1), 0, y0 + 0.03, 0.06), BONE),
    paint(at(new IcosahedronGeometry(0.03, 0), 0.042, y0 + 0.11, 0.115), DARK),
    paint(at(new IcosahedronGeometry(0.03, 0), -0.042, y0 + 0.11, 0.115), DARK),
    paint(at(new IcosahedronGeometry(0.016, 0).scale(1, 1.3, 1), 0, y0 + 0.07, 0.13), DARK),
  ];
}
function skull() {
  return mergeGeometries([...skullParts(), paint(at(new IcosahedronGeometry(0.12, 0).scale(1.3, 0.25, 1.1), 0.08, 0.01, -0.08), RIME)]).scale(1.35, 1.35, 1.35);
}

/** A cylinder bone from a to b (radius r). */
function bone(a, b, r) {
  const A = new Vector3(...a), B = new Vector3(...b);
  const d = B.clone().sub(A);
  r *= 1.9; // chunky enough to read at a distance
  const g = new CylinderGeometry(r * 0.8, r, d.length(), 5, 1);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return paint(g, BONE);
}

/** A skeleton lying on its back, head at -z, slumped (origin at the floor). */
function skeleton() {
  const p = [];
  const y = 0.07;
  // skull, tipped back
  const sk = mergeGeometries(skullParts(-0.05)).scale(1.3, 1.3, 1.3).rotateX(-1.1);
  p.push(at(sk, 0, y + 0.07, -0.74));
  // spine
  for (let i = 0; i < 9; i++) p.push(paint(at(new BoxGeometry(0.08, 0.06, 0.05), 0, y - 0.01, -0.55 + i * 0.065), BONE));
  // ribcage: half hoops over the spine
  for (let i = 0; i < 6; i++) {
    const r = 0.13 - Math.abs(i - 2) * 0.012;
    const rib = new TorusGeometry(r * 1.15, 0.022, 4, 9, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).rotateZ(Math.PI / 2);
    p.push(paint(at(rib, 0, y, -0.5 + i * 0.055), BONE));
  }
  // pelvis
  p.push(paint(at(new TorusGeometry(0.1, 0.04, 4, 8).rotateX(Math.PI / 2).scale(1.3, 1, 0.8), 0, y, 0.06), BONE));
  // arms: one at the side, one flung out
  p.push(bone([0.16, y, -0.45], [0.24, y, -0.18], 0.018), bone([0.24, y, -0.18], [0.3, y, 0.08], 0.015));
  p.push(bone([-0.16, y, -0.45], [-0.42, y, -0.38], 0.018), bone([-0.42, y, -0.38], [-0.62, y, -0.22], 0.015));
  // legs, one drawn up
  p.push(bone([0.09, y, 0.1], [0.14, y + 0.18, 0.4], 0.022), bone([0.14, y + 0.18, 0.4], [0.16, y, 0.66], 0.018));
  p.push(bone([-0.09, y, 0.1], [-0.13, y, 0.52], 0.022), bone([-0.13, y, 0.52], [-0.15, y, 0.9], 0.018));
  // rime drifts half burying it
  p.push(paint(at(new IcosahedronGeometry(0.22, 1).scale(1.2, 0.35, 1.0), -0.12, 0.02, 0.7), RIME));
  p.push(paint(at(new IcosahedronGeometry(0.14, 1).scale(1.2, 0.4, 1.3), 0.22, 0.02, -0.2), RIME));
  return mergeGeometries(p);
}
