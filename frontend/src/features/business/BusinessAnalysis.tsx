import { useQuery } from '@tanstack/react-query'
import { getAnalysis } from '../../api/client'
import { ErrorPanel } from '../../components/ErrorPanel'
import { Skeleton } from '../../components/ui/skeleton'
import { DeviationsCard } from './DeviationsCard'
import { KpiCard } from './KpiCard'
import { SegmentationCard } from './SegmentationCard'
import { TrendCard } from './TrendCard'
import { VariantsCard } from './VariantsCard'
import { WaitingCard } from './WaitingCard'

export default function BusinessAnalysis({ datasetId }: { datasetId: string }) {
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
      <div className="space-y-4">
        <div className="card space-y-5 p-6">
          <p role="status" className="text-muted">
            Menghitung analisis bisnis...
          </p>
          <Skeleton className="h-12" />
          <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-4">
            {[0, 1, 2, 3, 4].map((tile) => (
              <Skeleton key={tile} className="h-28" />
            ))}
          </div>
        </div>
        <div className="card grid gap-5 p-6 lg:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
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
    </div>
  )
}
