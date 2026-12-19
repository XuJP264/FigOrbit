import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'

// Run after npm run release. Use an explicit list so local files stay private.
const files = {
  'index.html': 'dist/FigOrbit.html',
  'benchmark/index.html': 'dist/FigOrbit-Benchmark.html',
  'cameras/index.html': 'dist/FigOrbit-Cameras.html',
  'demo/index.html': 'docs/demo/index.html',
  'demo/FigOrbit-demo.mp4': 'docs/demo/FigOrbit-demo.mp4',
  'LICENSE.txt': 'LICENSE'
}
for (const [output, input] of Object.entries(files)) {
  const dest = join('dist/site', output)
  mkdirSync(dirname(dest), { recursive: true })
  copyFileSync(input, dest)
}
writeFileSync('dist/site/.nojekyll', '')
