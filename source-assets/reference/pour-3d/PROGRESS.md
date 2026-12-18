# the pour — real-time 3D (branch `experiment/3d-pour`)

Living log. A fresh session must be able to continue from this file alone.
Rules: never switch branches, never commit or push; Playwright on localhost only; build + lint pass at the end of every milestone.

## Goal

Scene 2 as real-time 3D inside the one WebGL canvas: an iced spanish latte built in front of the visitor —
empty glass → ice → milk → espresso marbling → finished drink, GOAT cameo, then main's DOM payoff.
Apple product page / top drinks-commercial look. No video, no frame sequences, no pre-rendered images in the scene.

## Art direction

- **Studio**: seamless sweep (floor curving into the back wall) in deep brand navy `#0D4D80` falling to near-black at the edges and top.
  Cream `#FCF9F2` key (soft box, front-left-high), two cool rim strips (back-left, back-right), a top light for the liquid surface.
  Glossy dark floor: soft reflection of the glass column, contact shadow, a faked caustic (bright when the glass is clear,
  warm when milk, amber when espresso). Every gradient dithered.
- **Glass**: tall tapered clear cup, proportions from `source-assets/products/iced-spanish-latte.png`
  (height ≈ 1.65 × top width, bottom ≈ 0.65 × top, rolled rim). That photo's cup carries the vertical "seemore" wordmark
  (blue, reading top-to-bottom) → we print it on the glass in deep blue `#0D4D80`. Lathe in code, real wall thickness,
  thick base, IOR ≈ 1.5, bright edge highlights.
- **Drink colours** (sampled from the photo): milk `#F5F5F1`, mixed latte `#C27F47` / `#CEA07A`, shaded `#9C643F`,
  marbled boundary `#E9D0B3`; espresso `#3B2314` with crema `#C58B52`.
- **Camera**: slow, heavy dollies; orbits ≤ 30°; macro close-ups at ice impact, milk crown, espresso tendrils; then the wide hero.
  Anticipation → impact → settle. No linear easing anywhere.
- **Words**: "ice", "milk", "espresso" in CS Lamont, cream, drawn in 3D on the back wall behind the glass (CanvasTexture),
  so glass, ice and liquid refract them. DOM keeps the same words + lines for screen readers (read once) and shows them
  on low tier, no-WebGL and reduced motion. Lines ("it all starts cold", "poured slow", "see it swirl down through the milk")
  stay DOM text everywhere.
- Restraint: a handful of droplets, never confetti.

## Architecture (decided)

- `PourScrub` keeps one scrubbed GSAP timeline (`view.s` 0 → POUR_RUN) and writes `scrollState.pour` (+ the plain `pourView.s`
  the 3D reads). Section stays sticky `100lvh`, `svh` scroll lengths, overlapping the hero by `POUR_OVERLAP` like main.
- 3D: a second drei `<View index={2}>` tracking `#pour-view` inside the pour's sticky stage; its content is the lazy
  `src/three/pour/` chunk (prefetched after the intro + GOAT GLB, like main). One canvas.
- Every object's state = pure function of `s` (scroll), so scrolling back un-pours exactly. Hand-tuned keyframes, no physics.
- Passes (mid/high): a half-res HalfFloat **refraction buffer** (layer 1: backdrop, words, back of the glass, liquid, streams)
  rendered before the View; then the View draws everything; ice + glass sample the buffer (normal-based screen-space refraction,
  chromatic aberration on high). Low: no buffer — analytic fake refraction (studio env function), DOM words.
  MeshTransmissionMaterial rejected: one extra scene render *per material* (6 cubes + glass = 7 passes) — Context7 docs.
- Studio lighting for glass/ice/liquid is an analytic environment function shared by all pour shaders (cards = same layout
  as the backdrop), so reflections match the set. The GOAT (MeshStandardMaterial) gets a PMREM bake of the same cards.
- Hero → pour: during the overlap the pour View draws over the hero; a depth-mask quad (drawn first) keeps the pour inside
  an iris circle that grows from the GOAT's cup (`heroCup`). Inside, the camera starts above the empty glass looking down its
  dark mouth (circle → circle), the light sweeps on, the camera rises out into the studio. AA rim drawn in the overlay.
- While the pour covers the screen the hero View hides its scene (cheap), instead of main's "stage sleeps" flag.
- End: a cream curtain (exact page cream, display values) rises with a liquid edge; then the pour scene stops drawing and the
  DOM payoff (photo, name · price from `menu.ts`, "iced coffee" pill, squiggle arrow) sits on the page's cream.

## Scroll timeline (svh, POUR_RUN = 720, overlap 45)

| s (svh)   | beat        | what happens                                                                                 | camera                                   |
| --------- | ----------- | -------------------------------------------------------------------------------------------- | ---------------------------------------- |
| 0 – 45    | dive        | iris from the GOAT's cup; inside: dark top view into the empty glass                          | top-down, close                          |
| 25 – 115  | reveal      | light sweep across the glass, studio wakes, short turntable (~40°)                             | rises out to 3/4, slow dolly back        |
| 110 – 205 | ice         | 6 cubes fall one by one, strike bottom and each other, bounce, settle; shudder + droplets     | macro low on the bottom, then mid        |
| 205 – 320 | milk        | stream from above, crown on the ice, level rises, cubes lift and bob, ripples, foam ring       | crown macro → mid                        |
| 320 – 500 | espresso    | thin amber stream with crema, clouds and tendrils sinking, marbled layers (longest beat)      | closest macro, slow push along the glass |
| 500 – 590 | finish      | stream stops + last drip, glass turns, condensation beads, a few slide, light sweep           | pull back                                |
| 555 – 625 | cameo       | wide hero shot: GOAT next to the finished glass, cup raised (≤ 12°)                            | wide                                     |
| 610 – 660 | curtain     | cream curtain rises with a liquid edge                                                        | —                                        |
| 640 – 700 | payoff      | DOM payoff as main                                                                            | —                                        |

Words (in, out): ice 118 → 195, milk 214 → 312, espresso 330 → 490. cueSound on entering each beat forward (kept).

## Milestones

- [x] M1 studio, glass, camera path, hero → pour transition (+ remove the footage pipeline)
- [x] M2 ice
- [x] M3 milk
- [x] M4 espresso marbling
- [x] M5 finish, GOAT cameo, payoff
- [x] M6 tiers, performance, fallbacks (stills script, reduced motion, no-WebGL, precompile timing, resize matrix)
- [x] M7 look-development rounds (≥ 3, comparison sheets here)
- [x] M8 final checks (CLAUDE.md §2 + brief's checks, servers stopped, netstat)

## Log

### M1 — done

Files (all new unless noted):
- `src/lib/pour-plan.ts` (rewritten: plan in svh, `pourView` bridge), `src/lib/stage.ts` (pour status, `requestPour`, no more `covered`)
- `src/three/pour/`: `glsl.ts` (shared GLSL: studioEnv cards, noise, dither), `shared.ts` (module uniforms the scene drives —
  React's compiler forbids mutating hook results, so per-frame state lives here), `choreo.ts` (camera keys with fit boxes,
  lights, sweep, turntable, iris, curtain, word slides), `glass-shape.ts` (profile + lathe with aSurf/aAngle),
  `glass.tsx`, `studio.tsx`, `words.tsx`, `overlay.tsx` (Mask + Overlay), `refraction.tsx`, `pour-scene.tsx` (default export)
- `src/three/pour-link.ts` (coversHero), `src/three/stage.tsx` (pour View index 2, lazy chunk, error gate, new `active`),
  `src/three/hero/hero-scene.tsx` (hides its scene while covered)
- `src/components/sections/pour.tsx` (rewritten DOM side), `src/index.css` (pour-view, backdrop, data-words)
- Removed: `src/lib/pour-player.ts`, `frame-sequence.ts`, `net-meter.ts`, `src/data/pour-frames.ts`, `scripts/pour-frames.mjs`,
  `public/assets/pour/` (8.3 MB), `assets:pour`; CREDITS clip rows + FFmpeg row; README note; CLAUDE.md §8, cafe-motion,
  cafe-media updated.

Decisions:
- Studio wall calibrated so its brightest point is the brand deep blue #0D4D80 after the stage's exposure (paper = NAVY_LIN/1.5).
- Words stand on a plane at z = −1.3 (behind the glass, in front of the cove, which hid their lower half on the back wall);
  placed per beat from that beat's camera, separate layouts for portrait / landscape.
- Glass: one DoubleSide transparent premultiplied mesh (three draws back faces then front faces). Back-wall reflections × 0.45.
  Print = the wordmark paths on a CanvasTexture, deep blue, top → bottom, 0.5 tall from y 0.44.
- Iris centre from the canvas rect (R3F's `size.top` is not a screen position).
- Precompile ~340 ms in dev (desktop, high), written to `.stage-canvas[data-pour-compile-ms]`.

Numbers: initial JS 138.61 KB gz (was 139.80: the footage painter import left the main bundle); pour chunk 11.7 KB gz.

Open: the dive starts as a black disc over the cup (could start smaller, at the lid); caustic on the floor reads a bit like a
light leak; floor reflection of the glass is weak; ice/milk/espresso not built yet (M2–M4).

### M2 — done

Files: `src/three/pour/ice.tsx` (instanced cubes + drops, one draw each), `ice-shape.ts` (rounded-cube grid, glass floor /
clearance, rounded-box SDF), `motion.ts` (pure motion: liquid level, cube poses, drops — Node-importable),
`ice-rest.ts` (GENERATED), `scripts/pour-ice.mjs` (`npm run pour:ice`); edits: `choreo.ts` (easing re-exported from
motion, `STRIKES` from the first cube's hit), `shared.ts` (`uViewProj`), `pour-scene.tsx` (glass + ice share one turn group),
`glass.tsx`, `stage-root.tsx` (InstancedMesh in `extend`).

Decisions:
- No physics engine. `pour-ice.mjs` drops each hand-placed cube (yaw/tilt, layer) straight down until first contact with the
  exact rounded-box SDF (cubes + glass floor/walls), writes the rest poses, then imports `motion.ts` and replays every scroll
  position (s 100 → 720, step 0.2) checking cube–cube, cube–glass and drop–glass/cube separation; it exits 1 on any overlap.
  Last run: closest cubes 0.0077, closest to glass 0.0036, closest drop 0.0019 — nothing overlaps.
- Motion (all closed-form in s): gravity parabola + drift + tumble that lands exactly on the rest orientation; two hops
  (0.022, 0.0055); later impacts jolt neighbours (decaying sine); buoyant lift = softplus of (level − stack top + 0.05) so
  cubes float up as the milk arrives; bob + raft turn only while a stream runs.
- Stack: 2 on the floor, 2 tipped across them, 2 jumbled on top (top y 0.82). A tidy 2×3 tower read as a CG cliché.
- Shading (one ShaderMaterial, object-space ray): refract in (1.31), exit through the box with a rounded exit normal, one
  TIR bounce, sample the refraction buffer where the ray lands ~1.3 behind (words, wall); absorption tint; faint 7 % scatter
  veil; frozen core = off-centre ellipsoid × vertical feather noise, density varies per cube (some nearly clear); bubble
  strings; crack sheets in half the cubes; bevel glow from the studio cards; sub-pixel edges shade as a soft average
  (fwidth of the object normal) so they don't crawl.
- Drops: 5 tiny beads flung by the first impact, ballistic, then flatten and fade; shaded mostly as catch-lights (dark specks
  on a dark set read as dirt).

Numbers: pour chunk 17.1 KB gz (was 12.1); initial JS unchanged 138.61 KB gz; `pour:ice` runs in ~4 s.
Sheets (scratch, not kept): 390 / 1440 at s 126–204, low tier, drop frame sequence s 132.6–139.

Open: the cubes have no contact darkening against each other / the glass floor; the floor-level shadow of the stack is
only the glass's shadow; the cube faces could carry a faint melt-water sheen streak (M7).

### M3 — done

Files: `src/three/pour/drink.ts` (per-frame drink state: level, surface radius, meniscus, ice uniforms, each stream's
landing point / age / flow, rings and swell, floor shadow + column colour), `liquid.tsx` (the drink body), `stream.tsx`
(stream tube, splash crown, crown droplets — reused for espresso in M4); edits: `motion.ts` (STREAMS, fallTime, flowAt,
headAt, POUR timing from the streams, impactAt/iceDistance/icePoses, hash01), `shared.ts` (uDrink, uRipple, uIceInv,
uIceDim), `glsl.ts` (MILK chunk; two new studio cards: LOW warm card front-right below the horizon, BACK soft card high
behind), `choreo.ts` (POUR_TURN, milk camera keys), `glass.tsx` (low tier: thick edges only tint the drink),
`pour-scene.tsx` (updateDrink, Liquid, Stream).

Decisions:
- Stream = a tube of parcels: ring radius from the flow when that parcel left the unseen source (y 2.8), so the head
  falls and the tail thins by themselves; r ∝ v^-½ narrowing, necks travelling down, a sway pinned at the landing point.
- The milk lands on the top cube (s ≈ 221, y 0.735, tilted face): crown = a thin sheet rising in 12 uneven points around
  the face normal, 12 droplets flung off its points (ballistic, killed before they could touch the glass or once under
  the surface), sinking by ~9 svh into a small collar. From s ≈ 286 the level has passed that cube and the stream
  plunges into the milk: rings + swell (a bump in the surface shader, the geometry stays flat) + a few bubbles.
- Glass turned: the print rests ~43° right (POUR_TURN 0.75) during the pours — it covered the stream and crown dead
  centre; it passes the lens during the reveal and turns back to face the hero camera in the finish.
- Drink body: side / surface / floor of one mesh shaped in the vertex shader from uDrink; opaque (depth hides the
  submerged ice); in the refraction buffer so the glass's thick edges and the ice above the surface see it. Cubes near
  the wall show through as cooler patches (SDF of the 6 cubes, exaggerated to ~3 cm), foam ring at the wall, waterline
  around the ice.
- Vertical cylinders seen from above reflect the floor, so the stream and the glass had no sheen: the LOW card (−12°
  elevation, front-right) gives them one; the BACK card gives the drink's surface and the ice tops a grazing glow.
- Milk light: wrapped key (deep scattering), top, low card, a little navy; rims shine through thin parts. Gradients:
  brighter under the surface, a little darker low down, greyer edge-on.

Numbers: pour chunk 23.8 KB gz; initial JS 138.61 KB gz (unchanged).

Open (M7): crown reads a little "plastic" (thicker than real); the stream lacks a strong specular line; milk side could
use more modelling (the glass's own highlight band helps); the milk running down the cube it lands on is not modelled.

### M4 — done

Files: `src/three/pour/noise3d.ts` (new: a 32³ RGBA tileable gradient-noise volume built in code, 128 KB of GPU
memory, no download), `liquid.tsx` (espresso field + raymarch), `stream.tsx` (`ESPRESSO` define: dark translucent
stream; crown/droplets scaled by kind), `drink.ts` (uEsp, uEspShape), `shared.ts`, `motion.ts` (espresso lands at
local (−0.12, 0.16): front-centre near the wall, clear of every floating cube for the whole pour — searched offline),
`choreo.ts` (espresso camera keys on the landing point), `pour-scene.tsx` (second Stream, Liquid gets the tier).

Decisions:
- Marbling = a concentration field c(p) evaluated inside a short raymarch into the drink (low 3, mid 5, high 7 steps
  over 7 cm): milk scatters strongly (opaque within ~2 cm), espresso absorbs blue first (Beer–Lambert, so thin = amber,
  thick = dark brown). The side and the surface both march; the stream itself absorbs by its chord length.
- c(p): a dark layer that spreads from the landing point (radius grows over ~30 svh) and thickens as it pours; plumes
  are columns hanging from it (noise mostly in xz, stretched in y), each reaching its own depth, meandering, thinning,
  heads billowing; fine wisps; a caramel haze behind; a slow swirl; after the pour (s 462–560) everything softens into
  a gradient. All a pure function of s.
- Crema: golden foam where it lands, breaking into soft patches as it spreads; the rest of the surface is dark and glossy.
- Tried and dropped: iso-line "veins" (read as contour lines), high-frequency 3D noise (cow-print blotches).

Numbers: pour chunk 26.8 KB gz (was 23.8); initial JS 138.61 KB gz (unchanged).

Open (M7): desktop money shot is very close (blotchy at 1440); surface sheen during espresso is dull; plumes could
use a touch of fine scattering light at their edges.

### M5 — done

Files: `src/three/pour/goat-cameo.tsx` (new), `choreo.ts` (`CAMEO`, `cameoAt`, finish + wide hero camera keys, the glass
turns its print to the camera, az −16), `glass.tsx` (condensation: mist, two bead layers, four sliding drops that wipe
a track), `drink.ts` (`uCondense`, latte-coloured light column), `pour-scene.tsx` + `stage.tsx` (`model` prop; the goat
is shown during the precompile so its programs are ready).

Decisions:
- The GOAT is the hero's GLB (same URL → `useLoader` cache, no second download), cloned, re-shaded with the studio's
  lights (flat colours from his own materials: no new colours). Pose is a pure function of s: head turns to the camera
  (look limits from the hero), raises the cup ≤ 12°, tail flicks twice. Shades stay on.
- He fades in with the light sweep: on mid/high he dissolves out of the refraction buffer (he is not in it himself),
  on low by alpha. Never pops at a frame edge.
- The "last drip" is the espresso stream's own tail thinning and letting go (no separate object).
- Condensation is procedural on the glass (no texture): beads appear one by one as `uCondense` rises, sub-pixel beads
  are skipped (no shimmer); drops start at s 516 + 14 k and slide with gravity, clear of the print.

### M6 — done

Files: `scripts/pour-stills-capture.js` (new: the Playwright routine that captures the stills from the real render),
`scripts/pour-stills.mjs` (new, `npm run pour:stills`: PNG → AVIF + WebP), `public/assets/pour/stills/` (6 × 2
formats), `src/components/sections/pour.tsx` (`PourStill`: reduced motion stack + the no-WebGL / failed backdrop that
crossfades by beat), `src/index.css`, `words.tsx` (the atlas waits for CS Lamont), `pour-scene.tsx` (dev `?still`
mode, refraction-variant precompile for every refraction-layer mesh), `liquid.tsx` (march early exit), `glass.tsx`
(drops/beads/CA guards), `stage.tsx` (monitor cooldown, dev `?monitor=off`), `package.json` (`pour:stills`).

Stills (captured at s 203 / 321 / 516, high tier, no vignette/grain, DOM hidden; 720×1280 and 1600×900):
ice 22.6/37.2 KB phone (avif/webp), 16.5/27.3 desktop · milk 17.7/28.7, 13.7/24.1 · espresso 42.7/55.8, 26.0/36.2.
Loaded only when needed: reduced motion (lazy `<picture>` per step) or no WebGL / failed pour (backdrop).

Perf (Playwright Chromium, Intel Iris Xe iGPU via ANGLE D3D11, laptop on AC):
- Precompile (idle time): high 77–188 ms, mid 102 ms, low 55 ms. Found 5 programs still compiling during the first
  scrub on high (the refraction buffer's variants of liquid, streams and crowns: render targets get no tone mapping and
  linear output, so three builds separate programs). Fix: compile every refraction-layer mesh with the target bound.
  After: 0 programs compiled during scrubbing on every tier.
- Phone 360×740, 4× CPU, first (cold) scrub per beat — ice / milk / espresso / finish fps:
  high 57.9 / 57.6 / 55.2 / 54.2 · mid 59.1 / 58.2 / 55.8 / 52.8 · low 60 / 57 / 55.8 / 57.9. Hero 60 (same run).
  Peak draw calls 28 (finish, GOAT on), triangles 63 K (high) / 55 K (low).
- Desktop 1440×900 (DPR 1 headless), high, level held: ~55–60 everywhere but the espresso close-up (s ≈ 430): ~40
  (fill-bound: half resolution → 56; the glass is ~2/3 of it: double-sided, up to 4 layers per pixel at the close-up).
  The iGPU's absolute numbers swing a lot between runs (same frame 21–44 fps); compare only within one run.
- Found: a PerformanceMonitor decline rebuilds the pour's variants; the stall read as the next slow sample and the level
  cascaded high → low in one beat. Fix: 3 s cooldown after any level change.

Numbers: pour chunk 30.59 KB gz; initial JS 138.85 KB gz.

Open (M7): espresso close-up framing on desktop (also the fill cost), phone cameo composition small.

### M7 — done (3 rounds)

Method per round: `beats` capture (12 frames, s 30–665, `?quality=high&monitor=off`, 390×844 and 1440×900) →
critique every frame → change → capture again. Sheets (WebP, one row of 12 frames each):
`look-r1-before-{390,1440}.webp` (= the M6 state), `look-r1-after-*`, `look-r2-after-*`, `look-r3-after-*`.
Each round's "before" is the previous round's "after".

Round 1 — critique of the M6 state: grain read as speckle on the dark sweep; a smudge in the empty glass (the floor
caustic seen through the glass from above, not the sweep — checked by muting the sweep); the milk top flat and plastic;
the espresso landing a muddy, sandy puddle; the espresso close-ups too close and blotchy (desktop worst, also the
fill cost); "milk" hidden by cubes at 1440 s 230. Strong already: the ice drop, the finish, the cameo wide shot, the
payoff. Changes: caustic → a crisp lens teardrop with a focal line (`studio.tsx`); grain 0.075 → 0.045 (= the hero's);
crema calmer (tiger stripes coarser and softer, no bubble speckle); two narrow strip-softbox reflections on the liquid
surface (`liquid.tsx`); espresso framing pulled back (`choreo.ts` s 344 / 414 / 482). Tried and reverted: one big soft
card reflection (washed out the espresso surface), landscape "milk" lower (worse at s 290).

Round 2 — critique: a fragment of the 3D "espresso" word stood outside the glass at s 480 (the wider framing showed its
exit); the milk stream a flat white ribbon; the milk top still one flat white with the side; the phone cameo small with
a wide empty margin. Changes: espresso word window ends at 446 / 464 (was 474 / 492: gone before the framing widens;
`pour-plan.ts`); a crisp key-light line down both streams (`stream.tsx`); the milk top a shade cooler and darker than
its lit side (`liquid.tsx`, fades out as the espresso arrives); phone cameo closer (`choreo.ts` s 604 / 670 fit and
target). Also: the capture waits longer for s ≥ 600 (the s 665 "goat over the cup" frame in round 1 was the scrub still
catching up — re-shot with a longer settle, it is the clean payoff).

Round 3 — critique: the ice cores were round "starbursts", the same in every cube; the phone "espresso" word cut by
the frame edge at s 350. Changes: each cube's cloudy core is a thin feathered sheet turned its own way (`ice.tsx`: an
off-centre flattened ellipsoid, rotated per seed, density × 52 so the thinner sheet still reads); feathers kept
vertical (a radiating version read as a starburst again); phone espresso word placed from s 384, width 0.74, y 0.62
(`words.tsx`). Its tail passes behind the glass wall at s 420 — that is the intended refraction.

Numbers after M7: pour chunk 88.18 KB / 31.26 KB gz; initial JS 411.20 KB / 138.84 KB gz; CSS 7.88 KB gz.

Weak spots left (honest): the milk top still reads more "satin plastic" than liquid at the s 290 close-up; the
espresso close-up (s 420–480) has one bright vertical band (the key through the glass wall) and the marbling, though
it moves well in motion, looks blotchy in a still; the phone milk word sits partly behind the stream (by design, it
refracts) but the cubes cover its lower half at s 230.

### M8 — done

Fixes found by the checks:
- Per-frame JS (profiled at 4× CPU): `impactAt` (where a stream lands: on the ice or the drink) marched down in fixed
  0.008 steps, ~100 steps × 7 cubes, re-inverting every cube's rotation each step. Now: inverse rotations once per s,
  a bounding-sphere early-out per cube, and a step of the (exact) distance itself, falling back to 0.004 near a surface
  — it can never skip what the old march caught. Checked against the old march on 30 060 samples (s 140–640, 60
  landing points): max difference 4.5e-7, no ice/drink mismatches; 2.8× faster before the early-outs counted
  (`motion.ts`).
- three checks each program the first time it draws (info logs, link status: calls that wait on the driver) — that
  landed in the first frames of each beat. The precompile now runs those checks on each new program in idle time, one
  per task; a program that cannot run (diagnostics.runnable false) reports `failed` → the stills. The stage now also
  unmounts the pour's View once it is `failed` (`pour-scene.tsx`, `stage.tsx`). Tested end to end by making the
  liquid's program fail to link: three logs the shader error, the View unmounts, the ice still shows.
- The stills were captured before M7: re-captured from the final render (`.playwright-mcp` copy of
  `scripts/pour-stills-capture.js` — the file now runs as is through `browser_run_code`'s `filename`; its header comment
  and trailing `;` used to break that — then `npm run pour:stills`): ice 22.7/37.6 KB phone (avif/webp), 16.4/27.3 desktop
  · milk 17.8/29.3, 13.6/23.9 · espresso 42.5/55.6, 25.7/35.8.
- 360 px: the cameo's glass touched the left edge; s 604 / 670 width fit 2.26 / 2.32, target x 0.565 (portrait only —
  landscape is height-bound).

Sheets: `final-strip-360.webp`, `final-strip-1440.webp` (every beat), `seq-hero-to-pour-390.webp`,
`seq-ice-drop-390.webp`, `seq-milk-crown-390.webp`, `seq-espresso-marbling-1440.webp` (frame labels are s + 100).

Perf — Playwright Chromium, Intel Iris Xe via ANGLE D3D11, laptop on AC (100 %, Balanced plan). Scrub of each beat
once, cold, 3 s each, level held (`?quality=…&monitor=off`), mean fps / draw calls / triangles:
- phone 360×740 DPR 1, 4× CPU (throttled after load): hero 59.7 · dive / ice / milk / espresso / finish:
  high 57.7 / 51.6 / 55.0 / 53.3 / 52.3 (calls ≤ 28, tris ≤ 63 K) · mid 58.7 / 55.3 / 47.6 / 46.0 / 49.7 ·
  low 58.0 / 56.0 / 51.7 / 48.6 / 49.6 (≤ 26 calls, 55 K tris). Before the two fixes (same day): high 49 / 45.7 / 44.2 /
  35.9 / 41.3. p95 frame 33 ms (an occasional second vsync), never 50+ after the fixes.
- phone, auto tier (DPR 2 → 1.5, monitor on), 4× CPU: 55.6 / 51.3 / 45.9 / 43.7 / 46.3; hero 60.
- the same phone profile unthrottled: 59.7 / 59.3 / 56.3 / 44.3 / 56.0 — only the espresso close-up is GPU-bound.
- desktop 1440×900 DPR 1: high 48.9 / 48.9 / 47.0 / 45.3 / 46.3 (finish 81 K tris, 28 calls); auto (stays high: the
  monitor's 60 Hz bounds are 40–60) ≈ the same; hero 60. Fill-bound on this iGPU (the glass, double-sided).
- The M6 phone numbers (55–58) were taken with the monitor on, which can step a level down mid-run: not comparable.
  This iGPU's absolute numbers swing ~±15 % between identical runs.
- Precompile: 112–579 ms with Chrome's shader cache warm; cold (first run after a shader change) 3.7 s (low) – 5.3 s
  (mid) on D3D11 (HLSL compile). It is async and in idle time, while the visitor is on the hero.

Bytes (production preview, cache off): scrolling the whole pour downloads nothing more. What the pour needs is
prefetched after the intro and the goat: its chunk 31.4 KB gz + the payoff photo 18 KB + Gerstein 18 KB (the payoff's
name; `main` loads those two as well). `main`: 3.82 MB (phone) / 3.98 MB (desktop) of frames. Pour chunk 88.53 KB /
31.43 KB gz; initial JS 411.20 KB / 138.84 KB gz (139.80 before the branch); CSS 7.88 KB gz.

Production preview checks (`vite preview`, cache off, 360 / 390 / 768 / 1440, touch on the phones): scrolled through
the whole pour at each width, live at each; a real resize / rotation mid-pour (s 300) keeps the place (3.00 → 3.00
of the pour, `scroll-anchor`). Reduced motion: no 3D, the three stills stacked with their words, the payoff.
No WebGL: the stage logs its one `[stage] falling back to the poster` warning, each beat shows its still (ice / milk /
espresso by scroll), then the payoff. Console otherwise only R3F 9.8's own `THREE.Clock` deprecation warning (fiber
creates `state.clock`; nothing of ours uses Clock).

Open after M8 (honest list):
- Desktop iGPU scrub ≈ 45–50 fps at high (fill: the double-sided glass + the half-size refraction pass); phone at 4×
  CPU 46–55 in milk / espresso / finish. The monitor keeps high on this machine (its bounds decline below 40).
- First visit on Windows / ANGLE: the precompile can take 3.7–5.3 s (HLSL). It is idle-time and async, but on a slow
  machine a fast scroller could reach the dive first and see the poster / stills hand-over instead of the 3D.
- A runtime tier step (monitor decline) swaps programs: one visible hitch, once.
- Look: the milk's top still reads satin rather than wet; the espresso marbling is blotchy in a still frame (fine in
  motion); the studio's bright vertical card band is strong behind the glass on phones.
- Landscape phone (740×360): the 3D "milk" word sits close to the top edge at s ≈ 300 (portrait and desktop are fine).
