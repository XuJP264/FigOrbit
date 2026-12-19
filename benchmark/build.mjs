import { readFileSync as read, writeFileSync, mkdirSync } from 'node:fs'
import { loadImage, createCanvas } from '@napi-rs/canvas'
import { build } from 'esbuild'
import { cached, digest } from './data.js'

const results = JSON.parse(read('benchmark/results.json', 'utf8'))
const analysis = JSON.parse(read('benchmark/v3-results.json', 'utf8'))
if (
  analysis.baseline !== digest(read('benchmark/results.json')) ||
  Object.entries(analysis.hashes).some(([f, hash]) => digest(read(f)) !== hash)
)
  throw Error('Stale v0.3 analysis. Run npm run analyze first.')
const assets = { results, analysis, matcher: '', coordinates: {}, images: {} }
for (const p of results.papers) {
  const cif = await cached(p, 'cif')
  const bytes = read(p.image)
  if (
    cif.hash !== p.hashes.cif ||
    digest(bytes) !== p.hashes.image ||
    digest(read(p.file)) !== p.hashes.annotation
  )
    throw Error('Inputs changed for ' + p.pdb + '. Rerun npm run benchmark first.')
  assets.coordinates[p.pdb] = cif.bytes.toString('base64')
  // Display copy only. Evaluation always reads original publisher bytes.
  const canvas = createCanvas(...p.size)
  canvas.getContext('2d').drawImage(await loadImage(bytes), 0, 0)
  assets.images[p.pdb] = 'data:image/webp;base64,' + canvas.toBuffer('image/webp', 94).toString('base64')
}
const js = (
  await build({
    entryPoints: ['benchmark/review.js'],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    target: 'es2022',
    legalComments: 'inline',
    define: { fetch: 'offlineOnly' }
  })
).outputFiles[0].text
const txt = (file) => read(file, 'utf8')
const wrap = (code) => '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script>'
const logo = txt('src/index.html').match(/<svg viewBox="0 0 42 42"[\s\S]*?<\/svg>/)[0]
const licenses = [
  txt('LICENSE'),
  ...['ngl', 'three', 'lucide'].map((lib) => lib + '\n' + txt('node_modules/' + lib + '/LICENSE'))
].join('\n\n')
const html = txt('benchmark/index.html')
  .replace('<!--logo-->', () => logo)
  .replace('<!--style-->', () => '<style>' + txt('benchmark/review.css') + '</style>')
  .replace(
    '<!--assets-->',
    () =>
      wrap(txt('node_modules/ngl/dist/ngl.js')) +
      wrap('const assets=' + JSON.stringify(assets) + ';\n' + js)
  )
  .replace('<!--notices-->', () => licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
mkdirSync('dist', { recursive: true })
writeFileSync('dist/FigOrbit-Benchmark.html', html)
console.log('dist/FigOrbit-Benchmark.html · ' + (Buffer.byteLength(html) / 1048576).toFixed(2) + ' MiB')
