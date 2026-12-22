import type { ReactNode } from 'react'
import { GLOSSARY, type GlossaryKey } from '../lib/glossary'
import { Tooltip } from './ui/tooltip'

/** Istilah teknis bergaris bawah titik-titik, dengan penjelasan saat ditunjuk atau difokus. */
export function Term({ name, children }: { name: GlossaryKey; children: ReactNode }) {
  return (
    <Tooltip content={GLOSSARY[name]}>
      <span
        tabIndex={0}
        className="cursor-help underline decoration-line-strong decoration-dotted underline-offset-4"
      >
        {children}
      </span>
    </Tooltip>
  )
}
