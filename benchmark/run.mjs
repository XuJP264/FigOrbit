import { readFileSync as read, writeFileSync } from 'node:fs'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { cached, inventory, digest, pdfURL } from './data.js'
import { evaluatePair, pairPanels, summarize, threshold } from './metrics.js'
import { locatePanels } from '../src/detect.js'
import { register } from '../src/match.js'
import { deposits } from '../src/deposits.js'
import { findIds } from '../src/pdb.js'

import { loadModel } from './coordinates.mjs'
async function scan(bytes) {
  const task = getDocument({ data: Uint8Array.from(bytes), isEvalSupported: false, verbosity: 0 })
  try {
    const doc = await task.promise,
      ids = new Set(),
      hits = [],
      records = []
    for (let i = 1; i <= doc.numPages; i++) {
      const text = (await (await doc.getPage(i)).getTextContent()).items.map((t) => t.str).join(' ')
      records.push(...deposits(text, i).map(({ id, page }) => ({ id, page })))
      const found = findIds(text)
      if (found.length) hits.push({ page: i, ids: found })
      found.forEach((id) => ids.add(id))
    }
    return { pages: doc.numPages, ids: [...ids], hits, records }
  } finally {
    await task.destroy()
  }
}
async function run(p) {
  const [cif, pdf] = await Promise.all([cached(p, 'cif'), cached(p, 'pdf')])
  const text = await scan(pdf.raw)
  const model = await loadModel(p, cif.raw)
  const bytes = read(p.image),
    img = await loadImage(bytes)
  if (img.width !== p.size[0] || img.height !== p.size[1])
    throw Error('Unexpected dimensions ' + p.image)
  const cx = createCanvas(...p.size).getContext('2d')
  cx.drawImage(img, 0, 0)
  const panels = locatePanels(cx.getImageData(0, 0, ...p.size))
  const assignments = pairPanels(p.views, panels)
  function estimate(v, i) {
    const base = { ...v, match: assignments[i] ?? null }
    const [, , w, h] = v.rect
    const k = Math.min(1, 1800 / Math.max(w, h))
    let image
    if (k === 1) image = cx.getImageData(...v.rect)
    else {
      const c = createCanvas(Math.round(k * w), Math.round(k * h)),
        context = c.getContext('2d')
      context.drawImage(img, ...v.rect, 0, 0, c.width, c.height)
      image = context.getImageData(0, 0, c.width, c.height)
    }
    try {
      const result = register({ points: model.points, image, hues: [], surface: v.surface })
      return { ...base, ...result }
    } catch (e) {
      if (!/颜色|彩色|色彩|骨架|坐标|轮廓/.test(e.message)) throw e
      return { ...base, poses: [], failure: e.message }
    }
  }
  const views = p.views.map(estimate)
  const control = p.control ? estimate({ ...p.control, surface: false }, -1) : null
  const pairs = p.pairs.map((pair) => evaluatePair(views, pair))
  const result = {
    ...p,
    control,
    pdfUrl: pdfURL(p),
    ...text,
    hashes: { image: digest(bytes), annotation: digest(read(p.file)), cif: cif.hash, pdf: pdf.hash },
    chains: model.groups.map((g) => g.chain),
    points: model.points.length,
    panels,
    views,
    pairs
  }
  model.structure.dispose()
  return result
}
const files = ['match', 'structure', 'pdb', 'detect', 'deposits']
const sourceHashes = Object.fromEntries(files.map((f) => [f, digest(read('src/' + f + '.js'))]))
const papers = []
for (const p of inventory()) {
  console.log(p.pdb, p.figure, p.views.length + ' views')
  papers.push(await run(p))
}
const stats = summarize(papers)
const data = { threshold, sourceHashes, stats, papers }
writeFileSync('benchmark/results.json', JSON.stringify(data, null, 2) + '\n')
console.log(stats)
