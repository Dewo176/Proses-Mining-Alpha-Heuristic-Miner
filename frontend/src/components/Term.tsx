import { Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { GLOSSARY, type GlossaryKey } from '../lib/glossary'
import { Tooltip } from './ui/tooltip'

interface Props {
  name: GlossaryKey
  /** Tanpa isi, yang tampil hanya ikon info di samping label. */
  children?: ReactNode
}

/** Istilah teknis dengan penjelasan satu kalimat saat ditunjuk atau difokus. */
export function Term({ name, children }: Props) {
  if (!children) {
    return (
      <Tooltip content={GLOSSARY[name]}>
        <button
          type="button"
          aria-label={`Penjelasan: ${GLOSSARY[name]}`}
          className="inline-flex cursor-help text-muted hover:text-ink"
        >
          <Info aria-hidden className="size-3.5" />
        </button>
      </Tooltip>
    )
  }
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
