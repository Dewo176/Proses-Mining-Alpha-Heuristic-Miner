import { CircleHelp, X } from 'lucide-react'
import { Button } from '../../components/ui/button'
import { Tooltip } from '../../components/ui/tooltip'
import { cn } from '../../lib/utils'
import type { Method } from '../mining/MethodSwitch'

interface Props {
  filename: string
  /** Isi indikator, misalnya "Alpha Miner · Langkah 3 dari 10". */
  location: string
  /** Metode yang sedang tampil, untuk warna titik indikator. */
  method: Method | null
  onHelp: () => void
  onExit: () => void
}

/** Baris tipis di atas layar presentasi; indikatornya di pojok kanan atas. */
export function PresentationBar({ filename, location, method, onHelp, onExit }: Props) {
  return (
    <div className="flex items-center gap-3 px-4 pt-3">
      <p className="min-w-0 truncate text-sm text-muted">{filename}</p>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <p
          data-testid="indikator-presentasi"
          aria-live="polite"
          className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold tabular-nums shadow-sm"
        >
          {method && (
            <span
              aria-hidden
              className={cn('size-2.5 rounded-full', method === 'alpha' ? 'bg-alpha' : 'bg-heuristic')}
            />
          )}
          {location}
        </p>
        <Tooltip content="Pintasan keyboard (?)">
          <Button
            size="sm"
            variant="ghost"
            className="w-8 px-0"
            aria-label="Pintasan keyboard"
            onClick={onHelp}
          >
            <CircleHelp aria-hidden />
          </Button>
        </Tooltip>
        <Button size="sm" variant="ghost" onClick={onExit}>
          <X aria-hidden />
          Keluar
          <kbd className="rounded border border-line px-1 text-xs text-muted">Esc</kbd>
        </Button>
      </div>
    </div>
  )
}
