import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const root = 'benchmark/vision/'
const data = JSON.parse(readFileSync('dist/vision-data.json'))
const html = readFileSync(root + 'index.html', 'utf8')
const safe = JSON.stringify(data)
  .replaceAll('<', '\\u003c')
  .replaceAll('>', '\\u003e')
  .replaceAll('&', '\\u0026')
mkdirSync('dist/vision-study', { recursive: true })
writeFileSync(
  'dist/vision-study/index.html',
  html.replace('<!--results-->', () => safe)
)
