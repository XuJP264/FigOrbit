// Make a self-contained HTML file. No CDN, dev server or account required.
import { readFileSync as read, mkdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'

function bundled(entry) {
  return build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    legalComments: 'inline',
    target: 'es2022',
    loader: { '.png': 'dataurl', '.jpg': 'dataurl' }
  }).then((result) => result.outputFiles[0].text)
}
const compressed = (path) => gzipSync(read(path), { level: 9 }).toString('base64')
const assets = {
  coordinates: {
    '6IV9': compressed('data/6iv9.cif'),
    '6E9F': compressed('data/6e9f.cif'),
    '6G1K': read('data/6g1k.cif.gz').toString('base64')
  },
  pdf: compressed('node_modules/pdfjs-dist/build/pdf.min.mjs'),
  jpeg2000: compressed('node_modules/pdfjs-dist/wasm/openjpeg_nowasm_fallback.js'),
  pdfWorker: compressed('node_modules/pdfjs-dist/build/pdf.worker.min.mjs'),
  matcher: await bundled('src/worker.js')
}
const libraries = [
  'ngl/LICENSE',
  'three/LICENSE',
  'lucide/LICENSE',
  'pdfjs-dist/LICENSE',
  'pdfjs-dist/wasm/LICENSE_OPENJPEG',
  'pdfjs-dist/wasm/LICENSE_PDFJS_OPENJPEG',
  'molstar/LICENSE',
  'pdf-lib/LICENSE.md',
  '@pdf-lib/standard-fonts/LICENSE.md',
  '@pdf-lib/upng/LICENSE',
  'pako/LICENSE'
]
const notices =
  read('LICENSE', 'utf8') +
  read('UNIPROT.md', 'utf8') +
  '\n\n' +
  libraries.map((file) => file + '\n' + read('node_modules/' + file, 'utf8')).join('\n\n')
const main = await bundled('src/main.js')
const template = read('src/index.html', 'utf8')
const script = (text) => '<script>' + text.replace(/<\/script/gi, '<\\/script') + '</script>'
const out = template
  .replace('<!--studios-->', () => read('src/studio.html', 'utf8'))
  .replace(
    '<!--style-->',
    () =>
      '<style>' +
      read('src/ui.css', 'utf8') +
      '\n' +
      read('src/paper.css', 'utf8') +
      '\n' +
      read('src/studio.css', 'utf8') +
      '</style>'
  )
  .replace('<!--engine-->', () => script(read('node_modules/ngl/dist/ngl.js', 'utf8')))
  .replace('<!--app-->', () => script('const assets=' + JSON.stringify(assets) + ';\n' + main))
  .replace('<!--licenses-->', () => notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
mkdirSync('dist', { recursive: true })
writeFileSync('dist/FigOrbit.html', out)
console.log('dist/FigOrbit.html · ' + (Buffer.byteLength(out) / 1048576).toFixed(2) + ' MiB')
