// A stand-in for Cloudflare Access in front of `vite preview`, for e2e/session.spec.ts (TP-18).
// Playwright's routes cannot see the service worker's own update request for sw.js, so the
// expired session is simulated by a real HTTP server instead.
//
// - APP_PORT forwards to the preview server. While "expired", every request is redirected to the
//   sign-in page on LOGIN_PORT (another origin, as Access's team domain is).
// - LOGIN_PORT/login shows a "Sign in" link; LOGIN_PORT/callback ends the expiry and redirects back.
// - APP_PORT/__access/{expire,deploy,reset} control it from the test. "deploy" changes sw.js, as
//   a new deployment would.
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http'

// e2e/session.spec.ts uses the same ports.
const APP_PORT = 4174
const LOGIN_PORT = 4175
const PREVIEW = { host: 'localhost', port: 4173 }

const state = { expired: false, deployed: false }

function redirect(response: ServerResponse, location: string) {
  response.writeHead(302, { location, 'cache-control': 'no-store' })
  response.end()
}

function forward(incoming: IncomingMessage, response: ServerResponse) {
  const headers = { ...incoming.headers }
  // The changed sw.js is built from the preview's plain text, so ask for it uncompressed.
  if (state.deployed && incoming.url === '/sw.js') delete headers['accept-encoding']
  const upstream = request(
    { ...PREVIEW, path: incoming.url, method: incoming.method, headers },
    (preview) => {
      if (state.deployed && incoming.url === '/sw.js') {
        const chunks: Buffer[] = []
        preview.on('data', (chunk: Buffer) => chunks.push(chunk))
        preview.on('end', () => {
          const changed = { ...preview.headers }
          delete changed['content-length']
          delete changed.etag
          delete changed['last-modified']
          response.writeHead(200, changed)
          response.end(`${Buffer.concat(chunks).toString()}\n// next deployment\n`)
        })
        return
      }
      response.writeHead(preview.statusCode ?? 502, preview.headers)
      preview.pipe(response)
    },
  )
  upstream.on('error', () => {
    response.writeHead(502)
    response.end()
  })
  incoming.pipe(upstream)
}

createServer((incoming, response) => {
  const url = incoming.url ?? '/'
  if (url.startsWith('/__access/')) {
    const action = url.slice('/__access/'.length)
    if (action === 'expire') state.expired = true
    if (action === 'deploy') state.deployed = true
    if (action === 'reset') Object.assign(state, { expired: false, deployed: false })
    response.writeHead(204)
    response.end()
    return
  }
  if (state.expired) {
    const back = `http://localhost:${String(APP_PORT)}${url}`
    redirect(
      response,
      `http://localhost:${String(LOGIN_PORT)}/login?to=${encodeURIComponent(back)}`,
    )
    return
  }
  forward(incoming, response)
}).listen(APP_PORT)

createServer((incoming, response) => {
  const url = new URL(incoming.url ?? '/', `http://localhost:${String(LOGIN_PORT)}`)
  const back = url.searchParams.get('to') ?? `http://localhost:${String(APP_PORT)}/`
  if (url.pathname === '/callback') {
    state.expired = false
    redirect(response, back)
    return
  }
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  response.end(
    `<!doctype html><title>Access</title><a href="/callback?to=${encodeURIComponent(back)}">Sign in</a>`,
  )
}).listen(LOGIN_PORT)
