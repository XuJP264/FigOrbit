import { loadImage, createCanvas } from '@napi-rs/canvas'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { paperIndex } from '../../src/paper-ids.js'
import { predictionIndex } from '../../src/alphafold.js'
import { contextIndex } from '../../src/paper-context.js'
import { overlap } from '../metrics.js'
const [texts, crops, dest] = process.argv.slice(2)
const read = (f) => JSON.parse(readFileSync(f))
const samples = []
for (const [name, run] of [
  ['refs', 'current'],
  ['fresh', 'fresh-current'],
  ['final', 'final-current']
]) {
  const refs = read('benchmark/alphafold/' + name + '.json')
  for (const { key, boxes } of read('benchmark/alphafold/' + run + '.json').papers) {
    const { views } = refs.find((r) => r.key === key)
    const pages = read(join(texts, key + '.json')),
      lookup = contextIndex(pages),
      resolve = paperIndex(pages),
      predict = predictionIndex(pages)
    for (const [i, b] of [...boxes, ...views].entries()) {
      const rec = pages[b.page - 1]
      const rect = b.rect.map((x, j) => x * (j % 2 ? rec.height : rec.width))
      const match = predict(resolve(b.page, rect, { prediction: true, vision: true }), rec, rect)
      const image = await loadImage(join(crops, key + '-' + i + '.png'))
      const thumbnail = createCanvas(image.width, image.height)
      thumbnail.getContext('2d').drawImage(image, 0, 0)
      const items = lookup({ match, rec, rect, thumbnail })
      const hits = views.filter((v) => v.page === b.page && overlap(v.rect, b.rect) >= 0.35)
      if (hits.length > 1) continue
      if (
        i < boxes.length &&
        !hits.length &&
        views.some((v) => v.page === b.page && overlap(v.rect, b.rect) > 0.08)
      )
        continue
      for (const row of items) {
        samples.push({ key, i, target: +(row.id === hits[0]?.id), features: row.features })
        if (process.env.DEBUG && i < boxes.length && row === items[0] && (hits.length || row.score > 0))
          console.log(
            key,
            i,
            hits[0]?.id === row.id ? '+' : '-',
            row.gene || row.id,
            row.score.toFixed(2),
            row.features.slice(0, 17).join(''),
            row.cap.slice(0, 25)
          )
      }
      if (
        process.env.DEBUG &&
        hits.length &&
        !items.some((r) => r.id === hits[0].id) &&
        i >= boxes.length
      )
        console.log('missing', key, hits[0].id)
    }
  }
}
writeFileSync(dest, JSON.stringify(samples))
