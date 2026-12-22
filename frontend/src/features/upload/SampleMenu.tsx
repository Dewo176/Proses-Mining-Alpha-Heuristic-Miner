import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { getSamples } from '../../api/client'
import type { Sample } from '../../api/types'

/** File yang sudah ada di server, supaya demo tidak perlu membuka file explorer. */
export function SampleMenu({ onChoose }: { onChoose: (sample: Sample) => void }) {
  const [open, setOpen] = useState(false)
  const samples = useQuery({
    queryKey: ['samples'],
    queryFn: ({ signal }) => getSamples(signal),
    // File bisa saja baru disalin setelah halaman ini dibuka.
    staleTime: 0,
  })
  return (
    <section aria-label="Dataset contoh">
      <button
        className="btn flex w-full items-center justify-between"
        aria-expanded={open}
        onClick={() => {
          if (samples.error) samples.refetch()
          setOpen(!open)
        }}
      >
        Muat dataset contoh
        <span aria-hidden>{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="card mt-1 overflow-hidden">
          {samples.data ? (
            <ul className="divide-y divide-line">
              {samples.data.map((sample) => (
                <li key={sample.name}>
                  <button
                    className="block w-full px-4 py-2.5 text-left enabled:hover:bg-accent-soft disabled:bg-subtle disabled:text-muted"
                    disabled={!sample.available}
                    onClick={() => onChoose(sample)}
                  >
                    <span className="font-semibold">{sample.title}</span>
                    <span className="block text-muted">
                      {sample.available
                        ? sample.description
                        : `Belum tersedia. Salin dulu ${sample.filename} ke folder backend/data.`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : samples.isFetching ? (
            <p role="status" className="px-4 py-3">
              Memuat daftar dataset...
            </p>
          ) : (
            <p role="alert" className="px-4 py-3 text-danger-ink">
              {samples.error?.message}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
