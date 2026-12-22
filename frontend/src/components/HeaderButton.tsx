import type { LucideIcon } from 'lucide-react'
import { cn } from '../lib/utils'
import { buttonVariants } from './ui/button'
import { Tooltip } from './ui/tooltip'

interface Props {
  icon: LucideIcon
  label: string
  onClick: () => void
  disabled?: boolean
  primary?: boolean
}

/** Di layar sempit hanya ikonnya yang tampil; namanya tetap ada di tooltip. */
export function HeaderButton({ icon: Icon, label, onClick, disabled, primary }: Props) {
  return (
    <Tooltip content={label}>
      <button
        className={cn(
          buttonVariants({ variant: primary ? 'primary' : 'outline' }),
          'max-wide:w-9 max-wide:px-0',
        )}
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={onClick}
      >
        <Icon aria-hidden />
        <span className="max-wide:hidden">{label}</span>
      </button>
    </Tooltip>
  )
}
