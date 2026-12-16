// Build the pour scene's scroll-scrubbed frame sequences from the stock clips
// in source-assets/video (see the cafe-media skill, §5, and CREDITS.md).
// Run: npm run assets:pour   (needs ffmpeg on PATH: winget install Gyan.FFmpeg)
//
// Three clips, one journey: ice → milk → espresso. Each clip is trimmed,
// resampled to a fixed number of frames, cropped per format, graded toward one
// look (cream highlights, navy-leaning shadows) and encoded as WebP with sharp.
//
//   public/assets/pour/phone/     720 × 1280 (9:16, the full vertical shot)
//   public/assets/pour/desktop/  1600 × 900  (16:9 bands that follow the action)
//   public/assets/pour/stills/   3 key stills per format, for reduced motion
//
// Frame 0 of each set is `poster.webp` (the first thing the player loads: the
// dive's match cut lands on it); frames 1…N-1 are f-001.webp …
// The cuts between clips are hidden under the scene's liquid wipes, so the
// beat boundaries are written to src/data/pour-frames.ts for the player.

import { spawn } from "node:child_process";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "source-assets", "video");
const OUT = path.join(ROOT, "public", "assets", "pour");
const MANIFEST = path.join(ROOT, "src", "data", "pour-frames.ts");
const TMP = path.join(tmpdir(), "seemore-pour-frames");

const SETS = {
  phone: { width: 720, height: 1280, budget: 4 * 1024 * 1024 },
  desktop: { width: 1600, height: 900, budget: 8 * 1024 * 1024 },
};
const STILL_QUALITY = 74;

// one look for three shoots: navy in the shadows, warm cream in the highlights
const GRADE = {
  ice: "colorbalance=rs=-0.05:gs=-0.01:bs=0.07:rm=0.02:bm=-0.02:rh=0.02:gh=0.01:bh=-0.03,eq=contrast=1.06:saturation=0.92",
  milk: "colorbalance=rm=0.01:bm=-0.02:rh=0.015:gh=0.005:bh=-0.035,eq=saturation=0.85",
  espresso: "colorbalance=rs=-0.03:bs=0.04:rm=0.03:bm=-0.03:rh=0.02:gh=0.01:bh=-0.03,eq=contrast=1.05",
};

const denoise = (crop) => `hqdn3d=${crop.denoise}:${crop.denoise}:0:0`;

/** smoothstep of u in [0,1], as an ffmpeg expression */
const ease = (u) => `(3*pow(${u},2)-2*pow(${u},3))`;

/**
 * Each beat: a trimmed range of one clip, its frame count, and a crop per set.
 * Crops are in source pixels. A desktop crop may pan (y0 → y1) over `pan`,
 * a [from, to] fraction of the beat, eased.
 * `focus` is where the glass sits in the cropped frame (0–1): the player keeps
 * it in view when a screen crops the frame further, and aims the match cut at it.
 */
const BEATS = [
  {
    id: "ice",
    file: "pexels-14461053-adding-ice-cubes-to-glass.mp4", // 2160×3840, 25 fps
    start: 0.6,
    end: 4.0,
    frames: 28,
    phone: { w: 2160, h: 3840, x: 0, y: 0, focus: { x: 0.54, y: 0.6 }, quality: 42, denoise: 8 },
    // the scoop and the glass do not fit one 16:9 band: follow the ice down into the glass
    desktop: { w: 2160, h: 1215, x: 0, y: 760, y1: 1300, pan: [0.3, 1], focus: { x: 0.52, y: 0.74 }, quality: 70, denoise: 3 },
    still: 3.0,
  },
  {
    id: "milk",
    file: "pexels-12755440-pouring-milk-in-a-tall-glass-with-ice-cubes.mp4", // 1920×1080, 25 fps
    start: 0.3,
    end: 5.0,
    frames: 40,
    phone: { w: 608, h: 1080, x: 871, y: 0, focus: { x: 0.5, y: 0.5 }, quality: 66, denoise: 1.5 },
    desktop: { w: 1920, h: 1080, x: 0, y: 0, focus: { x: 0.61, y: 0.5 }, quality: 74, denoise: 1.5 },
    still: 4.4,
  },
  {
    id: "espresso",
    file: "pexels-38022147-iced-coffee-latte-in-sunlit-room.mp4", // 2160×3840, 30 fps
    start: 4.6,
    end: 9.2,
    frames: 46,
    phone: { w: 2160, h: 3840, x: 0, y: 0, focus: { x: 0.49, y: 0.62 }, quality: 46, denoise: 5 },
    desktop: { w: 2160, h: 1215, x: 0, y: 1075, y1: 1900, pan: [0.42, 1], focus: { x: 0.45, y: 0.5 }, quality: 72, denoise: 2.5 },
    still: 9.0,
  },
];

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}\n${err}`))));
  });
}

function cropFilter(crop, duration) {
  const { w, h, x, y } = crop;
  if (crop.y1 === undefined) return `crop=${w}:${h}:${x}:${y}`;
  const [from, to] = crop.pan ?? [0, 1];
  const u = `clip((t-${from * duration})/${(to - from) * duration},0,1)`;
  return `crop=${w}:${h}:${x}:'${y}+${crop.y1 - y}*${ease(u)}'`;
}

/** ffmpeg: trim, resample to `frames`, crop, scale, grade → PNGs in dir */
async function extract(beat, setName, dir) {
  const set = SETS[setName];
  const duration = beat.end - beat.start;
  const vf = [
    `fps=${beat.frames / duration}`,
    cropFilter(beat[setName], duration),
    `scale=${set.width}:${set.height}:flags=lanczos`,
    GRADE[beat.id],
    // a spatial denoise: sensor noise and fine table texture cost bytes; the page adds its own grain
    denoise(beat[setName]),
    "format=rgb24",
  ].join(",");
  await mkdir(dir, { recursive: true });
  await run("ffmpeg", [
    "-v", "error", "-y",
    "-ss", String(beat.start), "-t", String(duration),
    "-i", path.join(SRC, beat.file),
    "-vf", vf,
    "-frames:v", String(beat.frames),
    path.join(dir, "%03d.png"),
  ]);
  const files = (await readdir(dir)).filter((f) => f.endsWith(".png")).sort();
  if (files.length !== beat.frames) {
    throw new Error(`${beat.id}/${setName}: expected ${beat.frames} frames, got ${files.length}`);
  }
  return files.map((f) => path.join(dir, f));
}

async function extractStill(beat, setName, file) {
  const set = SETS[setName];
  const duration = beat.end - beat.start;
  // the still uses the same crop as the sequence at that moment (pan included)
  const c = beat[setName];
  let y = c.y;
  if (c.y1 !== undefined) {
    const [from, to] = c.pan ?? [0, 1];
    const u = Math.min(1, Math.max(0, ((beat.still - beat.start) / duration - from) / (to - from)));
    y = Math.round(c.y + (c.y1 - c.y) * (3 * u * u - 2 * u * u * u));
  }
  const crop = `crop=${c.w}:${c.h}:${c.x}:${y}`;
  await run("ffmpeg", [
    "-v", "error", "-y",
    "-ss", String(beat.still),
    "-i", path.join(SRC, beat.file),
    "-frames:v", "1",
    "-vf", [crop, `scale=${set.width}:${set.height}:flags=lanczos`, GRADE[beat.id], denoise(c), "format=rgb24"].join(","),
    file,
  ]);
}

async function main() {
  await rm(TMP, { recursive: true, force: true });
  await rm(OUT, { recursive: true, force: true });

  const report = {};
  const beatRanges = {};
  const focus = { phone: [], desktop: [] };

  for (const [setName, set] of Object.entries(SETS)) {
    const outDir = path.join(OUT, setName);
    await mkdir(outDir, { recursive: true });
    let index = 0;
    let bytes = 0;
    let largest = 0;
    for (const beat of BEATS) {
      const pngs = await extract(beat, setName, path.join(TMP, setName, beat.id));
      beatRanges[beat.id] = [index, index + beat.frames - 1];
      focus[setName].push(beat[setName].focus);
      for (const png of pngs) {
        const name = index === 0 ? "poster.webp" : `f-${String(index).padStart(3, "0")}.webp`;
        const file = path.join(outDir, name);
        // frame 0 is encoded like every other frame of its beat: it is a frame,
        // seen for a moment inside the lens, not a still that is looked at
        await sharp(png).webp({ quality: beat[setName].quality, effort: 6, smartSubsample: true }).toFile(file);
        const size = (await stat(file)).size;
        bytes += size;
        largest = Math.max(largest, size);
        index++;
      }
    }
    report[setName] = { frames: index, bytes, largest };
    const ok = bytes <= set.budget ? "ok" : "OVER BUDGET";
    console.log(
      `${setName}: ${index} frames, ${(bytes / 1024 / 1024).toFixed(2)} MB (avg ${(bytes / index / 1024).toFixed(1)} KB, largest ${(largest / 1024).toFixed(1)} KB) — ${ok}`,
    );
  }

  // reduced motion: three key stills per format
  const stillsDir = path.join(OUT, "stills");
  await mkdir(stillsDir, { recursive: true });
  const stillBytes = {};
  for (const beat of BEATS) {
    for (const setName of Object.keys(SETS)) {
      const png = path.join(TMP, `still-${beat.id}-${setName}.png`);
      await extractStill(beat, setName, png);
      const file = path.join(stillsDir, `${beat.id}-${setName}.webp`);
      await sharp(png).webp({ quality: STILL_QUALITY, effort: 6, smartSubsample: true }).toFile(file);
      stillBytes[`${beat.id}-${setName}`] = (await stat(file)).size;
    }
  }
  console.log(
    "stills:",
    Object.entries(stillBytes)
      .map(([k, v]) => `${k} ${(v / 1024).toFixed(0)} KB`)
      .join(", "),
  );

  const count = BEATS.reduce((n, b) => n + b.frames, 0);
  const ts = `// GENERATED by scripts/pour-frames.mjs — do not edit by hand. Run \`npm run assets:pour\`.
// The pour's frame sequences (public/assets/pour). Frame 0 of each set is poster.webp.

export type PourBeat = "ice" | "milk" | "espresso";
export type PourSetName = "phone" | "desktop";
export type PourFocus = { readonly x: number; readonly y: number };

export const pourFrames = {
  count: ${count},
  /** first and last frame index of each beat; the cuts between them hide under the liquid wipes */
  beats: ${JSON.stringify(beatRanges)},
  sets: {
${Object.entries(SETS)
  .map(
    ([name, set]) =>
      `    ${name}: { dir: "/assets/pour/${name}", width: ${set.width}, height: ${set.height}, bytes: ${report[name].bytes}, focus: ${JSON.stringify(focus[name])} },`,
  )
  .join("\n")}
  },
} as const satisfies {
  count: number;
  beats: Record<PourBeat, readonly [number, number]>;
  sets: Record<PourSetName, { dir: string; width: number; height: number; bytes: number; focus: readonly PourFocus[] }>;
};

/** the reduced-motion key stills, one per beat and format */
export const pourStills = {
  dir: "/assets/pour/stills",
  phone: { width: ${SETS.phone.width}, height: ${SETS.phone.height} },
  desktop: { width: ${SETS.desktop.width}, height: ${SETS.desktop.height} },
} as const;
`;
  await writeFile(MANIFEST, ts);
  await rm(TMP, { recursive: true, force: true });
  console.log(`wrote ${path.relative(ROOT, MANIFEST)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
