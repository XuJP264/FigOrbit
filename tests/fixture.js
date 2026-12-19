import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { cases, domainIndex, panels } from '../src/case.js'

// Only for these two pinned fixtures. Browser imports use NGL's mmCIF parser.
export function readPoints(id) {
  const atoms = readFileSync('data/' + id.toLowerCase() + '.cif', 'utf8')
    .split('\n')
    .filter((l) => l.startsWith('ATOM '))
    .map((l) => l.split(/\s+/))
  return atoms
    .filter((a) => ['CA', 'P'].includes(a[3]) && ['.', 'A'].includes(a[4]))
    .map((a) => [+a[10], +a[11], +a[12], domainIndex(a[18], +a[16], id)])
}

const cache = {}
export function page(key) {
  return (cache[key] ??= PNG.sync.read(readFileSync('data/fig' + key + '.png')))
}
export function fixture(index) {
  const {
    id,
    rect: [x, y, width, height],
    style,
    pageKey
  } = panels[index]
  const image = new PNG({ width, height })
  PNG.bitblt(page(pageKey), image, x, y, width, height, 0, 0)
  return {
    points: readPoints(id),
    image,
    hues: cases[id].domains.map((d) => d.hue),
    surface: style === 'surface'
  }
}
