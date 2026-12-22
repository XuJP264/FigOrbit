// Build the unpacked extension and a reproducible ZIP from the same allowlist.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { build } from 'esbuild'
import { crc32, deflateRawSync } from 'node:zlib'
import { createCanvas, loadImage } from '@napi-rs/canvas'

const output = 'dist/extension'
const manifest = JSON.parse(readFileSync('extension/manifest.json', 'utf8'))
const files = new Map()
for (const name of [
  'manifest.json',
  'background.js',
  'select.js',
  'reader.html',
  'reader.css',
  'options.html'
]) {
  files.set(name, readFileSync('extension/' + name))
}
for (const name of ['reader.js', 'options.js']) {
  const bundle = await build({
    entryPoints: ['extension/' + name],
    write: false,
    bundle: true,
    format: 'iife',
    target: 'chrome110'
  })
  files.set(name, Buffer.from(bundle.outputFiles[0].contents))
}
const html = readFileSync('dist/FigOrbit.html')
if (!html.includes('figorbit:ready')) throw Error('Build the self-contained reader first: npm run build')
files.set('sandbox.html', html)
const logo = html.toString().match(/<svg viewBox="0 0 42 42"[\s\S]*?<\/svg>/)?.[0]
if (!logo) throw Error('Could not find the FigOrbit logo')
const mark = await loadImage(
  Buffer.from(
    logo
      .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
      .replace('width="40" height="40"', 'width="512" height="512"')
  )
)
for (const [size, name] of Object.entries(manifest.icons)) {
  const width = Number(size)
  const icon = createCanvas(width, width)
  icon.getContext('2d').drawImage(mark, 0, 0, width, width)
  files.set(name, icon.toBuffer('image/png'))
}
mkdirSync(output, { recursive: true })
for (const [name, data] of files) writeFileSync(output + '/' + name, data)

// Fixed DOS timestamp (1980-01-01). All file names are ASCII and sizes fit ZIP32.
function zip(entries) {
  const u16 = (n) => {
    const b = Buffer.alloc(2)
    b.writeUInt16LE(n)
    return b
  }
  const u32 = (n) => {
    const b = Buffer.alloc(4)
    b.writeUInt32LE(n)
    return b
  }
  const local = [],
    central = []
  let offset = 0
  for (const [file, bytes] of entries) {
    const name = Buffer.from(file)
    const compressed = deflateRawSync(bytes, { level: 9 })
    const info = Buffer.concat([
      u16(20),
      u16(0),
      u16(8),
      u16(0),
      u16(33),
      u32(crc32(bytes)),
      u32(compressed.length),
      u32(bytes.length),
      u16(name.length),
      u16(0)
    ])
    const block = Buffer.concat([u32(0x04034b50), info, name, compressed])
    local.push(block)
    central.push(u32(0x02014b50), u16(20), info, u16(0), u16(0), u16(0), u32(0), u32(offset), name)
    offset += block.length
  }
  const directory = Buffer.concat(central)
  return Buffer.concat([
    ...local,
    directory,
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.size),
    u16(entries.size),
    u32(directory.length),
    u32(offset),
    u16(0)
  ])
}
writeFileSync('dist/FigOrbit-extension.zip', zip(files))
console.log(output + '/ · dist/FigOrbit-extension.zip · v' + manifest.version)
