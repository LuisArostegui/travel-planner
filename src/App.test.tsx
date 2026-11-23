import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from './App'

describe('App', () => {
  it('shows the trips page heading in Spanish', () => {
    render(<App />)

    expect(screen.getByRole('heading', { level: 1, name: 'Mis viajes' })).toBeVisible()
    expect(screen.getByText('Organiza cada viaje día a día, como una ruta.')).toBeVisible()
  })
})
