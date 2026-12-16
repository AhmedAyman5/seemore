// A scroll-scrubbed image sequence: fetches the frames once (compressed, kept
// as Blobs: a few MB), decodes only a small window of them to ImageBitmaps
// around the playhead (decoded frames are big: 720×1280×4 B ≈ 3.7 MB each),
// and answers "what can I draw for frame i right now?" without ever blocking.
//
// - Fetch order is coarse to fine, in passes: frame 0 (the poster), every 4th
//   and the last; then every 2nd; then the rest — so a scrub soon after
//   loading starts already covers the whole sequence, just in coarser steps.
//   Inside a pass, the next frame is the one nearest AHEAD of the playhead (in
//   the scroll direction): on a slow connection the frames arrive in the
//   order the visitor will reach them, not in file order.
// - Frames the painter wants right now jump the queue — but only frames of the
//   coarse pass until that pass is complete: on a slow link an exact frame
//   arrives after the playhead has moved on, and it would delay the coarse
//   frames that keep the whole scrub covered.
// - Two ways to load:
//     prefetch()  the coarse pass only, one frame at a time, each started in
//                 browser idle time at low priority (before the visitor gets
//                 near: it must never compete with what they are looking at)
//     start()     everything in the plan, several at a time
// - The plan (net-meter.ts): "full" fetches every frame; "lite" every 2nd frame
//   and the last one, and the painter blends across the gaps. Both plans share
//   the coarse pass and the every-2nd pass, so the meter can decide late: only
//   the odd frames differ, and they come last.
// - Decoding (createImageBitmap, off the main thread in Chromium) runs at most
//   `decodeConcurrency` at a time, for the window the painter declares.
// - At most `cacheSize` bitmaps stay decoded; the least recently used one
//   outside the window is closed first.

import type { FramePlan, NetMeter } from "./net-meter";

export type FrameSequenceOptions = {
  urls: readonly string[];
  /** max decoded bitmaps kept in memory */
  cacheSize: number;
  /** decides full or lite (shared by every set: one connection) */
  meter: NetMeter;
  fetchConcurrency?: number;
  decodeConcurrency?: number;
  /** a frame became drawable (or the load progressed): the painter may redraw */
  onChange?: () => void;
  /** frame 0, already being fetched by the caller (it started before this code loaded) */
  first?: Promise<Blob>;
};

export type FrameSequenceStats = {
  /** compressed bytes downloaded so far */
  bytes: number;
  /** frames downloaded so far */
  fetched: number;
  total: number;
  /** frames in the plan (all of them on "full", about half on "lite"); NaN until decided */
  planned: number;
  plan: FramePlan | "pending";
  /** performance.now() when loading began (prefetch or start), NaN before */
  loadAt: number;
  /** performance.now() when frame 0 was decoded and drawable (NaN until then) */
  firstAt: number;
  /** performance.now() when frame 0, every 4th and the last were downloaded */
  coarseAt: number;
  /** performance.now() when every frame of the plan was downloaded */
  planAt: number;
};

/** frames in the coarse pass: every 4th and the last (the finished drink) */
const isCoarse = (i: number, count: number) => i % 4 === 0 || i === count - 1;
/** frames in the lite plan: every 2nd and the last */
const isLite = (i: number, count: number) => i % 2 === 0 || i === count - 1;
/** 0: coarse pass · 1: the rest of the lite plan · 2: the rest of the full plan */
const passOf = (i: number, count: number) => (isCoarse(i, count) ? 0 : isLite(i, count) ? 1 : 2);

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

export class FrameSequence {
  readonly stats: FrameSequenceStats;

  private readonly urls: readonly string[];
  private readonly count: number;
  private readonly cacheSize: number;
  private readonly meter: NetMeter;
  private readonly fetchConcurrency: number;
  private readonly decodeConcurrency: number;
  private readonly onChange?: () => void;
  private readonly first?: Promise<Blob>;

  private readonly blobs: (Blob | null)[];
  private readonly failed: Uint8Array;
  private readonly fetching = new Set<number>();
  private readonly decoding = new Set<number>();
  /** decoded frames; Map order = least recently used first */
  private readonly bitmaps = new Map<number, ImageBitmap>();
  private readonly controller = new AbortController();
  private urgent: number[] = [];
  private window: number[] = [];
  /** where the painter is, and which way the visitor scrolls */
  private head = 0;
  private dir: 1 | -1 = 1;
  /** idle = nothing yet; prefetch = coarse pass in idle time; full = the whole plan */
  private mode: "idle" | "prefetch" | "full" = "idle";
  /** another set is on screen (the screen turned): fetch nothing more, keep nothing decoded */
  private paused = false;
  /** the first download finished (or failed): from then on, several at a time */
  private firstDone = false;
  private disposed = false;
  private idleId = 0;
  private coarseLeft: number;
  private planLeft = Number.NaN;

  constructor(options: FrameSequenceOptions) {
    this.urls = options.urls;
    this.count = options.urls.length;
    this.cacheSize = Math.max(2, options.cacheSize);
    this.meter = options.meter;
    this.fetchConcurrency = options.fetchConcurrency ?? 6;
    this.decodeConcurrency = options.decodeConcurrency ?? 2;
    this.onChange = options.onChange;
    this.first = options.first;
    this.blobs = new Array<Blob | null>(this.count).fill(null);
    this.failed = new Uint8Array(this.count);
    this.coarseLeft = 0;
    for (let i = 0; i < this.count; i++) if (isCoarse(i, this.count)) this.coarseLeft++;
    this.stats = {
      bytes: 0,
      fetched: 0,
      total: this.count,
      planned: Number.NaN,
      plan: "pending",
      loadAt: Number.NaN,
      firstAt: Number.NaN,
      coarseAt: Number.NaN,
      planAt: Number.NaN,
    };
    this.meter.onDecide(() => this.onPlan());
  }

  /** the coarse pass, one frame at a time in idle time, at low priority (idempotent) */
  prefetch(): void {
    if (this.mode !== "idle" || this.disposed) return;
    this.mode = "prefetch";
    this.began();
    this.pumpFetch();
  }

  /** everything in the plan, several at a time (idempotent; upgrades a prefetch) */
  start(): void {
    if (this.mode === "full" || this.disposed) return;
    const wasIdle = this.mode === "idle";
    this.mode = "full";
    this.cancelIdle();
    if (wasIdle) this.began();
    this.pumpFetch();
  }

  get isStarted(): boolean {
    return this.mode !== "idle";
  }

  /** stop fetching and free the decoded frames (another set took over); resume() undoes it */
  pause(): void {
    if (this.paused || this.disposed) return;
    this.paused = true;
    this.cancelIdle();
    this.urgent = [];
    this.window = [];
    for (const bitmap of this.bitmaps.values()) this.closing.push(bitmap);
    this.bitmaps.clear();
    this.scheduleClose();
  }

  resume(): void {
    if (!this.paused || this.disposed) return;
    this.paused = false;
    this.pumpFetch();
  }

  /** the frames the plan includes (the lite plan before the meter has decided: only those are certain) */
  inPlan(i: number): boolean {
    return this.meter.plan === "full" || isLite(i, this.count);
  }

  /** the planned frame at or before i, not below lo */
  plannedAtOrBefore(i: number, lo: number): number {
    for (let k = i; k > lo; k--) if (this.inPlan(k)) return k;
    return lo;
  }

  /** the planned frame after i, not above hi, or -1 */
  plannedAfter(i: number, hi: number): number {
    for (let k = i + 1; k <= hi; k++) if (this.inPlan(k)) return k;
    return -1;
  }

  /**
   * The frames the painter will draw next, most important first (the current
   * one, then the ones ahead in the scroll direction). They are fetched first
   * if missing and kept decoded; everything else may be evicted. Cheap: call it
   * on every draw.
   */
  want(indices: readonly number[], dir: 1 | -1 = 1): void {
    if (this.disposed || this.paused) return;
    this.window = indices.slice(0, this.cacheSize);
    if (this.window.length) this.head = this.window[0];
    this.dir = dir;
    // every planned frame is in (the usual case while scrubbing): only decoding is left
    const complete = this.meter.plan !== null && this.planLeft === 0;
    if (this.mode === "full" && !complete) {
      this.urgent.length = 0;
      for (const i of this.window) {
        // until the coarse pass is in, only its frames may jump the queue
        if (this.coarseLeft > 0 && !isCoarse(i, this.count)) continue;
        if (this.needs(i) && this.inPlan(i)) this.urgent.push(i);
      }
      // only the head of the window is urgent; the rest arrives in order
      if (this.urgent.length > 4) this.urgent.length = 4;
      this.pumpFetch();
    }
    this.pumpDecode();
  }

  /** the decoded bitmap of frame i, if it is decoded */
  get(index: number): ImageBitmap | undefined {
    const bitmap = this.bitmaps.get(index);
    if (bitmap) {
      // touch: most recently used
      this.bitmaps.delete(index);
      this.bitmaps.set(index, bitmap);
    }
    return bitmap;
  }

  /** the downloaded frame nearest to i within [lo, hi] (inclusive), or -1 — decode it to hold instead of a blank */
  nearestFetched(index: number, lo: number, hi: number): number {
    for (let d = 0; d <= hi - lo; d++) {
      if (index - d >= lo && index - d <= hi && this.blobs[index - d]) return index - d;
      if (index + d >= lo && index + d <= hi && this.blobs[index + d]) return index + d;
    }
    return -1;
  }

  /** the decoded frame nearest to i within [lo, hi] (inclusive), or null */
  nearest(index: number, lo: number, hi: number): { index: number; bitmap: ImageBitmap } | null {
    for (let d = 0; d <= hi - lo; d++) {
      const a = index - d;
      if (a >= lo && a <= hi) {
        const bitmap = this.get(a);
        if (bitmap) return { index: a, bitmap };
      }
      const b = index + d;
      if (d > 0 && b >= lo && b <= hi) {
        const bitmap = this.get(b);
        if (bitmap) return { index: b, bitmap };
      }
    }
    return null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelIdle();
    this.controller.abort();
    for (const bitmap of this.bitmaps.values()) bitmap.close();
    for (const bitmap of this.closing.splice(0)) bitmap.close();
    this.bitmaps.clear();
    this.blobs.fill(null);
  }

  // ---- fetching ------------------------------------------------------------

  private began(): void {
    this.stats.loadAt = performance.now();
    if (this.first) {
      this.fetching.add(0);
      void this.fetchFrame(0, this.first);
    }
  }

  private needs(i: number): boolean {
    return !this.blobs[i] && !this.failed[i] && !this.fetching.has(i);
  }

  private onPlan(): void {
    const plan = this.meter.plan!;
    this.stats.plan = plan;
    this.stats.planned = 0;
    this.planLeft = 0;
    for (let i = 0; i < this.count; i++) {
      if (!this.inPlan(i)) continue;
      this.stats.planned++;
      if (!this.blobs[i] && !this.failed[i]) this.planLeft++;
    }
    if (this.planLeft === 0 && this.isStarted) this.stats.planAt = performance.now();
    this.pumpFetch();
    this.onChange?.();
  }

  /** the next frame to download (and whether the painter is waiting for it), or -1 */
  private nextToFetch(): [index: number, urgent: boolean] {
    while (this.urgent.length) {
      const i = this.urgent.shift()!;
      if (this.needs(i) && this.inPlan(i)) return [i, true];
    }
    // the prefetch stops after the coarse pass
    const passes = this.mode === "prefetch" ? 1 : 3;
    for (let pass = 0; pass < passes; pass++) {
      const i = this.nextInPass(pass);
      if (i < 0) continue;
      // the odd frames are next: only now does the plan matter, so decide it
      if (pass === 2 && this.meter.settle() === "lite") return [-1, false];
      return [i, false];
    }
    return [-1, false];
  }

  /** the missing frame of a pass nearest ahead of the playhead (in the scroll direction, wrapping), or -1 */
  private nextInPass(pass: number): number {
    let best = -1;
    let bestDistance = Infinity;
    for (let i = 0; i < this.count; i++) {
      if (passOf(i, this.count) !== pass || !this.needs(i)) continue;
      const ahead = this.dir > 0 ? i - this.head : this.head - i;
      const distance = ahead >= 0 ? ahead : this.count + -ahead;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    return best;
  }

  private pumpFetch(): void {
    if (this.disposed || this.paused || this.mode === "idle") return;
    if (this.mode === "prefetch") {
      // one at a time, each in an idle moment (capped, so a busy page still gets there)
      if (this.fetching.size > 0 || this.idleId) return;
      const w = window as IdleWindow;
      const go = () => {
        this.idleId = 0;
        if (this.disposed || this.paused || this.mode !== "prefetch" || this.fetching.size > 0) return;
        const [i] = this.nextToFetch();
        if (i < 0) return;
        this.fetching.add(i);
        void this.fetchFrame(i);
      };
      this.idleId = w.requestIdleCallback ? w.requestIdleCallback(go, { timeout: 2000 }) : window.setTimeout(go, 50);
      return;
    }
    // the first frame (the first thing seen) downloads alone, at full bandwidth
    const limit = this.firstDone ? this.fetchConcurrency : 1;
    while (this.fetching.size < limit) {
      const [i, urgent] = this.nextToFetch();
      if (i < 0) return;
      this.fetching.add(i);
      void this.fetchFrame(i, undefined, urgent);
    }
  }

  private cancelIdle(): void {
    if (!this.idleId) return;
    const w = window as IdleWindow;
    if (w.cancelIdleCallback) w.cancelIdleCallback(this.idleId);
    else window.clearTimeout(this.idleId);
    this.idleId = 0;
  }

  private async fetchFrame(i: number, started?: Promise<Blob>, urgent = false): Promise<void> {
    // frames the painter is waiting for go first; the fill (and every prefetch) must not starve the rest of the page
    const priority: RequestPriority = this.mode === "full" && (urgent || !this.firstDone) ? "high" : "low";
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        let blob: Blob;
        if (started && attempt === 0) {
          blob = await started;
        } else {
          const response = await fetch(this.urls[i], { signal: this.controller.signal, priority });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          blob = await response.blob();
        }
        if (this.disposed) return;
        this.blobs[i] = blob;
        this.stats.bytes += blob.size;
        this.stats.fetched++;
        this.counted(i);
        break;
      } catch {
        if (this.disposed) return;
        // one retry; then a missing frame is skipped and its neighbours stand in
        if (attempt === 1) {
          this.failed[i] = 1;
          this.counted(i);
        }
      }
    }
    this.fetching.delete(i);
    this.firstDone = true;
    this.pumpFetch();
    this.pumpDecode();
    this.onChange?.();
  }

  /** frame i is settled (downloaded or given up): update the milestones */
  private counted(i: number): void {
    const now = performance.now();
    if (isCoarse(i, this.count) && --this.coarseLeft === 0) this.stats.coarseAt = now;
    if (this.meter.plan && this.inPlan(i) && --this.planLeft === 0) this.stats.planAt = now;
  }

  // ---- decoding --------------------------------------------------------------

  private pumpDecode(): void {
    if (this.disposed || this.paused) return;
    for (const i of this.window) {
      if (this.decoding.size >= this.decodeConcurrency) return;
      if (this.bitmaps.has(i) || this.decoding.has(i)) continue;
      const blob = this.blobs[i];
      if (!blob) continue;
      this.decoding.add(i);
      void this.decodeFrame(i, blob);
    }
  }

  private async decodeFrame(i: number, blob: Blob): Promise<void> {
    try {
      const bitmap = await createImageBitmap(blob);
      if (this.disposed || this.paused) {
        bitmap.close();
        return;
      }
      this.bitmaps.set(i, bitmap);
      if (i === 0 && Number.isNaN(this.stats.firstAt)) this.stats.firstAt = performance.now();
      this.evict();
      this.onChange?.();
    } catch {
      // undecodable: drop the bytes so it is not retried in a loop
      this.blobs[i] = null;
      this.failed[i] = 1;
    } finally {
      this.decoding.delete(i);
      this.pumpDecode();
    }
  }

  private evict(): void {
    if (this.bitmaps.size <= this.cacheSize) return;
    const keep = new Set(this.window);
    for (const [i, bitmap] of this.bitmaps) {
      if (this.bitmaps.size <= this.cacheSize) break;
      if (keep.has(i)) continue;
      this.bitmaps.delete(i);
      this.closing.push(bitmap);
    }
    this.scheduleClose();
  }

  /**
   * Freeing a decoded frame (close()) costs real main-thread time; it waits
   * for an idle moment so it never lands inside a scroll frame. (Capped: if
   * the page never idles, they are freed anyway after 1 s.)
   */
  private readonly closing: ImageBitmap[] = [];
  private closeScheduled = false;
  private scheduleClose(): void {
    if (this.closeScheduled || this.closing.length === 0) return;
    this.closeScheduled = true;
    const run = () => {
      this.closeScheduled = false;
      for (const bitmap of this.closing.splice(0)) bitmap.close();
    };
    const w = window as IdleWindow;
    if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 1000 });
    else setTimeout(run, 200);
  }
}
