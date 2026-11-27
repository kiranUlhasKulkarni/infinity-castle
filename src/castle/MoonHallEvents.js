import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CustomBlending,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  Points,
  Quaternion,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
  Vector4,
} from 'three';
import { mulberry32 } from '../utils/math.js';
import { ashenProp, ashMotes, clothLayer, clothMaterial, clothTexture, crumpled, paleHalo, Smoulder } from './Remains.js';

/*
 * Kokushibo's hall, two additions (nothing already in the room changes):
 *
 *  1. What he left behind: a collapsed pile of his clothes on the tatami near
 *     the katana pillar — crumpled layers of the dark purple-and-black checkered
 *     kimono and the black hakama, singed and charred at the edges with embers
 *     still smouldering, ash and faint violet sparks rising off them — and his
 *     cracked wooden flute, broken in two, nestled in the folds under a soft
 *     pale glow that catches the eye.
 *
 *  2. Moon Breathing: four pillars are pre-cut along a hidden diagonal seam.
 *     Every 10–16 s while you're in the hall, a crescent blade sweeps through one
 *     seam, the cut flares crimson, a beat of stillness, then the top half slides
 *     off and crashes onto the tatami — splinters, dust, dust shaken loose from the
 *     rafters, and a decaying earthquake shake. After ~3.5 s it dissolves and the
 *     pillar re-forms whole.
 */

export const KIMONO_AT = [-2.7, 0.2]; // hall-local, beside the katana pillar, in the open (clear of the falling pillars)




const kimonoPattern = (x, S) => {
  // dark purple and black checks (with a faint weave), the colours of his kimono
  const n = 10, cs = S / n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      x.fillStyle = (i + j) % 2 ? '#6a3a92' : '#141019';
      x.fillRect(i * cs, j * cs, cs + 1, cs + 1);
    }
  x.globalAlpha = 0.08;
  for (let k = 0; k < S; k += 3) {
    x.fillStyle = k % 6 ? '#000' : '#7a5a95';
    x.fillRect(0, k, S, 1);
    x.fillRect(k, 0, 1, S);
  }
  x.globalAlpha = 1;
};
const hakamaPattern = (x, S) => {
  // near-black hakama with its pleats
  x.fillStyle = '#24202c';
  x.fillRect(0, 0, S, S);
  for (let k = 0; k < S; k += S / 9) {
    const g = x.createLinearGradient(k, 0, k + S / 9, 0);
    g.addColorStop(0, 'rgba(60,52,70,0.35)');
    g.addColorStop(0.5, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.45)');
    x.fillStyle = g;
    x.fillRect(k, 0, S / 9, S);
  }
};


/** The kimono pile, its embers and ash, and the broken flute. Returns a group (hall-local, placed at KIMONO_AT). */
export function kimonoPile(time) {
  const g = new Group();
  g.name = 'kokushibo-remains';
  g.position.set(KIMONO_AT[0], 0.085, KIMONO_AT[1]);
  const smoulder = new Smoulder({ burn: [0.12, 0.26], speed: 0.09 });
  const violet = new Color(0.9, 0.32, 1.0);
  const kim = clothMaterial(clothTexture(51, kimonoPattern), smoulder, { ember: violet, brightness: 2.2, self: 0.3 }); // (its own colour lifts the checks in the dim hall)
  const hak = clothMaterial(clothTexture(77, hakamaPattern), smoulder, { ember: violet, brightness: 2.1, self: 0.2 });
  clothLayer(g, crumpled(2.4, 1.9, 48, 0.07, 3), kim, 0, 0, 0, 0.3); // the kimono, spread flat where he fell
  clothLayer(g, crumpled(1.5, 1.1, 48, 0.08, 9), hak, 0.5, 0.025, 0.4, -0.5); // the hakama, folded over it
  clothLayer(g, crumpled(1.0, 0.6, 40, 0.1, 21), kim, -0.65, 0.035, -0.45, 1.2); // a sleeve, bunched
  clothLayer(g, crumpled(0.8, 0.5, 40, 0.1, 33), hak, 0.75, 0.035, -0.6, 2.1); // a crumpled leg

  // the flute, broken in two, in the folds
  const flute = brokenFlute(smoulder);
  flute.position.set(-0.15, 0.2, 0.35);
  flute.rotation.y = -0.4;
  flute.scale.setScalar(1.35); // big enough to notice walking by
  g.add(flute);
  g.add(paleHalo(time, -0.15, 0.24, 0.35));
  // ash and faint violet embers rising off the scorched edges
  g.add(ashMotes(smoulder, { count: 130, rx: 1.2, rz: 0.9, ember: new Color(0.95, 0.35, 1.6), emberFrac: 0.42 }));
  g.userData.smoulder = smoulder;
  return g;
}


/** The cracked wooden flute in two halves, a splintered break between them, a faint pale rim. */
function brokenFlute(smoulder) {
  const g = new Group();
  g.name = 'cracked-flute';
  const wood = new MeshStandardMaterial({ color: new Color(0.56, 0.38, 0.2), roughness: 0.7, emissive: new Color(0.05, 0.04, 0.035) });
  wood.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vec3(0.6, 0.62, 0.75) * pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.5) * 0.9;',
    );
  };
  ashenProp(wood, smoulder, { range: [0, 0], ember: new Color(0.9, 0.3, 1.0), scale: 30 }); // (it stays whole; shares the motif)
  const dark = new MeshBasicMaterial({ color: 0x120804 });
  const band = new MeshStandardMaterial({ color: 0x2a1408, roughness: 0.6 });
  const half = (len, holes, dir) => {
    const h = new Group();
    const body = new Mesh(new CylinderGeometry(0.03, 0.03, len, 14).rotateZ(Math.PI / 2), wood);
    body.position.x = (dir * len) / 2;
    h.add(body);
    for (let i = 0; i < holes; i++) {
      const hole = new Mesh(new CylinderGeometry(0.007, 0.007, 0.012, 8), dark);
      hole.position.set(dir * (0.08 + i * 0.065), 0.028, 0);
      h.add(hole);
    }
    const b = new Mesh(new CylinderGeometry(0.033, 0.033, 0.02, 14).rotateZ(Math.PI / 2), band);
    b.position.x = dir * (len - 0.03);
    h.add(b);
    // the splintered break
    for (let k = 0; k < 5; k++) {
      const sp = new Mesh(new BoxGeometry(0.05 + k * 0.012, 0.008, 0.01), wood);
      const a = (k / 5) * Math.PI * 2;
      sp.position.set(-dir * 0.015, Math.sin(a) * 0.022, Math.cos(a) * 0.022);
      sp.rotation.z = dir * 0.2;
      h.add(sp);
    }
    return h;
  };
  const a = half(0.42, 4, 1);
  a.position.set(0.03, 0.01, 0);
  a.rotation.set(0, 0.2, 0.06);
  const b = half(0.36, 3, -1);
  b.position.set(-0.03, 0.03, 0.02);
  b.rotation.set(0.1, -0.25, -0.12);
  g.add(a, b);
  return g;
}

/* ───────────── Moon Breathing: the whole colonnade ───────────── */

const ease = (k) => k * k * (3 - 2 * k);
const MAXP = 12; // pillars (uniform arrays in the dust shader are sized to this)
const SPL_PER = 14; // splinters per impact
const HEADS = 4; // the hall-wide wave + three cascade crescents
const STAMPS = 44; // afterimages
const MAXG = 12; // floor gashes (uniform arrays sized to this)
const G_PER = 30; // embers per gash
const S_MAIN = 0.8; // the hall-wide wave's snap from wall to wall (eased: it crosses the hall in ~0.25 s)
const C_DUR = 0.55; // each cascade crescent's flight
const C_AT = [0.12, 0.27, 0.42]; // … and when they launch
const easeOut3 = (k) => 1 - (1 - k) ** 3;
const smooth = (a, b, x) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/**
 * The colonnade's pre-cut pillars and the full-hall sequence: a hall-wide crescent
 * wave slices them all, a held beat, a cascading collapse, a heavy multi-impact
 * quake, then the room re-forms. Uses MoonHall's geometry helpers and its ruin
 * material (uGlowK shows / hides a seam, uDissolve fades a fallen half, uShimmer
 * is the pale-crimson moonlight of the re-forming).
 */
export class SlicePillars {
  constructor(parent, { prism, corners, planeNormal, ruinMaterial, crescentGeometry, PW }) {
    this.h = { prism, corners, planeNormal, ruinMaterial, PW };
    this.group = new Group();
    this.group.name = 'moon-breathing';
    parent.add(this.group);
    this.items = [];
    this.state = 'idle';
    this.t = 0;
    this.timer = 9; // the first one comes a little sooner
    this.quake = 0;
    this.rnd = mulberry32(911);
    // the blades of light: instance 0 the hall-wide wave, 1..3 the cascade crescents that
    // follow it, the rest a pool of afterimages stamped along their paths (each fades in ~0.5 s)
    this.wave = new InstancedMesh(crescentGeometry(), waveMaterial(), HEADS + STAMPS);
    this.SH = 160; // the storm of little crescents in the wave's wake
    this.shards = new InstancedMesh(crescentGeometry(), shardMaterial(), this.SH);
    for (const m of [this.wave, this.shards]) {
      m.frustumCulled = false;
      m.visible = false;
      m.renderOrder = 6;
      for (let i = 0; i < m.count; i++) m.setColorAt(i, new Color());
      this.group.add(m);
    }
    this.sh = Array.from({ length: this.SH }, () => ({ x: 0, y: 0, lag: 0, vx: 0, vy: 0, spin: new Vector3(), s: 1, col: new Color() }));
    this.stamps = Array.from({ length: STAMPS }, () => ({ p: new Vector3(), q: new Quaternion(), size: 1, t0: -99, int: 0, aura: 0 }));
    this.stampNext = 0;
    this.casc = Array.from({ length: 3 }, () => ({ f: new Vector3(), side: new Vector3(), q: new Quaternion(), c: new Vector3(), t0: 0, launched: false, last: 0 }));
    this.st = 0; // the slash's own clock (it stands still through the hit-stop)
    this.hold = 0;
    this.fxOn = false;
    this.half = 20;
    this.agitation = 0; // 0..1: the hall's drifting crescents whirl after a slash
    // read by main.js: the violet flash frame, FOV punch, crisp shake and the travelling light
    this.fx = { flash: 0, fov: 0, shake: 0, light: { k: 0, pos: new Vector3(0, 6, 0), color: new Color(0.82, 0.66, 1) } };
    this._lp = new Vector3();
    // splinters (pooled, instanced)
    this.SPL = MAXP * SPL_PER;
    this.splinters = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: new Color(0.2, 0.11, 0.08), roughness: 0.9, flatShading: true }), this.SPL);
    this.splinters.frustumCulled = false;
    this.splinters.visible = false;
    this.spl = Array.from({ length: this.SPL }, () => ({ p: new Vector3(), v: new Vector3(), r: new Vector3(), w: new Vector3(), s: new Vector3(), life: 0 }));
    this.splNext = 0;
    this.group.add(this.splinters);
    // dust: a cloud rolling out along each fallen trunk; dust and embers from the rafters
    this.dustU = {
      uNow: { value: 0 },
      uT0: { value: new Float32Array(MAXP).fill(-99) },
      uA: { value: Array.from({ length: MAXP }, () => new Vector3()) },
      uB: { value: Array.from({ length: MAXP }, () => new Vector3()) },
      uR0: { value: -99 },
      uLP: { value: new Vector3(0, -99, 0) }, // the slash light (hall-local) …
      uLC: { value: new Vector3() }, // … and its colour × strength: dust and motes catch it
    };
    this.dust = dustClouds(this.dustU);
    this.rafter = rafterDust(this.dustU);
    this.motes = hallMotes(this.dustU);
    this.group.add(this.dust, this.rafter, this.motes);
    // the cascades' gashes in the tatami, and the embers rising off them (all driven on the GPU
    // from these arrays, written once per gash)
    this.gU = {
      uNow: this.dustU.uNow,
      uGA: { value: Array.from({ length: MAXG }, () => new Vector3()) },
      uGB: { value: Array.from({ length: MAXG }, () => new Vector3()) },
      uGE: { value: Array.from({ length: MAXG }, () => new Vector4(0, 1, -99, 1)) }, // e0, e1, tStart, dur
      uGW: { value: new Float32Array(MAXG) }, // width (0 = unused)
    };
    this.gNext = 0;
    this.gashes = gashMesh(this.gU);
    this.embers = gashEmbers(this.gU);
    this.group.add(this.gashes, this.embers);
    this._m = new Matrix4();
    this._q = new Quaternion();
    this._v = new Vector3();
    this._s = new Vector3();
    this._e = new Euler();
    this._c = new Color();
  }

  /**
   * rec.slices: [x, z, cutH, tilt] × n. Each top falls inward, the direction picked to
   * stay clear of `obstacles` (segments [ax, az, bx, bz, clearance]) and of the others.
   */
  setLayout(rec, obstacles = []) {
    for (const it of this.items) {
      it.base.removeFromParent();
      it.pivot.removeFromParent();
      it.base.geometry.dispose();
      it.top.geometry.dispose();
      it.baseMat.dispose(); // (each layout's pillars get fresh materials: free the old ones)
      it.topMat.dispose();
    }
    this.items = [];
    this.reset();
    if (!rec?.slices) return;
    this.half = rec.size / 2;
    const { prism, corners, planeNormal, ruinMaterial, PW } = this.h;
    const H = rec.height;
    const segs = obstacles.slice();
    const segDist = (px, pz, [ax, az, bx, bz]) => {
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2));
      return Math.hypot(px - ax - dx * t, pz - az - dz * t);
    };
    const sl = rec.slices;
    for (let i = 0; i + 3 < sl.length && this.items.length < MAXP; i += 4) {
      const [x, z, cutH, tilt] = sl.subarray(i, i + 4);
      const len = H - cutH;
      // inward, turned up to ±0.45 rad to keep clear of everything already on the floor
      const inward = Math.atan2(0, -Math.sign(x));
      let best = null;
      for (const da of [0, 0.12, -0.12, 0.24, -0.24, 0.36, -0.36, 0.45, -0.45]) {
        const a = inward + da;
        const dx = Math.cos(a), dz = Math.sin(a);
        const ax = x + dx * 1.3, az = z + dz * 1.3, bx = ax + dx * len, bz = az + dz * len;
        let clear = Infinity;
        for (let k = 0; k <= 10; k++) {
          const px = ax + ((bx - ax) * k) / 10, pz = az + ((bz - az) * k) / 10;
          if (Math.abs(px) > rec.size / 2 - 1 || Math.abs(pz) > rec.size / 2 - 1) clear = -1; // stays off the walls
          for (const sg of segs) clear = Math.min(clear, segDist(px, pz, sg) - sg[4]);
        }
        const score = Math.min(clear, 2) - Math.abs(da) * 0.8;
        if (!best || score > best.score) best = { score, dx, dz, seg: [ax, az, bx, bz, 0.8] };
      }
      segs.push(best.seg);
      const yaw = Math.atan2(-best.dz, -best.dx); // the seam slopes down the way the top will fall
      const n = planeNormal(tilt, yaw);
      const baseMat = ruinMaterial(), topMat = ruinMaterial();
      baseMat.uniforms.uGlowK.value = topMat.uniforms.uGlowK.value = 0; // seamless until it's cut
      const base = new Mesh(prism(corners(x, z, PW, 0, n, cutH, 0, false), true, 1), baseMat);
      const top = new Mesh(prism(corners(x, z, PW, 0, n, cutH, H, true), false, 1), topMat);
      base.frustumCulled = top.frustumCulled = false;
      const pivot = new Group(); // the top hangs from the centre of its cut (geometry stays hall-local)
      const cut = new Vector3(x, cutH, z);
      pivot.position.copy(cut);
      top.position.copy(cut).negate();
      pivot.add(top);
      this.group.add(base, pivot);
      const slide = new Vector3(best.dx, 0, best.dz);
      // the slip along the seam during the held beat: down the cut's slope
      const slip = slide.clone().multiplyScalar(Math.cos(tilt)).add(new Vector3(0, -Math.sin(tilt), 0)).multiplyScalar(0.22);
      this.items.push({ base, top, pivot, cut, n, slide, slip, len, baseMat, topMat, idx: this.items.length });
    }
  }

  reset() {
    for (const it of this.items) {
      it.pivot.position.copy(it.cut);
      it.pivot.quaternion.identity();
      it.baseMat.uniforms.uGlowK.value = it.topMat.uniforms.uGlowK.value = 0;
      it.topMat.uniforms.uDissolve.value = 0;
      it.baseMat.uniforms.uShimmer.value = it.topMat.uniforms.uShimmer.value = 0;
    }
    this.state = 'idle';
    this.wave.visible = this.shards.visible = this.splinters.visible = false;
    this.quake = 0;
    this.fxOn = false;
    this.hold = 0;
    this.agitation = 0;
    this.fx.flash = this.fx.fov = this.fx.shake = this.fx.light.k = 0;
    this.dustU.uLC.value.set(0, 0, 0);
    for (const s of this.stamps) s.t0 = -99;
    this.gU.uGW.value.fill(0);
    for (const e of this.gU.uGE.value) e.z = -99;
  }

  update(dt, time, playerInside, audio) {
    this.dustU.uNow.value = time;
    this.quake = Math.max(0, this.quake - dt / 1.12);
    // the strike's camera kicks: a flash frame, an FOV punch, a crisp shake — all fast
    const fx = this.fx;
    fx.flash *= Math.exp(-dt * 17);
    fx.fov *= Math.exp(-dt * 6.5);
    fx.shake *= Math.exp(-dt * 7.5);
    this.agitation = Math.max(0, this.agitation - dt / 2.6);
    if (this.fxOn) this.updateFx(dt, time, audio);
    else fx.light.k *= Math.exp(-dt * 9);
    this.dustU.uLP.value.copy(fx.light.pos);
    this.dustU.uLC.value.set(fx.light.color.r, fx.light.color.g, fx.light.color.b).multiplyScalar(fx.light.k);
    if (!this.items.length) return;
    this.t += dt;
    const its = this.items;
    switch (this.state) {
      case 'idle': {
        if (!playerInside) return;
        this.timer -= dt;
        if (this.timer > 0) return;
        this.state = 'wave';
        this.t = 0;
        this.dir = this.rnd() < 0.5 ? 1 : -1; // sweeps along z, one way or the other
        for (const it of its) it.cutAt = it.fellAt = -1;
        this.startSlash(time);
        audio?.slash?.(1, this.dir);
        return;
      }
      case 'wave': {
        // the pillars are cut by the hall-wide wave's front (the cascades are spectacle)
        const front = this.mainFront();
        for (const it of its) {
          if (it.cutAt < 0 && (front - it.cut.z) * this.dir >= 0) {
            it.cutAt = time;
            it.baseMat.uniforms.uGlowK.value = it.topMat.uniforms.uGlowK.value = 9; // the seam flares
            if (!this.struck) {
              // the strike lands: a micro hit-stop, a violet-white flash frame, an FOV punch, a crisp jolt
              this.struck = true;
              this.hold = 0.075;
              fx.flash = 1;
              fx.fov = 9;
              fx.shake = 1;
            }
          }
        }
        this.glow(its, dt, 2.4);
        if (this.st >= S_MAIN) {
          this.state = 'pause';
          this.t = 0;
        }
        return;
      }
      case 'pause': {
        // the held beat: every cut glowing, each top slipping a hand's breadth down its seam
        const k = Math.min(1, this.t / 0.3);
        for (const it of its) it.pivot.position.copy(it.cut).addScaledVector(it.slip, ease(k));
        this.glow(its, dt, 2.2);
        if (k >= 1) {
          this.state = 'collapse';
          this.t = 0;
          // a cascade: random order, each 0.05–0.15 s after the last
          const order = its.map((_, i) => i).sort(() => this.rnd() - 0.5);
          let d = 0;
          for (const i of order) (its[i].delay = d), (d += 0.05 + this.rnd() * 0.1);
        }
        return;
      }
      case 'collapse': {
        this.glow(its, dt, 1.4);
        let landed = 0;
        for (const it of its) {
          const D = 1.0 + (it.len - 8) * 0.04;
          const k = Math.max(0, Math.min(1, (this.t - it.delay) / D));
          if (it.fellAt < 0) {
            this.pose(it, k * k, 0);
            if (k >= 1) {
              it.fellAt = time;
              this.impact(it, time, audio);
            }
          } else {
            const s = time - it.fellAt;
            this.pose(it, 1, Math.exp(-s * 9) * Math.sin(s * 28) * 0.05); // the bounce
            landed++;
          }
        }
        this.updateSplinters(dt);
        if (landed === its.length) (this.state = 'rest'), (this.t = 0);
        return;
      }
      case 'rest': {
        for (const it of its) {
          const s = time - it.fellAt;
          this.pose(it, 1, Math.exp(-s * 9) * Math.sin(s * 28) * 0.05);
        }
        this.glow(its, dt, 1.2);
        this.updateSplinters(dt);
        if (this.t >= 4) (this.state = 'vanish'), (this.t = 0);
        return;
      }
      case 'vanish': {
        this.updateSplinters(dt);
        const k = Math.min(1, this.t / 0.9);
        for (const it of its) it.topMat.uniforms.uDissolve.value = ease(k);
        if (k >= 1) {
          for (const it of its) {
            it.pivot.position.copy(it.cut);
            it.pivot.quaternion.identity();
          }
          this.splinters.visible = false;
          this.state = 'form';
          this.t = 0;
        }
        return;
      }
      case 'form': {
        // re-materialising whole, in a faint pale-crimson shimmer of moonlight; the seams heal
        const k = Math.min(1, this.t / 1.1);
        const shimmer = Math.sin(Math.PI * k);
        for (const it of its) {
          it.topMat.uniforms.uDissolve.value = 1 - ease(k);
          it.baseMat.uniforms.uGlowK.value = it.topMat.uniforms.uGlowK.value = 1.2 * (1 - ease(k));
          it.baseMat.uniforms.uShimmer.value = it.topMat.uniforms.uShimmer.value = shimmer;
        }
        if (k >= 1) {
          for (const it of its) {
            it.topMat.uniforms.uDissolve.value = 0;
            it.baseMat.uniforms.uShimmer.value = it.topMat.uniforms.uShimmer.value = 0;
          }
          this.state = 'idle';
          this.t = 0;
          this.timer = 16 + this.rnd() * 6;
        }
        return;
      }
    }
  }

  glow(its, dt, to) {
    for (const it of its) {
      if (it.cutAt < 0) continue;
      const u = it.baseMat.uniforms.uGlowK;
      u.value += (to - u.value) * Math.min(1, dt * 3);
      it.topMat.uniforms.uGlowK.value = u.value;
    }
  }

  /** e: fall progress (gravity-eased); b: bounce. From the slipped position down onto the tatami. */
  pose(it, e, b) {
    const axis = this._v.set(0, 1, 0).cross(it.slide).normalize();
    this._q.setFromAxisAngle(axis, (Math.PI / 2) * e + b);
    it.pivot.quaternion.copy(this._q);
    const p0y = it.cut.y + it.slip.y;
    it.pivot.position.copy(it.cut).add(it.slip).addScaledVector(it.slide, 1.3 * e);
    it.pivot.position.y = p0y + (0.6 - p0y) * e + Math.abs(b) * 0.8;
  }

  /** The hall-wide wave's front (hall-local z), on the slash clock. */
  mainFront() {
    return this.dir * (-34 + 68 * easeOut3(Math.min(1, this.st / S_MAIN)));
  }

  /** A new Moon Breathing strike: the hall-wide wave, then three crescents cascading after it. */
  startSlash(time) {
    const rnd = this.rnd, dir = this.dir;
    this.st = 0;
    this.hold = 0;
    this.struck = false;
    this.fxOn = true;
    this.agitation = 1;
    this.mainLast = this.mainFront();
    this.wave.visible = this.shards.visible = true;
    for (const s of this.stamps) s.t0 = -99;
    // the storm of little crescents: violet-white, magenta, crimson, a little gold
    for (const s of this.sh) {
      s.x = (rnd() * 2 - 1) * 22;
      s.y = 1.2 + rnd() * 12;
      s.lag = 0.3 + rnd() * 11;
      s.vx = (rnd() - 0.5) * 16;
      s.vy = (rnd() - 0.4) * 5;
      s.spin.set((rnd() - 0.5) * 34, (rnd() - 0.5) * 34, (rnd() - 0.5) * 34);
      s.s = 0.45 + rnd() * 1.9;
      const r = rnd();
      if (r < 0.32) s.col.setRGB(1.6, 1.3, 2.2);
      else if (r < 0.58) s.col.setRGB(1.8, 0.22, 1.4);
      else if (r < 0.86) s.col.setRGB(2.0, 0.1, 0.22);
      else s.col.setRGB(1.6, 1.15, 0.5);
    }
    this._lpos ??= new Vector3(0, 6.5, 0);
    this.qMain ??= new Quaternion();
    this.qMain.setFromRotationMatrix(this._m.makeBasis(new Vector3(0, 0, -dir), new Vector3(dir, 0, 0), new Vector3(0, -1, 0))).premultiply(this._q.setFromAxisAngle(new Vector3(0, 0, 1), 0.22));
    // the cascades: each its own heading (±0.5 rad off the wave's), slanted steeply across it
    for (let j = 0; j < this.casc.length; j++) {
      const c = this.casc[j];
      const yaw = (rnd() - 0.5) * 1.0;
      c.f.set(Math.sin(yaw) * dir, 0, Math.cos(yaw) * dir);
      c.side.set(c.f.z, 0, -c.f.x);
      c.roll = (j % 2 ? -1 : 1) * (0.5 + rnd() * 0.4);
      c.h = 3 + rnd() * 3;
      c.size = 26 + rnd() * 8;
      c.lateral = (rnd() - 0.5) * 16;
      c.aura = 0.45 + j * 0.25; // crimson → indigo down the cascade
      c.t0 = C_AT[j];
      c.launched = false;
      const basis = this._m.makeBasis(this._s.copy(c.f).negate(), c.side, new Vector3().copy(c.f).negate().cross(c.side));
      c.q.setFromRotationMatrix(basis).premultiply(this._q.setFromAxisAngle(c.f, c.roll));
      c.sideR = c.side.clone().applyAxisAngle(c.f, c.roll); // the blade's span after the roll
    }
  }

  /** Cascade j's centre at progress e (its leading arc runs wall to wall). */
  cascCentre(c, e, out) {
    return out.copy(c.side).multiplyScalar(c.lateral).addScaledVector(c.f, -26 + 52 * e - c.size).setY(c.h);
  }

  stamp(p, q, size, int, aura, time) {
    const s = this.stamps[this.stampNext];
    this.stampNext = (this.stampNext + 1) % STAMPS;
    s.p.copy(p);
    s.q.copy(q);
    s.size = size;
    s.t0 = time;
    s.int = int;
    s.aura = aura;
  }

  /** Where a cascade's blade cuts into the tatami: a long gash (and a thinner one beside it). */
  gash(c, time) {
    const sy = c.sideR.y;
    if (Math.abs(sy) < 0.05) return;
    const u = -c.h / (c.size * sy); // the point along the blade's span that's at floor height
    if (Math.abs(u) > 0.68) return;
    const lead = Math.sqrt(1 - u * u) * c.size - c.size;
    const lat = this._lp.copy(c.side).multiplyScalar(c.lateral).addScaledVector(this._s.set(c.sideR.x, 0, c.sideR.z), u * c.size);
    const at = (e, out) => out.copy(lat).addScaledVector(c.f, -26 + 52 * e + lead);
    const lim = this.half - 1.2, P = new Vector3();
    let e0 = -1, e1 = -1;
    for (let i = 0; i <= 64; i++) {
      at(i / 64, P);
      if (Math.abs(P.x) < lim && Math.abs(P.z) < lim) {
        if (e0 < 0) e0 = i / 64;
        e1 = i / 64;
      }
    }
    if (e0 < 0 || (e1 - e0) * 52 < 4) return;
    const tStart = time - this.st + c.t0; // (in world time: the slash clock's offset)
    const perp = this._v.set(c.f.z, 0, -c.f.x);
    for (const [off, w] of [[0, 0.6], [(this.rnd() < 0.5 ? -1 : 1) * (0.55 + this.rnd() * 0.35), 0.26]]) {
      const g = this.gNext;
      this.gNext = (this.gNext + 1) % MAXG;
      at(e0, this.gU.uGA.value[g]).addScaledVector(perp, off).setY(0.1); // (the tatami top is at 0.08)
      at(e1, this.gU.uGB.value[g]).addScaledVector(perp, off).setY(0.1); // (the tatami top is at 0.08)
      this.gU.uGE.value[g].set(e0, e1, tStart, C_DUR);
      this.gU.uGW.value[g] = w;
    }
  }

  /** The blades, their afterimages, the shard storm and the travelling light, on the slash clock. */
  updateFx(dt, time, audio) {
    if (this.hold > 0) this.hold -= dt; // hit-stop: everything in the strike hangs for a beat
    else this.st += dt;
    const st = this.st, dir = this.dir, fx = this.fx;
    const m = this._m, c = this._c, P = this._s;
    const lim = this.half + 1.5;
    let lk = 0; // the light's pick: the brightest blade inside the hall
    // the hall-wide wave: snaps across, leaving afterimages every few metres
    const front = this.mainFront();
    const mOn = 1 - smooth(S_MAIN * 0.75, S_MAIN, st);
    const qm = this.qMain; // (set per strike: the wave lies almost flat, rolled a little)
    const SZ = 42;
    while ((front - this.mainLast) * dir >= 5.5) {
      this.mainLast += 5.5 * dir;
      if (Math.abs(this.mainLast) < lim) this.stamp(P.set(0, 7.6, this.mainLast), qm, SZ, 0.5, 0.2, time);
    }
    m.compose(P.set(0, 7.6, front), qm, this._lp.setScalar(SZ));
    this.wave.setMatrixAt(0, m);
    this.wave.setColorAt(0, c.setRGB(mOn, 0.15, 0));
    if (mOn > 0.01 && Math.abs(front) < lim + 4) {
      lk = mOn;
      this._lpos.set(0, 6.5, Math.max(-this.half, Math.min(this.half, front)));
    }
    // the cascade: three more crescents, slanted, each on its own heading
    for (let j = 0; j < this.casc.length; j++) {
      const cs = this.casc[j];
      const k = (st - cs.t0) / C_DUR;
      if (k < 0 || k > 1.05) {
        m.makeScale(0, 0, 0);
        this.wave.setMatrixAt(1 + j, m);
        continue;
      }
      const e = easeOut3(Math.min(1, k));
      if (!cs.launched) {
        cs.launched = true;
        cs.last = 0;
        fx.flash = Math.max(fx.flash, 0.42);
        fx.fov += 3.2;
        fx.shake = Math.max(fx.shake, 0.55);
        this.agitation = 1;
        audio?.slash?.(0.62, j % 2 ? -dir : dir);
        this.gash(cs, time);
      }
      const on = 1 - smooth(0.7, 1, k);
      while (cs.last < e - 0.09) {
        cs.last += 0.09;
        this.cascCentre(cs, cs.last, P);
        this.stamp(P, cs.q, cs.size, 0.4, cs.aura, time);
      }
      this.cascCentre(cs, e, P);
      m.compose(P, cs.q, this._lp.setScalar(cs.size));
      this.wave.setMatrixAt(1 + j, m);
      this.wave.setColorAt(1 + j, c.setRGB(on * 0.92, cs.aura, 0));
      // the light rides the cascade's leading arc
      if (on * 0.8 > lk) {
        lk = on * 0.8;
        this._lpos.copy(P).addScaledVector(cs.f, cs.size * 0.75);
        this._lpos.set(Math.max(-this.half, Math.min(this.half, this._lpos.x)), Math.max(1.5, Math.min(11, this._lpos.y)), Math.max(-this.half, Math.min(this.half, this._lpos.z)));
      }
    }
    // the afterimages: frozen where they were stamped, swelling slightly as they fade
    let live = 0;
    for (let i = 0; i < STAMPS; i++) {
      const s = this.stamps[i];
      const a = (time - s.t0) / 0.5;
      if (a < 0 || a >= 1) {
        m.makeScale(0, 0, 0);
        this.wave.setMatrixAt(HEADS + i, m);
        continue;
      }
      live++;
      const f = (1 - a) * (1 - a) * s.int;
      m.compose(s.p, s.q, this._lp.setScalar(s.size * (1 + a * 0.12)));
      this.wave.setMatrixAt(HEADS + i, m);
      this.wave.setColorAt(HEADS + i, c.setRGB(f, s.aura, 1));
    }
    this.wave.instanceMatrix.needsUpdate = true;
    this.wave.instanceColor.needsUpdate = true;
    // the shard storm: hurled after the wave, spinning, and lingering a moment as it fades
    const sOn = 1 - smooth(S_MAIN, S_MAIN + 0.7, st);
    for (let i = 0; i < this.SH; i++) {
      const s = this.sh[i];
      const z = front - dir * s.lag;
      const f = Math.max(0, 1 - s.lag / 11) * sOn * (Math.abs(z) < lim ? 1 : 0);
      this._e.set(s.spin.x * st, s.spin.y * st, s.spin.z * st);
      m.compose(P.set(s.x + s.vx * st, Math.max(0.3, s.y + s.vy * st), z), this._q.setFromEuler(this._e), this._lp.setScalar(s.s * (f > 0 ? 1 : 0)));
      this.shards.setMatrixAt(i, m);
      this.shards.setColorAt(i, c.copy(s.col).multiplyScalar(f));
    }
    this.shards.instanceMatrix.needsUpdate = true;
    this.shards.instanceColor.needsUpdate = true;
    // the light: snaps on with the blades, lingers ~0.15 s as they go
    const L = fx.light;
    L.k = Math.max(lk, L.k * Math.exp(-dt * 7));
    if (lk > 0) L.pos.copy(this._lpos);
    L.color.setRGB(0.8, 0.62, 1).lerp(this._c2 ??= new Color(1, 0.4, 0.95), Math.min(1, fx.flash));
    if (st > C_AT[2] + C_DUR + 0.1 && st > S_MAIN + 0.7 && !live) {
      this.fxOn = false;
      this.wave.visible = this.shards.visible = false;
    }
  }

  impact(it, time, audio) {
    // each slam jolts the camera again (main.js layers it on the camera position)
    this.quake = Math.min(1.1, Math.max(this.quake, 0.65) + 0.3);
    if (it.idx % 3 === 0) audio?.thud?.(0.9);
    if (this.dustU.uR0.value < time - 3) this.dustU.uR0.value = time; // the rafters shed dust (once per collapse)
    const a = it.cut.clone().add(it.slip).addScaledVector(it.slide, 1.3).setY(0.3);
    const b = a.clone().addScaledVector(it.slide, it.len);
    this.dustU.uT0.value[it.idx] = time;
    this.dustU.uA.value[it.idx].copy(a);
    this.dustU.uB.value[it.idx].copy(b);
    const rnd = this.rnd;
    for (let k = 0; k < SPL_PER; k++) {
      const s = this.spl[this.splNext];
      this.splNext = (this.splNext + 1) % this.SPL;
      s.p.copy(a).lerp(b, rnd()).add(this._v.set((rnd() - 0.5) * 0.8, 0.25, (rnd() - 0.5) * 0.8));
      s.v.set((rnd() - 0.5) * 7, 2.5 + rnd() * 5, (rnd() - 0.5) * 7);
      s.r.set(rnd() * 6, rnd() * 6, rnd() * 6);
      s.w.set((rnd() - 0.5) * 20, (rnd() - 0.5) * 20, (rnd() - 0.5) * 20);
      s.s.set(0.04 + rnd() * 0.06, 0.03 + rnd() * 0.04, 0.2 + rnd() * 0.6);
      s.life = 5.2;
    }
    this.splinters.visible = true;
  }

  updateSplinters(dt) {
    if (!this.splinters.visible) return;
    const m = this._m, q = this._q;
    for (let i = 0; i < this.SPL; i++) {
      const s = this.spl[i];
      s.life -= dt;
      if (s.life <= 0) {
        m.makeScale(0, 0, 0);
        this.splinters.setMatrixAt(i, m);
        continue;
      }
      if (s.p.y > 0.1 || s.v.y > 0) {
        s.v.y -= 12 * dt;
        s.p.addScaledVector(s.v, dt);
        s.r.addScaledVector(s.w, dt);
        if (s.p.y < 0.1) {
          s.p.y = 0.1;
          s.v.multiplyScalar(0.3);
          s.v.y = Math.abs(s.v.y) > 1 ? -s.v.y * 0.35 : 0;
          s.w.multiplyScalar(0.3);
        }
      }
      const fade = Math.min(1, s.life / 0.8);
      q.setFromEuler(this._e.set(s.r.x, s.r.y, s.r.z));
      m.compose(s.p, q, this._s.copy(s.s).multiplyScalar(fade));
      this.splinters.setMatrixAt(i, m);
    }
    this.splinters.instanceMatrix.needsUpdate = true;
  }
}

/** Dust rolling out along each fallen trunk (from uA[i] to uB[i], from its own impact time). */
/**
 * The blades' look: a blade of light rather than a glowing sheet. A piercing
 * violet-white HDR cutting edge along the outer arc (it blooms hard), a magenta
 * halo off it, a deep crimson ↔ indigo aura on the inner edge and a faint body,
 * fading toward the tips. instanceColor: r = intensity, g = aura (0 crimson, 1
 * indigo), b = afterimage (the white core burns out first, the aura lingers).
 */
function waveMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vP;
      varying vec3 vI;
      varying float vD;
      void main() {
        vP = position.xy; // crescent shape space: outer arc r = 1 round the origin, inner r = 0.8 round (0.42, 0)
        #ifdef USE_INSTANCING_COLOR
          vI = instanceColor;
        #else
          vI = vec3(1.0, 0.0, 0.0);
        #endif
        vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
        vD = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP;
      varying vec3 vI;
      varying float vD;
      void main() {
        float ro = length(vP);
        float ri = length(vP - vec2(0.42, 0.0));
        float dO = max(0.0, 1.0 - ro);
        float core = exp(-dO * 60.0);
        float halo = exp(-dO * 26.0);
        float edgeI = exp(-max(0.0, ri - 0.8) * 30.0);
        float tips = smoothstep(0.8, 0.22, abs(vP.y));
        float ghost = vI.b;
        vec3 aura = mix(vec3(1.05, 0.03, 0.12), vec3(0.3, 0.05, 1.15), vI.g);
        vec3 col = vec3(1.55, 1.3, 2.0) * core * 3.2 * (1.0 - 0.8 * ghost)
                 + vec3(1.3, 0.2, 1.15) * halo * 0.45
                 + aura * (0.035 + 0.9 * edgeI);
        // a blade passing right through the camera thins away instead of whiting out the screen
        gl_FragColor = vec4(col * tips * vI.r * smoothstep(1.5, 7.0, vD), 1.0);
      }`,
  });
}

/** The little crescents: flat HDR colour per instance, fading out right at the camera. */
function shardMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vC;
      varying float vD;
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #else
          vC = vec3(1.0);
        #endif
        vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
        vD = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC;
      varying float vD;
      void main() { gl_FragColor = vec4(vC * smoothstep(1.2, 4.5, vD), 1.0); }`,
  });
}

/** The tatami's gashes: a white-hot cut opening along the blade's path, cooling to crimson embers, then a dim scorch. */
function gashMesh(U) {
  const N = MAXG;
  const pos = new Float32Array(N * 4 * 3), uv = new Float32Array(N * 4 * 3), index = [];
  for (let i = 0; i < N; i++) {
    const c = [[0, -1], [1, -1], [1, 1], [0, 1]];
    c.forEach(([u, v], k) => uv.set([u, v, i], (i * 4 + k) * 3));
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aG', new Float32BufferAttribute(uv, 3));
  g.setIndex(index);
  const m = new Mesh(
    g,
    new ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      // emission adds; alpha darkens (the char): out = src + dst * (1 - a)
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: DoubleSide,
      vertexShader: /* glsl */ `
        uniform vec3 uGA[${MAXG}];
        uniform vec3 uGB[${MAXG}];
        uniform float uGW[${MAXG}];
        attribute vec3 aG;
        varying vec2 vG;
        varying float vI;
        void main() {
          int i = int(aG.z + 0.5);
          vec3 a = uGA[i], b = uGB[i];
          vec3 d = b - a;
          vec3 side = normalize(vec3(d.z, 0.0, -d.x) + 1e-5);
          vec3 p = mix(a, b, aG.x) + side * aG.y * uGW[i] * 1.8;
          vG = vec2(aG.x, aG.y * 1.8);
          vI = aG.z;
          gl_Position = uGW[i] > 0.0 ? projectionMatrix * modelViewMatrix * vec4(p, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uNow;
        uniform vec4 uGE[${MAXG}];
        uniform float uGW[${MAXG}];
        varying vec2 vG;
        varying float vI;
        float h(float x) { return fract(sin(x * 91.7) * 43758.5453); }
        float vn(float x) { float i = floor(x), f = fract(x); return mix(h(i), h(i + 1.0), f * f * (3.0 - 2.0 * f)); }
        void main() {
          int i = int(vI + 0.5);
          vec4 E = uGE[i];
          // the moment the blade reached this point of the gash (its flight is eased out-cubic)
          float e = mix(E.x, E.y, vG.x);
          float age = uNow - (E.z + E.w * (1.0 - pow(max(0.0, 1.0 - e), 1.0 / 3.0)));
          if (age < 0.0 || age > 9.0) discard;
          float seed = vI * 7.3;
          // a ragged, tapering cut
          float taper = pow(max(sin(3.14159 * clamp(vG.x, 0.0, 1.0)), 0.0), 0.45);
          float w = taper * (0.55 + 0.45 * vn(vG.x * 38.0 + seed)) ;
          float d = abs(vG.y + (vn(vG.x * 21.0 + seed * 3.0) - 0.5) * 0.35) / max(w, 1e-3);
          float cut = smoothstep(0.42, 0.05, d);
          float glow = exp(-d * d * 2.4);
          float charA = smoothstep(1.0, 0.25, d) * taper;
          // white-violet flash → crimson ember → dim, while the char lingers and then fades
          float hot = exp(-age * 9.0);
          float ember = exp(-age * 0.55) * (0.75 + 0.25 * sin(uNow * 5.0 + vG.x * 40.0 + seed));
          vec3 col = vec3(1.6, 1.35, 2.2) * hot * (5.0 * cut + 1.4 * glow)
                   + vec3(1.5, 0.12, 0.22) * ember * (1.7 * cut + 0.35 * glow)
                   + vec3(0.5, 0.06, 0.55) * exp(-age * 1.6) * glow * 0.5;
          float fade = 1.0 - smoothstep(6.5, 9.0, age);
          float a = charA * 0.62 * smoothstep(0.0, 0.12, age) * fade;
          gl_FragColor = vec4(col * fade, a);
        }`,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}

/** Embers lifting off the gashes as the blade passes, drifting up and cooling (360, all on the GPU). */
function gashEmbers(U) {
  const N = MAXG * G_PER;
  const rnd = mulberry32(1313);
  const a = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) a.set([Math.floor(i / G_PER), rnd(), rnd(), rnd()], i * 4);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('aR', new Float32BufferAttribute(a, 4));
  const p = new Points(
    g,
    new ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uNow;
        uniform vec3 uGA[${MAXG}];
        uniform vec3 uGB[${MAXG}];
        uniform vec4 uGE[${MAXG}];
        uniform float uGW[${MAXG}];
        attribute vec4 aR;
        varying float vA;
        varying float vHot;
        void main() {
          int i = int(aR.x + 0.5);
          vec4 E = uGE[i];
          float e = mix(E.x, E.y, aR.y);
          float t = uNow - (E.z + E.w * (1.0 - pow(max(0.0, 1.0 - e), 1.0 / 3.0))) - aR.z * 0.5;
          float life = 2.2 + aR.w * 2.4;
          if (uGW[i] <= 0.0 || t < 0.0 || t > life) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          vec3 p = mix(uGA[i], uGB[i], aR.y);
          float sw = aR.w * 40.0 + t * (1.5 + aR.z * 2.0);
          p += vec3(sin(sw) * 0.25 * t, (0.7 + aR.w * 1.6) * t - 0.05 * t * t, cos(sw * 1.3) * 0.25 * t);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((9.0 + aR.z * 10.0) / max(-mv.z, 0.6), 1.5, 14.0);
          vA = smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(life * 0.55, life, t));
          vHot = exp(-t * 2.2);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        varying float vHot;
        void main() {
          float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
          vec3 col = mix(vec3(1.7, 0.22, 0.3), vec3(1.7, 1.3, 2.3), vHot);
          gl_FragColor = vec4(col * a * vA * 1.4, 1.0);
        }`,
    }),
  );
  p.frustumCulled = false;
  return p;
}

/** Faint dust hanging in the hall's air: nearly invisible, until a slash's light rakes through it. */
function hallMotes(U) {
  const N = 380;
  const rnd = mulberry32(4242);
  const pos = new Float32Array(N * 3), r = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos.set([(rnd() * 2 - 1) * 19, 0.4 + rnd() * 13, (rnd() * 2 - 1) * 19], i * 3);
    r[i] = rnd();
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aR', new Float32BufferAttribute(r, 1));
  const p = new Points(
    g,
    new ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uNow;
        uniform vec3 uLP, uLC;
        attribute float aR;
        varying vec3 vC;
        void main() {
          vec3 p = position;
          float t = uNow * (0.05 + aR * 0.08) + aR * 50.0;
          p += vec3(sin(t), sin(t * 1.7) * 0.4, cos(t * 1.3)) * 0.8;
          vec3 L = p - uLP;
          vC = vec3(0.012, 0.008, 0.016) + uLC * 3.2 / (1.0 + dot(L, L) * 0.06);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((7.0 + aR * 9.0) / max(-mv.z, 0.6), 1.0, 9.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC;
        void main() {
          float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(vC * a, 1.0);
        }`,
    }),
  );
  p.frustumCulled = false;
  return p;
}

function dustClouds(U) {
  const PER = 34, N = MAXP * PER;
  const rnd = mulberry32(606);
  const a = new Float32Array(N * 4), idx = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    a.set([rnd(), rnd() * 2 - 1, rnd() * 2 - 1, rnd()], i * 4);
    idx[i] = Math.floor(i / PER);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('aR', new Float32BufferAttribute(a, 4));
  g.setAttribute('aI', new Float32BufferAttribute(idx, 1));
  const p = new Points(
    g,
    new ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uNow;
        uniform float uT0[${MAXP}];
        uniform vec3 uA[${MAXP}];
        uniform vec3 uB[${MAXP}];
        uniform vec3 uLP, uLC;
        attribute vec4 aR;
        attribute float aI;
        varying float vA;
        varying vec3 vL;
        void main() {
          int i = int(aI + 0.5);
          float t = uNow - uT0[i];
          if (t < 0.0 || t > 3.6) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          vec3 p = mix(uA[i], uB[i], aR.x);
          float spread = 1.0 - exp(-t * 2.0);
          p += vec3(aR.y, 0.0, aR.z) * spread * 2.0 + vec3(0.0, spread * (0.4 + aR.w * 1.8), 0.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((70.0 + aR.w * 110.0) * (0.4 + spread) / max(-mv.z, 0.6), 2.0, 200.0);
          vA = (1.0 - smoothstep(0.5, 3.6, t)) * smoothstep(0.0, 0.08, t);
          vec3 L = p - uLP;
          vL = uLC * 1.5 / (1.0 + dot(L, L) * 0.05);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        varying vec3 vL;
        void main() {
          float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4((vec3(0.15, 0.11, 0.14) + vL) * a * a * vA, 1.0);
        }`,
    }),
  );
  p.frustumCulled = false;
  return p;
}

/** Dust, grit and tiny embers shaken loose from the rafters all over the hall. */
function rafterDust(U) {
  const N = 420;
  const rnd = mulberry32(707);
  const pos = new Float32Array(N * 3), r = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos.set([(rnd() * 2 - 1) * 18, 16.8 + rnd() * 0.8, (rnd() * 2 - 1) * 18], i * 3);
    r.set([rnd(), rnd(), rnd() < 0.22 ? 1 : 0], i * 3); // z: 1 = an ember
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aR', new Float32BufferAttribute(r, 3));
  const p = new Points(
    g,
    new ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uR0, uNow;
        uniform vec3 uLP, uLC;
        attribute vec3 aR;
        varying float vA;
        varying float vEmber;
        varying vec3 vL;
        void main() {
          float t = uNow - uR0 - aR.x * 0.9;
          if (t < 0.0 || t > 4.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          vec3 p = position;
          float fall = aR.z > 0.5 ? 1.2 + aR.y : 2.0 + aR.y * 3.0;
          p.y -= t * fall + 0.5 * t * t * aR.y * (aR.z > 0.5 ? 0.2 : 1.0);
          p.x += sin(t * 2.0 + aR.y * 30.0) * 0.3;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((aR.z > 0.5 ? 10.0 : 14.0 + aR.y * 22.0) / max(-mv.z, 0.6), 1.5, 24.0);
          vA = smoothstep(0.0, 0.2, t) * (1.0 - smoothstep(3.0, 4.5, t)) * step(0.1, p.y);
          vEmber = aR.z;
          vec3 L = p - uLP;
          vL = uLC * 2.5 / (1.0 + dot(L, L) * 0.05);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        varying float vEmber;
        varying vec3 vL;
        void main() {
          float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
          vec3 col = (vEmber > 0.5 ? vec3(1.6, 0.35, 0.25) : vec3(0.3, 0.24, 0.28)) + vL;
          gl_FragColor = vec4(col * a * vA, 1.0);
        }`,
    }),
  );
  p.frustumCulled = false;
  return p;
}
