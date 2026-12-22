import { APP_NAME } from '../lib/brand'
import { cn } from '../lib/utils'

/**
 * Lingkaran, kotak, lingkaran yang terhubung: place, transition, place.
 * `mono` memakai currentColor, untuk latar apa pun.
 */
export function LogoMark({ mono = false, className }: { mono?: boolean; className?: string }) {
  const stroke = mono ? 'currentColor' : 'var(--accent)'
  const fill = mono ? 'currentColor' : 'var(--accent)'
  return (
    <svg viewBox="0 0 40 24" className={cn('h-6 w-10', className)} aria-hidden fill="none">
      <circle cx="5.5" cy="12" r="4.25" stroke={stroke} strokeWidth="2" />
      <circle cx="5.5" cy="12" r="1.6" fill={fill} />
      <path d="M10 12h4.5" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <rect x="15" y="5" width="10" height="14" rx="3" fill={fill} />
      <path d="M25.5 12H30" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <circle cx="34.5" cy="12" r="4.25" stroke={stroke} strokeWidth="2.75" />
    </svg>
  )
}

export function Logo({ mono = false, className }: { mono?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark mono={mono} />
      <span className="text-lg font-semibold tracking-tight">{APP_NAME}</span>
    </span>
  )
}
