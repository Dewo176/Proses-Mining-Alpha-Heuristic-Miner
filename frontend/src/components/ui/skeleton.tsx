import type { ComponentProps } from 'react'
import { cn } from '../../lib/utils'

/** Kotak abu-abu yang berdenyut pelan; denyutnya berhenti bila gerakan dikurangi. */
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div aria-hidden className={cn('animate-pulse rounded-lg bg-subtle', className)} {...props} />
  )
}
