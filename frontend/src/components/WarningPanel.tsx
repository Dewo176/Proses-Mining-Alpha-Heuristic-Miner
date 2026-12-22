import { AlertTriangle } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { Highlight } from '../api/types'

const MAX_OPEN_HEIGHT = 120

export interface WarningItem {
  message: string
  /** Elemen petri net yang disebut. Bila ada isinya, peringatan bisa diklik. */
  related?: Highlight
}

interface Props {
  title?: string
  warnings: WarningItem[]
  /** Mulai sebagai satu baris ringkasan bila peringatannya banyak atau tinggi. */
  autoCollapse?: boolean
  selected?: string | null
  onSelect?: (message: string) => void
}

export function WarningPanel({ warnings, ...props }: Props) {
  if (warnings.length === 0) return null
  // Key baru saat isinya berubah, supaya aturan ciut otomatis berlaku lagi.
  const key = warnings.map((warning) => warning.message).join('\n')
  return <Panel key={key} warnings={warnings} {...props} />
}

function Panel({
  title = 'Peringatan',
  warnings,
  autoCollapse = false,
  selected,
  onSelect,
}: Props) {
  const listRef = useRef<HTMLUListElement>(null)
  const [open, setOpen] = useState(!autoCollapse || warnings.length === 1)

  useLayoutEffect(() => {
    if (autoCollapse && (listRef.current?.offsetHeight ?? 0) > MAX_OPEN_HEIGHT) setOpen(false)
  }, [autoCollapse])

  function content(warning: WarningItem, text: string, className: string) {
    const { places = [], transitions = [], arcs = [] } = warning.related ?? {}
    if (!onSelect || places.length + transitions.length + arcs.length === 0) {
      return <span className={className}>{text}</span>
    }
    const active = warning.message === selected
    return (
      <button
        aria-pressed={active}
        title="Sorot di petri net"
        onClick={() => onSelect(warning.message)}
        className={`rounded px-1.5 text-left align-top ${
          active ? 'bg-warning-line/70' : 'hover:bg-warning-line/40'
        } ${className}`}
      >
        {text}
      </button>
    )
  }

  return (
    <section
      aria-label={title}
      className="rounded-xl border border-warning-line bg-warning-soft text-sm text-warning-ink"
    >
      <div className="flex items-center gap-3 px-4 py-2">
        <AlertTriangle aria-hidden className="size-4 shrink-0" />
        <span className="shrink-0 font-semibold">
          {title} ({warnings.length})
        </span>
        {!open && (
          <ul aria-label="Ringkasan peringatan" className="flex min-w-0 flex-1 gap-2">
            {warnings.map((warning) => (
              <li key={warning.message} className="flex min-w-0">
                {content(
                  warning,
                  summarize(warning.message),
                  'truncate underline decoration-dotted underline-offset-4',
                )}
              </li>
            ))}
          </ul>
        )}
        <button
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="ml-auto shrink-0 rounded px-1.5 font-semibold hover:bg-warning-line/40"
        >
          {open ? 'Ciutkan' : 'Tampilkan'}
        </button>
      </div>
      {open && (
        <ul ref={listRef} className="list-disc space-y-1.5 pr-4 pb-3 pl-12 leading-snug">
          {warnings.map((warning) => (
            <li key={warning.message}>{content(warning, warning.message, '')}</li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** "Self-loop: a, b. Penjelasan..." → "Self-loop" */
function summarize(message: string): string {
  return message.split(/[:.]\s/)[0]
}
