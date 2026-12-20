// Build tile supervision from historical polygons only. Outside is weakly
// labelled background, so subsample to limit contamination from missed views.
import { readFileSync, openSync, writeSync, closeSync } from 'node:fs'
import { loadImage, createCanvas } from '@napi-rs/canvas'
import { cell, textureMap } from '../../src/paper-texture.js'
const [, , path, dest] = process.argv
const docs = JSON.parse(readFileSync('benchmark/reader/references.json'))
const fd = openSync(dest, 'w')
let seed = 2027
const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const counts = [0, 0]
for (const [n, doc] of docs.entries()) {
  const views = [...doc.all, ...(doc.targets || [])]
  for (const page of Array.from(new Set([...views.map((t) => t.page), 1, 2])).sort((a, b) => a - b)) {
    const pic = await loadImage(path + '/' + doc.file.slice(0, -4) + '/' + page + '.png')
    const { width: w, height: h } = pic,
      c = createCanvas(w, h).getContext('2d')
    c.drawImage(pic, 0, 0)
    const { cols, rows, features } = textureMap(c.getImageData(0, 0, w, h))
    const labels = views
      .filter((t) => t.page === page && t.kind !== 'other')
      .map(({ rect: [x, y, u, v] }) => [x * w, y * h, (x + u) * w, (y + v) * h])
    const buf = new Float32Array(41)
    for (let j = 0; j < cols * rows; j++) {
      if (!features(j, buf)) continue
      const x = ((j % cols) + 0.5) * cell,
        y = (((j / cols) | 0) + 0.5) * cell
      const yes = +labels.some(([l, t, r, b]) => x >= l && x <= r && y >= t && y <= b)
      if (rng() > (yes ? 0.42 : buf[1] > 0.15 ? 0.11 : 0.015)) continue
      counts[yes]++
      buf[39] = yes
      buf[40] = n
      writeSync(fd, buf)
    }
  }
}
closeSync(fd)
console.log(counts)
