// The pour's choreography (scene 2), in one place for the DOM timeline
// (src/components/sections/pour.tsx, GSAP) and the canvas painter
// (src/lib/pour-player.ts). Every position is in svh of scroll since the
// pour's stage started sticking; the GSAP timeline uses the same numbers as
// its time, so the words and the footage can never drift apart.
//
//   0 ─ 45     the dive: while the hero's camera finishes its push-in on the
//              cup, a liquid lens opens from the cup onto the ice
//   24 ─ 150   ice drops into the glass (frames scrub)
//   138 ─ 186  milk rises over the screen; the cut hides at its middle
//   162 ─ 296  milk pours
//   282 ─ 330  espresso pours down over the screen; the cut hides at its middle
//   306 ─ 440  espresso swirls down through the milk
//   440 ─ 458  the finished glass holds
//   458 ─ 510  the page's own cream rises over the footage
//   490 ─ 560  the payoff: the real iced spanish latte, name and price
//   560 ─ 600  hold, then the stage lets go and the story scrolls in

export const POUR_OVERLAP = 45;
export const POUR_RUN = 600;

export type PourBeatId = "ice" | "milk" | "espresso";

export const pourPlan = {
  iris: { from: 0, to: 45 },
  /** frames scrub across these ranges (held at the ends outside them) */
  beats: {
    ice: { from: 24, to: 150 },
    milk: { from: 162, to: 296 },
    espresso: { from: 306, to: 440 },
  },
  /**
   * rise: a band of milk rises through the screen (old footage above it, new below)
   * fall: a band of espresso pours down through it (old below, new above)
   * reveal: one edge rises; below it the canvas is clear and the page shows
   */
  wipes: [
    { kind: "rise", from: 138, to: 186, out: "ice", in: "milk" },
    { kind: "fall", from: 282, to: 330, out: "milk", in: "espresso" },
    { kind: "reveal", from: 458, to: 510, out: "espresso", in: null },
  ],
  /** the big words: [in-start, in-end, out-start, out-end] */
  words: {
    ice: [40, 62, 140, 156],
    milk: [174, 196, 284, 300],
    espresso: [318, 340, 450, 466],
  },
  payoff: { from: 490, to: 560 },
} as const satisfies {
  iris: { from: number; to: number };
  beats: Record<PourBeatId, { from: number; to: number }>;
  wipes: readonly { kind: "rise" | "fall" | "reveal"; from: number; to: number; out: PourBeatId; in: PourBeatId | null }[];
  words: Record<PourBeatId, readonly [number, number, number, number]>;
  payoff: { from: number; to: number };
};

/** which beat the footage is on at s (the cut is at the middle of each wipe) */
export function beatAt(s: number): PourBeatId {
  const [toMilk, toEspresso] = pourPlan.wipes;
  if (s < (toMilk.from + toMilk.to) / 2) return "ice";
  if (s < (toEspresso.from + toEspresso.to) / 2) return "milk";
  return "espresso";
}

/** the beats in order, with the copy. Generic and true of any iced latte — never a claim about the café's recipe. */
export const pourSteps = [
  { id: "ice", word: "ice", line: "it all starts cold" },
  { id: "milk", word: "milk", line: "poured slow" },
  { id: "espresso", word: "espresso", line: "see it swirl down through the milk" },
] as const satisfies readonly { id: PourBeatId; word: string; line: string }[];

/** portrait screens get the vertical frame set (true 9:16 framing), the rest the wide one */
export function pourSetFor(width: number, height: number): "phone" | "desktop" {
  return width / height < 0.9 ? "phone" : "desktop";
}

/** the URL of frame i of a set (frame 0 is the poster) */
export function pourFrameUrl(dir: string, i: number): string {
  return i === 0 ? `${dir}/poster.webp` : `${dir}/f-${String(i).padStart(3, "0")}.webp`;
}
