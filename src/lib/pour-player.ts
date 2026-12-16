// The pour's painter (scene 2) — a lazy chunk, loaded in idle time once the
// intro is over and the goat is in (to prefetch the coarse frames), or when
// the visitor is halfway through the hero, whichever comes first. One 2D
// canvas, drawn from the scroll position the GSAP timeline hands it (already
// smoothed by its scrub), and nothing else: no layout reads in the scroll
// path, only drawImage and a few paths.
//
// What it draws, by scroll position s (src/lib/pour-plan.ts):
//   the dive    a liquid lens opens from the goat's cup (its screen position
//               comes from the 3D camera) onto the ice footage, zoomed in
//   the beats   ice → milk → espresso, each a scrubbed frame sequence; two
//               neighbouring frames of the plan are blended, so 114 frames
//               (57 on the lite plan) scrub smoothly
//   the wipes   a band of milk rises / a band of espresso pours down through
//               the screen; the cut between two clips hides under it
//   the reveal  the page's own cream rises over the finished drink
//
// While the footage covers the whole screen the 3D stage sleeps
// (setStageCovered): no point drawing a goat nobody can see. "Covers" is
// claimed only by a frame that really covered the screen, and dropped at
// once — without waiting for a draw — when the section leaves the screen or
// the stage stops sticking (a jump, a resize, a fast flick back to the hero).

import { pourFrames, type PourSetName } from "@/data/pour-frames";

import { FrameSequence, type FrameSequenceStats } from "./frame-sequence";
import { NetMeter } from "./net-meter";
import { beatAt, POUR_RUN, pourFrameUrl, pourPlan, pourSetFor, type PourBeatId } from "./pour-plan";
import { heroCup, setStageCovered, stage } from "./stage";

/** index.css tokens (cream, cream-deep, night) and the latte tint sampled from the iced spanish latte photo */
const CREAM = "#fcf9f2";
const CREAM_DEEP = "#f3ecde";
const NIGHT = "#0b1e38";
const LATTE = "#926745";
const LATTE_DEEP = "#634e40";

/** shown until a beat's frames arrive: the journey still reads, in the clip's own light */
const FALLBACK: Record<PourBeatId, string> = { ice: NIGHT, milk: CREAM, espresso: CREAM_DEEP };
const BEAT_INDEX: Record<PourBeatId, number> = { ice: 0, milk: 1, espresso: 2 };
/** soft streaks inside a wave band: [distance behind the leading edge (× band), alpha, width px] */
const STREAKS = [
  [0.06, 0.55, 8],
  [0.16, 0.3, 26],
  [0.34, 0.18, 44],
] as const;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const linear = (a: number, b: number, x: number) => clamp((x - a) / (b - a), 0, 1);
const smooth = (a: number, b: number, x: number) => {
  const t = linear(a, b, x);
  return t * t * (3 - 2 * t);
};

export type PourPlayerStats = FrameSequenceStats & {
  set: PourSetName;
  scale: number;
  /** why the plan is what it is (a connection hint or the measured throughput) */
  planReason: string;
  /** measured link throughput, bytes per second (NaN until measured) */
  bytesPerSecond: number;
  /** footage draws so far, those that showed a neighbouring frame (held) and those with no frame yet (fill) */
  draws: number;
  held: number;
  fills: number;
};

export type PourPlayer = {
  /** the coarse frames for the current screen, in idle time at low priority (idempotent) */
  prefetch(): void;
  /** download the whole plan for the current screen and get ready to draw (idempotent) */
  load(): void;
  /** the scroll position, in svh since the stage started sticking (pour-plan.ts), smoothed by the scrub */
  setScroll(s: number): void;
  /** whether the stage is stuck to the top of the screen right now (raw scroll, not smoothed) */
  setStuck(stuck: boolean): void;
  /** whether the section is on screen at all */
  setOnScreen(onScreen: boolean): void;
  /** draw if anything changed; call once per animation frame while the stage is on screen */
  tick(timeSeconds: number): void;
  /** re-measure (on resize only) */
  resize(): void;
  stats(): PourPlayerStats | null;
  dispose(): void;
};

type BeatLayout = { k: number; fx: number; fy: number };

export function createPourPlayer(
  canvas: HTMLCanvasElement,
  {
    onStats,
    first,
  }: {
    onStats?: (stats: PourPlayerStats) => void;
    /** frame 0 of a set, already on its way (fetched alongside this chunk) */
    first?: { set: PourSetName; blob: Promise<Blob> };
  } = {},
): PourPlayer {
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) throw new Error("no 2D canvas");

  // one connection, whichever set is on screen: the plan is decided once
  const meter = new NetMeter(pourFrames.sets.phone.dir.replace(/[^/]+$/, ""));
  const sequences: Partial<Record<PourSetName, FrameSequence>> = {};
  let setName: PourSetName = "phone";
  let seq: FrameSequence | null = null;
  /** idle → prefetching (coarse frames, idle time) → loading (the whole plan, drawing) */
  let phase: "idle" | "prefetching" | "loading" = "idle";

  let W = 0;
  let H = 0;
  let scale = 1;
  const layout: Record<PourBeatId, BeatLayout> = {
    ice: { k: 1, fx: 0.5, fy: 0.5 },
    milk: { k: 1, fx: 0.5, fy: 0.5 },
    espresso: { k: 1, fx: 0.5, fy: 0.5 },
  };

  let s = 0;
  let dir: 1 | -1 = 1;
  let dirty = true;
  let covered = false;
  let stuck = false;
  let onScreen = false;
  let disposed = false;
  const want: number[] = [];
  /** for QA and the report: footage draws, and how many showed a neighbour (held) or no frame yet (fill) */
  const quality = { draws: 0, held: 0, fills: 0 };

  function sequenceFor(name: PourSetName): FrameSequence {
    let existing = sequences[name];
    if (!existing) {
      let reported = "";
      const set = pourFrames.sets[name];
      const urls = Array.from({ length: pourFrames.count }, (_, i) => pourFrameUrl(set.dir, i));
      existing = new FrameSequence({
        urls,
        meter,
        // decoded frames are big; phones keep fewer (720×1280×4 B ≈ 3.7 MB each)
        cacheSize: name === "phone" ? 14 : 18,
        fetchConcurrency: 6,
        decodeConcurrency: 2,
        first: first?.set === name ? first.blob : undefined,
        onChange: () => {
          dirty = true;
          // report download progress and the milestones, not every decode: it writes to the DOM
          if (!onStats || !existing || existing !== seq) return;
          const st = existing.stats;
          const progress = `${st.fetched}|${st.plan}|${st.firstAt}|${st.coarseAt}|${st.planAt}`;
          if (progress !== reported) {
            reported = progress;
            onStats(statsNow()!);
          }
        },
      });
      // the dive needs the first frames before anything else
      existing.want([0, 4]);
      sequences[name] = existing;
    }
    return existing;
  }

  function statsNow(): PourPlayerStats | null {
    return seq
      ? { ...seq.stats, ...quality, set: setName, scale, planReason: meter.reason, bytesPerSecond: meter.bytesPerSecond }
      : null;
  }

  /** the current set's sequence does what the phase asks; any other set rests */
  function follow() {
    for (const [name, other] of Object.entries(sequences)) if (name !== setName) other?.pause();
    if (!seq) return;
    seq.resume();
    if (phase === "loading") seq.start();
    else if (phase === "prefetching") seq.prefetch();
  }

  function resize() {
    const cssW = canvas.clientWidth;
    const cssH = canvas.clientHeight;
    if (cssW === 0 || cssH === 0) return;
    const nextName: PourSetName = pourSetFor(cssW, cssH);
    const set = pourFrames.sets[nextName];
    // CSS px per source px when the frame covers the screen
    const cover = Math.max(cssW / set.width, cssH / set.height);
    // no backing pixels beyond what the source holds (a little over, for the dive's zoom)
    const dpr = window.devicePixelRatio || 1;
    scale = Math.min(dpr, 2, Math.max(1, (1 / cover) * 1.15));
    W = Math.round(cssW * scale);
    H = Math.round(cssH * scale);
    // the backing store (megabytes) is allocated only once the pour is coming, not for a prefetch
    if (phase === "loading") {
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
    }
    for (const beat of ["ice", "milk", "espresso"] as const) {
      const focus = set.focus[BEAT_INDEX[beat]];
      layout[beat] = { k: cover * scale, fx: focus.x, fy: focus.y };
    }
    if (nextName !== setName || !seq) {
      // a turned phone or a resized window: the other framing (its frames load in the same phase)
      setName = nextName;
      seq = sequenceFor(setName);
      follow();
    }
    dirty = true;
  }

  function setCovered(next: boolean) {
    if (next === covered) return;
    covered = next;
    setStageCovered(covered);
  }

  // ---- drawing ---------------------------------------------------------------

  function zoomFor(beat: PourBeatId, local: number): number {
    // the dive: the ice starts close (the glass fills the lens) and pulls back
    if (beat === "ice") return 1 + 0.65 * (1 - smooth(0, 95, s));
    // a slow push-in keeps the other shots alive
    return 1 + 0.05 * local;
  }

  function drawFrame(bitmap: ImageBitmap, beat: PourBeatId, zoom: number, alpha: number) {
    const L = layout[beat];
    const k = L.k * zoom;
    const dw = bitmap.width * k;
    const dh = bitmap.height * k;
    // keep the glass in view, never uncover an edge
    const dx = clamp(W / 2 - L.fx * dw, W - dw, 0);
    const dy = clamp(H / 2 - L.fy * dh, H - dh, 0);
    ctx!.globalAlpha = alpha;
    ctx!.drawImage(bitmap, dx, dy, dw, dh);
    ctx!.globalAlpha = 1;
  }

  /** the beat's footage at s, over the whole canvas (the caller clips) */
  function drawBeat(beat: PourBeatId) {
    const [lo, hi] = pourFrames.beats[beat];
    const range = pourPlan.beats[beat];
    const local = linear(range.from, range.to, s);
    const f = lo + local * (hi - lo);
    // the two frames of the plan around f: neighbours on the full plan, two
    // apart on the lite one (every 2nd frame) — the blend covers the gap
    const f0 = seq ? seq.plannedAtOrBefore(Math.floor(f), lo) : Math.floor(f);
    const f1 = seq ? seq.plannedAfter(f0, hi) : -1;
    const frac = f1 > f0 ? (f - f0) / (f1 - f0) : 0;

    // the window to keep decoded: here, the next one, then ahead in the scroll direction
    want.push(f0);
    if (f1 >= 0) want.push(f1);
    // a gap (slow network): decode the nearest downloaded frame, so it holds instead of a blank
    const near = seq ? seq.nearestFetched(f0, lo, hi) : -1;
    if (near >= 0 && near !== f0 && near !== f1) want.push(near);
    if (seq) {
      let i = dir >= 0 ? f1 : f0;
      for (let d = 0; d < 4 && i >= 0; d++) {
        i = dir >= 0 ? seq.plannedAfter(i, hi) : i > lo ? seq.plannedAtOrBefore(i - 1, lo) : -1;
        if (i >= 0) want.push(i);
      }
    }

    const hit = seq ? seq.nearest(f0, lo, hi) : null;
    quality.draws++;
    if (hit && hit.index !== f0) quality.held++;
    if (!hit) {
      quality.fills++;
      // not here yet (slow network): the clip's own light, so the journey still reads
      if (beat === "ice") {
        const glow = ctx!.createRadialGradient(W / 2, H * 0.55, 0, W / 2, H * 0.55, Math.max(W, H) * 0.7);
        glow.addColorStop(0, LATTE_DEEP);
        glow.addColorStop(1, NIGHT);
        ctx!.fillStyle = glow;
      } else {
        ctx!.fillStyle = FALLBACK[beat];
      }
      ctx!.fillRect(0, 0, W, H);
      return;
    }
    const zoom = zoomFor(beat, local);
    drawFrame(hit.bitmap, beat, zoom, 1);
    // blend toward the next frame of the plan: the frames scrub like many more
    if (hit.index === f0 && frac > 0.04 && f1 >= 0) {
      const next = seq!.get(f1);
      if (next) drawFrame(next, beat, zoom, frac);
    }
  }

  /** a liquid edge across the screen at height y (backing px), traced left → right or right → left */
  function traceEdge(y: number, amp: number, phase: number, reverse: boolean) {
    const steps = 40;
    for (let n = 0; n <= steps; n++) {
      const u = reverse ? 1 - n / steps : n / steps;
      const yy =
        y +
        amp * (0.65 * Math.sin(u * Math.PI * 2 * 1.3 + phase) + 0.35 * Math.sin(u * Math.PI * 2 * 2.7 - phase * 1.6 + 1.1));
      ctx!.lineTo(u * W, yy);
    }
  }

  function drawIris(t: number, time: number) {
    const live = stage.getSnapshot().status === "live" && heroCup.valid;
    // from the cup (or the middle of the screen) toward the middle as it opens
    const startX = live ? heroCup.x * scale : W / 2;
    const startY = live ? heroCup.y * scale : H / 2;
    const drift = smooth(0.25, 1, t);
    const cx = startX + (W / 2 - startX) * drift;
    const cy = startY + (H / 2 - startY) * drift;
    const far = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
    const eased = t * t * (3 - 2 * t);
    const R = far * 1.08 * eased;
    if (R < 0.5) return;

    // a lens with a slow liquid wobble
    ctx!.beginPath();
    const points = 72;
    for (let n = 0; n <= points; n++) {
      const a = (n / points) * Math.PI * 2;
      const r = R * (1 + 0.014 * Math.sin(6 * a + time * 1.4) + 0.009 * Math.sin(11 * a - time * 2.1 + 1.3));
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (n === 0) ctx!.moveTo(x, y);
      else ctx!.lineTo(x, y);
    }
    ctx!.closePath();

    ctx!.save();
    ctx!.clip();
    drawBeat("ice");
    // depth at the rim, like looking down into a cup
    const shade = ctx!.createRadialGradient(cx, cy, R * 0.55, cx, cy, R);
    shade.addColorStop(0, "rgba(11, 30, 56, 0)");
    shade.addColorStop(1, `rgba(11, 30, 56, ${0.45 * (1 - eased)})`);
    ctx!.fillStyle = shade;
    ctx!.fillRect(0, 0, W, H);
    ctx!.restore();

    // the rim: cream, like the cup's lip; it thins out as the lens fills the screen
    const rim = Math.min(12 * scale, Math.max(2 * scale, R * 0.03)) * (1 - smooth(0.7, 1, t));
    if (rim > 0.3) {
      ctx!.lineWidth = rim;
      ctx!.strokeStyle = CREAM;
      ctx!.stroke();
    }
  }

  function drawWipe(wipe: (typeof pourPlan.wipes)[number], time: number) {
    const t = linear(wipe.from, wipe.to, s);
    const amp = 0.035 * H;
    const phase = time * 1.1 + t * 5;

    if (wipe.kind === "reveal") {
      // one edge rises; below it the canvas stays clear and the page's own cream shows
      const y = H + amp * 1.5 - t * (H + amp * 3.2);
      if (y > -amp) {
        ctx!.save();
        ctx!.beginPath();
        ctx!.moveTo(0, 0);
        ctx!.lineTo(W, 0);
        traceEdge(y, amp, phase, true);
        ctx!.closePath();
        ctx!.clip();
        drawBeat(wipe.out);
        ctx!.restore();
        // the meniscus
        ctx!.beginPath();
        traceEdge(y, amp, phase, false);
        ctx!.lineWidth = 14 * scale;
        ctx!.strokeStyle = "rgba(252, 249, 242, 0.45)";
        ctx!.stroke();
        ctx!.lineWidth = 2.5 * scale;
        ctx!.strokeStyle = "rgba(255, 255, 255, 0.9)";
        ctx!.stroke();
      }
      return;
    }

    // a band 1.15 screens tall crosses the screen; at its middle it covers it all
    const B = 1.15 * H;
    const rise = wipe.kind === "rise";
    const lead = rise ? H - t * (H + B) : t * (H + B);
    const upper = rise ? lead : lead - B;
    const lower = upper + B;
    const above = rise ? wipe.out : wipe.in!;
    const below = rise ? wipe.in! : wipe.out;

    if (upper + amp > 0) {
      ctx!.save();
      ctx!.beginPath();
      ctx!.moveTo(0, 0);
      ctx!.lineTo(W, 0);
      traceEdge(upper, amp, phase, true);
      ctx!.closePath();
      ctx!.clip();
      drawBeat(above);
      ctx!.restore();
    }
    if (lower - amp < H) {
      ctx!.save();
      ctx!.beginPath();
      ctx!.moveTo(0, H);
      ctx!.lineTo(W, H);
      traceEdge(lower, amp, phase + 2, true);
      ctx!.closePath();
      ctx!.clip();
      drawBeat(below);
      ctx!.restore();
    }

    // the band: milk rising, or espresso pouring down
    ctx!.beginPath();
    traceEdge(upper, amp, phase, false);
    traceEdge(lower, amp, phase + 2, true);
    ctx!.closePath();
    const leadY = rise ? upper : lower;
    const tailY = rise ? lower : upper;
    const fill = ctx!.createLinearGradient(0, leadY, 0, tailY);
    fill.addColorStop(0, rise ? "#ffffff" : LATTE);
    fill.addColorStop(0.18, rise ? CREAM : LATTE);
    fill.addColorStop(1, rise ? CREAM_DEEP : LATTE_DEEP);
    ctx!.fillStyle = fill;
    ctx!.fill();
    // layers inside the liquid, trailing the leading edge: milk sheen, or crema
    for (const [offset, alpha, width] of STREAKS) {
      ctx!.beginPath();
      traceEdge(rise ? upper + offset * B : lower - offset * B, amp * 0.85, phase + offset * 11, false);
      ctx!.lineWidth = width * scale;
      ctx!.strokeStyle = rise ? `rgba(255, 255, 255, ${alpha})` : `rgba(192, 146, 106, ${alpha})`;
      ctx!.stroke();
    }
    // a highlight on the leading edge
    ctx!.beginPath();
    traceEdge(leadY, amp, rise ? phase : phase + 2, false);
    ctx!.lineWidth = 2.5 * scale;
    ctx!.strokeStyle = rise ? "rgba(255, 255, 255, 0.95)" : "rgba(252, 249, 242, 0.35)";
    ctx!.stroke();
  }

  function draw(time: number) {
    want.length = 0;
    ctx!.clearRect(0, 0, W, H);

    const iris = pourPlan.iris;
    const reveal = pourPlan.wipes[2];
    if (s >= reveal.to) {
      // the footage has gone: the payoff stands on the page's own cream
    } else if (s < iris.to) {
      drawIris(linear(iris.from, iris.to, s), time);
    } else {
      const wipe = pourPlan.wipes.find((w) => s > w.from && s < w.to);
      if (wipe) drawWipe(wipe, time);
      else drawBeat(beatAt(s));
    }

    seq?.want(want, dir);

    // the footage covers the screen from the moment the lens is open until the
    // cream rises — if the stage is stuck to the top of the screen, and on it
    setCovered(onScreen && stuck && s >= iris.to && s < reveal.from);
  }

  /** wobbling edges move on their own, so these phases draw every frame */
  function animating(): boolean {
    if (s > pourPlan.iris.from && s < pourPlan.iris.to + 1) return true;
    return pourPlan.wipes.some((w) => s > w.from && s < w.to);
  }

  resize();

  return {
    prefetch() {
      if (phase !== "idle" || disposed) return;
      phase = "prefetching";
      follow();
    },
    load() {
      if (phase === "loading" || disposed) return;
      phase = "loading";
      resize();
      follow();
    },
    setScroll(next) {
      const clamped = clamp(next, 0, POUR_RUN);
      if (Math.abs(clamped - s) < 1e-4) return;
      dir = clamped > s ? 1 : -1;
      s = clamped;
      dirty = true;
    },
    setStuck(next) {
      if (next === stuck) return;
      stuck = next;
      dirty = true;
      // let go at once (no draw needed to uncover); covering waits for a frame that covers
      if (!stuck) setCovered(false);
    },
    setOnScreen(next) {
      onScreen = next;
      dirty = true;
      if (!onScreen) setCovered(false);
    },
    tick(time) {
      if (disposed || phase !== "loading" || W === 0) return;
      if (!dirty && !animating()) return;
      dirty = false;
      draw(time);
    },
    resize,
    stats: statsNow,
    dispose() {
      disposed = true;
      for (const sequence of Object.values(sequences)) sequence?.dispose();
      meter.dispose();
      setCovered(false);
      ctx.clearRect(0, 0, W, H);
    },
  };
}
