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
