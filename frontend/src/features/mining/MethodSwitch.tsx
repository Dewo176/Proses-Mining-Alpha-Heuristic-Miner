import type { MinerResult } from '../../api/types'
import { cn } from '../../lib/utils'

export type Method = MinerResult['algorithm']

export const METHODS: Record<Method, string> = { alpha: 'Alpha Miner', heuristic: 'Heuristic Miner' }

/** Warna metode dipakai konsisten: violet untuk Alpha, teal untuk Heuristic. */
const ACTIVE: Record<Method, string> = {
  alpha: 'bg-alpha-strong text-white',
  heuristic: 'bg-heuristic-strong text-white',
}

interface Props {
  method: Method
  onChange: (method: Method) => void
}

export function MethodSwitch({ method, onChange }: Props) {
  return (
    <div role="group" aria-label="Metode" className="inline-flex rounded-lg border border-line bg-subtle p-1">
      {(Object.keys(METHODS) as Method[]).map((name) => (
        <button
          key={name}
          aria-pressed={method === name}
          onClick={() => onChange(name)}
          className={cn(
            'flex h-8 items-center gap-2 rounded-md px-3.5 text-sm font-semibold transition-colors',
            method === name ? ACTIVE[name] : 'text-muted hover:text-ink',
          )}
        >
          <span
            aria-hidden
            className={cn(
              'size-2 rounded-full',
              method === name ? 'bg-white' : name === 'alpha' ? 'bg-alpha' : 'bg-heuristic',
            )}
          />
          {METHODS[name]}
        </button>
      ))}
    </div>
  )
}
