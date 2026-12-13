# Credits

One row per asset, component or library beyond the base stack (Vite, React, TypeScript, Tailwind CSS, shadcn/ui). See the `cafe-media` skill for the rules.

## Client-provided

| Asset | File(s) | Source URL | Author | License | Notes |
| ----- | ------- | ---------- | ------ | ------- | ----- |
| seemore wordmark, descriptor and menu arrow | `source-assets/brand/*.svg` → `src/components/brand/brand-paths.ts`, `public/favicon.svg` (the "s") | client-provided | seemore | client-owned | vectors from the menu cover; never stretch, flip or recolor outside brand colors |
| GOAT figurine photo | `source-assets/brand/goat-figurine.png` → `public/assets/brand/goat-figurine-{480,617}.{avif,webp}` | client-provided | seemore | client-owned | temporary hero poster until the 3D goat exists; source is only 617 × 583 |
| product cut-outs (17) | `source-assets/products/*.png` → `public/assets/products/*-480.{avif,webp}` | client-provided | seemore | client-owned | extracted from the printed menu; `iced-spanish-latte` is the menu's shared generic iced-latte photo |
| printed menu | `source-assets/menu/seemore-menu.pdf` | client-provided | seemore | client-owned | prices live in `src/data/menu.ts`, never read from the PDF text layer |

## Fonts

| Asset | File(s) | Source URL | Author | License | Notes |
| ----- | ------- | ---------- | ------ | ------- | ----- |
| CS Lamont Regular (demo) | `source-assets/fonts/cs-lamont-regular-demo.otf` → `public/fonts/cs-lamont.woff2` | https://www.fontspace.com/cs-lamont-font-f125157 | craftsupplyco (https://craftsupply.co/) | Demo — personal use only | **commercial license needed before launch.** Display + category headings (from the printed menu). Demo has letters and space only — no digits or punctuation |
| Gerstein Regular (demo) | `source-assets/fonts/gerstein-regular-demo.otf` → `public/fonts/gerstein.woff2` | https://www.fontspace.com/gerstein-font-f165233 | Grezline Studio — Akhmad Reza Fauzi (https://grezlinestudio.com/) | Demo — personal use only, no commercial use | **commercial license needed before launch.** Item names and prices (from the printed menu) |
| Bricolage Grotesque | `@fontsource-variable/bricolage-grotesque` (dev) → `public/fonts/bricolage-grotesque.woff2`, `public/fonts/cs-lamont-fallback.woff2` | https://github.com/ateliertriay/bricolage | Mathieu Triay / The Bricolage Grotesque Project Authors | SIL OFL 1.1 | body text (opsz 14, wght 200–800); its wght-800 display cut also supplies the digits/punctuation CS Lamont lacks |

## Libraries

| Asset | File(s) | Source URL | Author | License | Notes |
| ----- | ------- | ---------- | ------ | ------- | ----- |
| GSAP 3.15 (+ ScrollTrigger, SplitText, DrawSVG, MorphSVG, Flip) | `gsap` | https://gsap.com | GreenSock / Webflow | GSAP Standard "no charge" license (https://gsap.com/standard-license) | commercial client sites allowed; the only exclusion is building a tool that competes with Webflow |
| @gsap/react | `@gsap/react` | https://github.com/greensock/react | GreenSock / Webflow | GSAP Standard license | `useGSAP` hook |
| Lenis | `lenis` | https://github.com/darkroomengineering/lenis | darkroom.engineering | MIT | smooth wheel scroll |
| Motion | `motion` | https://motion.dev | Matt Perry | MIT | component UI motion |
| sharp (dev) | `sharp` | https://sharp.pixelplumbing.com | Lovell Fuller | Apache-2.0 | `scripts/images.mjs`, not shipped |
| fontTools + brotli (build, Python) | `scripts/fonts.py` | https://github.com/fonttools/fonttools | fontTools authors | MIT | font subsetting, not shipped |
