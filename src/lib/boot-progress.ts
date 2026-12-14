import { useSyncExternalStore } from "react";

// Real loading progress for the intro (CLAUDE.md §8, scene 0).
//
// It tracks what the hero needs before the lens may open onto it. Today: the
// fonts and the hero poster image (registered in boot-tasks.ts). The 3D stage
// plugs in later with the same API, e.g. from drei's useProgress:
//
//   const task = bootProgress.add("hero-3d", { weight: 6, critical: false });
//   task.report(progress / 100); // 0 → 1
//   task.done();
//
// progress = finished share of all task weights (0 → 1).
// ready    = every *critical* task is done.
// Nothing is faked: work that finished before anyone looked simply counts as
// done, so a warm cache shows no waiting at all.

export type BootTaskOptions = {
  /** relative size of the work; default 1 */
  weight?: number;
  /** must finish before the hero is revealed; default true */
  critical?: boolean;
};

export type BootTask = {
  /** fraction 0 → 1; never goes backwards */
  report(fraction: number): void;
  done(): void;
};

export type BootSnapshot = { readonly progress: number; readonly ready: boolean };

type TaskState = { weight: number; critical: boolean; fraction: number };

const tasks = new Map<string, TaskState>();
const listeners = new Set<() => void>();
let snapshot: BootSnapshot = { progress: 1, ready: true };

function recompute() {
  let total = 0;
  let loaded = 0;
  let ready = true;
  for (const task of tasks.values()) {
    total += task.weight;
    loaded += task.weight * task.fraction;
    if (task.critical && task.fraction < 1) ready = false;
  }
  const progress = total === 0 ? 1 : loaded / total;
  if (progress === snapshot.progress && ready === snapshot.ready) return;
  snapshot = { progress, ready };
  for (const listener of listeners) listener();
}

function add(id: string, { weight = 1, critical = true }: BootTaskOptions = {}): BootTask {
  if (!tasks.has(id)) {
    tasks.set(id, { weight, critical, fraction: 0 });
    recompute();
  }
  const report = (fraction: number) => {
    const task = tasks.get(id);
    if (!task) return;
    const next = Math.min(1, Math.max(task.fraction, fraction));
    if (next === task.fraction) return;
    task.fraction = next;
    recompute();
  };
  return { report, done: () => report(1) };
}

export const bootProgress = {
  add,

  /** add a task that is done when the promise settles — a failed asset must not block the page */
  track(id: string, work: Promise<unknown>, options?: BootTaskOptions): BootTask {
    const task = add(id, options);
    work.then(task.done, task.done);
    return task;
  },

  /** mark a task done by id (no-op if it was never added) */
  done(id: string): void {
    if (tasks.has(id)) add(id).done();
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  getSnapshot(): BootSnapshot {
    return snapshot;
  },

  /** resolves once every critical task is done */
  whenReady(): Promise<void> {
    if (snapshot.ready) return Promise.resolve();
    return new Promise((resolve) => {
      const unsubscribe = bootProgress.subscribe(() => {
        if (!snapshot.ready) return;
        unsubscribe();
        resolve();
      });
    });
  },
};

/** live { progress, ready } for React */
export function useBootProgress(): BootSnapshot {
  return useSyncExternalStore(bootProgress.subscribe, bootProgress.getSnapshot, bootProgress.getSnapshot);
}
