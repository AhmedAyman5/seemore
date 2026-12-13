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
