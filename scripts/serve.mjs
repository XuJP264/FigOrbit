import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
const port = Number(process.env.PORT || 4173)
createServer(async (req, res) => {
  if (!['/', '/FigOrbit.html'].includes(req.url)) return res.writeHead(404).end()
  const html = await readFile(new URL('../dist/FigOrbit.html', import.meta.url))
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(html)
}).listen(port, '127.0.0.1', () => console.log('FigOrbit on http://127.0.0.1:' + port))
