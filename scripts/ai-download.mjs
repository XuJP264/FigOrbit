// Download only on explicit request. The reader never installs weights on PDF import.
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { mkdir, link, unlink, mkdtemp, rmdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createHash } from 'node:crypto'
const revision = '1cd86afb9a95c410a6038ab3b40d8b578c892266'
const base = 'https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/' + revision + '/'
const folder = resolve('.work/ai/models')
const files = [
  [
    'Qwen3VL-4B-Instruct-Q4_K_M.gguf',
    '66358cb18bb6b3b1b6675aa412c7a88ef01d228f481184d13668e5201c730a0a'
  ],
  [
    'mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf',
    '30ba2c7dd3127a4561b6cba9d13d0f711c91bdb38742e2f56d73c8cb596bd06d'
  ]
]
async function verify(file, sha) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  if (hash.digest('hex') !== sha) throw Error('SHA-256 mismatch for ' + file)
}
await mkdir(folder, { recursive: true })
for (const [name, sha] of files) {
  const file = join(folder, name)
  if (existsSync(file)) await verify(file, sha)
  else {
    const dir = await mkdtemp(join(folder, '.download-'))
    const tmp = join(dir, name)
    try {
      console.log('Getting ' + name)
      const r = await fetch(base + name)
      if (!r.ok) throw Error('HTTP ' + r.status + ' getting ' + name)
      await pipeline(r.body, createWriteStream(tmp, { flags: 'wx' }))
      await verify(tmp, sha)
      await link(tmp, file)
    } finally {
      if (existsSync(tmp)) await unlink(tmp)
      await rmdir(dir)
    }
  }
  console.log('Verified ' + name)
}
