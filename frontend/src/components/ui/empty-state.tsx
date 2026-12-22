import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

/** Ilustrasi kecil bergaya petri net: dua place dan satu transition yang pudar. */
function Illustration() {
  return (
    <svg viewBox="0 0 120 56" className="h-14 w-30" aria-hidden fill="none" strokeWidth="2">
      <circle cx="16" cy="28" r="10" className="stroke-line-strong" />
      <path d="M27 28h16" className="stroke-line-strong" strokeDasharray="3 3" />
      <rect x="45" y="14" width="30" height="28" rx="6" className="fill-subtle stroke-line-strong" />
      <path d="M77 28h16" className="stroke-line-strong" strokeDasharray="3 3" />
      <circle cx="104" cy="28" r="10" className="stroke-line-strong" />
      <circle cx="16" cy="28" r="3.5" className="fill-accent" />
    </svg>
  )
}

interface Props {
  title: string
  description?: ReactNode
  /** Ajakan bertindak, biasanya satu tombol. */
  action?: ReactNode
  className?: string
}

export function EmptyState({ title, description, action, className }: Props) {
  return (
    <div className={cn('flex flex-col items-center gap-3 px-6 py-10 text-center', className)}>
      <Illustration />
      <p className="font-semibold">{title}</p>
      {description && <p className="max-w-md text-sm text-muted">{description}</p>}
      {action}
    </div>
  )
}
