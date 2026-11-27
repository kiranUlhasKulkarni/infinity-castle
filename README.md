# 無限城 · Infinity Castle

A third-person exploration of an endless, inescapable castle: wooden decks, stairs and shoji rooms wrapping around you in every direction, gravity turned sideways and upside down, a pitch-black void lit only by warm paper lanterns. Tanjiro explores sprawling 30 m decks, tatami halls, long bridges and steep stairways with Kanao right on his heels. Without warning the Biwa sounds, the floor under him splits open, and the whole castle rearranges itself during a long plunge through the dark.

Built with plain three.js (r186) and Vite, using the same HDR, bloom and cel-shading recipe as `../fireworks`.

## Run it

```bash
npm install
npm run dev        # http://localhost:5174
npm run build      # production build → dist/
```

Click the title to enter. Browsers only allow audio after a click, which is why the gate is there.

| Control | Action |
|---|---|
| W A S D | move (camera-relative) |
| Shift | run |
| Space | jump |
| K | a quiet moment with Kanao (she comes to him, they lean in; 3 s) |
| Mouse | look (pointer lock; drag to look also works) |
| Wheel | zoom |
| Esc | release the cursor |
| Music bars, bottom right | mute or unmute the background music |

### Touch screens (phones, tablets)

Touch devices (`'ontouchstart' in window || navigator.maxTouchPoints > 0`) get on-screen controls; on desktop the module isn't even downloaded, so there's no extra markup, CSS or listeners. Touch-screen laptops count as touch devices too, and get both schemes.

| Touch | Action |
|---|---|
| Left half | virtual joystick. It rests bottom-left and re-centres under your thumb; the knob follows it and everything glides home on release. Push to the rim to sprint; anything less is an analog walk. |
| Right half | drag to look (same yaw/pitch as the mouse; works with a thumb on the stick at the same time) |
| ↑ | jump |
| ♥ | the 'K' moment with Kanao |
| Biwa | spring the trap now (greyed out mid-fall or mid-moment) |

* **How it plugs in.** The joystick vector goes into `controller.stick`, which replaces WASD while held. The look drag calls `controller.look()`, the same path as the mouse.
* **No browser gestures.** Every touch handler is non-passive and calls `preventDefault()`, and pinch, double-tap zoom and scrolling are blocked.
* **Placement.** The controls fade in once the opening's landing hands over control. The buttons sit above the music bars, which stay tappable.
* **Rotation.** The canvas, camera aspect and post chain resize on `resize`, `orientationchange` and `visualViewport` resize.
* **Portrait.** The vertical FOV widens, up to 88°, so the horizontal view stays at least about 62°. A phone held upright would otherwise see a narrow slit.

URL flags: `?stats` shows an FPS meter. `?debug` lets **B** trigger the Biwa and exposes `window.__castle`, including `__castle.tick(n)` to step frames when the tab is throttled.

## How it flows

1. **The room (Ubuyashiki mansion).** Tanjiro and Kanao stand on the tatami in a shoji room. You can look around but not walk; this part is a cinematic.
2. **The Hashira drop.** After 5 s (or on your first click) the Biwa is strummed. The two floor panels under them sink a hand's breadth and slide apart under the surrounding floor, so the glowing castle is visible far below. They hang for a beat, then fall.
3. **The castle manifests.** During the 4.6 s plunge the camera swings overhead to look down the shaft. Blocks of the castle near the fall line slam into place around them from 35–105 m away.
4. **Exploration.** They land heavily on a deck, crouch into the landing, and control returns. A hidden random timer (20–60 s) then springs the trap at any moment, mid-sprint or not, and falling off an edge into the void does too. There is no exit.

## Where things live

```
index.html, src/styles.css     gate, letterbox, controls hint, music bars
src/config.js                  everything you might want to tweak (start here)
src/main.js                    renderer, the opening phases, lights, game loop
src/Estate.js                  the tatami room + sliding trapdoor (phase 1–2)
src/BiwaDrop.js                the strum → trapdoor → freefall → rearrange → land sequence
src/castle/
  layout.js                    procedural generator (pure data; also runs in a worker)
  layout.worker.js             builds the next castle off the main thread
  CastleMeshes.js              the 3 InstancedMeshes, trapdoor, morph, assembly
  Remains.js                   the shared disintegration motif: burning cloth, crumbling props, ash + embers
  Aftermath.js                 Doma's and Akaza's remains (built on Remains.js)
  MoonHallEvents.js            Kokushibo's remains + the Moon Breathing colonnade sequence
  LotusPond.js                 Doma's Lotus Pond: the water shader, ice lotuses, mist, biome trigger
  IceBuddha.js                 Renge Bodhisattva (procedural ice Buddha) and the 15 s Icicle Breath
  PondExtras.js                Doma's victims: two frost-covered corner piles of the dead
  AkazaArena.js                Akaza's platform: the Compass Needle floor shader, embers, portal trigger
  MoonHall.js                  Kokushibo's hall: severed pillars, crescent blades, the moon, katana, flute
src/memory/KoyukiMemory.js     Koyuki's memory: sky, layout, dojo, house, well, collision, the statue + loadAkazaKoyukiModel()
src/memory/MemoryScenery.js    the sakura grove, grass, fireflies, tōrō, curved tile roofs, canvas textures
src/memory/hanabi/             the fireworks show engine, copied from ../fireworks (untouched) + env.js shim
src/audio/MemoryMusic.js       the memory's own music (YouTube shd0ikN6JSk from 0:16, or a local file) with fades
  shaders.js                   wood / tatami / shoji / lantern shaders, fog, lighting
  Collision.js                 spatial hash + Raycaster proxy + capsule push-out
  buckets.js                   the collision spatial hash as flat arrays (built in the worker)
src/player/
  Controller.js                third-person controller (input, physics, camera); exports `state`
  Biped.js                     GLB loading, looks, procedural biped animation, cloth springs
  profiles.js                  Tanjiro and Kanao: bone maps, materials, cloth chains
  CompanionAI.js               Kanao's path-following
  kanao/                       painted-look code ported 1:1 from ../fireworks
src/input/TouchControls.js     joystick, look zone and buttons; loaded only on touch screens
src/fx/                        crows (boids), atmosphere (void, embers, speed streaks), post
src/audio/                     synthesized SFX (biwa strum, steps, caws, wind), YouTube BGM
tanjiro_arena_of_valor.glb     Tanjiro (also in ../fireworks as tanjiro.glb)
kanao.glb                      Kanao, copied from ../fireworks/public/models (fireworks is untouched)
koyuki-akaza.glb               the Akaza & Koyuki memory statue, copied from ../cherry (cherry is untouched)
```

## The castle

* **Generation (`layout.js`).** The world is one 264 × 216 × 264 m block of 6 × 18 × 6 big cells (44 × 12 × 44 m), repeated forever in x, y and z. About 72% of cells are "upright": a sprawling 26–38 m wooden deck with an open tatami hall (pillars, big roof, shoji walls on a side or two, lanterns inside), up to six shoji houses, railings with lanterns, an optional balcony with stairs, and sometimes an upside-down room hanging underneath. Deck heights in a layer snap to a few levels, so most neighbours join with wide (3.6 m) flat bridges, some roofed like the long covered bridge in the blueprint; the rest, and the layers above, are joined by steep 3 m staircases. About 440 decks per period, and ~99% of them form one connected network (the landing deck always in it), so you can sprint for as long as you like. The remaining cells hold smaller compounds rotated 90°/180°, in the spirit of Escher's *Relativity*, and ~110 giant beams and stair flights cross the void at impossible 30–60° angles.
* **What you see is what you stand on.** Every rotation inside a compound is a multiple of 90°, so every collidable part has an exact box. You can walk on the side of a sideways house.
* **Walkways stay open.** Bridges, stairs and decks reserve head-room volumes. Decoration that would cut into another owner's walkway is dropped, and houses are placed whole or not at all.
* **Rendering.** About 90k instances are drawn in 3 draw calls (wood, shoji houses, lanterns). The vertex shader draws each instance's copy nearest the camera, which is what makes the castle endless at no CPU cost. It also skips anything past the fog (150 m; the fog is thinner than before so the castle stretches further into the dark) and thin pieces too small to matter.
* **Look.** Procedural plank grain, tatami weave, and pen-and-ink box edges taken from the blueprint drawing. The shoji have lattice paper lit from inside (HDR, so it blooms), occasional silhouettes behind the paper, and far shoji average into a soft glow. Lighting comes from the 8 nearest lanterns, a warm ambient field, and a faint crimson haze rising from the abyss below.
* **Bloom.** `UnrealBloomPass` runs on a half-float target with a threshold of 1.0, so only paper and lanterns glow. Strength 0.595 and shoji brightness 0.7 are both 30% below the first version (`RENDER.bloom`, `CASTLE.shojiBrightness`). ACES tone mapping, then a grade pass with vignette, grain, chromatic aberration, a red strum flash and a radial speed blur in freefall.

## The Upper Moons' aftermath (`Remains.js`, `Aftermath.js`)

What each demon left behind when he crumbled, in one shared motif, so all three rooms read as a set.

* **Burning cloth.** A procedural canvas pattern whose alpha channel holds a burn field: ragged and noisy at the edges, solid inside.
  * The material eats the cloth away below a burn front that slowly creeps in and back out, about 9–12 s per cycle.
  * Along the front the cloth chars and smoulders in each demon's own ember colour, flickering; a soft rim light picks out the folds.
  * The sheets are crumpled plane geometry lying flat on the floor.
* **Crumbling props.** The same idea in 3D: a noise dissolve that slowly comes and goes, with embers burning along its edge.
* **Ash and embers.** GPU points drift up off each pile: pale ash, the demon's embers, and for Doma some icy glints.
* **Cost:** one clock per scene drives every uniform. Materials, textures and geometry are built once and shared (Doma's three halls share one set). Nothing is created at runtime, so castle rebuilds and portal trips allocate nothing new.
* **The three piles:**

| Room | Where | Remains |
| --- | --- | --- |
| Kokushibo | beside the katana pillar | the purple-and-black checkered kimono and black hakama, violet embers, the cracked flute in two halves in the folds under a pale glow |
| Doma | on the dais of every Lotus Pond hall | his crimson robe with gold roundels and dark trousers, a half-open golden war fan on the robe, a closed one beside it slowly crumbling away, warm orange embers against the ice, frost crystals and icy glints, a pale cold rim |
| Akaza | on the outer edge of the Compass Needle, front-left of where you arrive, on the bisector between a long and a short needle (the needle lines nearby turn ember-warm under it) | his pale-magenta haori with indigo bands and navy trousers, his blue prayer-bead bindings (wrists and ankles, one strand snapped and scattered), in a shallow crater of radial cracks and dust, crimson-orange embers, a stark white pool of light |

* **When they show:** they aren't triggered; they're simply there, smouldering, whenever their room is drawn. Their clock only runs while the room is in view, and they hide with it (for example during a Biwa rebuild or inside Koyuki's memory).

## Doma's Lotus Pond (a rare boss room)

Three decks per castle become Doma's hall. One is right next to the deck you land on, in the neighbouring cell. It's level with the landing deck and joined to it by its own flat bridge, so its glowing icy walls are the first thing you see across the void, about 50 m away. If no deck sits beside the landing deck, one is built for the hall. In 200 random castles, 199 had it there; the rare exception falls back to a hall a couple of cells away on the same floor. The other two halls are on other floors. Every Biwa drop builds a new castle, so the halls move every time. `POND` in config holds the numbers.

* **The hall.** It's a 40 × 40 m room, 16 m tall. It fills a whole generation cell, and the cell above is cleared for it. The room is built from ordinary castle parts, so it lives in the same instanced draw calls, collides exactly, morphs, and gets cut by the trapdoor like any other floor:
  * a shallow bed under the whole room;
  * an engawa walkway ring at door level, which every door opens onto;
  * a wide bridge across the centre, one step up, with low rails you can step over into the water;
  * a raised dais in the middle, another step up;
  * frosted-paper shoji walls two storeys high, lit icy blue from behind (silhouettes included), with pillars, nageshi beams and a coffered lacquer ceiling.
* **The water (`LotusPond.js`).** One custom shader does all of it, with no second scene render:
  * **Reflections.** The hall is a known box, so the shader traces the mirrored view ray straight to its walls or ceiling and draws the paper pattern there. The reflection is soft, as on rough water, and bends with the ripples.
  * **Below the surface.** A shallow pebble bed, the lotuses' light pooling on it (a glow map baked per hall) and drifting caustics.
  * **Fresnel.** A Fresnel term keeps it a dark mirror.
* **Wading.** The water is 28 cm deep and his shins disappear into it. In the water:
  * He moves at 82% speed.
  * Every stride drops a ripple ring at the foot that's down (12 live rings, drawn as normal displacement in the water shader).
  * A landing makes a big ring and a splash.
  * His steps slosh instead of knocking on wood.
  * Kanao ripples as she follows.
* **Ice lotuses.** 70 per hall in clusters, on frosted ice pads. Each is three rings of cupped crystal petals around a glowing HDR core that the bloom picks up.
  * **Close up on desktop:** the petals use `MeshPhysicalMaterial` with `transmission: 1.0`, `ior: 1.5` and a blue tint (attenuation), plus a small baked icy environment map to sparkle with.
  * **Further than about 22 m, and always on touch devices:** they switch to a glassy look without transmission. Transmission costs a second render of the scene, and switching avoids paying for it.
  * Their cold light also feeds the castle shader's 8-lamp lighting, so the bridge and walls are lit blue.
* **The palette shift.** Stepping inside the hall's bounding box lerps everything from warm to cold over exactly 3 s, and leaving lerps it back:
  * the hemisphere ambient and the shader's ambient field;
  * the lantern point lights (the castle's own lanterns cool too);
  * the hero fill and the characters' rim light;
  * the abyss haze;
  * the wood's colour (it greys and cools);
  * the drifting embers, which turn to frost motes;
  * the `UnrealBloomPass` mip tints, from white-warm to cyan;
  * the final colour grade.
* **A safe zone.** Doma's hall, Kokushibo's hall, Akaza's arena and Koyuki's memory are all safe from the Biwa. While Tanjiro is inside any of them, the hidden timer pauses and the touch Biwa button greys out. It resumes the moment he steps back into the open castle, so the traps happen while you roam it. `main.js` sets `biwa.safe` every frame from each room's trigger volume: the hall's box, Kokushibo's hall box, and the arena platform's footprint.
* **Renge Bodhisattva.** A seated ice Buddha, about 11 m tall, sits on a lotus throne in the water at the back of the hall (the half whose wall has fewer doors), facing the bridge.
  * **The figure.** There's no GLTF, so `IceBuddha.js` builds it from smooth primitives:
    * a lathed torso, crossed legs and upturned soles;
    * capsule arms with the hands in the lap;
    * a head with snail-shell curls, the ushnisha, long ear lobes, closed eyes and the urna;
    * a halo, and a slowly turning ring of ice flames behind it.
  * **The ice.** `MeshPhysicalMaterial` with `transmission: 1.0`, `roughness: 0.1`, `ior: 1.31` and `thickness: 4`, with deep blue colour and attenuation. Light passing through it refracts the glowing hall and turns glacier-blue. A procedural frost normal map breaks up the refraction and the highlights.
  * **The fallback.** On touch devices, or if the frame rate stays low even at the lowest resolution, it switches to a `MeshStandardMaterial` (metalness 0.9, roughness 0.1) that reads as polished ice.
  * **Collision.** It has collision boxes, so you can't wade through it.
* **The Icicle Breath (every 15 s).**
  * **Wind-up:** for 1.7 s the Buddha leans forward and lifts its chin, its arms swing out and the ice glows from within.
  * **Breath:** it exhales a burst of 170 icicles (one instanced draw, the same ice material) from its mouth in a wide fan across the pond, at 15–32 m/s with gravity, with a frozen hiss and a camera shake if you're inside.
  * **Landing:** they stick where they land: in the bridge, the dais, the engawa, the shoji walls or the water, with ripples, glassy pings and splashes. The hall's surfaces are known, so collision is exact and analytic.
  * **Shatter:** they shatter (a swell, then scale to 0) 3 s after launch.
  * **No damage:** it's a spectacle.
  * **Cost:** the loop runs only while Tanjiro is within about 45 m of the hall. Elsewhere the timer is frozen and no icicles exist. The update costs about 0.03 ms a frame.
* **The mist.** A low-lying frost creeps across the water and the bridge: 150 big soft puffs (75 on touch devices) in one instanced draw. All their drifting, turning and breathing in size and opacity happens in the vertex shader. They're pale cyan and glow where the lotuses are.
  * It doesn't use `scene.fog`, which would grey the castle's black void everywhere.
  * `depthWrite` is off, and the fade is soft without a depth texture: since every surface of the hall is known, each fragment fades by its height above whatever is under it (water, bridge, dais, engawa), by its distance to the walls, and near Tanjiro's and Kanao's legs. There's no hard line where a puff meets anything.
* **In-room haze.** The castle shader's fog gains a pale-blue term whose density lerps from 0 to `POND.iceFog` with the 3 s palette shift, and back to 0 when you leave, so the rest of the castle stays black.
* **Phones.** Phones never pay for transmission. The water shader drops one noise layer and the caustics. Half the mist. The Buddha uses the metallic fallback.
* **Debug.** With `?debug`, press **P** to jump to the nearest hall, or call `__castle.toPond()`.

### Doma's victims (`PondExtras.js`)

This leaves the hall's architecture, lighting and ice lotuses as they were. The pink lotuses are gone; only the frozen ones remain.

* **Two corner piles.** Two random corners of the engawa are heaped with the dead: 15 corpses each, plus 10 loose skulls.
  * **The heap:** bodies are stacked and tipped over one another at the corner itself, up to about knee height.
  * **Spreading out:** they thin out along both walls, and a couple spill half-submerged into the shallow water.
* **The look.** Low-poly bones with baked vertex colours: rime settled on every upward face, and drifts half burying them.
* **Placement.** Positions come from each hall's own data, so they're stable per hall and the layout generator is untouched.

## Akaza's arena and Koyuki's memory

* **The arena.** A bare 34 m wooden platform beside the landing deck, level with it and joined to it by its own bridge. If the landing deck has no free side, it goes beside Kokushibo's hall or Doma's hall instead (one bridge further).
* **Destructive Death: Compass Needle.** One floor shader in glowing ice-cyan, with no outer border: only the sharp snowflake compass sits on the boards.
  * twelve tapered needles of alternating length, with snowflake branches and diamond tips;
  * an inner ring of ticks and a ring of jewels, turning in opposite directions;
  * pulse rings running all the way out to the needle tips, fading at the end;
  * blue-white embers drifting up off it.
* **The portal, about 1.2 s.** Stand on the centre for 1.2 s:
  1. A twelve-armed white-cyan snowflake blooms over the screen (0.45 s, ease-in).
  2. At its peak the worlds swap instantly, with no hold.
  3. The snowflake opens from the centre outward to reveal the night (0.75 s, ease-out).

  The transition runs on real clock time, so a slow frame can never stretch it. The well back uses the same 0.45 s + 0.75 s timing with a water ripple instead.
  * **Prebuilt:** the whole memory is built at start-up and kept hidden. Behind the loading screen, once the statue has loaded:
    * all its shaders are compiled (with its fog);
    * all its textures and buffers are uploaded;
    * one real frame of it is drawn through the full post chain, because drivers finish some work only on a program's first real draw.

    The swap itself only flips visibility, lighting, fog and collision.
* **Koyuki's memory** (`memory/KoyukiMemory.js` + `memory/MemoryScenery.js`, its own scene group):
  * **The sakura grove.** 33 cherry trees (24 on touch devices) close in around the yard, the dojo and the house. They're placed in two passes, a ring and then the gaps, so the grove feels enclosing.
    * **Trunks and branches:** tapered, bent trunks with root flare and banded bark split into limbs and 3–4 twigs each.
    * **Canopies:** fluffy, volumetric clouds of blossom. Every twig tip, every limb's midpoint and a double crown carry a lumpy ball of 40 blossom cards (22 on touch), about 28,000 in all, in one InstancedMesh.
      * **No flat sheets:** the cards always face the camera, each turned its own way, so you never see one edge-on.
      * **Shaded like a ball:** each card knows its tuft's centre, so the shader lights the tuft as a sphere. It's moonlit and sky-lit on top and on the moon side, darker underneath, and in shadow deep inside.
      * **Glow and sway:** a faint night glow and the fireworks' light play over the blossoms, and the tufts sway in gusts, the outside more than the inside.
      * **The texture:** a hand-painted cluster of five-petalled flowers. Each petal is notched and shaded from a pale base to a blush edge, with rosy centres and stamens; a layer of shadowed flowers sits beneath lit ones, with buds and a few new leaves.
    * **Petals:** 1,100 drift down and tumble (half on touch devices). Any that pass right against the lens are hidden.
  * **Architecture.**
    * **Keizo's dojo:** layered roofs of dark kawara tiles, the eaves curving and sweeping up at the corners; the 素流道場 board; amber shoji with fine kumiko lattices.
    * **The house:** a low tiled skirt roof over its engawa, the main hipped roof above, and glowing kumiko shoji along the front.
    * **The yard:** stepping-stone paths lined with glowing stone tōrō lanterns, and tall grass swaying along the fence and around the trees.
  * **The well:** cobblestone courses, a pitched roof on braced posts, a pulley, and the bucket hanging on its rope over dark, rippling water.
  * **Hanabi: the show from the fireworks project.** The engine, shells, choreography, physics and shaders are copied from `../fireworks/src/fireworks` into `memory/hanabi/`; the fireworks project itself is untouched. `hanabi/env.js` re-homes the few shared pieces it needs.
    * **The show:** endless and 360°, in three sectors (two on touch devices). Each runs 14 s movements:
      * a dense body of peonies, chrysanthemums, rings, palms, willows and glitter;
      * a crescendo;
      * golden kamuro canopy curtains and hearts.
    * **Rendering:** every star is a GPU particle with analytic drag and gravity, motion-blur streaks, strobe crackle, embers and drifting smoke. Rockets climb from beyond the hills on sparkling trails.
    * **Particle pools:** 1.2 M particles (450 k on touch devices). The pools are uploaded at start-up.
    * **Smoke:** thinned to 30% for the enclosed yard.
    * **Flashes:** the strongest bursts flash light over the yard, the canopies and the sky.
    * **Each visit:** a fresh show starts when you arrive and stops when you leave.
  * **Fireflies.** 480 warm golden-amber fireflies (300 on touch devices), each pulsing on its own beat with a bloom halo.
    * **Where they drift:** a third through the yard and along the paths at walking height, all around you; the rest around the trees, the grass by the fence, the well and the statue.
* **Music.** Akaza's love theme (YouTube `shd0ikN6JSk`) plays on a second hidden IFrame player, created on your first click so autoplay rules allow it later.
  * **Entering:** the castle's music and wind fade out; the theme seeks to 0:16, plays and ramps from 0 to 75 over 1.5 s.
  * **The well:** it fades to 0 over 0.8 s and pauses, and the castle's audio comes back.
  * **Local file:** set `LOCAL_MEMORY_AUDIO_URL` in `config.js` to a local `.mp3` to use that instead (e.g. for mobile Safari).
  * **Mute:** the music bars' mute applies to both tracks.
* **The Akaza & Koyuki memory.** The `akazaKoyukiAnchor` stands in a softly spotlit clearing under the largest cherry tree. `koyuki-akaza.glb` loads there automatically (`MEMORY.statueUrl`):
  * **Placement:** scaled so Koyuki stands 1.58 m, feet on the yard, turned so the embrace reads in profile from where you arrive.
  * **Material:** the colour texture is kept but softened and faintly self-lit, pulsing slowly.
  * **Rim:** a fresnel rim shifts between sakura pink `#ffb7d5` and snowflake cyan `#9be8ff`.
  * **Translucency:** 0.88 opacity, with a depth pre-pass so only the front surfaces draw.
  * **Atmosphere:** pink and cyan motes rise around it, and a warm light shines from above.
  * **Swapping:** `window.loadAkazaKoyukiModel(url)` swaps in another model the same way.
* **Going back.** Walk up to the well, or jump in. You return 4.5 m from the Compass Needle, facing it, and it won't fire again for 3 s.
* **While inside the memory:**
  * Collision is the memory's own box set: ground, buildings, trunks, lanterns, the well's rim and an invisible ring fence.
  * The Biwa timer pauses.
  * Kanao comes with you.

## Kokushibo's hall (Upper Moon One)

A ruined 40 m tatami hall beside the landing deck. If the landing deck has no free side, it goes beside Doma's hall instead (one bridge further). In 100 random castles it was always present and always bridged.

* **Architecture.** Two rows of towering dark-wood pillars:
  * **Severed pillars:** five are cut cleanly on sharp diagonals. Each top half hangs mid-collapse, lifted off the cut, sliding down it and tipping, with blood-crimson light burning along the cut edges and a slash streak in the gap. They're drawn by `MoonHall.js`; the stumps collide.
  * **Shoji walls:** torn to jagged heights or ripped down to the board, with dim crimson and violet paper behind them.
  * **The floor:** fallen shoji panels and splinters across the tatami.
  * **The roof:** rafters broken open around a hole, with beams dangling into it.
* **Moon breathing.** 52 crescent-moon blades (one InstancedMesh, about 40 on touch devices) in pale gold, deep violet and blood crimson drift, spin erratically and dart now and then.
* **Lighting and sky.** A massive pale-red moon hangs in the open column above the hole in the roof. Stepping in lerps the palette over 3 s, the same way Doma's hall does:
  * indigo ambient light;
  * crimson bounce light and character rims;
  * darkened wood;
  * a violet-crimson grade and bloom tint.
* **The centrepiece.** A fractured central pillar with glowing cracks holds a cursed katana, driven in at an angle: dark crimson, with tiny glowing yellow eyes along the blade. The pillar's top half lies across the tatami.
* **What he left behind** (`MoonHallEvents.js`). Beside the katana pillar, in the open, lies a collapsed pile of his clothes where he disintegrated.
  * **The cloth:** crumpled layers of the dark purple-and-black checkered kimono (a sleeve bunched to one side) and the black pleated hakama, lying flat.
  * **Burned edges:** each layer's edges are burned away into ragged holes, charred black, and still smouldering violet along the burn line.
  * **Ash and embers:** ash and faint violet embers drift slowly up off it.
  * **The flute:** the cracked wooden flute, broken into two angled halves with a splintered break, lies in the folds. A faint pale rim and a soft pool of light on the cloth catch the eye. This is the one flute; it moved here from its old spot on the floor.
* **Moon Breathing: the whole colonnade.** The hall's colonnade is two rows of six towering dark-wood pillars. Each is a base plus a top on a hidden diagonal seam, cut 9–10.5 m up at a varied slope, so they don't all match. The central katana pillar always stays as it is. Every 16–22 s, while you're in the hall, all twelve go at once:
  1. **The sweeping slash:** a vast crescent, about 64 m across, sweeps the length of the hall low overhead in 1.1 s, trailing echoes and a swarm of chaotic crescent shards. It's drawn as a blade of light: a white-gold cutting edge, a blood-crimson inner edge and a faint body fading toward the tips, so it reads sharply without washing out the hall. Each pillar's seam flares bright crimson as the wave passes it.
  2. **The held beat:** 0.3 s with every cut glowing, each top slipping a hand's breadth down its seam.
  3. **The collapse:** the tops slide off and crash onto the tatami in a cascade, each 0.05–0.15 s after the last, so the impacts roll around you.
     * **Where they fall:** inward, each steered clear of the katana pillar, its fallen top, the kimono and the others.
     * **Debris:** splinters burst out (one pooled InstancedMesh), and dust clouds roll out along each fallen trunk.
  4. **The earthquake:** every slam jolts the camera again: a heavy, multi-impact shake tapering smoothly to nothing over about 2 s. It's layered on the camera position, so mouse and touch look keep working. Dust and tiny embers shake loose from the rafters all over the hall.
  5. **Back to normal:** after about 4 s on the floor the fallen halves dissolve, burning away at the edges. All twelve pillars re-form whole in a faint pale-crimson moonlight shimmer, seams invisible again.

  Only the bases collide. The kimono moved slightly (still beside the katana pillar) to stay clear of the falling pillars. The permanently severed pillars are gone: the whole colonnade stands until the slash. The lighting, crescents, torn shoji, katana pillar and walls are unchanged. (The layout keeps every one of its old random draws, in order, so nothing else moved.)

**Debug.** With `?debug`, **P** jumps to Doma's hall, **O** to the Compass Needle and **L** to Kokushibo's hall.

## Characters

* **Tanjiro.** The GLB's textures are kept and rendered with a 3-step toon ramp, a generated ink outline (inverted hull that follows the skin), and a warm rim light. The file ships only an idle clip ("Idleshow"); everything else is procedural.
* **Kanao (companion).** Her "painted" look is ported directly from `../fireworks`: `modelStyle.js` recolours each material, her built-in LINES ink shells are drawn back-faces-only, `faceDetail.js` paints a lilac anime iris with catch-lights plus a blush and soft smile that follow her cheek and mouth bones, and the smile bone offsets are applied at load. Her sword and sheath are hidden, as in fireworks.
* **Facing.** Each model is turned so its face looks along the character's forward, measured from the face mesh's skinned normals. (Bone directions are unreliable: Tanjiro's toe bone sits behind his ankle, which once had him facing the camera and running backward, with every procedural bend mirrored.)
* **Procedural biped (`Biped.js`, both characters).** Bones are rotated about character-space axes, so the same code drives Tanjiro's `Bip001` rig and Kanao's `C_Hips` / `L_Thigh` rig. Order each frame: bones reset to bind pose → `mixer.update()` → the procedural layer, applied last. The legs are procedural only: their tracks are stripped from the idle clip, so it can never stiffen the knees.
  * **Run.** The thigh swings with sin(φ), with the right leg offset by π. Each knee flexes on the backswing (a peak just after toe-off), so the heel kicks up behind instead of a straight leg swinging like a pendulum. Arm swing, elbow bend, forward lean, hip and shoulder counter-twist, and a bob complete the cycle.
  * **Jump.** First, anticipation: a 0.11 s crouch into the knees before any upward velocity. Then mid-air, with knees tucked up (one higher than the other).
  * **Landing.** The impact feeds a damped spring that sinks deep into the knees and springs back; heavy landings hold the crouch for a moment.
  * Knees are clamped to 0–135° so they never bend backward. Pose blends use `THREE.MathUtils.lerp` with frame-rate independent damping.
* **The 'K' moment.** Lean-in weights ease in and out like the landing blends (never snapping): torso lean through both spine bones, neck, a head pitch (he looks down, she looks up) and a tilt to each one's own right, so their heads interleave; she rises onto her toes and draws her hands in.
* **Cloth.** Underdamped spring-dampers on Tanjiro's haori hem, sleeves and hair, and on Kanao's capelet, skirt, side ponytail and hair. They are driven by acceleration in character space: the cloth lags when a character sets off, swings forward when they brake, then settles. In freefall it's blown up and flutters.
* **Inertia.** Speed builds with `accel` and glides to a stop under `friction` (`CONTROLLER` in config).

### Kanao's follower AI (`CompanionAI.js`)

* **Breadcrumbs.** Every node of the path queue is a full snapshot of Tanjiro: `{ position, rotation (quaternion), state: 'grounded' | 'jumping' | 'falling', speed, windup }`. Grounded crumbs are dropped every 12 cm; airborne ones every frame, so a sprint-jump arc is never thinned out. She samples the queue with a Catmull-Rom spline, so the arc stays round even when frames are far apart.
* **Distance.** She keeps 1.1 m of path behind him. Her speed is his speed plus a pull proportional to the gap, so she stays on his heels even in a sprint. She never comes closer than 0.78 m in a straight line: if he turns back into her, she eases aside, unless that would put her off an edge.
* **Jumps and stairs.** On grounded crumbs her own floor `Raycaster` is live and snaps her onto the step under her feet. On jumping or falling crumbs the ray is off and she rides his exact XYZ arc, at no less than the speed he flew it, so she never hangs mid-air or snags a platform edge, even if he stopped right after landing.
* **Facing.** While moving she faces her velocity. When she stops, she turns to face the same way he does.
* **Biwa drops.** She falls beside him through the same opening, lands next to him, and the queue restarts.
* **The 'K' moment.** The controller runs a small state machine: approach → kiss → release. During approach she overrides her follow distance and walks straight to the spot 0.6 m in front of him. Both turn to face each other and the camera eases round to frame them from the side. When she reports `arrived` they lean in for 3 s while a warm burst of embers blooms between them at head height, with a soft chime. Then they ease back to neutral, her distance returns to 1.1 m and control comes back. WASD and jumping are off throughout, and the Biwa timer waits.
* **No circular imports.** She reads only `controller.state`, a plain object (position, velocity, rotation, heading, grounded, motion, scripted, windup, speed, interaction, faceHeading). The controller reads only her plain `state` (position, arrived). Neither module imports the other.

## Collision

The floor is found with a `THREE.Raycaster` pointing straight down from Tanjiro's origin, raised by the step height so stairs (0.3 m risers) can be climbed. The ray grows with fall speed so fast falls never pass through a floor. It isn't cast against the whole castle, which would be slow: a spatial hash finds the boxes near him and copies them into a small proxy `InstancedMesh` each frame, and the ray is cast against that. Walls use capsule-vs-box push-out on the same set. The camera casts a second ray so the lens never ends up inside a wall.

## The Biwa drop (a sudden trap)

The strum is synthesized: a Karplus-Strong rake across four strings tuned like a biwa (B-E-F#-B), with the instrument's buzzing *sawari* bridge and a plectrum slap, in a long hall reverb. Set `BIWA.sampleUrl` to use a real recording instead. A hidden timer fires it after 20–60 s of exploring, the instant it runs out, mid-sprint or not. Then:

1. **The trapdoor.** The exact floor instance under him (the 30 m deck, the tatami floor, the bridge) is found in the instance buffer and cut. It's swapped for rim pieces around a 4.4 m opening, and two panels snap apart under the rim in 0.16 s. A bridge too narrow to cut slides away whole. His ground collision is gone in the same frame.
2. **The plunge.** He and Kanao fall about 5.4 s and 180 m down a clear shaft, reaching terminal velocity (40 m/s) after 1.7 s, with speed streaks, radial blur and the camera looking down past them.
3. **The rearrangement.** A worker generates a new castle with a landing deck exactly where the fall ends. Every block within view slides to its new place, one axis at a time like the castle's sliding rooms, in waves spreading from him; the rest snap into place.
4. **The landing.** Collision returns and they smash down onto the new deck.

Coordinates are then shifted back near the origin by whole periods; since the castle repeats, the shift can't be seen.

**No stalls mid-fall.**
* The worker also builds the collision broad phase as flat arrays, so the commit costs nothing.
* The pairing of old and new blocks uses an O(n) counting sort, planned a few milliseconds per frame.
* Its buffers are pooled, so there are no garbage-collection pauses.
* The worker is warmed up at load.
* After a warm-up drop, a drop measures about 4 ms per frame on average and 8 ms at worst.

## Kasugai crows

150 crows fly as a boids flock (separation, alignment, cohesion) around three roosts that circle Tanjiro. Every 9–22 s a few messenger crows swoop right past the camera and caw. The crows are low-poly black geometry with a warm rim light, wing flaps run in the vertex shader, and all of them are one instanced draw call.

## Music

The background track is played by a hidden YouTube IFrame player and loops forever (`MUSIC.url` in config). It starts on the first click, and if the browser still blocks it, the next click retries. The player is kept rendered but invisible (opacity ≈ 0, behind the canvas) rather than 0×0 or `display:none`, because some browsers refuse or pause playback otherwise. The five bars in the bottom-right corner animate while it plays; click them to mute and they flatten.

## Performance

Measured on an Apple M4 (the second figure set is after the castle expansion, in an 800×975-pixel pane):
* CPU: about 4–6 ms per frame for the whole loop, including both characters and about 200 spring-driven bones. The cloth pass caches world rotations: 0.2–0.3 ms.
* GPU: about 59 fps at a 1.5× pixel ratio with the 150 m view (60 with the old 118 m).
* The opening drop holds about 60 fps.

How the expensive parts stay cheap:
* **No hitch at the strum.** The opening castle is generated, its collision hash built, uploaded, assembled and its shaders compiled behind the loading screen. While it's hidden, its instances are culled in the shader rather than with `mesh.visible`, so the 5 MB instance upload has already happened before the drop.
* **Adaptive resolution.** The pixel ratio drops if the frame rate sags. Hidden or throttled tabs are ignored, so a background tab doesn't wrongly downgrade it.
* **No MSAA at high pixel ratios.**
* **The Lotus Pond.** Inside a hall it holds 60 fps at 1.5× both with transmissive lotuses and without. Its shaders (the water, both lotus looks) are compiled behind the loading screen, and halls beyond the fog aren't drawn.

## Notes

* Tanjiro's GLB has no run animation, so his run, jump, landing and fall are procedural, layered on the biped skeleton. If you add a clip whose name contains "run", it plays automatically and blends in.
* Kanao's GLB has no animations at all and is in a T-pose. The procedural layer lowers her arms and gives her a breathing idle.
