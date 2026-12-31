import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { JamDisplayContextProvider } from '@/context/JamDisplayContextProvider'
import { Address } from './Address'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

describe('<Address />', () => {
  it('labels the copy button for a chunked address', () => {
    render(<Address value="bc1qexample" chunked />, { wrapper: JamDisplayContextProvider })

    expect(screen.getByRole('button', { name: 'global.button_copy_address' })).toBeInTheDocument()
  })
})
