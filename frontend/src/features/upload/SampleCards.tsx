import { useQuery } from '@tanstack/react-query'
import { FileWarning, FlaskConical, GitBranch, Shield, TableProperties, type LucideIcon } from 'lucide-react'
import { getSamples } from '../../api/client'
import type { Sample } from '../../api/types'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Skeleton } from '../../components/ui/skeleton'
import { formatInteger } from '../../lib/format'

const ICONS: Record<string, LucideIcon> = {
  asuransi: Shield,
  alpha_bersih: FlaskConical,
  heuristic_cabang: GitBranch,
  tidak_valid: FileWarning,
  kolom_berbeda: TableProperties,
}

/** File yang sudah ada di server, supaya demo tidak perlu membuka file explorer. */
export function SampleCards({ onChoose }: { onChoose: (sample: Sample) => void }) {
  const samples = useQuery({
    queryKey: ['samples'],
    queryFn: ({ signal }) => getSamples(signal),
    // File bisa saja baru disalin setelah halaman ini dibuka.
    staleTime: 0,
  })
  return (
    <section aria-labelledby="sample-title" className="space-y-4">
      <div>
        <h2 id="sample-title" className="text-lg font-semibold">
          Dataset contoh
        </h2>
        <p className="text-sm text-muted">Langsung dibuka dari server, tanpa memilih file.</p>
      </div>
      {samples.data ? (
        <ul
          aria-label="Dataset contoh"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
        >
          {samples.data.map((sample) => (
            <li key={sample.name}>
              <SampleCard sample={sample} onChoose={() => onChoose(sample)} />
            </li>
          ))}
        </ul>
      ) : samples.isPending ? (
        <div role="status" aria-label="Memuat daftar dataset" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {[0, 1, 2, 3, 4].map((index) => (
            <Skeleton key={index} className="h-40 rounded-xl" />
          ))}
        </div>
      ) : (
        <div role="alert" className="card flex items-center justify-between gap-4 p-4 text-sm">
          <span className="text-danger-ink">{samples.error?.message}</span>
          <Button size="sm" onClick={() => samples.refetch()}>
            Coba lagi
          </Button>
        </div>
      )}
    </section>
  )
}

function SampleCard({ sample, onChoose }: { sample: Sample; onChoose: () => void }) {
  const Icon = ICONS[sample.name] ?? TableProperties
  return (
    <button
      disabled={!sample.available}
      onClick={onChoose}
      className="card group flex h-full w-full flex-col gap-3 p-4 text-left transition-colors enabled:hover:border-accent enabled:hover:bg-accent-soft/40 disabled:bg-subtle"
    >
      <div className="flex w-full items-start justify-between gap-2">
        <span className="grid size-9 place-items-center rounded-lg bg-accent-soft text-accent-ink">
          <Icon aria-hidden className="size-5" />
        </span>
        <Badge>{formatInteger(sample.cases)} case</Badge>
      </div>
      <div className="space-y-1">
        <p className="font-semibold">{sample.title}</p>
        <p className="truncate font-mono text-xs text-muted">{sample.filename}</p>
      </div>
      <p className="text-sm text-muted">
        {sample.available
          ? sample.description
          : `Belum tersedia. Salin dulu ${sample.filename} ke folder backend/data.`}
      </p>
    </button>
  )
}
