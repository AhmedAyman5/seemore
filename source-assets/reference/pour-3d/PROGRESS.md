# the pour — real-time 3D

Living log. A fresh session must be able to continue from this file alone.
Rules: never switch branches, never commit or push; Playwright on localhost only; build + lint pass at the end of every milestone.

## Goal

Scene 2 as real-time 3D inside the one WebGL canvas: an iced spanish latte built in front of the visitor —
empty glass → ice → milk → espresso marbling → finished drink, GOAT cameo, then the DOM payoff.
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
- **Camera** (round 4 — replaces the macro close-ups of M1–M8): a product shot. The whole glass, rim to base and the floor
  under it, is on screen at every moment of the pour, on every screen, with clean backdrop above the rim; the ice and the
  streams fall in from above the frame. Small life only (slow orbit, slow push, drift). No linear easing anywhere.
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
- (Round 4: every pour shader is a raw GLSL3 program, one per kind of object; tiers and the buffer pass are uniforms —
  see Round 4.) Passes (mid/high): a half-res HalfFloat **refraction buffer** (layer 1: backdrop, words, back of the glass, liquid, streams)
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

Camera column: M1–M8. Since round 4 the camera frames the whole glass throughout (`framing.ts`); only the dive is still top-down.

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

## Round 4 — framing and fixes

Brief: a product on a table — the whole glass always visible, ≥ ~25 % clean backdrop above the rim, landscape
740×360 must fit (`framing-target.png` = the closest acceptable framing); look fixes; fewer and cheaper shaders;
60 fps per beat; a tier step-down without a visible hitch.

### Framing — C chosen

`round-4-framing-options.webp`: three options × empty / milk mid-fall / finished × 360, 390, 1440, 740×360 (captured
before this round's look fixes, so its espresso is the old blotchy one — it compares framing only).
- A · farther back, centred (camera aims at the glass, el 9°, rim at 26 % from the top): even margins, but only just
  the brief's 25 % of backdrop above the rim, and the tilted camera converges the glass's sides.
- B · farther back, lower (el 10°, rim at 37 %): the tallest sky for the pours, but the sides still converge and the
  lower eye shows less of the drink's surface.
- **C · level camera + shift lens (el 15°, fov 24, glass 48 % of the height, rim at 32 % from the top)**: the camera
  stays level and an off-axis frustum (a view camera's fall) puts the glass low, so its verticals stay straight like the
  product photo; the higher eye shows the drink's surface (ice tops, the marbled top) on every beat; a third of the frame
  above the rim is clean backdrop for the falling ice, the streams and the word. It fits 740×360 with the base and floor in.

All three are one config each (`FRAMINGS` in `src/three/pour/framing.ts`); `FRAMING = "C"` picks the page's;
`?framing=A|B|C` overrides it for a review (dev and production). The camera's distance is solved every frame from the
glass's real projected rim and base circles (height share, capped by a width share on narrow phones); its life (slow
orbit, slow push, drift) is small by construction, so the glass can never leave the frame. The dive lands on this
wide shot. Ice drop windows were re-timed so every cube is let go above the frame's top edge (`scripts/pour-ice.mjs`,
`ice-rest.ts` regenerated) and both streams start above it (`topEdgeY`, `drink.ts` streamTop). The 3D words stand
behind the glass at the rim's height; the cameo and the payoff are unchanged.

### Look fixes

- Espresso as ink in milk, not blotches: one concentration field (`espresso()` in `liquid.tsx`) — a veil from warped
  noise, feathered edges, a band under the surface that grows with the pour, curtains and wisps hanging from it, a
  landing plume; after the pour it settles into soft caramel layers (like the product photo). The darkest ramp tone was
  desaturated (it read red at the band's edges); no orange hot spots left. Marbling is integrated along the refracted
  view ray (`espAlong`, 2 / 3 / 4 steps by tier).
- Wet milk top: a crisp mirror of the studio plus two strip-softbox lines, a thin meniscus ring at the glass wall,
  ripple rings where a stream lands. Once the espresso is in, the top mirrors less (it read grey at the camera's grazing
  angle) and shows the caramel foam.
- Glass: the back wall's reflection weighs the cards down (the strong vertical band is now two thin strip lines); side
  strip highlights stay on the front wall; the dotted rim highlight (specular aliasing on the bead) is gone —
  roughness widens with `fwidth(N)`.
- Ice reads as ice from the distance: a floating cube refracts the drink's surface (the ray meets the surface plane)
  instead of the floor under it (it read as a dark hole); a thin silhouette rim line; the top two cubes stand clear of
  the drink (`liftAt` 0.11 below the ice top, final 1.17 < rim 1.32).

### Shaders — fewer, cheaper, compiled in order

- Every pour material is a `RawShaderMaterial` (GLSL3) through `rawMaterial()` (`glsl.ts`): three keys a raw program by
  its source, so one program serves the screen and the refraction-buffer pass (`uScreen`: tone map + sRGB + dither on
  screen, linear into the buffer). Tone map = three r187's Neutral × exposure, our own copy.
- Tiers are shared uniform objects (`tier` in `shared.ts`: `uHasRefraction`, `uCA`, `uSteps`), never defines; the
  streams use one program with `uPart` / `uKind`; the goat's paints one program. 29 pour programs → 11 (page: 17).
- Noise is a baked 32³ RGBA `Data3DTexture` (`noise3d.ts`), one fetch instead of ALU noise.
- ANGLE's D3D compiler (fxc) inlines every call: ~6 ms per inlined `softRect`. One `espAlong` / `iceSdf` per liquid
  fragment, one `shadeBead` per glass fragment, rough terms through `studioDiffuse(N)` (a lobe fit of the cards)
  instead of `studioEnv(N, rough)`.
- Precompile: meshes sorted by need (studio, mask, overlay, glass, words, ice, drops, liquid, streams, goat), one
  `compileAsync` each, in parallel (KHR_parallel_shader_compile), then three's first-use checks in idle time as in M8.

Compile, desktop high, Iris Xe / ANGLE D3D11 (`compile.js`: fresh context, a nonce in every shader = cold):
| | before | raw programs | call-site cuts |
| --- | --- | --- | --- |
| cold (2 runs) | 9598 / 8230 ms | 2037 / 2197 | **1076 / 1135** |
| warm | 487 | 166 / 157 | **179 / 214** |

Per program, serial, cold: glass 1667 → 602 ms · liquid 3095 → 478 · ice 1485 → 419 · drops 238 · streams 243 ·
studio 195 · goat 158 · overlay 67 · goat shadow 30 · words 28 · mask 6. Cold, intro end (Esc) → `live` 1.7–1.8 s,
so a visitor who waits ~3 s on the hero gets the 3D; the stills only show on a failed program or no WebGL (no timeout).

### Tier step-down

Nothing compiles on a level change any more (all tiers share programs). The refraction buffer and the 3D words are
decided at the tier the pour starts on and kept for the visit; a step down while the pour is on screen eases
`tier.uHasRefraction` and `uCA` over 0.6 s, and the glass, ice, drops and goat blend their buffered and analytic looks
(off screen it just switches). The pass skips its draw once the blend reaches 0. `__stageLevel(n)` (dev only) forces a
level for QA. Measured mid-espresso, worst frames: desktop 3 → 2 → 1: none over 25 ms (a first run showed one 336 ms
frame right after a screenshot capture; not repeatable). Phone 360, 4× CPU: 3 → 2 none · 2 → 1 one 34 ms frame (one run
89 ms; that step also drops the DPR 1.5 → 1 and the finish, the DPR alone measured clean) · 1 → 0 none.

### Numbers

FPS (mean per beat, 3 s scrub each, level held unless auto; headless Chromium on this laptop, whose blank-page rAF
ceiling is ~49–57):
| run | hero | dive | ice | milk | espresso | finish |
| --- | --- | --- | --- | --- | --- | --- |
| desktop 1440 high — round 3 | — | 52.4 | 53.0 | 48.8 | 42.7 | 51.2 |
| desktop 1440 high — round 4 | 56.5 | 56.0 | 56.3 | 55.6 | 55.7 | 55.9 |
| phone 360 4× auto — round 3 | — | 41.6 | 35.6 | 33.6 | 33.8 | 35.4 |
| phone 360 4× auto (level 3, DPR 1.25) — round 4 | 57.0 | 56.8 | 56.7 | 56.8 | 56.6 | 55.4 |
| phone high — round 3 → 4 | — | 36.2 → 56.1 | 33.2 → 56.4 | 27.0 → 56.9 | 33.1 → 56.5 | 38.4 → 56.3 |
| phone mid — round 3 → 4 | — | 46.4 → 55.6 | 38.8 → 56.0 | 32.7 → 56.0 | 38.4 → 56.5 | 38.0 → 53.7 |
| phone low — round 3 → 4 | — | 45.5 → 53.8 | 46.1 → 54.0 | 40.8 → 55.2 | 39.8 → 56.4 | 40.2 → 55.9 |

Desktop p95 18.5 ms = the same as the idle hero (the frame ceiling, not the pour). Phone CPU per frame (milk, 4×):
low rAF 11.3 → 4.4 ms, render 5.7 → 2.2 ms; draw calls 8 (low) / 13 (mid, high), was ≤ 26–28.
Lower tiers are cheaper where it counts: low has no buffer pass, 2 marbling steps, DOM words.

Bytes: pour chunk 88.53 KB / 31.43 KB gz → 98.22 KB / 35.37 KB gz (own tone map, studioDiffuse, the ink field);
initial JS unchanged 411.20 KB / 138.84 KB gz; CSS 7.89 KB gz. Stills re-captured from the new look (phone avif / webp,
desktop avif / webp): ice 9.8 / 15.5, 8.3 / 13.4 · milk 9.1 / 14.2, 8.5 / 12.6 · espresso 11.3 / 16.8, 9.2 / 13.8 KB.

Checks (dev server): strips of every beat at 360, 390, 1440, 740×360 (+ 768 looked at), frame sequences, low tier at
360 / 1440 / 740×360, reduced motion (stills stacked, no canvas work, no errors), no WebGL (no canvas, each beat's
still, the payoff, no errors), resize matrix mid-pour 1440 → 768×1024 → 390 → 740×360 → 360 → 1440 (s 250.0 → 250.2,
live throughout, framing re-solved), console clean apart from R3F's own `THREE.Clock` warning.
`scripts/pour-stills-capture.js` now targets `localhost` (Vite listened on IPv6 only; 127.0.0.1 was refused).

Sheets: `round-4-framing-options.webp`, `round-4-strips.webp` (every beat × 360, 390, 1440, 740×360),
`round-4-sequences.webp` (ice drop, milk entering from the top edge, espresso marbling; 390×844).

Weak spots left (honest):
- Desktop numbers sit at the headless browser's frame ceiling here; a real 60 Hz desktop and a real phone GPU are
  not measured. The mid-tier phone finish had one 478 ms frame in one run (not in the rerun: GC or the payoff decode).
- At 1440 the glass is ~half the screen's height: product-shot honest, but the marbling is small on a big monitor.
- Ice above the drink's surface refracts an approximation (the surface plane's flat milk tone on low).
- The 2 → 1 step can still cost one frame (34–89 ms at 4× CPU), from the DPR + finish change, not the pour.
- A pour that starts on low never gets the refraction buffer later in the same visit (a step up keeps the analytic glass).

## Round 5 — espresso and desktop size

Round 4 approved (framing C, speed, compile). Two things before merging into `main`: the espresso as the money shot,
and a bigger glass on desktop. Everything else kept as it was.

### The espresso (`liquid.tsx` `espresso()`, `drink.ts`)

Round 3–4's ink field read as soft blobs. Now one concentration field c(p), integrated along the refracted view ray as
before (`espAlong`, `tier.uSteps` 2 / 3 / 4 samples), built from:
- **bloom**: where the stream lands (`uEspShape.xy`), a cloud just under the surface that grows over ~20 svh of scroll;
- **plume**: a narrow column under the landing that fades with depth, while the stream runs;
- **7 ribbons** (`RIBBON`, `TWIST`, `CURL` tables): each starts at its own scroll age, sinks with an easing front, and
  turns as a helix as it descends (its angle = landing angle + offset + twist × depth). Each has a thin stem, a
  billowing head that hooks (curl) and widens, translucent overlaps (screen blend), and a faint haze around it.
  Edges, width and fibres come from the shared 32³ noise volume (3 taps, one of them in helix-aligned coordinates, so
  the fibres follow the turn). The whole field turns slowly with scroll (`uEsp.z`).
- **the caramel layer** (`uEspShape.z`): a noisy band under the surface that thickens with the amount poured.
- **the settle** (s 450 → 515, `uEsp.w`): the field blends into the product photo's layering: coffee in roughly the
  upper half, grading into milk with marbling at the transition, and the ribbons left as a few wisps. It completes
  before the cameo pull-back (506–566), so the GOAT stands next to the finished drink.

Colour: `espRamp` is warmer and more saturated (milk → caramel 0.70/0.44/0.20 → coffee 0.46/0.21/0.06 → dark
0.28/0.13/0.05). The top surface first read salmon, then mauve: its albedo now takes the ramp a little deeper, the
navy studio's mirror (Fresnel) is cut by 72% on coffee and the reflection is tinted warm. The ice reads the drink
around it (`shared.uCoffee`): amber light through the cubes on mid/high, a coffee tint on low.

Pure function of `s` as before (no clock); scrolling back un-pours. Low tier: 2 samples, the same field, the swirl
clearly visible (checked at 360 and 1440).

Compile: the 7-ribbon loop, unrolled by fxc (ANGLE D3D), took the liquid from 478 to 992–1198 ms cold. Its bound is
now `7 + min(uSteps, 0)` (a non-constant bound fxc cannot unroll): back to ~430 ms. Still 11 pour programs (17
page-wide, 15 on low).

### The desktop glass (`framing.ts`)

Framing C got a `landscape` size: `height 0.6` of the viewport (0.65 at the espresso push), `top 0.235` (rim ≥ 22%
below the top edge with the drift). It is blended by aspect (`landscapeAt`, smoothstep 1.05 → 1.3), so a resize or
rotation moves the camera continuously, no jump. Phones in portrait are unchanged (aspect < 1.05). Landscape phones
(740×360) get the same shares. The distance solver keeps the whole glass, base and shadow on screen, and ice and
streams still enter from the top edge (`topEdgeY`). The cameo pair's width share was a hard switch at aspect 1
(0.82 / 0.62): now blended over 0.9 → 1.1. The 3D words were checked at every size (360, 390, 768, 1280×720, 1440,
740×360): inside the frame, with margins.

### The round-4 478 ms frame

Not reproduced in 15 cold mid-tier runs (phone 360, 4× CPU, continuous scrub 0 → 700). Found instead:
- at `live` none of the pour's 4 textures (noise, refraction buffer, words atlas, the glass print) were on the GPU,
  and every mesh's buffers went up on its first draw: 20 → 25 geometries in the dive, → 32 at the cameo (the GOAT's
  buffers, the likeliest cause of round 4's long frame in the finish). The dive start had 70–123 ms frames in 4 of 5
  runs.
- Fix: a warm-up after the program checks, in idle time before `live`: `initTexture` per texture (one per task),
  the refraction buffer allocated at the size its pass uses (`initRenderTarget`), then one draw of the whole scene
  (all shown, no culling) into a 4×4 target. After it, everything is on the GPU at `live` (8 textures, 34
  geometries, nothing new by the cameo) and no new program is created. Cost: 35–39 ms cold, before `live`.
- After the fix, 5 cold runs on a fresh browser: mean 56.6–58.6 fps over the whole scrub, worst frame 67 ms (once
  in the dive start, once at the ice, once mid-espresso), no long frame at the cameo or the finish.
- On a browser that had run ~100 contexts, every number doubled (compile 1.1 s, long tasks everywhere,
  including on round 4's code in an A/B). Measure on a fresh browser.

### Bugs found and fixed

- **Stale frame over the payoff**: drei's View draws with `autoClear` off, and a hidden scene issues no GL call, so
  the last pour frame (the GOAT's cameo) could stay on the canvas over the cream payoff after a fast jump
  (reproduced at 1440 after a reload). The frame the pour stops drawing now clears the canvas once. Round 2's
  "scrub catching up" frame was probably this.
- **3D words after a resize**: they were placed from `useThree`'s size, which inside drei's View portal is not
  updated on a resize, so after one they kept the old screen's layout (too big on 390 after 768). They now place
  themselves for the View's own box (`shared.viewBox`, measured in the hero on mount and on resize, and each pour
  frame), and match a fresh load at every size.

### Numbers

Compile (Iris Xe / ANGLE D3D11, dev server; the machine measured slower today than in round 4, so the baseline was
re-measured with round 4's liquid and ice swapped in):
| | round 4 code, today | round 5 |
| --- | --- | --- |
| per program, serial, cold, 5-run medians, total | 1990 ms (liquid 478, ice 693) | 1978 ms (liquid 430, ice 620) |
| in-page `?cold` precompile, parallel | 530 / 584 / 622 / 612 | programs 552–583 (+ warm-up 35–39) |
| intro end (Esc) → `live`, cold | 1.21–1.32 s | 1.27–1.30 s |

Per program (round 5): studio 97 · mask 4 · overlay 39 · glass 350 · words 13 · ice 620 (bimodal 243 / 613–681) ·
drops 93 · liquid 430 · streams 107 · goat 211 · goat shadow 14. Production preview (`vite preview`, browser
cache warm): 288 ms (360) / 313 ms (1440) to `live`.

FPS (mean per beat, 3 s scrub, headless Chromium, frame ceiling ~57):
| run | hero | dive | reveal | ice | milk | espresso | finish |
| --- | --- | --- | --- | --- | --- | --- | --- |
| desktop 1440 high, round 5 (2 runs) | 60.5 / 60.4 | 54.6 / 54.8 | 56.5 / 54.5 | 55.3 / 53.6 | 55.0 / 53.4 | 56.8 / 55.4 | 54.5 / 53.6 |
| desktop 1440 high, round 4's glass size (A/B, 2 runs) | 60.3 / 60.4 | 52.5 / 54.1 | 56.5 / 56.4 | 56.3 / 55.4 | 54.5 / 53.6 | 58.1 / 56.2 | 54.4 / 55.3 |
| phone 360 4× auto, DPR 2 → 1.5 | 60.4 | 58.6 | 59.2 | 59.9 | 60.1 | **56.0** | 55.2 |
| phone 360 4× high, DPR 2 → 1.5 | 60.5 | 60.0 | 59.4 | 59.8 | 60.1 | 53.4 | 54.6 |
| phone 360 4× auto, DPR 1 | 59.9 | 60.0 | 60.1 | 59.4 | 60.2 | 60.1 | 60.2 |
| phone 360 4× mid, DPR 1 | 60.4 | 59.9 | 60.0 | 59.4 | 60.1 | 60.2 | 60.2 |
| phone 360 4× low, DPR 1 | 60.6 | 60.2 | 59.9 | 59.6 | 60.2 | 60.2 | 60.2 |

A fresh browser; its ceiling here is 60 (round 4's ~56–57 was a long-running browser, which hid the gap below).
Worst frames: phone 67 ms once at s 144 (an ice cube's first contact, auto), otherwise ≤ 50 ms; desktop ≤ 35 ms.
Draw calls 26, triangles 73,385 (desktop) / 54,799 (phone GLB); programs 17 (low 15). Desktop runs ~4–6 fps under
the ceiling (p95 33 ms: a missed vsync every few frames) in every beat, the dive included, and the A/B with
round 4's glass size measures the same: the cost of the whole scene at 1440×900 on this Iris Xe, not of the bigger
glass or the espresso. Laptop on AC power.

Bytes: pour chunk 98.22 KB / 35.37 KB gz → 104.05 KB / 37.54 KB gz (the ribbon field, the warm-up). Initial JS
unchanged: 411.20 KB / 138.84 KB gz; CSS 7.89 KB gz. Stills re-captured (the finish changed; the desktop glass is
bigger) — phone avif / webp, desktop avif / webp: ice 9.8 / 15.5, 9.6 / 16.0 · milk 9.1 / 14.2, 9.0 / 14.8 ·
espresso 11.6 / 17.1, 10.9 / 17.0 KB.

Checks: strips of every beat at 360, 390, 1440 and 740×360 (re-shot after the stale-frame fix); espresso sequences
at 390 and 1440; finished glass vs photo at 390 and 1440; 768 looked at; low tier at 360 / 1440; reduced motion
(390: stills stacked, payoff, no canvas work, no errors); no WebGL (1440: no canvas, each beat's still, the payoff,
only the `[stage] falling back` warning); resize matrix mid-pour 1440 → 768×1024 → 390 → 740×360 → 360 → 1280×720 →
1440 (s 250.0 → 250.2, drawing throughout, framing and words re-solved); production preview at 360 and 1440;
console clean apart from R3F's own `THREE.Clock` warning.

Sheets:
- `round-5-strips-portrait.webp` — every beat at 360×740 and 390×844
- `round-5-strips-landscape.webp` — every beat at 1440×900 and 740×360
- `round-5-espresso-sequence.webp` — s 338 → 500 at 390 and 1440
- `round-5-finished-vs-photo.webp` — s 505 next to `iced-spanish-latte.png`, as served (finish on) and without it

Weak spots left (honest):
- Next to the photo, our milk is a little greyer and the glass's reflections bluer: the navy studio lights it, the
  photo is on white. The vignette darkens the served frame further. The cream curtain and the real photo follow
  within a second, so the handover reads, but it is not a match to the pixel.
- The ribbons are a procedural field, not a simulation: up close at 1440 a sharp eye can see they repeat a family of
  shapes; at the framing-C distance they read as ink.
- Desktop 1440 high is not at the frame ceiling: 53–57 fps with a missed vsync every few frames, in every beat and
  with round 4's glass size too (see above). It was there in round 4, hidden by a lower ceiling. Phones at DPR 1.5
  run the espresso and the finish at 53–56 (auto 56.0, forced high 53.4); at DPR 1 everything is at 60. Next
  candidates if a real device confirms it: the refraction buffer at 0.5 on desktop, or fewer `uSteps` on desktop
  high. A real phone GPU is still unmeasured (headless Chromium on this laptop). 3 of 10 cold runs (before the fresh-browser rerun) had one 70–88 ms frame at the dive start from a
  50–61 ms task (layout, R3F update, first draws, ~20 ms GC; no single culprit).
- `bufferScale` is phone 0.5 / desktop 0.6 of the drawing buffer (unchanged look); a big 4K monitor at DPR 2 would
  still pay for a large buffer.

## Round 6 — polish before merge

Round 5's espresso and finished glass were approved: their look is unchanged (the ribbons only vary among
themselves). Laptop on AC, Iris Xe / ANGLE D3D11, dev server, Playwright Chromium.

### Payoff price
`140 egp` was `--color-navy-muted` (#4A6390, 5.74:1 on the cream: AA on paper, but Gerstein's hairlines at 18 px
made it read as pale grey). Now the menu's navy #234A83 (8.40:1), larger (22.4 px phone, 30 px desktop), with
the amount in Gerstein and the unit `egp` smaller in Bricolage 600 (0.6 em, as the printed menu sets it). Name
8.40:1, category pill 8.40:1. Text still comes from `formatPrice` in `menu.ts`.

### Desktop frame rate (1440 high)
- GPU per mesh (timer queries) put the pour at 10–16 ms on the GPU at 1440, pixel-bound (DPR 0.5 → a solid 60;
  the same holds with the canvas visible vs hidden: hidden 60, visible 50–53 at s 420).
- The studio (sweep, floor, shadow, caustic, lacquer: a smooth picture) was shaded twice, full size on screen and
  again in the refraction buffer. It is now shaded once a frame into a half-size target (`STUDIO_LAYER`) and laid
  on screen and into the buffer by `StudioImage` (`studio.tsx`, `refraction.tsx`). The floor's shadow, contact and
  caustic terms are skipped outside their radius.
- Both targets: 0.5 of the drawing buffer on desktop too (was 0.6), longest side ≤ 1024 (`bufferSize`, `shared.ts`).
- In the buffer the marbling takes ≤ 2 samples (`uBufSteps`); on screen, landscape high takes 3 instead of 4.
- The lens mask stops drawing from the second frame the lens covers the screen.
- Visible change: none. Same build, optimisations on vs off, pixel diff at 1440: mean 0.04–0.16 levels, > 16
  levels on 0.002–0.17 % of pixels, only thin slivers at the glass's thick edges; two identical runs of the old
  code differ by up to 0.16 % (the noise floor). 4 → 3 marbling samples: ≤ 24 levels on ≤ 0.025 % of pixels.
  Sheet: `round-6-before-after-1440.webp`.

FPS per beat (3 s scrub, 3 fresh-browser runs):
| | hero | dive | reveal | ice | milk | espresso | finish |
| --- | --- | --- | --- | --- | --- | --- | --- |
| before | 60 | 56–58 | 54.7–58 | 55.4–60 | 54–59 | 53–57 | 52.7–58 |
| after | 59.7–60 | 55.7–57.3 | 56.4–58.3 | **60** | 59–60 | 50.4–57.3 | 52–54.4 |

Ice and milk are now at the ceiling. The dive, espresso and finish are not: still ~3–8 fps under it, with a missed
vsync every few frames. The espresso's liquid alone is 5–7 ms of GPU at 1440, and the cameo adds the GOAT. The
machine also drifted during the session (the untouched hero ranged 49–60 across runs). Next levers, each a visible
trade-off: MSAA off (it is shared with the hero), a lower pour DPR on desktop, or a cheaper glass.

### Dive-start stutter — cause and fix
Cause: `StageCanvas` kept one on-screen flag per View (`useOnScreen` × 2). As the dive starts, the hero leaves the
screen while the pour is on it: `active` stays true, but the flag flip re-rendered the whole stage — both Views'
React trees — in the dive's first frame (a 43–108 ms React scheduler task at 4× CPU). Round 5's tests started the
scrub inside the dive, after that render, so they only caught it some of the time.
Fix: one flag for both (`useAnyOnScreen`, `stage.tsx`): the hand-over changes nothing, so nothing re-renders.
10 cold runs each, phone 360 at 4× CPU, auto, continuous scrub from the hero (s −140 → 60 in 4 s), worst frame per run:
- before: 50, 33, 133, 50, 66, 133, 50, 67, 50, 133 ms (≥ 66 ms in 5/10; the React task in 7/10)
- after: 50, 50, 33, 50, 33, 33, 83, 50, 33, 50 ms (≥ 66 ms in 1/10, the hero's last frame — 32 ms of CPU in
  `render()`, no React work, no upload; the React task in 0/10)
Scrubbing only the dive (s −25 → 80), 10 more cold runs after: worst 33–50 ms, none ≥ 66.

### Floor light ("spoon")
The caustic's rim + focal line drew a bright elongated streak right of the base. Now a soft pool, Gaussian across,
fading in from the base and out along the light: it reads as light through the glass, not an object. Sheet:
`round-6-closeups.webp` (s 90, s 160).

### Ribbons
Each of the seven has its own head size (0.05–0.088), wander (amplitude 0.07–0.22, frequency 6.5–17, phase) and
noise-channel mix for its width and fibres (`RVAR` / `RMIX` constant tables in `liquid.tsx`): no new program, no
new uniform per ribbon, same overall look. Sheet: `round-6-closeups.webp` (s 380, s 430).

### Ready for main
CLAUDE.md §8, cafe-motion, cafe-media, CREDITS.md (new "Rendered for seemore" row for the stills; sharp row),
source-assets/README.md (video section; new `reference/` section) and this file now describe the 3D pour as the
pour. The footage version is in git history only (commit `6f6f826`). No reference to removed files or scripts
remains outside this log's history entries.

### Numbers
- Phone 360, 4× CPU, DPR 2 (→ 1.5), first context of a fresh browser:
  auto 59.3 · 56.0 · 58.7 · 59.7 · 60 · 57.4 · 60 (hero → finish);
  high 59.0 · 59.0 · 59.7 · 56.3 · 56.4 · 54.1 · 57.3;
  low (DPR 1) 58.7 · 60 · 60 · 59.3 · 60 · 59.3 · 60.
  Mid could not be measured cleanly: late in the session every run on this laptop (including the untouched hero
  and the low tier) dropped to 25–50 fps, and a second context in the same browser halves every number. Re-measure
  mid on a cool machine.
- Compile → `live`: 1.6–1.9 s in a fresh browser's first context (cold shader cache), 0.14–0.35 s after.
- Bytes: pour chunk 107.88 KB / 38.85 KB gz (round 5: 104.05 / 37.54). Initial JS 411.33 KB / 138.89 KB gz
  (+0.05 KB for the price markup); CSS 7.91 KB gz.
- Stills re-captured (the floor light changed). Phone avif / webp, desktop avif / webp: ice 9.6 / 14.9, 9.4 / 15.6 ·
  milk 9.0 / 13.7, 9.0 / 14.3 · espresso 11.5 / 16.8, 10.9 / 16.8 KB.
- Checks: strips of every beat at 360, 390, 1440, 740×360 (`round-6-strips-portrait.webp`,
  `round-6-strips-landscape.webp`); 768 looked at; low tier at 1440 (studio drawn directly, DOM words); a high → low
  step-down mid-espresso; reduced motion (390: stills, payoff, no errors); no WebGL (1440: no canvas, the stills,
  the payoff, only the `[stage] falling back` warning); resize matrix mid-pour 1440 → 768×1024 → 390 → 740×360 →
  360 → 1280×720 → 1440 (s 250.0 → 250.2, both targets resized every time); console clean apart from R3F's own
  `THREE.Clock` warning.
