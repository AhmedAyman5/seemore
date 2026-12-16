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

## Stock video (atmosphere only)

Free stock footage for the pour (scene 2). It shows a generic iced latte being made — never presented as the café's own place, people or drink, and never shown with the seemore logo on it. The café's real drink appears after it, as its own product photo.

| Asset | File(s) | Source URL | Author | License | Notes |
| ----- | ------- | ---------- | ------ | ------- | ----- |
| "Adding ice cubes to glass" | `source-assets/video/pexels-14461053-adding-ice-cubes-to-glass.mp4` → `public/assets/pour/{phone,desktop}/` frames 0–27 (`poster.webp`, `f-001`…`f-027`), `public/assets/pour/stills/ice-*.webp` | https://www.pexels.com/video/adding-ice-cubes-to-glass-14461053/ | 宇航 钱 (https://www.pexels.com/@3525678/) | Pexels License (https://www.pexels.com/license/) — free commercial use, no attribution required | the ice beat: 0.6–4.0 s, cropped, graded and resampled to frames by `scripts/pour-frames.mjs` |
| "Pouring milk in a tall glass with ice cubes" | `source-assets/video/pexels-12755440-pouring-milk-in-a-tall-glass-with-ice-cubes.mp4` → pour frames 28–67, `stills/milk-*.webp` | https://www.pexels.com/video/pouring-milk-in-a-tall-glass-with-ice-cubes-12755440/ | Srattha Nualsate (https://www.pexels.com/@srattha-nualsate-2695613/) | Pexels License — free commercial use, no attribution required | the milk beat: 0.3–5.0 s |
| "Iced coffee latte in sunlit room" | `source-assets/video/pexels-38022147-iced-coffee-latte-in-sunlit-room.mp4` → pour frames 68–113, `stills/espresso-*.webp` | https://www.pexels.com/video/iced-coffee-latte-in-sunlit-room-38022147/ | peri (https://www.pexels.com/@peri-2149976252/) | Pexels License — free commercial use, no attribution required | the espresso beat: 4.6–9.2 s |

## 3D models

| Asset | File(s) | Source URL | Author | License | Notes |
| ----- | ------- | ---------- | ------ | ------- | ----- |
| hero posters (the hero's first frame) | `scripts/blender/render_hero_poster.py` → `source-assets/posters/hero-goat-{stack,split}.png` → `public/assets/posters/hero-goat-*.{avif,webp}` | rendered for seemore by script | built for seemore (Cycles render of the GOAT model below) | original work for the client | same camera, light cards and tone mapping as the WebGL stage (`src/three/stage-rig.json`); no HDRI or other external asset |
| seemore GOAT figurine | `scripts/blender/build_goat.py` → `source-assets/models/goat.blend`, `public/assets/models/goat.glb`, `public/assets/models/goat-mobile.glb` | original model built by script for seemore, references: client figurine photo | built for seemore by script (no imported or traced meshes) | original work for the client | references only looked at: `source-assets/brand/goat-figurine.png` and the reconstruction screenshots in `source-assets/reference/goat/`. The base and cup wordmark is the client's own `seemore-wordmark.svg`, extruded. Review renders are in `source-assets/reference/goat-renders/` |

## Libraries

| Asset | File(s) | Source URL | Author | License | Notes |
| ----- | ------- | ---------- | ------ | ------- | ----- |
| GSAP 3.15 (+ ScrollTrigger, SplitText, DrawSVG, MorphSVG, Flip) | `gsap` | https://gsap.com | GreenSock / Webflow | GSAP Standard "no charge" license (https://gsap.com/standard-license) | commercial client sites allowed; the only exclusion is building a tool that competes with Webflow |
| @gsap/react | `@gsap/react` | https://github.com/greensock/react | GreenSock / Webflow | GSAP Standard license | `useGSAP` hook |
| Lenis | `lenis` | https://github.com/darkroomengineering/lenis | darkroom.engineering | MIT | smooth wheel scroll |
| Motion | `motion` | https://motion.dev | Matt Perry | MIT | component UI motion |
| sharp (dev) | `sharp` | https://sharp.pixelplumbing.com | Lovell Fuller | Apache-2.0 | `scripts/images.mjs`, `scripts/pour-frames.mjs`; not shipped |
| FFmpeg (build tool) | `scripts/pour-frames.mjs` | https://ffmpeg.org (Windows build: Gyan.FFmpeg via winget) | FFmpeg developers | LGPL-2.1-or-later / GPL (the tool; its output frames are ours) | trims, crops, grades and resamples the stock clips into frames; not shipped, not a project dependency |
| fontTools + brotli (build, Python) | `scripts/fonts.py` | https://github.com/fonttools/fonttools | fontTools authors | MIT | font subsetting, not shipped |
| @gltf-transform/cli 4.5 (dev) | `@gltf-transform/cli` | https://gltf-transform.dev | Don McCurdy | MIT | optimizes (meshopt + quantization), validates and inspects the goat GLBs; not shipped |
| Blender 4.5 LTS (build tool) | `scripts/blender/*.py` | https://www.blender.org | Blender Foundation | GPL-2.0-or-later (the app; models made with it belong to their author) | builds and renders the goat headless; not shipped, not a project dependency |
| three.js 0.187 | `three` | https://threejs.org | mrdoob and three.js authors | MIT | the 3D stage (lazy chunk); its meshopt decoder ships inline with the chunk, nothing fetched from a CDN |
| React Three Fiber 9.8 | `@react-three/fiber` | https://github.com/pmndrs/react-three-fiber | Paul Henschel and Poimandres | MIT | React renderer for the one page canvas |
| drei 10.7 | `@react-three/drei` | https://github.com/pmndrs/drei | Poimandres | MIT | `View`, `ContactShadows`, `PerformanceMonitor`, `PerspectiveCamera` (the studio light is baked with three's own `PMREMGenerator`, which keeps drei's HDR/EXR/gain-map loaders out of the 3D chunk) |
| detect-gpu 6.0 | `@pmndrs/detect-gpu` (renamed from `detect-gpu`) | https://github.com/pmndrs/detect-gpu | Tim van Scherpenzeel and Poimandres | MIT | GPU tier at start; its benchmark data is served from our own origin at `/gpu-benchmarks/` (`scripts/vite-plugin-gpu-benchmarks.ts`), never from unpkg |
| r3f-perf 7.2 (dev) | `r3f-perf` | https://github.com/utsuboco/r3f-perf | Renaud Rohlinger | MIT | dev-only performance overlay (`?perf` in dev); never in the production bundle |
| @types/three (dev) | `@types/three` | https://github.com/three-types/three-ts-types | three-types contributors | MIT | types only |
