#!/usr/bin/env node
// Private JSON transport for the Python client. One Node process per batch.
// Network and quality overrides can only be enabled by the caller, never by a jobs file.
import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { loadModel } from '../benchmark/coordinates.mjs'
import { normalizeId } from '../src/pdb.js'
import { register } from '../src/match.js'
import { inspectFigure } from '../src/quality.js'
import { analysisData, makeSession, pixels } from '../src/workspace.js'
import { sceneData } from '../src/export.js'

const flags = new Set(process.argv.slice(2))
const maxBytes = 35 * 1024 * 1024
const styles = new Set(['cartoon', 'surface', 'cylinder', 'backbone'])
const help =
  'node scripts/cli.mjs [--fetch] [--allow-schematic] [--scene] < jobs.json\nSee python/README.md for the job format.'
// Preserve a single JSON document on stdout if NGL logs a parser message.
console.log = console.error

function check(ok, message) {
  if (!ok) throw Error(message)
}

async function bytes(path) {
  check(
    typeof path === 'string' && path.length > 0 && !path.includes('\0'),
    'Expected a local file path.'
  )
  const info = await stat(path)
  check(
    info.isFile() && info.size > 0 && info.size <= maxBytes,
    'Expected a nonempty file up to 35 MiB.'
  )
  return readFile(path)
}

async function bounded(stream, limit) {
  const parts = []
  let total = 0
  for await (const chunk of stream) {
    total += chunk.length
    check(total <= limit, 'Input exceeds ' + limit + ' bytes.')
    parts.push(chunk)
  }
  return Buffer.concat(parts)
}

async function coordinates(id, cif) {
  if (cif !== undefined) return bytes(cif)
  for (const name of [
    'data/' + id.toLowerCase() + '.cif',
    'data/' + id.toLowerCase() + '.cif.gz',
    'benchmark/cache/' + id + '.cif.gz'
  ]) {
    try {
      return await bytes(fileURLToPath(new URL('../' + name, import.meta.url)))
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
    }
  }
  check(flags.has('--fetch'), id + ' is unavailable offline. Supply --cif or explicitly enable --fetch.')
  const response = await fetch('https://files.rcsb.org/download/' + id + '.cif', {
    redirect: 'error',
    signal: AbortSignal.timeout(20000)
  })
  check(response.ok, 'RCSB returned HTTP ' + response.status + ' for ' + id)
  return bounded(response.body, maxBytes)
}

// Read dimensions before native decoding. Accept only PNG and JPEG bytes,
// never URLs or SVG with nested resources.
function dimensions(b) {
  if (b.length >= 24 && b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a')
    return [b.readUInt32BE(16), b.readUInt32BE(20)]
  if (b[0] === 255 && b[1] === 216) {
    for (let i = 2; i + 9 < b.length && b[i] === 255;) {
      while (b[i] === 255) i++
      const marker = b[i++]
      if ([0xc0, 0xc1, 0xc2].includes(marker)) return [b.readUInt16BE(i + 5), b.readUInt16BE(i + 3)]
      if (marker === 0xda || i + 2 > b.length) break
      const n = b.readUInt16BE(i)
      if (n < 2) break
      i += n
    }
  }
  throw Error('Expected a PNG or JPEG image.')
}

async function panel(input, id, style, index) {
  const p = typeof input === 'string' ? { path: input } : input
  check(p && Object.keys(p).every((k) => ['path', 'style', 'rect'].includes(k)), 'Invalid panel fields.')
  const format = p.style ?? style
  check(styles.has(format), 'Invalid panel style.')
  const b = await bytes(p.path)
  const [w, h] = dimensions(b)
  check(w > 0 && h > 0 && w * h <= 24000000, 'Images are limited to 24 megapixels.')
  const image = await loadImage(b)
  check(image.width * image.height === w * h, 'Decoded image dimensions differ from header.')
  const rect = p.rect ?? [0, 0, image.width, image.height]
  check(
    Array.isArray(rect) && rect.length === 4 && rect.every(Number.isSafeInteger),
    'Expected [left,top,width,height].'
  )
  const [x, y, width, height] = rect
  check(
    x >= 0 &&
      y >= 0 &&
      width > 0 &&
      height > 0 &&
      x + width <= image.width &&
      y + height <= image.height,
    'Crop outside image.'
  )
  const k = Math.min(1, 1800 / Math.max(width, height))
  const canvas = createCanvas(Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k)))
  canvas.getContext('2d').drawImage(image, ...rect, 0, 0, canvas.width, canvas.height)
  const decoded = pixels(canvas)
  const quality = inspectFigure(decoded)
  if (quality.level === 'reject' && !(quality.canOverride && flags.has('--allow-schematic')))
    throw Error('Panel ' + (index + 1) + ' [' + quality.code + '] ' + quality.reason)
  quality.overridden = quality.level === 'reject'
  // Compare decoded pixels, including copies of the same crop in different files.
  const digest = createHash('sha256').update(decoded.data).digest('hex')
  return { id, canvas, quality, style: format, digest }
}

async function firstScene(model, analysis) {
  const { MVSData } = await import('molstar/lib/commonjs/extensions/mvs/mvs-data.js')
  const view = analysis.views[0]
  const { r } = view.candidates[view.selected]
  const c = view.center
  // A bounding sphere frames all representative atoms without a browser viewport.
  let radius = 0
  for (const [x, y, z] of model.points)
    radius = Math.max(radius, Math.hypot(x - c[0], y - c[1], z - c[2]))
  const matrix = new NGL.Matrix4().set(
    -r[0],
    -r[1],
    -r[2],
    0,
    r[3],
    r[4],
    r[5],
    0,
    -r[6],
    -r[7],
    -r[8],
    0,
    0,
    0,
    0,
    1
  )
  const scene = sceneData({
    model,
    style: view.style,
    focus: -1,
    showLabels: false,
    ctrl: {
      position: { toArray: () => c.map((x) => -x) },
      getCanvasScaleFactor: () => 2.2 * radius + 10
    },
    v: { rotationGroup: { matrix }, height: 1 }
  })
  const issues = MVSData.validationIssues(scene, { noExtra: true })
  check(!issues?.length, 'Invalid MolViewSpec scene: ' + issues?.join(', '))
  return scene
}

async function match(job) {
  check(
    job && Object.keys(job).every((k) => ['pdb', 'cif', 'panels', 'angles', 'style'].includes(k)),
    'Invalid job fields.'
  )
  const { pdb, cif, panels, angles = [], style = 'cartoon' } = job
  check((pdb === undefined) !== (cif === undefined), 'Supply exactly one of pdb or cif.')
  const id = cif !== undefined ? 'LOCAL' : typeof pdb === 'string' && normalizeId(pdb)
  check(id, 'Invalid PDB identifier.')
  check(!flags.has('--scene') || cif === undefined, 'MVSJ requires a public PDB identifier.')
  check(styles.has(style), 'Invalid style.')
  check(Array.isArray(panels) && panels.length > 0 && panels.length <= 3, 'Expected 1–3 panels.')
  check(
    Array.isArray(angles) &&
      angles.length === panels.length - 1 &&
      angles.every((n) => Number.isFinite(n) && n >= 0 && n <= 180),
    'Supply one angle in [0,180] per adjacent pair.'
  )
  const items = []
  for (const [index, p] of panels.entries()) items.push(await panel(p, id, style, index))
  check(
    new Set(items.map((item) => item.digest)).size === items.length,
    '[duplicate] Select different panels.'
  )
  const raw = await coordinates(id, cif)
  const data = raw[0] === 31 && raw[1] === 139 ? gunzipSync(raw, { maxOutputLength: maxBytes }) : raw
  check(
    data.includes('_atom_site.Cartn_x') && data.includes('_atom_site.Cartn_z'),
    'Expected mmCIF atom coordinates.'
  )
  const model = await loadModel({ pdb: id }, data)
  try {
    const results = items.map((item) =>
      register({
        points: model.points,
        image: pixels(item.canvas),
        hues: model.known ? model.groups.map((g) => g.hue) : [],
        surface: item.style === 'surface'
      })
    )
    const session = makeSession(model, items, results, angles)
    session.colors(0).forEach(({ color }, i) => {
      model.groups[i].color = color
    })
    const analysis = analysisData(session)
    if (flags.has('--scene')) analysis.scene = await firstScene(model, analysis)
    return analysis
  } finally {
    model.structure.dispose()
  }
}

async function main() {
  if (flags.has('--help')) return process.stdout.write(help + '\n')
  check(
    [...flags].every((f) => ['--scene', '--allow-schematic', '--fetch'].includes(f)),
    help
  )
  const jobs = JSON.parse((await bounded(process.stdin, 1024 * 1024)).toString('utf8'))
  check(Array.isArray(jobs) && jobs.length > 0 && jobs.length <= 100, 'Expected an array of 1–100 jobs.')
  const output = []
  for (const job of jobs) {
    try {
      output.push({ ok: true, result: await match(job) })
    } catch (e) {
      output.push({ ok: false, error: e.message || String(e) })
    }
  }
  process.stdout.write(JSON.stringify(output) + '\n')
}

main().catch((e) => {
  console.error(e.message)
  process.exitCode = 2
})
