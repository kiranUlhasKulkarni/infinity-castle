import {
  AdditiveBlending,
  BackSide,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  FogExp2,
  Group,
  IcosahedronGeometry,
  LessEqualDepth,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  Quaternion,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MEMORY } from '../config.js';
import { mulberry32 } from '../utils/math.js';
import { buildBuckets } from '../castle/buckets.js';
import { FireworksEngine } from './hanabi/FireworksEngine.js';
import { sharedUniforms as hanabiUniforms, updateFlashes } from './hanabi/env.js';
import { buildFireflies, buildGrass, buildGrove, buildSteppingStones, buildToro, cobbleTexture, curvedRoof, kumikoTexture, tileTexture } from './MemoryScenery.js';

/* Layout of the yard (memory-local metres; +z toward the spawn, the dojo at the back). */
const SPAWN = new Vector3(0, 0.05, 15);
const DOJO = { x: 0, z: -11, w: 12, d: 9 };
const HOUSE = { x: -13.5, z: -9.5, w: 10, d: 7 };
const WELL = { x: -11, z: 6, r: 1.0, inner: 0.72, h: 0.8 };
const YARD = { x: 0, z: -1.5, r: 8.5 };
// the grove's largest tree (the statue's clearing is beneath it); the rest are placed around the yard
const TREES = [[14.5, -5.5, 1.65]];
// stone lanterns lining the paths: [x, z, yaw]
const TORO = [[1.8, 12.2, 0], [-1.8, 12.2, 0], [1.8, 8.2, 0], [-1.8, 8.2, 0], [-6.2, 4.6, 0.6], [-8.4, -4.2, 0.3], [5.8, -6.2, 0], [-5.8, -6.2, 0], [15.4, -0.8, 0.4]]; // (kept out of the sightline to the statue)
const ANCHOR = { x: 12.2, z: -2.6 };
const PERIOD = [256, 256, 256];

/**
 * Koyuki's memory — a separate scene group, shown only while Tanjiro is inside it
 * (the castle is hidden; nothing here animates while it isn't shown).
 *
 *  • A warm, nostalgic starry night: its own sky dome (stars, a soft moon, a rosy
 *    horizon), fog and light settings (applied by main.js, which saves and
 *    restores the castle's exactly).
 *  • Keizo's Soryu dojo — an open-air hall on a raised floor with its sign board —
 *    and a small traditional house beside it, shoji glowing; a dirt sparring yard
 *    with two makiwara posts; a low fence.
 *  • Cherry trees in bloom (blossom clumps in one InstancedMesh) and petals drifting
 *    down (an InstancedMesh animated entirely in its vertex shader).
 *  • Fireworks over the dojo: shells bloom in gold, pink and sky blue, sparkle and
 *    fade (one InstancedMesh of sparks, all motion in the shader), flashing light
 *    over the yard.
 *  • The poisoned well: a stone ring, a roof frame with a pulley and bucket, dark
 *    water with a slow eerie ripple and glint. Walking up to it (or jumping in)
 *    takes you back.
 *  • `akazaKoyukiAnchor`: a softly lit clearing under the largest tree, where the
 *    Akaza & Koyuki statue goes — `loadAkazaKoyukiModel(url)` (auto scale, ground
 *    alignment, rim light). Until then a cyan-and-pink snowflake light pillar marks it.
 *
 * Collision is its own small box set (ground, buildings, trunks, the well's rim and
 * an invisible ring fence), swapped in for the castle's while you're here.
 */
export class KoyukiMemory {
  constructor(scene, { low = false } = {}) {
    this.scene = scene;
    this.low = low;
    this.group = new Group();
    this.group.name = 'koyuki-memory';
    this.group.visible = false;
    scene.add(this.group);
    this.time = { value: 0 };
    this.fog = new FogExp2(new Color(0.075, 0.058, 0.095), 0.012);
    this.background = new Color(0.03, 0.026, 0.06);
    this.lighting = { sky: new Color(0x7a78b0), ground: new Color(0x4a3428), hemi: 1.7, fill: new Color(1.0, 0.8, 0.64) };
    this.flash = { k: 0, color: new Color(), pos: new Vector3() };
    this.colliders = [];
    this.spawn = SPAWN.clone();
    this.wellPos = new Vector3(WELL.x, 0, WELL.z);
    this.anchorLight = new Vector3(ANCHOR.x, 6.5, ANCHOR.z);

    this.mats = {
      wood: new MeshStandardMaterial({ color: new Color(0.24, 0.14, 0.08), roughness: 0.8, flatShading: true }),
      dark: new MeshStandardMaterial({ color: new Color(0.08, 0.05, 0.04), roughness: 0.85, flatShading: true }),
      floor: new MeshStandardMaterial({ color: new Color(0.42, 0.28, 0.15), roughness: 0.7 }),
      plaster: new MeshStandardMaterial({ color: new Color(0.72, 0.66, 0.54), roughness: 0.95 }),
      roof: new MeshStandardMaterial({ color: new Color(0.11, 0.12, 0.16), roughness: 0.6, flatShading: true }),
      stone: new MeshStandardMaterial({ color: new Color(0.36, 0.35, 0.34), roughness: 0.95, flatShading: true }),
      bark: new MeshStandardMaterial({ color: new Color(0.17, 0.1, 0.09), roughness: 0.95, flatShading: true }),
      blossom: new MeshStandardMaterial({ color: new Color(1, 1, 1), emissive: new Color(0.2, 0.05, 0.1), roughness: 0.85, flatShading: true }),
      night: new MeshStandardMaterial({ color: new Color(0.03, 0.05, 0.05), roughness: 1, flatShading: true }),
    };
    const shoji = kumikoTexture();
    this.mats.shoji = new MeshStandardMaterial({ color: new Color(0.25, 0.2, 0.16), map: shoji, emissive: new Color(1.0, 0.6, 0.28), emissiveMap: shoji, emissiveIntensity: 1.6, roughness: 0.9 });
    this.mats.tile = new MeshStandardMaterial({ map: tileTexture(), roughness: 0.5, metalness: 0.25, side: DoubleSide });
    this.mats.cobble = new MeshStandardMaterial({ map: cobbleTexture(), roughness: 0.95 });
    this.pixelRatio = { value: 1 };

    this.buildSky();
    this.buildGround();
    this.buildDojo();
    this.buildHouse();
    this.buildTrees();
    this.buildPetals(low ? Math.round(MEMORY.petals / 2) : MEMORY.petals);
    this.buildFireworks();
    this.buildWell();
    this.buildFence();
    this.buildYardLife();
    this.buildAnchor();
    this.buildCollision();
    if (MEMORY.statueUrl) this.statueReady = this.loadAkazaKoyukiModel(MEMORY.statueUrl).catch((e) => console.warn('[memory] statue failed to load — keeping the light pillar', e));
  }

  /* ───────────── helpers ───────────── */

  box(mat, x, y, z, sx, sy, sz, collide = false, parent = this.group) {
    const m = new Mesh(new BoxGeometry(sx, sy, sz), mat);
    m.position.set(x, y, z);
    parent.add(m);
    if (collide) this.colliders.push([x, y, z, sx / 2, sy / 2, sz / 2]);
    return m;
  }
  collide(x, y, z, hx, hy, hz) {
    this.colliders.push([x, y, z, hx, hy, hz]);
  }

  /* ───────────── sky ───────────── */

  buildSky() {
    this.skyU = { uTime: this.time, uFlash: { value: new Color(0, 0, 0) } };
    this.sky = new Mesh(
      new SphereGeometry(380, 48, 24),
      new ShaderMaterial({
        uniforms: this.skyU,
        side: BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
            gl_Position.z = gl_Position.w;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uFlash;
          varying vec3 vDir;
          float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
          void main() {
            vec3 d = normalize(vDir);
            float h = d.y;
            // deep indigo overhead, a warm rose-amber glow low on the horizon (a summer festival night)
            vec3 col = mix(vec3(0.075, 0.055, 0.1), vec3(0.012, 0.016, 0.05), smoothstep(-0.02, 0.55, h));
            col += vec3(0.3, 0.13, 0.1) * exp(-abs(h) * 9.0) * 0.55;
            col += vec3(0.1, 0.06, 0.12) * exp(-abs(h) * 3.0) * 0.4;
            // a faint river of stars
            float band = exp(-pow(dot(d, normalize(vec3(0.4, 0.55, -0.73))) * 4.0, 2.0));
            col += vec3(0.07, 0.06, 0.1) * band * smoothstep(0.0, 0.3, h);
            // stars, twinkling
            vec3 g = d * 300.0;
            vec3 cell = floor(g);
            float s = hash13(cell);
            float dens = 0.008 + band * 0.02;
            if (s < dens && h > 0.03) {
              float r = length(fract(g) - 0.5);
              float tw = 0.55 + 0.45 * sin(uTime * (1.0 + s * 37.0) + s * 300.0);
              col += mix(vec3(1.0, 0.85, 0.7), vec3(0.75, 0.85, 1.0), fract(s * 91.0)) * smoothstep(0.35, 0.0, r) * tw * 1.3;
            }
            // a soft, warm moon
            vec3 md = normalize(vec3(0.55, 0.42, -0.72));
            float m = dot(d, md);
            col += vec3(1.0, 0.92, 0.78) * smoothstep(0.9993, 0.99955, m) * 1.8;
            col += vec3(0.55, 0.42, 0.35) * pow(max(m, 0.0), 300.0) * 0.6 + vec3(0.22, 0.16, 0.16) * pow(max(m, 0.0), 14.0) * 0.18;
            // the fireworks light the whole sky for a moment
            col += uFlash * (0.25 + 0.75 * smoothstep(-0.1, 0.6, h)) * 0.05;
            col *= smoothstep(-0.35, -0.02, h) * 0.85 + 0.15;
            gl_FragColor = vec4(col, 1.0);
          }`,
      }),
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.group.add(this.sky);
  }

  /* ───────────── ground, yard, distant hills ───────────── */

  buildGround() {
    const far = new Mesh(new CircleGeometry(320, 48).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: new Color(0.035, 0.05, 0.035), roughness: 1 }));
    far.position.y = -0.02;
    this.group.add(far);
    const near = new Mesh(new PlaneGeometry(64, 64).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: groundTexture(), roughness: 1 }));
    this.group.add(near);
    this.collide(0, -0.5, 0, 70, 0.5, 70);
    // hills and a ring of dark forest beyond the fence (fog swallows them)
    const rnd = mulberry32(51);
    const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), t = new Vector3();
    // a ring of dark conifers just past the fence…
    const forest = new InstancedMesh(new ConeGeometry(1, 1, 7, 1), this.mats.night, 70);
    for (let i = 0; i < 70; i++) {
      const a = rnd() * Math.PI * 2, r = 30 + rnd() * 18, hgt = 6 + rnd() * 7, w = 1.8 + rnd() * 1.5;
      m.compose(t.set(Math.cos(a) * r, hgt / 2 - 0.2, Math.sin(a) * r), q, s.set(w, hgt, w));
      forest.setMatrixAt(i, m);
    }
    forest.computeBoundingSphere();
    // …and soft rolling hills far beyond, melting into the haze
    const hills = new InstancedMesh(new SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.mats.night, 26);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rnd() * 0.2, r = 85 + rnd() * 45, w = 28 + rnd() * 26;
      m.compose(t.set(Math.cos(a) * r, -1, Math.sin(a) * r), q, s.set(w, 9 + rnd() * 14, w * 0.8));
      hills.setMatrixAt(i, m);
    }
    hills.computeBoundingSphere();
    this.group.add(forest, hills);
  }

  /* ───────────── Keizo's dojo ───────────── */

  buildDojo() {
    const g = new Group();
    g.position.set(DOJO.x, 0, DOJO.z);
    this.group.add(g);
    const { w, d } = DOJO;
    const M = this.mats;
    const FH = 0.45;
    this.box(M.floor, 0, FH / 2, 0, w, FH, d, false, g);
    this.collide(DOJO.x, FH / 2, DOJO.z, w / 2, FH / 2, d / 2);
    this.box(M.wood, 0, 0.12, d / 2 + 0.45, w * 0.5, 0.24, 0.9, false, g); // a step at the front
    // posts
    const H = 3.4;
    for (let i = 0; i <= 4; i++) {
      const x = -w / 2 + 0.2 + (i * (w - 0.4)) / 4;
      for (const z of [-d / 2 + 0.2, d / 2 - 0.2]) {
        this.box(M.dark, x, FH + H / 2, z, 0.3, H, 0.3, false, g);
        this.collide(DOJO.x + x, FH + H / 2, DOJO.z + z, 0.15, H / 2, 0.15);
      }
    }
    // the back wall, the sign board and a rack of wooden swords
    this.box(M.wood, 0, FH + H / 2, -d / 2 + 0.05, w - 0.6, H, 0.12, false, g);
    this.collide(DOJO.x, FH + H / 2, DOJO.z - d / 2 + 0.05, w / 2, H / 2, 0.2);
    const sign = new Mesh(new PlaneGeometry(3.2, 0.8), new MeshStandardMaterial({ map: signTexture(), roughness: 0.8, emissive: new Color(0.06, 0.04, 0.03) }));
    sign.position.set(0, FH + H - 0.65, -d / 2 + 0.13);
    g.add(sign);
    for (let i = 0; i < 6; i++) this.box(M.floor, -3.6 + i * 0.32, FH + 1.2, -d / 2 + 0.2, 0.05, 1.6, 0.05, false, g);
    this.box(M.dark, -2.8, FH + 1.9, -d / 2 + 0.18, 2.2, 0.08, 0.12, false, g);
    // low side rails (open sides)
    for (const sx of [-1, 1]) this.box(M.wood, sx * (w / 2 - 0.2), FH + 0.7, 0, 0.1, 0.1, d - 0.6, false, g);
    // layered roofs: a broad lower eave sweeping up at the corners, a raised upper roof, dark kawara tiles
    this.box(M.dark, 0, FH + H + 0.1, 0, w + 0.2, 0.3, d + 0.2, false, g);
    const r1 = new Mesh(curvedRoof(w + 2.8, d + 2.8, 1.25, { flare: 0.5 }), M.tile);
    r1.position.y = FH + H + 0.18;
    g.add(r1);
    this.box(M.dark, 0, FH + H + 1.35, 0, w * 0.6, 0.7, d * 0.42, false, g);
    const r2 = new Mesh(curvedRoof(w * 0.78, d * 0.66, 1.55, { flare: 0.4 }), M.tile);
    r2.position.y = FH + H + 1.62;
    g.add(r2);
    const rx2 = Math.max(0.3, (w * 0.78) / 2 - ((d * 0.66) / 2) * 0.9);
    this.box(M.dark, 0, FH + H + 3.2, 0, rx2 * 2 + 0.5, 0.22, 0.32, false, g);
    for (const sx of [-1, 1]) this.box(M.dark, sx * (rx2 + 0.25), FH + H + 3.32, 0, 0.3, 0.42, 0.42, false, g); // onigawara
    // amber shoji at the back corners of the hall
    for (const sx of [-1, 1]) {
      const p = new Mesh(new PlaneGeometry(2.0, 2.4), M.shoji);
      p.position.set(sx * (w / 2 - 1.4), FH + 1.25, -d / 2 + 0.13);
      g.add(p);
    }
    // paper lanterns at the entrance
    const lamp = new MeshStandardMaterial({ color: new Color(0.3, 0.12, 0.06), emissive: new Color(1.0, 0.45, 0.18), emissiveIntensity: 2.2 });
    for (const sx of [-1, 1]) {
      const l = new Mesh(new CylinderGeometry(0.22, 0.22, 0.5, 12), lamp);
      l.position.set(sx * (w / 2 - 0.6), FH + H - 0.6, d / 2 - 0.1);
      g.add(l);
    }
    this.dojoLamp = new Vector3(DOJO.x, FH + H - 0.6, DOJO.z + d / 2);
    // the sparring yard: two makiwara posts
    for (const sx of [-1, 1]) {
      const x = YARD.x + sx * (YARD.r - 1.2), z = YARD.z - 1;
      this.box(M.wood, x, 0.8, z, 0.18, 1.6, 0.18);
      this.box(M.floor, x, 1.25, z + 0.06, 0.24, 0.5, 0.08);
      this.collide(x, 0.8, z, 0.12, 0.8, 0.12);
    }
  }

  /* ───────────── the house ───────────── */

  buildHouse() {
    const g = new Group();
    g.position.set(HOUSE.x, 0, HOUSE.z);
    g.rotation.y = 0.18;
    this.group.add(g);
    const { w, d } = HOUSE;
    const M = this.mats;
    const B = 0.45, H = 2.6;
    this.box(M.stone, 0, B / 2, 0, w + 0.3, B, d + 0.3, false, g);
    this.box(M.plaster, 0, B + H / 2, -0.4, w, H, d - 0.8, false, g);
    // timber frame
    for (let i = 0; i <= 4; i++) {
      const x = -w / 2 + (i * w) / 4;
      for (const z of [-d / 2 + 0.4, d / 2 - 0.4]) this.box(M.dark, x, B + H / 2, z, 0.2, H, 0.2, false, g);
    }
    this.box(M.dark, 0, B + H - 0.1, d / 2 - 0.4, w + 0.1, 0.2, 0.22, false, g);
    this.box(M.dark, 0, B + 0.1, d / 2 - 0.4, w, 0.14, 0.2, false, g);
    // glowing shoji along the front, a window at the side
    for (let i = 0; i < 4; i++) {
      const p = new Mesh(new PlaneGeometry(w / 4 - 0.25, H - 0.45), M.shoji);
      p.position.set(-w / 2 + (i + 0.5) * (w / 4), B + (H - 0.2) / 2 + 0.1, d / 2 - 0.39);
      g.add(p);
    }
    const win = new Mesh(new PlaneGeometry(1.6, 1.1), M.shoji);
    win.position.set(w / 2 + 0.01, B + 1.5, -0.6);
    win.rotation.y = Math.PI / 2;
    g.add(win);
    // engawa veranda
    this.box(M.floor, 0, 0.42, d / 2 + 0.3, w, 0.08, 1.2, false, g);
    for (let i = 0; i <= 4; i++) this.box(M.dark, -w / 2 + (i * w) / 4, 0.2, d / 2 + 0.8, 0.12, 0.4, 0.12, false, g);
    // two tiers of curved, tiled roof: a low skirt over the engawa, the main hipped roof above
    const skirt = new Mesh(curvedRoof(w + 3.0, d + 3.0, 0.9, { flare: 0.45 }), M.tile);
    skirt.position.y = B + H - 0.15;
    g.add(skirt);
    this.box(M.plaster, 0, B + H + 0.45, -0.4, w - 0.6, 0.9, d - 1.4, false, g);
    const main = new Mesh(curvedRoof(w + 0.8, d + 0.4, 1.9, { flare: 0.4 }), M.tile);
    main.position.y = B + H + 0.75;
    g.add(main);
    const rx = Math.max(0.3, (w + 0.8) / 2 - ((d + 0.4) / 2) * 0.9);
    this.box(M.dark, 0, B + H + 2.7, 0, rx * 2 + 0.4, 0.22, 0.3, false, g);
    for (const sx of [-1, 1]) this.box(M.dark, sx * (rx + 0.2), B + H + 2.82, 0, 0.28, 0.4, 0.4, false, g);
    // collision (rotated house → a slightly larger box)
    this.collide(HOUSE.x, (B + H) / 2, HOUSE.z, w / 2 + 0.8, (B + H) / 2, d / 2 + 1.1);
  }

  /* ───────────── the sakura grove ───────────── */

  buildTrees() {
    const avoid = (x, z) =>
      Math.hypot(x - YARD.x, z - YARD.z) < YARD.r + 2.5 ||
      (x > HOUSE.x - HOUSE.w / 2 - 2.5 && x < HOUSE.x + HOUSE.w / 2 + 2.5 && z > HOUSE.z - HOUSE.d / 2 - 2.5 && z < HOUSE.z + HOUSE.d / 2 + 3.5) ||
      (Math.abs(x - DOJO.x) < DOJO.w / 2 + 2.5 && z > DOJO.z - DOJO.d / 2 - 2.5 && z < DOJO.z + DOJO.d / 2 + 2.5) ||
      Math.hypot(x - WELL.x, z - WELL.z) < 4.2 ||
      Math.hypot(x - ANCHOR.x, z - ANCHOR.z) < 4 ||
      (Math.abs(x - SPAWN.x) < 4.2 && z > 4) ||
      TORO.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 2) ||
      Math.hypot(x, z) > 23;
    const grove = buildGrove({ fixed: TREES, avoid, count: this.low ? 24 : MEMORY.trees, low: this.low, time: this.time });
    this.group.add(grove.trunks, grove.cards);
    this.blossoms = grove.cards;
    for (const c of grove.colliders) this.collide(...c);
    this.treeTops = grove.tops;
    this.trees = grove.trees;
  }

  /** Petals drifting down — positions, tumbling and wind are all in the vertex shader. */
  buildPetals(n) {
    const geo = petalGeometry();
    const rnd = mulberry32(77);
    const a = new Float32Array(n * 4), b = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      // most petals start under a canopy; some anywhere over the yard
      const [x, y, z, r] = rnd() < 0.8 ? this.treeTops[Math.floor(rnd() * this.treeTops.length)] : [0, 6, 0, 18];
      const ang = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * r;
      a.set([x + Math.cos(ang) * rr, y + rnd() * 1.5, z + Math.sin(ang) * rr, rnd()], i * 4);
      b.set([rnd(), rnd(), rnd(), 0.4 + rnd() * 0.5], i * 4);
    }
    geo.setAttribute('aStart', new InstancedBufferAttribute(a, 4));
    geo.setAttribute('aRand', new InstancedBufferAttribute(b, 4));
    const mat = new ShaderMaterial({
      uniforms: UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 } }]),
      side: DoubleSide,
      fog: true,
      vertexShader: /* glsl */ `
        #include <fog_pars_vertex>
        uniform float uTime;
        attribute vec4 aStart; // x, y, z, phase
        attribute vec4 aRand;  // spin axis seed ×3, fall speed
        varying float vShade;
        varying vec3 vCol;
        mat3 rotAxis(vec3 ax, float a) {
          float s = sin(a), c = cos(a), oc = 1.0 - c;
          return mat3(oc * ax.x * ax.x + c, oc * ax.x * ax.y + ax.z * s, oc * ax.z * ax.x - ax.y * s,
                      oc * ax.x * ax.y - ax.z * s, oc * ax.y * ax.y + c, oc * ax.y * ax.z + ax.x * s,
                      oc * ax.z * ax.x + ax.y * s, oc * ax.y * ax.z - ax.x * s, oc * ax.z * ax.z + c);
        }
        void main() {
          float H = aStart.y;
          float cycle = H / aRand.w + 2.0;
          float t = mod(uTime + aStart.w * cycle, cycle);
          float y = max(0.02, H - t * aRand.w);
          float landed = step(H - t * aRand.w, 0.02); // rests on the ground a moment before it loops
          vec3 p = vec3(aStart.x, y, aStart.z);
          float drift = min(t, H / aRand.w);
          p.x += drift * 0.55 + sin(drift * 1.7 + aRand.x * 9.0) * 0.6;
          p.z += sin(drift * 1.1 + aRand.y * 7.0) * 0.7 - drift * 0.2;
          vec3 ax = normalize(aRand.xyz - 0.5 + 1e-3);
          mat3 R = rotAxis(ax, drift * (2.0 + aRand.z * 3.0) + aRand.x * 6.0);
          if (landed > 0.5) R = rotAxis(vec3(1.0, 0.0, 0.0), 1.5708);
          vec3 lp = R * position;
          vec3 n = R * vec3(0.0, 0.0, 1.0);
          vShade = 0.55 + 0.45 * abs(n.y);
          vCol = mix(vec3(1.0, 0.62, 0.76), vec3(1.0, 0.82, 0.88), aRand.y);
          vec4 mvPosition = viewMatrix * vec4(p + lp, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          if (-mvPosition.z < 0.9) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // no giant petal pasted on the lens
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <fog_pars_fragment>
        varying float vShade;
        varying vec3 vCol;
        void main() {
          gl_FragColor = vec4(vCol * vShade * 0.75 + vec3(0.08, 0.02, 0.04), 1.0);
          #include <fog_fragment>
        }`,
    });
    this.petalU = mat.uniforms;
    const petals = new InstancedMesh(geo, mat, n);
    petals.frustumCulled = false;
    this.group.add(petals);
  }

  /* ───────────── hanabi (the ../fireworks show engine) ───────────── */

  /**
   * The fireworks from the fireworks project: its engine, shells and
   * choreography, copied in (hanabi/). An endless 360° show — dense bodies of
   * peonies, chrysanthemums, rings, palms, willows and glitter, crescendos,
   * golden kamuro canopy curtains and hearts — every star a GPU particle with
   * analytic drag and gravity, motion-blur streaks, crackle and drifting smoke.
   * It starts fresh each time you arrive and stops when you leave.
   */
  buildFireworks() {
    this.hanabi = new FireworksEngine(this.low ? { sparks: 450_000, smoke: 16_000, sectors: 2 } : { sparks: 1_200_000, smoke: 40_000, sectors: 3 });
    this.hanabi.smoke.points.renderOrder = 10;
    this.hanabi.sparks.points.renderOrder = 11;
    this.group.add(this.hanabi.smoke.points, this.hanabi.sparks.points);
    this.show = { cycle: 0, phase: 'stopped', startedAt: 0, stoppedAt: 0 };
    hanabiUniforms.uFogColor.value.copy(this.fog.color);
    this.hanabi.smokeMat.uniforms.uSmokeAlpha.value = 0.3; // the rooftop show's smoke, thinned for the enclosed yard
  }

  /** A new show each visit (entering the memory). */
  startShow() {
    this.show.cycle++;
    this.show.phase = 'active';
    this.show.startedAt = performance.now();
  }
  stopShow() {
    this.show.phase = 'stopped';
    this.show.stoppedAt = performance.now();
  }

  /* ───────────── the poisoned well ───────────── */

  buildWell() {
    const g = new Group();
    g.position.set(WELL.x, 0, WELL.z);
    this.group.add(g);
    const M = this.mats;
    const rnd = mulberry32(4);
    const per = 14, courses = 4;
    const stones = new InstancedMesh(new BoxGeometry(1, 1, 1), M.cobble, per * courses);
    const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), t = new Vector3(), Y = new Vector3(0, 1, 0);
    const rMid = (WELL.r + WELL.inner) / 2, th = WELL.r - WELL.inner;
    for (let c = 0; c < courses; c++)
      for (let i = 0; i < per; i++) {
        const a = ((i + (c % 2) * 0.5) / per) * Math.PI * 2;
        q.setFromAxisAngle(Y, -a);
        m.compose(t.set(Math.cos(a) * rMid, 0.1 + c * 0.2, Math.sin(a) * rMid), q, s.set(th * (0.95 + rnd() * 0.1), 0.19, rMid * 0.48 * (0.92 + rnd() * 0.12)));
        stones.setMatrixAt(c * per + i, m);
      }
    stones.computeBoundingSphere();
    g.add(stones);
    const cap = new Mesh(new TorusGeometry(rMid, th / 2 + 0.02, 6, 24).rotateX(Math.PI / 2), M.stone);
    cap.position.y = WELL.h;
    g.add(cap);
    const shaft = new Mesh(new CylinderGeometry(WELL.inner, WELL.inner, 3, 20, 1, true), new MeshStandardMaterial({ color: new Color(0.04, 0.04, 0.045), side: BackSide, roughness: 1 }));
    shaft.position.y = -0.7;
    g.add(shaft);
    // dark water: slow rings and an eerie glint
    this.wellU = UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 } }]);
    const water = new Mesh(
      new CircleGeometry(WELL.inner, 32).rotateX(-Math.PI / 2),
      new ShaderMaterial({
        uniforms: this.wellU,
        fog: true,
        vertexShader: /* glsl */ `
          #include <fog_pars_vertex>
          varying vec2 vP;
          void main() {
            vP = position.xz;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader: /* glsl */ `
          #include <fog_pars_fragment>
          uniform float uTime;
          varying vec2 vP;
          void main() {
            float r = length(vP);
            float ring = sin(r * 26.0 - uTime * 2.2) * 0.5 + 0.5;
            ring *= smoothstep(0.72, 0.1, r);
            vec3 col = vec3(0.01, 0.025, 0.03) + vec3(0.02, 0.06, 0.05) * ring;
            // a cold glint that slides across the surface now and then
            float gx = vP.x * 0.8 + vP.y * 0.6 - sin(uTime * 0.37) * 0.5;
            col += vec3(0.35, 0.6, 0.55) * exp(-gx * gx * 60.0) * (0.4 + 0.6 * pow(0.5 + 0.5 * sin(uTime * 0.9), 6.0)) * ring;
            gl_FragColor = vec4(col, 1.0);
            #include <fog_fragment>
          }`,
      }),
    );
    water.position.y = -0.55;
    g.add(water);
    // roof frame, pulley, rope and bucket
    for (const sx of [-1, 1]) {
      this.box(M.wood, sx * 1.15, 1.35, 0, 0.16, 2.7, 0.16, false, g);
      this.collide(WELL.x + sx * 1.15, 1.35, WELL.z, 0.1, 1.35, 0.1);
    }
    this.box(M.wood, 0, 2.62, 0, 2.5, 0.14, 0.14, false, g);
    for (const sx of [-1, 1]) this.box(M.wood, sx * 0.85, 2.2, 0, 0.08, 0.08, 0.9, false, g); // braces
    const handle = new Mesh(new TorusGeometry(0.2, 0.012, 4, 12, Math.PI), M.dark);
    handle.position.set(0, 1.45, 0);
    g.add(handle);
    const rise = 0.5, rd = 1.7;
    for (const sz of [-1, 1]) {
      const r = this.box(M.roof, 0, 2.62 + rise / 2 + 0.12, (sz * rd) / 4, 2.9, 0.08, Math.hypot(rise, rd / 2) + 0.05, false, g);
      r.rotation.x = sz * Math.atan2(rise, rd / 2);
    }
    const pulley = new Mesh(new TorusGeometry(0.16, 0.035, 6, 14), M.dark);
    pulley.position.set(0, 2.42, 0);
    g.add(pulley);
    this.box(M.dark, 0, 1.92, 0, 0.014, 0.95, 0.014, false, g); // rope, down from the pulley
    const bucket = new Mesh(new CylinderGeometry(0.2, 0.16, 0.3, 12, 1, true), new MeshStandardMaterial({ color: new Color(0.3, 0.19, 0.1), side: DoubleSide, roughness: 0.9 }));
    bucket.position.set(0, 1.3, 0); // hanging over the dark water
    g.add(bucket);
    for (const y of [1.22, 1.38]) {
      const band = new Mesh(new TorusGeometry(0.185, 0.012, 4, 14).rotateX(Math.PI / 2), M.dark);
      band.position.set(0, y, 0);
      g.add(band);
    }
    // the rim (a ring of boxes): you can walk up to it, or jump in
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      this.collide(WELL.x + Math.cos(a) * rMid, WELL.h / 2, WELL.z + Math.sin(a) * rMid, th / 2 + 0.05, WELL.h / 2, th / 2 + 0.05);
    }
    this.collide(WELL.x, -1.6, WELL.z, WELL.inner, 0.2, WELL.inner); // the water's bottom
  }

  /* ───────────── fence + the invisible ring ───────────── */

  buildFence() {
    const R = MEMORY.yardRadius + 1.2, n = 72;
    const posts = new InstancedMesh(new BoxGeometry(0.14, 1.1, 0.14), this.mats.wood, n);
    const rails = new InstancedMesh(new BoxGeometry(1, 0.07, 0.06), this.mats.wood, n * 2);
    const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), t = new Vector3(), Y = new Vector3(0, 1, 0);
    const seg = 2 * R * Math.sin(Math.PI / n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, am = ((i + 0.5) / n) * Math.PI * 2;
      m.compose(t.set(Math.cos(a) * R, 0.55, Math.sin(a) * R), q.identity(), s.set(1, 1, 1));
      posts.setMatrixAt(i, m);
      q.setFromAxisAngle(Y, -am + Math.PI / 2);
      for (let k = 0; k < 2; k++) {
        m.compose(t.set(Math.cos(am) * R, 0.45 + k * 0.4, Math.sin(am) * R), q, s.set(seg + 0.05, 1, 1));
        rails.setMatrixAt(i * 2 + k, m);
      }
      // invisible ring of blocks a little inside the fence (axis-aligned, overlapping)
      const rr = MEMORY.yardRadius;
      this.collide(Math.cos(a) * rr, 1.5, Math.sin(a) * rr, 1.25, 1.5, 1.25);
    }
    posts.computeBoundingSphere();
    rails.computeBoundingSphere();
    this.group.add(posts, rails);
  }

  /* ───────────── stone lanterns, stepping stones, grass, fireflies ───────────── */

  buildYardLife() {
    const rnd = mulberry32(321);
    const [stone, light] = buildToro(TORO, this.mats.stone);
    this.group.add(stone, light);
    for (const [x, z] of TORO) this.collide(x, 0.6, z, 0.25, 0.6, 0.25);
    // stepping stones: the entry path to the yard, and branches to the house and the well
    const steps = [];
    for (let z = 13.6; z > 6; z -= 1.15) steps.push([(rnd() - 0.5) * 0.6, z]);
    const branch = (ax, az, bx, bz, n) => {
      for (let i = 1; i < n; i++) steps.push([ax + ((bx - ax) * i) / n + (rnd() - 0.5) * 0.4, az + ((bz - az) * i) / n + (rnd() - 0.5) * 0.4]);
    };
    branch(-4, 3.5, WELL.x + 1.8, WELL.z - 0.6, 5);
    branch(-6.5, -2.5, HOUSE.x + 3.5, HOUSE.z + 5.2, 5);
    this.group.add(buildSteppingStones(steps, this.mats.stone));
    // tall grass: along the fence and around every tree and the well
    const grass = [];
    const gn = this.low ? 320 : 620;
    for (let i = 0; i < gn; i++) {
      const pick = rnd();
      if (pick < 0.5) {
        const a = rnd() * Math.PI * 2, r = 22 + rnd() * 3.2;
        grass.push([Math.cos(a) * r, Math.sin(a) * r, 0.6 + rnd() * 0.6]);
      } else if (pick < 0.92) {
        const [tx, tz, ts] = this.trees[Math.floor(rnd() * this.trees.length)];
        const a = rnd() * Math.PI * 2, r = (0.6 + rnd() * 1.6) * ts;
        grass.push([tx + Math.cos(a) * r, tz + Math.sin(a) * r, 0.4 + rnd() * 0.5]);
      } else {
        const a = rnd() * Math.PI * 2, r = 1.5 + rnd() * 1.2;
        grass.push([WELL.x + Math.cos(a) * r, WELL.z + Math.sin(a) * r, 0.35 + rnd() * 0.35]);
      }
    }
    this.group.add(buildGrass(grass, this.time));
    // fireflies around the trees, the grass by the fence, the well and the statue
    const flies = [];
    const fn = this.low ? 300 : 480;
    for (let i = 0; i < fn; i++) {
      const pick = rnd();
      let x, z, y = 0.4 + rnd() * 2.8;
      if (pick < 0.32) {
        // out in the yard and along the paths, at walking height: all around you
        const a = rnd() * Math.PI * 2, r = 2 + Math.sqrt(rnd()) * 14;
        (x = Math.cos(a) * r), (z = Math.sin(a) * r - 1), (y = 0.5 + rnd() * 2.2);
        flies.push([x, y, z]);
        continue;
      }
      if (pick < 0.62) {
        const [tx, tz, ts] = this.trees[Math.floor(rnd() * this.trees.length)];
        const a = rnd() * Math.PI * 2, r = (1 + rnd() * 2.5) * ts;
        (x = tx + Math.cos(a) * r), (z = tz + Math.sin(a) * r);
      } else if (pick < 0.75) {
        const a = rnd() * Math.PI * 2, r = 19 + rnd() * 5;
        (x = Math.cos(a) * r), (z = Math.sin(a) * r), (y = 0.3 + rnd() * 1.4);
      } else if (pick < 0.87) {
        const a = rnd() * Math.PI * 2, r = 1.6 + rnd() * 2;
        (x = WELL.x + Math.cos(a) * r), (z = WELL.z + Math.sin(a) * r), (y = 0.4 + rnd() * 1.6);
      } else {
        const a = rnd() * Math.PI * 2, r = 1.4 + rnd() * 2.2;
        (x = ANCHOR.x + Math.cos(a) * r), (z = ANCHOR.z + Math.sin(a) * r), (y = 0.3 + rnd() * 2.0);
      }
      flies.push([x, y, z]);
    }
    this.group.add(buildFireflies(flies, this.time, this.pixelRatio));
  }

  /* ───────────── the statue's clearing ───────────── */

  buildAnchor() {
    const anchor = new Group();
    anchor.name = 'akazaKoyukiAnchor';
    anchor.position.set(ANCHOR.x, 0, ANCHOR.z);
    anchor.rotation.y = Math.atan2(SPAWN.x - ANCHOR.x, SPAWN.z - ANCHOR.z); // faces where you arrive
    this.group.add(anchor);
    this.akazaKoyukiAnchor = anchor;
    // a soft pool of light on the ground and a faint cone from the canopy (a gentle spotlight)
    const pool = new Mesh(
      new CircleGeometry(3.2, 40).rotateX(-Math.PI / 2),
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uTime: this.time },
        vertexShader: `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vP;
          void main() {
            float r = length(vP) / 3.2;
            gl_FragColor = vec4(vec3(1.0, 0.86, 0.9) * pow(1.0 - r, 2.0) * 0.32, 1.0);
          }`,
      }),
    );
    pool.position.y = 0.02;
    anchor.add(pool);
    const cone = new Mesh(
      new CylinderGeometry(0.9, 3.0, 7, 32, 1, true),
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV; void main() { vY = position.y; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: /* glsl */ `
          varying float vY; varying vec3 vN; varying vec3 vV;
          void main() {
            float edge = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
            float fall = smoothstep(3.5, -3.5, vY);
            gl_FragColor = vec4(vec3(1.0, 0.85, 0.9) * (0.012 + 0.03 * (1.0 - edge)) * fall * fall, 1.0);
          }`,
      }),
    );
    cone.position.y = 3.5;
    anchor.add(cone);
    this.placeholder = snowflakePillar(this.time);
    anchor.add(this.placeholder);
  }

  /**
   * Load the combined Akaza & Koyuki model into `akazaKoyukiAnchor` as a soft,
   * glowing memory (replaces the light pillar):
   *  • scaled so the pair stands at natural human height (MEMORY.statueHeight),
   *    feet on the yard, centred on the anchor, turned toward the entry point;
   *  • the original colour texture kept (Koyuki's pink kimono, Akaza's colours),
   *    softened — rough, non-metallic, a flattened normal map so small mesh
   *    flaws melt away — and gently self-lit from its own colours, pulsing slowly;
   *  • a fresnel rim along the silhouette shifting between sakura pink #ffb7d5
   *    and snowflake cyan #9be8ff;
   *  • 0.88 translucency without see-through artifacts: a depth-only pre-pass
   *    lays down the nearest surface first, so only the front faces draw;
   *  • pink and cyan memory motes rising around its base.
   */
  async loadAkazaKoyukiModel(glbPath, { height = MEMORY.statueHeight, yaw = MEMORY.statueYaw, opacity = 0.88 } = {}) {
    const gltf = await new GLTFLoader().loadAsync(glbPath);
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    const box = new Box3().setFromObject(model);
    const size = box.getSize(new Vector3());
    model.scale.multiplyScalar(height / Math.max(1e-3, size.y));
    model.updateMatrixWorld(true);
    box.setFromObject(model);
    const c = box.getCenter(new Vector3());
    model.position.x -= c.x;
    model.position.z -= c.z;
    model.position.y -= box.min.y; // feet on the ground
    const holder = new Group();
    holder.name = 'akazaKoyuki-memory';
    holder.add(model);
    holder.rotation.y = yaw;
    const meshes = [];
    model.traverse((o) => o.isMesh && meshes.push(o));
    for (const o of meshes) {
      const src = Array.isArray(o.material) ? o.material[0] : o.material;
      o.material = memoryMaterial(src, this.time, opacity);
      o.renderOrder = 11;
      o.frustumCulled = false;
      // depth pre-pass: the nearest surface only, so the translucency never shows the back faces through the front
      const depth = new Mesh(o.geometry, new MeshBasicMaterial({ colorWrite: false }));
      depth.renderOrder = 10;
      depth.frustumCulled = false;
      o.parent.add(depth);
      depth.position.copy(o.position);
      depth.quaternion.copy(o.quaternion);
      depth.scale.copy(o.scale);
    }
    holder.add(memoryMotes(this.time, size.x / size.y * height * 0.75 + 0.35, height));
    if (this.statue) this.statue.removeFromParent();
    this.statue = holder;
    this.akazaKoyukiAnchor.add(holder);
    this.placeholder.visible = false;
    return holder;
  }

  /* ───────────── collision ───────────── */

  buildCollision() {
    const n = this.colliders.length;
    const c = new Float32Array(n * 6);
    this.colliders.forEach((b, i) => c.set(b, i * 6));
    this.layout = { period: PERIOD, colliders: c, colliderCount: n };
    this.layout.buckets = buildBuckets(PERIOD, c, n);
  }

  /** Is `p` at the well (walked up to its rim, or dropped into it)? */
  atWell(p) {
    const d = Math.hypot(p.x - WELL.x, p.z - WELL.z);
    return d < WELL.r + 0.75 || (d < WELL.inner + 0.2 && p.y < WELL.h); // touching the rim (its collision holds you ~1.6 m out), or dropping in
  }

  /* ───────────── per frame (only while shown) ───────────── */

  update(dt, time, camera, pixelRatio = 1) {
    this.pixelRatio.value = pixelRatio;
    this.time.value = time;
    this.petalU.uTime.value = time;
    this.wellU.uTime.value = time;
    this.sky.position.copy(camera.position);
    // fireworks: the show engine (its own clock = the memory's), flashes from its strongest bursts
    hanabiUniforms.uTime.value = time;
    if (this.renderer) {
      this.renderer.getDrawingBufferSize(this._buf ??= new Vector2());
      this.hanabi.update(time, this.show, camera, this._buf.x, this._buf.y);
    }
    const st = updateFlashes(time);
    this.flash.k = Math.min(1, st.level * 0.7);
    this.flash.pos.copy(st.pos);
    this.flash.color.copy(st.color);
    const sky = hanabiUniforms.uFlashSky.value;
    this.skyU.uFlash.value.setRGB(Math.min(1, sky.x * 0.6), Math.min(1, sky.y * 0.6), Math.min(1, sky.z * 0.6));
    this.blossoms.material.uniforms.uFlash.value.copy(this.skyU.uFlash.value);
    this.placeholder.rotation.y += dt * 0.25;
    for (const ch of this.placeholder.children) if (ch.userData.spin) ch.rotation.y += dt * ch.userData.spin;
  }

  /** Compile everything (with this scene's fog) behind the loading screen. */
  warm(renderer, camera) {
    this.renderer = renderer;
    const gl = renderer.getContext();
    const range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
    this.hanabi.setMaxPointSize(Math.min(range?.[1] ?? 64, 192));
    const prevFog = this.scene.fog, prev = this.group.visible;
    this.scene.fog = this.fog;
    this.group.visible = true;
    renderer.compile(this.scene, camera);
    // upload every texture now, too (a first-sight upload is what makes a transition hitch)
    const seen = new Set();
    this.group.traverse((o) => {
      for (const m of [].concat(o.material ?? [])) {
        for (const v of Object.values(m)) if (v?.isTexture && !seen.has(v)) seen.add(v);
        for (const u of Object.values(m.uniforms ?? {})) if (u?.value?.isTexture && !seen.has(u.value)) seen.add(u.value);
      }
    });
    for (const t of seen) renderer.initTexture(t);
    // upload the big buffers (the fireworks' 1.2 M-particle pools, the grove) now, not at the portal:
    // draw the memory once into a tiny target
    if (!this._uploaded) {
      this._uploaded = true;
      const rt = new WebGLRenderTarget(4, 4);
      const prevRT = renderer.getRenderTarget();
      renderer.setRenderTarget(rt);
      renderer.render(this.scene, camera);
      renderer.setRenderTarget(prevRT);
      rt.dispose();
    }
    this.scene.fog = prevFog;
    this.group.visible = prev;
  }
}

/* ───────────── geometry + textures ───────────── */

function cyl(r0, r1, h, at, rot) {
  const g = new CylinderGeometry(r0, r1, h, 7, 1);
  g.rotateX(rot[0]).rotateZ(rot[2]);
  return clean(g.translate(at[0], at[1], at[2]));
}
function branch(a, b, r) {
  const d = b.clone().sub(a);
  const g = new CylinderGeometry(r * 0.55, r, d.length(), 6, 1);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return clean(g);
}
function clean(g) {
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  return g;
}


/** A cherry petal: a small rounded quad, notched at the tip. */
function petalGeometry() {
  const g = new PlaneGeometry(0.07, 0.05, 2, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    p.setXYZ(i, x, y * (1 - Math.abs(x) * 6) + (x > 0.03 ? -Math.abs(y) * 0.4 : 0), Math.abs(x) * 0.15);
  }
  return g;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

/** The yard as seen from above: night grass, the dirt sparring yard and paths, petal drifts under the trees. */
function groundTexture() {
  const SZ = 1024, M = 64; // 64 m across
  const [c, x] = canvas(SZ, SZ);
  const px = (m) => ((m + M / 2) / M) * SZ;
  const rnd = mulberry32(9);
  x.fillStyle = '#1b2619';
  x.fillRect(0, 0, SZ, SZ);
  for (let i = 0; i < 9000; i++) {
    const g = 30 + rnd() * 30;
    x.fillStyle = `rgba(${g * 0.7 | 0},${g | 0},${g * 0.55 | 0},${0.25 + rnd() * 0.3})`;
    x.fillRect(rnd() * SZ, rnd() * SZ, 2 + rnd() * 3, 1 + rnd() * 2);
  }
  const dirt = (mx, mz, r, a = 1) => {
    const gr = x.createRadialGradient(px(mx), px(mz), 0, px(mx), px(mz), (r / M) * SZ);
    gr.addColorStop(0, `rgba(96,72,50,${a})`);
    gr.addColorStop(0.75, `rgba(88,66,46,${a * 0.9})`);
    gr.addColorStop(1, 'rgba(88,66,46,0)');
    x.fillStyle = gr;
    x.beginPath();
    x.arc(px(mx), px(mz), (r / M) * SZ, 0, Math.PI * 2);
    x.fill();
  };
  dirt(YARD.x, YARD.z, YARD.r + 1.5);
  dirt(DOJO.x, DOJO.z, 8.5, 0.8);
  dirt(HOUSE.x, HOUSE.z + 3, 6, 0.7);
  // footpaths: yard → house, yard → well, yard → spawn
  for (const [ax, az, bx, bz] of [[YARD.x, YARD.z, HOUSE.x + 2, HOUSE.z + 4.5], [YARD.x, YARD.z, WELL.x, WELL.z], [YARD.x, YARD.z, SPAWN.x, SPAWN.z + 4]]) {
    for (let t = 0; t <= 1; t += 0.04) dirt(ax + (bx - ax) * t, az + (bz - az) * t, 1.3, 0.55);
  }
  for (let i = 0; i < 2500; i++) {
    x.fillStyle = `rgba(${40 + rnd() * 30 | 0},${30 + rnd() * 20 | 0},${20 + rnd() * 15 | 0},0.35)`;
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * YARD.r;
    x.fillRect(px(YARD.x + Math.cos(a) * r), px(YARD.z + Math.sin(a) * r), 2, 2);
  }
  // fallen petals under each tree
  for (const [tx, tz, s] of TREES) {
    for (let i = 0; i < 700 * s; i++) {
      const a = rnd() * Math.PI * 2, r = Math.pow(rnd(), 0.7) * 5 * s;
      x.fillStyle = `rgba(${235 + rnd() * 20 | 0},${150 + rnd() * 50 | 0},${180 + rnd() * 30 | 0},${0.25 + rnd() * 0.35})`;
      x.beginPath();
      x.arc(px(tx + Math.cos(a) * r), px(tz + Math.sin(a) * r), 0.6 + rnd() * 0.7, 0, Math.PI * 2);
      x.fill();
    }
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}


/** Keizo's dojo board: 素流道場 (Soryu dojo). */
function signTexture() {
  const [c, x] = canvas(512, 128);
  x.fillStyle = '#3a2414';
  x.fillRect(0, 0, 512, 128);
  x.strokeStyle = '#1a0e06';
  x.lineWidth = 10;
  x.strokeRect(5, 5, 502, 118);
  x.fillStyle = '#efe4cc';
  x.font = '800 84px "Shippori Mincho B1", "Hiragino Mincho ProN", serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('素流道場', 256, 68);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** The placeholder: a cyan-and-pink pillar of light with snowflakes turning in it and on the ground. */
function snowflakePillar(time) {
  const g = new Group();
  g.name = 'akazaKoyuki-placeholder';
  const pillarMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    uniforms: { uTime: time },
    vertexShader: `varying float vY; varying float vU; varying vec3 vN; varying vec3 vV; void main() { vY = position.y; vU = uv.x; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vY; varying float vU; varying vec3 vN; varying vec3 vV;
      void main() {
        float h = clamp(vY / 6.0 + 0.5, 0.0, 1.0);
        vec3 col = mix(vec3(0.35, 0.95, 1.3), vec3(1.3, 0.5, 0.85), smoothstep(0.1, 0.9, h));
        float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5);
        float streak = 0.6 + 0.4 * sin(vU * 6.2832 * 8.0 + vY * 2.0 - uTime * 3.0);
        float a = (0.25 + rim * 0.9) * streak * (1.0 - smoothstep(0.7, 1.0, h)) * smoothstep(0.0, 0.06, h);
        gl_FragColor = vec4(col * a * 1.3, 1.0);
      }`,
  });
  const pillar = new Mesh(new CylinderGeometry(0.55, 0.65, 6, 32, 1, true), pillarMat);
  pillar.position.y = 3;
  g.add(pillar);
  const core = new Mesh(new CylinderGeometry(0.08, 0.1, 6, 12, 1, true), pillarMat);
  core.position.y = 3;
  g.add(core);
  // snowflakes: one on the ground, three turning as they rise through the pillar
  const flakeMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    uniforms: { uTime: time },
    vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vP;
      float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
      void main() {
        vec2 p = vP;
        float r = length(p), a = atan(p.y, p.x);
        float S = 3.14159265 / 6.0;
        float k = floor(a / S + 0.5);
        float c = cos(-k * S), s = sin(-k * S);
        vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
        q.y = abs(q.y);
        float d = min(seg(q, vec2(0.0), vec2(0.92, 0.0)), min(seg(q, vec2(0.45, 0.0), vec2(0.6, 0.13)), seg(q, vec2(0.68, 0.0), vec2(0.78, 0.09))));
        d = min(d, abs(r - 0.25));
        float line = smoothstep(0.03, 0.0, d);
        vec3 col = mix(vec3(0.4, 0.95, 1.3), vec3(1.3, 0.55, 0.9), smoothstep(0.2, 0.9, r));
        gl_FragColor = vec4(col * (line * 1.8 + exp(-r * 3.0) * 0.25) * smoothstep(1.0, 0.9, r), 1.0);
      }`,
  });
  const flakeGeo = new PlaneGeometry(2, 2);
  const ground = new Mesh(flakeGeo, flakeMat);
  ground.rotation.x = -Math.PI / 2;
  ground.scale.setScalar(1.3);
  ground.position.y = 0.03;
  ground.userData.spin = 0.2;
  g.add(ground);
  for (let i = 0; i < 3; i++) {
    const f = new Mesh(flakeGeo, flakeMat);
    f.scale.setScalar(0.32 - i * 0.05);
    f.position.y = 1.2 + i * 1.5;
    f.userData.spin = 0.8 + i * 0.4;
    g.add(f);
  }
  return g;
}

/**
 * The memory look on a loaded material: its colour texture kept, softened and
 * faintly self-lit, a pink↔cyan fresnel rim, a slow pulse; translucent but drawn
 * front-faces-only (with the depth pre-pass in loadAkazaKoyukiModel).
 */
function memoryMaterial(src, time, opacity) {
  const map = src?.map ?? null;
  const mat = new MeshStandardMaterial({
    map,
    color: new Color(1, 1, 1),
    normalMap: src?.normalMap ?? null,
    roughness: 0.88,
    metalness: 0.0,
    emissive: new Color(1, 1, 1),
    emissiveMap: map, // glows softly in its own colours
    emissiveIntensity: 0.32,
    transparent: true,
    opacity,
    depthWrite: false,
    depthFunc: LessEqualDepth,
  });
  if (mat.normalMap) mat.normalScale.set(0.35, 0.35); // smooth over small mesh flaws
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.uPink = { value: new Color('#ffb7d5') };
    shader.uniforms.uCyan = { value: new Color('#9be8ff') };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vMemY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMemY = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec3 uPink;\nuniform vec3 uCyan;\nvarying float vMemY;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          float pulse = 0.82 + 0.18 * sin(uTime * 1.3);
          totalEmissiveRadiance *= pulse;
          float fres = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.6);
          float sway = 0.5 + 0.5 * sin(vMemY * 3.5 - uTime * 0.7 + normal.x * 1.5);
          vec3 rim = mix(uPink, uCyan, sway);
          totalEmissiveRadiance += rim * fres * (1.7 + 0.5 * sin(uTime * 1.3 + 1.0));
        }`,
      );
  };
  return mat;
}

/** Pink and cyan motes rising slowly around the base of the memory. */
function memoryMotes(time, radius, height) {
  const n = 70;
  const rnd = mulberry32(1225);
  const pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, r = radius * (0.6 + rnd() * 0.6);
    pos.set([Math.cos(a) * r, rnd() * height * 1.4, Math.sin(a) * r], i * 3);
    seed[i] = rnd();
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));
  const pts = new Points(
    g,
    new ShaderMaterial({
      uniforms: { uTime: time, uH: { value: height * 1.4 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uTime, uH;
        attribute float aSeed;
        varying float vA;
        varying float vSeed;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + uTime * (0.18 + aSeed * 0.22), uH);
          float sw = uTime * 0.5 + aSeed * 40.0;
          p.x += sin(sw) * 0.12;
          p.z += cos(sw * 1.3) * 0.12;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((2.0 + aSeed * 3.0) * 22.0 / max(-mv.z, 0.5), 0.0, 10.0);
          vA = smoothstep(0.0, 0.3, p.y / uH) * (1.0 - smoothstep(0.55, 1.0, p.y / uH)) * (0.5 + 0.5 * sin(uTime * 2.0 + aSeed * 60.0));
          vSeed = aSeed;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        varying float vSeed;
        void main() {
          float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
          vec3 col = mix(vec3(1.0, 0.72, 0.84), vec3(0.6, 0.91, 1.0), step(0.5, vSeed));
          gl_FragColor = vec4(col * a * vA * 1.6, 1.0);
        }`,
    }),
  );
  pts.frustumCulled = false;
  return pts;
}
