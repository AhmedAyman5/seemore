// Fonts the intro's ring waits for (boot-tasks.ts), shared with the build
// (scripts/vite-plugin-boot-screen.ts) — keep this file free of imports.
//
// CS Lamont's boot glyphs are inlined in index.html as data URIs, so the only
// network font on the ring is the body face. It is requested when the main JS
// starts (document.fonts.load in boot-tasks.ts), not preloaded:
//
//   "see more" waits for the main JS, then the intro's 1.9 s choreography. On
//   Slow 4G the bandwidth is the limit, so every byte fetched before the main
//   JS is in delays it — and FCP, since the CSS shares the same pipe. Measured
//   (2026-12, medians of 3): preloading this 36 KB face made the ring ready
//   ~0.8 s sooner but "see more" ~0.2 s later and FCP ~0.1 s later. Requested
//   with the main JS it still lands ~0.8 s before "see more" can show.
//
// Preload a family here (the plugin then adds <link rel="preload" as="font">
// with the URL the built CSS really uses) only if it ever becomes the last
// thing "see more" waits for — and measure again.

/** the body face: the "see more" label and the hero's text */
export const BODY_FONT_FAMILY = "Bricolage Grotesque";

/** ring fonts to preload from index.html — empty on purpose, see above */
export const PRELOADED_RING_FONTS: readonly string[] = [];
