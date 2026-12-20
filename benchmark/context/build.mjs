import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const root = 'benchmark/context/'
const read = (n) => JSON.parse(readFileSync(root + n + '.json'))
const report = read('results')
const lists = { confirm: read('confirm'), first: read('refs'), old: read('../alphafold/final') }
const data = JSON.stringify({ report, lists }).replaceAll('<', '\\u003c')
mkdirSync('dist/context-study', { recursive: true })
writeFileSync(
  'dist/context-study/index.html',
  readFileSync(root + 'index.html', 'utf8').replace('__STUDY_DATA__', () => data)
)
