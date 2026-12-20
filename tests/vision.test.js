import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { visionPanels, mergePanels } from '../src/paper-vision.js'
import { bitmapLabels, nearbyMark, readWords } from '../src/paper-glyphs.js'
import { paperIndex } from '../src/paper-ids.js'
import { candidateIds, projection, rankCandidates } from '../src/paper-rank.js'
import { register } from '../src/match.js'
import { compare } from '../benchmark/reader/score.mjs'
import { digest } from '../benchmark/data.js'
const paper = (w = 950, h = 1160) => {
  const c = createCanvas(w, h).getContext('2d')
  c.fillStyle = 'white'
  c.fillRect(0, 0, w, h)
  return c
}
test('learned detector separates two real views and yields no boxes on white', async () => {
  const ctx = paper()
  assert.deepEqual(visionPanels(ctx.getImageData(0, 0, 950, 1160)), [])
  const img = await loadImage('data/fig1.png')
  for (const x of [80, 510]) ctx.drawImage(img, 0, 358, 529, 477, x, 280, 325, 294)
  const detected = visionPanels(ctx.getImageData(0, 0, 950, 1160))
  for (const u of [240, 670])
    assert.ok(
      detected.some(({ rect: [x, y, w, h] }) => x < u && x + w > u && y < 423 && y + h > 423 && w > 180)
    )
  assert.equal(mergePanels(detected, detected).length, detected.length)
})
test('an optical subpanel letter selects the corresponding caption and refuses conflicting letters', () => {
  const item = {
    text: 'Figure 2. Structural comparison. (a) Structure A (PDB 1DEF). (b) Structure B (PDB 2XYZ).',
    x: 55,
    y: 525,
    w: 850,
    h: 16
  }
  const q = paperIndex([{ number: 1, width: 1000, height: 1200, items: [item] }])
  const rect = [70, 175, 300, 290],
    a = { x: 64, y: 161, w: 16, h: 20, text: 'a' },
    b = { ...a, text: 'b' }
  assert.equal(q(1, rect).id, '')
  assert.equal(q(1, rect, { labels: [b] }).id, '2XYZ')
  assert.equal(nearbyMark([a, b], rect, ['a', 'b']), undefined)
  assert.equal(q(1, rect, { labels: [{ ...a, x: 87, y: 189, text: '5ABC' }] }).id, '')
})
test('bitmap characters and word baselines are recognized locally', () => {
  const c = paper(520, 500)
  c.font = 'bold 30px "DejaVu Sans"'
  c.fillStyle = 'black'
  c.fillText('B', 51, 74)
  const labels = bitmapLabels(c.getImageData(0, 0, 520, 500), [{ rect: [65, 84, 350, 310] }])
  assert.ok(labels.some((l) => l.text === 'b'))
  const text = Array.from('state2', (text, i) => ({
    text,
    x: 30 + i * 11 + (i === 5 ? 4 : 0),
    y: 17,
    w: 9,
    h: 14,
    strength: 0.99
  }))
  assert.ok(readWords(text).some((t) => t.word === 'state 2'))
})
test('projection uses the actual registered backbone and changes with the pose', () => {
  const c = paper(108, 108)
  c.fillStyle = '#715ecc'
  c.fillRect(14, 35, 80, 37)
  const points = Array.from({ length: 70 }, (_, i) => [i, Math.sin(i / 6) * 10, i % 3, 0])
  const model = register({ points, image: c.getImageData(0, 0, 108, 108) })
  const p = projection(points, model, false)
  assert.ok(p.fit > 0 && p.fit <= 1)
  assert.ok(p.preview.some(Boolean))
  const other = projection(
    points,
    { ...model, poses: [{ ...model.poses[0], r: [0, 1, 0, -1, 0, 0, 0, 0, 1] }] },
    false
  )
  assert.notDeepEqual(p.preview, other.preview)
})
test('candidate comparison requires complete evidence and a margin with no conflicts', () => {
  const m = {
    choices: [
      { id: '3XYZ', source: '存档' },
      { id: '2DEF', source: '存档' }
    ],
    figure: '2c',
    caption: 'Structure of Abc45',
    deposits: ['2DEF', '3XYZ', '9ABC', '../../']
  }
  const a = { id: '3XYZ', title: 'Abc45', fit: 0.85 },
    b = { id: '2DEF', title: 'Def12', fit: 0.72 }
  assert.deepEqual(candidateIds(m), ['2DEF', '3XYZ'])
  assert.equal(rankCandidates(m, [b, a], 2).selected, a.id)
  assert.equal(rankCandidates(m, [b, a], 3).selected, '')
  assert.equal(rankCandidates({ ...m, blocked: true }, [a, b], 2).selected, '')
  assert.equal(rankCandidates(m, [a, { ...b, title: 'Abc45', fit: 0.845 }], 2).selected, '')
})
test('all blind end-to-end results reproduce from the frozen detections and targets', () => {
  const get = (f) => JSON.parse(readFileSync('benchmark/vision/' + f + '.json'))
  const refs = get('targets'),
    full = get('current'),
    baseline = get('baseline'),
    s = get('results')
  assert.equal(full.reader, s.current)
  assert.equal(
    digest(readFileSync('benchmark/vision/targets.json')),
    'dbb5b7b475cfe9a84a8053b1b9846bfe03c6b73d86608ab6bee003159f982d5a'
  )
  const local = structuredClone(full)
  for (const p of local.papers) for (const b of p.boxes) b.id = b.local
  for (const [k, v] of Object.entries({ baseline, local, assisted: full })) {
    const { rows, ...data } = compare(refs, v)
    assert.deepEqual(data, s.groups.all[k])
  }
})
