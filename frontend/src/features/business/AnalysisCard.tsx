import { Lightbulb } from 'lucide-react'
import type { ReactNode } from 'react'

interface Props {
  title: string
  /** Satu kalimat kesimpulan untuk pemilik bisnis, dihitung di backend. */
  insight: string
  note?: string | null
  children?: ReactNode
}

export function AnalysisCard({ title, insight, note, children }: Props) {
  return (
    <section aria-label={title} className="card space-y-5 p-6">
      <div className="space-y-3">
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="flex max-w-[110ch] gap-3 rounded-lg bg-accent-soft px-4 py-3">
          <Lightbulb aria-hidden className="mt-0.5 size-5 shrink-0 text-accent-ink" />
          <span>
            <strong className="text-accent-ink">Artinya bagi bisnis:</strong> {insight}
          </span>
        </p>
      </div>
      {children}
      {note && <p className="max-w-[120ch] text-sm text-muted">{note}</p>}
    </section>
  )
}
