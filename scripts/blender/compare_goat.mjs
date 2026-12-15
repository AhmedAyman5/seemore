// Side-by-side review sheets: each GOAT render next to the matching reference.
//   node scripts/blender/compare_goat.mjs <rendersDir> <outDir> <roundLabel> [--pairs]
// Writes <outDir>/<roundLabel>-sheet.jpg, and with --pairs one PNG per comparison.
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const [rendersDir, outDir, label = 'round', ...flags] = process.argv.slice(2)
if (!rendersDir || !outDir) {
  console.error('usage: node scripts/blender/compare_goat.mjs <rendersDir> <outDir> <roundLabel> [--pairs]')
  process.exit(1)
}
const writePairs = flags.includes('--pairs')
const REF = 'source-assets/reference/goat/Screenshot 2026-12-14 '
const PHOTO = 'source-assets/brand/goat-figurine.png'
const PHOTO_HEAD = { file: PHOTO, crop: { left: 110, top: 35, width: 200, height: 170 } }
const CREAM = '#FCF9F2'
const INK = '#234A83'
const H = 560

const sets = [
  { key: 'threequarter', title: '3/4 front-left — figurine photo (truth) vs render', refs: [{ file: PHOTO }], renders: ['threequarter'] },
  { key: 'front', title: 'front — AI reconstruction (textured) vs render', refs: [{ file: `${REF}031939.png` }], renders: ['front'] },
  { key: 'side', title: 'side (goat’s right) — AI reconstruction vs render', refs: [{ file: `${REF}031957.png` }, { file: `${REF}031821.png` }], renders: ['side'] },
  { key: 'back', title: 'back (tail end) — AI reconstruction vs render', refs: [{ file: `${REF}032015.png` }], renders: ['back'] },
  { key: 'headend', title: 'head end — AI reconstruction vs render', refs: [{ file: `${REF}032006.png` }], renders: ['headend'] },
  { key: 'head', title: 'head close-up — figurine photo vs render', refs: [PHOTO_HEAD], renders: ['head'] },
  { key: 'head-turn', title: 'head yaw −35° / rest / +35° (photo for reference)', refs: [PHOTO_HEAD], renders: ['head_yaw_neg', 'head', 'head_yaw_pos'] },
  { key: 'neck-test', title: 'neck joint at the extremes: yaw ±35° × pitch ±15°', refs: [], renders: ['neck_yp_pp', 'neck_yp_pn', 'neck_yn_pp', 'neck_yn_pn'] },
  { key: 'finale', title: 'footer finale: shades off — designed eyes', refs: [PHOTO_HEAD], renders: ['finale'] },
  { key: 'raise', title: 'arm raised 12° at the shoulder (pivot check)', refs: [], renders: ['raise'] },
]

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

async function tile({ file, crop }, caption, height = H) {
  let img = sharp(file)
  if (crop) img = img.extract(crop)
  const buf = await img.resize({ height, fit: 'inside' }).png().toBuffer()
  const meta = await sharp(buf).metadata()
  const bar = Buffer.from(
    `<svg width="${meta.width}" height="34"><rect width="100%" height="100%" fill="${CREAM}"/>` +
      `<text x="10" y="23" font-family="Segoe UI, Arial, sans-serif" font-size="17" fill="${INK}">${esc(caption)}</text></svg>`,
  )
  return sharp({ create: { width: meta.width, height: height + 34, channels: 3, background: CREAM } })
    .composite([{ input: bar, top: 0, left: 0 }, { input: buf, top: 34, left: 0 }])
    .png()
    .toBuffer()
}

async function row(set) {
  const tiles = []
  for (const r of set.refs) tiles.push(await tile(r, `reference · ${path.basename(r.file)}`))
  for (const name of set.renders) {
    const f = path.join(rendersDir, `${name}.png`)
    if (fs.existsSync(f)) tiles.push(await tile({ file: f }, `render · ${name}`, set.renders.length > 2 ? 420 : H))
  }
  if (!tiles.length) return null
  const metas = await Promise.all(tiles.map((t) => sharp(t).metadata()))
  const gap = 12
  const width = metas.reduce((a, m) => a + m.width, 0) + gap * (tiles.length + 1)
  const height = Math.max(...metas.map((m) => m.height)) + 60
  const head = Buffer.from(
    `<svg width="${width}" height="48"><rect width="100%" height="100%" fill="${INK}"/>` +
      `<text x="14" y="32" font-family="Segoe UI, Arial, sans-serif" font-size="22" fill="${CREAM}">${esc(`${label} · ${set.title}`)}</text></svg>`,
  )
  let x = gap
  const comps = [{ input: head, top: 0, left: 0 }]
  tiles.forEach((t, i) => {
    comps.push({ input: t, top: 54, left: x })
    x += metas[i].width + gap
  })
  return sharp({ create: { width, height, channels: 3, background: CREAM } }).composite(comps).png().toBuffer()
}

fs.mkdirSync(outDir, { recursive: true })
const rows = []
for (const set of sets) {
  const r = await row(set)
  if (!r) continue
  rows.push(r)
  if (writePairs) await sharp(r).png({ compressionLevel: 9 }).toFile(path.join(outDir, `${set.key}.png`))
}
// sheet: rows stacked, scaled to a common width
const W = 2000
const scaled = await Promise.all(rows.map((r) => sharp(r).resize({ width: W, fit: 'inside', withoutEnlargement: true }).png().toBuffer()))
const ms = await Promise.all(scaled.map((r) => sharp(r).metadata()))
const total = ms.reduce((a, m) => a + m.height + 10, 0)
let y = 0
const comps = scaled.map((r, i) => {
  const c = { input: r, top: y, left: 0 }
  y += ms[i].height + 10
  return c
})
const sheet = path.join(outDir, `${label}-sheet.jpg`)
await sharp({ create: { width: W, height: total, channels: 3, background: '#ffffff' } })
  .composite(comps)
  .jpeg({ quality: 82, mozjpeg: true })
  .toFile(sheet)
console.log('wrote', sheet, writePairs ? `and ${rows.length} pair images` : '')
