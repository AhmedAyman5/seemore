# source-assets

Originals for the seemore landing page. Never shipped, never edited in place.
Optimized copies go to `public/` (see the `cafe-media` skill).

## menu/
- `seemore-menu.pdf` — the café's printed menu (client-provided). Do not read prices from its text layer: the column order is wrong. Prices live in `src/data/menu.ts`.

## brand/ (client-provided)
- `seemore-logo-square.png` — logo, cream wordmark on blue (raster).
- `seemore-wordmark.svg` — the same wordmark as vectors, taken from the menu cover. One `<path>` per letter (s, e, e, m, o, r, e), `fill="currentColor"`.
- `seemore-wordmark-specialty-coffee.svg` — wordmark plus the "specialty coffee" descriptor.
- `menu-squiggle-arrow.svg` — the hand-drawn arrow from the menu cover (filled outline).
- `goat-figurine.png` — photo of the real 3D-printed GOAT mascot in the café.

## products/ (client-provided, extracted from the printed menu)
RGBA PNG cut-outs, 1080×1350, transparent background, named by item slug:

blue-citric-mojito, blueberry-mojito, classic-iced-matcha, flat-white, iced-apple-pie-latte,
iced-mocha, iced-rose-latte, iced-spanish-latte, kinder-chocolate, lavender-mojito,
mango-cloud-matcha, passion-fruit-mojito, rose-cloud-matcha, salted-caramel-latte,
spanish-latte, strawberry-cloud-matcha, tiramisu-latte

Notes:
- "the best V60" has no photo: the printed menu shows only a "?" for it.
- `iced-spanish-latte` uses the menu's shared generic iced-latte photo (the menu reuses it for several iced drinks).
- Cut-outs have empty transparent space above the cup; trim it when optimizing.

## fonts/ (demo files — commercial licenses needed before launch, see CREDITS.md)
- `cs-lamont-regular-demo.otf` — CS Lamont demo (FontSpace, craftsupplyco). Letters A–Z a–z and space only: no digits, no punctuation. License note: `cs-lamont-license.txt`.
- `gerstein-regular-demo.otf` — Gerstein demo (FontSpace, Grezline Studio). Full Latin-1, digits, quotes, dashes. License note: `gerstein-license.txt`.
- Build the shipped `.woff2` files with `npm run assets:fonts` (needs `pip install fonttools brotli`). The body font (Bricolage Grotesque, OFL) is read from the `@fontsource-variable/bricolage-grotesque` dev dependency.

## video/ (stock, Pexels License — NOT in git, see CREDITS.md on `main`)
**Unused on this branch (`experiment/3d-pour`):** here the pour is real-time 3D (`src/three/pour/`) and ships no footage, no frames and no `assets:pour` script. `main` keeps the footage version; the clips are listed so it can still be rebuilt there.

Originals for the pour (scene 2) on `main`. They are 43 MB together, so the folder is in `.gitignore`: only the processed frames in `public/assets/pour/` are committed. To rebuild the frames, download each clip again from its Pexels page (the "Free download" button, then the exact size below — Pexels names the file differently, so rename it), save it under `source-assets/video/` with the exact file name below, then run `npm run assets:pour`.
Atmosphere only: never presented as the café's own place, people or drink.

| beat | save as `source-assets/video/…` | Pexels page | author | download | part used |
| ---- | ------------------------------- | ----------- | ------ | -------- | --------- |
| ice | `pexels-14461053-adding-ice-cubes-to-glass.mp4` | https://www.pexels.com/video/adding-ice-cubes-to-glass-14461053/ | 宇航 钱 (https://www.pexels.com/@3525678/) | 4K UHD, 2160×3840 portrait, 25 fps, 4.5 s, 10,021,661 bytes | 0.6–4.0 s → frames 0–27 |
| milk | `pexels-12755440-pouring-milk-in-a-tall-glass-with-ice-cubes.mp4` | https://www.pexels.com/video/pouring-milk-in-a-tall-glass-with-ice-cubes-12755440/ | Srattha Nualsate (https://www.pexels.com/@srattha-nualsate-2695613/) | Full HD, 1920×1080 landscape, 25 fps, 7.2 s, 3,533,405 bytes | 0.3–5.0 s → frames 28–67 |
| espresso | `pexels-38022147-iced-coffee-latte-in-sunlit-room.mp4` | https://www.pexels.com/video/iced-coffee-latte-in-sunlit-room-38022147/ | peri (https://www.pexels.com/@peri-2149976252/) | 4K UHD, 2160×3840 portrait, 30 fps, 17.6 s, 30,675,719 bytes | 4.6–9.2 s → frames 68–113 |

- `npm run assets:pour` needs ffmpeg on PATH (`winget install Gyan.FFmpeg`). It writes 114 WebP frames per set (`public/assets/pour/phone/` 720×1280 and `public/assets/pour/desktop/` 1600×900; frame 0 is `poster.webp`), the reduced-motion stills in `public/assets/pour/stills/`, and `src/data/pour-frames.ts` (frame count, beat ranges, bytes per set). Crops, trims, grades and qualities live at the top of `scripts/pour-frames.mjs`.
- A different download size (for example the HD instead of the 4K file) still works, but the crops are written in source pixels for the sizes above: check them before shipping.
