---
name: cafe-motion
description: seemore motion rules — which library owns which element, Lenis + ScrollTrigger setup, the single 3D canvas and quality tiers, the lens system, mobile touch equivalents, and how the GOAT mascot moves. Read before any animation, scroll, 3D, shader or interaction work on the seemore page.
---

# cafe-motion

## 1. One owner per element

Never animate the same element + property with two libraries. Pick the owner from this table:

| Owner                                        | Owns                                                                                                                                                                                                              | Never use it for                                       |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| GSAP + ScrollTrigger (`gsap`, `@gsap/react`) | everything linked to scroll: pinned scenes, scrubbed timelines, section progress values, the intro timeline, DrawSVG strokes (logo, lenses), MorphSVG (lens shape), SplitText headlines, the page day→night color | per-frame 3D math, UI enter/exit of React components   |
| Lenis                                        | smooth wheel scrolling — one instance for the whole page                                                                                                                                                          | anything else                                          |
| R3F `useFrame`                               | per-frame 3D: goat head look-at, idle breathing, shader uniforms, camera damping                                                                                                                                  | DOM elements                                           |
| Motion (`motion/react`)                      | component UI: menu tabs (`layoutId` indicator), card hover/tap, item dialog/drawer enter/exit (`AnimatePresence`), drawer drag-to-close, buttons, sound toggle                                                    | scroll-linked animation                                |
| Anime.js v4                                  | small self-contained SVG loops: steam wisps on hot drinks, small decorative line drawings                                                                                                                         | scroll-linked animation, anything GSAP already touches |
| CSS                                          | color/background hover, focus rings, reduced-motion fallbacks                                                                                                                                                     | complex sequences                                      |
| React Bits / 21st.dev piece                  | its own internals                                                                                                                                                                                                 | — never animate its internals from outside             |

**Bridge between GSAP and 3D:** GSAP never tweens three.js objects directly. ScrollTrigger writes plain numbers into a shared store (`src/lib/scroll-state.ts`, e.g. `scrollState.pour = 0..1`), and `useFrame` reads them and applies them with damping (`maath` `easing.damp`). One writer, one reader.

## 2. Smooth scroll setup (once, at the app root)

```ts
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

const lenis = new Lenis(); // touch keeps native scrolling (syncTouch stays false)
lenis.on("scroll", ScrollTrigger.update);
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);
```

- Wrap it in a hook or provider, destroy Lenis and remove the ticker callback on unmount.
- With `prefers-reduced-motion: reduce`, do not create Lenis at all — native scroll.
- After fonts and above-the-fold images load (`document.fonts.ready`), call `ScrollTrigger.refresh()`.
- Check current Lenis and GSAP docs with Context7 before changing this.

## 3. GSAP in React

- Use `useGSAP(() => { ... }, { scope: ref })` from `@gsap/react` for every GSAP block — it cleans up tweens and ScrollTriggers on unmount.
- Register plugins once: `gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText, DrawSVGPlugin, MorphSVGPlugin, Flip)`.
- Use `gsap.matchMedia()` with conditions for desktop, mobile and reduced motion. Each breakpoint gets its own timeline; never one timeline that "kind of" works on both.
- SplitText: English text by **lines or words only**, with line masks for reveals. Revert splits on cleanup. Never split Arabic into characters if Arabic is ever added.
- Animate `transform` and `opacity` only for continuous motion. No React state updates per frame — use refs.
- Pinned scenes use `svh`/`dvh` heights so the mobile URL bar does not jump them.

## 4. Timing tokens (`src/lib/motion-tokens.ts`)

- Durations: micro 0.2 s · UI 0.35–0.5 s · scene 0.8–1.2 s.
- Eases: UI `power3.out` · scene `power2.inOut` · idle `sine.inOut`.
- Motion springs: UI `{ stiffness: 300, damping: 30 }` · drawer `{ stiffness: 400, damping: 40 }`.
- `<MotionConfig reducedMotion="user">` at the app root.
- Scrub smoothing for scroll scenes: `scrub: 0.6` (heavy DOM: `scrub: 1`).

## 5. The 3D stage

- **One transparent canvas for the whole page** (`src/three/stage.tsx`), fixed behind the DOM, with a drei `<View>` per section (`<View.Port />` inside it). Never a second canvas. It is transparent: the cream/navy behind the 3D is the page's own, so posters, page and 3D match to the pixel.
- The canvas is our own `StageRoot` (`src/three/stage-root.tsx`, R3F `createRoot`), not R3F's `<Canvas>`, which registers the whole THREE namespace and keeps all of three in the bundle. A new three element used in JSX (in our code or inside a drei piece) must be added to its `extend({ ... })` list.
- The 3D code is a lazy chunk (`React.lazy` + `Suspense`), loaded after the intro starts. Beside it, the small prepare chunk (`src/three/prepare.ts`) runs detect-gpu and starts the tier's GLB download at once, so model and code download in parallel. The hero's first paint is a poster `<img>` rendered from the same camera, so the swap does not jump.
- Quality tier at start with `detect-gpu` (`getGPUTier`) — its benchmark files are self-hosted (`scripts/vite-plugin-gpu-benchmarks.ts`, `benchmarksURL`), never a third-party CDN. The tier decides the DPR cap (`[1, 1.5]` max on phones, `[1, 2]` on desktop), the GLB (desktop or mobile) and whether the finish shader (vignette + grain, our own `src/three/finish.tsx`, not an EffectComposer) is on. Then drei `PerformanceMonitor` steps down at runtime if FPS drops.
- Render only while a View is on screen and the tab is visible (`frameloop` "demand" otherwise).
- Testing: `?quality=low|mid|high` forces a tier (dev and production builds).
- Scroll scenes use a CSS `position: sticky` stage inside a tall section (`svh` units), with ScrollTrigger only writing progress into `scrollState` (`src/lib/scroll-state.ts`) — no GSAP pin, unless a scene really needs one (then say why).

| Tier      | DPR max | Finish (our shader; CA will need the scene texture)            | Textures | Glass / transmission       | Hero lens                                            |
| --------- | ------- | -------------------------------------------------------------- | -------- | -------------------------- | ---------------------------------------------------- |
| low (0–1) | 1       | none                                                           | 1K       | cheap fake glass           | 2D CSS mask over a pre-rendered "seemore view" image |
| mid (2)   | 1.5     | vignette + grain                                               | 1K–2K    | cheap fake glass           | WebGL mask                                           |
| high (3)  | 2       | vignette + grain + light chromatic aberration at the lens edge | 2K       | `MeshTransmissionMaterial` | WebGL mask                                           |

Tiers only change quality. They never remove the story, the lens, the goat, the pour or the menu.

## 6. The lens system

- One `LensProvider` (`src/lib/lens.tsx`) owns the lens state: position, radius, active. Sections read it and decide how to reveal.
- Desktop: the lens follows the pointer (radius ~90 px), damped. Shown only over sections that use it; the native cursor stays usable for links and buttons.
- Mobile: long-press (≥ 350 ms, finger moved < 8 px) turns the lens on at ~60 px **above** the finger (radius ~70 px). While active, only that element gets `touch-action: none`; lifting the finger ends it. A quick swipe must always scroll — the lens must never trap scrolling.
- Reveals: hero → WebGL mask uniform · signature drinks → erase the fog canvas · menu → reveal the hidden "the best V60" card on hit.
- A one-time hint teaches it: "hold to see more" on touch, "move to see more" on desktop.

## 7. Device tilt (mobile)

- iOS: call `DeviceOrientationEvent.requestPermission()` **inside the "see more" tap handler** of the intro (it must be a user gesture). Android needs no prompt.
- Map tilt to the goat's head: yaw ±35°, pitch ±15°, damped (`easing.damp`, lambda ~4). If permission is denied or unavailable → drag-to-look fallback.

## 8. The GOAT — how he moves

- Personality: cool, confident, chill, a bit of a show-off. Slow, smooth, eased. Never frantic, never slapstick, no squash-and-stretch.
- Look-at: head only (neck bone), yaw ±35°, pitch ±15°, damped. Body stays planted.
- Idle: slow breathing (scale ≤ 1.01, ~3 s, `sine.inOut`), cup sways a few degrees now and then.
- Reactions: at most one every 2 s.
- Shades: on all page. In the story they slide down a little once. In the footer finale he takes them off and throws them toward the camera.
- Easter egg: 3 taps within 1.2 s → a small jump (~0.6 s) and a goat sound if sound is on.
- Never off-model: no new colors, props, outfits or text on him.

## 9. Scene notes

- **Intro:** GSAP timeline — lenses draw (DrawSVG), logo writes inside a lens, line reveals, "see more" button. Its tap: tilt permission, sound if chosen, iris-open into the hero (MorphSVG or a clip-path circle).
  - The ring's progress is real (`src/lib/boot-progress.ts`) and tracks only the hero's **first frame**: fonts + the hero poster (critical tasks). Never the 3D: it registers as a non-critical task (reported, for debugging) and keeps loading behind the opened hero, then crossfades in over the matching poster when it is live — also when the visitor is already scrolling (the 3D wakes on the poster's pose and eases to the scroll position).
  - A tap opens the iris at once onto the poster (it waits only for fonts + poster, and for the MorphSVG chunk, all capped at 3 s; without MorphSVG the intro fades out instead).
  - The intro starts as soon as SplitText + DrawSVG (modulepreloaded from index.html) and the inlined display font are in. MorphSVG is used only by the iris: it is fetched when the intro starts, never preloaded, so its bytes do not compete with the main JS on a slow network (CLAUDE.md §10).
  - No skip button: "see more" is the only visible way in, and the place iOS motion permission is asked. Esc is a hidden keyboard shortcut to the end state. Focus starts on the dialog, moves onto "see more" as soon as it is visible, and goes to the hero `h1` after the iris.
- **The pour:** stock macro footage, scrubbed by scroll — not a shader. Order: ice → milk → espresso swirling down → the real iced spanish latte. Scrolling back un-pours.
  - Choreography in svh lives in `src/lib/pour-plan.ts` (iris, beats, wipes, payoff). One scrubbed GSAP timeline per section writes `scrollState.pour`; the painter reads the timeline's value every frame (a refresh re-renders a scrubbed timeline without `onUpdate`, so never rely on `onUpdate` for the drawn position).
  - Painter: `src/lib/pour-player.ts`, a lazy chunk drawing on one 2D canvas (sticky, `100lvh`). The dive opens a lens from the hero cup (`heroCup`), liquid wipes (milk rising, espresso pouring down) carry one beat into the next, the payoff is DOM over the page's cream.
  - Loader: `src/lib/frame-sequence.ts`. Two sets (phone 720×1280, desktop 1600×900, 114 frames; the set follows the canvas aspect). Coarse to fine (every 4th, then every 2nd, then the rest), nearest ahead of the playhead first; frames the painter waits for jump the queue (only coarse ones until the coarse pass is in). Decoded frames are capped (phone 14, desktop 18, LRU) and `close()` waits for idle time. A missing frame shows its nearest decoded neighbour, never a blank; frames blend toward the next planned one.
  - Loading order: nothing of the pour (chunk, frames, payoff photo) before the intro is over and the goat GLB has loaded; then idle-time low-priority prefetch of the coarse pass; the full load starts when the hero is half scrolled.
  - Lite plan: `src/lib/net-meter.ts` measures the real throughput of the frame downloads (plus `saveData` / `effectiveType`); below ~320 KB/s only every 2nd frame is loaded and the blend covers the gap. Fast connections keep the full set.
  - The `covered` flag (`setStageCovered`): while the footage fills the screen (stage stuck, on screen, between the open lens and the reveal) the 3D canvas sleeps. It drops at once when the section leaves or unsticks.
  - Reduced motion: no scrub, no canvas — the three beat stills and the payoff, stacked, with fades.
  - If the footage is ever unavailable, the fallback is a shader pour (uniforms driven from `scrollState.pour`).
- **Resizes:** a phone URL bar must never refresh or move anything (`ignoreMobileResize`, `lvh` for fixed and sticky stages, `svh` for scroll lengths). A real resize or rotation keeps the visitor's place: `src/lib/scroll-anchor.ts` restores the same fraction of the same section after the refresh. Measure the 3D canvas through its wrapper box (`StageRoot`), never the canvas, whose size R3F pins inline.
- **Day → night:** one ScrollTrigger over the whole page scrubs the CSS variable `--sky` from cream to navy. Text colors switch at thresholds so contrast stays AA.
- **Sound (Howler):** off by default; loads only after the toggle is turned on; short sprites (ambience, espresso, ice clink, goat). Remember the choice in `localStorage` inside `try/catch`.

## 10. Reduced motion

- No Lenis, no scrubbed pins: pinned scenes become stacked frames with crossfades.
- The pour shows its three beat stills and the finished drink with simple fades.
- The lens and the goat stay, but calm: no idle sway, no tilt-follow.

## 11. Before you say it's done

- Test at 360, 390, 768 and 1440 px, with touch emulation on mobile sizes.
- Chrome DevTools: 4× CPU throttle on a mobile size — scroll scenes should stay smooth.
- No ScrollTrigger left alive after a section unmounts; no console warnings.
