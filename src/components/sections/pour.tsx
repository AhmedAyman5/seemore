import { useEffect, useRef, useState, type CSSProperties } from "react";

import { SquiggleArrow } from "@/components/brand/squiggle-arrow";
import { ProductImage } from "@/components/product-image";
import { productImages } from "@/data/image-manifest";
import { formatPrice, getItem } from "@/data/menu";
import { pourFrames, pourStills, type PourSetName } from "@/data/pour-frames";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { scrub } from "@/lib/motion-tokens";
import {
  beatAt,
  POUR_OVERLAP,
  POUR_RUN,
  pourFrameUrl,
  pourPlan,
  pourSetFor,
  pourSteps,
  type PourBeatId,
} from "@/lib/pour-plan";
import type { PourPlayer, PourPlayerStats } from "@/lib/pour-player";
import { scrollState } from "@/lib/scroll-state";
import { cueSound } from "@/lib/sound";
import { stage } from "@/lib/stage";
import { usePrefersReducedMotion } from "@/lib/use-reduced-motion";

/** the drink the pour makes (CLAUDE.md §7): name, price and photo from menu.ts */
const drink = getItem("iced-spanish-latte");

/**
 * 2 · the pour — an iced spanish latte comes together: ice → milk → espresso.
 *
 * Real macro footage (Pexels, see CREDITS.md) as a scroll-scrubbed frame
 * sequence on a 2D canvas inside a sticky stage; scrolling back un-pours.
 * The section starts while the hero is still pushing in on the goat's cup:
 * it overlaps the hero's last screen, and a liquid lens opens from the cup
 * onto the ice — the dive. Milk rises and espresso pours down across the
 * screen between the shots (the cuts hide under them); then the page's own
 * cream rises and the real product photo lands with its name and price.
 *
 * Choreography: src/lib/pour-plan.ts. Painter (lazy, with the frames):
 * src/lib/pour-player.ts — its chunk and the coarse frames are prefetched in
 * idle time once the intro is over and the goat is in; everything else loads
 * when the visitor is halfway through the hero. Slow connections get the lite
 * plan (every 2nd frame, blended): src/lib/net-meter.ts.
 * Reduced motion: no scrubbing; three stills crossfade in as stacked frames,
 * with the same words and payoff.
 */
export function Pour({ introDone }: { introDone: boolean }) {
  const calm = usePrefersReducedMotion();
  return calm ? <PourCalm /> : <PourScrub introDone={introDone} />;
}

/** condensation on the lens: positions in % of the stage, sizes in px, a slow slide down */
const DROPS = [
  { x: 7, y: 12, size: 11, fall: 46, time: 31, delay: -6 },
  { x: 16, y: 58, size: 7, fall: 30, time: 24, delay: -15 },
  { x: 24, y: 30, size: 5, fall: 18, time: 27, delay: -2 },
  { x: 33, y: 8, size: 8, fall: 60, time: 36, delay: -20 },
  { x: 46, y: 22, size: 4, fall: 14, time: 22, delay: -9 },
  { x: 58, y: 6, size: 6, fall: 22, time: 29, delay: -13 },
  { x: 67, y: 40, size: 9, fall: 52, time: 34, delay: -4 },
  { x: 74, y: 16, size: 5, fall: 16, time: 25, delay: -18 },
  { x: 82, y: 64, size: 7, fall: 26, time: 30, delay: -11 },
  { x: 89, y: 28, size: 12, fall: 70, time: 40, delay: -25 },
  { x: 94, y: 52, size: 4, fall: 12, time: 21, delay: -7 },
  { x: 12, y: 36, size: 3, fall: 10, time: 19, delay: -3 },
] as const;

type IdleWindow = Window & { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number };

function PourScrub({ introDone }: { introDone: boolean }) {
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const introGate = useRef<((done: boolean) => void) | null>(null);
  // the pour has started loading (prefetch or load): its payoff photo may load too
  const [armed, setArmed] = useState(false);

  useGSAP(
    () => {
      const section = sectionRef.current;
      const canvas = canvasRef.current;
      if (!section || !canvas) return;

      let player: PourPlayer | null = null;
      let pending: Promise<PourPlayer | null> | null = null;
      let disposed = false;
      let requested = false;
      let prefetchAsked = false;
      let introOver = false;
      /** the stage sticks to the top of the screen (raw scroll) and the section is on screen */
      let stuck = false;
      let onScreen = false;
      const view = { s: 0 };

      // for QA and the report: how far the frames got (data-* on the canvas; times are performance.now())
      const onStats = (stats: PourPlayerStats) => {
        const d = canvas.dataset;
        const at = (t: number) => (Number.isNaN(t) ? "" : String(Math.round(t)));
        d.set = stats.set;
        d.plan = stats.plan;
        d.planReason = stats.planReason;
        d.kbps = Number.isNaN(stats.bytesPerSecond) ? "" : String(Math.round(stats.bytesPerSecond / 1024));
        d.frames = `${stats.fetched}/${Number.isNaN(stats.planned) ? stats.total : stats.planned}`;
        d.bytes = String(stats.bytes);
        d.loadAt = at(stats.loadAt);
        d.firstAt = at(stats.firstAt);
        d.coarseAt = at(stats.coarseAt);
        d.planAt = at(stats.planAt);
        d.draws = `${stats.draws} held ${stats.held} fill ${stats.fills}`;
      };

      /** the painter's chunk, once; `first` is frame 0 already on its way */
      const ensurePlayer = (first?: { set: PourSetName; blob: Promise<Blob> }) => {
        setArmed(true);
        pending ??= import("@/lib/pour-player").then(
          ({ createPourPlayer }) => {
            if (disposed) return null;
            try {
              player = createPourPlayer(canvas, { onStats, first });
            } catch (error) {
              // no 2D canvas: the words and the payoff still tell it
              console.warn("[pour] no canvas:", error);
              return null;
            }
            player.setScroll(view.s);
            player.setStuck(stuck);
            player.setOnScreen(onScreen);
            return player;
          },
          (error: unknown) => {
            console.warn("[pour] the painter did not load:", error);
            return null;
          },
        );
        return pending;
      };

      // The visitor is halfway through the hero: the whole plan, now.
      const load = () => {
        if (requested) return;
        requested = true;
        let first: { set: PourSetName; blob: Promise<Blob> } | undefined;
        if (!pending) {
          // nothing prefetched yet: the first frame (the ice behind the lens)
          // downloads alongside the painter's code, not after it
          const set = pourSetFor(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
          const blob = fetch(pourFrameUrl(pourFrames.sets[set].dir, 0), { priority: "high" }).then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.blob();
          });
          blob.catch(() => undefined); // the painter retries it on its own
          first = { set, blob };
        }
        void ensurePlayer(first).then((p) => p?.load());
      };

      // Earlier, but never before the intro is over and the goat's GLB is in
      // (or will never come): in idle time, the coarse frames at low priority.
      // Nothing of the pour is requested before that, so the intro, the
      // poster (LCP) and the goat keep the whole connection.
      const maybePrefetch = () => {
        if (prefetchAsked || requested || !introOver) return;
        const { status } = stage.getSnapshot();
        if (status !== "ready" && status !== "live" && status !== "fallback") return;
        prefetchAsked = true;
        const go = () => {
          if (!disposed && !requested) void ensurePlayer().then((p) => p?.prefetch());
        };
        const w = window as IdleWindow;
        if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 3000 });
        else window.setTimeout(go, 200);
      };
      const unsubscribe = stage.subscribe(maybePrefetch);
      introGate.current = (done) => {
        introOver = done;
        maybePrefetch();
      };
      const hero = document.getElementById("hero");
      ScrollTrigger.create({
        trigger: hero ?? section,
        start: hero ? "top top" : "top bottom",
        end: hero ? "bottom bottom" : "bottom top",
        onUpdate: (self) => {
          if (self.progress >= 0.5) load();
        },
        onRefresh: (self) => {
          if (self.progress >= 0.5) load();
        },
        onLeave: load,
      });

      // draw only while the section is on screen: one callback on GSAP's ticker
      // the painter reads the timeline's own value each frame: ScrollTrigger's
      // refresh (a resize, a turned phone) re-renders the timeline silently,
      // without onUpdate, and a pushed value would be left stale
      const tick = (time: number) => {
        if (!player) return;
        player.setScroll(view.s);
        player.tick(time);
      };
      let ticking = false;
      const io = new IntersectionObserver(([entry]) => {
        onScreen = entry.isIntersecting;
        player?.setOnScreen(onScreen);
        // the scene went by: report how it was drawn (never per frame: it writes to the DOM)
        const stats = player?.stats();
        if (!onScreen && stats) onStats(stats);
        if (onScreen === ticking) return;
        ticking = onScreen;
        if (ticking) gsap.ticker.add(tick);
        else gsap.ticker.remove(tick);
      });
      io.observe(section);
      // re-measure on real resizes only (the stage is 100lvh: the URL bar never resizes it)
      const ro = new ResizeObserver(() => player?.resize());
      ro.observe(canvas);

      /** raw scroll (not the scrub's smoothed one): is the stage stuck to the top right now? */
      const onRaw = (progress: number) => {
        scrollState.pour = progress;
        stuck = progress > 0 && progress < 1;
        player?.setStuck(stuck);
        // for the report: when the visitor first reached the dive
        if (stuck && !canvas.dataset.diveAt) canvas.dataset.diveAt = String(Math.round(performance.now()));
      };

      // ONE scrubbed timeline, in svh of scroll (pour-plan.ts): it moves the
      // words, the scrim, the drops and the payoff, and its smoothed position
      // (view.s) is what the painter draws, so footage and words never drift apart
      let beat: PourBeatId | null = null;
      let last = 0;
      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: {
          trigger: section,
          start: "top top",
          end: "bottom bottom",
          scrub: scrub.scene,
          // the raw progress, for anyone else (cafe-motion §1) and for the painter's "covered"
          onUpdate: (self) => onRaw(self.progress),
          onRefresh: (self) => onRaw(self.progress),
        },
        onUpdate: () => {
          // a cue per beat, scrolling forward (a no-op until sound exists)
          const now = view.s < pourPlan.beats.ice.from ? null : beatAt(view.s);
          if (now !== beat) {
            if (now && view.s > last) cueSound(`pour-${now}`);
            beat = now;
          }
          last = view.s;
        },
      });
      tl.to(view, { s: POUR_RUN, duration: POUR_RUN }, 0);

      const q = gsap.utils.selector(section);
      tl.fromTo(q(".pour-grain"), { opacity: 0 }, { opacity: 1, duration: 40 }, 0).to(
        q(".pour-grain"),
        { opacity: 0, duration: 40 },
        pourPlan.wipes[2].from,
      );
      // the scrim is there for the words; it eases off while a wave covers the screen
      // (the words are changing then), so the milk reads as milk and the espresso as espresso
      const scrim = q(".pour-scrim");
      tl.fromTo(scrim, { opacity: 0 }, { opacity: 1, duration: 30 }, 18);
      for (const wipe of pourPlan.wipes.slice(0, 2)) {
        tl.to(scrim, { opacity: 0, duration: 14, ease: "power1.inOut" }, wipe.from + 4).to(
          scrim,
          { opacity: 1, duration: 20, ease: "power1.inOut" },
          wipe.to - 14,
        );
      }
      tl.to(scrim, { opacity: 0, duration: 30 }, pourPlan.wipes[2].from - 2);
      // the drops belong to the cold glass: milk onward, drifting up a little as you scroll
      tl.fromTo(q(".pour-drops"), { opacity: 0 }, { opacity: 1, duration: 40 }, 180)
        .to(q(".pour-drops"), { opacity: 0, duration: 24 }, pourPlan.wipes[2].from - 6)
        .fromTo(q(".pour-drops"), { yPercent: 0 }, { yPercent: -7, duration: pourPlan.wipes[2].from }, 0);

      for (const step of pourSteps) {
        const [a, b, c, d] = pourPlan.words[step.id];
        const word = q(`[data-step="${step.id}"] .pour-word`);
        const line = q(`[data-step="${step.id}"] .pour-line`);
        tl.fromTo(word, { yPercent: 112 }, { yPercent: 0, duration: b - a, ease: "power3.out" }, a)
          .to(word, { yPercent: -112, duration: d - c, ease: "power2.in" }, c)
          .fromTo(line, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: (b - a) * 0.8, ease: "power2.out" }, a + 8)
          .to(line, { opacity: 0, duration: (d - c) * 0.6 }, c);
      }

      // the payoff lands on the page's own cream
      const { from: p0 } = pourPlan.payoff;
      tl.fromTo(
        q(".pour-payoff-media"),
        { yPercent: 26, scale: 0.94, opacity: 0 },
        { yPercent: 0, scale: 1, opacity: 1, duration: 40, ease: "power3.out" },
        p0,
      )
        .fromTo(
          q(".pour-payoff-name, .pour-payoff-price"),
          { y: 22, opacity: 0 },
          { y: 0, opacity: 1, duration: 26, stagger: 7, ease: "power3.out" },
          p0 + 18,
        )
        .fromTo(q(".pour-payoff-category"), { opacity: 0 }, { opacity: 1, duration: 20 }, p0 + 30)
        .fromTo(
          q(".pour-payoff-arrow"),
          { opacity: 0, scale: 0.7, rotate: -10 },
          { opacity: 1, scale: 1, rotate: 0, duration: 24, ease: "back.out(1.6)" },
          p0 + 36,
        );
      tl.set({}, {}, POUR_RUN);

      return () => {
        disposed = true;
        unsubscribe();
        introGate.current = null;
        io.disconnect();
        ro.disconnect();
        gsap.ticker.remove(tick);
        player?.dispose();
        player = null;
        scrollState.pour = 0;
      };
    },
    { scope: sectionRef },
  );

  // the intro is over (its overlay has left): the prefetch may begin once the goat is in
  useEffect(() => introGate.current?.(introDone), [introDone]);

  return (
    <section
      ref={sectionRef}
      id="pour"
      aria-labelledby="pour-heading"
      className="pour"
      style={{ "--pour-run": POUR_RUN, "--pour-overlap": POUR_OVERLAP } as CSSProperties}
    >
      <div className="pour-stage">
        {/* the footage is atmosphere (stock, never the café's own): the words carry the meaning */}
        <canvas ref={canvasRef} className="pour-canvas" aria-hidden="true" />
        <div className="pour-grain" aria-hidden="true" />
        <div className="pour-drops" aria-hidden="true">
          {DROPS.map((drop, i) => (
            <span
              key={i}
              className="pour-drop"
              style={
                {
                  "--x": `${drop.x}%`,
                  "--y": `${drop.y}%`,
                  "--size": `${drop.size}px`,
                  "--fall": `${drop.fall}px`,
                  "--time": `${drop.time}s`,
                  "--delay": `${drop.delay}s`,
                } as CSSProperties
              }
            />
          ))}
        </div>
        <div className="pour-scrim" aria-hidden="true" />

        <h2 id="pour-heading" className="sr-only">
          the pour
        </h2>
        <ol className="pour-steps">
          {pourSteps.map((step) => (
            <li key={step.id} className="pour-step" data-step={step.id}>
              <span className="pour-word-mask">
                <span className="pour-word">{step.word}</span>
              </span>
              <span className="pour-line">{step.line}</span>
            </li>
          ))}
        </ol>

        <PourPayoff armed={armed} />
      </div>
    </section>
  );
}

const payoffPhoto = productImages["iced-spanish-latte"][0];

/**
 * The real drink: its photo (≤ 240 CSS px), its menu category, name and price.
 * `armed`: the scrubbed pour overlaps the hero's last screen, so its payoff
 * sits inside the browser's lazy-load margin from the first frame — the photo
 * is only mounted once the pour starts loading (a same-ratio box holds its place).
 */
function PourPayoff({ armed = true }: { armed?: boolean }) {
  return (
    <div className="pour-payoff">
      <div className="pour-payoff-media">
        {armed ? (
          <ProductImage
            slug="iced-spanish-latte"
            name={drink.name}
            sizes="(min-width: 48rem) 240px, 210px"
            className="pour-payoff-image"
          />
        ) : (
          <div
            className="pour-payoff-image"
            style={{ aspectRatio: `${payoffPhoto.width} / ${payoffPhoto.height}` }}
          />
        )}
        <SquiggleArrow className="pour-payoff-arrow" />
        <p className="pour-payoff-category">
          <span>{drink.category}</span>
        </p>
      </div>
      <h3 className="pour-payoff-name">{drink.name}</h3>
      <p className="pour-payoff-price price">{formatPrice(drink.price)}</p>
    </div>
  );
}

/** reduced motion: the three key stills as stacked frames that crossfade in, then the payoff */
function PourCalm() {
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) (entry.target as HTMLElement).dataset.seen = "";
        }
      },
      { threshold: 0.35 },
    );
    for (const step of list.children) io.observe(step);
    return () => io.disconnect();
  }, []);

  return (
    <section id="pour" aria-labelledby="pour-heading" className="pour-calm">
      <h2 id="pour-heading" className="sr-only">
        the pour
      </h2>
      <ol ref={listRef} className="pour-calm-steps">
        {pourSteps.map((step, i) => {
          const phone = pourFrames.sets.phone.focus[i];
          const desktop = pourFrames.sets.desktop.focus[i];
          return (
            <li
              key={step.id}
              className="pour-calm-step"
              data-step={step.id}
              style={
                {
                  "--focus-phone": `${phone.x * 100}% ${phone.y * 100}%`,
                  "--focus-desktop": `${desktop.x * 100}% ${desktop.y * 100}%`,
                } as CSSProperties
              }
            >
              <picture>
                <source
                  media="(min-aspect-ratio: 9/10)"
                  srcSet={`${pourStills.dir}/${step.id}-desktop.webp`}
                  width={pourStills.desktop.width}
                  height={pourStills.desktop.height}
                />
                <img
                  className="pour-calm-still"
                  src={`${pourStills.dir}/${step.id}-phone.webp`}
                  width={pourStills.phone.width}
                  height={pourStills.phone.height}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              </picture>
              <div className="pour-scrim" aria-hidden="true" />
              <p className="pour-calm-text">
                <span className="pour-word">{step.word}</span>
                <span className="pour-line">{step.line}</span>
              </p>
            </li>
          );
        })}
      </ol>
      <div className="pour-calm-payoff">
        <PourPayoff />
      </div>
    </section>
  );
}
