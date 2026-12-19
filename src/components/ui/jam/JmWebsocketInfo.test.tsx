import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { JmWebsocketInfo } from './JmWebsocketInfo'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

describe('<JmWebsocketInfo />', () => {
  it.each([
    { isOpen: false, isAuthenticated: false, name: 'footer.websocket_disconnected' },
    { isOpen: true, isAuthenticated: false, name: 'footer.websocket_connected' },
    { isOpen: true, isAuthenticated: true, name: 'footer.websocket_connected' },
  ])(
    'has the connection status as accessible name (open: $isOpen, authenticated: $isAuthenticated)',
    ({ isOpen, isAuthenticated, name }) => {
      render(<JmWebsocketInfo isOpen={isOpen} isAuthenticated={isAuthenticated} />)

      expect(screen.getByRole('button')).toHaveAccessibleName(name)
    },
  )

  it('updates the accessible name when the connection status changes', () => {
    const { rerender } = render(<JmWebsocketInfo isOpen={true} isAuthenticated={true} />)
    expect(screen.getByRole('button')).toHaveAccessibleName('footer.websocket_connected')

    rerender(<JmWebsocketInfo isOpen={false} isAuthenticated={false} />)
    expect(screen.getByRole('button')).toHaveAccessibleName('footer.websocket_disconnected')
  })
})
