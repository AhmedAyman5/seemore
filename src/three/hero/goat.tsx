import { useFrame, useLoader } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

import { ModelLoader } from "../model-loader";
import { look, LOOK_HOLD_MS } from "./look-input";
import { constrainLook, minPitchAt, PITCH_MAX, YAW_MAX, YAW_MIN } from "./look-limits";
import { damp, heroMotion, smooth } from "./motion";

// The GOAT (CLAUDE.md §6, cafe-motion §8): cool, chill, a bit of a show-off.
// Slow, smooth, eased; never frantic. Only the named parts move — head,
// arm_front_right, tail, body — never their *_mesh children (quantization
// gives those their own transforms).
//
// Axes (three.js, from the GLB): the goat faces −X, his cup is on the −X side,
// the logo panel faces +Z. Head limits: look-limits.ts.
// Arm: up to 12° at the shoulder (about −Z); at 30° the cup hits the head.

const DEG = Math.PI / 180;

const ARM_MAX = 12;

/** the head's rest yaw from the GLB extras (build_goat.py: HEAD_REST_YAW) */
const DEFAULT_REST_FACE_YAW = -26;

/** at most one small reaction every 2 s (cafe-motion §8) */
const REACTION_GAP_S = 2;

type Reaction = { kind: "cup" | "tail"; start: number; duration: number };

type Parts = {
  body: THREE.Object3D;
  head: THREE.Object3D;
  arm: THREE.Object3D;
  tail: THREE.Object3D;
  lateral: THREE.Vector3;
};

function findParts(root: THREE.Object3D): Parts {
  const get = (name: string) => {
    const node = root.getObjectByName(name);
    if (!node) throw new Error(`[goat] the model has no "${name}" node`);
    return node;
  };
  const head = get("head");
  const restYaw = (head.userData.rest_face_yaw_deg as number | undefined) ?? DEFAULT_REST_FACE_YAW;
  // the face's lateral axis at rest (Blender: rot_z(rest) · X, converted to Y-up)
  const lateral = new THREE.Vector3(Math.cos(restYaw * DEG), 0, -Math.sin(restYaw * DEG));
  return { body: get("body"), head, arm: get("arm_front_right"), tail: get("tail"), lateral };
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const qYaw = new THREE.Quaternion();
const qPitch = new THREE.Quaternion();
const headWorld = new THREE.Vector3();

export type GoatProps = {
  url: string;
  /** 0 → 1 bytes of the model (for the intro's loading ring) */
  onProgress?: (fraction: number) => void;
};

export function Goat({ url, onProgress }: GoatProps) {
  // takes the bytes prepare.ts already started downloading (one download, no waterfall)
  const gltf = useLoader(
    ModelLoader,
    url,
    undefined,
    (event) => {
      if (event.total > 0) onProgress?.(event.loaded / event.total);
    },
  );
  const parts = useMemo(() => findParts(gltf.scene), [gltf.scene]);

  const state = useRef({
    time: 0,
    yaw: 0,
    pitch: 0,
    reaction: null as Reaction | null,
    lastReaction: -REACTION_GAP_S,
    nextReaction: 3.5,
    alternate: 0,
  });

  useFrame(({ camera, invalidate }, rawDelta) => {
    const s = state.current;
    const dt = Math.min(rawDelta, 1 / 20); // a long pause must not fling him
    s.time += dt;
    const calm = heroMotion.calm;
    const p = heroMotion.progress;

    // ---- where to look --------------------------------------------------
    const now = performance.now();
    const steering =
      look.source === "pointer" || ((look.source === "drag" || look.source === "tilt") && now - look.at < LOOK_HOLD_MS);
    const range = calm ? 0.6 : 1; // reduced motion: same idea, smaller and slower
    let yawT = steering ? (look.x >= 0 ? look.x * YAW_MAX : -look.x * YAW_MIN) * range : 0;
    let pitchT = steering ? look.y * PITCH_MAX * range : 0;
    // the toast at the end of the hero: he looks at you, chin up
    const toast = smooth(0.55, 0.95, p) * 0.75;
    yawT += (6 - yawT) * toast;
    pitchT += (7 - pitchT) * toast;
    [yawT, pitchT] = constrainLook(yawT, pitchT);

    const lambda = calm ? 1.4 : 2.4;
    s.yaw = damp(s.yaw, yawT, lambda, dt);
    s.pitch = damp(s.pitch, pitchT, lambda, dt);
    // the damped pose obeys the chin rule too (yaw can lead pitch) — continuous, never a snap
    s.pitch = Math.max(s.pitch, minPitchAt(s.yaw));

    // reduced motion renders on demand: keep drawing only while the head is still easing
    if (calm && heroMotion.active && (Math.abs(s.yaw - yawT) > 0.05 || Math.abs(s.pitch - pitchT) > 0.05)) {
      invalidate();
    }

    qYaw.setFromAxisAngle(Y_AXIS, s.yaw * DEG);
    qPitch.setFromAxisAngle(parts.lateral, -s.pitch * DEG);
    parts.head.quaternion.copy(qYaw).multiply(qPitch);

    // ---- idle: breathing + one small reaction at a time ------------------------
    let breath = 0;
    let swayZ = 0;
    let swayX = 0;
    let flick = 0;
    if (!calm) {
      breath = 0.5 - 0.5 * Math.cos((s.time / 3.2) * Math.PI * 2); // 0 → 1 → 0 every 3.2 s
      if (!s.reaction && s.time >= s.nextReaction && s.time - s.lastReaction >= REACTION_GAP_S) {
        const kind: Reaction["kind"] = s.alternate++ % 3 === 2 ? "tail" : "cup";
        s.reaction = { kind, start: s.time, duration: kind === "cup" ? 2.2 : 1.1 };
        s.lastReaction = s.time;
      }
      if (s.reaction) {
        const u = (s.time - s.reaction.start) / s.reaction.duration;
        if (u >= 1) {
          s.reaction = null;
          s.nextReaction = s.time + REACTION_GAP_S + 3 + Math.random() * 5;
        } else if (s.reaction.kind === "cup") {
          // a slow swirl of the cup, like swirling coffee: a little lift and a roll
          const bump = Math.sin(Math.PI * u) ** 2;
          swayZ = 2.5 * bump;
          swayX = 2.2 * Math.sin(Math.PI * 2 * u) * Math.sin(Math.PI * u);
        } else {
          // two easy swishes, from rest to rest
          flick = 16 * Math.sin(Math.PI * 4 * u) * Math.sin(Math.PI * u);
        }
      }
    }
    parts.body.scale.setScalar(1 + 0.006 * breath);

    // ---- scroll: he raises the cup like a toast (≤ 12° at the shoulder) ---------
    const raise = calm ? 0 : ARM_MAX * smooth(0.12, 0.62, p);
    const armZ = Math.min(ARM_MAX, raise + swayZ * (1 - raise / ARM_MAX));
    parts.arm.rotation.set(swayX * DEG, 0, -armZ * DEG);
    parts.tail.rotation.set(flick * DEG, 0, 0);

    // ---- his head on screen, for the pointer look-at ---------------------------
    const view = heroMotion.viewRect;
    if (view.width > 0) {
      parts.head.getWorldPosition(headWorld).project(camera);
      heroMotion.headScreen.x = view.left + ((headWorld.x + 1) / 2) * view.width;
      heroMotion.headScreen.y = view.top + ((1 - headWorld.y) / 2) * view.height;
      heroMotion.headScreen.valid = true;
    }
  });

  return <primitive object={gltf.scene} />;
}
