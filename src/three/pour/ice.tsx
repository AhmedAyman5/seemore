import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import { pourView } from "@/lib/pour-plan";

import { DITHER, NOISE, SHARED_PARS, STUDIO } from "./glsl";
import { ICE } from "./ice-rest";
import { roundedCubeGrid } from "./ice-shape";
import { DROP_COUNT, dropPose, icePose, newPose } from "./motion";
import { drive, sharedUniforms } from "./shared";

// The ice: six rounded cubes in one instanced draw. Opaque: each cube draws
// what is behind it itself, bent the way a real cube bends it — the ray
// refracts in (IOR 1.31), crosses the cube (or bounces once off a face it
// cannot leave: the bright total-internal-reflection edges), refracts out, and
// the refraction buffer (studio + words + liquid) is sampled where that ray
// lands. Inside: a cloudy core of frozen-out air (an off-centre ellipsoid,
// feathered with noise), strings of tiny bubbles and, in some cubes, a crack
// that mirrors the studio's cards. Low tier: the studio itself, analytically.
// Poses: motion.ts, settled offline by scripts/pour-ice.mjs.

const iceVertex = /* glsl */ `
  attribute vec3 aHalf;
  attribute float aRound;
  attribute float aSeed;
  varying vec3 vPos;
  varying vec3 vNrm;
  varying vec3 vObj;
  varying vec3 vObjN;
  varying vec3 vObjCam;
  varying vec3 vCenter;
  varying mat3 vRot;
  flat varying vec3 vHalf;
  flat varying float vRound;
  flat varying float vSeed;
  void main() {
    // the grid stores a point of the inner box (−1..1) and the normal: the rounded surface is c·(h − r) + n·r
    vec3 obj = position * (aHalf - aRound) + normal * aRound;
    mat4 m = modelMatrix * instanceMatrix;
    mat3 R = mat3(m);
    vec4 world = m * vec4(obj, 1.0);
    vPos = world.xyz;
    vNrm = R * normal;
    vObj = obj;
    vObjN = normal;
    vCenter = m[3].xyz;
    vObjCam = transpose(R) * (cameraPosition - vCenter);
    vRot = R;
    vHalf = aHalf;
    vRound = aRound;
    vSeed = aSeed;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const iceFragment = /* glsl */ `
  ${SHARED_PARS}
  uniform sampler2D uRefraction;
  uniform float uHasRefraction;
  uniform mat4 uViewProj;
  varying vec3 vPos;
  varying vec3 vNrm;
  varying vec3 vObj;
  varying vec3 vObjN;
  varying vec3 vObjCam;
  varying vec3 vCenter;
  varying mat3 vRot;
  flat varying vec3 vHalf;
  flat varying float vRound;
  flat varying float vSeed;

  ${NOISE}
  ${STUDIO}
  ${DITHER}

  // leaving the box (half extents h) from inside along rd: the distance, and the rounded normal where it leaves
  float boxExit(vec3 ro, vec3 rd, vec3 h, float r, out vec3 nOut) {
    vec3 sd = vec3(rd.x >= 0.0 ? 1.0 : -1.0, rd.y >= 0.0 ? 1.0 : -1.0, rd.z >= 0.0 ? 1.0 : -1.0);
    vec3 t = (sd * h - ro) / (sd * max(abs(rd), vec3(1e-5)));
    float tm = max(min(t.x, min(t.y, t.z)), 0.0);
    vec3 pe = ro + rd * tm;
    vec3 d = pe - clamp(pe, -(h - r), h - r);
    nOut = dot(d, d) > 1e-10 ? normalize(d) : sd * step(t, vec3(tm + 1e-5));
    return tm;
  }

  // what the ray leaving the cube at p along d meets: the buffer where it lands (~1.3 behind: the words, the wall)
  vec3 behindAt(vec3 p, vec3 d, float rough) {
    vec4 clip = uViewProj * vec4(p + d * 1.3, 1.0);
    vec2 uv = clamp(clip.xy / max(clip.w, 1e-3) * 0.5 + 0.5, 0.002, 0.998);
    vec3 buffered = texture2D(uRefraction, uv).rgb;
    return mix(studioEnv(d, rough) * 0.8, buffered, uHasRefraction);
  }

  void main() {
    vec3 N = normalize(vNrm);
    vec3 V = normalize(cameraPosition - vPos);
    float NdV = clamp(dot(N, V), 0.0, 1.0);
    float F = fresnelSchlick(NdV, 0.02);
    vec3 nO = normalize(vObjN);
    // where the rounded edges are thinner than a pixel, shade them as a soft average (no crawling lines)
    float tiny = clamp(length(fwidth(nO)) * 1.6 - 0.15, 0.0, 1.0);
    // a thin film of melt water: a crisp gloss
    vec3 refl = studioEnv(reflect(-V, N), mix(0.03, 0.4, tiny));
    // the rounded edges and corners: they face every light at once
    float bevel = 1.0 - smoothstep(0.8, 0.985, max(abs(nO.x), max(abs(nO.y), abs(nO.z))));

    // ---- the ray through the cube (object space)
    vec3 rd = normalize(vObj - vObjCam);
    vec3 rIn = refract(rd, nO, 1.0 / 1.31);
    vec3 nE;
    float t1 = boxExit(vObj, rIn, vHalf, vRound, nE);
    vec3 pE = vObj + rIn * t1;
    vec3 rOut = refract(rIn, -nE, 1.31);
    float path = t1;
    float trapped = 0.0;
    if (dot(rOut, rOut) < 1e-4) {
      // it cannot leave here (total internal reflection): one more bounce
      vec3 rB = reflect(rIn, nE);
      float t2 = boxExit(pE, rB, vHalf, vRound, nE);
      pE += rB * t2;
      path += t2;
      rOut = refract(rB, -nE, 1.31);
      if (dot(rOut, rOut) < 1e-4) {
        rOut = reflect(rB, nE);
        trapped = 1.0;
      }
    }
    vec3 dW = normalize(vRot * rOut);
    vec3 pW = vCenter + vRot * pE;
    vec3 behind = trapped > 0.5 ? studioEnv(dW, mix(0.12, 0.45, tiny)) * 0.9 : behindAt(pW, dW, 0.15);
    // clear ice is faintly cyan, more so through more of it
    vec3 tint = exp(-vec3(0.9, 0.26, 0.16) * path);

    // ---- the cloudy core: frozen-out air, the last water to freeze — a thin feathered sheet off the
    // centre, turned its own way in each cube (face-on a broad veil, edge-on a streak; never a ball)
    vec3 cc = (vec3(hash12(vec2(vSeed, 1.7)), hash12(vec2(vSeed, 2.9)), hash12(vec2(vSeed, 4.3))) - 0.5) * vHalf * 0.35;
    float ra = 6.2832 * hash12(vec2(vSeed, 8.7));
    mat2 turn = mat2(cos(ra), -sin(ra), sin(ra), cos(ra));
    vec3 ca = vHalf * vec3(0.64, 0.72, 0.2);
    vec3 o0 = vObj - cc;
    o0.xz = turn * o0.xz;
    vec3 d0 = rIn;
    d0.xz = turn * d0.xz;
    vec3 o = o0 / ca;
    vec3 dd = d0 / ca;
    float qa = dot(dd, dd);
    float qb = dot(o, dd);
    float disc = qb * qb - qa * (dot(o, o) - 1.0);
    float cloud = 0.0;
    float bubbles = 0.0;
    if (disc > 0.0) {
      float sq = sqrt(disc);
      float tA = max((-qb - sq) / qa, 0.0);
      float tB = min((-qb + sq) / qa, t1);
      float chord = max(tB - tA, 0.0);
      if (chord > 0.0) {
        float dens = 0.0;
        for (int k = 0; k < 3; k++) {
          vec3 q = vObj + rIn * mix(tA, tB, (float(k) + 0.5) / 3.0);
          vec3 qr = q - cc;
          qr.xz = turn * qr.xz;
          vec3 rel = qr / ca;
          // feathers, mostly vertical (the way the water froze), broken up finely; no two cubes alike
          // (not radiating from the heart: that read as a starburst)
          float feather = gnoise(q * vec3(16.0, 6.0, 16.0) + vSeed * 13.0) + 0.45 * gnoise(q * 64.0 + vSeed * 7.0);
          dens += smoothstep(1.0, 0.2, length(rel)) * smoothstep(-0.3, 0.45, feather);
          // strings of tiny bubbles, stretched the way the water froze (up)
          bubbles += smoothstep(0.44, 0.62, gnoise(q * vec3(120.0, 30.0, 120.0) + vSeed * 31.0));
        }
        dens /= 3.0;
        // some cubes are nearly clear, some milky at heart
        cloud = 1.0 - exp(-chord * 52.0 * dens * mix(0.3, 1.1, hash12(vec2(vSeed, 3.3))));
        bubbles = min(bubbles / 3.0, 1.0) * smoothstep(0.0, 0.06, chord) * (1.0 - tiny);
      }
    }
    // light scattered inside (the core, the bubbles): the studio's key and top, a little cool
    vec3 lightIn = vec3(0.88, 0.94, 1.0) * (0.04 + 0.5 * uLights.x + 0.26 * uLights.z + 0.08 * uLights.w);

    // ---- a crack (in about half the cubes): a sheet inside that mirrors the cards
    float crack = 0.0;
    vec3 crackCol = vec3(0.0);
    if (hash12(vec2(vSeed, 9.1)) > 0.45) {
      vec3 nc = normalize(vec3(hash12(vec2(vSeed, 5.3)), hash12(vec2(vSeed, 6.1)), hash12(vec2(vSeed, 7.7))) - 0.5);
      float den = dot(rIn, nc);
      if (abs(den) > 1e-3) {
        float tc = dot(cc - vObj, nc) / den;
        if (tc > 0.0 && tc < t1) {
          vec3 q = vObj + rIn * tc;
          crack = smoothstep(0.08, 0.32, gnoise(q * 16.0 + vSeed * 3.0)) * (1.0 - smoothstep(0.5, 0.85, length(q / vHalf)));
          crackCol = studioEnv(normalize(vRot * reflect(rIn, nc)), 0.06) * 0.4 * crack;
        }
      }
    }

    // even clear ice scatters a little: a faint veil over what is behind
    vec3 trans = mix(behind * tint, lightIn * 0.55, 0.07);
    trans = mix(trans, lightIn, cloud);
    trans += lightIn * bubbles * 0.8 * (1.0 - 0.5 * cloud);
    trans = trans * (1.0 - 0.35 * crack) + crackCol;
    vec3 col = refl * F + trans * (1.0 - F);
    // the bevels glow with the soft boxes they face
    col += (studioEnv(N, 0.55) * 0.35 + lightIn * 0.12) * bevel;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb = pourDither(gl_FragColor.rgb);
  }
`;

// ---- the drops flicked off by the first strike: tiny water lenses
const dropVertex = /* glsl */ `
  varying vec3 vPos;
  varying vec3 vNrm;
  void main() {
    mat4 m = modelMatrix * instanceMatrix;
    vec4 world = m * vec4(position, 1.0);
    vPos = world.xyz;
    vNrm = mat3(m) * normal;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const dropFragment = /* glsl */ `
  ${SHARED_PARS}
  uniform sampler2D uRefraction;
  uniform float uHasRefraction;
  varying vec3 vPos;
  varying vec3 vNrm;
  ${STUDIO}
  ${DITHER}
  void main() {
    vec3 N = normalize(vNrm);
    vec3 V = normalize(cameraPosition - vPos);
    float NdV = clamp(dot(N, V), 0.0, 1.0);
    float F = fresnelSchlick(NdV, 0.02);
    vec3 R = reflect(-V, N);
    vec3 refl = studioEnv(R, 0.02);
    vec3 Nv = normalize((viewMatrix * vec4(N, 0.0)).xyz);
    vec3 behind = uHasRefraction > 0.5
      ? texture2D(uRefraction, clamp(viewUv() + Nv.xy * 0.03 * vec2(uViewport.w / uViewport.z, 1.0), 0.002, 0.998)).rgb
      : studioEnv(refract(-V, N, 0.75), 0.2) * 0.8;
    // a drop on a dark set is its catch-lights: the key and the top light as sharp dots, a bright rim
    vec3 col = (refl * 1.6 + studioEnv(R, 0.25) * 0.6) * max(F, 0.12) + behind * (1.0 - F) * vec3(0.94, 0.98, 1.0) * 1.2;
    col += KEY_COLOR * 9.0 * pow(max(dot(R, KEY_DIR), 0.0), 60.0) * uLights.x;
    col += vec3(1.0, 0.98, 0.95) * 5.0 * pow(max(R.y, 0.0), 40.0) * uLights.z;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb = pourDither(gl_FragColor.rgb);
  }
`;

const pose = newPose();
const matrix = new THREE.Matrix4();
const unit = new THREE.Vector3(1, 1, 1);
const scaled = new THREE.Vector3();

export function Ice({ refraction }: { refraction: boolean }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dropsRef = useRef<THREE.InstancedMesh>(null);

  const ice = useMemo(() => {
    const grid = roundedCubeGrid(4, 4);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(grid.c, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(grid.n, 3));
    geometry.setIndex(grid.index);
    const half = new Float32Array(ICE.length * 3);
    const round = new Float32Array(ICE.length);
    const seed = new Float32Array(ICE.length);
    ICE.forEach((c, i) => {
      half.set(c.half, i * 3);
      round[i] = c.round;
      seed[i] = c.seed;
    });
    geometry.setAttribute("aHalf", new THREE.InstancedBufferAttribute(half, 3));
    geometry.setAttribute("aRound", new THREE.InstancedBufferAttribute(round, 1));
    geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 1));
    const material = new THREE.ShaderMaterial({
      vertexShader: iceVertex,
      fragmentShader: iceFragment,
      uniforms: sharedUniforms({ uHasRefraction: { value: refraction ? 1 : 0 }, uViewProj: drive.uViewProj }),
    });

    const dropGeometry = new THREE.SphereGeometry(1, 14, 10);
    const dropMaterial = new THREE.ShaderMaterial({
      vertexShader: dropVertex,
      fragmentShader: dropFragment,
      uniforms: sharedUniforms({ uHasRefraction: { value: refraction ? 1 : 0 } }),
    });
    return { geometry, material, dropGeometry, dropMaterial };
  }, [refraction]);

  useEffect(
    () => () => {
      ice.geometry.dispose();
      ice.material.dispose();
      ice.dropGeometry.dispose();
      ice.dropMaterial.dispose();
    },
    [ice],
  );

  useFrame(() => {
    const cubes = meshRef.current;
    const drops = dropsRef.current;
    if (!cubes || !drops || !pourView.onScreen) return;
    const s = pourView.s;
    for (let i = 0; i < ICE.length; i++) {
      icePose(i, s, pose);
      matrix.compose(pose.p, pose.q, pose.scale > 0 ? unit : scaled.setScalar(0));
      cubes.setMatrixAt(i, matrix);
    }
    cubes.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < DROP_COUNT; k++) {
      dropPose(k, s, pose);
      matrix.compose(pose.p, pose.q, scaled.setScalar(pose.scale));
      drops.setMatrixAt(k, matrix);
    }
    drops.instanceMatrix.needsUpdate = true;
  }, -1);

  return (
    <>
      <instancedMesh ref={meshRef} args={[ice.geometry, ice.material, ICE.length]} frustumCulled={false} renderOrder={10} />
      <instancedMesh ref={dropsRef} args={[ice.dropGeometry, ice.dropMaterial, DROP_COUNT]} frustumCulled={false} renderOrder={11} />
    </>
  );
}
