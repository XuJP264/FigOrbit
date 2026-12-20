// Prepare private PDF.js text/coordinates for training, never stored in the repository.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { pageInfo } from '../../src/pdf.js'
import { digest } from '../data.js'
const [dir, dest] = process.argv.slice(2)
mkdirSync(dest, { recursive: true })
for (const name of ['refs', 'fresh', 'final'])
  for (const { key, sha256 } of JSON.parse(readFileSync('benchmark/alphafold/' + name + '.json'))) {
    const target = join(dest, key + '.json')
    const bytes = readFileSync(join(dir, key + '.pdf'))
    if (digest(bytes) !== sha256) throw Error(key + ' PDF version mismatch')
    if (existsSync(target)) continue
    const d = await getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, verbosity: 0 })
      .promise
    const pages = []
    for (let i = 1; i <= d.numPages; i++) {
      const p = await d.getPage(i)
      const { viewport, ...rec } = pageInfo(p, await p.getTextContent())
      pages.push(rec)
    }
    writeFileSync(target, JSON.stringify(pages))
    await d.destroy()
  }
