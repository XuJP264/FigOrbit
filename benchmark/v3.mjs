// Enrich frozen independent candidates without sending reference angles to the
// original search. Take colors from the full-quality paper, not the HTML preview.
import { execFileSync } from 'node:child_process'
import { readFileSync as read, writeFileSync } from 'node:fs'
import { loadImage, createCanvas } from '@napi-rs/canvas'
import { loadModel } from './coordinates.mjs'
import { cached, digest } from './data.js'
import { inferColors } from '../src/colors.js'

const run = (file) =>
  JSON.parse(
    execFileSync(process.execPath, ['benchmark/' + file + '.mjs', '--json'], {
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024
    })
  )
const source = read('benchmark/results.json')
const baseline = JSON.parse(source)
const replay = run('joint')
const quality = run('quality')
const hashes = Object.fromEntries(
  [
    'src/match.js',
    'src/structure.js',
    'src/joint.js',
    'src/quality.js',
    'src/colors.js',
    'benchmark/v3.mjs',
    'benchmark/joint.mjs',
    'benchmark/quality.mjs'
  ].map((f) => [f, digest(read(f))])
)
for (const paper of baseline.papers) {
  const cif = await cached(paper, 'cif')
  if (
    cif.hash !== paper.hashes.cif ||
    digest(read(paper.image)) !== paper.hashes.image ||
    digest(read(paper.file)) !== paper.hashes.annotation
  )
    throw Error('Changed inputs for ' + paper.pdb + ' — rerun npm run benchmark')
  const model = await loadModel(paper, cif.raw)
  const canvas = createCanvas(...paper.size),
    ctx = canvas.getContext('2d')
  ctx.drawImage(await loadImage(paper.image), 0, 0)
  for (const component of replay.groups.filter((g) => g.pdb === paper.pdb)) {
    if (component.views.some((v) => v.poseIndex === null)) continue
    const views = component.views.map(({ index, poseIndex }) => {
      const v = paper.views[index]
      return {
        image: ctx.getImageData(...v.rect),
        pose: v.poses[poseIndex],
        center: v.center,
        surface: v.surface,
        hues: []
      }
    })
    const estimates = inferColors({
      points: model.points,
      views,
      defaults: model.groups.map((g) => g.color)
    })
    component.colors = estimates.map((c, i) => ({ ...c, chain: model.groups[i].chain }))
  }
  model.structure.dispose()
}
for (const [key, groups] of [
  ['all', replay.groups],
  ['model', replay.groups.filter((g) => !g.density)],
  ['density', replay.groups.filter((g) => g.density)]
]) {
  const colors = groups.flatMap((g) => g.colors || [])
  const count = colors.filter((c) => c.reliable).length
  replay.stats[key].palette = { supported: count, total: colors.length }
  console.log(key, 'supported chain colors', count, '/', colors.length)
}
writeFileSync(
  'benchmark/v3-results.json',
  JSON.stringify({ version: '0.3', baseline: digest(source), hashes, replay, quality }, null, 2) + '\n'
)
