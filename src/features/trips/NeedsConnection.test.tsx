import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { strings } from '../../shared/strings'
import { LinkList } from './LinkList'
import { LocationActions } from './LocationActions'

// TP-25 and the street-use journey: links and maps say they need a connection while offline,
// next to the links themselves (the bar under the header can be scrolled out of view).
const links = [{ id: 'l1', url: 'https://example.com/entradas', label: 'Entradas' }]
const location = { coordinates: { latitude: 38.7139, longitude: -9.1334 } }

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
})
