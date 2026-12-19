import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const dir = new URL('../benchmark/cameras/', import.meta.url)
const file = (path) => new URL(path, dir)
const read = (path) => readFileSync(file(path), 'utf8')
const results = JSON.parse(read('results.json'))
const bootstrap = JSON.parse(read('bootstrap.json'))
const predictions = JSON.parse(read('fixtures/predictions/index.json'))
const assets = {}
function add(folder, name) {
  if (!/^[\w-]+\.png$/.test(name) || assets[name]) throw Error('Invalid image ' + name)
  assets[name] =
    'data:image/png;base64,' + readFileSync(file('fixtures/' + folder + '/' + name)).toString('base64')
}
for (const record of results.records)
  for (const pair of record.pairs) for (const view of pair.views) add('images', view.filename)
for (const entry of predictions) {
  if (!assets[entry.reference]) throw Error('Missing reference ' + entry.reference)
  add('predictions', entry.filename)
}
const json = JSON.stringify({ results, bootstrap, predictions, assets }).replaceAll('<', '\\u003c')
const html = read('ui/index.html')
  .replace('/* style */', () => read('ui/style.css'))
  .replace('/* script */', () => read('ui/main.js'))
  .replace('/* data */', () => json)
const dist = new URL('../dist/', import.meta.url)
mkdirSync(dist, { recursive: true })
const name = 'FigOrbit-Cameras.html'
writeFileSync(new URL(name, dist), html)
console.log(
  name,
  Object.keys(assets).length + ' images',
  (Buffer.byteLength(html) / 1048576).toFixed(1) + ' MiB'
)
