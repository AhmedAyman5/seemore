# Credits

One row per asset, component or library beyond the base stack (Vite, React, TypeScript, Tailwind CSS, shadcn/ui). See the `cafe-media` skill for the rules.

## Client-provided

| Asset | File(s) | Source URL | Author | License | Notes |
| ----- | ------- | ---------- | ------ | ------- | ----- |
| seemore wordmark, descriptor and menu arrow | `source-assets/brand/*.svg` → `src/components/brand/brand-paths.ts`, `public/favicon.svg` (the "s") | client-provided | seemore | client-owned | vectors from the menu cover; never stretch, flip or recolor outside brand colors |
| GOAT figurine photo | `source-assets/brand/goat-figurine.png` | client-provided | seemore | client-owned | reference for the 3D model and the intro's shades; no longer shipped (the hero poster is now a render of the 3D goat); source is only 617 × 583 |
| product cut-outs (17) | `source-assets/products/*.png` → `public/assets/products/*-480.{avif,webp}` | client-provided | seemore | client-owned | extracted from the printed menu; `iced-spanish-latte` is the menu's shared generic iced-latte photo |
| printed menu | `source-assets/menu/seemore-menu.pdf` | client-provided | seemore | client-owned | prices live in `src/data/menu.ts`, never read from the PDF text layer |

## Fonts

| Asset | File(s) | Source URL | Author | License | Notes |
| ----- | ------- | ---------- | ------ | ------- | ----- |
| CS Lamont Regular (demo) | `source-assets/fonts/cs-lamont-regular-demo.otf` → `public/fonts/cs-lamont.woff2` | https://www.fontspace.com/cs-lamont-font-f125157 | craftsupplyco (https://craftsupply.co/) | Demo — personal use only | **commercial license needed before launch.** Display + category headings (from the printed menu). Demo has letters and space only — no digits or punctuation |
| Gerstein Regular (demo) | `source-assets/fonts/gerstein-regular-demo.otf` → `public/fonts/gerstein.woff2` | https://www.fontspace.com/gerstein-font-f165233 | Grezline Studio — Akhmad Reza Fauzi (https://grezlinestudio.com/) | Demo — personal use only, no commercial use | **commercial license needed before launch.** Item names and prices (from the printed menu) |
| Bricolage Grotesque | `@fontsource-variable/bricolage-grotesque` (dev) → `public/fonts/bricolage-grotesque.woff2`, `public/fonts/cs-lamont-fallback.woff2` | https://github.com/ateliertriay/bricolage | Mathieu Triay / The Bricolage Grotesque Project Authors | SIL OFL 1.1 | body text (opsz 14, wght 200–800); its wght-800 display cut also supplies the digits/punctuation CS Lamont lacks |

## 3D models

| Asset | File(s) | Source URL | Author | License | Notes |
| ----- | ------- | ---------- | ------ | ------- | ----- |
| hero posters (the hero's first frame) | `scripts/blender/render_hero_poster.py` → `source-assets/posters/hero-goat-{stack,split}.png` → `public/assets/posters/hero-goat-*.{avif,webp}` | rendered for seemore by script | built for seemore (Cycles render of the GOAT model below) | original work for the client | same camera, light cards and tone mapping as the WebGL stage (`src/three/stage-rig.json`); no HDRI or other external asset |
| seemore GOAT figurine | `scripts/blender/build_goat.py` → `source-assets/models/goat.blend`, `public/assets/models/goat.glb`, `public/assets/models/goat-mobile.glb` | original model built by script for seemore, references: client figurine photo | built for seemore by script (no imported or traced meshes) | original work for the client | references only looked at: `source-assets/brand/goat-figurine.png` and the reconstruction screenshots in `source-assets/reference/goat/`. The base and cup wordmark is the client's own `seemore-wordmark.svg`, extruded. Review renders are in `source-assets/reference/goat-renders/` |

## Rendered for seemore

| Asset | File(s) | Source URL | Author | License | Notes |
| ----- | ------- | ---------- | ------ | ------- | ----- |
| the pour's stills (ice, milk, espresso; phone + desktop) | `scripts/pour-stills-capture.js` → `source-assets/reference/pour-3d/stills/*.png` → `public/assets/pour/stills/*.{avif,webp}` | captured from the page's own real-time pour (`src/three/pour/`) | built for seemore | original work for the client | reduced-motion and no-WebGL frames; no stock footage or external asset. The pour's first version used Pexels clips — those rows live in git history (commit `6f6f826`) with that version; nothing of it ships |

## Libraries

| Asset | File(s) | Source URL | Author | License | Notes |
| ----- | ------- | ---------- | ------ | ------- | ----- |
| GSAP 3.15 (+ ScrollTrigger, SplitText, DrawSVG, MorphSVG, Flip) | `gsap` | https://gsap.com | GreenSock / Webflow | GSAP Standard "no charge" license (https://gsap.com/standard-license) | commercial client sites allowed; the only exclusion is building a tool that competes with Webflow |
| @gsap/react | `@gsap/react` | https://github.com/greensock/react | GreenSock / Webflow | GSAP Standard license | `useGSAP` hook |
| Lenis | `lenis` | https://github.com/darkroomengineering/lenis | darkroom.engineering | MIT | smooth wheel scroll |
| Motion | `motion` | https://motion.dev | Matt Perry | MIT | component UI motion |
| sharp (dev) | `sharp` | https://sharp.pixelplumbing.com | Lovell Fuller | Apache-2.0 | `scripts/images.mjs`, `scripts/pour-stills.mjs`; not shipped |
| fontTools + brotli (build, Python) | `scripts/fonts.py` | https://github.com/fonttools/fonttools | fontTools authors | MIT | font subsetting, not shipped |
| @gltf-transform/cli 4.5 (dev) | `@gltf-transform/cli` | https://gltf-transform.dev | Don McCurdy | MIT | optimizes (meshopt + quantization), validates and inspects the goat GLBs; not shipped |
| Blender 4.5 LTS (build tool) | `scripts/blender/*.py` | https://www.blender.org | Blender Foundation | GPL-2.0-or-later (the app; models made with it belong to their author) | builds and renders the goat headless; not shipped, not a project dependency |
| three.js 0.187 | `three` | https://threejs.org | mrdoob and three.js authors | MIT | the 3D stage (lazy chunk); its meshopt decoder ships inline with the chunk, nothing fetched from a CDN |
| React Three Fiber 9.8 | `@react-three/fiber` | https://github.com/pmndrs/react-three-fiber | Paul Henschel and Poimandres | MIT | React renderer for the one page canvas |
| drei 10.7 | `@react-three/drei` | https://github.com/pmndrs/drei | Poimandres | MIT | `View`, `ContactShadows`, `PerformanceMonitor`, `PerspectiveCamera` (the studio light is baked with three's own `PMREMGenerator`, which keeps drei's HDR/EXR/gain-map loaders out of the 3D chunk) |
| detect-gpu 6.0 | `@pmndrs/detect-gpu` (renamed from `detect-gpu`) | https://github.com/pmndrs/detect-gpu | Tim van Scherpenzeel and Poimandres | MIT | GPU tier at start; its benchmark data is served from our own origin at `/gpu-benchmarks/` (`scripts/vite-plugin-gpu-benchmarks.ts`), never from unpkg |
| r3f-perf 7.2 (dev) | `r3f-perf` | https://github.com/utsuboco/r3f-perf | Renaud Rohlinger | MIT | dev-only performance overlay (`?perf` in dev); never in the production bundle |
| @types/three (dev) | `@types/three` | https://github.com/three-types/three-ts-types | three-types contributors | MIT | types only |
