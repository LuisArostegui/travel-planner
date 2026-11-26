import { describe, expect, it } from 'vitest'
import { linkDomain, linkText, parseLinkUrl } from './links'
import { linkSchema } from './schema'

describe('parseLinkUrl', () => {
  it.each([
    ['https://www.civitatis.com/es/lisboa/', 'https://www.civitatis.com/es/lisboa/'],
    ['http://example.com', 'http://example.com/'],
    ['  https://example.com/a b  ', 'https://example.com/a%20b'],
    ['civitatis.com/es/lisboa', 'https://civitatis.com/es/lisboa'],
    ['www.example.com', 'https://www.example.com/'],
    ['HTTPS://EXAMPLE.COM/Reserva?id=1#x', 'https://example.com/Reserva?id=1#x'],
    ['https://müller.de', 'https://xn--mller-kva.de/'],
    ['civitatis.com:8080/x', 'https://civitatis.com:8080/x'],
  ])('accepts %j as %j', (text, url) => {
    expect(parseLinkUrl(text)).toEqual({ ok: true, url })
  })

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'data:text/html,hi',
    'ftp://example.com',
    'mailto:ana@example.com',
    'file:///etc/passwd',
  ])('rejects the protocol of %j', (text) => {
    expect(parseLinkUrl(text)).toEqual({ ok: false, error: 'linkProtocol' })
  })

  it.each([
    '',
    '   ',
    'reserva',
    'https://',
    'https://localhost',
    'localhost:3000',
    'http://a b.com',
    'https:///x',
    'http://192.168.1.10',
  ])('rejects the invalid %j', (text) => {
    expect(parseLinkUrl(text)).toEqual({ ok: false, error: 'linkInvalid' })
  })

  it('rejects a link over 2000 characters', () => {
    expect(parseLinkUrl(`https://example.com/${'a'.repeat(2000)}`)).toEqual({
      ok: false,
      error: 'linkInvalid',
    })
  })

  it('always produces a URL the link schema accepts', () => {
    for (const text of ['civitatis.com', 'http://example.com/x?y=1', 'https://müller.de']) {
      const result = parseLinkUrl(text)
      if (!result.ok) throw new Error(text)
      expect(linkSchema.safeParse({ id: crypto.randomUUID(), url: result.url }).success).toBe(true)
    }
  })
})

describe('linkDomain and linkText', () => {
  it('shows the domain without www when there is no label', () => {
    expect(linkDomain('https://www.civitatis.com/es/lisboa/')).toBe('civitatis.com')
    expect(linkDomain('https://tickets.museu.pt/x')).toBe('tickets.museu.pt')
    expect(linkText({ url: 'https://www.civitatis.com/es/' })).toBe('civitatis.com')
    expect(linkText({ url: 'https://www.civitatis.com/es/', label: 'Free tour' })).toBe('Free tour')
  })
})
