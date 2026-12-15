import * as THREE from "three";

import rigJson from "./stage-rig.json";

// Typed access to stage-rig.json — the numbers the WebGL stage shares with the
// Blender poster render (scripts/blender/render_hero_poster.py).

export type Vec3 = [number, number, number];

export type Framing = {
  /** box width / height (CSS .hero-goat aspect-ratio) */
  aspect: number;
  /** vertical field of view of the framing box, degrees */
  fov: number;
  target: Vec3;
  azimuth: number;
  elevation: number;
  distance: number;
};

export type LightCard = {
  name: string;
  form: "rect" | "circle" | "ring";
  position: Vec3;
  scale: [number, number];
  color: string;
  intensity: number;
};

export type HeroLayout = "stack" | "split";

export const rig = rigJson as unknown as {
  toneMapping: "neutral";
  exposure: number;
  camera: { near: number; far: number };
  framings: Record<HeroLayout, Framing>;
  environment: { background: string; intensity: number; cards: LightCard[] };
  contactShadow: {
    position: Vec3;
    scale: number;
    far: number;
    blur: number;
    opacity: number;
    color: string;
  };
};

const DEG = Math.PI / 180;

/**
 * target + distance · (−sin az · cos el, sin el, cos az · cos el) — positive
 * azimuth swings the camera from the logo panel (+Z) toward the goat's face (−X).
 * The poster script uses the very same formula.
 */
export function orbitPosition(
  out: THREE.Vector3,
  target: THREE.Vector3,
  azimuthDeg: number,
  elevationDeg: number,
  distance: number,
): THREE.Vector3 {
  const az = azimuthDeg * DEG;
  const el = elevationDeg * DEG;
  return out.set(
    target.x - Math.sin(az) * Math.cos(el) * distance,
    target.y + Math.sin(el) * distance,
    target.z + Math.cos(az) * Math.cos(el) * distance,
  );
}
