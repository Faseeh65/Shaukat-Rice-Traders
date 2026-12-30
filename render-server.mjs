// Internal Next.js origin. The gateway owns the public URL, credentials and HTTP status.
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import next from 'next'

const views = new Map()
const secret = process.env.RICE_RENDER_KEY
if (!secret) throw Error('Start through npm run dev or npm start')
delete process.env.RICE_RENDER_KEY
const dev = process.env.RICE_DEV === '1'
let handle
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.url === '/view') {
    const value = views.get(req.headers['x-view'])
    if (!value) return res.writeHead(404).end()
    res.setHeader('Content-Type', 'application/json')
    return res.end(value)
  }
  if (!handle || req.headers.authorization !== secret) return res.writeHead(404).end()
  delete req.headers.authorization
  if (req.method === 'GET' && req.url.startsWith('/_next/static/')) return handle(req, res)
  if (req.method !== 'POST') return res.writeHead(405).end()
  const key = randomUUID()
  try {
    const parts = []
    for await (const part of req) parts.push(part)
    views.set(key, Buffer.concat(parts))
    req.headers['x-view'] = key
    delete req.headers['content-length']
    delete req.headers['content-type']
    req.method = 'GET'
    // The local operations view uses the catch-all renderer, not the hosted login.
    if (req.url === '/admin') req.url = '/workspace'
    await handle(req, res)
  } catch {
    if (!res.headersSent) res.writeHead(503)
    res.end()
  } finally {
    views.delete(key)
  }
})
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port
  process.env.RICE_VIEW_URL = 'http://127.0.0.1:' + port + '/view'
  const site = next({ dev, hostname: '127.0.0.1', port, webpack: true })
  await site.prepare()
  handle = site.getRequestHandler()
  console.log('READY ' + port)
})
process.stdin.resume()
process.stdin.on('end', () => process.exit(0))
