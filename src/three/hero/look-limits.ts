import { smooth } from "./motion";

// The head's measured limits (rest = rotation 0), in degrees:
//   yaw    −30° (toward the cup) … +35° (away from it), about +Y
//   pitch  −15° … +15° (+ = chin up), about the face's lateral axis
//   and while yaw < 0 the chin stays ≥ +5° up, or the beard dips into the cup.
//   The lift is blended in over the last YAW_LIFT_BLEND° before yaw reaches 0,
//   so it never snaps.

export const YAW_MIN = -30;
export const YAW_MAX = 35;
export const PITCH_MIN = -15;
export const PITCH_MAX = 15;
const CHIN_LIFT_TOWARD_CUP = 5;
const YAW_LIFT_BLEND = 14;

/** the lowest pitch allowed at this yaw: −15° freely, rising to +5° as yaw reaches 0 and below */
export function minPitchAt(yawDeg: number): number {
  return PITCH_MIN + (CHIN_LIFT_TOWARD_CUP - PITCH_MIN) * smooth(YAW_LIFT_BLEND, 0, yawDeg);
}

/** clamp a look (degrees) to the head's limits, chin lift included */
export function constrainLook(yawDeg: number, pitchDeg: number): [number, number] {
  const yaw = Math.min(YAW_MAX, Math.max(YAW_MIN, yawDeg));
  const pitch = Math.min(PITCH_MAX, Math.max(minPitchAt(yaw), pitchDeg));
  return [yaw, pitch];
}
