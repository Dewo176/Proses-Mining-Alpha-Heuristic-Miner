import { useEffect, useState } from 'react'
import { Skeleton } from '../../components/ui/skeleton'

/**
 * Urutan pekerjaan server selama upload. Server tidak melaporkan kemajuannya,
 * jadi tidak ada langkah yang ditandai selesai sebelum jawabannya datang; yang
 * dihitung hanya waktu yang sudah berlalu.
 */
const STEPS = ['Membaca file', 'Memvalidasi kolom', 'Menyusun trace']

export function UploadProgress({ name }: { name: string }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <section role="status" aria-label="Memproses event log" className="card space-y-6 p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-lg font-semibold">Memproses event log...</p>
          <p className="truncate text-sm text-muted">
            {name}. File besar bisa butuh beberapa detik.
          </p>
        </div>
        <span className="shrink-0 text-sm text-muted tabular-nums">{seconds} detik</span>
      </div>
      <ol className="space-y-2">
        {STEPS.map((step) => (
          <li key={step} className="flex items-center gap-3 text-sm">
            <span aria-hidden className="size-2 animate-pulse rounded-full bg-accent" />
            {step}
          </li>
        ))}
      </ol>
      <div className="space-y-3 border-t border-line pt-6" aria-hidden>
        <div className="flex gap-2">
          {[0, 1, 2, 3, 4].map((index) => (
            <Skeleton key={index} className="h-6 w-24 rounded-full" />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-16" />
          ))}
        </div>
      </div>
    </section>
  )
}
