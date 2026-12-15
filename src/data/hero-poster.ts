// The hero's first frame: a still render of the 3D goat (CLAUDE.md §10),
// eager + high fetch priority. Rendered in Blender from the same camera, light
// and tone mapping as the WebGL stage (scripts/blender/render_hero_poster.py
// reads src/three/stage-rig.json), one per hero layout:
//
//   stack  phones and portrait tablets: the goat box is 4:5, centred
//   split  wide screens: the goat box is 1:1, beside the wordmark
//
// The image IS the goat box: the hero sets the box to the poster's aspect, and
// the 3D camera frames the same box. So the 3D fades in over the poster
// without a jump.
//
// Shared by the hero's <picture> and the <link rel="preload"> tags the
// boot-screen plugin writes into index.html — media and sizes must match, or
// the browser would preload one file and render another.
//
// Imported by vite.config.ts: keep relative imports with a .ts extension.

import { posterImages, type ImageVariant } from "./image-manifest.ts";

/** wide enough and at least square: the side-by-side layout (CSS, JS framing and <picture> all use it) */
export const HERO_SPLIT_MEDIA = "(min-width: 48rem) and (min-aspect-ratio: 1/1)";

export type HeroPosterArt = {
  name: string;
  variants: readonly ImageVariant[];
  /** the goat box's width; keep in step with .hero-goat in index.css */
  sizes: string;
  /** the box aspect (width / height), the same number as stage-rig.json → framings */
  aspect: number;
};

export const heroPoster = {
  dir: "/assets/posters",
  alt: "the seemore mascot: a royal-blue goat in sunglasses holding a seemore cup, one hoof on a white rock",
  split: {
    name: "hero-goat-split",
    variants: posterImages["hero-goat-split"],
    sizes: "min(54vw, 86vh)",
    aspect: 1,
  },
  stack: {
    name: "hero-goat-stack",
    variants: posterImages["hero-goat-stack"],
    sizes: "min(100vw, calc((100vh - 13rem) * 0.8))",
    aspect: 0.8,
  },
} as const satisfies { dir: string; alt: string; split: HeroPosterArt; stack: HeroPosterArt };

export function posterSrcSet(art: HeroPosterArt, ext: "avif" | "webp"): string {
  return art.variants.map((v) => `${heroPoster.dir}/${art.name}-${v.width}.${ext} ${v.width}w`).join(", ");
}
