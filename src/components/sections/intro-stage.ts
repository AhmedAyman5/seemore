// The intro's first frame, as markup — ONE source for both:
//   - the static boot screen in index.html (injected at build/dev time by
//     scripts/vite-plugin-boot-screen.ts, so it paints with no JavaScript)
//   - the React intro, which renders the same art string
// so the handover from boot screen to React cannot drift.
//
// Styles live in src/critical.css (inlined into index.html by the same plugin).
// Pure strings, no DOM: imported by vite.config.ts — keep relative imports with
// a .ts extension in this file and everything it imports.

import { WORDMARK_LETTERS } from "../brand/brand-paths.ts";
import { SHADES, SHADES_VIEWBOX } from "../brand/shades-paths.ts";
import { address, brandLines, fullMenuUrl, linktreeUrl, mapsUrl, openingHours } from "../../data/site.ts";

const VB = SHADES_VIEWBOX;

export const INTRO_VIEWBOX = `${VB.x} ${VB.y} ${VB.width} ${VB.height}`;

/** a 4-point "ting" star, centred on 0 0 */
const SPARKLE_PATH =
  "M0 -15C1.7 -3.4 3.4 -1.7 15 0C3.4 1.7 1.7 3.4 0 15C-1.7 3.4 -3.4 1.7 -15 0C-3.4 -1.7 -1.7 -3.4 0 -15Z";

/** a slanted double light band, parked just left of the art; GSAP slides it across the lenses */
const GLINT_PATH = (() => {
  const top = VB.y;
  const bottom = VB.y + VB.height;
  const x = VB.x - 72;
  return (
    `M${x} ${bottom}L${x + 44} ${top}L${x + 72} ${top}L${x + 28} ${bottom}Z` +
    `M${x + 40} ${bottom}L${x + 84} ${top}L${x + 94} ${top}L${x + 50} ${bottom}Z`
  );
})();

/** how far the glint travels to cross the whole art */
export const GLINT_TRAVEL = VB.width + 150;

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Inner markup of the intro art <svg> (no outer tag).
 * `idPrefix` keeps clip/mask ids unique while the boot screen and the React
 * intro are both in the DOM during the handover.
 *
 * Layers, bottom → top: glass · wordmark · glare + glint (clipped to the
 * lenses) · frames (knocked out around the "m") · sparkle.
 *
 * Animation hooks: .shades (hidden in the first frame) · .shades-glass ·
 * .wordmark-letter ×7 · .shades-glare · .shades-glint · .shades-lens ×2 ·
 * .shades-bridge ×2 (halves, drawn from the centre) · .shades-temple ×2 · .shades-knock · .shades-sparkle
 */
export function introArtInner(idPrefix: string): string {
  const id = (name: string) => `${idPrefix}-${name}`;
  const box = `x="${VB.x}" y="${VB.y}" width="${VB.width}" height="${VB.height}"`;
  const letters = WORDMARK_LETTERS.map(
    (glyph, i) =>
      `<path class="wordmark-letter" data-letter="${glyph.char}" data-index="${i}" d="${glyph.d}"/>`,
  ).join("");
  const [sx, sy] = SHADES.sparkleAt;

  return (
    `<defs>` +
    `<clipPath id="${id("lenses")}"><path d="${SHADES.lensLeft}"/><path d="${SHADES.lensRight}"/></clipPath>` +
    `<mask id="${id("knock")}" maskUnits="userSpaceOnUse" ${box}>` +
    `<rect ${box} fill="#fff"/>` +
    `<path class="shades-knock" d="${WORDMARK_LETTERS[3].d}"/>` +
    `</mask>` +
    `</defs>` +
    `<g class="shades">` +
    `<path class="shades-glass" d="${SHADES.lensLeft}"/>` +
    `<path class="shades-glass" d="${SHADES.lensRight}"/>` +
    `</g>` +
    `<g class="wordmark-letters">${letters}</g>` +
    `<g class="shades">` +
    `<g clip-path="url(#${id("lenses")})">` +
    `<path class="shades-glare" d="${SHADES.glareLeft}${SHADES.glareRight}"/>` +
    `<path class="shades-glint" d="${GLINT_PATH}"/>` +
    `</g>` +
    `<g class="shades-frame" mask="url(#${id("knock")})">` +
    `<path class="shades-lens" d="${SHADES.lensLeft}"/>` +
    `<path class="shades-lens" d="${SHADES.lensRight}"/>` +
    `<path class="shades-bridge" d="${SHADES.bridgeLeft}"/>` +
    `<path class="shades-bridge" d="${SHADES.bridgeRight}"/>` +
    `<path class="shades-temple" d="${SHADES.templeLeft}"/>` +
    `<path class="shades-temple" d="${SHADES.templeRight}"/>` +
    `</g>` +
    `<g transform="translate(${sx} ${sy})"><path class="shades-sparkle" d="${SPARKLE_PATH}"/></g>` +
    `</g>`
  );
}

/**
 * The static boot screen for index.html: the intro's first frame, plus the
 * essentials as plain links. Without JavaScript (or if the app fails to load)
 * the `no-js` styles in critical.css turn it into a small readable page
 * instead of an overlay, so nobody is trapped behind it.
 */
export function bootScreenHtml(): string {
  return (
    `<div id="boot" class="intro">` +
    `<div class="intro-main">` +
    `<svg class="intro-art" xmlns="http://www.w3.org/2000/svg" viewBox="${INTRO_VIEWBOX}" role="img" aria-label="seemore" focusable="false" style="--glint-travel:${GLINT_TRAVEL}px">` +
    introArtInner("boot") +
    `</svg>` +
    // the same word spans SplitText makes in the React intro (intro.tsx: playFull),
    // so both lines shape identically: plain text vs spans differs by ~1/64 px
    `<p class="intro-line">${brandLines.ready
      .split(" ")
      .map((word) => `<span class="intro-word">${escapeHtml(word)}</span>`)
      .join(" ")}</p>` +
    `</div>` +
    `<div class="intro-cta"></div>` +
    `<div class="boot-fallback">` +
    `<p>open ${escapeHtml(openingHours.label)}</p>` +
    `<p>${escapeHtml(address)}</p>` +
    `<ul>` +
    `<li><a href="${escapeHtml(fullMenuUrl)}">see the full menu</a></li>` +
    `<li><a href="${escapeHtml(mapsUrl)}">open the map</a></li>` +
    `<li><a href="${escapeHtml(linktreeUrl)}">all our links</a></li>` +
    `</ul>` +
    `</div>` +
    `</div>`
  );
}
