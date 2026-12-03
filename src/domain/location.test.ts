import { describe, expect, it } from 'vitest'
import {
  formatCoordinates,
  locationCoordinates,
  locationInputValue,
  mapsLinks,
  parseLocationInput,
  readableLocation,
} from './location'
import { locationSchema } from './schema'

describe('parseLocationInput', () => {
  it('reads empty as no location', () => {
    expect(parseLocationInput('')).toEqual({ ok: true, location: undefined })
    expect(parseLocationInput('   ')).toEqual({ ok: true, location: undefined })
  })

  it.each([
    ['38.7139, -9.1334', 38.7139, -9.1334],
    ['38.7139,-9.1334', 38.7139, -9.1334],
    [' 38.7139 -9.1334 ', 38.7139, -9.1334],
    ['+40.7580; -73.9855', 40.758, -73.9855],
    ['-90, 180', -90, 180],
    ['0, 0', 0, 0],
    ['-33.8568, 151.2153', -33.8568, 151.2153],
  ])('reads the coordinates %j', (text, latitude, longitude) => {
    expect(parseLocationInput(text)).toEqual({
      ok: true,
      location: { coordinates: { latitude, longitude } },
    })
  })

  it.each(['91, 0', '-90.5, 0', '0, 180.0001', '0, -181', '120, 200'])(
    'rejects the out-of-range coordinates %j',
    (text) => {
      expect(parseLocationInput(text)).toEqual({ ok: false, error: 'coordinatesOutOfRange' })
    },
  )

  it.each(['38.7139', '38,7139, -9,1334', '38.7., -9', '1, 2, 3', '- , -'])(
    'rejects number-only text that is not a pair of coordinates: %j',
    (text) => {
      expect(parseLocationInput(text)).toEqual({ ok: false, error: 'coordinatesUnreadable' })
    },
  )

  it('keeps any other text as an address, trimmed', () => {
    expect(parseLocationInput('  Rua da Rosa 1, Lisboa ')).toEqual({
      ok: true,
      location: { address: 'Rua da Rosa 1, Lisboa' },
    })
    expect(parseLocationInput('Calle 13 & 5ª, piso 2')).toEqual({
      ok: true,
      location: { address: 'Calle 13 & 5ª, piso 2' },
    })
  })

  it('rejects an address longer than 500 characters', () => {
    expect(parseLocationInput('a'.repeat(501))).toEqual({ ok: false, error: 'tooLong' })
  })

  describe('Google Maps links', () => {
    it('takes the place pin (!3d…!4d…) over the map centre (@…)', () => {
      const url =
        'https://www.google.com/maps/place/Castelo+de+S.+Jorge/@38.7139092,-9.1359566,17z/data=!3m1!4b1!4m6!3m5!1s0xd19347f!8m2!3d38.7139092!4d-9.1334!16s'
      expect(parseLocationInput(url)).toEqual({
        ok: true,
        location: {
          address: 'Castelo de S. Jorge',
          coordinates: { latitude: 38.7139092, longitude: -9.1334 },
          mapsUrl: url,
        },
      })
    })

    it('opens the searched place of a /maps/search/ path, not the map centre', () => {
      const url = 'https://www.google.com/maps/search/Castelo+de+S.+Jorge/@38.7223,-9.1393,13z'
      const result = parseLocationInput(url)
      expect(result).toEqual({
        ok: true,
        location: { address: 'Castelo de S. Jorge', mapsUrl: url },
      })
      if (result.ok && result.location) {
        expect(mapsLinks(result.location)?.waze).toBe(
          'https://waze.com/ul?q=Castelo%20de%20S.%20Jorge',
        )
      }
    })

    it('opens a named place without a pin by its name, not the map centre', () => {
      const url = 'https://www.google.com/maps/place/Torre+de+Bel%C3%A9m/@38.69,-9.21,15z'
      expect(parseLocationInput(url)).toEqual({
        ok: true,
        location: { address: 'Torre de Belém', mapsUrl: url },
      })
    })

    it('reads coordinates written as the searched place', () => {
      const url = 'https://www.google.com/maps/search/38.7139,+-9.1334/@38.72,-9.14,13z'
      expect(parseLocationInput(url)).toEqual({
        ok: true,
        location: { coordinates: { latitude: 38.7139, longitude: -9.1334 }, mapsUrl: url },
      })
    })

    it('reads the map centre when there is no pin', () => {
      const url = 'https://www.google.com/maps/@38.7223,-9.1393,15z'
      expect(parseLocationInput(url)).toEqual({
        ok: true,
        location: { coordinates: { latitude: 38.7223, longitude: -9.1393 }, mapsUrl: url },
      })
    })

    it.each([
      'https://www.google.com/maps/search/?api=1&query=47.5951518%2C-122.3316393',
      'https://maps.google.com/?q=47.5951518,-122.3316393',
      'https://www.google.es/maps?ll=47.5951518,-122.3316393&z=15',
      'https://google.com/maps/@?api=1&map_action=map&center=47.5951518%2C-122.3316393',
    ])('reads coordinates from the query of %s', (url) => {
      const result = parseLocationInput(url)
      expect(result).toEqual({
        ok: true,
        location: {
          coordinates: { latitude: 47.5951518, longitude: -122.3316393 },
          mapsUrl: url,
        },
      })
    })

    it('keeps a searched address when the link has no coordinates', () => {
      const url = 'https://www.google.com/maps/search/?api=1&query=Torre+de+Bel%C3%A9m%2C+Lisboa'
      expect(parseLocationInput(url)).toEqual({
        ok: true,
        location: { address: 'Torre de Belém, Lisboa', mapsUrl: url },
      })
    })

    it('rejects a short link, whose coordinates need the network', () => {
      expect(parseLocationInput('https://maps.app.goo.gl/abc123XYZ')).toEqual({
        ok: false,
        error: 'mapsShortLink',
      })
      expect(parseLocationInput('https://goo.gl/maps/abc123')).toEqual({
        ok: false,
        error: 'mapsShortLink',
      })
    })

    it('rejects a Google Maps link with out-of-range coordinates', () => {
      expect(parseLocationInput('https://www.google.com/maps/@95.1,-9.1,15z')).toEqual({
        ok: false,
        error: 'coordinatesOutOfRange',
      })
    })

    it('survives a malformed escape in the link', () => {
      const url =
        'https://www.google.com/maps/place/Bel%E0%A4%A/@38.7,-9.2,17z/data=!3d38.6916!4d-9.216'
      const result = parseLocationInput(url)
      expect(result.ok && result.location?.coordinates).toEqual({
        latitude: 38.6916,
        longitude: -9.216,
      })
    })

    it('rejects a Google Maps link with nothing to read', () => {
      expect(parseLocationInput('https://www.google.com/maps')).toEqual({
        ok: false,
        error: 'mapsLinkUnreadable',
      })
    })
  })

  it.each([
    'https://www.openstreetmap.org/#map=15/38.7/-9.1',
    'https://www.google.com/search?q=lisboa',
    'https://www.google.com/mapsfoo/@38.7,-9.1,15z',
    'https://evil.example/maps/@38.7,-9.1,15z',
    'https://google.com.evil.example/maps/@38.7,-9.1,15z',
    'javascript:alert(1)',
    'ftp://maps.google.com/?q=1,2',
  ])('rejects a link that is not Google Maps: %s', (text) => {
    expect(parseLocationInput(text)).toEqual({ ok: false, error: 'notMapsLink' })
  })

  it('always produces a location the schema accepts', () => {
    for (const text of [
      'Rua da Rosa 1',
      '38.7, -9.1',
      'https://www.google.com/maps/@38.7223,-9.1393,15z',
      'https://www.google.com/maps/search/?api=1&query=Bel%C3%A9m',
    ]) {
      const result = parseLocationInput(text)
      expect(result.ok && locationSchema.safeParse(result.location).success).toBe(true)
    }
  })
})

describe('readableLocation', () => {
  it('reads a bare maps link with the parser when address and coordinates are missing', () => {
    const mapsUrl = 'https://www.google.com/maps/search/?api=1&query=38.7139%2C-9.1334'
    expect(readableLocation({ mapsUrl })).toEqual({
      coordinates: { latitude: 38.7139, longitude: -9.1334 },
      mapsUrl,
    })
  })

  it('leaves a location with an address or coordinates as it is', () => {
    const location = { address: 'Rua da Rosa 1', mapsUrl: 'https://www.google.com/maps/@1,2,3z' }
    expect(readableLocation(location)).toBe(location)
  })

  it('leaves an unreadable bare link as it is', () => {
    const location = { mapsUrl: 'https://maps.app.goo.gl/x' }
    expect(readableLocation(location)).toBe(location)
  })
})

describe('locationInputValue', () => {
  it('gives back what the person typed or pasted', () => {
    expect(locationInputValue(undefined)).toBe('')
    expect(locationInputValue({ address: 'Rua da Rosa 1' })).toBe('Rua da Rosa 1')
    expect(locationInputValue({ coordinates: { latitude: 38.7, longitude: -9.1 } })).toBe(
      '38.7, -9.1',
    )
    expect(
      locationInputValue({
        address: 'Castelo',
        coordinates: { latitude: 38.7, longitude: -9.1 },
        mapsUrl: 'https://www.google.com/maps/@38.7,-9.1,15z',
      }),
    ).toBe('https://www.google.com/maps/@38.7,-9.1,15z')
  })
})

describe('formatCoordinates', () => {
  it('writes latitude, longitude with a point', () => {
    expect(formatCoordinates({ latitude: 38.7139, longitude: -9.1334 })).toBe('38.7139, -9.1334')
  })
})

describe('mapsLinks', () => {
  const coordinates = { latitude: 38.7139, longitude: -9.1334 }

  it('opens coordinates with the documented URL of each app', () => {
    expect(mapsLinks({ coordinates })).toEqual({
      google: 'https://www.google.com/maps/search/?api=1&query=38.7139%2C-9.1334',
      apple: 'https://maps.apple.com/place?coordinate=38.7139%2C-9.1334',
      waze: 'https://waze.com/ul?ll=38.7139%2C-9.1334&navigate=yes',
    })
  })

  it('searches an address, encoded', () => {
    expect(mapsLinks({ address: 'Rua da Rosa 1, Lisboa & más' })).toEqual({
      google:
        'https://www.google.com/maps/search/?api=1&query=Rua%20da%20Rosa%201%2C%20Lisboa%20%26%20m%C3%A1s',
      apple:
        'https://maps.apple.com/place?address=Rua%20da%20Rosa%201%2C%20Lisboa%20%26%20m%C3%A1s',
      waze: 'https://waze.com/ul?q=Rua%20da%20Rosa%201%2C%20Lisboa%20%26%20m%C3%A1s',
    })
  })

  it('prefers coordinates when there are both', () => {
    expect(mapsLinks({ address: 'Castelo', coordinates })?.waze).toBe(
      'https://waze.com/ul?ll=38.7139%2C-9.1334&navigate=yes',
    )
  })

  it('has nothing to open for a bare maps link', () => {
    expect(mapsLinks({ mapsUrl: 'https://www.google.com/maps' })).toBeNull()
  })
})

describe('locationCoordinates', () => {
  it('prefers the stored coordinates over the ones the link names', () => {
    const location = {
      coordinates: { latitude: 1, longitude: 2 },
      mapsUrl: 'https://www.google.com/maps/place/X/@1,1,17z/data=!3d38.7139!4d-9.1334',
    }
    expect(locationCoordinates(location)).toEqual({ latitude: 1, longitude: 2 })
  })

  it('reads the coordinates of a Google Maps link', () => {
    const location = {
      address: 'Rua da Rosa 1, Lisboa',
      mapsUrl: 'https://www.google.com/maps/place/X/@1,1,17z/data=!3d38.7139!4d-9.1334',
    }
    expect(locationCoordinates(location)).toEqual({ latitude: 38.7139, longitude: -9.1334 })
  })

  it('has no coordinates for an address only, an unreadable link or no location', () => {
    expect(locationCoordinates({ address: 'Rua da Rosa 1, Lisboa' })).toBeUndefined()
    expect(locationCoordinates({ mapsUrl: 'https://maps.app.goo.gl/x' })).toBeUndefined()
    expect(locationCoordinates(undefined)).toBeUndefined()
  })
})
