import { useState } from 'react'

interface Props {
  title?: string
  warnings: string[]
}

export function WarningPanel({ title = 'Peringatan', warnings }: Props) {
  const [open, setOpen] = useState(true)
  if (warnings.length === 0) return null
  return (
    <section
      aria-label={title}
      className="rounded-lg border-2 border-amber-400 bg-amber-50 text-amber-950"
    >
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-4 py-1.5 text-left font-bold"
      >
        <span>
          {title} ({warnings.length})
        </span>
        <span className="font-semibold">{open ? 'Ciutkan' : 'Tampilkan'}</span>
      </button>
      {open && (
        <ul className="list-disc space-y-1 pr-4 pb-2.5 pl-9 leading-snug">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
