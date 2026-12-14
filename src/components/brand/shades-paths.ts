// The GOAT's shades, drawn for this page after the sunglasses on the real
// figurine (source-assets/brand/goat-figurine.png): two wide lenses with a
// near-flat top, a soft bottom that tapers toward the nose, an arched bridge and
// short temple stubs. Black glass, never recolored outside the brand colors.
//
// They live in the SAME coordinate space as the wordmark (brand-paths.ts), so
// the wordmark sits across them untouched: "see" in the left lens, the "m" over
// the bridge, "ore" in the right lens.
//
// Pure data + string math, no DOM: the Vite boot-screen plugin imports this file
// too (keep relative imports with a .ts extension in anything it imports).

type Point = readonly [x: number, y: number];

/** the wordmark's visual centre on x (letters span 1084.8 → 1473.9) */
const CENTER_X = 1279.4;
/** space between the inner edges of the lenses; the "m" bridges it */
const GAP = 36;
const LENS_W = 204;
const LENS_H = 140;
const LENS_TOP = 106;
const TEMPLE = 16;

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Right lens in local units: x 0 = inner edge (bridge side) → LENS_W = outer
 * edge, y 0 = top. Clockwise from the inner-top corner, so a DrawSVG stroke
 * starts where the bridge ends and runs along the top first.
 */
const LENS_LOCAL: readonly (readonly number[])[] = [
  [6, 16],
  [8, 6, 18, 2, 40, 2], // inner-top corner
  [90, 1, 140, -2, 172, 0], // top edge, rising a touch toward the outer side
  [192, 1, LENS_W + 2, 14, LENS_W, 40], // outer-top corner
  [LENS_W - 1, 80, 190, 118, 152, 134], // outer side into the bottom
  [120, 146, 64, 144, 34, 128], // bottom
  [10, 115, 2, 88, 2, 60], // inner-bottom curve toward the nose
  [2, 40, 4, 26, 6, 16], // inner side, back up to the start
];

function lensPath(side: "left" | "right"): string {
  const innerX = side === "right" ? CENTER_X + GAP / 2 : CENTER_X - GAP / 2;
  const dir = side === "right" ? 1 : -1;
  const pt = (x: number, y: number) => `${round(innerX + dir * x)} ${round(LENS_TOP + y)}`;
  const [start, ...curves] = LENS_LOCAL;
  let d = `M${pt(start[0], start[1])}`;
  for (const c of curves) d += `C${pt(c[0], c[1])} ${pt(c[2], c[3])} ${pt(c[4], c[5])}`;
  return `${d}Z`;
}

const leftInner = CENTER_X - GAP / 2;
const rightInner = CENTER_X + GAP / 2;

/**
 * The bridge arches from the left lens's inner-top corner to the right one's.
 * It is split at its middle into two halves that both START at the centre, so
 * it can draw outward with plain 0 → 100% strokes (a DrawSVG segment in the
 * middle of one path leaves round-cap dots at its ends).
 */
function bridgeHalves(): { left: string; right: string } {
  const p0: Point = [leftInner - 8, LENS_TOP + 10];
  const p1: Point = [leftInner + 4, LENS_TOP - 4];
  const p2: Point = [rightInner - 4, LENS_TOP - 4];
  const p3: Point = [rightInner + 8, LENS_TOP + 10];
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  // de Casteljau at t = 0.5
  const a = mid(p0, p1);
  const b = mid(p1, p2);
  const c = mid(p2, p3);
  const ab = mid(a, b);
  const bc = mid(b, c);
  const m = mid(ab, bc);
  const pt = (p: Point) => `${round(p[0])} ${round(p[1])}`;
  return {
    left: `M${pt(m)}C${pt(ab)} ${pt(a)} ${pt(p0)}`,
    right: `M${pt(m)}C${pt(bc)} ${pt(c)} ${pt(p3)}`,
  };
}

const BRIDGE = bridgeHalves();

const lensCenter = (side: "left" | "right"): Point => [
  round(side === "right" ? rightInner + LENS_W / 2 : leftInner - LENS_W / 2),
  LENS_TOP + LENS_H / 2,
];

/** a circle around a lens, same winding and start (inner-top) as the lens, for the iris morph */
function lensCirclePath(side: "left" | "right", radius: number): string {
  const [cx, cy] = lensCenter(side);
  const k = radius * 0.5523; // cubic handle length for a quarter circle
  const dir = side === "right" ? 1 : -1;
  const p = (x: number, y: number) => `${round(cx + dir * x)} ${round(cy + y)}`;
  return (
    `M${p(-radius, 0)}` +
    `C${p(-radius, -k)} ${p(-k, -radius)} ${p(0, -radius)}` +
    `C${p(k, -radius)} ${p(radius, -k)} ${p(radius, 0)}` +
    `C${p(radius, k)} ${p(k, radius)} ${p(0, radius)}` +
    `C${p(-k, radius)} ${p(-radius, k)} ${p(-radius, 0)}Z`
  );
}

/** two short "//" glare strokes high in a lens, above the letters (they start at y ≈ 144) */
function glarePath(side: "left" | "right"): string {
  // light comes from the upper right: on the right lens that is the outer corner,
  // on the left lens the corner next to the bridge
  const x0 = side === "right" ? rightInner + LENS_W - 44 : leftInner - 44;
  const y0 = LENS_TOP + 30;
  return (
    `M${round(x0)} ${round(y0)}L${round(x0 + 13)} ${round(y0 - 17)}` +
    `M${round(x0 + 13)} ${round(y0)}L${round(x0 + 19)} ${round(y0 - 8)}`
  );
}

export const SHADES_VIEWBOX = {
  x: round(leftInner - LENS_W - TEMPLE - 10),
  y: LENS_TOP - 22,
  width: 2 * (LENS_W + TEMPLE + 10) + GAP,
  height: LENS_H + 30,
} as const;

export const SHADES = {
  lensLeft: lensPath("left"),
  lensRight: lensPath("right"),
  /** the two halves of the bridge, each drawn from the centre outward */
  bridgeLeft: BRIDGE.left,
  bridgeRight: BRIDGE.right,
  /** drawn outward from the hinge */
  templeLeft: `M${round(leftInner - LENS_W - 1)} ${LENS_TOP + 13}L${round(leftInner - LENS_W - TEMPLE)} ${LENS_TOP + 10}`,
  templeRight: `M${round(rightInner + LENS_W + 1)} ${LENS_TOP + 13}L${round(rightInner + LENS_W + TEMPLE)} ${LENS_TOP + 10}`,
  glareLeft: glarePath("left"),
  glareRight: glarePath("right"),
  lensCenterLeft: lensCenter("left"),
  lensCenterRight: lensCenter("right"),
  /** the right lens's outer-top corner, where the "ting" sparkle sits */
  sparkleAt: [round(rightInner + LENS_W - 6), LENS_TOP + 4] as Point,
  circleLeft: lensCirclePath("left", 96),
  circleRight: lensCirclePath("right", 96),
  circleRadius: 96,
  /** frame stroke width, in these units */
  frameWidth: 5,
} as const;
