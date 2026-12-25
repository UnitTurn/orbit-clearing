import { createServer } from 'node:http'
import { stat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
const routes = new Map([
  ...['/', '/Orbit.html', '/index.html'].map((url) => [url, ['index.html', 'text/html; charset=utf-8']]),
  ['/Orbit-demo.mp4', ['Orbit-demo.mp4', 'video/mp4']],
  ['/cover.jpg', ['cover.jpg', 'image/jpeg']],
  ['/zh.vtt', ['zh.vtt', 'text/vtt; charset=utf-8']],
  ['/en.vtt', ['en.vtt', 'text/vtt; charset=utf-8']],
])
const port = Number(process.env.PORT || 4173)
const server = createServer(async (req, res) => {
  const route = routes.get(req.url.split('?')[0])
  if (!route || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404).end()
    return
  }
  try {
    const [path, type] = route
    const file = new URL('../docs/' + path, import.meta.url)
    const { size } = await stat(file)
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '')
    const start = range ? Number(range[1]) : 0
    const end = range?.[2] ? Math.min(size - 1, Number(range[2])) : size - 1
    if (start > end) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end()
      return
    }
    res.writeHead(range ? 206 : 200, {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      ...(range ? { 'Content-Range': 'bytes ' + start + '-' + end + '/' + size } : {}),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    const body = createReadStream(file, { start, end })
    body.on('error', () => res.destroy())
    res.on('close', () => body.destroy())
    body.pipe(res)
  } catch {
    res.writeHead(503).end('Run npm run build first.')
  }
})
server.listen(port, '127.0.0.1', () =>
  console.log('Orbit http://127.0.0.1:' + server.address().port + '/'),
)
