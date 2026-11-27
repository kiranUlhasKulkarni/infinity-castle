import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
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
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MOON_HALL } from '../config.js';
import { mulberry32, wrapSigned } from '../utils/math.js';
import { castleUniforms, GLSL_COMMON } from './shaders.js';
import { KIMONO_AT, kimonoPile, SlicePillars } from './MoonHallEvents.js';

const PW = 1.0; // pillar width (matches layout.js)

/**
 * Kokushibo's hall (Upper Moon One) — what the instanced castle can't draw
 * (layout.js builds the tatami, intact pillars, ruined shoji and broken roof):
 *
 *  • severed pillars: each cut cleanly on a sharp diagonal, the top half hanging
 *    in the air mid-collapse — lifted off the cut, slid along it, tipping — with
 *    the cut faces glowing blood-crimson along their edges and a faint slash
 *    streak hanging in the gap (one merged mesh, one shader in the castle's look);
 *  • 40–60 crescent-moon blades (one InstancedMesh) in pale gold, deep violet and
 *    blood crimson, drifting and spinning erratically, darting now and then;
 *  • a massive pale-red moon, seen through the hole in the rafters;
 *  • the centrepiece: a fractured central pillar with a cursed katana driven into
 *    it at an angle (dark crimson, tiny glowing yellow eyes along the blade), its
 *    top half fallen across the tatami; beside it the collapsed kimono with the cracked
 *    flute in its folds (MoonHallEvents.js), and four pillars Moon Breathing slices;
 *  • splinters scattered across the floor.
 *
 * Its palette (indigo ambient, crimson rim) is a biome lerp in main.js.
 */
export class MoonHall {
  constructor(scene, { low = false } = {}) {
    this.low = low;
    this.period = [1, 1, 1];
    this.rec = null;
    this.copy = new Vector3();
    this.group = new Group();
    this.group.name = 'kokushibo-hall';
    this.group.visible = false;
    scene.add(this.group);

    this.ruinMat = ruinMaterial();
    this.ruins = new Mesh(new BufferGeometry(), this.ruinMat);
    this.ruins.frustumCulled = false;
    this.slashMat = slashMaterial();
    this.slashes = new Mesh(new BufferGeometry(), this.slashMat);
    this.slashes.frustumCulled = false;
    this.slashes.renderOrder = 5;
    this.group.add(this.ruins, this.slashes);

    // crescent blades
    const N = low ? Math.round(MOON_HALL.crescents * 0.8) : MOON_HALL.crescents;
    this.N = N;
    this.crescents = new InstancedMesh(
      crescentGeometry(),
      new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }),
      N,
    );
    this.crescents.frustumCulled = false;
    const rnd = mulberry32(1600);
    const palette = [new Color(1.15, 0.88, 0.38), new Color(0.6, 0.24, 1.3), new Color(1.45, 0.08, 0.12)];
    this.cr = [];
    for (let i = 0; i < N; i++) {
      this.crescents.setColorAt(i, palette[i % 3].clone().multiplyScalar(0.6 + rnd() * 0.5));
      this.cr.push({
        base: new Vector3((rnd() * 2 - 1) * 15, 1.2 + rnd() * 12, (rnd() * 2 - 1) * 15),
        amp: new Vector3(2 + rnd() * 4, 0.8 + rnd() * 2, 2 + rnd() * 4),
        f: new Vector3(0.1 + rnd() * 0.3, 0.15 + rnd() * 0.35, 0.1 + rnd() * 0.3),
        ph: new Vector3(rnd() * 9, rnd() * 9, rnd() * 9),
        spin: new Vector3((rnd() - 0.5) * 4, (rnd() - 0.5) * 7, (rnd() - 0.5) * 4),
        size: 0.25 + Math.pow(rnd(), 2.5) * 1.3,
        dash: rnd() * 10,
      });
    }
    this.group.add(this.crescents);
    this._m = new Matrix4();
    this._q = new Quaternion();
    this._e = new Euler();
    this._v = new Vector3();
    this._s = new Vector3();

    // the moon
    this.moon = new Mesh(new PlaneGeometry(1, 1), moonMaterial());
    this.moon.frustumCulled = false;
    this.moon.renderOrder = -5;
    this.group.add(this.moon);

    // centrepiece props (positions set per layout; the stump is at the centre)
    this.katana = katana();
    this.group.add(this.katana);
    // what he left behind: the collapsed kimono, with the cracked flute (moved here) in its folds
    this.time = { value: 0 };
    this.remains = kimonoPile(this.time);
    this.group.add(this.remains);
    // Moon Breathing: four pre-cut pillars and their slash / fall / quake sequence
    this.slicer = new SlicePillars(this.group, { prism, corners, planeNormal, ruinMaterial, crescentGeometry, PW });
    this.splinters = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: new Color(0.11, 0.06, 0.05), roughness: 0.9, flatShading: true }), MOON_HALL.splinters);
    this.group.add(this.splinters);
  }

  setLayout(layout) {
    this.period = layout.period;
    this.rec = layout.moonHalls?.[0] ?? null;
    if (!this.rec) return;
    const rec = this.rec;
    const H = rec.height;
    const rnd = mulberry32(Math.floor(rec.c[0] * 31 + rec.c[2] * 17));
    // ── severed pillars + the fractured centre ──
    const parts = [], slashes = [];
    const cuts = rec.cuts;
    for (let i = 0; i < cuts.length; i += 8) {
      const [x, z, cutH, tilt, yaw, lift, slide, topTilt] = cuts.subarray(i, i + 8);
      severed(parts, slashes, x, z, PW, H, cutH, tilt, yaw, lift, slide, topTilt);
    }
    // centre stump: cut low and steep, the top lying across the tatami
    const cN = planeNormal(0.62, 0.9);
    const cy = 2.9 + Math.tan(0.62) * 0.65 * 0.7;
    parts.push(prism(corners(0, 0, 1.3, 0, cN, cy, 0, false), true, 2));
    const fallen = prism(corners(0, 0, 1.3, 0, cN, cy, 7.5, true), false, 1);
    fallen.translate(0, -cy, 0).rotateX(Math.PI / 2 - 0.05).rotateY(2.3).translate(2.6, 0.66, -2.2);
    parts.push(fallen);
    replace(this.ruins, mergeGeometries(parts));
    replace(this.slashes, slashes.length ? mergeGeometries(slashes) : new BufferGeometry());
    // ── the katana in the centre pillar, the flute on the tatami ──
    // hilt ~0.9 m out from the pillar's face, the blade driven in at (0.66, 1.75)
    this.katana.position.set(1.344, 2.27, -0.1);
    this.katana.rotation.set(0, 0.35, 0);
    this.katana.children[0].rotation.set(0, 0, -0.95); // blade down into the pillar at a steep angle
    // ── splinters around the cuts and the centre ──
    const m = this._m, q = this._q, s = this._s, v = this._v;
    const spots = [[0, 0, 4]];
    for (let i = 0; i < cuts.length; i += 8) spots.push([cuts[i], cuts[i + 1], 3]);
    for (let i = 0; i < this.splinters.count; i++) {
      const [sx, sz, r] = spots[i % spots.length];
      const a = rnd() * Math.PI * 2, rr = 0.6 + Math.pow(rnd(), 0.6) * r;
      q.setFromEuler(this._e.set((rnd() - 0.5) * 0.3, rnd() * Math.PI, (rnd() - 0.5) * 0.3));
      v.set(sx + Math.cos(a) * rr, 0.1, sz + Math.sin(a) * rr);
      // (none under the kimono)
      const kx = v.x - KIMONO_AT[0], kz = v.z - KIMONO_AT[1], kd = Math.hypot(kx, kz);
      if (kd < 1.6) v.set(KIMONO_AT[0] + (kx / (kd || 1)) * 1.7, 0.1, KIMONO_AT[1] + (kz / (kd || 1)) * 1.7);
      m.compose(v, q, s.set(0.03 + rnd() * 0.06, 0.02 + rnd() * 0.03, 0.15 + rnd() * 0.8));
      this.splinters.setMatrixAt(i, m);
    }
    this.splinters.instanceMatrix.needsUpdate = true;
    this.splinters.computeBoundingSphere();
    this.moon.position.set(...rec.moon);
    const topLen = 7.5 - cy, ft = [2.6, -2.2]; // the centre pillar's fallen top (see `fallen` above)
    this.slicer.setLayout(rec, [
      [0, 0, 0, 0, 2.2], // the katana pillar
      [ft[0], ft[1], ft[0] + Math.sin(2.3) * topLen, ft[1] + Math.cos(2.3) * topLen, 1.4],
      [KIMONO_AT[0], KIMONO_AT[1], KIMONO_AT[0], KIMONO_AT[1], 2.1], // the kimono
    ]);
    this.moon.scale.setScalar(MOON_HALL.sky * 0.62);
  }

  copyNear(p, out = this.copy) {
    const [Px, Py, Pz] = this.period, c = this.rec.c;
    return out.set(p.x + wrapSigned(c[0] - p.x, Px), p.y + wrapSigned(c[1] - p.y, Py), p.z + wrapSigned(c[2] - p.z, Pz));
  }

  /** Is `p` inside the hall's box (for the crimson-indigo palette)? */
  inside(p) {
    if (!this.rec) return false;
    const c = this.copyNear(p, this._v);
    const h = this.rec.size / 2 - 0.25;
    return Math.abs(p.x - c.x) < h && Math.abs(p.z - c.z) < h && p.y - c.y > -1.5 && p.y - c.y < this.rec.height;
  }

  /** The hall's centre (floor level) nearest `p`, or null — for the debug teleport. */
  centreNear(p) {
    return this.rec ? this.copyNear(p, new Vector3()) : null;
  }

  /** The Moon Breathing quake (0..1, decaying over 1.4 s) — main.js layers it on the camera. */
  get quake() {
    return this.slicer.quake;
  }

  update(dt, camera, time, hidden, player = null, audio = null) {
    if (!this.rec || hidden) {
      if (this.group.visible || this.slicer.state !== 'idle') this.slicer.reset();
      this.group.visible = false;
      return;
    }
    this.time.value = time;
    // the drifting crescents' own clock: after a Moon Breathing strike they whirl (up to 6× speed), then settle
    const ag = this.slicer.agitation;
    this.crClock = (this.crClock ?? time) + dt * (1 + 5 * ag * ag);
    this.remains.userData.smoulder.update(time); // the cloth's creeping burn, the embers' breath
    this.slicer.update(dt, time, !!player && this.inside(player), audio);
    const c = this.copyNear(camera.position);
    const d = c.distanceTo(camera.position);
    this.group.visible = d < this.rec.size * 0.6 + 130;
    if (!this.group.visible) return;
    this.group.position.copy(c);
    // the moon faces the camera; only worth drawing from in / near the hall
    this.moon.visible = d < this.rec.size;
    if (this.moon.visible) this.moon.quaternion.copy(camera.quaternion);
    this.moon.material.uniforms.uTime.value = time;
    this.slashMat.uniforms.uTime.value = time;
    // crescents: only animated when you're close enough to see them
    if (d > this.rec.size + 30) return;
    const m = this._m, q = this._q, v = this._v, s = this._s, e = this._e;
    const ct = this.crClock, swell = 1 + 0.6 * ag;
    for (let i = 0; i < this.N; i++) {
      const b = this.cr[i];
      const dash = Math.pow(Math.max(0, Math.sin(ct * 0.35 + b.dash)), 12) * 3; // erratic darts
      const tt = ct + dash;
      v.set(
        b.base.x + Math.sin(tt * b.f.x + b.ph.x) * b.amp.x + Math.sin(tt * b.f.x * 2.7 + b.ph.y) * 0.8,
        b.base.y + Math.sin(tt * b.f.y + b.ph.y) * b.amp.y,
        b.base.z + Math.cos(tt * b.f.z + b.ph.z) * b.amp.z + Math.sin(tt * b.f.z * 3.1 + b.ph.x) * 0.8,
      );
      q.setFromEuler(e.set(tt * b.spin.x + b.ph.x, tt * b.spin.y + b.ph.y, tt * b.spin.z + b.ph.z));
      m.compose(v, q, s.setScalar(b.size * swell));
      this.crescents.setMatrixAt(i, m);
    }
    this.crescents.instanceMatrix.needsUpdate = true;
  }
}

/* ───────────── severed pillars ───────────── */

/** Unit normal of a cut plane sloping by `tilt` toward heading `yaw`. */
export function planeNormal(tilt, yaw) {
  return new Vector3(Math.sin(tilt) * Math.cos(yaw), Math.cos(tilt), Math.sin(tilt) * Math.sin(yaw));
}

/**
 * The 8 corners of a square pillar section (width w at x, z) between the floor
 * (or the cut) and the cut (or height `top`). Order: bottom 4, top 4 (−−, +−, ++, −+).
 */
export function corners(x, z, w, _unused, n, cutY, top, above) {
  const hw = w / 2;
  const xz = [[-hw, -hw], [hw, -hw], [hw, hw], [-hw, hw]];
  const onCut = ([dx, dz]) => cutY - (n.x * dx + n.z * dz) / n.y;
  const bottom = xz.map(([dx, dz]) => [x + dx, above ? onCut([dx, dz]) : 0, z + dz]);
  const topC = xz.map(([dx, dz]) => [x + dx, above ? top : onCut([dx, dz]), z + dz]);
  return [...bottom, ...topC];
}

/**
 * A closed prism from 8 corners. cutTop / cut flag: which face is the clean cut
 * (it gets aCut = 1 and face uv for the crimson edge glow); kind 2 also cracks the sides.
 */
export function prism(C, cutOnTop, kind = 1) {
  // wound counter-clockwise seen from outside
  const faces = [
    [4, 7, 6, 5, cutOnTop ? kind : 0], // top
    [0, 1, 2, 3, cutOnTop ? 0 : kind], // bottom
    [1, 0, 4, 5, kind === 2 ? 3 : 0],
    [2, 1, 5, 6, 0],
    [3, 2, 6, 7, kind === 2 ? 3 : 0],
    [0, 3, 7, 4, 0],
  ];
  const pos = [], cut = [], uv = [];
  const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const [a, b, c, d, k] of faces) {
    for (const [i, u] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]]) {
      pos.push(...C[i]);
      cut.push(k === 1 || k === 2 ? 1 : k === 3 ? 2 : 0);
      uv.push(...UV[u]);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aCut', new Float32BufferAttribute(cut, 1));
  g.setAttribute('aFace', new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function severed(parts, slashes, x, z, w, H, cutH, tilt, yaw, lift, slide, topTilt) {
  const n = planeNormal(tilt, yaw);
  parts.push(prism(corners(x, z, w, 0, n, cutH, 0, false), true, 1));
  // the top half: off the cut, sliding down its slope, tipping
  const top = prism(corners(x, z, w, 0, n, cutH, H, true), false, 1);
  const down = new Vector3(-n.x, 0, -n.z).normalize(); // downhill along the cut
  const pivot = new Vector3(x, cutH, z);
  top.translate(-pivot.x, -pivot.y, -pivot.z);
  top.applyQuaternion(new Quaternion().setFromAxisAngle(new Vector3(-down.z, 0, down.x), topTilt));
  top.translate(pivot.x + n.x * lift + down.x * slide, pivot.y + n.y * lift, pivot.z + n.z * lift + down.z * slide);
  parts.push(top);
  // a slash streak hanging in the gap, in the cut's plane
  const g = new PlaneGeometry(w * 3.6, w * 1.3);
  const t = new Vector3(-n.z, 0, n.x).normalize(); // along the cut
  const b = new Vector3().crossVectors(n, t).normalize();
  const basis = new Matrix4().makeBasis(t, b, n);
  g.applyMatrix4(basis);
  g.translate(x + n.x * lift * 0.5, cutH + n.y * lift * 0.5, z + n.z * lift * 0.5);
  for (const k of Object.keys(g.attributes)) if (!['position', 'uv'].includes(k)) g.deleteAttribute(k);
  slashes.push(g);
}

function replace(mesh, geo) {
  mesh.geometry.dispose();
  mesh.geometry = geo;
}

export function ruinMaterial() {
  return new ShaderMaterial({
    uniforms: { ...castleUniforms, uMinSize: { value: 0 }, uGlowK: { value: 1 }, uDissolve: { value: 0 }, uShimmer: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aCut;
      attribute vec2 aFace;
      varying float vCut;
      varying vec2 vFace;
      varying vec3 vWorld;
      varying vec3 vN;
      varying vec3 vLocal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vLocal = position;
        vN = normalize(mat3(modelMatrix) * normal);
        vCut = aCut;
        vFace = aFace;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform float uGlowK;   // cut-glow strength (1 = as it was; 0 hides a pre-cut seam)
      uniform float uDissolve; // 0 solid … 1 gone (a fallen half fading away)
      uniform float uShimmer;  // pale-crimson moonlight rippling over a re-forming pillar
      varying float vCut;
      varying vec2 vFace;
      varying vec3 vWorld;
      varying vec3 vN;
      varying vec3 vLocal;
      void main() {
        float dn = hash13(floor(vLocal * 9.0));
        if (uDissolve > 0.0 && dn < uDissolve) discard;
        vec3 n = normalize(vN);
        // dark wood, grain running up the pillar
        float grain = 0.85 + 0.15 * sin(vLocal.x * 40.0 + sin(vLocal.y * 3.0) * 2.0) * sin(vLocal.z * 37.0 + vLocal.y * 0.5);
        vec3 albedo = vec3(0.13, 0.065, 0.045) * grain;
        vec3 col = albedo * castleLight(vWorld, n, ambientField(vWorld));
        if (vCut > 0.5 && vCut < 1.5) {
          // the clean cut: pale bare wood inside, blood-crimson burning along its edges
          float e = min(min(vFace.x, 1.0 - vFace.x), min(vFace.y, 1.0 - vFace.y));
          col = mix(albedo * castleLight(vWorld, n, ambientField(vWorld)), vec3(0.32, 0.2, 0.14) * castleLight(vWorld, n, 0.5), min(uGlowK, 1.0));
          col += vec3(2.4, 0.12, 0.16) * (exp(-e * 12.0) * 1.6 + 0.22) * (0.85 + 0.15 * sin(uTime * 3.0 + vWorld.y)) * uGlowK;
        } else if (vCut > 1.5) {
          // the fractured centre: cracks glowing through the sides
          float crack = abs(vFace.x - 0.5 - 0.22 * sin(vFace.y * 9.0) - 0.08 * sin(vFace.y * 31.0));
          col += vec3(1.8, 0.08, 0.1) * smoothstep(0.03, 0.0, crack) * (0.7 + 0.3 * sin(uTime * 2.0));
        }
        // a fading half burns away at its dissolving edge
        if (uDissolve > 0.0) col += vec3(1.6, 0.1, 0.25) * smoothstep(uDissolve + 0.08, uDissolve, dn);
        if (uShimmer > 0.0) col += vec3(1.0, 0.5, 0.58) * uShimmer * (0.2 + 0.8 * (0.5 + 0.5 * sin(vLocal.y * 4.0 - uTime * 7.0))) * 0.25;
        gl_FragColor = vec4(applyFog(col, vWorld, uFogDensity), 1.0);
      }`,
  });
}

function slashMaterial() {
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float along = vUv.x, across = abs(vUv.y - 0.5);
        float line = exp(-across * 70.0) + exp(-across * 14.0) * 0.25;
        float ends = smoothstep(0.0, 0.25, along) * smoothstep(1.0, 0.7, along);
        float flick = 0.8 + 0.2 * sin(uTime * 5.0 + along * 12.0);
        gl_FragColor = vec4(vec3(2.0, 0.1, 0.16) * line * ends * flick * 0.6, 1.0);
      }`,
  });
}

/* ───────────── crescents, the moon ───────────── */

/** A razor crescent: outer unit circle minus an offset circle, sharp tips. */
export function crescentGeometry() {
  const d = 0.42, r2 = 0.8;
  const tx = (1 - r2 * r2 + d * d) / (2 * d), ty = Math.sqrt(1 - tx * tx);
  const t0 = Math.atan2(ty, tx), i0 = Math.atan2(ty, tx - d);
  const shape = new Shape();
  const steps = 28;
  for (let k = 0; k <= steps; k++) {
    const a = t0 + ((Math.PI * 2 - 2 * t0) * k) / steps;
    if (k === 0) shape.moveTo(Math.cos(a), Math.sin(a));
    else shape.lineTo(Math.cos(a), Math.sin(a));
  }
  for (let k = 1; k < steps; k++) {
    const a = Math.PI * 2 - i0 - ((Math.PI * 2 - 2 * i0) * k) / steps;
    shape.lineTo(d + Math.cos(a) * r2, Math.sin(a) * r2);
  }
  shape.closePath();
  return new ShapeGeometry(shape);
}

function moonMaterial() {
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: `varying vec2 vP; void main() { vP = position.xy * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vP;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float r = length(vP) / 0.48;
        vec3 col = vec3(0.0);
        if (r < 1.0) {
          float maria = vn(vP * 6.0) * 0.6 + vn(vP * 14.0) * 0.3;
          float limb = sqrt(1.0 - r * r);
          col = vec3(1.0, 0.56, 0.5) * (0.65 + 0.35 * limb) * (1.0 - smoothstep(0.45, 0.8, maria) * 0.35) * 1.35;
          col *= smoothstep(1.0, 0.97, r);
        }
        col += vec3(0.9, 0.2, 0.18) * exp(-max(r - 1.0, 0.0) * 5.0) * 0.35 * step(0.98, r); // a blood-red halo
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

/* ───────────── the cursed katana ───────────── */

function katana() {
  const g = new Group();
  g.name = 'kokushibo-katana';
  const tilt = new Group(); // rotated so the blade runs down into the pillar
  g.add(tilt);
  const metal = new MeshStandardMaterial({ color: new Color(0.28, 0.03, 0.04), metalness: 0.85, roughness: 0.28, emissive: new Color(0.2, 0.0, 0.015) });
  const bladeG = new BoxGeometry(0.04, 1.55, 0.012, 1, 8, 1);
  const p = bladeG.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = (y + 0.775) / 1.55; // 0 hilt … 1 tip
    p.setX(i, p.getX(i) * (1 - Math.pow(t, 6) * 0.9) + Math.pow(t, 2) * 0.05); // taper and a slight curve
  }
  bladeG.computeVertexNormals();
  const blade = new Mesh(bladeG, metal);
  blade.position.y = -0.78; // hilt at the origin, blade pointing down (into the pillar)
  tilt.add(blade);
  const edge = new Mesh(new BoxGeometry(0.006, 1.4, 0.014), new MeshBasicMaterial({ color: new Color(2.2, 0.15, 0.2) }));
  edge.position.set(-0.02, -0.75, 0);
  tilt.add(edge);
  // the eyes along the blade
  const eye = new MeshBasicMaterial({ color: new Color(3.2, 2.5, 0.35) });
  const pupil = new MeshBasicMaterial({ color: 0x080000 });
  for (let i = 0; i < 6; i++) {
    for (const side of [-1, 1]) {
      const e = new Mesh(new SphereGeometry(0.011, 8, 6), eye);
      e.scale.set(1.4, 0.8, 0.6);
      e.position.set(0.004, -0.12 - i * 0.12, side * 0.007);
      tilt.add(e);
      const pp = new Mesh(new BoxGeometry(0.004, 0.014, 0.002), pupil);
      pp.position.set(0.004, -0.12 - i * 0.12, side * 0.0115);
      tilt.add(pp);
    }
  }
  // guard (six-sided, dark), crimson-wrapped hilt, pommel
  const guard = new Mesh(new CylinderGeometry(0.075, 0.075, 0.014, 6), new MeshStandardMaterial({ color: 0x140808, metalness: 0.7, roughness: 0.4 }));
  guard.position.y = 0.01;
  tilt.add(guard);
  const hilt = new Mesh(new CylinderGeometry(0.019, 0.021, 0.32, 10), new MeshStandardMaterial({ color: new Color(0.35, 0.02, 0.03), roughness: 0.7, emissive: new Color(0.06, 0, 0) }));
  hilt.position.y = 0.18;
  tilt.add(hilt);
  const eyeH = new Mesh(new SphereGeometry(0.014, 8, 6), eye);
  eyeH.position.set(0.02, 0.18, 0);
  tilt.add(eyeH);
  const pommel = new Mesh(new CylinderGeometry(0.022, 0.022, 0.03, 10), guard.material);
  pommel.position.y = 0.355;
  tilt.add(pommel);
  return g;
}
