// Local server: node dist/scripts/serve.js (after npm run build). Plain node:http in front of the
// same web-standard router the deployed function uses.
import { createServer } from 'node:http'
import { route } from '../src/http/router.js'

const port = Number(process.env.PORT || 3365)
createServer(async (req, res) => {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const body = chunks.length ? Buffer.concat(chunks) : undefined
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v)
  const request = new Request(`http://${req.headers.host ?? `localhost:${port}`}${req.url}`, { method: req.method, headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body })
  const response = await route(request)
  const out: Record<string, string> = {}
  response.headers.forEach((v, k) => (out[k] = v))
  res.writeHead(response.status, out)
  if (response.body) {
    const reader = response.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      res.write(value)
    }
  }
  res.end()
}).listen(port, () => console.log(`bet365 MCP server on http://localhost:${port}/mcp`))
