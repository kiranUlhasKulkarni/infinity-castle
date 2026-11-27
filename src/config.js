/**
 * ──────────────────────────────────────────────────────────────────────────
 *  Everything you're likely to want to tweak lives in this one file.
 * ──────────────────────────────────────────────────────────────────────────
 */

/**
 * The castle is one procedurally generated block of architecture that repeats
 * forever in x, y and z (a 3-torus). Every instance is wrapped to the copy
 * nearest the camera in the vertex shader, so the labyrinth is endless in all
 * six directions at zero CPU cost. Fog hides the seam long before it's visible.
 */
export const CASTLE = {
  seed: 1907, // change for a different castle
  // Big cells → sprawling contiguous decks (26–38 m) linked by wide bridges and stairs.
  cell: [44, 12, 44], // metres per generation cell (x, y, z); one 'storey' of the castle is 12 m
  cells: [6, 18, 6], // cells per period → period = cell × cells (264 × 216 × 264 m)
  deckSize: [26, 38], // upright deck width / depth range (m)
  emptyChance: 0.06, // cells left as void (open shafts you can see across)
  uprightChance: 0.72, // compounds with normal gravity (walkable); the rest are Escher-rotated
  linkChance: 0.97, // neighbouring decks joined by a bridge / stairs
  bridgeWidth: 3.6,
  stairWidth: 3.0,
  hallChance: 0.5, // open tatami halls on the big decks
  decorBeams: 110, // huge beams / stair flights crossing the void at impossible angles
  cullRadius: 150, // instances beyond this (fully fogged) are skipped in the vertex shader
  shojiBrightness: 0.7, // shoji window brightness multiplier (0.7 = the requested −30%)
};

/** Fog / void. Fog colour is pure black; emissive paper fades slower than wood. */
export const ATMOSPHERE = {
  background: '#020103',
  fogDensity: 0.0128, // exp² fog for wood (≈ 95% fogged at 135 m)
  glowFogDensity: 0.0092, // exp² fog for glowing shoji & lanterns (they read further away)
  abyssGlow: '#3a0a0c', // faint crimson haze deep below (the castle's heart)
};

/** Character. The GLB lives in the project root; Vite copies it on build. */
export const CHARACTER = {
  url: new URL('../tanjiro_arena_of_valor.glb', import.meta.url).href,
  height: 1.68, // metres; the model is auto-scaled to this
  hideWeapon: false, // true hides the Nichirin blade
  outline: 0.012, // ink outline thickness (world metres)
};

/** Kanao, the companion who follows Tanjiro (model copied from ../fireworks). */
export const COMPANION = {
  url: new URL('../kanao.glb', import.meta.url).href,
  height: 1.63,
  followDistance: 1.1, // metres of path she keeps behind him (right on his heels)
  personalSpace: 0.78, // never closer than this to him in a straight line (no clipping into his mesh)
  maxSpeed: 10.5, // a touch faster than his sprint, so she catches up
  spawn: [-1.7, 0, 0.7], // on the trapdoor beside him at the start
};

/** Third-person controller + physics. */
export const CONTROLLER = {
  walkSpeed: 4.2,
  runSpeed: 8.6, // Shift
  accel: 9, // how quickly speed builds toward the input direction (1/s)
  friction: 3.6, // how quickly he glides to a halt when keys are released (1/s) — lower = more inertia
  airControl: 0.3, // fraction of accel/friction available in the air
  turnRate: 12, // how quickly Tanjiro turns to face his heading (1/s)
  jumpSpeed: 6.4,
  jumpWindup: 0.11, // anticipation crouch before take-off (s)
  gravity: 24,
  terminalVelocity: 58,
  radius: 0.34, // capsule radius for wall collision
  bodyHeight: 1.6,
  stepHeight: 0.48, // tallest ledge he can step up (stairs are 0.3 m)
  voidCatchSeconds: 1.7, // airborne this long with nothing below → the castle catches him
};

export const CAMERA = {
  fov: 62,
  distance: 4.6,
  minDistance: 1.1,
  pivotHeight: 1.45, // pivot above his feet (shoulder height)
  shoulder: 0.42, // over-the-shoulder offset to the right
  pitch: 0.22, // initial pitch (radians, + looks down)
  minPitch: -0.95,
  maxPitch: 1.25,
  sensitivity: 0.0022,
  follow: 14, // pivot smoothing (1/s)
};

/**
 * Opening cinematic.
 *  Phase 1  Tanjiro stands in the moonlit courtyard of the estate (no castle).
 *  Phase 2  After `estateSeconds` (or the first click) the Biwa sounds and the ground vanishes.
 *  Phase 3  The castle assembles around him as he falls (blocks slide into place).
 *  Phase 4  He lands heavily on a deck; control returns.
 */
export const OPENING = {
  estateSeconds: 5,
  hold: 0.22, // the instant of suspension after the floor opens, before gravity takes him
  fallSeconds: 4.6, // cinematic plunge (the pad is placed exactly where it ends)
  terminal: 40, // m/s
};

/** The Biwa drop: Nakime's strum opens the floor and the castle rearranges. */
export const BIWA = {
  minSeconds: 20, // hidden timer: a sudden trap after a random time in [min, max] of exploring
  maxSeconds: 60,
  trapdoorSeconds: 0.16, // the floor under him splits open (immediate, jarring)
  morphStart: 0.45,
  morphSeconds: 4.2, // window in which every block slides to its new place (far below, violently)
  fallSeconds: 5.4, // deep scripted freefall before collision returns (pad is waiting below)
  terminal: 40, // m/s: reached after ~1.7 s, so ~3.7 s of the plunge is at terminal velocity
  // Optional: drop a real biwa sample here (e.g. '/biwa.mp3' in /public). null = synthesized strum.
  sampleUrl: null,
};

/**
 * Doma's Lotus Pond: a rare boss room. A few upright decks per castle become a
 * vast hall of shallow black water under icy shoji walls, crossed by a wide
 * bridge to a central dais, with glowing ice lotuses on the surface. Stepping
 * inside chills the whole palette (lights, ambient, bloom) to cyan.
 */
export const POND = {
  perPeriod: 3, // ponds per castle block (one is always on the floor you land on, a few decks away)
  size: 40, // room width / depth (m) — fills a whole generation cell
  height: 16, // shoji walls rise this high to a coffered ceiling
  engawa: 3.2, // walkway ring around the water (doors open onto it)
  bridgeWidth: 5.2,
  dais: 10, // the raised platform where the bridge crosses the centre
  waterDepth: 0.28, // shallow: he wades up to the shins (the water slows him a little)
  wadeSpeed: 0.82,
  lotuses: 70,
  transitionSeconds: 3, // warm → cold palette lerp on entering / leaving
  // Renge Bodhisattva: the ice Buddha seated at the back of the water
  buddhaScale: 1.25, // ≈ 11 m tall seated
  attackSeconds: 15, // the Icicle Breath fires this often while you're near the hall
  icicles: 170, // per breath
  mist: 150, // drifting mist puffs per hall (half on touch devices)
  iceFog: 0.03, // extra pale-blue haze density while inside (0 outside: the castle's void stays black)
};

/**
 * Akaza's arena: a wide platform beside the landing deck with Destructive Death:
 * Compass Needle glowing on its boards. Stand on its centre to cross into
 * Koyuki's memory; the poisoned well brings you back.
 */
export const ARENA = {
  size: 34, // platform width / depth (m)
  compassRadius: 7, // the glowing pattern's radius
  triggerRadius: 1.3, // stand this close to the centre…
  chargeSeconds: 1.2, // …this long to cross over
  cooldown: 3, // seconds after returning before it can fire again
  returnOffset: 4.5, // you come back this far from the centre
};

/** Koyuki's memory: Keizo's dojo, the house, cherry trees, fireworks, the well. */
export const MEMORY = {
  trees: 33, // the sakura grove around the yard (24 on touch devices)
  petals: 1100, // drifting cherry petals (half on touch devices)
  yardRadius: 24, // invisible fence around the yard
  statueHeight: 1.58, // Koyuki standing (the tallest point; Akaza kneels): natural human proportions
  statueYaw: 0, // extra turn (radians) if the model's front isn't +z
  // The Akaza & Koyuki memory (copied from ../cherry; that folder is untouched).
  // null = the cyan-and-pink light pillar placeholder.
  statueUrl: new URL('../koyuki-akaza.glb', import.meta.url).href,
};

/** Kokushibo's hall (Upper Moon One): a ruined tatami hall beside the landing deck. */
export const MOON_HALL = {
  size: 40,
  height: 18,
  sky: 80, // open column above the broken roof (the moon hangs in it)
  crescents: 52, // drifting crescent-moon blades
  splinters: 160,
};

/**
 * Koyuki's memory music: Akaza's love theme on a hidden YouTube player, from 0:16.
 * Set LOCAL_MEMORY_AUDIO_URL to a local .mp3 (e.g. '/memory.mp3' in /public) to use
 * that instead (handy for mobile Safari).
 */
export const LOCAL_MEMORY_AUDIO_URL = null;
export const MEMORY_MUSIC = {
  videoId: 'shd0ikN6JSk',
  startSeconds: 16,
  volume: 75, // 0..100
  fadeIn: 1.5,
  fadeOut: 0.8,
};

export const CROWS = {
  count: 150,
  speed: 13,
  maxForce: 9,
  neighbourRadius: 7,
  separation: 2.2,
  roamRadius: 70, // flocks circle within this distance of Tanjiro
  flybyEvery: [9, 22], // seconds between messenger crows swooping past the camera
};

export const RENDER = {
  maxPixelRatio: 1.5,
  minPixelRatio: 0.75,
  bloom: { strength: 0.595, radius: 0.55, threshold: 1.0 }, // strength = 0.85 × 0.7 (−30%)
  exposure: 0.95,
};

/**
 * Background music (YouTube IFrame API, hidden player, loops forever).
 * Paste any YouTube / YouTube Music URL. Starts on the first click (autoplay policy).
 * Click the bars in the bottom-right corner to mute / unmute.
 */
export const MUSIC = {
  url: 'https://www.youtube.com/watch?v=_q5wnUh0D5o',
  volume: 0.6, // 0..1
  startSeconds: 0, // where the loop restarts
};
