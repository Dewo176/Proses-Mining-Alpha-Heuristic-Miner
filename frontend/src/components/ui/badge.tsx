import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { cn } from '../../lib/utils'

export const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap [&_svg]:size-3.5',
  {
    variants: {
      tone: {
        neutral: 'border-line bg-subtle text-muted',
        accent: 'border-transparent bg-accent-soft text-accent-ink',
        alpha: 'border-transparent bg-alpha-soft text-alpha-ink',
        heuristic: 'border-transparent bg-heuristic-soft text-heuristic-ink',
        warning: 'border-transparent bg-warning-soft text-warning-ink',
        danger: 'border-transparent bg-danger-soft text-danger-ink',
        success: 'border-transparent bg-success-soft text-success-ink',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
)

type Props = ComponentProps<'span'> & VariantProps<typeof badgeVariants>

export function Badge({ className, tone, ...props }: Props) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />
}
