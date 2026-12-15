import { bootProgress } from "./boot-progress";

/** the hero reports this one when its poster image has loaded (or failed) */
export const HERO_POSTER_TASK = "hero-poster";

/**
 * The 3D stage reports this one (src/three/stage.tsx): chunk loaded → GPU tier
 * known → model bytes → first frame drawn; a failure reports it done. It is
 * NOT critical: the ring and the iris wait only for the hero's first frame
 * (fonts + poster). The 3D keeps loading behind the opened hero and crossfades
 * in over the matching poster when it is live. Tracked for reporting only.
 */
export const HERO_3D_TASK = "hero-3d";

/**
 * What the hero needs, registered before React renders so the intro never
 * reads an empty (falsely "ready") store.
 */
export function registerBootTasks(): void {
  // CS Lamont letters + its "?" face: both inlined in index.html, so this settles at once
  bootProgress.track("font-display", document.fonts.load('400 1em "CS Lamont"', "seemore?"));
  bootProgress.track("font-body", document.fonts.load('400 1em "Bricolage Grotesque"'));
  bootProgress.add(HERO_POSTER_TASK, { weight: 2 });
  bootProgress.add(HERO_3D_TASK, { weight: 6, critical: false });
}
