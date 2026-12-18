import { pourPlan, type PourBeatId } from "@/lib/pour-plan";

import { ICE } from "./ice-rest";

// Everything the pour shows is a pure function of s (svh of scroll since the
// stage stuck; already smoothed by GSAP's scrub). No physics, no time: scroll
// back and the drink un-pours exactly. Hand-tuned keys, eased — never linear.

import { bell, easeIn, easeOut, inOut, mix, span } from "./motion";

export { bell, clamp01, easeIn, easeOut, inOut, mix, smooth, smoother, span } from "./motion";

// ---------------------------------------------------------------- camera

type CamKey = {
  s: number;
  /** degrees: + swings the camera toward +x (screen right moves left) */
  az: number;
  el: number;
  /** world extents that must stay in frame: [width, height] */
  fit: [number, number];
  target: [number, number, number];
  fov: number;
  /** ease power into this key (2 = gentle, 3 = heavier) */
  p?: number;
};

const CAM: CamKey[] = [
  // the dive: straight down the glass's dark mouth, sinking a little
  { s: 0, az: -18, el: 84, fit: [0.95, 0.95], target: [0, 0.2, 0], fov: 32 },
  { s: 42, az: -22, el: 80, fit: [0.78, 0.78], target: [0, 0.14, 0], fov: 32 },
  // out of the mouth, up and around into the studio
  { s: 76, az: -30, el: 38, fit: [1.0, 1.25], target: [0, 0.4, 0], fov: 31, p: 2.2 },
  { s: 112, az: -14, el: 9, fit: [1.02, 1.58], target: [0, 0.63, 0], fov: 30, p: 2.4 },
  // ice: low macro on the bottom for the first strikes, then the whole glass
  { s: 126, az: -8, el: 6, fit: [0.6, 0.62], target: [0, 0.24, 0], fov: 28, p: 2.6 },
  { s: 158, az: -3, el: 8, fit: [0.7, 0.74], target: [0, 0.29, 0], fov: 28 },
  { s: 198, az: 4, el: 11, fit: [1.0, 1.48], target: [0, 0.57, 0], fov: 30, p: 2.4 },
  // milk: close on the crown where the stream strikes the top cube (~221), back to watch the glass fill,
  // in again as the stream plunges into the milk (~286), then the whole glass
  { s: 219, az: 8, el: 17, fit: [0.42, 0.44], target: [-0.045, 0.69, 0.03], fov: 27, p: 2.6 },
  { s: 236, az: 10, el: 15, fit: [0.5, 0.52], target: [-0.04, 0.66, 0.03], fov: 27 },
  { s: 262, az: 8, el: 12, fit: [0.92, 1.1], target: [0, 0.5, 0], fov: 29, p: 2.4 },
  { s: 288, az: 4, el: 19, fit: [0.6, 0.62], target: [-0.03, 0.76, 0], fov: 28 },
  { s: 316, az: 2, el: 10, fit: [1.0, 1.5], target: [0, 0.62, 0], fov: 30, p: 2.2 },
  // espresso: the closest shots, a slow push down along the tendrils
  // the espresso lands front-centre, close to the wall: first from a little above (the stream, the crema
  // blooming), then down at the wall as the plumes sink, then back to see the whole marbled column
  { s: 344, az: -4, el: 15, fit: [0.42, 0.56], target: [0.02, 0.98, 0.1], fov: 27, p: 2.8 },
  { s: 414, az: -12, el: 8, fit: [0.52, 0.74], target: [0.02, 0.82, 0.08], fov: 27 },
  { s: 482, az: -20, el: 6, fit: [0.64, 0.88], target: [0, 0.7, 0.03], fov: 27 },
  // the finish: pull back, the glass turns under the sweep
  { s: 522, az: -18, el: 8, fit: [0.92, 1.32], target: [0, 0.66, 0], fov: 30, p: 2.4 },
  { s: 570, az: -8, el: 9, fit: [1.1, 1.56], target: [0, 0.66, 0], fov: 30 },
  // the wide hero shot: the glass, and the GOAT beside it (camera from the left, like the hero's)
  { s: 604, az: -16, el: 8, fit: [2.26, 1.72], target: [0.565, 0.76, -0.12], fov: 30, p: 2.6 },
  { s: 670, az: -20, el: 8, fit: [2.32, 1.8], target: [0.565, 0.78, -0.12], fov: 30 },
];

export type CamPose = {
  az: number;
  el: number;
  fitW: number;
  fitH: number;
  tx: number;
  ty: number;
  tz: number;
  fov: number;
};

const camOut: CamPose = { az: 0, el: 0, fitW: 1, fitH: 1, tx: 0, ty: 0, tz: 0, fov: 30 };

export function cameraAt(s: number): CamPose {
  let i = 0;
  while (i < CAM.length - 2 && s >= CAM[i + 1].s) i++;
  const a = CAM[i];
  const b = CAM[i + 1];
  const t = inOut(span(s, a.s, b.s), b.p ?? 2);
  camOut.az = mix(a.az, b.az, t);
  camOut.el = mix(a.el, b.el, t);
  camOut.fitW = mix(a.fit[0], b.fit[0], t);
  camOut.fitH = mix(a.fit[1], b.fit[1], t);
  camOut.tx = mix(a.target[0], b.target[0], t);
  camOut.ty = mix(a.target[1], b.target[1], t);
  camOut.tz = mix(a.target[2], b.target[2], t);
  camOut.fov = mix(a.fov, b.fov, t);
  return camOut;
}

/** distance that keeps fit (w × h) in a frustum of this vertical fov and aspect */
export function fitDistance(fitW: number, fitH: number, fovDeg: number, aspect: number): number {
  const t = Math.tan((fovDeg * Math.PI) / 360);
  // portrait screens: the width binds; keep the glass large (a little tighter than the box)
  const w = aspect < 0.8 ? fitW * 0.9 : fitW;
  return Math.max(fitH / (2 * t), w / (2 * t * aspect));
}

/** the first strike of the ice (svh): the camera shudders once, a little */
export const STRIKES = [ICE[0].drop.hit] as const;

/** a short, damped camera shudder after each strike (svh → a few mm) */
export function shudderAt(s: number, strikes: readonly number[], out: { x: number; y: number }) {
  out.x = 0;
  out.y = 0;
  for (const at of strikes) {
    const d = s - at;
    if (d < 0 || d > 10) continue;
    const env = Math.exp(-d / 2.2) * (1 - d / 10);
    out.y += -0.006 * env * Math.cos(d * 3.1);
    out.x += 0.0025 * env * Math.sin(d * 4.3);
  }
}

// ---------------------------------------------------------------- light

export type Lights = { key: number; rim: number; top: number; ambient: number; glow: number };
const lightsOut: Lights = { key: 0, rim: 0, top: 0, ambient: 0, glow: 0 };

/** the studio wakes during the reveal: rims first (edges of light), then key and top */
export function lightsAt(s: number): Lights {
  lightsOut.rim = inOut(span(s, 22, 62), 2);
  lightsOut.key = inOut(span(s, 40, 98), 2);
  lightsOut.top = inOut(span(s, 56, 104), 2);
  lightsOut.ambient = mix(0.12, 1, inOut(span(s, 30, 100), 2));
  lightsOut.glow = inOut(span(s, 48, 110), 2);
  return lightsOut;
}

/** the strip that sweeps across the glass: [azimuth rad, strength] */
export function sweepAt(s: number, out: { az: number; k: number }) {
  if (s < 104) {
    out.az = mix(-1.3, 1.15, inOut(span(s, 26, 104), 2));
    out.k = bell(s, 26, 104) * 0.9;
  } else {
    out.az = mix(-1.2, 1.2, inOut(span(s, 520, 590), 2));
    out.k = bell(s, 520, 590) * 0.75;
  }
}

/**
 * The turntable: the glass's rotation about y (radians; the print faces +z at 0).
 * The print passes the lens during the reveal, then rests ~43° to the right so
 * the pours happen on clear glass, and turns back to face the hero shot's
 * camera (az ≈ 16°) during the finish.
 */
export const POUR_TURN = 0.75;
export function glassTurnAt(s: number): number {
  return mix(-0.4, POUR_TURN, inOut(span(s, 28, 112), 2)) + (-0.28 - POUR_TURN) * inOut(span(s, 500, 592), 2);
}

// ---------------------------------------------------------------- the GOAT's cameo

/** where he stands: right of the glass, a little behind, facing it (he faces −x, his base's panel +z) */
export const CAMEO = {
  position: [0.98, 0, -0.34] as [number, number, number],
  turn: 0,
  /** his figurine is 2.07 tall: ~1.3 here, a touch under the glass */
  scale: 0.63,
};

type CameoPose = { on: boolean; lit: number; yaw: number; pitch: number; arm: number; tail: number };
const cameoOut: CameoPose = { on: false, lit: 0, yaw: 0, pitch: 0, arm: 0, tail: 0 };

/**
 * He is there as the camera pulls back (from s ≈ 548), eyes on the glass; then,
 * cool and slow, he turns his head to you, chin up, and raises his cup a little
 * (≤ 12° at the shoulder, CLAUDE.md §6) — one tail swish on the way.
 */
export function cameoAt(s: number): CameoPose {
  const o = cameoOut;
  // in the dark until the sweep reaches him: he comes out of the studio, no pop
  o.lit = inOut(span(s, 530, 572), 2);
  o.on = o.lit > 0 && s < pourPlan.curtain.to;
  const look = inOut(span(s, 574, 612), 2.4);
  o.yaw = mix(-24, 6, look);
  o.pitch = mix(-4, 7, look);
  o.arm = 12 * inOut(span(s, 590, 622), 2.2);
  o.tail = 14 * Math.sin(Math.PI * 4 * span(s, 596, 616)) * Math.sin(Math.PI * span(s, 596, 616));
  return o;
}

// ---------------------------------------------------------------- iris + curtain

/** 0 → 1: how far the iris has opened from the GOAT's cup to the whole screen */
export function irisAt(s: number): number {
  return easeIn(span(s, pourPlan.iris.from, pourPlan.iris.to), 2.2);
}

/** 0 → 1: the page's cream rising over the studio */
export function curtainAt(s: number): number {
  return inOut(span(s, pourPlan.curtain.from, pourPlan.curtain.to), 2);
}

// ---------------------------------------------------------------- words

/** a word's line-mask slide: −1 (below, hidden) → 0 (in place) → +1 (gone up) */
export function wordSlideAt(s: number, id: PourBeatId): number {
  const [a, b, c, d] = pourPlan.words[id];
  if (s < c) return easeOut(span(s, a, b), 3) - 1;
  return easeIn(span(s, c, d), 2);
}
