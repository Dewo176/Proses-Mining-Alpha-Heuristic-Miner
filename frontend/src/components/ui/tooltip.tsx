import { Tooltip as Primitive } from 'radix-ui'
import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

export const TooltipProvider = Primitive.Provider

interface Props {
  content: ReactNode
  children: ReactNode
  side?: 'top' | 'right' | 'bottom' | 'left'
  className?: string
}

/** `children` harus satu elemen yang bisa difokus, misalnya tombol. */
export function Tooltip({ content, children, side = 'top', className }: Props) {
  return (
    // Provider sendiri, seperti shadcn: komponen tetap jalan tanpa provider di atasnya.
    <Primitive.Provider delayDuration={250}>
      <Primitive.Root>
        <Primitive.Trigger asChild>{children}</Primitive.Trigger>
        <Primitive.Portal>
          <Primitive.Content
            side={side}
            sideOffset={6}
            collisionPadding={8}
            className={cn(
              'z-[60] max-w-72 rounded-lg bg-[#0f172a] px-3 py-2 text-sm text-white shadow-lg dark:bg-[#e2e8f0] dark:text-[#0f172a]',
              className,
            )}
          >
            {content}
          </Primitive.Content>
        </Primitive.Portal>
      </Primitive.Root>
    </Primitive.Provider>
  )
}
