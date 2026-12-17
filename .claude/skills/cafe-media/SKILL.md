---
name: cafe-media
description: seemore asset rules — where originals and shipped files live, allowed sources and licenses, the CREDITS.md format, recipes for images (sharp), video (ffmpeg), 3D models (gltf-transform) and fonts (fonttools), and size budgets. Read before adding, converting or compressing any image, video, model, font or sound.
---

# cafe-media

## 1. Where files live

- `source-assets/` — originals, never shipped, never edited in place:
  - `source-assets/menu/seemore-menu.pdf` — the printed menu
  - `source-assets/brand/` — logo, goat figurine photo
  - `source-assets/products/` — product cut-outs (RGBA PNG) already extracted from the menu, named by the item slug in `src/data/menu.ts`
  - `source-assets/fonts/` — original font files
- `public/assets/` — shipped, optimized files only:
  - `products/` · `brand/` · `posters/` · `models/` · `sounds/` · `textures/`
- `public/fonts/` — shipped `.woff2` files
- Names: kebab-case; product files use the exact item slug (e.g. `rose-cloud-matcha-480.webp`).
- Never re-extract product photos from the PDF and never read prices from it — use `source-assets/products/` and `src/data/menu.ts`.

## 2. Allowed sources and licenses

- Client-owned (the café's): the menu PDF and its product photos, the logo, the goat figurine photo. Use freely on this site.
- Fonts: CS Lamont and Gerstein are **demo** files for the pitch only. Licenses must be bought before launch — keep this in `CREDITS.md`.
- Extra stock only from Pexels, Unsplash, Pixabay or Mixkit. Check the license page at download time.
- 3D: Poly Haven (CC0), Kenney (CC0), Sketchfab **CC0 or CC-BY only** (CC-BY needs visible credit).
- Sounds: Pixabay or Mixkit.
- Anything AI-generated: record the tool and plan in `CREDITS.md`.
- If a license is unclear → don't use it, list it as a TODO in the report.

## 3. `CREDITS.md`

One row per asset, component or extra library that isn't the base stack:

| Asset | File(s) | Source URL | Author | License | Notes |
| ----- | ------- | ---------- | ------ | ------- | ----- |

Client-owned files get "client-provided" as the source.

## 4. Images (sharp)

- Use a Node script `scripts/images.mjs` with `sharp` (dev dependency). It reads `source-assets/`, writes `public/assets/`. Never hand-export.
- Product cut-outs keep transparency: AVIF (quality ~55) + WebP (quality ~75), widths 480 and 960.
- Budgets: product image at 480 w ≤ 60 KB; hero poster ≤ 150 KB; any other image ≤ 200 KB.
- Markup: `<picture>` with AVIF then WebP sources, `srcset` + `sizes`, explicit `width` and `height`, `loading="lazy"` and `decoding="async"` — except the hero poster: eager with `fetchpriority="high"`.
- Real `alt` text: the item name for products; describe the goat as the seemore mascot.

## 5. Video (ffmpeg) — only if a task needs it

Windows install: `winget install Gyan.FFmpeg`.

```bash
# MP4 (H.264), no audio, streams quickly
ffmpeg -i in.mov -c:v libx264 -crf 23 -preset veryfast -pix_fmt yuv420p -movflags +faststart -an out.mp4
# WebM (VP9)
ffmpeg -i in.mov -c:v libvpx-vp9 -crf 34 -b:v 0 -row-mt 1 -an out.webm
# Poster from the first frame
ffmpeg -ss 0 -i out.mp4 -frames:v 1 poster.png
# Frames for a scroll sequence (keep them few and small)
ffmpeg -i in.mov -vf "fps=24,scale=960:-2" frames/%03d.webp
```

Videos autoplay muted, `playsinline`, with a poster, and lazy-load below the fold.

### The pour frames (scene 2)

- Source clips (Pexels, 43 MB) live in `source-assets/video/` and **stay out of git** (`.gitignore`). Every clip's page, author, exact download size and file name is in `source-assets/README.md`, so anyone can download them again. Only the processed frames in `public/assets/pour/` are committed.
- Build: `npm run assets:pour` (`scripts/pour-frames.mjs`: ffmpeg trims, crops, grades and denoises each beat, sharp encodes WebP). Trims, crops, focus points and qualities are at the top of the script. It also writes `src/data/pour-frames.ts` (never edit that by hand).
- Output: 114 frames per set (ice 0–27, milk 28–67, espresso 68–113), every frame (frame 0 = `poster.webp` included) at its beat's quality:
  - `phone/` 720×1280 — budget 4 MB per set (now 3.82 MB; largest frame 58 KB)
  - `desktop/` 1600×900 — budget 8 MB per set (now 3.98 MB; largest frame 100 KB)
  - `stills/<beat>-{phone,desktop}.webp` — one still per beat for reduced motion (quality 74)
- The lite plan (every 2nd frame + the last) is about half: phone 1.95 MB, desktop 2.03 MB. The coarse pass (every 4th) is about a quarter.
- A new clip: Pexels / Mixkit / Pixabay only, a row in `CREDITS.md` and a row in the README table, and the same rule: atmosphere, never presented as the café's own.

## 6. 3D models (gltf-transform)

```bash
npx @gltf-transform/cli inspect goat.glb
# desktop
npx @gltf-transform/cli optimize goat.glb public/assets/models/goat.glb --compress meshopt --texture-compress webp --texture-size 2048
# phones
npx @gltf-transform/cli optimize goat.glb public/assets/models/goat-mobile.glb --compress meshopt --texture-compress webp --texture-size 1024
```

- Budget: ≤ 1.5 MB per GLB.
- Load with three's `GLTFLoader` + three's bundled meshopt decoder, through `ModelLoader` (`src/three/model-loader.ts`) — not drei `useGLTF`, which sets up a Draco decoder from a CDN. `ModelLoader` reuses the bytes the prepare chunk already started downloading (`src/three/model-preload.ts`), so a GLB is downloaded once. The quality tier picks the desktop or mobile file.
- Never use `pivot` as a key in glTF extras (Blender custom properties): three's GLTFLoader reads `extras.pivot` as a real pivot and the node's transform turns into NaN (the part disappears). Use `note` for descriptive text.
- Keep the goat split into named parts so they can move on their own: body, head (neck bone), shades, cup, rock, base.
- Check current flags with `npx @gltf-transform/cli optimize --help` before running.

## 7. Fonts (fonttools)

```bash
pip install fonttools brotli
pyftsubset source-assets/fonts/CSLamont.otf --unicodes="U+0020-007E,U+00A0-00FF,U+2018-201F,U+2026" --flavor=woff2 --output-file=public/fonts/cs-lamont.woff2
```

- Same for Gerstein and the body font. Latin subset only (English site).
- `@font-face` with `font-display: swap`.
- The display font used by the boot screen is inlined as a data URI in the critical CSS (it is tiny), so the first paint never waits for it.
- No `<link rel="preload" as="font">` by default: on a slow network a preloaded font takes bandwidth from the CSS and the main JS, which FCP and "see more" wait for (measured: the 36 KB body font preloaded made both slower). The ring's body font is requested with the main JS (`src/lib/boot-tasks.ts`) and still lands well before "see more". If a font ever becomes the last thing the intro waits for, list its family in `src/lib/boot-fonts.ts` — the boot-screen plugin then injects the preload with the URL from the built CSS — and measure again.

## 8. Sounds

- MP3, mono, 64–96 kbps, short. All sounds together ≤ 300 KB.
- Loaded only after the user turns sound on.

## 9. Before you say it's done

- Every new file is in `public/assets/` or `public/fonts/` and listed in `CREDITS.md` when external.
- Sizes are inside the budgets above — print the sizes in your report.
- Nothing below the fold loads before it is needed.
