import { useState, type ReactNode } from 'react'
import type { MinerWarning, PetriNet } from '../api/types'
import type { GlossaryKey } from '../lib/glossary'
import { structuralIds } from './petriNetStyle'
import { Term } from './Term'

/** Istilah yang diberi penjelasan saat ditunjuk. */
const TERMS: Record<string, GlossaryKey> = {
  Place: 'place',
  Transition: 'transition',
  'Silent transition (τ)': 'tau',
}

const SHAPES: Record<string, ReactNode> = {
  Place: <circle cx="10" cy="10" r="7" strokeWidth="2" />,
  Transition: <rect x="3" y="3" width="14" height="14" rx="3" />,
  'Silent transition (τ)': <rect x="8" y="2" width="4" height="16" rx="1" fill="currentColor" />,
  'Token awal': (
    <>
      <circle cx="10" cy="10" r="7" />
      <circle cx="10" cy="10" r="2.5" fill="currentColor" />
    </>
  ),
  'Place akhir': <circle cx="10" cy="10" r="6.5" strokeWidth="3.5" />,
  'Masalah struktural': (
    <rect
      x="3"
      y="3"
      width="14"
      height="14"
      className="stroke-problem"
      strokeWidth="2.5"
      strokeDasharray="4 2.5"
    />
  ),
}

interface Props {
  net: PetriNet
  warnings: MinerWarning[]
}

/** Hanya menjelaskan bentuk yang benar-benar ada di petri net ini. */
export function PetriNetLegend({ net, warnings }: Props) {
  const [open, setOpen] = useState(true)
  const present: [string, boolean][] = [
    ['Place', net.places.some((place) => place.type === 'normal')],
    ['Transition', net.transitions.some((transition) => !transition.silent)],
    ['Silent transition (τ)', net.transitions.some((transition) => transition.silent)],
    ['Token awal', net.places.some((place) => place.type === 'source')],
    ['Place akhir', net.places.some((place) => place.type === 'sink')],
    ['Masalah struktural', structuralIds(warnings).size > 0],
  ]
  const names = present.filter(([, exists]) => exists).map(([name]) => name)
  if (names.length === 0) return null
  return (
    <aside
      aria-label="Legenda"
      className="absolute right-3 bottom-3 flex items-center gap-3 rounded-lg border border-line bg-surface/95 px-3 py-1 text-sm"
    >
      {open && (
        <ul className="flex flex-wrap gap-x-4">
          {names.map((name) => (
            <li key={name} className="flex items-center gap-1">
              <svg
                viewBox="0 0 20 20"
                className="size-4.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden
              >
                {SHAPES[name]}
              </svg>
              {TERMS[name] ? <Term name={TERMS[name]}>{name}</Term> : name}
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
