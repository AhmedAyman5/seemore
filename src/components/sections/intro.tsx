import { useEffect, useRef, useState, type CSSProperties } from "react";

import { SHADES } from "@/components/brand/shades-paths";
import { brandLines } from "@/data/site";
import { bootProgress, useBootProgress } from "@/lib/boot-progress";
import { requestTiltPermission } from "@/lib/device-tilt";
import { gsap, loadGsapPlugin, useGSAP } from "@/lib/gsap";
import { useLenis } from "@/lib/lenis-context";
import { ease, media } from "@/lib/motion-tokens";
import { startSoundIfChosen } from "@/lib/sound";
import { requestStage, revealHero } from "@/lib/stage";
import { GLINT_TRAVEL, INTRO_VIEWBOX, introArtInner } from "./intro-stage";

type SplitTextStatic = typeof import("gsap/SplitText").SplitText;

/** "full": shades draw, wordmark writes, iris. "calm": reduced motion (or the plugins failed) → crossfades */
type Mode = { kind: "full"; SplitText: SplitTextStatic } | { kind: "calm" };

/** "iris": the "see more" tap · "jump": the hidden Esc shortcut straight to the end state */
type ExitHow = "iris" | "jump";

const ART_MARKUP = { __html: introArtInner("intro") };
const CREAM = "#fcf9f2";
/** after the tap, never hold the visitor longer than this for the hero's assets */
const MAX_WAIT_MS = 3000;
/** if the plugin chunks hang, fall back to the calm intro instead of a stuck boot screen */
const PLUGIN_TIMEOUT_MS = 8000;
/** cap on waiting for the display font before the first frame is taken over */
const FONT_TIMEOUT_MS = 3000;

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * 0 · intro — "the lens" (CLAUDE.md §8).
 *
 * A fixed overlay above the page, never a scroll section. Its first frame is
 * the static boot screen from index.html (same markup: intro-stage.ts, same
 * CSS: critical.css); once the GSAP plugins and the display font are in, it
 * removes the boot screen and plays:
 *   a. the GOAT's shades draw in from the bridge (DrawSVG), the glass tints
 *   b. the wordmark writes across the lenses, letter by letter: stroke, then ink
 *   c. "ready to see what others miss?" lights up word by word (SplitText)
 *   d. "see more" appears (thumb zone on phones) — usable at ~1.9 s
 * The tap: iOS motion permission → sound hook → the lenses open like an
 * aperture onto the hero (MorphSVG) → onClose(). The page then unlocks
 * scrolling, refreshes ScrollTrigger and focuses the hero heading (App).
 * There is no visible skip: "see more" is the only way in (and where iOS is asked
 * for motion permission). Esc is a hidden keyboard shortcut straight to the end
 * state. Reduced motion: calm crossfades.
 */
export function Intro({ onClose }: { onClose: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [reduced] = useState(() => window.matchMedia(media.reduced).matches);
  const [mode, setMode] = useState<Mode | null>(null);
  const { progress, ready } = useBootProgress();
  const exitRef = useRef<((how: ExitHow) => void) | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useScrollLock();

  // the app is alive: the watchdog in index.html stands down
  useEffect(() => {
    document.documentElement.setAttribute("data-app", "");
  }, []);

  // SplitText and DrawSVG load as their own chunks (preloaded from index.html); the boot
  // screen covers the wait. MorphSVG is only for the iris, after the tap: it is asked for
  // now, but the intro does not wait for it, and it is not preloaded, so on a slow
  // network its bytes never compete with the main bundle (the tap waits for it instead)
  useEffect(() => {
    let cancelled = false;
    const font = Promise.race([
      document.fonts.load('400 1em "CS Lamont"', brandLines.ready).catch(() => undefined),
      delay(FONT_TIMEOUT_MS),
    ]);
    const plugins = reduced
      ? Promise.resolve(null)
      : Promise.race([
          Promise.all([loadGsapPlugin("SplitText"), loadGsapPlugin("DrawSVGPlugin")]).then(([SplitText]) => SplitText),
          delay(PLUGIN_TIMEOUT_MS).then(() => Promise.reject(new Error("GSAP plugins timed out"))),
        ]);
    if (!reduced) loadGsapPlugin("MorphSVGPlugin").catch(() => undefined);
    Promise.all([plugins, font]).then(
      ([SplitText]) => {
        if (!cancelled) setMode(SplitText ? { kind: "full", SplitText } : { kind: "calm" });
      },
      () => {
        if (!cancelled) setMode({ kind: "calm" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [reduced]);

  useGSAP(
    (_context, contextSafe) => {
      const root = rootRef.current;
      if (!mode || !root || !contextSafe) return;

      const intro = mode.kind === "full" ? playFull(root, mode.SplitText) : playCalm(root);
      // a boot-screen glint caught mid-sweep finishes on the React art
      if (mode.kind === "full") continueBootGlint(root);
      // React's first frame now matches the boot screen exactly: hand over
      takeOverBootScreen(root);
      // the intro has started: the 3D stage may load now, as its own chunk (CLAUDE.md §10)
      requestStage();

      const idle = mode.kind === "full" ? gsap.timeline({ delay: 7, repeat: -1, repeatDelay: 6 }).add(glint(root)) : null;
      const stopFollowing = mode.kind === "full" ? followPointer(root) : () => {};

      // "waiting": "see more" was tapped and the hero's first frame (fonts +
      // poster) is still coming; Esc still wins during that wait
      let phase: "open" | "waiting" | "leaving" = "open";
      const exit = contextSafe((how: ExitHow) => {
        if (phase === "leaving" || (how === "iris" && phase === "waiting")) return;
        idle?.kill();
        const finish = () => onCloseRef.current();

        if (how === "jump") {
          phase = "leaving";
          intro.kill();
          revealHero();
          releaseGutter(0, 0.25);
          gsap.to(root, { autoAlpha: 0, duration: 0.25, ease: "power1.out", onComplete: finish });
          return;
        }

        // the hero's first frame must be in (fonts + poster — never the 3D, which
        // crossfades in over the poster later): no fake wait, never more than 3 s
        phase = "waiting";
        root.querySelector(".intro-see-more")?.setAttribute("aria-busy", "true");
        const open = contextSafe((canIris: boolean) => {
          if (phase !== "waiting" || !root.isConnected) return;
          phase = "leaving";
          intro.kill();
          // the hero is about to be seen: its poster shows, the 3D starts drawing
          revealHero();
          if (mode.kind === "full" && canIris) {
            openIris(root).eventCallback("onComplete", finish);
            return;
          }
          releaseGutter(0, 0.6);
          gsap.to(root, { autoAlpha: 0, duration: 0.6, ease: "power1.inOut", onComplete: finish });
        });
        // the iris needs MorphSVG (asked for when the intro mounted, usually long in);
        // if it is not there within the same cap, the intro fades out instead
        const heroReady = Promise.race([bootProgress.whenReady(), delay(MAX_WAIT_MS)]);
        const irisReady =
          mode.kind === "full"
            ? Promise.race([
                loadGsapPlugin("MorphSVGPlugin").then(
                  () => true,
                  () => false,
                ),
                delay(MAX_WAIT_MS).then(() => false),
              ])
            : Promise.resolve(false);
        Promise.all([heroReady, irisReady]).then(([, canIris]) => open(canIris));
      });
      exitRef.current = exit;

      // Esc is not a user activation, so it cannot ask iOS for motion permission
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        exit("jump");
      };
      window.addEventListener("keydown", onKeyDown);

      return () => {
        window.removeEventListener("keydown", onKeyDown);
        stopFollowing();
        exitRef.current = null;
      };
    },
    { scope: rootRef, dependencies: [mode] },
  );

  /** a · iOS permission and the sound hook, synchronously inside the gesture; then b · the exit */
  const leaveFromGesture = (how: ExitHow) => {
    requestTiltPermission();
    startSoundIfChosen();
    exitRef.current?.(how);
  };

  return (
    <div
      ref={rootRef}
      className="intro"
      role="dialog"
      aria-modal="true"
      aria-labelledby="intro-art"
      aria-describedby="intro-line"
      tabIndex={-1}
    >
      <IrisShutter />
      <div className="intro-main">
        <svg
          id="intro-art"
          className="intro-art"
          viewBox={INTRO_VIEWBOX}
          role="img"
          aria-label="seemore"
          focusable="false"
          dangerouslySetInnerHTML={ART_MARKUP}
        />
        <p id="intro-line" className="intro-line">
          {brandLines.ready}
        </p>
      </div>
      <div className="intro-cta">
        <button
          type="button"
          className="intro-see-more"
          data-ready={ready}
          style={{ "--intro-progress": progress } as CSSProperties}
          onClick={() => leaveFromGesture("iris")}
        >
          {/* real loading progress: the pill's outline draws as the hero's assets arrive */}
          <svg className="intro-see-more-ring" aria-hidden="true" focusable="false">
            <rect width="100%" height="100%" ry="50%" pathLength={1} />
          </svg>
          <span className="intro-see-more-label">see more</span>
        </button>
      </div>
    </div>
  );
}

/** native lock comes from index.html (html.intro-lock); Lenis gestures are locked here */
function useScrollLock() {
  const lenis = useLenis();

  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("intro-lock");
    return () => html.classList.remove("intro-lock");
  }, []);

  useEffect(() => {
    if (!lenis) return;
    lenis.lock();
    return () => lenis.unlock();
  }, [lenis]);
}

/**
 * The aperture: a full-screen navy wall with lens-shaped holes. Hidden until
 * the tap; then it takes over from the art (pixel-identical lenses), the glass
 * clears and the holes open past the screen edges. Mapped to the art's
 * coordinates at tap time (openIris).
 */
function IrisShutter() {
  return (
    <svg className="intro-shutter" aria-hidden="true" focusable="false">
      <defs>
        {/* the wall overruns the screen on every side: its edge is the overlay's clean
            overflow clip, never an anti-aliased mask border (that left a hairline) */}
        <mask id="intro-iris" maskUnits="userSpaceOnUse" x="-50%" y="-50%" width="200%" height="200%">
          <rect x="-50%" y="-50%" width="200%" height="200%" fill="#fff" />
          <g className="iris-lenses">
            <path className="iris-left" d={SHADES.lensLeft} fill="#000" />
            <path className="iris-right" d={SHADES.lensRight} fill="#000" />
          </g>
        </mask>
      </defs>
      <rect className="iris-wall" x="-50%" y="-50%" width="200%" height="200%" mask="url(#intro-iris)" />
      <g className="iris-lenses">
        <path className="iris-glass iris-left" d={SHADES.lensLeft} />
        <path className="iris-glass iris-right" d={SHADES.lensRight} />
        <path className="iris-frame iris-left" d={SHADES.lensLeft} vectorEffect="non-scaling-stroke" />
        <path className="iris-frame iris-right" d={SHADES.lensRight} vectorEffect="non-scaling-stroke" />
        <path className="iris-frame iris-bridge" d={SHADES.bridgeLeft} vectorEffect="non-scaling-stroke" />
        <path className="iris-frame iris-bridge" d={SHADES.bridgeRight} vectorEffect="non-scaling-stroke" />
        <path className="iris-frame iris-temple" d={SHADES.templeLeft} vectorEffect="non-scaling-stroke" />
        <path className="iris-frame iris-temple" d={SHADES.templeRight} vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}

/** remove the static boot screen; React's identical first frame is already underneath */
function takeOverBootScreen(root: HTMLElement) {
  document.getElementById("boot")?.remove();
  const html = document.documentElement;
  // in case the watchdog had already fallen back to the static page
  html.classList.remove("no-js");
  html.classList.add("js", "intro-lock");
  window.scrollTo(0, 0);
  root.focus({ preventScroll: true });
}

/**
 * The dialog holds focus from its first frame; "see more" can take it only
 * once it is visible. Then focus moves onto it (keyboard: Enter opens; screen
 * readers announce the button) — unless the visitor has already moved focus.
 * No forced focus ring: pointer visitors see the pill as designed.
 */
function focusSeeMore(root: HTMLElement) {
  const pill = root.querySelector<HTMLButtonElement>(".intro-see-more");
  const current = document.activeElement;
  if (!pill || (current && current !== root && current !== document.body)) return;
  pill.focus({ preventScroll: true, focusVisible: false });
}

/** seconds the boot screen's CSS glint takes to cross (critical.css: @keyframes boot-glint) */
const BOOT_GLINT_SWEEP_S = 0.9;

/**
 * The boot screen's CSS glint (critical.css) runs while the app loads. If the
 * takeover lands mid-sweep, the React glint picks up at the same spot and
 * finishes the crossing, so the band never blinks out. Call before the boot
 * screen is removed.
 */
function continueBootGlint(root: HTMLElement) {
  const band = document.querySelector<SVGElement>("#boot .shades-glint");
  const animation = band?.getAnimations()[0];
  if (!band || !animation?.effect) return;
  const { progress, duration } = animation.effect.getComputedTiming();
  if (progress == null || typeof duration !== "number" || duration <= 0) return;
  const left = BOOT_GLINT_SWEEP_S - progress * (duration / 1000);
  if (left <= 0.02) return; // parked past the art: nothing on screen to carry over
  const x = new DOMMatrixReadOnly(getComputedStyle(band).transform).e;
  gsap.fromTo(root.querySelector(".shades-glint"), { x }, { x: GLINT_TRAVEL, duration: left, ease: "power2.out", lazy: false });
}

function playFull(root: HTMLElement, SplitText: SplitTextStatic): gsap.core.Timeline {
  const q = gsap.utils.selector(root);
  const letters = q(".wordmark-letter");
  // words only (never chars), as inline spans; reverted by the useGSAP context.
  // aria "none": the default puts an aria-label on the <p> (naming is prohibited
  // on paragraphs, so readers may drop it) and hides every word — the line would
  // go silent. Plain word spans read exactly like the original text.
  const split = SplitText.create(q(".intro-line"), {
    type: "words",
    tag: "span",
    wordsClass: "intro-word",
    aria: "none",
  });

  const bridge = q(".shades-bridge");
  const lenses = q(".shades-lens");
  const temples = q(".shades-temple");

  // undrawn — and each stroke stays hidden until its own draw starts, because
  // round caps render a dot at zero length (the first frame must stay identical).
  // They come back with "inherit", never "visible": an explicit "visible" would
  // beat the parent's "hidden" when the iris swaps the art for the shutter
  gsap.set([...bridge, ...lenses, ...temples], { drawSVG: 0, visibility: "hidden" });
  gsap.set(letters, { drawSVG: 0 });

  return (
    gsap
      .timeline({ defaults: { ease: ease.scene } })
      .set(q(".intro-art .shades"), { visibility: "visible" }, 0.001)
      // a · the lenses draw in, out from the bridge
      .set(bridge, { visibility: "inherit" }, 0.001)
      .to(bridge, { drawSVG: "100%", duration: 0.3, ease: "power1.inOut" }, 0.001)
      .set(lenses, { visibility: "inherit" }, 0.2)
      .to(lenses, { drawSVG: "100%", duration: 0.9 }, 0.2)
      .set(temples, { visibility: "inherit" }, 0.95)
      .to(temples, { drawSVG: "100%", duration: 0.25, ease: "power2.out" }, 0.95)
      .to(q(".shades-glass"), { opacity: 1, duration: 0.6, ease: "power1.out" }, 0.55)
      .to(q(".shades-glare"), { opacity: 1, duration: 0.5, ease: "power1.out" }, 1.05)
      // b · the wordmark writes itself: each letter's outline draws, then it fills with ink
      .set(letters, { strokeOpacity: 1 }, 0.7)
      .to(letters, { drawSVG: "100%", duration: 0.55, stagger: 0.08, ease: "power1.inOut" }, 0.7)
      .to(letters, { fill: CREAM, duration: 0.45, stagger: 0.08, ease: "power1.out" }, 1.0)
      .to(letters, { strokeOpacity: 0, duration: 0.3, stagger: 0.08, ease: "none" }, 1.3)
      // c · the line lights up, word by word
      .to(split.words, { color: CREAM, duration: 0.5, stagger: 0.07, ease: "power2.out" }, 1.4)
      // d · "see more": clickable from the first frame of this tween
      .fromTo(
        q(".intro-see-more"),
        { autoAlpha: 0, y: 18 },
        { autoAlpha: 1, y: 0, duration: 0.55, ease: ease.ui },
        1.9,
      )
      .call(focusSeeMore, [root], 1.91)
      // the show-off moment: light runs across the shades, "ting"
      .add(glint(root), 2.05)
  );
}

function playCalm(root: HTMLElement): gsap.core.Timeline {
  const q = gsap.utils.selector(root);
  gsap.set(q(".shades-glass, .shades-glare"), { opacity: 1 });
  return gsap
    .timeline({ defaults: { duration: 0.9, ease: "power1.inOut" } })
    .fromTo(q(".intro-art .shades"), { autoAlpha: 0 }, { autoAlpha: 1 }, 0)
    .to(q(".wordmark-letter"), { fill: CREAM }, 0)
    .to(q(".intro-line"), { color: CREAM }, 0.1)
    .to(q(".intro-see-more"), { autoAlpha: 1, duration: 0.6 }, 0.4)
    .call(focusSeeMore, [root], 0.41);
}

/** a band of light slides across the lenses, then a small sparkle on the right lens's corner */
function glint(root: HTMLElement): gsap.core.Timeline {
  const q = gsap.utils.selector(root);
  const sparkle = q(".shades-sparkle");
  return gsap
    .timeline()
    .fromTo(q(".shades-glint"), { x: 0 }, { x: GLINT_TRAVEL, duration: 0.9, ease: "power2.inOut" }, 0)
    .fromTo(
      sparkle,
      { scale: 0, rotation: -90, opacity: 1, svgOrigin: "0 0" },
      { scale: 1, rotation: 0, duration: 0.35, ease: "back.out(2)" },
      0.6,
    )
    .to(sparkle, { scale: 0, rotation: 45, duration: 0.3, ease: "power2.in" }, 1.05);
}

/** the reflections drift against the pointer (or a dragging finger) — glass, not a sticker */
function followPointer(root: HTMLElement): () => void {
  const glare = root.querySelector(".shades-glare");
  if (!glare) return () => {};
  const xTo = gsap.quickTo(glare, "x", { duration: 0.8, ease: "power3" });
  const yTo = gsap.quickTo(glare, "y", { duration: 0.8, ease: "power3" });
  const onMove = (event: PointerEvent) => {
    xTo((0.5 - event.clientX / window.innerWidth) * 14);
    yTo((0.5 - event.clientY / window.innerHeight) * 8);
  };
  root.addEventListener("pointermove", onMove);
  return () => root.removeEventListener("pointermove", onMove);
}

/**
 * The reserved scrollbar gutter (desktop scrollbars) sits outside every fixed
 * element and shows the root's navy while the intro is up. As the overlay
 * clears, it turns into the page's own background, so no navy strip is left
 * standing at the edge. Reverted with the intro's GSAP context.
 */
function releaseGutter(at: number, duration: number) {
  const page = getComputedStyle(document.body).backgroundColor;
  return gsap.to(document.documentElement, { backgroundColor: page, duration, delay: at, ease: "none" });
}

/** b · the lenses open like an aperture onto the hero */
function openIris(root: HTMLElement): gsap.core.Timeline {
  const q = gsap.utils.selector(root);
  const art = root.querySelector<SVGSVGElement>(".intro-art");
  const shutter = root.querySelector<SVGSVGElement>(".intro-shutter");
  const artToScreen = art?.getScreenCTM();
  const shutterToScreen = shutter?.getScreenCTM();
  if (!shutter || !artToScreen || !shutterToScreen) {
    return gsap.timeline().to(root, { autoAlpha: 0, duration: 0.6, ease: "power1.inOut" });
  }

  // art units → shutter pixels, so the shutter's lenses sit exactly on the art's
  const m = shutterToScreen.inverse().multiply(artToScreen);
  for (const group of q(".iris-lenses")) {
    group.setAttribute("transform", `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);
  }
  const unit = Math.hypot(m.a, m.b);
  // the frames match the art's stroke on screen, then stay that thin as the holes grow
  gsap.set(q(".iris-frame"), { strokeWidth: SHADES.frameWidth * unit });

  const width = root.clientWidth;
  const height = root.clientHeight;
  /** scale at which a lens's circle reaches the farthest corner of the screen */
  const coverScale = ([cx, cy]: readonly [number, number]) => {
    const x = m.a * cx + m.c * cy + m.e;
    const y = m.b * cx + m.d * cy + m.f;
    const far = Math.max(
      Math.hypot(x, y),
      Math.hypot(width - x, y),
      Math.hypot(x, height - y),
      Math.hypot(width - x, height - y),
    );
    return (far / (SHADES.circleRadius * unit)) * 1.06;
  };
  const [lx, ly] = SHADES.lensCenterLeft;
  const [rx, ry] = SHADES.lensCenterRight;

  return (
    gsap
      .timeline()
      // everything but the shades lets go; the frames close up around the "m"
      .to(
        q(".wordmark-letters, .intro-line, .intro-cta, .shades-glare, .shades-glint, .shades-sparkle, .shades-knock"),
        { autoAlpha: 0, duration: 0.3, ease: "power1.out" },
        0,
      )
      // swap: the shutter now draws the shades and is the navy wall
      .set(shutter, { visibility: "visible" }, 0.3)
      .set(q(".intro-art .shades"), { visibility: "hidden" }, 0.3)
      .set(root, { backgroundColor: "transparent" }, 0.3)
      // the glass clears: the hero shows through both lenses
      .to(q(".iris-glass"), { opacity: 0, duration: 0.35, ease: "power1.inOut" }, 0.3)
      .to(q(".iris-bridge, .iris-temple"), { opacity: 0, duration: 0.25, ease: "power1.out" }, 0.4)
      // the aperture: each lens rounds out and opens past the screen
      .to(q(".iris-left"), { morphSVG: SHADES.circleLeft, duration: 0.55, ease: ease.scene }, 0.4)
      .to(q(".iris-right"), { morphSVG: SHADES.circleRight, duration: 0.55, ease: ease.scene }, 0.4)
      .to(
        q(".iris-left"),
        { scale: coverScale(SHADES.lensCenterLeft), svgOrigin: `${lx} ${ly}`, duration: 0.95, ease: "power3.in" },
        0.4,
      )
      .to(
        q(".iris-right"),
        { scale: coverScale(SHADES.lensCenterRight), svgOrigin: `${rx} ${ry}`, duration: 0.95, ease: "power3.in" },
        0.4,
      )
      // the rims let go while the lenses round out, before the two circles overlap
      .to(q(".iris-frame"), { opacity: 0, duration: 0.25, ease: "power1.inOut" }, 0.55)
      .add(releaseGutter(0, 0.25), 1.1)
  );
}
