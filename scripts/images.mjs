// Build shipped images from source-assets (see the cafe-media skill).
// Run: npm run assets:images
//
// - Product cut-outs: trim the empty transparent space, then 480 and 960 wide,
//   AVIF (q55) + WebP (q75), transparency kept → public/assets/products/
// - Goat figurine photo → public/assets/brand/ (temporary hero poster)
// - Writes src/data/image-manifest.ts with the real widths/heights of every file,
//   so <ProductImage> can emit honest srcset descriptors and width/height.
//
// No enlargement beyond the smallest width: a target width larger than the
// source is clamped to the source width, and dropped if that adds < 20% pixels.
// Today's cut-outs are 425–555 px wide after trimming, so only 480 ships; put
// larger originals in source-assets/products/ and 960 appears with no code change.

import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "source-assets");
const OUT = path.join(ROOT, "public", "assets");
const MANIFEST = path.join(ROOT, "src", "data", "image-manifest.ts");

const TARGET_WIDTHS = [480, 960];
const BUDGET = { product480: 60 * 1024, poster: 150 * 1024 };

/** widths we can produce honestly from a source this wide */
function widthsFor(sourceWidth) {
  // the smallest width is always produced (slight upscale allowed) so every
  // product has the same base file; larger widths never exceed the source and
  // are skipped unless they add real pixels (≥ 1.2× the previous width)
  const out = [TARGET_WIDTHS[0]];
  for (const w of TARGET_WIDTHS.slice(1)) {
    const clamped = Math.min(w, sourceWidth);
    if (clamped >= out.at(-1) * 1.2) out.push(clamped);
  }
  return out;
}

async function encode(pipeline, base) {
  const avif = `${base}.avif`;
  const webp = `${base}.webp`;
  await pipeline.clone().avif({ quality: 55, effort: 6 }).toFile(avif);
  await pipeline.clone().webp({ quality: 75, alphaQuality: 90, effort: 6 }).toFile(webp);
  return { avif: (await stat(avif)).size, webp: (await stat(webp)).size };
}

async function buildSet({ input, outDir, slug, trim }) {
  // trim on a clean buffer first so the resize works on the trimmed size
  const source = trim
    ? await sharp(input).trim({ threshold: 1 }).png().toBuffer()
    : await sharp(input).png().toBuffer();
  const meta = await sharp(source).metadata();
  const files = [];
  for (const width of widthsFor(meta.width)) {
    const height = Math.round((meta.height * width) / meta.width);
    const pipeline = sharp(source).resize({ width, kernel: "lanczos3" });
    const sizes = await encode(pipeline, path.join(outDir, `${slug}-${width}`));
    files.push({ width, height, ...sizes });
  }
  return { slug, sourceWidth: meta.width, sourceHeight: meta.height, files };
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

async function main() {
  const productsOut = path.join(OUT, "products");
  const brandOut = path.join(OUT, "brand");
  // regenerate from scratch so stale widths never linger
  await rm(productsOut, { recursive: true, force: true });
  await mkdir(productsOut, { recursive: true });
  await mkdir(brandOut, { recursive: true });
  for (const f of await readdir(brandOut)) {
    if (f.startsWith("goat-figurine-")) await rm(path.join(brandOut, f));
  }

  const productFiles = (await readdir(path.join(SRC, "products")))
    .filter((f) => f.endsWith(".png"))
    .sort();

  const products = [];
  for (const file of productFiles) {
    products.push(
      await buildSet({
        input: path.join(SRC, "products", file),
        outDir: productsOut,
        slug: path.basename(file, ".png"),
        trim: true,
      }),
    );
  }

  const poster = await buildSet({
    input: path.join(SRC, "brand", "goat-figurine.png"),
    outDir: brandOut,
    slug: "goat-figurine",
    trim: false,
  });

  // ---- size table ----------------------------------------------------------
  const rows = [];
  let over = 0;
  for (const set of [...products, poster]) {
    for (const f of set.files) {
      const isPoster = set === poster;
      const budget = isPoster ? BUDGET.poster : f.width === 480 ? BUDGET.product480 : null;
      const worst = Math.max(f.avif, f.webp);
      const ok = budget == null ? "—" : worst <= budget ? "ok" : "OVER";
      if (ok === "OVER") over++;
      rows.push([`${set.slug}-${f.width}`, `${f.width}×${f.height}`, kb(f.avif), kb(f.webp), ok]);
    }
  }
  const head = ["file", "size", "avif", "webp", "budget"];
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (r) => r.map((c, i) => c.padEnd(widths[i])).join("  ");
  console.log(line(head));
  console.log(widths.map((w) => "-".repeat(w)).join("  "));
  rows.forEach((r) => console.log(line(r)));

  // ---- manifest ------------------------------------------------------------
  const entry = (set) =>
    `  ${JSON.stringify(set.slug)}: [${set.files
      .map((f) => `{ width: ${f.width}, height: ${f.height} }`)
      .join(", ")}],`;
  const ts = `// GENERATED by scripts/images.mjs — do not edit by hand. Run \`npm run assets:images\`.
// Each entry lists the widths that exist in public/assets/, smallest first.

export type ImageVariant = { width: number; height: number };

export const productImages = {
${products.map(entry).join("\n")}
} as const satisfies Record<string, readonly ImageVariant[]>;

export type ProductImageSlug = keyof typeof productImages;

export const posterImages = {
${entry(poster)}
} as const satisfies Record<string, readonly ImageVariant[]>;
`;
  await writeFile(MANIFEST, ts);
  console.log(`\nmanifest → ${path.relative(ROOT, MANIFEST)}`);

  if (over > 0) {
    console.error(`\n${over} file(s) over budget`);
    process.exitCode = 1;
  }
}

await main();
