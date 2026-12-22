import { Moon, Sun } from 'lucide-react'
import { Tooltip } from '../../components/ui/tooltip'
import { useTheme } from '../../lib/theme'

export function ThemeToggle() {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  const label = dark ? 'Pakai tema terang' : 'Pakai tema gelap'
  return (
    <Tooltip content={label}>
      <button
        onClick={toggle}
        aria-label="Tema gelap"
        aria-pressed={dark}
        className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-ink"
      >
        {dark ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
      </button>
    </Tooltip>
  )
}
