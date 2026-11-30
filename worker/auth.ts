import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import type { Env } from './env.ts'

export type AuthResult = { ok: true; accountId: string } | { ok: false; status: 401 | 500 }

export const DEV_ACCOUNT_COOKIE = 'tp-dev-account'

const DEV_COOKIE_VALUE = /^[A-Za-z0-9-]{1,64}$/
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

// One JWKS per team domain: jose caches and rotates the keys inside it.
const keySets = new Map<string, JWTVerifyGetKey>()

function keysFor(teamDomain: string): JWTVerifyGetKey {
  let keys = keySets.get(teamDomain)
  if (!keys) {
    keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', teamDomain))
    keySets.set(teamDomain, keys)
  }
  return keys
}

export async function verifyAccessJwt(
  token: string,
  config: { teamDomain: string; audience: string },
  keys: JWTVerifyGetKey,
): Promise<string> {
  const { payload } = await jwtVerify(token, keys, {
    issuer: config.teamDomain,
    audience: config.audience,
    algorithms: ['RS256'],
  })
  if (typeof payload.sub !== 'string' || payload.sub === '') throw new Error('Token has no sub')
  return payload.sub
}

function devCookie(request: Request): string | undefined {
  const header = request.headers.get('cookie') ?? ''
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === DEV_ACCOUNT_COOKIE) {
      const value = rest.join('=')
      return DEV_COOKIE_VALUE.test(value) ? value : undefined
    }
  }
  return undefined
}

export async function resolveAccount(
  request: Request,
  env: Pick<Env, 'ACCESS_TEAM_DOMAIN' | 'ACCESS_AUD' | 'DEV_ACCOUNT_ID'>,
): Promise<AuthResult> {
  const teamDomain = env.ACCESS_TEAM_DOMAIN
  const audience = env.ACCESS_AUD
  const hasDomain = teamDomain !== undefined && teamDomain !== ''
  const hasAudience = audience !== undefined && audience !== ''

  if (hasDomain && hasAudience) {
    const token = request.headers.get('Cf-Access-Jwt-Assertion')
    if (!token) return { ok: false, status: 401 }
    try {
      const accountId = await verifyAccessJwt(token, { teamDomain, audience }, keysFor(teamDomain))
      return { ok: true, accountId }
    } catch {
      return { ok: false, status: 401 }
    }
  }
  if (hasDomain || hasAudience) return { ok: false, status: 500 }

  const devAccount = env.DEV_ACCOUNT_ID
  if (devAccount && LOCAL_HOSTS.has(new URL(request.url).hostname)) {
    const cookie = devCookie(request)
    return { ok: true, accountId: cookie ? `${devAccount}:${cookie}` : devAccount }
  }
  return { ok: false, status: 500 }
}
