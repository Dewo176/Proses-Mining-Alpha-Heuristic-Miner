import { useState } from 'react'
import type { Waiting, WaitingTransition } from '../../api/types'
import { formatInteger, formatPercent } from '../../lib/format'
import { AnalysisCard } from './AnalysisCard'
import { heatColor, nameOf, sortTransitions, transitionId, type SortKey } from './processElements'
import { ProcessGraph } from './ProcessGraph'

const TITLE = 'Waktu tunggu dan bottleneck'
const COLUMNS: Record<SortKey, string> = {
  name: 'Dari → ke',
  count: 'Jumlah',
  median: 'Median',
  p90: 'P90',
  mean: 'Rata-rata',
  share: 'Porsi waktu tunggu',
}

export function WaitingCard({ waiting }: { waiting: Waiting }) {
  const [showRare, setShowRare] = useState(false)
  const { transitions, bottlenecks, total, insight, note } = waiting
  if (transitions.length === 0) return <AnalysisCard title={TITLE} insight={insight} />

  const rareCount = transitions.filter((t) => !t.frequent).length
  const truncated =
    total > transitions.length
      ? ` Ditampilkan ${formatInteger(transitions.length)} transisi terlama dari ${formatInteger(total)}.`
      : ''
  return (
    <AnalysisCard title={TITLE} insight={insight} note={note + truncated}>
      <ul aria-label="Bottleneck" className="space-y-2">
        {bottlenecks.map((bottleneck) => (
          <li
            key={transitionId(bottleneck)}
            className="rounded-md border-l-4 border-danger bg-danger-soft px-4 py-2 text-danger-ink"
          >
            <strong>Bottleneck:</strong> {bottleneck.explanation}
          </li>
        ))}
      </ul>
      <div>
        <ProcessGraph waiting={waiting} showRare={showRare} />
        <div className="mt-1.5 flex flex-wrap justify-between gap-x-6 text-sm text-muted">
          <span>Angka di arc adalah median. Makin tebal garisnya, makin sering dilalui.</span>
          {rareCount > 0 && (
            <label className="flex items-center gap-2 text-ink">
              <input
                type="checkbox"
                checked={showRare}
                onChange={(event) => setShowRare(event.target.checked)}
              />
              Gambar juga {formatInteger(rareCount)} transisi yang jarang
            </label>
          )}
        </div>
      </div>
      <TransitionTable transitions={transitions} />
    </AnalysisCard>
  )
}

function TransitionTable({ transitions }: { transitions: WaitingTransition[] }) {
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({
    key: 'median',
    descending: true,
  })
  return (
    <div className="max-h-96 overflow-auto rounded-md border border-line">
      <table aria-label="Waktu tunggu per transisi" className="w-full text-right tabular-nums">
        <thead className="sticky top-0 bg-subtle text-sm">
          <tr>
            {(Object.keys(COLUMNS) as SortKey[]).map((key) => {
              const isActive = sort.key === key
              return (
                <th
                  key={key}
                  aria-sort={
                    isActive ? (sort.descending ? 'descending' : 'ascending') : undefined
                  }
                  className={`px-3 py-1.5 ${key === 'name' ? 'text-left' : ''}`}
                >
                  <button
                    className="font-semibold hover:underline"
                    // Angka diurutkan dari yang terbesar dulu, nama dari A.
                    onClick={() =>
                      setSort({ key, descending: isActive ? !sort.descending : key !== 'name' })
                    }
                  >
                    {COLUMNS[key]}
                    <span aria-hidden> {isActive ? (sort.descending ? '▼' : '▲') : '↕'}</span>
                  </button>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {sortTransitions(transitions, sort.key, sort.descending).map((transition) => (
            <tr key={transitionId(transition)} className="border-t border-line">
              <td className="px-3 py-1 text-left">
                <span
                  aria-hidden
                  className="mr-2 inline-block h-3 w-3 rounded-full"
                  style={{ background: heatColor(transition.heat) }}
                />
                {nameOf(transition)}
                {!transition.frequent && <span className="text-sm text-muted"> (jarang)</span>}
              </td>
              <td className="px-3 py-1">{formatInteger(transition.count)}</td>
              <td className="px-3 py-1 whitespace-nowrap">{transition.median.text}</td>
              <td className="px-3 py-1 whitespace-nowrap">{transition.p90.text}</td>
              <td className="px-3 py-1 whitespace-nowrap">{transition.mean.text}</td>
              <td className="px-3 py-1">{formatPercent(transition.share_of_time)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
