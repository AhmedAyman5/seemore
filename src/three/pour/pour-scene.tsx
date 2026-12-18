import { PerspectiveCamera } from "@react-three/drei";
import { addAfterEffect, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import { pourPlan, pourView } from "@/lib/pour-plan";
import { heroCup, stage } from "@/lib/stage";

import { pourLink } from "../pour-link";
import type { QualityLevel } from "../quality";
import {
  cameraAt,
  curtainAt,
  fitDistance,
  glassTurnAt,
  irisAt,
  lightsAt,
  shudderAt,
  span,
  STRIKES,
  sweepAt,
} from "./choreo";
import { updateDrink } from "./drink";
import { GoatCameo } from "./goat-cameo";
import { Glass } from "./glass";
import { Ice } from "./ice";
import { Liquid } from "./liquid";
import { Mask, Overlay } from "./overlay";
import { RefractionPass } from "./refraction";
import { drive, REFRACT_LAYER, shared, targets } from "./shared";
import { Stream } from "./stream";
import { Studio } from "./studio";
import { Words } from "./words";

// 2 · the pour, in real time: an iced spanish latte built in a dark studio.
// Lives in its own drei <View> (stage.tsx, index 2) over the pour's sticky
// stage. Every object's state is a pure function of pourView.s (svh of scroll
// since the stage stuck, smoothed by the GSAP scrub in pour.tsx): no physics,
// no clock — scrolling back un-pours exactly. Choreography: choreo.ts and
// src/lib/pour-plan.ts.
//
// Pipeline per frame (mid/high): the camera moves (−1) → the refraction pass
// draws the studio, the words and the liquid into a half-size buffer (1.5) →
// the View draws the scene (2): the mask, the studio, the words, the liquid,
// the ice and the glass sampling the buffer, the overlay last.

export type PourSceneProps = {
  /** the element the View tracks (the pour's sticky stage) */
  view: HTMLElement;
  level: QualityLevel;
  phone: boolean;
  /** vignette + grain (mid/high, and never with reduced motion) */
  finish: boolean;
  /** the GOAT's GLB (the hero's; already loaded and cached) */
  model: string;
};

/** dev only: `?still` draws without the vignette and grain (scripts/pour-stills-capture.js) */
const STILL_MODE = import.meta.env.DEV && new URLSearchParams(window.location.search).has("still");

const sweep = { az: 0, k: 0 };
const shake = { x: 0, y: 0 };
/** three sets this on a program once checked (with debug.checkShaderErrors, the default); not in its types */
type Diagnosed = THREE.WebGLProgram & { diagnostics?: { runnable: boolean } };

const camPos = new THREE.Vector3();
const camTarget = new THREE.Vector3();
const drawingBuffer = new THREE.Vector2();

export default function PourScene({ view, level, phone, finish, model }: PourSceneProps) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const cameraRef = useRef<THREE.PerspectiveCamera>(null);
  const turnRef = useRef<THREE.Group>(null);
  const goatRef = useRef<THREE.Object3D | null>(null);
  const onGoat = useCallback((root: THREE.Object3D | null) => {
    goatRef.current = root;
  }, []);

  const refraction = level >= 2;
  const words3d = level >= 2;
  const atlasWidth = useMemo(() => (Math.min(window.innerWidth, 1600) * Math.min(2, window.devicePixelRatio) > 1100 ? 2048 : 1024), []);

  /** the pour draws this frame */
  const live = useRef(false);

  useEffect(() => {
    // dev only: the live numbers, for QA from the console or Playwright
    if (import.meta.env.DEV) (window as unknown as { __pour: unknown }).__pour = { drive, shared, pourView, heroCup, pourLink, gl, scene };
    return () => {
      pourLink.coversHero = false;
    };
  }, [gl, scene]);

  // ---- per frame: camera, lights, iris, curtain (before anything draws)
  useFrame((state) => {
    const camera = cameraRef.current;
    if (!camera) return;
    const s = pourView.s;
    const curtain = curtainAt(s);
    const on = pourView.onScreen && s > 0.05 && curtain < 1;
    live.current = on;
    state.scene.visible = on;
    pourLink.coversHero = on && irisAt(s) >= 1;
    if (!on) return;

    // the View's box on screen (the sticky stage, 100lvh)
    const r = view.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const aspect = r.width / r.height;

    // ---- camera: orbit about the target, framed so the fit box stays on screen
    const pose = cameraAt(s);
    const dist = fitDistance(pose.fitW, pose.fitH, pose.fov, aspect);
    const az = THREE.MathUtils.degToRad(pose.az);
    const el = THREE.MathUtils.degToRad(pose.el);
    shudderAt(s, STRIKES, shake);
    camTarget.set(pose.tx, pose.ty + shake.y, pose.tz);
    camPos.set(
      pose.tx + Math.sin(az) * Math.cos(el) * dist + shake.x,
      pose.ty + Math.sin(el) * dist + shake.y,
      pose.tz + Math.cos(az) * Math.cos(el) * dist,
    );
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    camera.fov = pose.fov;
    camera.aspect = aspect;
    camera.near = 0.05;
    camera.far = 60;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    drive.uViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    // ---- the studio's lights
    const lights = lightsAt(s);
    shared.uLights.value.set(lights.key, lights.rim, lights.top, lights.ambient);
    sweepAt(s, sweep);
    shared.uSweep.value.set(sweep.az, sweep.k, 0.09, 0);
    drive.uGlow.value = lights.glow;
    drive.uS.value = s;
    if (turnRef.current) turnRef.current.rotation.y = glassTurnAt(s);
    // the drink: its surface, the ice it carries, where the streams land
    updateDrink(s);

    // ---- the lens: from the goat's cup to the whole screen (drawing-buffer px)
    gl.getDrawingBufferSize(drawingBuffer);
    const dpr = gl.getPixelRatio();
    // (the canvas is fixed at the top of the screen; R3F's size.top is not a screen position)
    const canvas = gl.domElement.getBoundingClientRect();
    const iris = irisAt(s);
    const cx = (heroCup.valid ? heroCup.x : r.left + r.width / 2) - canvas.left;
    const cy = (heroCup.valid ? heroCup.y : r.top + r.height / 2) - canvas.top;
    const r0 = heroCup.valid ? heroCup.radius * 0.92 : 40;
    const far = Math.hypot(Math.max(cx, canvas.width - cx), Math.max(cy, canvas.height - cy)) + 4;
    const radius = iris >= 1 ? 1e5 : r0 + (far - r0) * iris;
    drive.uIris.value.set(cx * dpr, drawingBuffer.y - cy * dpr, radius * dpr);

    // ---- the finish and the curtain
    const finishK = finish && !STILL_MODE ? span(s, 8, 40) * (1 - span(s, pourPlan.curtain.from - 20, pourPlan.curtain.from + 10)) : 0;
    const fin = drive.uFinish.value;
    fin.set(0.5 * finishK, 0.045 * finishK, (fin.z + 0.37) % 1, dpr);
    drive.uCurtain.value.set(curtain, s);
  }, -1);

  // ---- precompile in idle time: every program, for the screen and for the buffer
  useEffect(() => {
    const camera = cameraRef.current;
    if (!camera) return;
    let cancelled = false;
    let removeAfter: (() => void) | null = null;
    const run = async () => {
      const t0 = performance.now();
      const known = new Set(gl.info.programs ?? []);
      try {
        const target = targets.refraction;
        if (target) {
          // everything the refraction buffer draws (studio, words, liquid, streams, crowns) also needs
          // its render-target variant (no tone mapping, linear output): compiled with the target bound
          const refracting: THREE.Object3D[] = [];
          scene.traverse((o) => {
            if ((o as THREE.Mesh).isMesh && o.layers.isEnabled(REFRACT_LAYER)) refracting.push(o);
          });
          const previous = gl.getRenderTarget();
          gl.setRenderTarget(target);
          const compiling = Promise.all(refracting.map((o) => gl.compileAsync(o, camera, scene)));
          gl.setRenderTarget(previous);
          await compiling;
        }
        // the cameo is hidden until the finish: show it for the compile (programs are collected synchronously)
        const goat = goatRef.current;
        const goatVisible = goat?.visible ?? false;
        if (goat) goat.visible = true;
        const all = gl.compileAsync(scene, camera);
        if (goat) goat.visible = goatVisible;
        await all;
        // three checks a program the first time it draws (info logs, link status: calls that wait on
        // the driver): run that now, one program at a time in idle time, not in the first frames of the
        // scroll — and a program that cannot run (a GPU that rejects a shader) sends the pour to its stills
        let broken = false;
        for (const program of [...(gl.info.programs ?? [])]) {
          if (known.has(program)) continue;
          program.getUniforms();
          if ((program as Diagnosed).diagnostics?.runnable === false) broken = true;
          await new Promise((resolve) => setTimeout(resolve, 0));
          if (cancelled) return;
        }
        if (broken) {
          stage.setPour("failed");
          return;
        }
      } catch (error) {
        console.warn("[pour] precompile:", error);
      }
      if (cancelled) return;
      const ms = Math.round(performance.now() - t0);
      const box = gl.domElement.parentElement?.parentElement;
      if (box) box.dataset.pourCompileMs = String(ms);
      // live after the next frame the loop draws (the scene may still be hidden: nothing is lost)
      let done = false;
      removeAfter = addAfterEffect(() => {
        if (done) return;
        done = true;
        stage.setPour("live", words3d);
      });
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const go = () => void run();
    const idle = typeof w.requestIdleCallback === "function";
    const id = idle ? w.requestIdleCallback!(go, { timeout: 1500 }) : window.setTimeout(go, 50);
    return () => {
      cancelled = true;
      removeAfter?.();
      if (idle) window.cancelIdleCallback(id);
      else window.clearTimeout(id);
    };
  }, [gl, scene, words3d]);

  return (
    <>
      <PerspectiveCamera ref={cameraRef} makeDefault manual fov={30} near={0.05} far={60} />
      <RefractionPass enabled={refraction} scale={phone ? 0.5 : 0.6} active={() => live.current} />
      <Mask />
      <group>
        <Studio />
        {words3d ? <Words atlasWidth={atlasWidth} /> : null}
      </group>
      {/* the glass and everything in it turn together */}
      <group ref={turnRef}>
        <Liquid level={level} />
        <Stream kind="milk" />
        <Stream kind="espresso" />
        <Ice refraction={refraction} />
        <Glass refraction={refraction} ca={level >= 3 ? 0.06 : 0} />
      </group>
      <Suspense fallback={null}>
        <GoatCameo url={model} refraction={refraction} onRoot={onGoat} />
      </Suspense>
      <Overlay />
    </>
  );
}
