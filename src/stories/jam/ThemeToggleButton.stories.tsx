import type { Meta, StoryObj } from '@storybook/react-vite'
import { ThemeToggleButton } from '@/components/ui/jam/ThemeToggleButton'
import { useTheme } from '@/hooks/useTheme'

const meta: Meta = {
  title: 'Jam/ThemeToggleButton',
  tags: ['autodocs'],
}
export default meta

type Story = StoryObj

export const Default: Story = {
  render: () => {
    const { theme, setTheme } = useTheme()
    const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')

    return <ThemeToggleButton variant="default" theme={theme} onClick={toggleTheme} />
  },
}
