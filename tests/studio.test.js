import test from 'node:test'
import assert from 'node:assert/strict'
import { contacts, mapSequence, recordsCSV, polymers, superpose } from '../src/studio-analysis.js'
import { validateProject } from '../src/studio-figure.js'
import { readFileSync } from 'node:fs'
import NGL from 'ngl'

test('minimum distance per pair, inclusive cutoff, negative coordinates and isolation', () => {
  const chain = (id, n) => ({
    id,
    owner: 1,
    res: [
      {
        label: id,
        key: n,
        atoms: [
          { name: 'CA', p: [n, 0, 0] },
          { name: 'CB', p: [n, 1, 0] }
        ]
      }
    ]
  })
  const a = chain('A', -2),
    b = chain('B', 2)
  const pairs = contacts(a, b, 4)
  assert.equal(pairs.length, 1)
  assert.equal(pairs[0].distance, 4)
  assert.equal(contacts(a, b, 3.9).length, 0)
  assert.throws(() => contacts(a, a, 4))
  assert.throws(() => contacts(a, { ...b, owner: 2 }, 4))
  assert.throws(() => contacts(a, b, NaN))
  assert.match(recordsCSV(pairs), /4.0000/)
})
test('map FASTA on observed residues only and refuse ambiguous hits', () => {
  const chain = { res: [...'QASDEWR'].map((letter) => ({ letter })) }
  assert.equal(mapSequence('>chain A\nAs\nDE', [chain]).res.length, 4)
  assert.throws(() => mapSequence('ASDE', [chain, chain]), /Multiple/)
  assert.throws(() => mapSequence('KLMN', [chain]), /No exact/)
})
test('unsafe snapshots cannot introduce external images or markup in SVG attributes', () => {
  const s = {
    w: 100,
    h: 100,
    scale: 1,
    layers: [],
    marks: [],
    caption: '',
    title: '',
    image: 'https://example.org'
  }
  const data = {
    format: 'FigOrbit figure 1',
    cols: 1,
    size: 8,
    bars: true,
    keys: true,
    alpha: false,
    shots: [s]
  }
  assert.throws(() => validateProject(data))
  s.image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB'
  s.marks.push({ type: 'line', x: 0, y: 0, u: 1, v: 1, color: 'red" onload="x' })
  assert.throws(() => validateProject(data))
})
test('Cas13d polymer counts, geometric contacts and rigid fit reproduce from bundled coordinates', async (t) => {
  const old = globalThis.FileReader
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((b) => {
        this.result = b
        this.onload?.({ target: this })
      })
    }
    readAsText(blob) {
      blob.text().then((b) => {
        this.result = b
        this.onload?.({ target: this })
      })
    }
  }
  t.after(() => {
    globalThis.FileReader = old
  })
  const models = []
  for (const [id, count] of [
    ['6iv9', 154],
    ['6e9f', 116]
  ]) {
    const f = new Blob([readFileSync('data/' + id + '.cif')])
    const s = await NGL.autoLoad(f, { ext: 'cif', firstModelOnly: true })
    t.after(() => s.dispose())
    const [a, b] = polymers(s)
    assert.equal(contacts(a, b, 4).length, count)
    models.push(a)
  }
  const result = superpose(...models, NGL)
  assert.equal(result.pairs.length, 844)
  assert(Math.abs(result.rmsd - 6.7454894) < 0.00001)
  assert(Math.abs(result.identity - 0.420616) < 0.00001)
  assert(Math.abs(result.matrix.determinant() - 1) < 0.00001)
  assert.throws(() => contacts(...models, 4), /shared/)
})
