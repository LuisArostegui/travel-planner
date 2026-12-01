import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { SignJWT, exportJWK, generateKeyPair } from 'jose'

export interface FakeAccess {
  teamDomain: string
  audience: 'test-aud'
  sign(sub: string, claims?: { exp?: number | null; aud?: string; iss?: string }): Promise<string>
  close(): Promise<void>
}

/** A local stand-in for the Cloudflare Access certs endpoint, signing RS256 tokens. */
export async function startFakeAccess(): Promise<FakeAccess> {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' }
  const server = createServer((request, response) => {
    if (request.url === '/cdn-cgi/access/certs') {
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify({ keys: [jwk] }))
      return
    }
    response.statusCode = 404
    response.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as AddressInfo
  const teamDomain = `http://127.0.0.1:${String(address.port)}`

  return {
    teamDomain,
    audience: 'test-aud',
    sign(sub, claims = {}) {
      const jwt = new SignJWT({})
        .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
        .setSubject(sub)
        .setIssuer(claims.iss ?? teamDomain)
        .setAudience(claims.aud ?? 'test-aud')
        .setIssuedAt()
      // `exp: null` omits the claim, to test that the Worker requires it.
      if (claims.exp !== null)
        jwt.setExpirationTime(claims.exp ?? Math.floor(Date.now() / 1000) + 300)
      return jwt.sign(privateKey)
    },
    close() {
      return new Promise<void>((resolve) => {
        server.close(() => {
          resolve()
        })
        server.closeAllConnections()
      })
    },
  }
}
