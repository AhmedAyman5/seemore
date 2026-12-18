// GLSL shared by the pour's shaders (all ours, written for this scene).
//
// The studio is analytic: the backdrop shader lights the sweep with it, and
// the glass, the ice, the liquid and the drops reflect the very same light
// cards through studioEnv(), so every highlight sits where a card is. No HDR,
// no cube map, no download. World space: the glass stands at the origin on
// the floor (y = 0); the camera looks from +z toward −z.

/** uniforms every pour shader shares (the same objects, updated once per frame) */
export const SHARED_PARS = /* glsl */ `
  uniform vec4 uLights;   // dimmers 0..1: key, rims, top, studio ambient
  uniform vec4 uSweep;    // a vertical strip light crossing the set: x azimuth (rad), y strength, z width
  uniform vec4 uViewport; // the View's viewport in drawing-buffer px (x, y, w, h)
  uniform float uDither;  // 1 = add the dither (screen), 0 = not (the refraction buffer)
`;

export const NOISE = /* glsl */ `
  // a small hash, then quintic gradient noise (range about −0.75..0.75)
  vec3 pourHash3(vec3 p) {
    p = fract(p * vec3(0.1031, 0.11369, 0.13787));
    p += dot(p, p.yzx + 19.19);
    return -1.0 + 2.0 * fract(vec3((p.x + p.y) * p.z, (p.x + p.z) * p.y, (p.y + p.z) * p.x));
  }
  float gnoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = dot(pourHash3(i), f);
    float b = dot(pourHash3(i + vec3(1, 0, 0)), f - vec3(1, 0, 0));
    float c = dot(pourHash3(i + vec3(0, 1, 0)), f - vec3(0, 1, 0));
    float d = dot(pourHash3(i + vec3(1, 1, 0)), f - vec3(1, 1, 0));
    float e = dot(pourHash3(i + vec3(0, 0, 1)), f - vec3(0, 0, 1));
    float g = dot(pourHash3(i + vec3(1, 0, 1)), f - vec3(1, 0, 1));
    float h = dot(pourHash3(i + vec3(0, 1, 1)), f - vec3(0, 1, 1));
    float k = dot(pourHash3(i + vec3(1, 1, 1)), f - vec3(1, 1, 1));
    return mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z);
  }
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
`;

/** interleaved gradient noise: ±half a step of 8-bit, so no gradient bands */
export const DITHER = /* glsl */ `
  vec3 pourDither(vec3 c) {
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    return c + (n - 0.5) / 255.0 * uDither;
  }
`;

/**
 * The light cards, as directions from the set (the same layout lights the
 * backdrop in studio.tsx): a big cream soft box front-left and high, two thin
 * cool strips behind (they draw the glass's edges), a round top light (the
 * liquid's surface), a low warm card front-right (the floor's sheen) and the
 * moving sweep strip.
 */
export const STUDIO = /* glsl */ `
  const vec3 KEY_DIR = vec3(-0.5306, 0.6061, 0.5926);
  const vec3 RIM_L_DIR = vec3(-0.8, 0.28, -0.53);
  const vec3 RIM_R_DIR = vec3(0.82, 0.24, -0.52);
  // a low warm card front-right (sheen down the right of round things) and a wide soft card high behind
  // the set (the liquid's surface and the tops of the ice catch it at grazing angles)
  const vec3 LOW_DIR = vec3(0.5741, -0.2079, 0.7919);
  const vec3 BACK_DIR = vec3(0.0, 0.3162, -0.9487);
  const vec3 KEY_COLOR = vec3(1.0, 0.95, 0.88);
  const vec3 RIM_COLOR = vec3(0.78, 0.88, 1.0);
  const vec3 NAVY_LIN = vec3(0.0040, 0.0742, 0.2159);

  // a soft rectangle of light seen in direction d (fwd = its centre)
  float softRect(vec3 d, vec3 fwd, vec2 halfSize, float soft) {
    float f = dot(d, fwd);
    if (f <= 0.0) return 0.0;
    vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
    vec3 up = cross(right, fwd);
    vec2 q = vec2(dot(d, right), dot(d, up)) / f;
    vec2 e = abs(q) - halfSize;
    return (1.0 - smoothstep(-soft, soft, e.x)) * (1.0 - smoothstep(-soft, soft, e.y));
  }

  // radiance of the studio in direction d (linear, before exposure); rough 0..1 blurs the cards
  vec3 studioEnv(vec3 d, float rough) {
    float soft = 0.015 + rough * 0.5;
    float k = 1.0 / (1.0 + rough * 3.0);
    // the sweep around: navy, darker toward the floor and the dark top
    float h = d.y;
    vec3 col = NAVY_LIN * (0.35 + 0.65 * smoothstep(-0.6, 0.05, h)) * (1.0 - 0.75 * smoothstep(0.1, 0.85, h));
    col *= 0.55 * uLights.w;
    // key soft box (wide, a little rounded at the corners by its softness)
    col += KEY_COLOR * (5.5 * k * uLights.x) * softRect(d, KEY_DIR, vec2(0.42, 0.55), soft + 0.04);
    // two rim strips
    col += RIM_COLOR * (7.0 * k * uLights.y) * softRect(d, RIM_L_DIR, vec2(0.07, 0.85), soft);
    col += RIM_COLOR * (5.5 * k * uLights.y) * softRect(d, RIM_R_DIR, vec2(0.06, 0.85), soft);
    // the low warm card and the soft back card
    col += vec3(1.0, 0.9, 0.78) * (1.1 * k * uLights.x) * softRect(d, LOW_DIR, vec2(0.55, 0.26), soft + 0.08);
    col += vec3(0.92, 0.95, 1.0) * (0.9 * k * uLights.z) * softRect(d, BACK_DIR, vec2(1.1, 0.35), soft + 0.25);
    // round top light (a disc about 20° across, straight up)
    col += vec3(1.0, 0.98, 0.95) * (2.6 * k * uLights.z) * smoothstep(0.93 - soft, 0.95 + soft * 0.5, h);
    // the moving strip (the light sweep)
    if (uSweep.y > 0.0) {
      vec3 sd = normalize(vec3(sin(uSweep.x), 0.12, cos(uSweep.x)));
      col += vec3(1.0, 0.97, 0.92) * (10.0 * k * uSweep.y) * softRect(d, sd, vec2(uSweep.z, 1.1), soft);
    }
    return col;
  }

  float fresnelSchlick(float cosT, float f0) {
    return f0 + (1.0 - f0) * pow(1.0 - cosT, 5.0);
  }

  // where this fragment is inside the View, 0..1 (for the refraction buffer)
  vec2 viewUv() {
    return (gl_FragCoord.xy - uViewport.xy) / uViewport.zw;
  }
`;

/** the shared vertex shader for meshes that only need world position and normal */
export const WORLD_VERTEX = /* glsl */ `
  varying vec3 vPos;
  varying vec3 vNrm;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPos = world.xyz;
    vNrm = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/**
 * Milk: a satin body that scatters light deep inside it. Wrapped key (light
 * bleeds past the terminator), the round top light, a blurred image of the
 * cards as fill, and a little light through thin parts (the stream's edges,
 * the splash's sheet) from the rims behind. Needs STUDIO.
 */
export const MILK = /* glsl */ `
  const vec3 MILK_ALBEDO = vec3(0.82, 0.79, 0.735);
  vec3 milkIrradiance(vec3 N, vec3 V, float thin) {
    // deep scattering: the key wraps far past the terminator
    float key = max((dot(N, KEY_DIR) + 0.4) / 1.4, 0.0);
    float top = max((N.y + 0.6) / 1.6, 0.0);
    float low = max((dot(N, LOW_DIR) + 0.3) / 1.3, 0.0);
    vec3 light = KEY_COLOR * (0.86 * key * uLights.x)
      + vec3(1.0, 0.98, 0.95) * (0.3 * top * uLights.z)
      + vec3(1.0, 0.9, 0.78) * (0.14 * low * uLights.x)
      + studioEnv(N, 0.85) * 0.08
      + NAVY_LIN * 0.22 * uLights.w;
    // the rims shine through where it is thin
    float back = max(dot(-V, normalize(RIM_L_DIR + RIM_R_DIR)), 0.0);
    light += RIM_COLOR * (0.25 + 0.6 * back) * thin * uLights.y * 0.5;
    return light;
  }
  vec3 milkLight(vec3 N, vec3 V, float thin) {
    return MILK_ALBEDO * milkIrradiance(N, V, thin);
  }
`;
