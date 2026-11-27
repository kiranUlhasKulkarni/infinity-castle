import './styles.css';
import { ACESFilmicToneMapping, Clock, Color, HemisphereLight, PerspectiveCamera, PointLight, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import Stats from 'three/examples/jsm/libs/stats.module.js';
import { ARENA, ATMOSPHERE, CAMERA, CASTLE, COMPANION, OPENING, POND, RENDER } from './config.js';
import { generateLayout } from './castle/layout.js';
import { buildBuckets } from './castle/buckets.js';
import { CastleMeshes, lampColor } from './castle/CastleMeshes.js';
import { LotusPonds } from './castle/LotusPond.js';
import { IceBuddha } from './castle/IceBuddha.js';
import { AkazaArena } from './castle/AkazaArena.js';
import { MoonHall } from './castle/MoonHall.js';
import { KoyukiMemory } from './memory/KoyukiMemory.js';
import { Collision } from './castle/Collision.js';
import { castleUniforms } from './castle/shaders.js';
import { Biped, rimUniform } from './player/Biped.js';
import { KANAO, TANJIRO } from './player/profiles.js';
import { CompanionAI } from './player/CompanionAI.js';
import { Controller } from './player/Controller.js';
import { Crows } from './fx/Crows.js';
import { Atmosphere } from './fx/Atmosphere.js';
import { Post } from './fx/Post.js';
import { AudioEngine } from './audio/AudioEngine.js';
import { Music } from './audio/Music.js';
import { MemoryMusic } from './audio/MemoryMusic.js';
import { BiwaDrop, fallDistance } from './BiwaDrop.js';
import { Estate, ROOM_RESERVE, roomLayout } from './Estate.js';

const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
// Touch screens get on-screen controls (loaded on demand); desktop gets none.
const TOUCH = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

/* ───────────── renderer / scene ───────────── */

const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = RENDER.exposure;
let pixelRatio = Math.min(RENDER.maxPixelRatio, window.devicePixelRatio || 1);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.domElement.className = 'scene';
document.getElementById('app').appendChild(renderer.domElement);

const scene = new Scene();
scene.background = new Color(ATMOSPHERE.background);
const camera = new PerspectiveCamera(CAMERA.fov, innerWidth / innerHeight, 0.08, 600);

/* ───────────── castle ───────────── */

// The castle is generated, uploaded and its shaders compiled behind the loading
// screen, with a landing pad exactly where the opening plunge will end — so
// nothing heavy happens mid-fall.
const SPAWN = new Vector3(0, 0, 0);
const FALL = fallDistance(OPENING.fallSeconds, 0, OPENING.terminal);
const PAD = [SPAWN.x, SPAWN.y - FALL - 2.4, SPAWN.z];
const layout = generateLayout({ seed: CASTLE.seed, anchor: PAD, shaftHeight: FALL + 14, reserve: [ROOM_RESERVE] });
layout.buckets = buildBuckets(layout.period, layout.colliders, layout.colliderCount); // ready before the landing
const castle = new CastleMeshes(scene, layout);
const collision = new Collision();
const estate = new Estate(scene); // the tatami room of the opening
const ponds = new LotusPonds(scene, renderer, { low: TOUCH }); // Doma's water + ice lotuses (the hall itself is castle geometry)
ponds.setLayout(layout);
const buddha = new IceBuddha(ponds); // Renge Bodhisattva at the back of the water + the Icicle Breath
const arena = new AkazaArena(scene, { low: TOUCH }); // Akaza's platform: the Compass Needle (portal)
arena.setLayout(layout);
const moonHall = new MoonHall(scene, { low: TOUCH }); // Kokushibo's ruined hall
moonHall.setLayout(layout);
const memory = new KoyukiMemory(scene, { low: TOUCH }); // Koyuki's memory (its own scene group)
// ready-to-use: window.loadAkazaKoyukiModel('/path/model.glb') swaps the statue in the memory's clearing
window.loadAkazaKoyukiModel = (url, opts) => memory.loadAkazaKoyukiModel(url, opts);
let castleLayout = layout; // the castle currently standing (its collision is restored from this)
collision.setLayout(roomLayout(layout.period, estate)); // phase 1: just the room

/* ───────────── lights for the (toon-shaded) character ───────────── */
// The castle has no real lights (shader lighting); Tanjiro gets a dim warm
// ambient plus two point lights that jump to the two nearest paper lanterns.
const hemi = new HemisphereLight(0x8a4a30, 0x1a0606, 1.1);
scene.add(hemi);
const lampLights = [new PointLight(0xff7a3a, 0, 16, 1.6), new PointLight(0xff7a3a, 0, 16, 1.6)];
lampLights.forEach((l) => scene.add(l));
const heroFill = new PointLight(0xffa060, 4, 9, 1.4);
scene.add(heroFill);

/* ───────────── everything else ───────────── */

const audio = new AudioEngine();
const music = new Music();
const memoryMusic = new MemoryMusic(); // Akaza's love theme, only inside Koyuki's memory
music.alsoPlaying = () => memoryMusic.playing; // the equalizer dances for either track
const character = new Biped(scene, TANJIRO);
const controller = new Controller(camera, renderer.domElement, character, collision);
controller.spawn(SPAWN);
controller.water = ponds; // wading in the Lotus Pond: ripples at his feet
controller.heading = controller.camYaw;
controller.locked = true; // the opening is a cinematic: look around, no walking
const kanao = new Biped(scene, KANAO);
const companion = new CompanionAI(kanao, controller.state, { ...COMPANION, collision });
controller.partner = companion.state; // plain data both ways: no module imports the other
ponds.actors = [controller.pos, companion.pos]; // the mist parts around their legs
companion.spawn(new Vector3(...COMPANION.spawn), controller.heading);
const atmosphere = new Atmosphere(scene);
atmosphere.estate = 1;
const crows = new Crows(scene, audio);
const post = new Post(renderer, scene, camera);
post.setSize(innerWidth, innerHeight, pixelRatio);

/* ───────────── touch controls (touch screens only) ───────────── */

let touch = null;
const canBiwa = () => phase === 'explore' && world === 'castle' && !biwa.active && !biwa.safe && controller.grounded && controller.interaction === 'none';
if (TOUCH) {
  import('./input/TouchControls.js').then(({ TouchControls }) => {
    touch = new TouchControls(controller, { onBiwa: () => canBiwa() && biwa.trigger('strum') });
    touch.visible = phase === 'explore';
  });
  // touch hints instead of keyboard ones
  document.getElementById('hint').innerHTML =
    '<span><b>Left thumb</b> move · push to the rim to run</span><span><b>Right side</b> drag to look</span><span><b>Buttons</b> jump · Kanao · Biwa</span>';
}

const shiftAll = (dx, dy, dz) => {
  controller.shift(dx, dy, dz);
  companion.shift(dx, dy, dz);
  crows.shift(dx, dy, dz);
};
const biwa = new BiwaDrop({
  controller,
  castle,
  collision,
  audio,
  onShift: shiftAll,
  seed: CASTLE.seed,
  onCommit: (next) => {
    castleLayout = next;
    ponds.setLayout(next);
    arena.setLayout(next);
    moonHall.setLayout(next);
  },
});

character.onStep = (speed) => {
  if (!controller.wading) audio.step(speed); // in the pond the strides splash instead (controller.onSplash)
};
controller.onSplash = (s) => audio.splash(s);
controller.onLand = (v) => {
  if (v > 7) audio.thud(Math.min(1, v / 40));
  if (v > 14) controller.fx.shake = Math.max(controller.fx.shake, Math.min(1.8, v / 25));
};
controller.onVoid = () => biwa.trigger('catch'); // there is no bottom: the castle catches you
// the 'K' moment: a warm glow of embers between them, at head height
const kissPoint = new Vector3();
function updateKissPoint() {
  const a = controller.pos, b = companion.pos;
  kissPoint.set((a.x + b.x) / 2, Math.max(a.y, b.y) + 1.42, (a.z + b.z) / 2);
}
controller.onKiss = () => {
  updateKissPoint();
  atmosphere.burst(kissPoint);
  audio.chime?.();
};

/* ───────────── opening: gate → estate → Biwa drop → castle ───────────── */

const gate = document.getElementById('gate');
const bar = document.getElementById('gate-bar');
const prompt = document.getElementById('gate-prompt');
const letterbox = document.getElementById('letterbox');
let entered = false;
let phase = 'gate'; // gate → estate → drop → explore
let phaseT = 0;

function startEstate() {
  phase = 'estate';
  phaseT = 0;
  castle.visible = false; // the castle must not exist yet
  estate.visible = true;
  atmosphere.estate = 1;
}

function drop() {
  if (phase !== 'estate') return;
  phase = 'drop';
  phaseT = 0;
  // the floor beneath them splits and slides apart; the castle is waiting below
  estate.openTrapdoor();
  controller.camCollide = true; // the lens stays under the room's ceiling, looking down the gap
  atmosphere.estate = 0;
  castle.visible = true;
  letterbox.classList.add('letterbox--on');
  biwa.trigger('intro', {
    layout,
    anchor: PAD,
    hold: OPENING.hold,
    fallSeconds: OPENING.fallSeconds,
    terminal: OPENING.terminal,
    onLanded: () => {
      phase = 'explore';
      controller.locked = false; // control returns
      if (touch) touch.visible = true;
      biwa.armed = true; // the hidden timer starts now
      letterbox.classList.remove('letterbox--on');
      const hint = document.getElementById('hint');
      hint.classList.add('hint--on');
      setTimeout(() => hint.classList.add('hint--fade'), 9000);
    },
  });
}
renderer.domElement.addEventListener('pointerdown', () => {
  if (phase === 'estate' && phaseT > 0.8) drop();
});
// both models load in parallel; the bar tracks the pair
const progress = [0, 0];
const showProgress = () => (bar.style.transform = `scaleX(${((progress[0] + progress[1]) / 2).toFixed(3)})`);
Promise.all([
  character.load((p) => ((progress[0] = p), showProgress())),
  kanao.load((p) => ((progress[1] = p), showProgress())).catch((err) => console.warn('[kanao] failed to load — continuing without her', err)),
])
  .then(async () => {
    // Pre-fling every castle block now, behind the gate, while the castle is
    // hidden: the drop itself then costs nothing but a visibility flip.
    castle.assemble(SPAWN, PAD, CASTLE.seed + 1, OPENING.fallSeconds - 0.7);
    ponds.warm(renderer, camera); // compile the water + both lotus looks now, not on first sight
    buddha.warm(renderer, scene, camera); // and both looks of the ice Buddha
    for (const g of [arena.group, moonHall.group]) g.visible = true;
    renderer.compile(scene, camera); // Akaza's compass, Kokushibo's ruins
    for (const g of [arena.group, moonHall.group]) g.visible = false;
    await memory.statueReady; // (the statue is small; it's usually already here)
    memory.warm(renderer, camera); // Koyuki's memory (with its fog)
    prewarmMemoryFrame(); // one real frame of it through the whole post chain, so the first portal doesn't hitch
    bar.style.transform = 'scaleX(1)';
    gate.classList.add('gate--ready');
    prompt.textContent = TOUCH ? 'Tap to enter' : 'Click to enter';
  })
  .catch((err) => {
    console.error('[character] failed to load', err);
    prompt.textContent = 'Could not load Tanjiro — click to enter anyway';
    gate.classList.add('gate--ready');
  });

function enter() {
  if (entered || !gate.classList.contains('gate--ready')) return;
  entered = true;
  audio.unlock(); // user gesture: audio may start now
  music.play();
  memoryMusic.init(); // inside the gesture, so it may start later
  controller.enabled = true;
  renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
  gate.classList.add('gate--leaving');
  setTimeout(() => gate.remove(), 2200);
  startEstate();
}
gate.addEventListener('click', enter);
window.addEventListener('keydown', (e) => {
  if (!entered && (e.code === 'Enter' || e.code === 'Space')) enter();
  if (DEBUG && e.code === 'KeyP' && phase === 'explore' && world === 'castle') window.__castle.toPond();
  if (DEBUG && e.code === 'KeyO' && phase === 'explore' && world === 'castle') window.__castle.toArena();
  if (DEBUG && e.code === 'KeyL' && phase === 'explore' && world === 'castle') window.__castle.toMoonHall();
  if (DEBUG && e.code === 'KeyB') {
    if (phase === 'estate') drop();
    else if (phase === 'explore') biwa.trigger('strum');
  }
});

/* ───────────── resize + adaptive resolution ───────────── */

function resize() {
  const w = innerWidth, h = innerHeight;
  if (!w || !h) return; // hidden / collapsed (a 0×0 size would poison the FOV with NaN)
  camera.aspect = w / h;
  // Portrait phones: widen the vertical FOV so the horizontal view stays ≥ ~62°
  // (a plain 62° vertical FOV would leave a ~30° keyhole at 9:19.5).
  const minH = (62 * Math.PI) / 180;
  const vForH = (2 * Math.atan(Math.tan(minH / 2) / camera.aspect) * 180) / Math.PI;
  controller.fovBase = Math.min(88, Math.max(CAMERA.fov, vForH));
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h);
  post.setSize(w, h, pixelRatio);
}
addEventListener('resize', resize);
// rotation: some mobile browsers report the new size a beat after the event
addEventListener('orientationchange', () => {
  resize();
  setTimeout(resize, 300);
});
window.visualViewport?.addEventListener('resize', resize);
resize();

let perfT = 0, perfFrames = 0, goodStreak = 0;
function adapt(dt, rawDt) {
  // a hidden / throttled tab says nothing about GPU load: start the window over
  if (document.hidden || rawDt > 0.2) {
    perfT = 0;
    perfFrames = 0;
    return;
  }
  perfT += dt;
  perfFrames++;
  if (perfT < 1.5) return;
  const fps = perfFrames / perfT;
  perfT = 0;
  perfFrames = 0;
  if (biwa.active) return; // judge on normal frames only
  if (fps < 48 && pixelRatio <= RENDER.minPixelRatio && !ponds.low) {
    ponds.low = true; // still struggling at the lowest resolution: drop the ice's transmission for good
    console.info('[pond] low frame rate: ice falls back to the cheaper material');
  }
  if (fps < 48 && pixelRatio > RENDER.minPixelRatio) {
    pixelRatio = Math.max(RENDER.minPixelRatio, pixelRatio - 0.25);
    goodStreak = 0;
    resize();
  } else if (fps > 58) {
    if (++goodStreak > 4 && pixelRatio < Math.min(RENDER.maxPixelRatio, devicePixelRatio || 1)) {
      pixelRatio = Math.min(RENDER.maxPixelRatio, pixelRatio + 0.25);
      goodStreak = 0;
      resize();
    }
  }
}

let stats = null;
if (params.has('stats')) {
  stats = new Stats();
  document.body.appendChild(stats.dom);
}

/* ───────────── loop ───────────── */

/** Phase 1: the room's paper andon lamps light it (same shader path as the castle). */
function estateLamps(p) {
  const list = estate.lamps.map((l) => ({ x: l.x, y: l.y, z: l.z, d2: l.distanceToSquared(p), id: 0 })).sort((a, b) => a.d2 - b.d2);
  const pos = castleUniforms.uLampPos.value, col = castleUniforms.uLampCol.value;
  for (let i = 0; i < pos.length; i++) {
    const l = list[i];
    if (l) {
      pos[i].set(l.x, l.y, l.z);
      col[i].set(1.0, 0.42, 0.14).multiplyScalar(2.0);
    } else {
      pos[i].set(0, -1e5, 0);
      col[i].set(0, 0, 0);
    }
  }
  return list;
}

/* ───────────── biome: the warm castle ↔ Doma's freezing hall ───────────── */
// Stepping into a Lotus Pond's hall lerps every light over POND.transitionSeconds:
// ambient (hemisphere + the shader's ambient field), the lantern point lights,
// the hero fill, the characters' rim light, the abyss haze, the bloom tint and
// the colour grade. Leaving lerps it all back.
const WARM = { sky: new Color(0x8a4a30), ground: new Color(0x1a0606), abyss: new Color(ATMOSPHERE.abyssGlow), hero: new Vector3(0.5, 0.21, 0.08), fill: new Color(1, 0.62, 0.38) };
const COLD = { sky: new Color(0x2c5878), ground: new Color(0x04101a), abyss: new Color(0x04162a), hero: new Vector3(0.1, 0.27, 0.48), fill: new Color(0.5, 0.78, 1.0), rim: new Color(0.42, 0.78, 1.0) };
// Kokushibo's hall: deep indigo ambient, blood-red bounce and rim light
const MOON = { sky: new Color(0x181040), ground: new Color(0x1a0205), abyss: new Color(0x0c0414), hero: new Vector3(0.09, 0.05, 0.24), fill: new Color(0.45, 0.32, 0.85), rim: new Color(1.0, 0.14, 0.18) };
let biome = 0; // 0..1, linear in time
let biomeK = 0; // eased
let moonB = 0, moonK = 0; // the same for Kokushibo's hall
const _lc = new Vector3();
function updateBiome(dt, p) {
  const exploring = phase === 'explore' && world === 'castle';
  const target = exploring && ponds.inside(p) >= 0 ? 1 : 0;
  biome += clampAbs(target - biome, dt / POND.transitionSeconds);
  biomeK = biome * biome * (3 - 2 * biome);
  const mt = exploring && moonHall.inside(p) ? 1 : 0;
  moonB += clampAbs(mt - moonB, dt / POND.transitionSeconds);
  moonK = moonB * moonB * (3 - 2 * moonB);
  const k = biomeK, m = moonK;
  castleUniforms.uBiome.value = k;
  castleUniforms.uMoon.value = m;
  castleUniforms.uAbyss.value.copy(WARM.abyss).lerp(COLD.abyss, k).lerp(MOON.abyss, m);
  castleUniforms.uHeroLight.value.lerpVectors(WARM.hero, COLD.hero, k).lerp(MOON.hero, m);
  hemi.color.copy(WARM.sky).lerp(COLD.sky, k).lerp(MOON.sky, m);
  hemi.groundColor.copy(WARM.ground).lerp(COLD.ground, k).lerp(MOON.ground, m);
  rimUniform.value.lerp(COLD.rim, k).lerp(MOON.rim, m); // (the Biwa sets the warm rim each frame)
  post.setBiome(k, m);
  castleUniforms.uIceFog.value = POND.iceFog * k; // frost haze only inside the hall
}

/* ───────────── Koyuki's memory: the portal ───────────── */
// castle → (snowflake dissolve) → memory → (well ripple) → castle. The castle's
// scene state (background, fog, exposure, light ranges) is saved on the way in
// and restored exactly on the way out; everything per-frame recomputes itself.
let world = 'castle'; // castle | toMemory | memoryIn | memory | toCastle | castleIn
const portal = { t: 0, centre: new Vector3(), heading: 0, saved: null };
// ~1.2 s in all: 0.45 s ease-in to white-cyan, the swap at the peak (no hold), 0.75 s ease-out reveal
const WIPE_IN = 0.45, WIPE_OUT = 0.75;
const easeIn = (k) => k * k;
const easeOut = (k) => 1 - (1 - k) * (1 - k);
const caption = document.createElement('div');
caption.className = 'caption';
document.body.appendChild(caption);
function showCaption(text) {
  caption.textContent = text;
  caption.classList.remove('caption--on');
  void caption.offsetWidth;
  caption.classList.add('caption--on');
}
const setCastleShown = (v) => {
  for (const k of Object.keys(castle.cats)) castle.cats[k].mesh.visible = v;
  crows.mesh.visible = v;
  atmosphere.sky.visible = v;
  atmosphere.embers.visible = v;
};
arena.onTrigger = (centre) => {
  if (world !== 'castle' || biwa.active) return;
  world = 'toMemory';
  portal.t = 0;
  portal.centre.copy(centre);
  portal.heading = controller.heading;
  controller.locked = true;
  audio.chime?.();
};
function enterMemory() {
  portal.saved = {
    background: scene.background,
    fog: scene.fog,
    exposure: renderer.toneMappingExposure,
    hemi: hemi.intensity,
    lamps: lampLights.map((l) => [l.distance, l.decay, l.intensity]),
    fill: [heroFill.intensity, heroFill.distance],
  };
  scene.background = memory.background;
  scene.fog = memory.fog;
  renderer.toneMappingExposure = RENDER.exposure * 1.05;
  setCastleShown(false);
  memory.group.visible = true;
  collision.setLayout(memory.layout);
  controller.spawn(memory.spawn);
  controller.heading = controller.camYaw = Math.PI; // toward the dojo
  controller.camPitch = 0.12;
  companion.spawn(memory.spawn.clone().add(new Vector3(1.3, 0, 0.8)), Math.PI);
  lampLights[0].distance = 18;
  lampLights[1].distance = 140;
  heroFill.intensity = 3;
  showCaption('恋雪 — Koyuki’s memory');
  // the castle's music and wind fade out; Akaza's theme rises from 0:16
  music.fadeTo(0, 0.8);
  audio.ambient?.(0);
  memoryMusic.enter();
  memory.startShow(); // a fresh fireworks show each visit
}
function exitMemory() {
  const sv = portal.saved;
  scene.background = sv.background;
  scene.fog = sv.fog;
  renderer.toneMappingExposure = sv.exposure;
  hemi.intensity = sv.hemi;
  lampLights.forEach((l, i) => ([l.distance, l.decay, l.intensity] = sv.lamps[i]));
  [heroFill.intensity, heroFill.distance] = sv.fill;
  memory.group.visible = false;
  setCastleShown(true);
  collision.setLayout(castleLayout);
  // back beside the Compass Needle (not on it), facing it
  const c = portal.centre;
  const a = portal.heading + Math.PI;
  const at = new Vector3(c.x + Math.sin(a) * ARENA.returnOffset, c.y + 0.05, c.z + Math.cos(a) * ARENA.returnOffset);
  controller.spawn(at);
  controller.heading = controller.camYaw = Math.atan2(c.x - at.x, c.z - at.z);
  companion.spawn(at.clone().add(new Vector3(Math.cos(a) * 1.2, 0, -Math.sin(a) * 1.2)), controller.heading);
  arena.cooldown = ARENA.cooldown;
  arena.charge = 0;
}
function updatePortal(dt) {
  if (world === 'castle') return;
  portal.t += dt;
  const kIn = Math.min(1, portal.t / WIPE_IN), kOut = Math.min(1, portal.t / WIPE_OUT);
  if (world === 'toMemory') {
    post.setWipe(easeIn(kIn), 0);
    if (kIn >= 1) (enterMemory(), (world = 'memoryIn'), (portal.t = 0), post.setWipe(1, 2));
  } else if (world === 'memoryIn') {
    post.setWipe(1 - easeOut(kOut), 2);
    if (kOut >= 1) (post.setWipe(0, 0), (world = 'memory'), (controller.locked = false));
  } else if (world === 'memory') {
    if (memory.atWell(controller.pos)) {
      world = 'toCastle';
      portal.t = 0;
      controller.locked = true;
      audio.splash?.(1);
      memoryMusic.exit(); // 0.8 s down to silence, then paused
      memory.stopShow();
      music.fadeTo(1, 1.4);
      audio.ambient?.(1);
    }
  } else if (world === 'toCastle') {
    post.setWipe(easeIn(kIn), 1);
    if (kIn >= 1) (exitMemory(), (world = 'castleIn'), (portal.t = 0));
  } else if (world === 'castleIn') {
    post.setWipe(1 - easeOut(kOut), 1);
    if (kOut >= 1) (post.setWipe(0, 1), (world = 'castle'), (controller.locked = false));
  }
}
const inMemory = () => world === 'memoryIn' || world === 'memory' || world === 'toCastle';

/**
 * Behind the loading screen: show the memory for one real frame through the full
 * render + bloom + grade chain (shell sparks included), then put everything back.
 * Drivers finish some GPU work only on a program's first real draw; doing it here
 * keeps the very first trip through the portal as smooth as every later one.
 */
function prewarmMemoryFrame() {
  const keep = { bg: scene.background, fog: scene.fog, crows: crows.mesh.visible, sky: atmosphere.sky.visible, embers: atmosphere.embers.visible };
  const castleVis = Object.keys(castle.cats).map((k) => castle.cats[k].mesh.visible);
  scene.background = memory.background;
  scene.fog = memory.fog;
  setCastleShown(false);
  memory.group.visible = true;
  memory.startShow();
  memory.update(1 / 60, 3, camera, pixelRatio);
  post.render(1 / 60, time, biwa.fx);
  memory.stopShow();
  memory.group.visible = false;
  Object.keys(castle.cats).forEach((k, i) => (castle.cats[k].mesh.visible = castleVis[i]));
  crows.mesh.visible = keep.crows;
  atmosphere.sky.visible = keep.sky;
  atmosphere.embers.visible = keep.embers;
  scene.background = keep.bg;
  scene.fog = keep.fog;
}

/** Koyuki's memory lights: moonlit hemisphere, a soft warm light over the statue, fireworks flashing the yard. */
function memoryLights(p) {
  const L = memory.lighting, f = memory.flash;
  hemi.color.copy(L.sky);
  hemi.groundColor.copy(L.ground);
  hemi.intensity = L.hemi + f.k * 0.15;
  lampLights[0].position.copy(memory.anchorLight);
  lampLights[0].color.setRGB(1.0, 0.82, 0.8);
  lampLights[0].intensity = 7 * (0.9 + 0.1 * Math.sin(time * 1.3));
  const m = Math.max(f.color.r, f.color.g, f.color.b, 1e-3);
  lampLights[1].position.copy(f.pos);
  lampLights[1].color.setRGB(f.color.r / m, f.color.g / m, f.color.b / m);
  lampLights[1].intensity = 150 * f.k;
  tmp.set(Math.sin(controller.camYaw), 0, Math.cos(controller.camYaw));
  heroFill.position.set(p.x - tmp.x * 1.6, p.y + 2.3, p.z - tmp.z * 1.6);
  heroFill.color.copy(L.fill);
  rimUniform.value.setRGB(1.0, 0.72, 0.62);
}
const clampAbs = (v, m) => Math.max(-m, Math.min(m, v));

// Kanao wades too: rings at her feet (her speed from her motion)
const kanaoPrev = new Vector3();
let kanaoRippleT = 0;
function kanaoWade(dt) {
  const q = companion.pos;
  const sp = kanaoPrev.distanceTo(q) / Math.max(dt, 1e-3);
  kanaoPrev.copy(q);
  const lvl = ponds.level(q);
  if (lvl === null || lvl <= q.y + 0.02 || sp > 30) return;
  kanaoRippleT -= dt;
  if (kanaoRippleT > 0) return;
  const moving = sp > 0.4;
  kanaoRippleT = moving ? Math.min(0.42, Math.max(0.18, 1.6 / (sp + 2))) : 1.6;
  ponds.ripple(q.x, q.z, moving ? Math.min(0.7, 0.28 + sp * 0.05) : 0.14);
}

/**
 * A Moon Breathing slash lights the hall as it passes: the nearest lantern's slot in the
 * castle shader (slot 0) and lampLights[0] are borrowed for the flash — no new lights, so
 * no material recompiles. The lantern takes its slot back as the flash fades.
 */
const _slw = new Vector3();
let slashLampDist = 0;
function slashLight(shown) {
  const L = moonHall.slicer.fx.light;
  const lamp = lampLights[0];
  if (shown && L.k > 0.01) {
    _slw.copy(L.pos).add(moonHall.group.position);
    castleUniforms.uLampPos.value[0].copy(_slw);
    castleUniforms.uLampCol.value[0].set(L.color.r, L.color.g, L.color.b).multiplyScalar(9 * L.k);
    if (!slashLampDist) slashLampDist = lamp.distance;
    lamp.distance = 45;
    lamp.position.copy(_slw);
    lamp.color.copy(L.color);
    lamp.intensity = Math.max(lamp.intensity, 45 * L.k);
  } else if (slashLampDist) {
    lamp.distance = slashLampDist;
    slashLampDist = 0;
  }
}

const clock = new Clock();
let time = 0;
const tmp = new Vector3();

function frame() {
  const rawDt = clock.getDelta();
  if (DEBUG && window.__castle?.frozen) post.render(0, time, biwa.fx); // debug: hold the frame still
  else step(Math.min(rawDt, 1 / 20), rawDt);
  requestAnimationFrame(frame);
}

function step(dt, rawDt) {
  time += dt;
  castleUniforms.uTime.value = time;

  if (phase === 'estate') {
    phaseT += dt;
    if (phaseT > OPENING.estateSeconds) drop();
  } else if (phase === 'drop') {
    phaseT += dt;
    if (phaseT > 1.1) controller.camCollide = false;
    if (phaseT > 1.6 && estate.visible) estate.visible = false; // the room is far above now
  }
  estate.update(dt);
  biwa.update(dt);
  controller.update(dt);
  if (kanao.ready) companion.update(dt);

  // lights follow Tanjiro and the lanterns around him
  const p = controller.pos;
  updatePortal(Math.min(rawDt, 0.1)); // real time: a hitch can't stretch the transition
  memoryMusic.muted = music.muted;
  audio.setMuted?.(music.muted); // the sound toggle mutes the synthesised effects too
  memoryMusic.update(Math.min(rawDt, 0.1));
  updateBiome(dt, p);
  // Safe zones: Doma's hall, Kokushibo's hall, Akaza's arena (and Koyuki's memory). The Biwa
  // timer holds while you're inside one and resumes the moment you step back into the castle.
  biwa.safe = phase === 'explore' && (world !== 'castle' || ponds.inside(p) >= 0 || moonHall.inside(p) || arena.inside(p));
  if (inMemory()) {
    // the castle is hidden and paused; only the memory runs
    memory.update(dt, time, camera, pixelRatio);
    memoryLights(p);
    ponds.update(dt, camera, true);
    arena.update(dt, camera, controller, true, false, pixelRatio);
    moonHall.update(dt, camera, time, true);
    post.slash = 0;
    controller.fx.fovKick = 0;
    post.render(dt, time, biwa.fx);
    adapt(dt, rawDt);
    stats?.update();
    return;
  }
  const castleShown = castle.visible && !biwa.active;
  ponds.update(dt, camera, biwa.active || !castle.visible); // the water drains the instant the Biwa sounds
  if (kanao.ready) kanaoWade(dt);
  buddha.update(dt, camera, controller, audio, time); // its 15 s loop only runs while he's near a hall
  arena.update(dt, camera, controller, !castleShown, phase === 'explore' && world === 'castle', pixelRatio);
  moonHall.update(dt, camera, time, !castleShown, p, audio);
  if (moonHall.quake > 0) controller.fx.shake = Math.max(controller.fx.shake, 2.3 * moonHall.quake * moonHall.quake); // the earthquake: a jolt on every slam, ~2 s in all, tapering to nothing
  // Moon Breathing strikes: a crisp, fast jolt, an FOV punch and a violet-white flash frame (look direction untouched)
  const slashFx = moonHall.slicer.fx;
  if (slashFx.shake > 0.01) controller.fx.shake = Math.max(controller.fx.shake, 1.7 * slashFx.shake);
  controller.fx.fovKick = slashFx.fov;
  post.slash = slashFx.flash;
  castleUniforms.uHeroPos.value.set(p.x, p.y + 2.4, p.z);
  const near = phase === 'estate' || phase === 'gate' ? estateLamps(p) : castle.updateLamps(p);
  const lampsOn = phase === 'estate' || phase === 'gate' || !castle.busy; // castle lamps dim while it rearranges
  castleUniforms.uLampFade.value += ((lampsOn ? 1 : 0) - castleUniforms.uLampFade.value) * Math.min(1, dt * 4);
  for (let i = 0; i < lampLights.length; i++) {
    const l = near[i];
    if (l && lampsOn) {
      lampLights[i].position.set(l.x, l.y, l.z);
      const c = lampColor(l.cold, biomeK * 0.55, _lc, moonK * 0.6);
      const m = Math.max(c.x, c.y, c.z);
      lampLights[i].color.setRGB(c.x / m, c.y / m, c.z / m);
      // fade a lantern's light as anyone gets close, so no one stands in a blown-out hot spot
      const dT = lampLights[i].position.distanceTo(p);
      const dK = kanao.ready ? lampLights[i].position.distanceTo(companion.pos) : 99;
      const near2 = Math.min(1, (Math.min(dT, dK) / 3) ** 2);
      const target = (l.cold === 1 ? 5 : l.cold ? 4 : 18) * near2 * castleUniforms.uLampFade.value; // the lotus / hall glows are a softer wash
      lampLights[i].intensity += (target - lampLights[i].intensity) * Math.min(1, dt * 6);
    } else lampLights[i].intensity *= 0.9;
  }
  slashLight(castleShown);
  tmp.set(Math.sin(controller.camYaw), 0, Math.cos(controller.camYaw));
  heroFill.position.set(p.x - tmp.x * 1.6, p.y + 2.3, p.z - tmp.z * 1.6);
  heroFill.color.copy(WARM.fill).lerp(COLD.fill, biomeK).lerp(MOON.fill, moonK);
  heroFill.color.g -= 0.4 * biwa.fx.flash;
  heroFill.color.b -= 0.25 * biwa.fx.flash;

  if (touch) touch.biwaReady = canBiwa();
  crows.update(dt, p, camera, time);
  updateKissPoint();
  atmosphere.update(camera, biwa.fx.fall, pixelRatio, dt);
  post.render(dt, time, biwa.fx);
  adapt(dt, rawDt);
  stats?.update();
}
requestAnimationFrame(frame);

// handy for debugging from the console
if (DEBUG) {
  window.__castle = { scene, camera, renderer, post, controller, character, kanao, companion, estate, castle, collision, biwa, crows, music, memoryMusic, audio, ponds, buddha, arena, moonHall, memory };
  const placeNear = (c, dx, dz, face) => {
    controller.spawn(new Vector3(c.x + dx, c.y + 0.05, c.z + dz));
    controller.heading = controller.camYaw = face;
    companion.spawn(new Vector3(c.x + dx + 1.2, c.y + 0.05, c.z + dz), face);
  };
  // Akaza's arena: beside the Compass Needle, facing it (O key); Kokushibo's hall (L key)
  window.__castle.toArena = () => {
    const c = arena.centreNear(controller.pos);
    if (c) placeNear(c, 0, 5, Math.PI);
    return c;
  };
  window.__castle.toMoonHall = () => {
    const c = moonHall.centreNear(controller.pos);
    if (c) placeNear(c, 0, 9, Math.PI);
    return c;
  };
  window.__castle.world = () => world;
  // jump to the nearest Lotus Pond (on its engawa, facing the bridge); also the P key
  window.__castle.toPond = () => {
    const n = ponds.nearest(controller.pos);
    if (!n) return null;
    const { center, pond } = n;
    const at = new Vector3(center.x - pond.size / 2 + pond.engawa / 2, center.y + 0.05, center.z + 4);
    controller.pos.copy(at);
    controller.vel.set(0, 0, 0);
    controller.heading = controller.camYaw = Math.PI / 2; // facing +x, across the water
    companion.spawn(at.clone().add(new Vector3(0, 0, 1.2)), controller.heading);
    return center;
  };
  window.__castle.biome = () => biomeK;
  // run n frames synchronously (testing when the tab is throttled); returns the phase
  window.__castle.tick = (n = 1, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) step(dt, dt);
    return phase;
  };
  window.__castle.setPixelRatio = (p) => {
    pixelRatio = p;
    resize();
  };
}
