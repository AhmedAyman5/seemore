import { useFrame, useLoader } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import { constrainLook, minPitchAt } from "../hero/look-limits";
import { ModelLoader } from "../model-loader";
import { CAMEO, cameoAt } from "./choreo";
import { OUTPUT, rawMaterial, SHARED_PARS, STUDIO, WORLD_VERTEX } from "./glsl";
import { drive, sharedUniforms, tier } from "./shared";

// The GOAT's cameo beside the finished glass (CLAUDE.md §6, cafe-motion §8):
// the same model the hero loaded (the loader's cache: no second download),
// cloned — geometry and the GLB's materials are shared, the clone gets the
// studio's shading instead of the hero's environment. Only the named parts
// move, like in the hero: the head looks from the glass to you, the cup rises
// ≤ 12° at the shoulder (a toast). Shades stay on. Every pose is a pure
// function of s — scrolling back plays it backwards. He is not in the
// refraction buffer: he stands beside the glass, and on mid/high he comes out
// of the dark by mixing from that buffer (the studio without him) to himself.

const DEG = Math.PI / 180;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const qYaw = new THREE.Quaternion();
const qPitch = new THREE.Quaternion();

const vertexShader = WORLD_VERTEX;

const fragmentShader = /* glsl */ `
  ${SHARED_PARS}
  uniform vec3 uAlbedo;
  uniform float uRough;
  uniform float uSpec;
  uniform float uLit;           // 0..1: he comes out of the dark as the sweep crosses the set
  uniform sampler2D uRefraction; // mid/high: the studio behind him (he is not in it)
  uniform float uHasRefraction;
  varying vec3 vPos;
  varying vec3 vNrm;

  ${STUDIO}
  ${OUTPUT}

  void main() {
    vec3 N = normalize(vNrm) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 V = normalize(cameraPosition - vPos);
    float NdV = clamp(dot(N, V), 0.0, 1.0);
    // the studio's cards as light: the cream key (wrapped a little: the figurine's paint is soft),
    // the round top light, the low warm card, a blurred image of every card, the navy room
    float key = max((dot(N, KEY_DIR) + 0.2) / 1.2, 0.0);
    float top = max(N.y * 0.5 + 0.5, 0.0);
    float low = max(dot(N, LOW_DIR), 0.0);
    vec3 irr = KEY_COLOR * (1.05 * key * uLights.x)
      + vec3(1.0, 0.98, 0.95) * (0.3 * top * uLights.z)
      + vec3(1.0, 0.9, 0.78) * (0.16 * low * uLights.x)
      + studioDiffuse(N) * 0.2
      + NAVY_LIN * 0.55 * uLights.w;
    // near the floor the sweep's dark and the contact shadow close in
    irr *= 0.55 + 0.45 * smoothstep(0.0, 0.16, vPos.y);
    vec3 col = uAlbedo * irr;
    // a clear satin coat: the cards' reflections, sharp on the lenses and the frames
    float F = fresnelSchlick(NdV, 0.04) * uSpec;
    vec3 R = reflect(-V, N);
    col = col * (1.0 - F) + studioEnv(R, uRough) * F;
    // the cool rims draw his silhouette out of the dark sweep
    float rim = pow(1.0 - NdV, 2.5) * (max(dot(N, RIM_L_DIR), 0.0) + max(dot(N, RIM_R_DIR), 0.0));
    col += RIM_COLOR * rim * 0.4 * uLights.y;
    // out of the dark: on mid/high he dissolves into the studio behind him (the refraction buffer
    // holds it without him); on low he fades (alpha)
    // (uHasRefraction eases between the two when the tier changes on screen)
    float lit = uLit;
    if (uHasRefraction > 0.0) col = mix(col, mix(textureLod(uRefraction, viewUv(), 0.0).rgb, col, lit), uHasRefraction);
    float alpha = mix(lit, 1.0, uHasRefraction);
    vec4 o = pourOut(col, alpha);
    gl_FragColor = vec4(o.rgb * alpha, alpha);
  }
`;

// the soft contact shadow under his base (an ellipse; no shadow map)
const shadowVertex = /* glsl */ `
  in vec3 position;
  in vec2 uv;
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  }
`;
const shadowFragment = /* glsl */ `
  ${SHARED_PARS}
  uniform float uOpacity;
  uniform float uLit;
  varying vec2 vUv;
  void main() {
    float r = length(vUv);
    float a = (0.62 * exp(-r * r * 5.5) + 0.3 * exp(-r * r * 26.0)) * uOpacity * (0.4 + 0.6 * uLights.x);
    a *= uLit;
    gl_FragColor = vec4(0.0, 0.004, 0.02, a);
  }
`;

type Parts = { head: THREE.Object3D; arm: THREE.Object3D; tail: THREE.Object3D };

const lit = { value: 0 };

export function GoatCameo({
  url,
  onRoot,
}: {
  url: string;
  onRoot?: (root: THREE.Object3D | null) => void;
}) {
  const gltf = useLoader(ModelLoader, url);
  const groupRef = useRef<THREE.Group>(null);

  const cameo = useMemo(() => {
    const root = gltf.scene.clone(true);
    // one program for every paint (a RawShaderMaterial is keyed by its source): only the uniforms differ
    const materials = new Map<string, THREE.RawShaderMaterial>();
    root.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      const source = mesh.material as THREE.MeshStandardMaterial;
      let material = materials.get(source.uuid);
      if (!material) {
        const rough = source.roughness ?? 0.4;
        material = rawMaterial({
          vertexShader,
          fragmentShader,
          uniforms: sharedUniforms({
            uAlbedo: { value: (source.color ?? new THREE.Color(1, 1, 1)).clone() },
            // the GLB's roughness, mapped onto the studio's blur
            uRough: { value: 0.03 + rough * 0.75 },
            uSpec: { value: 1.25 - rough },
            uLit: lit,
            uHasRefraction: tier.uHasRefraction,
          }),
          // always blended (premultiplied): on low he fades with alpha; on mid/high alpha stays 1 and he
          // dissolves from the refraction buffer — the same material either way, no rebuild on a tier change
          transparent: true,
          premultipliedAlpha: true,
        });
        material.name = "pour-goat";
        materials.set(source.uuid, material);
      }
      mesh.material = material;
      mesh.renderOrder = 6;
      mesh.frustumCulled = false;
    });
    const get = (name: string) => {
      const node = root.getObjectByName(name);
      if (!node) throw new Error(`[pour] the goat has no "${name}" node`);
      return node;
    };
    const parts: Parts = { head: get("head"), arm: get("arm_front_right"), tail: get("tail") };
    const head = parts.head;
    const restYaw = (head.userData.rest_face_yaw_deg as number | undefined) ?? -26;
    const lateral = new THREE.Vector3(Math.cos(restYaw * DEG), 0, -Math.sin(restYaw * DEG));
    const shadowMaterial = rawMaterial({
      vertexShader: shadowVertex,
      fragmentShader: shadowFragment,
      uniforms: sharedUniforms({ uOpacity: { value: 1 }, uLit: lit }),
      transparent: true,
      depthWrite: false,
    });
    shadowMaterial.name = "pour-goat-shadow";
    const shadowGeometry = new THREE.PlaneGeometry(1, 1);
    return { root, materials: [...materials.values()], parts, lateral, shadowMaterial, shadowGeometry };
  }, [gltf.scene]);

  useEffect(() => {
    onRoot?.(groupRef.current);
    return () => onRoot?.(null);
  }, [onRoot]);

  useEffect(
    () => () => {
      for (const material of cameo.materials) material.dispose();
      cameo.shadowMaterial.dispose();
      cameo.shadowGeometry.dispose();
    },
    [cameo],
  );

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;
    const pose = cameoAt(drive.uS.value);
    group.visible = pose.on;
    lit.value = pose.lit;
    if (!pose.on) return;
    const [yaw, pitch0] = constrainLook(pose.yaw, pose.pitch);
    const pitch = Math.max(pitch0, minPitchAt(yaw));
    qYaw.setFromAxisAngle(Y_AXIS, yaw * DEG);
    qPitch.setFromAxisAngle(cameo.lateral, -pitch * DEG);
    cameo.parts.head.quaternion.copy(qYaw).multiply(qPitch);
    cameo.parts.arm.rotation.set(0, 0, -pose.arm * DEG);
    cameo.parts.tail.rotation.set(pose.tail * DEG, 0, 0);
  }, -1);

  return (
    <group ref={groupRef} position={CAMEO.position} rotation={[0, CAMEO.turn, 0]} visible={false}>
      <group scale={CAMEO.scale}>
        <primitive object={cameo.root} />
      </group>
      <mesh
        geometry={cameo.shadowGeometry}
        material={cameo.shadowMaterial}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0.02, 0.0015, 0]}
        scale={[CAMEO.scale * 2.3, CAMEO.scale * 1.3, 1]}
        renderOrder={1}
        frustumCulled={false}
      />
    </group>
  );
}
