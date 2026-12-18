import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

import { pourPlan, pourSteps, pourView, type PourBeatId } from "@/lib/pour-plan";

import { cameraAt, fitDistance, wordSlideAt } from "./choreo";
import { REFRACT_LAYER } from "./shared";

// The beat words, drawn in the studio: cream CS Lamont standing behind the
// glass — so the glass, the ice and the liquid bend them. Each
// word is placed from its own beat's camera (where it should sit on screen,
// how wide), then stays put in 3D: the camera's moves give it parallax. It
// rises through a line mask and leaves upward, with the DOM words' eases.
// The DOM keeps the same words for screen readers (and shows them on low).

const FONT = '400 200px "CS Lamont", "Bricolage Grotesque", sans-serif';

/** the plane the words stand on: behind the glass, in front of the sweep's cove (which would hide their feet) */
const WORD_Z = -1.3;

type Place = { s: number; y: number; width: number };

/** where each word sits in its beat's frame: s to frame it at, centre y (−1..1 of the frame), the text's share of the frame's width */
const PLACE: Record<"portrait" | "landscape", Record<PourBeatId, Place>> = {
  portrait: {
    ice: { s: 160, y: 0.22, width: 0.5 },
    milk: { s: 250, y: 0.4, width: 0.62 },
    espresso: { s: 384, y: 0.62, width: 0.74 },
  },
  landscape: {
    ice: { s: 160, y: 0.16, width: 0.27 },
    milk: { s: 250, y: 0.26, width: 0.33 },
    espresso: { s: 400, y: 0.3, width: 0.46 },
  },
};

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// cream, written as display-exact colour (no tone mapping): AA against the navy
const fragmentShader = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec3 uRow;     // x: row start (v), y: row height (v), z: slide (−1 below → 0 → +1 above)
  uniform vec3 uColor;
  uniform float uDim;
  varying vec2 vUv;
  void main() {
    float y = vUv.y - 1.12 * uRow.z;
    if (y < 0.0 || y > 1.0) discard;
    float a = texture2D(uAtlas, vec2(vUv.x, uRow.x + y * uRow.y)).a;
    if (a < 0.002) discard;
    gl_FragColor = vec4(uColor * uDim, a);
    #include <colorspace_fragment>
  }
`;

type WordMesh = { id: PourBeatId; mesh: THREE.Mesh; material: THREE.ShaderMaterial; aspect: number };

function buildAtlas(width: number) {
  const rowH = Math.round(width * 0.3);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = rowH * pourSteps.length;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2D canvas for the pour's words");
  ctx.font = FONT;
  // one font size for all three (as the DOM's): "espresso", the longest, fills 94% of a row
  const widest = Math.max(...pourSteps.map((st) => ctx.measureText(st.word).width));
  const px = (200 * width * 0.94) / widest;
  ctx.font = FONT.replace("200px", `${px.toFixed(1)}px`);
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const rows = pourSteps.map((st, i) => {
    const m = ctx.measureText(st.word);
    // baseline low in the row: room above for the cap height, below for descenders (the "p")
    ctx.fillText(st.word, width / 2, rowH * i + rowH * 0.74);
    return { id: st.id, textWidth: m.width / width };
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return { texture, rows, rowH, width };
}

const cam = new THREE.Vector3();
const tgt = new THREE.Vector3();
const dir = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** where a beat's camera puts a point of the back wall: centre y share of the frame → world, and the frame's width there */
function placeOnWall(s: number, yShare: number, aspect: number) {
  const pose = cameraAt(s);
  const dist = fitDistance(pose.fitW, pose.fitH, pose.fov, aspect);
  const az = (pose.az * Math.PI) / 180;
  const el = (pose.el * Math.PI) / 180;
  tgt.set(pose.tx, pose.ty, pose.tz);
  cam.set(pose.tx + Math.sin(az) * Math.cos(el) * dist, pose.ty + Math.sin(el) * dist, pose.tz + Math.cos(az) * Math.cos(el) * dist);
  dir.subVectors(tgt, cam).normalize();
  right.crossVectors(dir, UP).normalize();
  up.crossVectors(right, dir);
  const t = Math.tan((pose.fov * Math.PI) / 360);
  // the ray through (0, yShare) of the frame, to the wall plane
  const ray = dir.clone().addScaledVector(up, yShare * t).normalize();
  const k = (WORD_Z - cam.z) / ray.z;
  const point = cam.clone().addScaledVector(ray, k);
  const depth = point.clone().sub(cam).dot(dir);
  const frameWidth = 2 * depth * t * aspect;
  return { point, frameWidth };
}

/** the atlas is drawn once: wait for CS Lamont (never a fallback font baked into the texture) */
export function Words({ atlasWidth }: { atlasWidth: number }) {
  const [ready, setReady] = useState(() => document.fonts.check(FONT));
  useEffect(() => {
    if (ready) return;
    let alive = true;
    const done = () => {
      if (alive) setReady(true);
    };
    document.fonts.load(FONT).then(done, done);
    return () => {
      alive = false;
    };
  }, [ready]);
  return ready ? <WordsInWall atlasWidth={atlasWidth} /> : null;
}

function WordsInWall({ atlasWidth }: { atlasWidth: number }) {
  const size = useThree((s) => s.size);
  const groupRef = useRef<THREE.Group>(null);
  const atlas = useMemo(() => buildAtlas(atlasWidth), [atlasWidth]);
  const words = useMemo<WordMesh[]>(() => {
    const plane = new THREE.PlaneGeometry(1, 1);
    return atlas.rows.map((row, i) => {
      const material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uAtlas: { value: atlas.texture },
          uRow: { value: new THREE.Vector3(1 - (i + 1) / atlas.rows.length, 1 / atlas.rows.length, -1) },
          uColor: { value: new THREE.Color(0xfcf9f2) },
          uDim: { value: 1 },
        },
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(plane, material);
      mesh.renderOrder = -5;
      mesh.frustumCulled = false;
      mesh.layers.enable(REFRACT_LAYER);
      mesh.userData.word = row.id;
      return { id: row.id, mesh, material, aspect: atlas.width / atlas.rowH };
    });
  }, [atlas]);

  useEffect(
    () => () => {
      atlas.texture.dispose();
      for (const w of words) w.material.dispose();
      words[0]?.mesh.geometry.dispose();
    },
    [atlas, words],
  );

  // place each word for this screen's aspect (on mount and on real resizes)
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    for (const w of words) {
      const place = PLACE[aspect < 0.9 ? "portrait" : "landscape"][w.id];
      const { point, frameWidth } = placeOnWall(place.s, place.y, aspect);
      const row = atlas.rows.find((r) => r.id === w.id);
      const textShare = row ? row.textWidth : 1;
      // the row is wider than its text: scale so the TEXT spans the wanted share
      const width = (frameWidth * place.width) / textShare;
      const height = width / w.aspect;
      // never below the floor: the row's lower edge stays above it
      w.mesh.position.set(point.x, Math.max(point.y, height * 0.5 + 0.03), point.z);
      w.mesh.scale.set(width, height, 1);
    }
  }, [size.width, size.height, words, atlas]);

  // per frame through the group's ref (the memo's objects are React's to keep, not ours to mutate)
  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;
    const s = pourView.s;
    for (const child of group.children) {
      const id = child.userData.word as PourBeatId | undefined;
      if (!id) continue;
      const [a, , , d] = pourPlan.words[id];
      const on = s > a - 1 && s < d + 1;
      child.visible = on;
      if (on) ((child as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.uniforms.uRow.value as THREE.Vector3).z = wordSlideAt(s, id);
    }
  });

  return (
    <group ref={groupRef}>
      {words.map((w) => (
        <primitive key={w.id} object={w.mesh} />
      ))}
    </group>
  );
}
