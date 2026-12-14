import { bootProgress } from "./boot-progress";

/** the hero reports this one when its poster image has loaded (or failed) */
export const HERO_POSTER_TASK = "hero-poster";

/**
 * What the hero needs today, registered before React renders so the intro
 * never reads an empty (falsely "ready") store.
 */
export function registerBootTasks(): void {
  // CS Lamont letters + its "?" face: both inlined in index.html, so this settles at once
  bootProgress.track("font-display", document.fonts.load('400 1em "CS Lamont"', "seemore?"));
  bootProgress.track("font-body", document.fonts.load('400 1em "Bricolage Grotesque"'));
  bootProgress.add(HERO_POSTER_TASK, { weight: 2 });
}
