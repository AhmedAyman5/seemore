// Vite plugin: the static boot screen (CLAUDE.md §10 — first paint needs no JS).
//
// Fills four markers in index.html, in dev and in the build:
//   <!-- boot:modulepreload --> → <link rel="modulepreload"> for the intro's lazy
//                                 GSAP plugin chunks (build only: hashed names)
//   <!-- boot:critical-css -->  → <style> with src/critical.css, its fonts
//                                 inlined as data URIs
//   <!-- boot:hero-poster -->   → <link rel="preload"> for the hero poster (one per layout)
//   <!-- boot:screen -->        → the boot screen markup (the intro's first frame)
//
// The markup comes from src/components/sections/intro-stage.ts — the same
// module the React intro renders — so boot screen and intro cannot drift.

import fs from "node:fs";
import path from "node:path";
import type { IndexHtmlTransformContext, Plugin } from "vite";

import { bootScreenHtml } from "../src/components/sections/intro-stage.ts";
import { HERO_SPLIT_MEDIA, heroPoster, posterSrcSet, type HeroPosterArt } from "../src/data/hero-poster.ts";

const MARKERS = {
  modulepreload: "<!-- boot:modulepreload -->",
  css: "<!-- boot:critical-css -->",
  poster: "<!-- boot:hero-poster -->",
  screen: "<!-- boot:screen -->",
} as const;

/** whitespace and comments only — never touches values (calc() keeps its spaces) */
function minifyCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*([{};])\s*/g, "$1")
    .replace(/;}/g, "}")
    .trim();
}

/**
 * The intro waits for these lazy chunks (src/lib/gsap.ts → loadGsapPlugin).
 * They stay separate chunks, out of the main bundle; preloading them lets
 * their download start with the HTML instead of after the main bundle runs.
 * Flip is not needed by the intro, so it is not preloaded.
 */
const INTRO_PLUGIN_MODULES = ["gsap/SplitText.js", "gsap/DrawSVGPlugin.js", "gsap/MorphSVGPlugin.js"];

function modulepreloadTags(ctx: IndexHtmlTransformContext, base: string): string {
  if (!ctx.bundle) return ""; // dev: modules are served unbundled
  const files = INTRO_PLUGIN_MODULES.map((id) => {
    const chunk = Object.values(ctx.bundle!).find(
      (out) =>
        out.type === "chunk" &&
        !out.isEntry &&
        out.moduleIds.some((m) => m.replace(/\\/g, "/").endsWith(`node_modules/${id}`)),
    );
    if (!chunk) throw new Error(`[boot-screen] no chunk found for ${id}`);
    return chunk.fileName;
  });
  return [...new Set(files)].map((f) => `<link rel="modulepreload" crossorigin fetchpriority="low" href="${base}${f}" />`).join("");
}

/** url("/fonts/x.woff2") → data URI: critical.css holds only tiny faces, inlined so nothing waits on them */
function inlineFonts(css: string, publicDir: string): string {
  return css.replace(/url\("(\/fonts\/[\w.-]+\.woff2)"\)/g, (_match, url: string) => {
    const bytes = fs.readFileSync(path.join(publicDir, url));
    return `url("data:font/woff2;base64,${bytes.toString("base64")}")`;
  });
}

/**
 * Preload the AVIF candidates of each art-directed poster, with the
 * <picture>'s own media and sizes, so the browser fetches the one file it will
 * render (and only that one: the media queries exclude each other).
 * Low priority: the poster stays hidden until the iris (it is neither the
 * first paint nor the LCP), so it must not compete with the main JS; it is
 * still early enough to be decoded long before the iris opens.
 */
function posterPreloadTags(): string {
  const tag = (art: HeroPosterArt, media: string) =>
    `<link rel="preload" as="image" type="image/avif" fetchpriority="low" media="${media}"` +
    ` imagesrcset="${posterSrcSet(art, "avif")}" imagesizes="${art.sizes}" />`;
  return tag(heroPoster.split, HERO_SPLIT_MEDIA) + tag(heroPoster.stack, `not all and ${HERO_SPLIT_MEDIA}`);
}

export function bootScreen(): Plugin {
  let cssFile = "";
  let publicDir = "";
  let base = "/";

  return {
    name: "seemore:boot-screen",
    configResolved(config) {
      cssFile = path.resolve(config.root, "src/critical.css");
      publicDir = config.publicDir;
      base = config.base;
    },
    configureServer(server) {
      server.watcher.add(cssFile);
    },
    handleHotUpdate({ file, server }) {
      // critical.css is inlined into the HTML, so a change needs a full reload
      if (path.resolve(file) === cssFile) {
        server.ws.send({ type: "full-reload" });
        return [];
      }
    },
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        for (const marker of Object.values(MARKERS)) {
          if (!html.includes(marker)) throw new Error(`[boot-screen] index.html is missing ${marker}`);
        }
        const css = inlineFonts(minifyCss(fs.readFileSync(cssFile, "utf8")), publicDir);
        // function replacers: a "$" in the inserted text must stay literal
        return html
          .replace(MARKERS.modulepreload, () => modulepreloadTags(ctx, base))
          .replace(MARKERS.css, () => `<style>${css}</style>`)
          .replace(MARKERS.poster, () => posterPreloadTags())
          .replace(MARKERS.screen, () => bootScreenHtml());
      },
    },
  };
}
