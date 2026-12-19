import { mkdirSync, readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
export function inventory() {
  const dir = 'benchmark/sets/'
  const entries = readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isDirectory())
    .flatMap((f) => {
      const prefix = dir + f.name + '/'
      return readdirSync(prefix)
        .filter((x) => x.endsWith('.json'))
        .map((x) => {
          const file = prefix + x,
            meta = JSON.parse(readFileSync(file, 'utf8'))
          const image = ['.png', '.jpg']
            .map((suffix) => file.slice(0, -5) + suffix)
            .find((p) => existsSync(p))
          if (!image || !/^[1-9][0-9A-Z]{3}$/.test(meta.pdb) || x !== meta.pdb.toLowerCase() + '.json')
            throw Error('Bad record ' + file)
          return { ...meta, file, image }
        })
    })
  return entries.sort((a, b) => a.pdb.localeCompare(b.pdb, 'en'))
}
export function pdfURL(p) {
  if (p.pdfUrl) return p.pdfUrl
  if (p.doi.startsWith('10.1038/s41467-'))
    return 'https://www.nature.com/articles/' + p.doi.split('/')[1] + '.pdf'
  throw Error('Missing PDF URL for ' + p.pdb)
}
export async function cached(p, type) {
  const isCif = type === 'cif'
  const url = isCif ? 'https://files.rcsb.org/download/' + p.pdb + '.cif.gz' : pdfURL(p)
  // Replay the exact coordinate revision used to score the article panels.
  const snapshot = 'benchmark/coordinates/' + p.pdb + '.cif.gz'
  const file =
    isCif && existsSync(snapshot) ? snapshot : 'benchmark/cache/' + p.pdb + (isCif ? '.cif.gz' : '.pdf')
  mkdirSync('benchmark/cache', { recursive: true })
  const missing = !existsSync(file)
  let bytes
  if (missing) {
    const response = await fetch(url, { signal: AbortSignal.timeout(90000) })
    if (!response.ok) throw Error(url + ' HTTP ' + response.status)
    bytes = Buffer.from(await response.arrayBuffer())
  } else bytes = readFileSync(file)
  const raw = isCif ? gunzipSync(bytes) : bytes
  if (
    !raw
      .subarray(0, 100)
      .toString()
      .toUpperCase()
      .includes(isCif ? 'DATA_' + p.pdb : '%PDF-')
  )
    throw Error('Unexpected content ' + file + ' from ' + url)
  if (missing) writeFileSync(file, bytes)
  return { url, bytes, raw, hash: digest(raw) }
}
