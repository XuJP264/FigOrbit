// A single-user loopback reader. Never forward documents to an online model.
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { askPage } from './ai-page.mjs'

const port = Number(process.env.PORT || 4383)
const base = 'http://127.0.0.1:' + port
const backend = 'http://127.0.0.1:' + (port + 1)
const model = resolve(process.env.FIGORBIT_MODEL || '.work/ai/models/Qwen3VL-4B-Instruct-Q4_K_M.gguf')
const projector = resolve(
  process.env.FIGORBIT_PROJECTOR || '.work/ai/models/mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf'
)
const bin = process.env.FIGORBIT_LLAMA || resolve('.work/ai/runtime/llama-server')
if (!existsSync(model) || !existsSync(projector))
  throw Error('Missing local vision weights. See docs/local-ai.md.')
const key = randomBytes(32).toString('hex')
const headers = { authorization: 'Bearer ' + key, 'content-type': 'application/json' }
const worker = spawn(
  bin,
  [
    '--model',
    model,
    '--mmproj',
    projector,
    '--host',
    '127.0.0.1',
    '--port',
    String(port + 1),
    '-ngl',
    'auto',
    '--parallel',
    '1',
    '-c',
    '8192',
    '-b',
    '512',
    '-ub',
    '256',
    '-fa',
    'on',
    '-ctk',
    'q8_0',
    '-ctv',
    'q8_0',
    '--image-max-tokens',
    '1024',
    '--no-webui',
    '--jinja',
    '--log-disable'
  ],
  {
    env: {
      ...process.env,
      LLAMA_API_KEY: key,
      LD_LIBRARY_PATH: dirname(bin) + ':' + (process.env.LD_LIBRARY_PATH || '')
    },
    stdio: ['ignore', 'ignore', 'inherit']
  }
)
worker.on('error', (e) => {
  console.error(e.message)
  process.exit(1)
})
worker.on('exit', (code) => process.exit(code || 0))
process.on('exit', () => worker.kill())
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit())
let ready = false
for (let i = 0; i < 150; i++) {
  await sleep(800)
  try {
    const check = await fetch(backend + '/v1/models', { headers })
    if (check.ok) {
      const noAuth = await fetch(backend + '/v1/models')
      if (noAuth.status !== 401) throw Error('Model API is not private')
      ready = true
      break
    }
  } catch (e) {
    if (e.message.includes('private')) throw e
  }
}
if (!ready) throw Error('Model did not start.')
let active = 0
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.headers.host !== new URL(base).host) return res.writeHead(403).end()
  if (req.method === 'GET' && /^\/(?:FigOrbit.html)?(?:\?|$)/.test(req.url)) {
    const html = readFileSync('dist/FigOrbit.html', 'utf8').replace(
      '<head>',
      '<head><meta name="figorbit-local" content="1">'
    )
    return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html)
  }
  if (
    req.method !== 'POST' ||
    req.url !== '/analyze' ||
    req.headers.origin !== base ||
    req.headers['x-figorbit'] !== 'page' ||
    req.headers['content-type'] !== 'application/json'
  )
    return res.writeHead(403).end()
  if (active >= 5) return res.writeHead(429).end()
  active++
  const job = new AbortController()
  res.on('close', () => {
    if (!res.writableEnded) job.abort()
  })
  try {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 4200000) return res.writeHead(413).end()
      chunks.push(chunk)
    }
    const result = await askPage(
      JSON.parse(Buffer.concat(chunks)),
      backend,
      headers,
      AbortSignal.any([job.signal, AbortSignal.timeout(90000)])
    )
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result))
  } catch (e) {
    if (!job.signal.aborted) console.error('Analysis failed', e.name)
    res.writeHead(502).end()
  } finally {
    active--
  }
})
server.listen(port, '127.0.0.1', () => console.log('FigOrbit local AI ready at ' + base + '/'))
