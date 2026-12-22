import { useQuery } from '@tanstack/react-query'
import { useReducedMotion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { getReplay } from '../../api/client'
import type { Highlight, HeuristicSettings, MinerResult } from '../../api/types'
import { PetriNetView } from '../../components/PetriNetView'
import { ReplayPanel } from './ReplayPanel'
import { buildTimeline } from './timeline'
import { usePlayback } from './usePlayback'

interface Props {
  datasetId: string
  method: 'alpha' | 'heuristic'
  /** Parameter Heuristic yang menghasilkan `result`. */
  settings: Partial<HeuristicSettings>
  result: MinerResult
  /** `result` masih hasil parameter lama, sementara yang baru dihitung. */
  stale: boolean
  highlight?: Highlight
}

/** Petri net dengan panel "Simulasi token" di sampingnya. */
export function NetWithReplay({ datasetId, method, settings, result, stale, highlight }: Props) {
  const [variantIndex, setVariantIndex] = useState(0)
  const hasNet = result.petri_net.places.length > 0
  const replay = useQuery({
    queryKey: ['replay', datasetId, method, method === 'heuristic' ? settings : {}, variantIndex],
    queryFn: ({ signal }) => getReplay(datasetId, method, settings, variantIndex, signal),
    enabled: hasNet && !stale,
  })
  const data = stale ? undefined : replay.data
  const timeline = useMemo(() => (data ? buildTimeline(data.events) : null), [data])
  const playback = usePlayback(timeline)
  const reducedMotion = useReducedMotion() ?? false
  const active = playback.started && timeline !== null
  const aliasOf = useMemo(
    () => Object.fromEntries(Object.entries(result.aliases).map(([alias, name]) => [name, alias])),
    [result.aliases],
  )
  const error = !hasNet
    ? 'Petri net tidak dibentuk, jadi tidak ada yang bisa diputar.'
    : (replay.error?.message ?? null)

  return (
    <div className="grid gap-4 lg:h-full lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="h-[55vh] min-h-80 lg:h-full lg:min-h-0">
        <PetriNetView
          net={result.petri_net}
          method={method}
          // Sorotan langkah dimatikan selama simulasi supaya tidak bertabrakan.
          highlight={active ? undefined : highlight}
          warnings={result.warnings}
          exportName={`petri-net-${method}`}
          replay={
            active
              ? {
                  timeline,
                  time: playback.time,
                  glow: playback.phase?.glow ?? null,
                  reducedMotion,
                }
              : null
          }
        />
      </div>
      <ReplayPanel
        replay={data}
        timeline={timeline}
        playback={playback}
        variantIndex={variantIndex}
        onVariantChange={setVariantIndex}
        aliasOf={aliasOf}
        error={error}
        loading={replay.isFetching || stale}
        note={
          active && highlight
            ? 'Sorotan langkah perhitungan dimatikan selama simulasi. Tekan Ulang untuk menyalakannya lagi.'
            : null
        }
      />
    </div>
  )
}
