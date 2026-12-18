import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import { pourView } from "@/lib/pour-plan";

import { GLASS, innerRadius } from "./glass-shape";
import { DITHER, MILK, NOISE, SHARED_PARS, STUDIO } from "./glsl";
import { createNoiseVolume } from "./noise3d";
import { drive, REFRACT_LAYER, sharedUniforms } from "./shared";

// The drink inside the glass: one closed body (its side against the glass,
// its surface, its floor) whose shape follows drive.uDrink every frame — the
// level, the surface's radius, the meniscus. Opaque milk: the ice under the
// surface is hidden by depth, and where a cube presses against the glass the
// thin film of milk between them lets it show (the cubes' SDFs, uIceInv). The
// surface carries the rings and swell the streams raise (a bump, not
// geometry), a thin ring of foam at the wall and a waterline around the ice.
// It is drawn into the refraction buffer too, so the glass's thick edges and
// the ice above the surface see it.

const SIDES = 72;
const ROWS = 28;
const RINGS = 16;

/** attribute aPart: x part (0 side, 1 surface, 2 floor), y around (0..1), z up the side / out from the centre (0..1) */
function bodyGeometry(): THREE.BufferGeometry {
  const part: number[] = [];
  const index: number[] = [];
  const grid = (kind: number, rows: number, at: (j: number) => number, faceOut: boolean) => {
    const start = part.length / 3;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= SIDES; i++) part.push(kind, i / SIDES, at(j));
    }
    const w = SIDES + 1;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < SIDES; i++) {
        const a = start + j * w + i;
        const b = a + 1;
        const c = a + w;
        const d = c + 1;
        // (u, v) runs counter-clockwise seen from outside for the side and the floor; the surface flips
        if (faceOut) index.push(a, b, c, b, d, c);
        else index.push(a, c, b, b, c, d);
      }
    }
  };
  grid(0, ROWS, (j) => 1 - (1 - j / ROWS) ** 1.4, true);
  grid(1, RINGS, (j) => 1 - (1 - j / RINGS) ** 1.7, false);
  grid(2, 8, (j) => j / 8, true);
  const g = new THREE.BufferGeometry();
  const count = part.length / 3;
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 3));
  g.setIndex(index);
  return g;
}

const r0 = innerRadius(0);
const slope = (GLASS.r1 - GLASS.r0) / GLASS.height;
const filletR = innerRadius(GLASS.base + GLASS.fillet) - GLASS.fillet;

const GLASS_GLSL = /* glsl */ `
  const float R0I = ${r0.toFixed(5)};
  const float SLOPE = ${slope.toFixed(5)};
  const float BASE = ${GLASS.base.toFixed(4)};
  const float FILLET = ${GLASS.fillet.toFixed(4)};
  const float DOME = ${GLASS.dome.toFixed(4)};
  const float FILLET_R = ${filletR.toFixed(5)};
  const float WALL_FOOT = BASE + FILLET;
  float innerR(float y) { return R0I + SLOPE * y; }
  float floorY(float r) {
    if (r <= FILLET_R) return BASE + DOME * (1.0 - (r / FILLET_R) * (r / FILLET_R));
    float d = min(r - FILLET_R, FILLET);
    return BASE + FILLET - sqrt(FILLET * FILLET - d * d);
  }
`;

const vertexShader = /* glsl */ `
  attribute vec3 aPart;
  uniform vec4 uDrink;
  varying vec3 vLocal;
  varying vec3 vPos;
  varying vec3 vNrm;
  varying float vPart;
  flat varying vec3 vAxisX;
  flat varying vec3 vAxisZ;
  ${GLASS_GLSL}

  void main() {
    float a = aPart.y * 6.28318531;
    vec2 dir = vec2(sin(a), cos(a));
    float level = uDrink.x;
    vec3 p;
    vec3 n;
    if (aPart.x < 0.5) {
      // the side, against the glass, up to the top of the meniscus
      float y0 = min(WALL_FOOT, level);
      float y = mix(y0, level + uDrink.z, aPart.z);
      float r = level >= WALL_FOOT ? innerR(y) - 0.0012 : uDrink.y;
      p = vec3(dir.x * r, y, dir.y * r);
      n = normalize(vec3(dir.x, -SLOPE, dir.y));
    } else if (aPart.x < 1.5) {
      // the surface: flat, climbing the wall in the meniscus (ripples are a bump in the fragment shader)
      float r = aPart.z * uDrink.y;
      float men = uDrink.z * exp(-(uDrink.y - r) / 0.01);
      p = vec3(dir.x * r, level + men, dir.y * r);
      n = vec3(0.0, 1.0, 0.0);
    } else {
      // the floor, just above the glass's inner floor
      float r = aPart.z * uDrink.y;
      p = vec3(dir.x * r, min(floorY(r) + 0.0006, level), dir.y * r);
      n = vec3(0.0, -1.0, 0.0);
    }
    vLocal = p;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vPos = world.xyz;
    vNrm = normalize(mat3(modelMatrix) * n);
    vPart = aPart.x;
    vAxisX = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
    vAxisZ = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  ${SHARED_PARS}
  uniform vec4 uDrink;
  uniform vec4 uRipple;
  uniform mat4 uIceInv[6];
  uniform vec4 uIceDim[6];
  uniform float uS;
  uniform highp sampler3D uNoise;
  uniform vec4 uEsp;       // presence, svh since it landed, swirl (rad), settle
  uniform vec4 uEspShape;  // landing x, z (local), how deep its clouds reach, the dark layer's depth
  varying vec3 vLocal;
  varying vec3 vPos;
  varying vec3 vNrm;
  varying float vPart;
  flat varying vec3 vAxisX;
  flat varying vec3 vAxisZ;
  const float BASE_Y = ${GLASS.base.toFixed(4)};
  const float SLOPE_S = ${slope.toFixed(5)};

  ${NOISE}
  ${STUDIO}
  ${MILK}
  ${DITHER}

  // signed distance to the nearest cube (glass-local)
  float iceSdf(vec3 p) {
    float d = 1e3;
    for (int i = 0; i < 6; i++) {
      vec4 dim = uIceDim[i];
      if (dim.w < 0.0) continue;
      vec3 q = (uIceInv[i] * vec4(p, 1.0)).xyz;
      vec3 b = abs(q) - (dim.xyz - dim.w);
      d = min(d, length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0) - dim.w);
    }
    return d;
  }

  // the surface's height above the level: the meniscus, the stream's rings, the swell
  float surfH(vec2 xz) {
    float r = length(xz);
    float men = uDrink.z * exp(-(uDrink.y - r) / 0.01);
    float d = length(xz - uRipple.xy);
    float rings = sin(d * 120.0 - uS * 1.9) * exp(-d * 6.0) * smoothstep(0.004, 0.03, d) * uRipple.z * 0.0016;
    vec3 q = vec3(xz * 8.0, uS * 0.045);
    float swell = (gnoise(q) + 0.5 * gnoise(q * 2.3 + 3.1)) * uRipple.w * 0.0026;
    float edge = 1.0 - smoothstep(uDrink.y - 0.035, uDrink.y - 0.004, r);
    return men + (rings + swell) * edge;
  }

  vec3 toWorld(vec3 n) {
    return normalize(n.x * vAxisX + vec3(0.0, n.y, 0.0) + n.z * vAxisZ);
  }

  // ---- the espresso: a concentration field c(p) in 0..1, swirled and sinking with s

  vec4 nz(vec3 q) { return texture(uNoise, q) * 2.0 - 1.0; }

  float espresso(vec3 p) {
    float depth = uDrink.x - p.y;
    // the drink turns slowly about the glass's axis (a little more lower down)
    float ang = uEsp.z * (0.6 + 0.4 * clamp(depth, 0.0, 1.0));
    float ca = cos(ang);
    float sa = sin(ang);
    vec3 q = vec3(ca * p.x - sa * p.z, p.y, sa * p.x + ca * p.z);
    // the pattern slides down as it pours (svh since it landed)
    float sink = uEsp.y * 0.0035;
    vec4 b = nz(q * vec3(1.2, 0.5, 1.2) + vec3(0.13, sink * 0.5, 0.71));
    vec3 w = q + b.rgb * vec3(0.06, 0.02, 0.06);
    // the columns meander as they go down
    w.xz += nz(q * vec3(1.6, 2.6, 1.6) + vec3(0.5, sink * 0.8, 0.9)).rg * 0.05;
    // plumes are columns hanging from the top: mostly a function of xz, slowly changing with height;
    // finer wisps texture them
    vec4 m = nz(w * vec3(2.3, 0.45, 2.3) + vec3(0.37, sink * 0.4, 0.05));
    vec4 d = nz(w * vec3(6.0, 2.2, 6.0) + vec3(0.61, sink, 0.27));
    float dl = length(p.xz - uEspShape.xy);
    float land = exp(-dl / (0.05 + 0.4 * max(depth, 0.0)));
    float f = m.a * 1.7 + b.a * 0.6 + land * 0.55 + d.a * 0.35;
    // the dark layer spreads out from where it lands; its thickness and underside vary
    float spread = 0.03 + 0.5 * (1.0 - exp(-uEsp.y / 14.0));
    float cover = 1.0 - smoothstep(spread - 0.06, spread + 0.04, dl + 0.05 * b.r);
    float here = max(cover, land);
    float lw = uEspShape.w * (0.75 + 0.8 * (0.5 + b.g)) * cover;
    float layer = (0.72 + 0.2 * (0.5 + m.g)) * mix(1.0, 0.82, clamp(depth / max(lw, 1e-3), 0.0, 1.0))
      * (1.0 - smoothstep(lw - 0.012, lw + 0.03, depth + 0.015 * d.g))
      * smoothstep(0.0, 0.3, cover);
    // plumes: each reaches its own depth and thins on the way down
    float front = uEspShape.z;
    float reach = front * clamp(0.3 + 0.9 * (0.5 + f), 0.0, 1.15);
    float along = clamp(depth / max(reach, 1e-3), 0.0, 1.0);
    float tip = 1.0 - smoothstep(reach - 0.08, reach + 0.015, depth);
    // heads billow out a little wider than the stems
    float head = smoothstep(0.55, 0.95, along) * tip;
    float plume = smoothstep(-0.12 - 0.22 * head, 0.3, f) * tip * mix(0.62, 0.26, along) * (0.82 + 0.36 * (0.5 + d.b)) * sqrt(here);
    // a faint caramel haze where the plumes have passed
    float haze = 0.14 * (1.0 - smoothstep(0.0, front + 0.05, depth)) * (0.6 + 0.4 * (0.5 + b.b)) * here;
    float c = max(layer, plume + haze);
    // after the pour the plumes soften into a gradient
    float grad = 0.55 * (1.0 - smoothstep(0.0, front + 0.1, depth)) + 0.1 * f;
    c = mix(c, max(layer, grad), uEsp.w * 0.55);
    return clamp(c, 0.0, 1.0) * uEsp.x * step(-0.012, depth);
  }

  // a short march into the drink: milk scatters (opaque within ~2 cm), espresso absorbs (blue most: amber);
  // irr is the light at the surface
  const vec3 ESP_A = vec3(140.0, 240.0, 420.0);
  const float MILK_S = 140.0;
  const float ESP_S = 7.0;
  const vec3 ESP_ALB = vec3(0.78, 0.52, 0.3);
  const float MARCH_DEPTH = 0.07;
  vec3 drinkMarch(vec3 p0, vec3 d, vec3 irr) {
    float dt = MARCH_DEPTH / float(DRINK_STEPS);
    vec3 T = vec3(1.0);
    vec3 col = vec3(0.0);
    float c = 0.0;
    for (int i = 0; i < DRINK_STEPS; i++) {
      vec3 p = p0 + d * (dt * (float(i) + 0.5));
      c = espresso(p);
      float sigS = MILK_S * (1.0 - c) + ESP_S * c;
      vec3 sigT = vec3(sigS) + ESP_A * c;
      vec3 alb = (MILK_S * (1.0 - c) * MILK_ALBEDO + ESP_S * c * ESP_ALB) / max(sigS, 1e-3);
      vec3 li = irr * exp(-ESP_A * c * 0.01);
      col += T * (1.0 - exp(-sigT * dt)) * (sigS / sigT) * alb * li;
      T *= exp(-sigT * dt);
      // milk is dense (~1/4 left per step): after a few steps nothing deeper shows
      if (max(T.r, max(T.g, T.b)) < 0.008) break;
    }
    return col + T * mix(MILK_ALBEDO, ESP_ALB * 0.04, c) * irr;
  }

  vec3 toLocal(vec3 v) {
    return vec3(dot(v, vAxisX), v.y, dot(v, vAxisZ));
  }

  // tiny foam bubbles: bright rims, darker centres
  float bubbles(vec2 xz) {
    float a = gnoise(vec3(xz * 420.0, 1.7));
    float b = gnoise(vec3(xz * 190.0, 4.2));
    return smoothstep(0.1, 0.45, a) * 0.6 + smoothstep(0.2, 0.5, b) * 0.5;
  }

  void main() {
    vec3 V = normalize(cameraPosition - vPos);
    vec3 col;

    if (vPart < 0.5) {
      // the side: milk against the glass; a cube pressed to the glass shows through the thin film
      vec3 N = normalize(vNrm);
      vec2 out2 = normalize(vLocal.xz);
      float d = iceSdf(vLocal - vec3(out2.x, 0.0, out2.y) * 0.002);
      // (exaggerated: real milk hides ice a few mm in; here cubes within ~3 cm still read, softly)
      float film = 1.0 - exp(-max(d, 0.0) * 40.0);
      vec3 irr = milkIrradiance(N, V, 0.0);
      // just under the surface the wall catches the light that enters from above; low down the
      // glass's thick base and the floor's shadow take a little; seen edge-on through the glass it greys
      float lip = smoothstep(uDrink.x - 0.05, uDrink.x + uDrink.z, vLocal.y);
      irr *= (1.0 + 0.12 * lip) * (0.84 + 0.16 * smoothstep(BASE_Y, BASE_Y + 0.35, vLocal.y));
      irr *= mix(0.62, 1.0, sqrt(clamp(dot(N, V), 0.0, 1.0)));
      vec3 milk = MILK_ALBEDO * irr;
      if (uEsp.x > 0.0) {
        // look into the drink through the wall: the espresso's clouds and veins
        vec3 nOut = normalize(vec3(out2.x, -SLOPE_S, out2.y));
        milk = drinkMarch(vLocal, refract(-toLocal(V), nOut, 0.75), irr);
      }
      // the cube, seen through the glass: cooler, clearer, its rounded edges a soft bright line
      float edgeLine = exp(-pow((d - 0.006) / 0.004, 2.0));
      vec3 ice = milk * vec3(0.5, 0.56, 0.62) + MILK_ALBEDO * KEY_COLOR * 0.1 * edgeLine * uLights.x;
      col = mix(ice, milk, film);
    } else if (vPart < 1.5) {
      // the surface: satin body, a wet mirror on top, foam at the wall, a waterline around the ice
      vec2 xz = vLocal.xz;
      float r = length(xz);
      float e = 0.0012;
      float h0 = surfH(xz);
      vec3 nL = normalize(vec3(-(surfH(xz + vec2(e, 0.0)) - h0) / e, 1.0, -(surfH(xz + vec2(0.0, e)) - h0) / e));
      vec3 N = toWorld(nL);
      float NdV = clamp(dot(N, V), 0.0, 1.0);
      float F = fresnelSchlick(NdV, 0.02);
      vec3 R = reflect(-V, N);
      vec3 irrS = milkIrradiance(N, V, 0.0);
      // the milk's top a shade cooler and darker than its lit side (the studio's dark ceiling in it):
      // the edge between them is what reads as a liquid's volume, not a white cylinder
      vec3 body = MILK_ALBEDO * irrS * mix(vec3(1.0), vec3(0.86, 0.9, 0.96), 1.0 - uEsp.x);
      vec3 spec = studioEnv(R, 0.025);
      // light linking, as in a product shoot: two tall strip softboxes behind the glass light only the
      // drink's top — two defined bars in the wet surface that the ripples bend
      spec += vec3(1.0, 0.98, 0.95) * (2.4 * uLights.z) * (
        softRect(R, normalize(vec3(-0.3, 0.42, -0.86)), vec2(0.045, 0.3), 0.025) +
        softRect(R, normalize(vec3(0.26, 0.42, -0.87)), vec2(0.035, 0.3), 0.025));
      float crema = 0.0;
      if (uEsp.x > 0.0) {
        body = drinkMarch(vec3(xz.x, vLocal.y, xz.y), refract(-toLocal(V), nL, 0.75), irrS);
        // crema: a tan foam where the espresso stands at the surface, broken into fine tiger stripes
        float cs = espresso(vec3(xz.x, uDrink.x - 0.006, xz.y));
        // a golden foam where it lands, breaking into patches as it spreads; the rest is dark and glossy
        float tiger = 0.5 + nz(vec3(xz * 2.6, 0.4) + vec3(0.0, 0.0, uEsp.y * 0.004)).a;
        float near = exp(-length(xz - uEspShape.xy) / 0.05);
        crema = smoothstep(0.35, 0.85, cs) * mix(0.75 * smoothstep(0.3, 0.8, tiger), 1.0, near) * (1.0 - 0.6 * uEsp.w);
      }

      float wobble = 0.5 + 0.5 * gnoise(vec3(xz * 26.0, 0.7));
      float foamW = 0.005 + 0.011 * wobble;
      float foam = smoothstep(uDrink.y - foamW, uDrink.y - 0.002, r);
      float di = iceSdf(vec3(xz.x, uDrink.x + 0.001, xz.y));
      float waterline = exp(-max(di, 0.0) / 0.0032) * step(-0.004, di);
      foam = max(foam, waterline * 0.7);
      // a few bubbles where the stream plunges
      float plunge = exp(-length(xz - uRipple.xy) / 0.025) * uRipple.z;
      foam = max(foam, plunge * 0.8);
      foam *= 0.55 + 0.45 * bubbles(xz);
      vec3 foamCol = milkLight(vec3(nL.x, 1.0, nL.z), V, 0.0) * 1.12;

      // (smooth: a fine speckle here read as sand)
      vec3 cremaCol = vec3(0.54, 0.34, 0.16) * irrS;
      body = mix(body, cremaCol, crema * 0.9);
      col = body * (1.0 - F) + spec * F * (1.0 - 0.5 * crema);
      foamCol = mix(foamCol, cremaCol * 1.1, crema);
      col = mix(col, foamCol, clamp(foam, 0.0, 1.0) * 0.85);
    } else {
      // the floor (seen only through the glass's thick base)
      col = milkLight(normalize(vNrm), V, 0.0) * 0.55;
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb = pourDither(gl_FragColor.rgb);
  }
`;

/** raymarch steps into the drink: low (0–1) 3, mid (2) 5, high (3) 7 */
const STEPS = [3, 5, 7];

export function Liquid({ level }: { level: number }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const steps = STEPS[Math.min(2, Math.max(0, level - 1))];
  const liquid = useMemo(() => {
    const geometry = bodyGeometry();
    const noise = createNoiseVolume();
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      defines: { DRINK_STEPS: steps },
      uniforms: sharedUniforms({
        uNoise: { value: noise },
        uEsp: drive.uEsp,
        uEspShape: drive.uEspShape,
        uDrink: drive.uDrink,
        uRipple: drive.uRipple,
        uIceInv: drive.uIceInv,
        uIceDim: drive.uIceDim,
        uS: drive.uS,
      }),
    });
    return { geometry, material, noise };
  }, [steps]);
  useEffect(
    () => () => {
      liquid.geometry.dispose();
      liquid.material.dispose();
      liquid.noise.dispose();
    },
    [liquid],
  );
  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    // nothing poured yet: nothing to draw
    mesh.visible = pourView.onScreen && drive.uDrink.value.x > GLASS.base + 0.0015;
  }, -1);
  return (
    <mesh
      ref={meshRef}
      geometry={liquid.geometry}
      material={liquid.material}
      frustumCulled={false}
      renderOrder={8}
      onUpdate={(m) => m.layers.enable(REFRACT_LAYER)}
    />
  );
}
