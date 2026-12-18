import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";

import { REFRACT_LAYER, shared, targets } from "./shared";

// The refraction buffer (mid/high): what the glass and the ice see through
// themselves. Before the pour's View draws (its priority is 2), this renders
// the layer-1 objects — the studio, the words, the liquid, the streams — into
// a half-size half-float target with the same camera. The glass and the ice
// then sample it, bent by their normals: one shared buffer for every
// transparent piece, where drei's MeshTransmissionMaterial would render the
// whole scene once more per material (seven times here).

const size = new THREE.Vector2();

/**
 * `active()` says whether the pour draws this frame. Priority 1.5: after the
 * hero's View (1), before the pour's (2) — the camera has already moved (−1).
 */
export function RefractionPass({ enabled, scale, active }: { enabled: boolean; scale: number; active: () => boolean }) {
  const target = useMemo(
    () =>
      enabled
        ? new THREE.WebGLRenderTarget(2, 2, {
            type: THREE.HalfFloatType,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            generateMipmaps: false,
            depthBuffer: true,
          })
        : null,
    [enabled],
  );
  useEffect(() => {
    shared.uRefraction.value = target ? target.texture : null;
    targets.refraction = target;
    return () => {
      target?.dispose();
      shared.uRefraction.value = null;
      targets.refraction = null;
    };
  }, [target]);

  useFrame(({ gl, scene, camera }) => {
    if (!target || !active()) return;
    gl.getDrawingBufferSize(size);
    const w = Math.max(2, Math.round(size.x * scale));
    const h = Math.max(2, Math.round(size.y * scale));
    if (target.width !== w || target.height !== h) target.setSize(w, h);

    const previous = gl.getRenderTarget();
    const autoClear = gl.autoClear;
    const mask = camera.layers.mask;
    camera.layers.set(REFRACT_LAYER);
    shared.uDither.value = 0;
    gl.setRenderTarget(target);
    gl.setScissorTest(false);
    gl.autoClear = false;
    gl.setClearColor(0x000000, 0);
    gl.clear(true, true, false);
    gl.render(scene, camera);
    gl.setRenderTarget(previous);
    gl.autoClear = autoClear;
    camera.layers.mask = mask;
    shared.uDither.value = 1;
  }, 1.5);
  return null;
}
