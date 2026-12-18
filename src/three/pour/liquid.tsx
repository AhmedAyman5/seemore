import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import { pourView } from "@/lib/pour-plan";

import { GLASS, innerRadius } from "./glass-shape";
import { MILK, NOISE, OUTPUT, rawMaterial, SHARED_PARS, STUDIO } from "./glsl";
import { drive, REFRACT_LAYER, sharedUniforms, tier } from "./shared";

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
  in vec3 aPart;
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
  uniform int uSteps;      // samples along the eye's ray into the drink (the tier: 2, 3, 4)
  uniform vec4 uEsp;       // presence, svh since it landed, swirl (rad), settle
  uniform vec4 uEspShape;  // landing x, z (local), how deep its clouds reach, the caramel band's depth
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
  ${OUTPUT}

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
    // fine rings running out from where the stream lands
    float rings = sin(d * 150.0 - uS * 2.2) * exp(-d * 8.0) * smoothstep(0.003, 0.02, d) * uRipple.z * 0.0024;
    vec4 n = noise4(vec3(xz * 8.0, uS * 0.045));
    float swell = (n.x + 0.5 * n.y) * uRipple.w * 0.0026;
    float edge = 1.0 - smoothstep(uDrink.y - 0.035, uDrink.y - 0.004, r);
    return men + (rings + swell) * edge;
  }

  vec3 toWorld(vec3 n) {
    return normalize(n.x * vAxisX + vec3(0.0, n.y, 0.0) + n.z * vAxisZ);
  }
  vec3 toLocal(vec3 v) {
    return vec3(dot(v, vAxisX), v.y, dot(v, vAxisZ));
  }

  // ---- the espresso: a concentration c(p) in 0..1, like ink settling in water — a caramel band under
  // the surface, soft veils hanging from its underside and fine feathery tendrils, all translucent;
  // swirled and sinking with s, settling into the photo's soft layers after the pour

  float espresso(vec3 p) {
    float depth = uDrink.x - p.y;
    // the drink turns slowly about the glass's axis (a little more lower down)
    float ang = uEsp.z * (0.6 + 0.4 * clamp(depth, 0.0, 1.0));
    float ca = cos(ang);
    float sa = sin(ang);
    vec3 q = vec3(ca * p.x - sa * p.z, p.y, sa * p.x + ca * p.z);
    float sink = uEsp.y * 0.0035;
    // a slow warp: the veils fold and lean
    vec4 w0 = noise4(q * vec3(2.0, 0.8, 2.0) + vec3(0.13, sink * 1.2, 0.71));
    vec3 w = q + w0.xyz * vec3(0.08, 0.04, 0.08);
    // veils: broad soft sheets, stretched downward; feathers: thin ridges of a finer field
    vec4 a = noise4(w * vec3(3.0, 0.9, 3.0) + vec3(0.37, sink * 1.8, 0.05));
    vec4 b = noise4(w * vec3(7.0, 2.2, 7.0) + vec3(0.61, sink * 2.6, 0.27));
    float veil = smoothstep(-0.35, 0.6, a.w);
    float feather = pow(1.0 - min(abs(b.w) * 1.6, 1.0), 4.0);
    // the band: from the surface down to an uneven, soft underside
    float soft = 0.035 + 0.05 * uEsp.w;
    float under = uEspShape.w * (1.0 + 0.3 * a.x);
    float band = 1.0 - smoothstep(under - soft, under + soft, depth);
    // below it the clouds sink as far as they have reached, longer where a veil is strong, thinning out
    float reach = max(uEspShape.z - under, 0.02);
    float drop = max(depth - under, 0.0) / reach;
    float curtain = veil * (1.0 - smoothstep(0.15, 1.0, drop / (0.35 + 0.65 * veil)));
    float wisps = feather * (1.0 - smoothstep(0.0, 1.0, drop / (0.45 + 0.55 * veil)));
    float clouds = clamp(0.5 * curtain + 0.32 * wisps, 0.0, 1.0) * smoothstep(under - 2.0 * soft, under, depth + 0.02);
    // where it lands, while it pours: a denser plume
    float land = exp(-length(p.xz - uEspShape.xy) / (0.035 + 0.22 * max(depth, 0.0)))
      * (1.0 - smoothstep(0.0, uEspShape.z, depth)) * 0.55 * (1.0 - uEsp.w);
    float c = 1.0 - (1.0 - band) * (1.0 - clouds) * (1.0 - land);
    // after the pour the veils soften into a gradient under the band (the product photo's layers)
    float grad = 1.0 - smoothstep(under - 0.03, under + 0.2, depth);
    c = mix(c, max(band, 0.85 * grad + 0.25 * curtain * (1.0 - grad)), uEsp.w * 0.65);
    return clamp(c, 0.0, 1.0) * uEsp.x * step(-0.012, depth);
  }

  // the colour at concentration c: milk → pale caramel → caramel → the deeper brown at the top
  // (linear albedo, sampled from the iced spanish latte's photo)
  vec3 espRamp(float c) {
    vec3 col = mix(MILK_ALBEDO, vec3(0.6, 0.43, 0.26), smoothstep(0.0, 0.35, c));
    col = mix(col, vec3(0.38, 0.23, 0.115), smoothstep(0.3, 0.7, c));
    // (the deepest brown kept a little grey: saturated, the tone map pushed it toward red at the edges)
    return mix(col, vec3(0.2, 0.115, 0.062), smoothstep(0.7, 1.0, c));
  }

  // what the eye sees looking into the drink at p0 along d: the clouds near the wall, and fainter the
  // ones behind them (milk hides what is deeper than a few cm), averaged — translucent overlaps
  float espAlong(vec3 p0, vec3 d) {
    float acc = 0.0;
    float wsum = 0.0;
    float w = 1.0;
    for (int i = 0; i < uSteps; i++) {
      float fi = float(i);
      acc += w * espresso(p0 + d * (0.004 + 0.016 * fi * fi));
      wsum += w;
      w *= 0.6;
    }
    return acc / max(wsum, 1e-3);
  }

  // tiny foam bubbles: bright rims, darker centres
  float bubbles(vec2 xz) {
    vec4 n = noise4(vec3(xz * 200.0, 1.7));
    return smoothstep(0.1, 0.45, n.x) * 0.6 + smoothstep(0.2, 0.5, n.y) * 0.5;
  }

  void main() {
    vec3 V = normalize(cameraPosition - vPos);
    vec3 Vl = toLocal(V);
    bool side = vPart < 0.5;
    bool surface = !side && vPart < 1.5;
    vec2 xz = vLocal.xz;
    vec2 out2 = side ? normalize(xz) : vec2(0.0, 1.0);

    // the surface's normal (local): the meniscus, the rings, the swell
    vec3 nL = vec3(0.0, 1.0, 0.0);
    if (surface) {
      float e = 0.0012;
      float h0 = surfH(xz);
      nL = normalize(vec3(-(surfH(xz + vec2(e, 0.0)) - h0) / e, 1.0, -(surfH(xz + vec2(0.0, e)) - h0) / e));
    }
    // once per pixel, for the side and the surface alike (fxc inlines every call: one copy each):
    // how close the ice is, and what the eye sees of the espresso looking into the drink
    vec3 nIn = side ? normalize(vec3(out2.x, -SLOPE_S, out2.y)) : nL;
    vec3 q = side ? vLocal - vec3(out2.x, 0.0, out2.y) * 0.002 : vec3(xz.x, uDrink.x + 0.001, xz.y);
    float dIce = vPart < 1.5 ? iceSdf(q) : 1.0;
    float cEsp = 0.0;
    if (uEsp.x > 0.0 && vPart < 1.5) cEsp = espAlong(vLocal, refract(-Vl, nIn, 0.75));
    vec3 col;

    if (side) {
      // the side: milk against the glass; a cube pressed to the glass shows through the thin film
      vec3 N = normalize(vNrm);
      // (exaggerated: real milk hides ice a few mm in; here cubes within ~3 cm still read, softly)
      float film = 1.0 - exp(-max(dIce, 0.0) * 40.0);
      vec3 irr = milkIrradiance(N, V, 0.0);
      // just under the surface the wall catches the light that enters from above; low down the
      // glass's thick base and the floor's shadow take a little; seen edge-on through the glass it greys
      float lip = smoothstep(uDrink.x - 0.05, uDrink.x + uDrink.z, vLocal.y);
      irr *= (1.0 + 0.12 * lip) * (0.84 + 0.16 * smoothstep(BASE_Y, BASE_Y + 0.35, vLocal.y));
      irr *= mix(0.62, 1.0, sqrt(clamp(dot(N, V), 0.0, 1.0)));
      // looking into the drink through the wall: the espresso's veils and wisps
      vec3 albedo = uEsp.x > 0.0 ? espRamp(cEsp) : MILK_ALBEDO;
      vec3 milk = albedo * irr;
      // the cube, seen through the glass: cooler, clearer, its rounded edges a soft bright line
      float edgeLine = exp(-pow((dIce - 0.006) / 0.004, 2.0));
      vec3 ice = milk * vec3(0.5, 0.56, 0.62) + MILK_ALBEDO * KEY_COLOR * 0.1 * edgeLine * uLights.x;
      col = mix(ice, milk, film);
    } else if (surface) {
      // the surface: a wet mirror over the body, a bright meniscus at the wall, foam, a waterline
      float r = length(xz);
      vec3 N = toWorld(nL);
      float NdV = clamp(dot(N, V), 0.0, 1.0);
      // (once the espresso is in, the top is a fine caramel foam: less of a mirror than the milk was —
      // at the camera's grazing angle the cool back card otherwise turned the coffee's top grey)
      float F = fresnelSchlick(NdV, 0.025) * (1.0 - 0.45 * uEsp.x);
      vec3 R = reflect(-V, N);
      vec3 irrS = milkIrradiance(N, V, 0.0);
      // the top a shade cooler and darker than its lit side (the studio's dark ceiling in it): the edge
      // between them reads as a liquid's volume; darker still so the wet reflections stand out
      vec3 albedo = uEsp.x > 0.0 ? espRamp(cEsp) : MILK_ALBEDO * vec3(0.84, 0.88, 0.95);
      vec3 body = albedo * irrS * 0.94;
      // a crisp mirror: the cards, and (light linking, as in a product shoot) two tall strip softboxes
      // behind the glass that light only the drink's top — two defined bars the ripples bend
      vec3 spec = studioEnv(R, 0.01);
      spec += vec3(1.0, 0.98, 0.95) * (3.0 * uLights.z) * (
        softRect(R, normalize(vec3(-0.3, 0.42, -0.86)), normalize(vec3(-0.86, 0.0, 0.3)), vec3(0.0, 1.0, 0.0), vec2(0.04, 0.3), 0.012) +
        softRect(R, normalize(vec3(0.26, 0.42, -0.87)), normalize(vec3(-0.87, 0.0, -0.26)), vec3(0.0, 1.0, 0.0), vec2(0.03, 0.3), 0.012));
      // the meniscus: the liquid climbs the wall in a thin bright line all round
      float men = exp(-pow((uDrink.y - r - 0.0035) / 0.0028, 2.0));
      vec3 menCol = (KEY_COLOR * 0.9 * uLights.x + vec3(1.0, 0.98, 0.95) * 0.8 * uLights.z + RIM_COLOR * 0.5 * uLights.y) * men;
      // a golden foam where the espresso lands while it pours
      float crema = uEsp.x * exp(-length(xz - uEspShape.xy) / 0.06) * (1.0 - uEsp.w) * 0.8;

      float wobble = 0.5 + 0.5 * noise4(vec3(xz * 26.0, 0.7)).z;
      float foamW = 0.004 + 0.009 * wobble;
      float foam = smoothstep(uDrink.y - foamW, uDrink.y - 0.002, r);
      float waterline = exp(-max(dIce, 0.0) / 0.0032) * step(-0.004, dIce);
      foam = max(foam, waterline * 0.7);
      // a few bubbles where the stream plunges
      float plunge = exp(-length(xz - uRipple.xy) / 0.025) * uRipple.z;
      foam = max(foam, plunge * 0.8);
      foam *= 0.55 + 0.45 * bubbles(xz);
      vec3 foamCol = milkLight(vec3(nL.x, 1.0, nL.z), V, 0.0) * 1.08;

      vec3 cremaCol = vec3(0.54, 0.34, 0.16) * irrS;
      body = mix(body, cremaCol, crema);
      col = body * (1.0 - F) + spec * F + menCol * (0.35 + 0.65 * F);
      foamCol = mix(foamCol, cremaCol * 1.1, max(crema, smoothstep(0.4, 1.0, cEsp) * 0.6));
      col = mix(col, foamCol, clamp(foam, 0.0, 1.0) * 0.8);
    } else {
      // the floor (seen only through the glass's thick base)
      col = milkLight(normalize(vNrm), V, 0.0) * 0.55;
    }

    gl_FragColor = pourOut(col, 1.0);
  }
`;

export function Liquid() {
  const meshRef = useRef<THREE.Mesh>(null);
  const liquid = useMemo(() => {
    const geometry = bodyGeometry();
    const material = rawMaterial({
      vertexShader,
      fragmentShader,
      uniforms: sharedUniforms({
        uSteps: tier.uSteps,
        uEsp: drive.uEsp,
        uEspShape: drive.uEspShape,
        uDrink: drive.uDrink,
        uRipple: drive.uRipple,
        uIceInv: drive.uIceInv,
        uIceDim: drive.uIceDim,
        uS: drive.uS,
      }),
    });
    material.name = "pour-liquid";
    return { geometry, material };
  }, []);
  useEffect(
    () => () => {
      liquid.geometry.dispose();
      liquid.material.dispose();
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
