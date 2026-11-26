import { linkSchema, type Link } from './schema'

export type LinkUrlError = 'linkInvalid' | 'linkProtocol'

const MAX_LINK_LENGTH = 2000
/** A scheme the person wrote: `x://…`, or one that needs no slashes; "host:8080" is not one. */
const SCHEME =
  /^(?:[a-z][a-z0-9+.-]*:\/\/|(?:javascript|data|vbscript|mailto|tel|sms|file|blob|about):)/i

/**
 * Reads a typed link (TP-22): only `http` and `https` (D-21), so a stored `javascript:` URL can
 * never become a link. A bare domain ("civitatis.com/es") gets `https://`. The host needs a dot.
 * Returns the URL as the `URL` API normalises it.
 */
export function parseLinkUrl(
  raw: string,
): { ok: true; url: string } | { ok: false; error: LinkUrlError } {
  const text = raw.trim()
  if (text === '' || text.length > MAX_LINK_LENGTH) return { ok: false, error: 'linkInvalid' }
  const withScheme = SCHEME.test(text) ? text : `https://${text}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    return {
      ok: false,
      error: SCHEME.test(text) && !/^https?:/i.test(text) ? 'linkProtocol' : 'linkInvalid',
    }
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, error: 'linkProtocol' }
  }
  const host = url.hostname
  if (!host.includes('.') || host.startsWith('.') || host.endsWith('.')) {
    return { ok: false, error: 'linkInvalid' }
  }
  // The storage schema has the last word (it refuses, for example, a bare IP address).
  const valid =
    url.href.length <= MAX_LINK_LENGTH && linkSchema.shape.url.safeParse(url.href).success
  return valid ? { ok: true, url: url.href } : { ok: false, error: 'linkInvalid' }
}

/** "civitatis.com": the host without "www.", shown when a link has no label. */
export function linkDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** The text a link shows: its label, or else its domain. */
export function linkText(link: Pick<Link, 'url' | 'label'>): string {
  return link.label ?? linkDomain(link.url)
}
