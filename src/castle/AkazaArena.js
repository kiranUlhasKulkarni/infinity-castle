import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Group, Mesh, PlaneGeometry, Points, ShaderMaterial, Vector3 } from 'three';
import { ARENA } from '../config.js';
import { mulberry32, wrapSigned } from '../utils/math.js';
import { castleUniforms, GLSL_COMMON } from './shaders.js';
import { akazaRemains } from './Aftermath.js';

/**
 * Akaza's arena: Destructive Death: Compass Needle glowing on the platform's
 * boards (layout.js builds the platform itself) — a twelve-pointed snowflake
 * compass drawn analytically in one fragment shader: twelve tapered needles of
 * alternating length with snowflake branches and diamond tips, an inner ring of ticks and a ring of jewels counter-rotating, a pulse
 * running outward. Blue-white embers drift up off it.
 *
 * Portal: standing on the centre for ARENA.chargeSeconds (1.2 s) fires
 * `onTrigger(centre)`; the pattern spins up and flares while it charges. After
 * coming back there's a cooldown so it doesn't fire again at once.
 */
/** Where Akaza's remains lie: compass angle atan2(z, x) and distance from the centre (m). */
const REMAINS_ANGLE = (-135 * Math.PI) / 180;
const REMAINS_RADIUS = 5.5;

export class AkazaArena {
  constructor(scene, { low = false } = {}) {
    this.period = [1, 1, 1];
    this.rec = null;
    this.copy = new Vector3();
    this.charge = 0;
    this.cooldown = 0;
    this.onTrigger = null;
    this.uniforms = { ...castleUniforms, uMinSize: { value: 0 }, uCharge: { value: 0 } };

    this.group = new Group();
    this.group.name = 'akaza-arena';
    this.group.visible = false;
    scene.add(this.group);

    const R = ARENA.compassRadius;
    // Akaza's remains sit on the compass's outer edge, on the bisector between a long
    // and a short needle (clear of the needle lines and of the posts at R + 1.6), across
    // the hub from where you arrive so they frame beyond it in the default view.
    const remainsAt = new Vector3(Math.cos(REMAINS_ANGLE) * REMAINS_RADIUS, 0, Math.sin(REMAINS_ANGLE) * REMAINS_RADIUS);
    this.uniforms.uRemains = { value: new Vector3(remainsAt.x / R, remainsAt.z / R, 0) };
    const plane = new PlaneGeometry(2 * R * 1.25, 2 * R * 1.25).rotateX(-Math.PI / 2);
    this.compass = new Mesh(
      plane,
      new ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec2 vP;
          varying vec3 vWorld;
          void main() {
            vP = position.xz / ${R.toFixed(2)};
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorld = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: /* glsl */ `
          ${GLSL_COMMON}
          uniform float uCharge;
          uniform vec3 uRemains;
          varying vec2 vP;
          varying vec3 vWorld;
          const float PI = 3.14159265;
          mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
          float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
          float lineMask(float d, float w) { float fw = fwidth(d); return 1.0 - smoothstep(w, w + fw * 1.5, d); }
          void main() {
            vec2 p = vP;
            float r = length(p);
            float a = atan(p.y, p.x);
            float spin = uTime * (0.12 + uCharge * 2.6);
            const float SECTOR = PI / 6.0;
            // the needle nearest this point, rotated onto +x
            float k = floor(a / SECTOR + 0.5);
            vec2 q = rot(-k * SECTOR) * p;
            float longN = mod(k, 2.0) < 0.5 ? 1.0 : 0.76;
            float L = 0.9 * longN;
            float w = 0.032 * (1.0 - clamp(q.x / L, 0.0, 1.0)) + 0.004;
            float needle = (q.x > 0.06 && q.x < L) ? lineMask(abs(q.y), w) : 0.0;
            float tip = lineMask(abs(q.x - L) * 0.7 + abs(q.y), 0.03);
            vec2 qa = vec2(q.x, abs(q.y));
            float br = lineMask(seg(qa, vec2(0.4 * longN, 0.0), vec2(0.4 * longN + 0.12, 0.11)), 0.006);
            br = max(br, lineMask(seg(qa, vec2(0.62 * longN, 0.0), vec2(0.62 * longN + 0.09, 0.08)), 0.005));
            br = max(br, lineMask(seg(qa, vec2(0.22, 0.0), vec2(0.28, 0.05)), 0.004));
            // rings
            // (no outer border: only the snowflake compass itself sits on the boards)
            float rings = lineMask(abs(r - 0.46), 0.0025);
            // inner ring of ticks (turning) and a ring of jewels (counter-turning)
            float ra = a + spin;
            float tk = (fract(ra / (PI / 12.0)) - 0.5) * (PI / 12.0) * r;
            float ticks = lineMask(abs(tk), 0.004) * step(0.3, r) * step(r, 0.38);
            ticks = max(ticks, max(lineMask(abs(r - 0.3), 0.003), lineMask(abs(r - 0.38), 0.003)));
            float rb = a - spin * 1.7;
            float d = mod(rb + SECTOR * 0.5, SECTOR) - SECTOR * 0.5;
            float jewels = lineMask(length(vec2(r - 0.2, r * d)), 0.02);
            // the snowflake at the very centre
            float core = max(lineMask(abs(r - 0.085), 0.004), lineMask(abs(q.y), 0.005) * step(q.x, 0.13) * step(0.0, q.x));
            float pattern = max(max(max(needle, tip), max(br, rings)), max(max(ticks, jewels), core));
            // a pulse running outward, faster while charging
            // the pulse rings run all the way out to the needle tips, fading as they reach the end
            float pr = fract(uTime * (0.3 + uCharge * 1.1)) * 0.95;
            float pulse = lineMask(abs(r - pr), 0.008) * (0.25 + uCharge) * (1.0 - smoothstep(0.7, 0.95, pr));
            float halo = exp(-r * 3.2) * 0.07 + exp(-abs(q.y) * 60.0) * step(q.x, L) * step(0.05, q.x) * 0.04;
            float shimmer = 0.85 + 0.15 * sin(uTime * 2.3 + r * 14.0 - a * 3.0);
            vec3 cyan = vec3(0.16, 0.72, 1.05), white = vec3(0.85, 1.05, 1.2);
            // the line cores burn white-hot (and bloom); everything else stays a clean ice-cyan
            float coreLine = max(needle, tip) * (1.0 - smoothstep(0.0, 0.9, r)) * 0.5;
            vec3 col = mix(cyan, white, coreLine + uCharge * 0.4) * (pattern * (1.0 + 1.4 * uCharge) * shimmer + pulse * 0.8 + halo * (1.0 + 3.0 * uCharge));
            // where the remains lie, the compass lines take on their embers: the needles
            // nearby go warm, and a faint arc of the edge runs through them
            vec2 dR = p - uRemains.xy;
            float nearR = exp(-dot(dR, dR) * 16.0);
            float rr = length(uRemains.xy), da = a - atan(uRemains.y, uRemains.x);
            da = mod(da + PI, 2.0 * PI) - PI;
            float arc = lineMask(abs(r - rr), 0.0025) * exp(-da * da * 30.0);
            float flick = 0.8 + 0.2 * sin(uTime * 3.1 + r * 9.0) * sin(uTime * 1.7);
            vec3 ember = vec3(1.25, 0.42, 0.2);
            col = mix(col, (col.r + col.g + col.b) * 0.45 * ember, nearR * 0.65) + ember * arc * 0.32 * flick;
            col *= 1.0 - smoothstep(1.02, 1.2, r);
            gl_FragColor = vec4(col * glowTransmit(vWorld), 1.0);
          }`,
      }),
    );
    this.compass.position.y = 0.03;
    this.compass.renderOrder = 4;
    this.group.add(this.compass);

    // drifting blue-white embers over the pattern
    const N = low ? 90 : 180;
    const rnd = mulberry32(808);
    const pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * R;
      pos.set([Math.cos(a) * rr, rnd() * 5, Math.sin(a) * rr], i * 3);
      seed[i] = rnd();
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));
    this.embers = new Points(
      g,
      new ShaderMaterial({
        uniforms: { uTime: castleUniforms.uTime, uCharge: this.uniforms.uCharge, uPixelRatio: { value: 1 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          uniform float uTime, uCharge, uPixelRatio;
          attribute float aSeed;
          varying float vA;
          void main() {
            vec3 p = position;
            float t = uTime * (0.5 + aSeed * 0.7) * (1.0 + uCharge * 2.0);
            p.y = mod(p.y + t, 5.0);
            float sw = uTime * 0.4 + aSeed * 30.0;
            p.xz = mat2(cos(sw * 0.2), sin(sw * 0.2), -sin(sw * 0.2), cos(sw * 0.2)) * p.xz;
            p.xz += vec2(sin(sw), cos(sw * 1.3)) * 0.25;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp((1.5 + aSeed * 2.5) * uPixelRatio * 20.0 / max(-mv.z, 0.5), 0.0, 8.0 * uPixelRatio);
            vA = smoothstep(0.0, 0.6, p.y) * (1.0 - smoothstep(3.2, 5.0, p.y)) * (0.5 + 0.5 * sin(uTime * 3.0 + aSeed * 50.0));
          }`,
        fragmentShader: /* glsl */ `
          uniform float uCharge;
          varying float vA;
          void main() {
            float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
            gl_FragColor = vec4(vec3(0.6, 0.88, 1.2) * a * vA * (0.9 + uCharge * 1.6), 1.0);
          }`,
      }),
    );
    this.embers.frustumCulled = false;
    this.group.add(this.embers);
    // what was left of Akaza: haori, trousers and prayer-bead bindings in an impact crater
    this.remains = akazaRemains(castleUniforms.uTime);
    // flush on the deck, its long side along the compass edge (local +x = the tangent)
    this.remains.position.copy(remainsAt);
    this.remains.rotation.y = -REMAINS_ANGLE - Math.PI / 2;
    this.group.add(this.remains);
  }

  setLayout(layout) {
    this.period = layout.period;
    this.rec = layout.arenas?.[0] ?? null;
    this.charge = 0;
  }

  copyNear(p, out = this.copy) {
    const [Px, Py, Pz] = this.period, c = this.rec.c;
    return out.set(p.x + wrapSigned(c[0] - p.x, Px), p.y + wrapSigned(c[1] - p.y, Py), p.z + wrapSigned(c[2] - p.z, Pz));
  }

  /** Is `p` on the arena's platform (its footprint, from just below the boards to well above them)? */
  inside(p) {
    if (!this.rec) return false;
    const c = this.copyNear(p, this._in ??= new Vector3());
    const h = this.rec.size / 2;
    return Math.abs(p.x - c.x) < h && Math.abs(p.z - c.z) < h && p.y - c.y > -1.5 && p.y - c.y < 8;
  }

  /** The compass centre (world) nearest `p`, or null. */
  centreNear(p) {
    return this.rec ? this.copyNear(p, new Vector3()) : null;
  }

  /**
   * hidden: the castle isn't being shown (Biwa morph, Koyuki's memory).
   * armed: the player may cross now (exploring, not mid-transition).
   */
  update(dt, camera, controller, hidden, armed, pixelRatio = 1) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!this.rec || hidden) {
      this.group.visible = false;
      this.charge = 0;
      this.uniforms.uCharge.value = 0;
      return;
    }
    const c = this.copyNear(camera.position);
    const far = c.distanceTo(camera.position) > 140;
    if (!far) this.remains.userData.smoulder.update(castleUniforms.uTime.value);
    this.group.visible = !far;
    this.group.position.copy(c);
    this.embers.material.uniforms.uPixelRatio.value = pixelRatio;
    // the portal: stand on the centre
    const p = controller.pos;
    const cc = this.copyNear(p, new Vector3());
    const onIt = armed && this.cooldown <= 0 && controller.grounded && Math.hypot(p.x - cc.x, p.z - cc.z) < ARENA.triggerRadius && Math.abs(p.y - cc.y) < 0.7;
    this.charge = onIt ? this.charge + dt : Math.max(0, this.charge - dt * 2);
    this.uniforms.uCharge.value = Math.min(1, this.charge / ARENA.chargeSeconds);
    if (this.charge >= ARENA.chargeSeconds) {
      this.charge = 0;
      this.onTrigger?.(cc);
    }
  }
}
