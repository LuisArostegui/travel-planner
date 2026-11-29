import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { strings } from '../../shared/strings'
import { PhoneActions } from './ContactActions'
import { LinkList } from './LinkList'
import { LocationActions } from './LocationActions'

// TP-25 and the street-use journey: links and maps say they need a connection while offline,
// next to the links themselves (the bar under the header can be scrolled out of view).
const links = [{ id: 'l1', url: 'https://example.com/entradas', label: 'Entradas' }]
const location = { coordinates: { latitude: 38.7139, longitude: -9.1334 } }

const whatsAppNote = new RegExp(
  strings.offline.whatsAppNeedsConnection.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
)
const mapsNote = new RegExp(
  strings.offline.mapsNeedConnection.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
)

function setOnline(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)
}

describe('links and maps offline', () => {
  it('saved links say they need a connection while offline', () => {
    setOnline(false)
    render(<LinkList links={links} />)
    expect(screen.getByText(strings.offline.linksNeedConnection)).toBeVisible()
    expect(screen.getByRole('link', { name: /Entradas/ })).toHaveAccessibleDescription(
      strings.offline.linksNeedConnection,
    )
  })

  it('saved links carry no note online', () => {
    setOnline(true)
    render(<LinkList links={links} />)
    expect(screen.queryByText(strings.offline.linksNeedConnection)).toBeNull()
  })

  it('"Abrir en…" says maps need a connection while offline; copying stays available', () => {
    setOnline(false)
    render(<LocationActions location={location} announce={vi.fn()} />)
    expect(screen.getByText(strings.offline.mapsNeedConnection)).toBeVisible()
    expect(
      screen.getByRole('button', { name: strings.location.openIn }),
    ).toHaveAccessibleDescription(mapsNote)
    expect(
      screen.getByRole('button', { name: strings.location.copyCoordinates }),
    ).not.toHaveAccessibleDescription(mapsNote)
  })

  it('"Abrir en…" carries no note online', () => {
    setOnline(true)
    render(<LocationActions location={location} announce={vi.fn()} />)
    expect(screen.queryByText(strings.offline.mapsNeedConnection)).toBeNull()
  })

  // Owner review: WhatsApp opened a tab with a network error and no warning beside it.
  it('WhatsApp says it needs a connection while offline; calling and copying do not', () => {
    setOnline(false)
    render(<PhoneActions phone="+351 912 345 678" announce={vi.fn()} />)
    expect(screen.getByText(strings.offline.whatsAppNeedsConnection)).toBeVisible()
    expect(screen.getByRole('link', { name: /WhatsApp/ })).toHaveAccessibleDescription(whatsAppNote)
    expect(
      screen.getByRole('link', { name: strings.contactActions.call }),
    ).not.toHaveAccessibleDescription(whatsAppNote)
    expect(
      screen.getByRole('button', { name: strings.contactActions.copyPhone }),
    ).not.toHaveAccessibleDescription(whatsAppNote)
  })

  it('WhatsApp carries no note online', () => {
    setOnline(true)
    render(<PhoneActions phone="+351 912 345 678" announce={vi.fn()} />)
    expect(screen.queryByText(strings.offline.whatsAppNeedsConnection)).toBeNull()
  })
})
