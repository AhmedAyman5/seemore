import { pourPlan, type PourBeatId } from "@/lib/pour-plan";

import { ICE } from "./ice-rest";

// Everything the pour shows is a pure function of s (svh of scroll since the
// stage stuck; already smoothed by GSAP's scrub). No physics, no time: scroll
// back and the drink un-pours exactly. Hand-tuned keys, eased — never linear.

import { bell, easeIn, easeOut, inOut, mix, span } from "./motion";

export { bell, clamp01, easeIn, easeOut, inOut, mix, smooth, smoother, span } from "./motion";

// ---------------------------------------------------------------- camera
// The camera's framing and life live in framing.ts (round 4: the whole glass
// on screen at every moment, solved from its projection).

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

/**
 * The studio is already half lit when the lens opens (the top light falls
 * straight into the glass: its floor is a pool of light, the rim a ring), and
 * wakes fully as the camera rises out of the mouth: rims, then key, then glow.
 */
export function lightsAt(s: number): Lights {
  lightsOut.rim = mix(0.45, 1, inOut(span(s, 10, 62), 2));
  lightsOut.key = mix(0.3, 1, inOut(span(s, 30, 98), 2));
  lightsOut.top = mix(0.85, 1, inOut(span(s, 40, 104), 2));
  lightsOut.ambient = mix(0.35, 1, inOut(span(s, 20, 100), 2));
  lightsOut.glow = mix(0.45, 1, inOut(span(s, 30, 110), 2));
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
/** the print faces the wide shot's camera at the end (its azimuth there: framing.ts, ≈ −9°) */
const FINAL_TURN = -0.16;
export function glassTurnAt(s: number): number {
  return mix(-0.4, POUR_TURN, inOut(span(s, 28, 112), 2)) + (FINAL_TURN - POUR_TURN) * inOut(span(s, 500, 592), 2);
}

// ---------------------------------------------------------------- the GOAT's cameo

/** where he stands: right of the glass, a little behind, facing it (he faces −x, his base's panel +z) */
export const CAMEO = {
  position: [0.86, 0, -0.26] as [number, number, number],
  turn: 0,
  /** his figurine is 2.07 tall: ~1.3 here, a touch under the glass */
  scale: 0.63,
};

/** his figurine's box at that scale, around his origin (from goat.glb's bounds × scale), for the framing */
export const CAMEO_BOX = { x: [-0.567, 0.589], y: [0, 1.306], z: [-0.29, 0.3] } as const;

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
  o.lit = inOut(span(s, 540, 580), 2);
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
