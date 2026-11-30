// A stand-in for Cloudflare Access in front of `wrangler dev` (npm run preview:e2e), for e2e/session.spec.ts (TP-18).
// Playwright's routes cannot see the service worker's own update request for sw.js, so the
// expired session is simulated by a real HTTP server instead.
//
// - APP_PORT forwards to the local Worker (`wrangler dev`). While "expired", every request is redirected to the
//   sign-in page on LOGIN_PORT (another origin, as Access's team domain is).
// - LOGIN_PORT/login shows a "Sign in" link. Signing in redirects, as Access does, to the app's own
//   APP_PORT/cdn-cgi/access/authorized, which ends the expiry (Access sets its cookie there) and
//   redirects back. That step must reach the network: a service worker answering it from its cache
//   would leave the session expired.
// - APP_PORT/__access/{expire,deploy,reset}?session=<id> control it from the test. "deploy"
//   changes sw.js, as a new deployment would.
// - Both listen on localhost only.
// - State is per browser context: each test sets a `fake-access` cookie with its own id (cookies
//   ignore the port, so both servers see it), so parallel workers never share an expiry.
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http'

// e2e/session.spec.ts uses the same ports.
const APP_PORT = 4174
const LOGIN_PORT = 4175
const PREVIEW = { host: 'localhost', port: 4173 }

interface State {
  expired: boolean
  deployed: boolean
}
const sessions = new Map<string, State>()
const NONE: State = { expired: false, deployed: false }

function stateOf(incoming: IncomingMessage): State {
  const id = /(?:^|;\s*)fake-access=([^;]+)/.exec(incoming.headers.cookie ?? '')?.[1]
  return (id && sessions.get(id)) || NONE
}

function redirect(response: ServerResponse, location: string) {
  response.writeHead(302, { location, 'cache-control': 'no-store' })
  response.end()
}

function forward(incoming: IncomingMessage, response: ServerResponse, state: State) {
  const deployedScript = state.deployed && incoming.url === '/sw.js'
  const headers = { ...incoming.headers }
  // The changed sw.js is built from the preview's full plain text: ask for it uncompressed and
  // without validators, so the preview never answers 304 with an empty body.
  if (deployedScript) {
    delete headers['accept-encoding']
    delete headers['if-none-match']
    delete headers['if-modified-since']
  }
  const upstream = request(
    { ...PREVIEW, path: incoming.url, method: incoming.method, headers },
    (preview) => {
      if (deployedScript && preview.statusCode === 200) {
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
    const control = new URL(url, `http://localhost:${String(APP_PORT)}`)
    const id = control.searchParams.get('session')
    const action = control.pathname.slice('/__access/'.length)
    if (id) {
      const state = sessions.get(id) ?? { expired: false, deployed: false }
      sessions.set(id, state)
      if (action === 'expire') state.expired = true
      if (action === 'deploy') state.deployed = true
      if (action === 'reset') sessions.delete(id)
    }
    response.writeHead(204)
    response.end()
    return
  }
  const state = stateOf(incoming)
  if (url.startsWith('/cdn-cgi/access/authorized')) {
    state.expired = false
    const back = new URL(url, `http://localhost:${String(APP_PORT)}`).searchParams.get('to')
    redirect(response, back ?? '/')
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
  forward(incoming, response, state)
}).listen(APP_PORT, 'localhost')

createServer((incoming, response) => {
  const url = new URL(incoming.url ?? '/', `http://localhost:${String(LOGIN_PORT)}`)
  const back = url.searchParams.get('to') ?? `http://localhost:${String(APP_PORT)}/`
  if (url.pathname === '/callback') {
    redirect(
      response,
      `http://localhost:${String(APP_PORT)}/cdn-cgi/access/authorized?to=${encodeURIComponent(back)}`,
    )
    return
  }
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  response.end(
    `<!doctype html><title>Access</title><a href="/callback?to=${encodeURIComponent(back)}">Sign in</a>`,
  )
}).listen(LOGIN_PORT, 'localhost')
