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
    <section aria-label={title} className="card space-y-4 p-5">
      <div>
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="mt-1 max-w-[110ch]">
          <strong>Artinya bagi bisnis:</strong> {insight}
        </p>
      </div>
      {children}
      {note && <p className="max-w-[120ch] text-sm text-muted">{note}</p>}
    </section>
  )
}
