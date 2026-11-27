import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  Quaternion,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  UniformsLib,
  UniformsUtils,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../utils/math.js';

/*
 * The lush half of Koyuki's memory: the sakura grove (tapered multi-branched
 * trunks, feathery alpha-carded blossom canopies swaying in the wind), tall
 * grass, fireflies, stone tōrō lanterns, curved tiled roofs, kumiko shoji and
 * cobblestone textures, and the hanabi display. Everything is instanced and
 * animated in shaders; canvas textures are drawn once at start-up.
 */

const Y = new Vector3(0, 1, 0);

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, { repeat = false, srgb = true } = {}) {
  const t = new CanvasTexture(c);
  if (srgb) t.colorSpace = SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
const clean = (g) => {
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  return g.index ? g.toNonIndexed() : g;
};

/* ───────────── the sakura grove ───────────── */

/**
 * Trees placed around the yard's edge and behind the buildings (avoiding the
 * paths, buildings, well and the statue's clearing). Returns { trunks, cards,
 * tops, colliders } — trunks one merged mesh, blossoms one InstancedMesh of
 * alpha-tested cluster cards that sway in the shader.
 */
export function buildGrove({ fixed, avoid, count, low, time, fog }) {
  const rnd = mulberry32(1903);
  const trees = [...fixed];
  // two passes: a looser ring first, then fill the gaps (a dense, enclosing grove)
  for (const [gap, tries0] of [[3.6, 2500], [2.6, 4000]]) {
    for (let tries = 0; tries < tries0 && trees.length < count; tries++) {
      const a = rnd() * Math.PI * 2, r = 13.5 + rnd() * 10;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (avoid(x, z)) continue;
      if (trees.some(([tx, tz, ts]) => Math.hypot(tx - x, tz - z) < gap + ts * 0.9)) continue;
      trees.push([x, z, 0.8 + rnd() * 0.55]);
    }
  }
  const wood = [], tufts = [], colliders = [], tops = [];
  for (const [x, z, s] of trees) {
    const lean = new Vector3((rnd() - 0.5) * 0.35, 1, (rnd() - 0.5) * 0.35).normalize();
    const H = (2.4 + rnd() * 0.9) * s;
    const base = new Vector3(x, 0, z);
    const top = base.clone().addScaledVector(lean, H);
    wood.push(limb(base, base.clone().addScaledVector(lean, H * 0.55), 0.34 * s, 0.27 * s, rnd));
    wood.push(limb(base.clone().addScaledVector(lean, H * 0.55), top, 0.27 * s, 0.2 * s, rnd));
    // root flare
    wood.push(clean(new CylinderGeometry(0.3 * s, 0.55 * s, 0.4 * s, 7).translate(x, 0.2 * s, z)));
    const limbs = 3 + Math.floor(rnd() * 2);
    for (let i = 0; i < limbs; i++) {
      const a = (i / limbs) * Math.PI * 2 + rnd() * 0.8;
      const out = new Vector3(Math.cos(a), 0.65 + rnd() * 0.6, Math.sin(a)).normalize();
      const L1 = (1.7 + rnd() * 1.1) * s;
      const mid = top.clone().addScaledVector(out, L1);
      wood.push(limb(top, mid, 0.17 * s, 0.11 * s, rnd));
      const subs = 3 + Math.floor(rnd() * 2);
      for (let k = 0; k < subs; k++) {
        const b = a + (rnd() - 0.5) * 1.6;
        const dir = new Vector3(Math.cos(b), 0.35 + rnd() * 0.7, Math.sin(b)).normalize();
        const L2 = (0.9 + rnd() * 0.9) * s;
        const tip = mid.clone().addScaledVector(dir, L2);
        wood.push(limb(mid, tip, 0.1 * s, 0.045 * s, rnd));
        tufts.push([tip, (1.0 + rnd() * 0.5) * s]);
      }
      tufts.push([mid.clone().addScaledVector(out, 0.2 * s).add(new Vector3(0, 0.35 * s, 0)), (1.2 + rnd() * 0.4) * s]);
      tufts.push([top.clone().lerp(mid, 0.5).add(new Vector3(0, 0.45 * s, 0)), (1.0 + rnd() * 0.3) * s]); // fill along the limb
    }
    tufts.push([top.clone().add(new Vector3(0, 0.9 * s, 0)), 1.6 * s]);
    tufts.push([top.clone().add(new Vector3(0, 1.8 * s, 0)), 1.3 * s]); // a crown on top
    colliders.push([x, 1.5, z, 0.32 * s, 1.5, 0.32 * s]);
    tops.push([top.x, top.y + 1.0 * s, top.z, 3.2 * s]);
  }
  const trunks = new Mesh(mergeGeometries(wood), new MeshStandardMaterial({ map: barkTexture(), color: new Color(0.55, 0.42, 0.4), roughness: 0.95 }));

  // Blossom clusters: camera-facing cards packed through each tuft's volume (never
  // seen edge-on, so no flat sheets), each knowing its tuft's centre and radius so the
  // shader can light the tuft like a ball — moonlit on top, shadowed deep inside.
  const per = low ? 22 : 40;
  const n = tufts.length * per;
  const m = new Matrix4(), q = new Quaternion(), sc = new Vector3(), p = new Vector3();
  const geo = new PlaneGeometry(1, 1);
  const cards = new InstancedMesh(geo, blossomMaterial(time), n);
  const col = new Float32Array(n * 3), tuft = new Float32Array(n * 4);
  let i = 0;
  for (const [c, r0] of tufts) {
    const r = r0 * 1.1;
    for (let k = 0; k < per; k++) {
      // a lumpy, slightly flattened ball, fuller toward its surface (that's where the flowers are)
      const u = rnd() * Math.PI * 2, v = Math.acos(1 - rnd() * 1.85), rr = Math.pow(rnd(), 0.35) * r;
      const lump = 0.82 + 0.3 * Math.sin(u * 3 + v * 2 + c.x);
      p.set(c.x + Math.sin(v) * Math.cos(u) * rr * 1.2 * lump, c.y + Math.cos(v) * rr * 0.72 - 0.1 * r, c.z + Math.sin(v) * Math.sin(u) * rr * 1.2 * lump);
      const size = (0.55 + rnd() * 0.5) * r * 0.7;
      m.compose(p, q.identity(), sc.set(size, size * (0.85 + rnd() * 0.3), 1));
      cards.setMatrixAt(i, m);
      // somei-yoshino pale blush through deeper pink (a few nearly white)
      const tint = rnd();
      const cc = tint < 0.35 ? [1.0, 0.78, 0.86] : tint < 0.8 ? [1.0, 0.86, 0.9] : [1.0, 0.95, 0.96];
      const sh = 0.9 + rnd() * 0.2;
      col.set([cc[0] * sh, cc[1] * sh, cc[2] * sh], i * 3);
      tuft.set([c.x, c.y, c.z, r], i * 4);
      i++;
    }
  }
  geo.setAttribute('aTint', new InstancedBufferAttribute(col, 3));
  geo.setAttribute('aTuft', new InstancedBufferAttribute(tuft, 4));
  cards.computeBoundingSphere();
  return { trunks, cards, colliders, tops, trees };
}

/** A gently bent, tapered branch from a to b. */
function limb(a, b, r0, r1, rnd) {
  const d = b.clone().sub(a);
  const L = d.length();
  const g = new CylinderGeometry(r1, r0, L, 7, 3);
  const pos = g.attributes.position;
  const bend = (rnd() - 0.5) * 0.18 * L;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / L + 0.5;
    pos.setX(i, pos.getX(i) + Math.sin(t * Math.PI) * bend);
  }
  g.computeVertexNormals();
  g.applyQuaternion(new Quaternion().setFromUnitVectors(Y, d.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return clean(g);
}

function blossomMaterial(time) {
  const mat = new ShaderMaterial({
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uMap: { value: blossomTexture() }, uFlash: { value: new Color() }, uMoonDir: { value: new Vector3(0.55, 0.42, -0.72).normalize() } }]),
    side: DoubleSide,
    fog: true,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform float uTime;
      uniform vec3 uMoonDir;
      attribute vec3 aTint;
      attribute vec4 aTuft; // tuft centre, radius
      varying vec2 vUv;
      varying vec3 vTint;
      varying float vLight;
      varying float vAO;
      void main() {
        vUv = uv;
        vTint = aTint;
        vec3 c = instanceMatrix[3].xyz;
        vec2 size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
        // wind: whole tufts sway together, the outside more than the inside
        float ph = dot(aTuft.xyz, vec3(0.31, 0.17, 0.27));
        float gust = 0.6 + 0.4 * sin(uTime * 0.37 + aTuft.x * 0.05);
        vec3 off = c - aTuft.xyz;
        float outer = clamp(length(off) / aTuft.w, 0.0, 1.0);
        vec3 wc = (modelMatrix * vec4(c, 1.0)).xyz;
        wc.x += sin(uTime * 1.1 + ph) * 0.09 * gust * (0.4 + outer);
        wc.z += cos(uTime * 0.9 + ph * 1.3) * 0.07 * gust * (0.4 + outer);
        wc.y += sin(uTime * 1.7 + ph * 2.0 + outer * 3.0) * 0.03;
        // camera-facing, each card turned its own way
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float ang = fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 6.2832;
        vec2 q = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * (position.xy * size);
        vec3 wp = wc + right * q.x + up * q.y;
        // light the tuft like a ball: moonlit and sky-lit on top and on the moon side,
        // darker underneath, and in shadow deep inside (ambient occlusion)
        vec3 nrm = normalize(off + vec3(0.0, 0.25 * aTuft.w, 0.0) + 1e-4);
        float moon = max(dot(nrm, uMoonDir), 0.0);
        float sky = 0.5 + 0.5 * nrm.y;
        vLight = 0.32 + 0.42 * moon + 0.36 * sky;
        vAO = mix(0.42, 1.0, smoothstep(0.15, 0.95, outer));
        vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uMap;
      uniform vec3 uFlash;
      varying vec2 vUv;
      varying vec3 vTint;
      varying float vLight;
      varying float vAO;
      void main() {
        vec4 t = texture2D(uMap, vUv);
        if (t.a < 0.38) discard;
        float l = vLight * vAO;
        vec3 col = t.rgb * vTint * l * 0.68;
        col += vec3(0.1, 0.035, 0.06) * vAO;          // the faint glow sakura have at night
        col += t.rgb * uFlash * 0.16 * vAO;            // fireworks light the blossoms
        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
      }`,
  });
  mat.uniforms.uTime = time; // the memory's shared clock
  return mat;
}

/**
 * A hand-painted sakura cluster (alpha): five notched petals per flower, each
 * shaded from a pale base to a blush edge, a rosy centre with stamens, flowers
 * overlapping at different sizes, a few buds and tiny new leaves, and a ragged
 * outline so cards never read as squares.
 */
function blossomTexture() {
  const S = 512;
  const [c, x] = canvas(S, S);
  const rnd = mulberry32(31);
  x.clearRect(0, 0, S, S);
  const flower = (cx, cy, r, base, edge) => {
    const rot = rnd() * Math.PI;
    for (let p = 0; p < 5; p++) {
      const a = rot + (p / 5) * Math.PI * 2 + (rnd() - 0.5) * 0.2;
      x.save();
      x.translate(cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5);
      x.rotate(a + Math.PI / 2);
      const g = x.createRadialGradient(0, r * 0.35, 0, 0, 0, r * 0.62);
      g.addColorStop(0, base);
      g.addColorStop(1, edge);
      x.fillStyle = g;
      x.beginPath();
      x.ellipse(0, 0, r * 0.4, r * 0.58, 0, 0, Math.PI * 2);
      x.fill();
      x.globalCompositeOperation = 'destination-out'; // the notch at each petal's tip
      x.beginPath();
      x.moveTo(-r * 0.09, -r * 0.62);
      x.lineTo(0, -r * 0.44);
      x.lineTo(r * 0.09, -r * 0.62);
      x.fill();
      x.globalCompositeOperation = 'source-over';
      x.restore();
    }
    const cg = x.createRadialGradient(cx, cy, 0, cx, cy, r * 0.3);
    cg.addColorStop(0, 'rgb(200,60,100)');
    cg.addColorStop(1, 'rgba(230,120,150,0)');
    x.fillStyle = cg;
    x.beginPath();
    x.arc(cx, cy, r * 0.3, 0, Math.PI * 2);
    x.fill();
    for (let s = 0; s < 9; s++) {
      const a = rnd() * Math.PI * 2, d = r * (0.12 + rnd() * 0.16);
      x.fillStyle = rnd() < 0.6 ? 'rgb(240,200,120)' : 'rgb(190,90,110)';
      x.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2, 2);
    }
  };
  // shadowed flowers first (the inside of the cluster), then lit ones on top
  for (const [nf, dark] of [[70, true], [150, false]]) {
    for (let i = 0; i < nf; i++) {
      const a = rnd() * Math.PI * 2, rr = Math.pow(rnd(), 0.65) * S * 0.42;
      const cx = S / 2 + Math.cos(a) * rr, cy = S / 2 + Math.sin(a) * rr * 0.92;
      const t = rnd();
      const base = dark ? 'rgb(205,150,170)' : t < 0.5 ? 'rgb(255,246,248)' : 'rgb(255,236,242)';
      const edge = dark ? 'rgb(190,120,150)' : t < 0.5 ? 'rgb(250,190,212)' : 'rgb(246,170,198)';
      flower(cx, cy, 14 + rnd() * 16, base, edge);
    }
  }
  for (let i = 0; i < 50; i++) {
    // buds, calyxes and a few tiny new leaves
    const a = rnd() * Math.PI * 2, rr = rnd() * S * 0.44;
    const pick = rnd();
    x.fillStyle = pick < 0.5 ? 'rgb(225,110,150)' : pick < 0.8 ? 'rgb(140,60,60)' : 'rgb(120,150,90)';
    x.beginPath();
    x.ellipse(S / 2 + Math.cos(a) * rr, S / 2 + Math.sin(a) * rr, 4 + rnd() * 5, 3 + rnd() * 3, rnd() * 3, 0, Math.PI * 2);
    x.fill();
  }
  const t = tex(c);
  t.premultiplyAlpha = false;
  return t;
}

function barkTexture() {
  const [c, x] = canvas(128, 256);
  const rnd = mulberry32(7);
  x.fillStyle = '#2a1a16';
  x.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 260; i++) {
    // horizontal lenticels — cherry bark's signature bands
    const y = rnd() * 256, w = 6 + rnd() * 24;
    x.fillStyle = `rgba(${70 + rnd() * 40 | 0},${48 + rnd() * 25 | 0},${40 + rnd() * 20 | 0},${0.3 + rnd() * 0.4})`;
    x.fillRect(rnd() * 128, y, w, 1 + rnd() * 2);
  }
  for (let i = 0; i < 40; i++) {
    x.fillStyle = 'rgba(10,6,5,0.5)';
    x.fillRect(rnd() * 128, rnd() * 256, 1 + rnd() * 2, 20 + rnd() * 50);
  }
  return tex(c, { repeat: true });
}

/* ───────────── grass, fireflies ───────────── */

/** Tall grass tufts (crossed alpha cards) along the fence, the tree bases and the yard's edge; they sway. */
export function buildGrass(spots, time, fog) {
  const n = spots.length;
  const g1 = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const g2 = g1.clone().rotateY(Math.PI / 2);
  const geo = mergeGeometries([g1, g2]);
  const mat = new ShaderMaterial({
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uMap: { value: grassTexture() } }]),
    side: DoubleSide,
    fog: true,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 c = instanceMatrix[3].xyz;
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        float bend = position.y * position.y;
        wp.x += sin(uTime * 1.4 + c.x * 0.7 + c.z * 0.3) * 0.12 * bend;
        wp.z += cos(uTime * 1.1 + c.z * 0.6) * 0.08 * bend;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uMap;
      varying vec2 vUv;
      void main() {
        vec4 t = texture2D(uMap, vUv);
        if (t.a < 0.5) discard;
        gl_FragColor = vec4(t.rgb * (0.35 + 0.45 * vUv.y), 1.0);
        #include <fog_fragment>
      }`,
  });
  mat.uniforms.uTime = time;
  const grass = new InstancedMesh(geo, mat, n);
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3();
  const rnd = mulberry32(88);
  spots.forEach(([x, z, h], i) => {
    q.setFromAxisAngle(Y, rnd() * Math.PI);
    m.compose(p.set(x, 0, z), q, s.set(0.6 + rnd() * 0.5, h, 0.6 + rnd() * 0.5));
    grass.setMatrixAt(i, m);
  });
  grass.computeBoundingSphere();
  return grass;
}

function grassTexture() {
  const [c, x] = canvas(128, 128);
  const rnd = mulberry32(5);
  x.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 70; i++) {
    const bx = 10 + rnd() * 108, h = 50 + rnd() * 75, lean = (rnd() - 0.5) * 40;
    const g = 70 + rnd() * 60;
    x.strokeStyle = `rgb(${g * 0.45 | 0},${g | 0},${g * 0.55 | 0})`;
    x.lineWidth = 1.5 + rnd() * 2;
    x.beginPath();
    x.moveTo(bx, 128);
    x.quadraticCurveTo(bx + lean * 0.3, 128 - h * 0.6, bx + lean, 128 - h);
    x.stroke();
  }
  return tex(c);
}

/** Warm golden fireflies drifting around the trees, grass, well and the memory; each pulses on its own beat. */
export function buildFireflies(spots, time, pixelRatio) {
  const n = spots.length;
  const pos = new Float32Array(n * 3), seed = new Float32Array(n * 4);
  const rnd = mulberry32(2718);
  spots.forEach(([x, y, z], i) => {
    pos.set([x, y, z], i * 3);
    seed.set([rnd(), rnd(), rnd(), 0.6 + rnd() * 0.9], i * 4);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new Float32BufferAttribute(seed, 4));
  const pts = new Points(
    g,
    new ShaderMaterial({
      uniforms: { uTime: time, uPixelRatio: pixelRatio },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uTime, uPixelRatio;
        attribute vec4 aSeed;
        varying float vA;
        void main() {
          float t = uTime * (0.25 + aSeed.x * 0.25);
          vec3 p = position;
          // organic wander: a few incommensurate loops
          p.x += sin(t * 1.3 + aSeed.y * 40.0) * 1.1 + sin(t * 3.1 + aSeed.z * 20.0) * 0.25;
          p.z += cos(t * 1.1 + aSeed.z * 35.0) * 1.1 + cos(t * 2.7 + aSeed.y * 15.0) * 0.25;
          p.y += sin(t * 0.9 + aSeed.x * 50.0) * 0.45;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSeed.w * uPixelRatio * 85.0 / max(-mv.z, 0.5), 3.0 * uPixelRatio, 30.0 * uPixelRatio);
          // slow, out-of-phase glow pulses
          float beat = 0.5 + 0.5 * sin(uTime * (1.2 + aSeed.y * 1.6) + aSeed.z * 60.0);
          vA = 0.25 + 0.75 * pow(beat, 2.5);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float core = smoothstep(0.18, 0.0, d), glow = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vec3(1.0, 0.74, 0.3) * (core * 4.5 + glow * 1.1) * vA, 1.0); // HDR: the bloom gives each a halo
        }`,
    }),
  );
  pts.frustumCulled = false;
  return pts;
}

/* ───────────── stone lanterns (tōrō) and stepping stones ───────────── */

export function buildToro(spots, stoneMat) {
  const parts = [
    new CylinderGeometry(0.22, 0.28, 0.16, 8).translate(0, 0.08, 0), // base
    new CylinderGeometry(0.09, 0.11, 0.62, 8).translate(0, 0.47, 0), // pillar
    new CylinderGeometry(0.2, 0.17, 0.1, 6).translate(0, 0.83, 0), // platform
    new CylinderGeometry(0.035, 0.035, 0.26, 4).translate(0.13, 1.01, 0.13), // the firebox's posts
    new CylinderGeometry(0.035, 0.035, 0.26, 4).translate(-0.13, 1.01, 0.13),
    new CylinderGeometry(0.035, 0.035, 0.26, 4).translate(0.13, 1.01, -0.13),
    new CylinderGeometry(0.035, 0.035, 0.26, 4).translate(-0.13, 1.01, -0.13),
    new CylinderGeometry(0.05, 0.34, 0.2, 6).translate(0, 1.24, 0), // roof
    new SphereGeometry(0.06, 8, 6).translate(0, 1.38, 0), // the jewel
  ].map(clean);
  const stone = new InstancedMesh(mergeGeometries(parts), stoneMat, spots.length);
  const light = new InstancedMesh(new CylinderGeometry(0.11, 0.11, 0.2, 6).translate(0, 1.01, 0), new MeshStandardMaterial({ color: 0x331a08, emissive: new Color(1.0, 0.58, 0.22), emissiveIntensity: 2.6 }), spots.length);
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(1, 1, 1), p = new Vector3();
  spots.forEach(([x, z, r], i) => {
    q.setFromAxisAngle(Y, r);
    m.compose(p.set(x, 0, z), q, s);
    stone.setMatrixAt(i, m);
    light.setMatrixAt(i, m);
  });
  stone.computeBoundingSphere();
  light.computeBoundingSphere();
  return [stone, light];
}

export function buildSteppingStones(spots, mat) {
  const geo = new CylinderGeometry(0.5, 0.55, 0.1, 9);
  const st = new InstancedMesh(geo, mat, spots.length);
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3();
  const rnd = mulberry32(12);
  spots.forEach(([x, z], i) => {
    q.setFromAxisAngle(Y, rnd() * Math.PI);
    m.compose(p.set(x, 0.03, z), q, s.set(0.7 + rnd() * 0.35, 1, 0.55 + rnd() * 0.3));
    st.setMatrixAt(i, m);
  });
  st.computeBoundingSphere();
  return st;
}

/* ───────────── roofs and paper ───────────── */

/**
 * A hipped roof with concave slopes and eaves sweeping up at the corners (the
 * Japanese curve), tiled. Eaves rectangle w × d at y = 0, ridge along x at `rise`.
 */
export function curvedRoof(w, d, rise, { flare = 0.35, sag = 0.35, seg = 14 } = {}) {
  const hw = w / 2, hd = d / 2, rx = Math.max(0.3, hw - hd * 0.9);
  const pos = [], uv = [];
  const P = (s, t, face) => {
    // eave point and ridge point for this face, at parameter s ∈ [-1, 1]
    let e, r;
    if (face === 0) (e = [s * hw, 0, hd]), (r = [s * rx, rise, 0]);
    else if (face === 1) (e = [-s * hw, 0, -hd]), (r = [-s * rx, rise, 0]);
    else if (face === 2) (e = [hw, 0, -s * hd]), (r = [rx, rise, 0]);
    else (e = [-hw, 0, s * hd]), (r = [-rx, rise, 0]);
    const x = e[0] + (r[0] - e[0]) * t, z = e[2] + (r[2] - e[2]) * t;
    let y = rise * Math.pow(t, 1.55) - sag * Math.sin(Math.PI * t) * 0.25; // concave slope
    y += flare * Math.pow(Math.abs(s), 5) * Math.pow(1 - t, 2); // corners sweep up
    return [x, y, z];
  };
  for (let f = 0; f < 4; f++) {
    const len = f < 2 ? w : d;
    for (let i = 0; i < seg; i++)
      for (let j = 0; j < seg; j++) {
        const s0 = -1 + (2 * i) / seg, s1 = -1 + (2 * (i + 1)) / seg, t0 = j / seg, t1 = (j + 1) / seg;
        const a = P(s0, t0, f), b = P(s1, t0, f), c = P(s1, t1, f), dd = P(s0, t1, f);
        const U = (s) => ((s + 1) / 2) * len * 1.2, V = (t) => t * 3.5;
        for (const [pt, u, v] of [[a, s0, t0], [b, s1, t0], [c, s1, t1], [a, s0, t0], [c, s1, t1], [dd, s0, t1]]) {
          pos.push(...pt);
          uv.push(U(u), V(v));
        }
      }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Dark kawara tiles: rounded columns with highlights, overlapping rows. */
export function tileTexture() {
  const [c, x] = canvas(128, 128);
  x.fillStyle = '#16181f';
  x.fillRect(0, 0, 128, 128);
  for (let col = 0; col < 8; col++) {
    const gx = col * 16;
    const g = x.createLinearGradient(gx, 0, gx + 16, 0);
    g.addColorStop(0, '#0d0e13');
    g.addColorStop(0.45, '#3a3e4a');
    g.addColorStop(1, '#0d0e13');
    x.fillStyle = g;
    x.fillRect(gx + 1, 0, 14, 128);
  }
  for (let row = 0; row < 4; row++) {
    x.fillStyle = 'rgba(0,0,0,0.55)';
    x.fillRect(0, row * 32 + 28, 128, 4);
  }
  return tex(c, { repeat: true });
}

/** Shoji with a fine kumiko lattice (a grid plus a diamond band), for an emissive amber glow. */
export function kumikoTexture() {
  const S = 256;
  const [c, x] = canvas(S, S);
  x.fillStyle = '#f4e3c4';
  x.fillRect(0, 0, S, S);
  x.strokeStyle = '#2b190d';
  x.lineWidth = 2.2;
  const cols = 4, rows = 8;
  for (let i = 1; i < cols; i++) {
    x.beginPath(); x.moveTo((i * S) / cols, 0); x.lineTo((i * S) / cols, S); x.stroke();
  }
  for (let j = 1; j < rows; j++) {
    x.beginPath(); x.moveTo(0, (j * S) / rows); x.lineTo(S, (j * S) / rows); x.stroke();
  }
  // a band of diamond kumiko across the top
  x.lineWidth = 1.4;
  const bandH = S / rows;
  for (let i = 0; i <= 16; i++) {
    const bx = (i * S) / 16;
    x.beginPath(); x.moveTo(bx, 0); x.lineTo(bx + S / 32, bandH); x.lineTo(bx + S / 16, 0); x.stroke();
  }
  x.lineWidth = 10;
  x.strokeRect(0, 0, S, S);
  return tex(c, { repeat: true });
}

/** Rounded field stones in mortar, for the well. */
export function cobbleTexture() {
  const [c, x] = canvas(256, 128);
  const rnd = mulberry32(64);
  x.fillStyle = '#2a2826';
  x.fillRect(0, 0, 256, 128);
  for (let row = 0; row < 4; row++) {
    let cx = (row % 2) * 14;
    while (cx < 270) {
      const w = 22 + rnd() * 18, h = 26 + rnd() * 4;
      const g = 85 + rnd() * 45;
      const grd = x.createRadialGradient(cx + w / 2 - 4, row * 32 + 12, 2, cx + w / 2, row * 32 + 16, w * 0.7);
      grd.addColorStop(0, `rgb(${g + 25 | 0},${g + 22 | 0},${g + 18 | 0})`);
      grd.addColorStop(1, `rgb(${g * 0.55 | 0},${g * 0.53 | 0},${g * 0.5 | 0})`);
      x.fillStyle = grd;
      x.beginPath();
      x.ellipse(cx + w / 2, row * 32 + 16, w / 2 - 1.5, h / 2 - 1.5, (rnd() - 0.5) * 0.3, 0, Math.PI * 2);
      x.fill();
      cx += w;
    }
  }
  return tex(c, { repeat: true });
}
