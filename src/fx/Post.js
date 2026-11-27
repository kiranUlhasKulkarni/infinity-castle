import { HalfFloatType, Vector2, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RENDER } from '../config.js';

/**
 * HDR pipeline (same recipe as the fireworks project): the scene renders to a
 * half-float MSAA target so shoji paper and lanterns can be 2–5× brighter than
 * white; UnrealBloomPass with a threshold near 1.0 makes only those glow while
 * the wood stays crisp and dark; ACES tone mapping; then a grade pass with
 * vignette, film grain, the Biwa's red flash, chromatic aberration and a
 * radial speed blur during freefall.
 */
const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAberration: { value: 0 },
    uZoom: { value: 0 },
    uFlash: { value: 0 },
    uSlash: { value: 0 }, // Moon Breathing: a violet-white flash frame on each strike
    uCold: { value: 0 },
    uMoon: { value: 0 },
    uWipe: { value: 0 }, // 0..1 portal transition coverage
    uWipeMode: { value: 0 }, // 0 snowflake dissolve (into the memory), 1 water ripple (out of the well)
    uRes: { value: new Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uAberration, uZoom, uFlash, uSlash, uCold, uMoon, uWipe, uWipeMode;
    uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 sampleCA(vec2 uv, vec2 off) {
      return vec3(texture2D(tDiffuse, uv + off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - off).b);
    }
    void main() {
      vec2 c = vUv - 0.5;
      float r = length(c);
      vec2 uv = vUv;
      if (uWipe > 0.001 && uWipeMode > 0.5) {
        // well water: the picture ripples outward from the centre
        float rr = length(c * vec2(uRes.x / uRes.y, 1.0));
        uv += normalize(c + 1e-4) * sin(rr * 55.0 - uTime * 14.0) * 0.012 * uWipe;
      }
      vec2 off = c * (0.0025 + uAberration) * r * 2.0;
      vec3 col = sampleCA(uv, off);
      if (uZoom > 0.001) {
        vec3 acc = col;
        for (int i = 1; i < 7; i++) {
          float k = float(i) / 6.0;
          acc += sampleCA(vUv - c * uZoom * 0.09 * k, off);
        }
        col = mix(col, acc / 7.0, smoothstep(0.08, 0.45, r));
      }
      // warm grade: lift the blacks toward ink-brown, keep highlights golden
      // (Doma's room: a cold grade, blacks sink to blue-black)
      col = mix(col, col * mix(vec3(1.04, 0.97, 0.9), vec3(0.86, 0.98, 1.12), uCold), 0.6);
      // (Kokushibo's hall: violet shadows, crimson highlights)
      col = mix(col, col * vec3(1.06, 0.84, 1.04), uMoon * 0.6);
      col *= mix(1.0, smoothstep(0.92, 0.18, r), 0.78);
      col += vec3(1.0, 0.12, 0.08) * uFlash * (0.35 + 0.65 * smoothstep(0.75, 0.0, r)) * 0.55;
      // the strike's flash frame: lifts the whole picture toward violet-white for a few frames
      col = mix(col, col * vec3(1.35, 1.2, 1.6) + vec3(0.42, 0.34, 0.6), uSlash * 0.5);
      col += (hash(vUv * uRes + fract(uTime * 7.13) * 100.0) - 0.5) * 0.035;
      if (uWipe > 0.001) {
        vec2 p = c * vec2(uRes.x / uRes.y, 1.0);
        float rr = length(p), a = atan(p.y, p.x);
        if (abs(uWipeMode - 1.0) > 0.5) {
          // mode 0: a twelve-armed snowflake of white-cyan light blooms out and fills the screen;
          // mode 2: the reverse reveal — the snowflake opens a hole from the centre outward
          float arms = pow(abs(cos(a * 6.0)), 10.0);
          float branch = pow(abs(cos(a * 18.0)), 24.0) * smoothstep(0.1, 0.4, rr);
          float shape = rr / (0.45 + 0.55 * arms + 0.25 * branch);
          float m, edge;
          if (uWipeMode < 0.5) {
            float front = uWipe * 2.3;
            m = smoothstep(front, front - 0.25, shape);
            edge = smoothstep(0.14, 0.0, abs(shape - front + 0.07)) * (1.0 - uWipe);
          } else {
            float hole = (1.0 - uWipe) * 2.3;
            m = smoothstep(hole - 0.25, hole, shape) * smoothstep(0.0, 0.25, uWipe);
            edge = smoothstep(0.14, 0.0, abs(shape - hole + 0.07)) * uWipe;
          }
          vec3 frost = mix(vec3(0.7, 0.94, 1.0), vec3(1.0), 0.5 + 0.5 * uWipe);
          col = mix(col, frost, m) + vec3(0.4, 0.85, 1.0) * edge * 0.7;
        } else {
          // sinking into the well: rings closing in, fading to deep water-dark
          float rings = 0.5 + 0.5 * sin(rr * 40.0 + uTime * 9.0);
          vec3 deep = mix(vec3(0.01, 0.03, 0.05), vec3(0.12, 0.3, 0.38), rings * (1.0 - uWipe) * 0.6);
          col = mix(col, deep, smoothstep(0.0, 1.0, uWipe));
        }
      }
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    const size = renderer.getDrawingBufferSize(new Vector2());
    const target = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    const b = RENDER.bloom;
    this.bloom = new UnrealBloomPass(new Vector2(size.x, size.y), b.strength, b.radius, b.threshold);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
    this.baseBloom = b.strength;
    this.cold = 0;
    this.moon = 0;
  }

  /**
   * Biome tint, 0 = warm castle, 1 = Doma's room: the bloom's mip tints swing
   * from amber to cyan (wide mips most, so the haze around every glow turns
   * icy) and the final grade cools.
   */
  setBiome(k, m = 0) {
    if (k === this.cold && m === this.moon) return;
    this.cold = k;
    this.moon = m;
    const tints = this.bloom.bloomTintColors;
    for (let i = 0; i < tints.length; i++) {
      const w = k * (0.6 + 0.1 * i), v = m * (0.5 + 0.1 * i);
      // white (the warm look as it was) → cyan (Doma) / → crimson-violet (Kokushibo)
      tints[i].set(1 - 0.45 * w + 0.25 * v, 1 - 0.12 * w - 0.45 * v, 1 + 0.3 * w - 0.1 * v);
    }
    this.final.uniforms.uCold.value = k;
    this.final.uniforms.uMoon.value = m;
  }

  /** Portal transition: coverage 0..1; mode 0 snowflake bloom, 2 snowflake reveal (into the memory), 1 ripple (out of the well). */
  setWipe(k, mode) {
    this.final.uniforms.uWipe.value = k;
    this.final.uniforms.uWipeMode.value = mode;
  }

  setSize(w, h, pr) {
    // MSAA on a half-float target is expensive; at high pixel ratios it's barely visible
    const samples = pr > 1.3 ? 0 : 4;
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (rt.samples !== samples) {
        rt.samples = samples;
        rt.dispose();
      }
    }
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.final.uniforms.uRes.value.set(w * pr, h * pr);
  }

  render(dt, time, fx) {
    const u = this.final.uniforms;
    u.uTime.value = time;
    u.uAberration.value = fx.aberration;
    u.uZoom.value = fx.zoom;
    u.uFlash.value = fx.flash;
    const slash = this.slash ?? 0; // set by main.js from the Moon Breathing strike
    u.uSlash.value = slash;
    u.uAberration.value = fx.aberration + slash * 0.004;
    this.bloom.strength = this.baseBloom * (1 + fx.flash * 0.9 + slash * 0.85);
    this.composer.render(dt);
  }
}
