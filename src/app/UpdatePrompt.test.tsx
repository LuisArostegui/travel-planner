import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { strings } from '../shared/strings'
import { pwaStub } from '../test/pwaRegisterStub'
import { UpdatePrompt } from './UpdatePrompt'

describe('UpdatePrompt', () => {
  beforeEach(() => {
    pwaStub.needRefresh = false
    pwaStub.updateServiceWorker.mockClear()
  })

  it('is hidden when there is no new version', () => {
    render(<UpdatePrompt />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('offers the update when a new version is waiting', () => {
    pwaStub.needRefresh = true
    render(<UpdatePrompt />)
    expect(screen.getByRole('status')).toHaveTextContent(strings.update.message)
    expect(screen.getByRole('button', { name: strings.update.apply })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: strings.update.later })).toBeInTheDocument()
  })

  it('applies the update only when asked', async () => {
    pwaStub.needRefresh = true
    render(<UpdatePrompt />)
    expect(pwaStub.updateServiceWorker).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: strings.update.apply }))
    expect(pwaStub.updateServiceWorker).toHaveBeenCalledWith(true)
  })

  it('hides on "Más tarde" without updating', async () => {
    pwaStub.needRefresh = true
    render(<UpdatePrompt />)
    await userEvent.click(screen.getByRole('button', { name: strings.update.later }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(pwaStub.updateServiceWorker).not.toHaveBeenCalled()
  })
})
