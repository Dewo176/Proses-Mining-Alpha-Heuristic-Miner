import { useState, type ReactNode } from 'react'

const ITEMS: [string, ReactNode][] = [
  ['Place', <circle key="place" cx="10" cy="10" r="7" />],
  ['Transition', <rect key="transition" x="3" y="3" width="14" height="14" />],
  ['Silent transition (τ)', <rect key="silent" x="8" y="2" width="4" height="16" fill="currentColor" />],
  [
    'Token awal',
    <g key="source">
      <circle cx="10" cy="10" r="7" />
      <circle cx="10" cy="10" r="2.5" fill="currentColor" />
    </g>,
  ],
  ['Place akhir', <circle key="sink" cx="10" cy="10" r="6.5" strokeWidth="3.5" />],
  [
    'Masalah struktural',
    <rect
      key="problem"
      x="3"
      y="3"
      width="14"
      height="14"
      className="stroke-problem"
      strokeWidth="2.5"
      strokeDasharray="4 2.5"
    />,
  ],
]

export function PetriNetLegend() {
  const [open, setOpen] = useState(true)
  return (
    <aside
      aria-label="Legenda"
      className="absolute right-2 bottom-1.5 flex items-center gap-3 rounded-md border border-line bg-white/95 px-2 py-0.5 text-sm"
    >
      {open && (
        <ul className="flex flex-wrap gap-x-3">
          {ITEMS.map(([name, shape]) => (
            <li key={name} className="flex items-center gap-1">
              <svg
                viewBox="0 0 20 20"
                className="size-4.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden
              >
                {shape}
              </svg>
              {name}
            </li>
          ))}
        </ul>
      )}
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="font-semibold text-muted hover:text-ink"
      >
        {open ? 'Ciutkan' : 'Legenda'}
      </button>
    </aside>
  )
}
