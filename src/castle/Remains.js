import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  SRGBColorSpace,
} from 'three';
import { mulberry32 } from '../utils/math.js';

/*
 * The shared disintegration motif for the Upper Moons' aftermath (Kokushibo's
 * hall, Doma's hall, Akaza's arena): what each demon left behind when he crumbled.
 *
 *  • Cloth: crumpled sheets with a procedural canvas pattern whose ALPHA channel is a
 *    burn field (0 at the ragged, noisy edge … 1 deep inside). The material eats the
 *    cloth away below a burn front that slowly creeps in and out, charring and
 *    smouldering along the line in the demon's own ember colour, with a subtle rim.
 *  • Props (flute, fans, prayer beads): the same idea in 3-D — a noise dissolve
 *    that slowly comes and goes, embers burning along its edge.
 *  • Ash and embers: GPU points drifting up off the remains (no CPU per frame).
 *
 * One Smoulder clock per scene drives every uniform; materials, textures and
 * geometries are built once and shared across copies (Doma has one per hall).
 */

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

/** Smooth fractal value noise in [0, 1] (seeded). */
export function makeNoise(seed) {
  const rnd = mulberry32(seed);
  const N = 64;
  const g = Float32Array.from({ length: N * N }, () => rnd());
  const at = (i, j) => g[(((j % N) + N) % N) * N + (((i % N) + N) % N)];
  const vn = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return (at(i, j) * (1 - sx) + at(i + 1, j) * sx) * (1 - sy) + (at(i, j + 1) * (1 - sx) + at(i + 1, j + 1) * sx) * sy;
  };
  return (x, y) => vn(x, y) * 0.55 + vn(x * 2.1, y * 2.1) * 0.3 + vn(x * 4.3, y * 4.3) * 0.15;
}

/**
 * A cloth texture: `pattern(ctx, S)` paints the fabric; the alpha channel becomes the
 * burn field (ragged, noisy toward the edges) and the colour chars toward it.
 */
export function clothTexture(seed, pattern) {
  const S = 512;
  const [c, x] = canvas(S, S);
  pattern(x, S);
  const img = x.getImageData(0, 0, S, S);
  const d = img.data;
  const noise = makeNoise(seed);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const u = i / S, v = j / S;
      const edge = Math.min(u, v, 1 - u, 1 - v);
      const burn = Math.max(0, Math.min(1, edge * 2.4 + (noise(u * 7, v * 7) - 0.5) * 0.45 + (noise(u * 23, v * 23) - 0.5) * 0.08));
      const o = (j * S + i) * 4;
      const char = 1 - Math.min(1, burn / 0.32); // charred toward the burn
      d[o] *= 1 - char * 0.85;
      d[o + 1] *= 1 - char * 0.88;
      d[o + 2] *= 1 - char * 0.82;
      d[o + 3] = Math.round(burn * 255);
    }
  x.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.premultiplyAlpha = false;
  t.anisotropy = 4;
  return t;
}

/** A sheet of cloth crumpled on the floor: folds, a little bunched in the middle, edges lying flat. */
export function crumpled(w, d, seg, amp, seed) {
  const g = new PlaneGeometry(w, d, seg, Math.round((seg * d) / w)).rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  const noise = makeNoise(seed);
  const rnd = mulberry32(seed + 7);
  const folds = Array.from({ length: 5 }, () => ({ a: rnd() * Math.PI, f: 2 + rnd() * 5, ph: rnd() * 6 }));
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i), Z = p.getZ(i), u = uv.getX(i), v = uv.getY(i);
    const edge = Math.min(1, Math.min(u, v, 1 - u, 1 - v) * 5);
    let y = 0;
    for (const f of folds) {
      const s = (X * Math.cos(f.a) + Z * Math.sin(f.a)) * f.f + f.ph;
      y += Math.pow(Math.abs(Math.sin(s)), 3) * 0.35;
    }
    y += noise(u * 6, v * 6) * 0.6;
    y += Math.exp(-((X * X) / (w * w) + (Z * Z) / (d * d)) * 6) * 0.5;
    p.setY(i, 0.01 + y * amp * edge);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * The clock for one scene's remains: `burn` is the creeping burn front (0..1 of the
 * cloth's burn field), `dissolve` the props' slow come-and-go, `pulse` the embers' breath.
 */
export class Smoulder {
  constructor({ burn = [0.1, 0.24], speed = 0.11 } = {}) {
    this.range = burn;
    this.speed = speed;
    this.u = { uTime: { value: 0 }, uBurn: { value: burn[0] }, uPulse: { value: 1 } };
  }
  update(time) {
    const u = this.u;
    u.uTime.value = time;
    const k = 0.5 + 0.5 * Math.sin(time * this.speed * Math.PI * 2 - 1.2);
    u.uBurn.value = this.range[0] + (this.range[1] - this.range[0]) * k * k;
    u.uPulse.value = 0.75 + 0.25 * Math.sin(time * 1.7) * Math.sin(time * 0.63 + 1.0);
  }
}

/**
 * Cloth material: eaten away below the burn front, charring and smouldering along
 * it in `ember`, a soft `rim` light on its folds. Shares the Smoulder's uniforms.
 */
export function clothMaterial(map, smoulder, { ember = new Color(0.9, 0.32, 1.0), rim = new Color(0.25, 0.22, 0.3), brightness = 2.1, self = 0 } = {}) {
  const m = new MeshStandardMaterial({ map, color: new Color(brightness, brightness, brightness), roughness: 0.95, side: DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, smoulder.u, { uEmber: { value: ember }, uRim: { value: rim }, uSelf: { value: self } });
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBurn, uPulse, uTime, uSelf;\nuniform vec3 uEmber, uRim;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float burnField = diffuseColor.a;
        if (burnField < uBurn) discard;
        float emberK = smoothstep(uBurn + 0.07, uBurn, burnField);
        diffuseColor.rgb *= 1.0 - smoothstep(uBurn + 0.16, uBurn, burnField) * 0.85; // charred toward the front
        diffuseColor.a = 1.0;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float flick = 0.6 + 0.4 * sin(uTime * 9.0 + burnField * 140.0) * sin(uTime * 3.7 + burnField * 61.0);
        totalEmissiveRadiance += uEmber * emberK * flick * uPulse * 2.4;
        totalEmissiveRadiance += diffuseColor.rgb * uSelf; // keeps its own colour in a cold-lit room
        totalEmissiveRadiance += uRim * pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.0);`,
      );
  };
  return m;
}

/**
 * Prop disintegration (patches the material in place): a 3-D noise dissolve that
 * slowly breathes between `range`, embers along the edge, an optional rim light.
 */
export function ashenProp(material, smoulder, { range = [0, 0], ember = new Color(1.0, 0.45, 0.2), rim = null, scale = 18 } = {}) {
  const prev = material.onBeforeCompile;
  const u = { uRange: { value: range }, uAshEmber: { value: ember }, uAshRim: { value: rim ?? new Color(0, 0, 0) } };
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    Object.assign(sh.uniforms, { uTime: smoulder.u.uTime, uRange: { value: new Float32Array(range) } }, { uAshEmber: u.uAshEmber, uAshRim: u.uAshRim });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAshPos;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vAshPos = (instanceMatrix * vec4(position, 1.0)).xyz * ${scale.toFixed(1)};
        #else
          vAshPos = position * ${scale.toFixed(1)};
        #endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vAshPos;
        uniform float uTime;
        uniform float uRange[2];
        uniform vec3 uAshEmber, uAshRim;
        float ashHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        float ashNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(ashHash(i), ashHash(i + vec3(1,0,0)), f.x), mix(ashHash(i + vec3(0,1,0)), ashHash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(ashHash(i + vec3(0,0,1)), ashHash(i + vec3(1,0,1)), f.x), mix(ashHash(i + vec3(0,1,1)), ashHash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float ashN = ashNoise(vAshPos) * 0.7 + ashNoise(vAshPos * 2.7) * 0.3;
        float ashD = mix(uRange[0], uRange[1], 0.5 + 0.5 * sin(uTime * 0.55 + vAshPos.x * 0.02));
        if (ashN < ashD) discard;
        float ashEdge = ashD > 0.001 ? smoothstep(ashD + 0.07, ashD, ashN) : 0.0;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += uAshEmber * ashEdge * 3.0;
        totalEmissiveRadiance += uAshRim * pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.5);`,
      );
  };
  material.customProgramCacheKey = () => `ashen-${scale}-${range.join(',')}`;
  material.needsUpdate = true;
  return material;
}

/**
 * Ash and embers rising off the remains: points spawned on an elliptical ring (rx, rz)
 * round the pile, drifting up and swaying; `emberFrac` of them glow in `ember`
 * (flickering), a few in `glint` (e.g. Doma's icy sparkles), the rest are pale ash.
 */
export function ashMotes(smoulder, { count = 130, rx = 1.2, rz = 0.9, ember = new Color(0.95, 0.35, 1.6), emberFrac = 0.42, glint = null, glintFrac = 0, ash = new Color(0.32, 0.3, 0.34), rise = 1, seed = 4040 } = {}) {
  const rnd = mulberry32(seed);
  const pos = new Float32Array(count * 3), s = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2, r = 0.45 + rnd() * 0.6;
    pos.set([Math.cos(a) * r * rx, 0.05, Math.sin(a) * r * rz], i * 3);
    const t = rnd();
    s.set([rnd(), rnd(), rnd(), t < emberFrac ? 1 : t < emberFrac + glintFrac ? 2 : 0], i * 4);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new Float32BufferAttribute(s, 4));
  const p = new Points(
    g,
    new ShaderMaterial({
      uniforms: { uTime: smoulder.u.uTime, uEmber: { value: ember }, uGlint: { value: glint ?? ember }, uAsh: { value: ash }, uRise: { value: rise } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uTime, uRise;
        attribute vec4 aSeed;
        varying float vA;
        varying float vKind;
        void main() {
          float life = 3.5 + aSeed.x * 3.0;
          float t = mod(uTime + aSeed.y * life, life);
          float k = t / life;
          vec3 p = position;
          p.y += t * (0.18 + aSeed.z * 0.2) * uRise;
          p.x += sin(t * 1.3 + aSeed.x * 20.0) * 0.12 * k;
          p.z += cos(t * 1.1 + aSeed.y * 17.0) * 0.12 * k;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((1.2 + aSeed.z * 1.6) * 26.0 / max(-mv.z, 0.4), 1.5, 9.0);
          float flick = aSeed.w > 0.5 ? 0.55 + 0.45 * sin(uTime * (6.0 + aSeed.x * 9.0) + aSeed.z * 30.0) : 1.0;
          vA = smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.55, 1.0, k)) * flick;
          vKind = aSeed.w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uEmber, uGlint, uAsh;
        varying float vA;
        varying float vKind;
        void main() {
          float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
          vec3 col = vKind > 1.5 ? uGlint : vKind > 0.5 ? uEmber : uAsh;
          gl_FragColor = vec4(col * a * vA, 1.0);
        }`,
    }),
  );
  p.frustumCulled = false;
  return p;
}

/** A layer of burning cloth: shared geometry + material, placed (x, y, z, yaw) in `parent`. */
export function clothLayer(parent, geo, mat, x, y, z, ry) {
  const m = new Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  parent.add(m);
  return m;
}

/** A soft pale pool of light on the floor round a remnant (draws the eye to it). */
export function paleHalo(time, x, y, z, { r = 0.75, color = [0.75, 0.78, 1.0], strength = 0.28 } = {}) {
  const halo = new Mesh(
    new CircleGeometry(r, 32).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: time, uR: { value: r }, uC: { value: new Color(...color).multiplyScalar(strength) } },
      vertexShader: `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uR;
        uniform vec3 uC;
        varying vec2 vP;
        void main() {
          float r = length(vP) / uR;
          float a = pow(max(0.0, 1.0 - r), 2.2) * (0.85 + 0.15 * sin(uTime * 1.4));
          gl_FragColor = vec4(uC * a, 1.0);
        }`,
    }),
  );
  halo.position.set(x, y, z);
  return halo;
}
