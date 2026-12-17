// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { ShareButton } from './share-button'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ShareButton', () => {
  test('shares the link with its text', async () => {
    const share = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, share })
    render(<ShareButton url="https://malifaux.uk/x" title="T" text="hello" />)
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    expect(share).toHaveBeenCalledWith({ title: 'T', text: 'hello', url: 'https://malifaux.uk/x' })
  })
})
