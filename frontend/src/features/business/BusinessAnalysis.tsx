import { useQuery } from '@tanstack/react-query'
import { getAnalysis } from '../../api/client'
import type { HeuristicSettings } from '../../api/types'
import { ErrorPanel } from '../../components/ErrorPanel'
import { DeviationsCard } from './DeviationsCard'
import { EvaluationCard } from './EvaluationCard'
import { KpiCard } from './KpiCard'
import { SegmentationCard } from './SegmentationCard'
import { TrendCard } from './TrendCard'
import { VariantsCard } from './VariantsCard'
import { WaitingCard } from './WaitingCard'

interface Props {
  datasetId: string
  /** Parameter Heuristic Miner yang sedang dipilih di slider. */
  settings: Partial<HeuristicSettings>
}

export default function BusinessAnalysis({ datasetId, settings }: Props) {
  const analysis = useQuery({
    queryKey: ['analysis', datasetId],
    queryFn: ({ signal }) => getAnalysis(datasetId, signal),
  })
  if (analysis.error) {
    return (
      <ErrorPanel title="Analisis bisnis gagal" errors={[analysis.error.message]}>
        <button className="btn mt-3" onClick={() => analysis.refetch()}>
          Coba lagi
        </button>
      </ErrorPanel>
    )
  }
  if (!analysis.data) {
    return (
      <p role="status" className="card px-6 py-16 text-center text-lg">
        Menghitung analisis bisnis...
      </p>
    )
  }
  const { kpi, variants, waiting, segmentation, trend, deviations } = analysis.data
  return (
    <div className="space-y-4">
      <KpiCard kpi={kpi} />
      <VariantsCard variants={variants} />
      <WaitingCard waiting={waiting} />
      <SegmentationCard segmentation={segmentation} />
      <TrendCard trend={trend} />
      <DeviationsCard datasetId={datasetId} deviations={deviations} />
      <EvaluationCard datasetId={datasetId} settings={settings} />
    </div>
  )
}
