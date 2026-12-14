// The hero's first frame: a still poster image, eager + high fetch priority
// (CLAUDE.md §10). Shared by the hero's <Picture> and the <link rel="preload">
// the boot-screen plugin writes into index.html — the sizes must match, or the
// browser would preload one file and render another.
//
// Today it is the figurine photo; when the 3D goat lands it becomes a render
// from the hero camera, so the swap to WebGL does not jump.
//
// Imported by vite.config.ts: keep relative imports with a .ts extension.

import { posterImages } from "./image-manifest.ts";

export const heroPoster = {
  dir: "/assets/brand",
  name: "goat-figurine",
  variants: posterImages["goat-figurine"],
  sizes: "(min-width: 768px) 40vw, 85vw",
  alt: "the seemore mascot: a royal-blue goat figurine in sunglasses holding a seemore cup, one hoof on a white rock",
} as const;
