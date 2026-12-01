import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { SignJWT, generateKeyPair } from 'jose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resolveAccount } from './auth.ts'
import { type FakeAccess, startFakeAccess } from './test/fakeAccess.ts'

const url = 'http://x.test/api/me'
const req = (target: string, headers: Record<string, string> = {}) =>
  new Request(target, { headers })

let access: FakeAccess
let cfg: { ACCESS_TEAM_DOMAIN: string; ACCESS_AUD: string }

beforeAll(async () => {
  access = await startFakeAccess()
  cfg = { ACCESS_TEAM_DOMAIN: access.teamDomain, ACCESS_AUD: access.audience }
})
afterAll(async () => {
  await access.close()
})

describe('resolveAccount', () => {
  it('resolves the token sub as the account', async () => {
    const token = await access.sign('owner-sub')
    await expect(
      resolveAccount(req(url, { 'Cf-Access-Jwt-Assertion': token }), cfg),
    ).resolves.toEqual({ ok: true, accountId: 'owner-sub' })
  })

  it.each([
    ['no token', undefined],
    ['expired', () => access.sign('s', { exp: Math.floor(Date.now() / 1000) - 60 })],
    ['no exp claim', () => access.sign('s', { exp: null })],
    ['wrong audience', () => access.sign('s', { aud: 'other' })],
    ['wrong issuer', () => access.sign('s', { iss: 'https://evil.cloudflareaccess.com' })],
    ['empty sub', () => access.sign('')],
  ])('answers 401 for %s', async (_, make) => {
    const headers = make ? { 'Cf-Access-Jwt-Assertion': await make() } : {}
    expect(await resolveAccount(req(url, headers), cfg)).toEqual({ ok: false, status: 401 })
  })

  it('answers 401 for a token signed by another key', async () => {
    const { privateKey } = await generateKeyPair('RS256')
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setSubject('s')
      .setIssuer(access.teamDomain)
      .setAudience('test-aud')
      .setExpirationTime('5m')
      .sign(privateKey)
    expect(await resolveAccount(req(url, { 'Cf-Access-Jwt-Assertion': token }), cfg)).toEqual({
      ok: false,
      status: 401,
    })
  })

  it('accepts a team domain with one trailing slash', async () => {
    const token = await access.sign('owner-sub')
    expect(
      await resolveAccount(req(url, { 'Cf-Access-Jwt-Assertion': token }), {
        ...cfg,
        ACCESS_TEAM_DOMAIN: `${access.teamDomain}/`,
      }),
    ).toEqual({ ok: true, accountId: 'owner-sub' })
  })

  it.each([
    ['without a scheme', 'team.cloudflareaccess.com'],
    ['over plain http', 'http://team.cloudflareaccess.com'],
    ['with a path', 'https://team.cloudflareaccess.com/cdn-cgi'],
    ['that is not a URL', 'https://'],
  ])('answers 500 for a team domain %s', async (_, domain) => {
    const token = await access.sign('owner-sub')
    expect(
      await resolveAccount(req(url, { 'Cf-Access-Jwt-Assertion': token }), {
        ...cfg,
        ACCESS_TEAM_DOMAIN: domain,
      }),
    ).toEqual({ ok: false, status: 500 })
  })

  it('answers 500 when the certs endpoint is down', async () => {
    const down = await startFakeAccess()
    const token = await down.sign('owner-sub')
    await down.close()
    expect(
      await resolveAccount(req(url, { 'Cf-Access-Jwt-Assertion': token }), {
        ACCESS_TEAM_DOMAIN: down.teamDomain,
        ACCESS_AUD: down.audience,
      }),
    ).toEqual({ ok: false, status: 500 })
  })

  it.each([
    ['answers with an error', 'error'],
    ['never answers', 'hang'],
  ] as const)(
    'answers 500 when the certs endpoint %s',
    async (_, behavior) => {
      const server = createServer((_request, response) => {
        if (behavior === 'error') {
          response.statusCode = 503
          response.end()
        }
      })
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
      const { port } = server.address() as AddressInfo
      try {
        const token = await access.sign('owner-sub')
        expect(
          await resolveAccount(req(url, { 'Cf-Access-Jwt-Assertion': token }), {
            ACCESS_TEAM_DOMAIN: `http://127.0.0.1:${String(port)}`,
            ACCESS_AUD: access.audience,
          }),
        ).toEqual({ ok: false, status: 500 })
      } finally {
        server.closeAllConnections()
        await new Promise<void>((resolve) =>
          server.close(() => {
            resolve()
          }),
        )
      }
    },
    15_000,
  )

  it('ignores DEV_ACCOUNT_ID when the Access config is set', async () => {
    expect(
      await resolveAccount(req('http://localhost/api/me'), { ...cfg, DEV_ACCOUNT_ID: 'dev' }),
    ).toEqual({ ok: false, status: 401 })
  })

  it('answers 500 when only one Access variable is set', async () => {
    expect(
      await resolveAccount(req('http://localhost/api/me'), { ACCESS_AUD: 'test-aud' }),
    ).toEqual({ ok: false, status: 500 })
  })

  it('answers 500 with no Access config and no dev identity', async () => {
    expect(await resolveAccount(req('http://localhost/api/me'), {})).toEqual({
      ok: false,
      status: 500,
    })
  })

  it('refuses the dev identity for a non-localhost host', async () => {
    expect(
      await resolveAccount(req('https://travel-planner.example.workers.dev/api/me'), {
        DEV_ACCOUNT_ID: 'dev',
      }),
    ).toEqual({ ok: false, status: 500 })
  })

  it('uses the dev identity on localhost', async () => {
    expect(await resolveAccount(req('http://127.0.0.1/api/me'), { DEV_ACCOUNT_ID: 'dev' })).toEqual(
      { ok: true, accountId: 'dev' },
    )
  })

  it('uses the dev cookie to separate local accounts', async () => {
    expect(
      await resolveAccount(req('http://localhost/api/me', { cookie: 'tp-dev-account=abc-1' }), {
        DEV_ACCOUNT_ID: 'e2e',
      }),
    ).toEqual({ ok: true, accountId: 'e2e:abc-1' })
    expect(
      await resolveAccount(req('http://localhost/api/me', { cookie: 'tp-dev-account=../x' }), {
        DEV_ACCOUNT_ID: 'e2e',
      }),
    ).toEqual({ ok: true, accountId: 'e2e' })
  })
})
