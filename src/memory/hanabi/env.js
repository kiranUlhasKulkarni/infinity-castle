import { Color, Vector3 } from 'three';

/*
 * The few things the fireworks engine (copied from the ../fireworks project, which
 * stays untouched) needs from its old home, re-homed for Koyuki's memory:
 * world constants, timing, the seeded RNG, the uniforms shared by its materials,
 * the GLSL helpers and the burst-flash slots.
 */

/** Launch pads sit on the memory's ground (the yard is at y = 0). */
export const WORLD = { groundY: 0 };
export const TIMING = { fadeOutSeconds: 3 };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

/**
 * Every burst registers a short-lived "flash". The four strongest flashes are
 * fed to the city/roof/water/smoke shaders as uniforms, and the strongest one
 * also drives a real directional light so the couple gets colored rim light.
 */
export const MAX_FLASHES = 4;
const FLASH_GAIN = 2.6;
const DECAY = 3.2;

const slots = Array.from({ length: MAX_FLASHES }, () => ({
  pos: new Vector3(),
  color: new Color(),
  t0: -1e9,
  power: 0,
}));

export const flashUniforms = {
  uFlashPos: { value: Array.from({ length: MAX_FLASHES }, () => new Vector3(0, -1e4, 0)) },
  uFlashColor: { value: Array.from({ length: MAX_FLASHES }, () => new Vector3()) },
  uFlashRadius: { value: 170 },
  uFlashSky: { value: new Vector3() },
};

function levelOf(slot, time) {
  const age = time - slot.t0;
  if (age < 0) return 0;
  const attack = Math.min(1, age / 0.05);
  return slot.power * attack * Math.exp(-age * DECAY);
}

export function addFlash(pos, rgb, power, time) {
  let best = slots[0];
  let bestLevel = Infinity;
  for (const s of slots) {
    const l = levelOf(s, time);
    if (l < bestLevel) {
      bestLevel = l;
      best = s;
    }
  }
  best.pos.set(pos[0], pos[1], pos[2]);
  best.color.setRGB(rgb[0], rgb[1], rgb[2]);
  best.t0 = time;
  best.power = power;
}

const strongest = { pos: new Vector3(), color: new Color(), level: 0 };

/** Updates the shader uniforms; returns the strongest flash this frame. */
export function updateFlashes(time) {
  strongest.level = 0;
  const sky = flashUniforms.uFlashSky.value.set(0, 0, 0);
  slots.forEach((s, i) => {
    const level = levelOf(s, time);
    flashUniforms.uFlashPos.value[i].copy(s.pos);
    flashUniforms.uFlashColor.value[i].set(s.color.r, s.color.g, s.color.b).multiplyScalar(level * FLASH_GAIN);
    sky.x += s.color.r * level;
    sky.y += s.color.g * level;
    sky.z += s.color.b * level;
    if (level > strongest.level) {
      strongest.level = level;
      strongest.pos.copy(s.pos);
      strongest.color.copy(s.color);
    }
  });
  return strongest;
}


/** Uniforms shared by the spark and smoke materials (their own clock and a thin haze, not the scene's fog). */
export const sharedUniforms = {
  uTime: { value: 0 },
  uFogColor: { value: new Color('#1a1426') },
  uFogDensity: { value: 0.0021 },
  uDim: { value: 1 },
  uIgnite: { value: 1e5 },
  ...flashUniforms,
};

/** GLSL snippets shared by the custom materials. */
export const GLSL_COMMON = /* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uDim;
  uniform float uIgnite;
  uniform vec3 uFlashPos[4];
  uniform vec3 uFlashColor[4];
  uniform float uFlashRadius;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }
  // 0 → 1 as the intro ignition wave passes this point (with a bright leading edge).
  float igniteAt(vec2 xz) {
    float d = length(xz);
    float lit = 1.0 - smoothstep(uIgnite - 40.0, uIgnite, d);
    float edge = exp(-pow((uIgnite - 18.0 - d) / 16.0, 2.0));
    return lit * (1.0 + 0.9 * edge);
  }
  vec3 applyFog(vec3 c, float dist) {
    float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    return mix(c, uFogColor, f);
  }
  // Diffuse light from the (up to 4) live firework bursts.
  vec3 flashLight(vec3 p, vec3 n) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec3 L = uFlashPos[i] - p;
      float d2 = dot(L, L);
      L *= inversesqrt(max(d2, 1e-4));
      float att = 1.0 / (1.0 + d2 / (uFlashRadius * uFlashRadius));
      sum += uFlashColor[i] * att * (0.25 + 0.75 * max(dot(n, L), 0.0));
    }
    return sum;
  }
`;
