import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose'
import type { Env } from './env.ts'

export type AuthResult = { ok: true; accountId: string } | { ok: false; status: 401 | 500 }

export const DEV_ACCOUNT_COOKIE = 'tp-dev-account'

const DEV_COOKIE_VALUE = /^[A-Za-z0-9-]{1,64}$/
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

/**
 * jose errors that mean the token itself is not acceptable (401). Anything else, such as a
 * certs endpoint that is down, slow or answering garbage, is our failure (500), so the client
 * does not send the person to sign in again in a loop.
 */
const TOKEN_ERROR_CODES = new Set([
  'ERR_JWT_CLAIM_VALIDATION_FAILED',
  'ERR_JWT_EXPIRED',
  'ERR_JWT_INVALID',
  'ERR_JWS_INVALID',
  'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
  'ERR_JOSE_ALG_NOT_ALLOWED',
  'ERR_JOSE_NOT_SUPPORTED',
  'ERR_JWKS_NO_MATCHING_KEY',
])

class MissingSubjectError extends Error {
  constructor() {
    super('Token has no sub')
    this.name = 'MissingSubjectError'
  }
}

function isTokenError(error: unknown): boolean {
  if (error instanceof MissingSubjectError) return true
  return error instanceof errors.JOSEError && TOKEN_ERROR_CODES.has(error.code)
}

/**
 * The team domain as an origin (`https://<team>.cloudflareaccess.com`), tolerating one trailing
 * slash, or undefined when it is not an https origin. Plain http is accepted only for a loopback
 * host, which is what the local fake Access in the tests uses.
 */
function teamOrigin(raw: string): string | undefined {
  const trimmed = raw.endsWith('/') ? raw.slice(0, -1) : raw
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return undefined
  }
  const secure =
    parsed.protocol === 'https:' ||
    (parsed.protocol === 'http:' && LOCAL_HOSTS.has(parsed.hostname))
  if (!secure || parsed.username || parsed.password) return undefined
  return parsed.origin === trimmed ? parsed.origin : undefined
}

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
    requiredClaims: ['exp'],
  })
  if (typeof payload.sub !== 'string' || payload.sub === '') throw new MissingSubjectError()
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
    const origin = teamOrigin(teamDomain)
    if (!origin) return { ok: false, status: 500 }
    const token = request.headers.get('Cf-Access-Jwt-Assertion')
    if (!token) return { ok: false, status: 401 }
    try {
      const accountId = await verifyAccessJwt(
        token,
        { teamDomain: origin, audience },
        keysFor(origin),
      )
      return { ok: true, accountId }
    } catch (error) {
      if (isTokenError(error)) return { ok: false, status: 401 }
      console.error('Access verification failure', error instanceof Error ? error.name : 'error')
      return { ok: false, status: 500 }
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
