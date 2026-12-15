import { useSyncExternalStore } from "react";

// The page's one 3D stage (cafe-motion §5), seen from the main bundle.
//
// The stage itself (three, R3F, drei, the goat) is a lazy chunk:
// src/three/stage.tsx. This module is the small, always-loaded side of it:
//
//   requestStage()  the intro calls it once its timeline starts (CLAUDE.md §10:
//                   "the 3D loads as a lazy chunk after the intro starts");
//                   App then mounts <StageHost/>, which imports the chunk
//   revealHero()    the intro calls it when the iris starts (or on skip): the
//                   hero is about to be seen, so the poster may show and the
//                   stage may render. Before that, the poster is hidden (it
//                   must not be an LCP candidate behind the intro overlay) and
//                   the stage stays paused under the overlay
//   status          the stage chunk reports how far it got; the hero fades its
//                   poster out once the 3D is "live"
//
//   idle      nothing requested yet
//   loading   chunk, GPU tier, model or first frame still coming
//   ready     the first frame was drawn under the intro (shaders compiled,
//             buffers uploaded); waiting for the reveal
//   live      the 3D is on screen: the poster can go
//   fallback  no WebGL, the chunk failed, or the context was lost: the poster
//             stays and everything still reads

export type StageStatus = "idle" | "loading" | "ready" | "live" | "fallback";

export type StageSnapshot = {
  readonly requested: boolean;
  readonly revealed: boolean;
  readonly status: StageStatus;
};

/** a class on <html>: CSS shows the hero poster only once the hero is revealed */
export const HERO_REVEALED_CLASS = "hero-revealed";

let snapshot: StageSnapshot = { requested: false, revealed: false, status: "idle" };
const listeners = new Set<() => void>();

function set(next: Partial<StageSnapshot>) {
  const merged = { ...snapshot, ...next };
  if (
    merged.requested === snapshot.requested &&
    merged.revealed === snapshot.revealed &&
    merged.status === snapshot.status
  ) {
    return;
  }
  snapshot = merged;
  for (const listener of listeners) listener();
}

export const stage = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot(): StageSnapshot {
    return snapshot;
  },
  /** chunk side: report progress through the states above (never back out of fallback) */
  setStatus(status: StageStatus): void {
    if (snapshot.status === "fallback" && status !== "fallback") return;
    set({ status });
  },
};

/** start loading the 3D chunk (idempotent) */
export function requestStage(): void {
  set({ requested: true });
}

/** the hero is about to be seen: show its poster, let the stage render (idempotent) */
export function revealHero(): void {
  document.documentElement.classList.add(HERO_REVEALED_CLASS);
  set({ revealed: true });
}

export function useStage(): StageSnapshot {
  return useSyncExternalStore(stage.subscribe, stage.getSnapshot, stage.getSnapshot);
}
