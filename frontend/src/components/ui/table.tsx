import type { ComponentProps } from 'react'
import { cn } from '../../lib/utils'

/**
 * Tabel data: header lengket, baris berselang warna tipis, hover per baris.
 * Angka rata kanan diatur per sel, karena tidak semua kolom berisi angka.
 */
export function TableFrame({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('overflow-auto rounded-xl border border-line', className)} {...props} />
}

export function Table({ className, ...props }: ComponentProps<'table'>) {
  return <table className={cn('w-full text-sm tabular-nums', className)} {...props} />
}

export function THead({ className, ...props }: ComponentProps<'thead'>) {
  return (
    <thead
      className={cn(
        'sticky top-0 z-[1] bg-subtle text-xs text-muted [&_th]:px-3 [&_th]:py-2 [&_th]:font-semibold',
        className,
      )}
      {...props}
    />
  )
}

export function TBody({ className, ...props }: ComponentProps<'tbody'>) {
  return (
    <tbody
      className={cn(
        '[&>tr]:border-t [&>tr]:border-line [&>tr:nth-child(even)]:bg-zebra [&>tr:hover]:bg-subtle [&_td]:px-3 [&_td]:py-2',
        className,
      )}
      {...props}
    />
  )
}
