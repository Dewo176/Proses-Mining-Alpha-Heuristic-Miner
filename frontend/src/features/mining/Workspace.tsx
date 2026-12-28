import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { ApiError, exportPdf, mineAlpha, mineHeuristic } from '../../api/client'
import type { Dataset, HeuristicSettings, MinerResult } from '../../api/types'
import { ErrorPanel } from '../../components/ErrorPanel'
import { renderForPdf } from '../../components/petriNetExport'
import { StepViewer } from '../../components/StepViewer'
import { Button } from '../../components/ui/button'
import { toast } from '../../components/ui/toaster'
import { WarningPanel } from '../../components/WarningPanel'
import { downloadBlob } from '../../lib/download'
import { useDebouncedValue } from '../../lib/useDebouncedValue'
import { EvaluationCard } from '../business/EvaluationCard'
import { DatasetDetails } from '../dataset/DatasetDetails'
import { FilterDialog } from '../filter/FilterDialog'
import { NetWithReplay } from '../replay/NetWithReplay'
import { Breadcrumb } from '../shell/Breadcrumb'
import { type Section } from '../shell/sections'
import { Sidebar } from '../shell/Sidebar'
import { TopBar } from '../shell/TopBar'
import { ExportDialog, ExportForm } from './ExportDialog'
import { METHODS, MethodSwitch, type Method } from './MethodSwitch'
import { ParameterPanel } from './ParameterPanel'
import { PetriNetSkeleton } from './PetriNetSkeleton'
import { useFullModel } from './useFullModel'

// Dipisah karena pustaka grafiknya cukup besar; dimuat di belakang layar.
const loadBusinessAnalysis = () => import('../business/BusinessAnalysis')
const BusinessAnalysis = lazy(loadBusinessAnalysis)

interface ExportJob {
  result: MinerResult
  includeBusiness: boolean
}

interface Props {
  dataset: Dataset
  /** Pindah ke dataset turunan (hasil filter) atau kembali ke asalnya. */
  onOpenDataset: (dataset: Dataset) => void
  onChangeDataset: () => void
}

export function Workspace({ dataset, onOpenDataset, onChangeDataset }: Props) {
  const [section, setSection] = useState<Section>('discovery')
  const [method, setMethod] = useState<Method>('alpha')
  const [overrides, setOverrides] = useState<Partial<HeuristicSettings>>({})
  const [stepIndex, setStepIndex] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const [fullModel, setFullModel] = useFullModel()
  const [selectedWarning, setSelectedWarning] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'filter' | 'export' | null>(null)
  const netRef = useRef<HTMLDivElement>(null)

  // Tab bisnis tetap bisa dibuka walau server frontend mati setelah ini.
  useEffect(() => {
    loadBusinessAnalysis().catch(() => {})
  }, [])

  const id = dataset.dataset_id
  const settings = useDebouncedValue(overrides, 300)
  const alpha = useQuery({
    queryKey: ['mine', id, 'alpha'],
    queryFn: ({ signal }) => mineAlpha(id, signal),
    enabled: method === 'alpha',
  })
  const heuristic = useQuery({
    queryKey: ['mine', id, 'heuristic', settings],
    queryFn: ({ signal }) => mineHeuristic(id, settings, signal),
    enabled: method === 'heuristic',
    // Hasil lama tetap tampil saat slider digeser, supaya layar tidak berkedip.
    placeholderData: keepPreviousData,
  })
  const query = method === 'alpha' ? alpha : heuristic
  const result: MinerResult | undefined = query.data
  const report = useMutation({
    mutationFn: async ({ result, includeBusiness }: ExportJob) =>
      exportPdf(
        id,
        method,
        method === 'heuristic' ? settings : {},
        renderForPdf(result.petri_net, result.warnings),
        includeBusiness,
      ),
    onSuccess: ({ blob, filename }) => {
      downloadBlob(blob, filename)
      toast.success('PDF berhasil dibuat', { description: filename })
    },
  })
  // Selama slider digeser, gambar di layar belum sesuai dengan parameternya.
  const isSettled = !query.isFetching && (method === 'alpha' || settings === overrides)
  const canExport = Boolean(result) && isSettled && !report.isPending

  // Jumlah langkah bisa berubah bila perhitungan dihentikan batas pengaman.
  const activeIndex = result ? Math.min(stepIndex, result.steps.length - 1) : 0
  // Peringatan yang diklik didahulukan dari sorotan langkah.
  const warning = result?.warnings.find(({ message }) => message === selectedWarning)
  const stepHighlight = showAll ? undefined : result?.steps[activeIndex].highlight
  // Petri net tumbuh mengikuti langkah, kecuali bila semua langkah tampil sekaligus
  // atau sebuah peringatan sedang disorot.
  const reveal = fullModel || showAll || warning ? null : (result?.steps[activeIndex].reveal ?? null)

  function openDataset(next: Dataset) {
    setDialog(null)
    report.reset()
    changeStep(0)
    onOpenDataset(next)
  }

  function changeMethod(next: Method) {
    setMethod(next)
    report.reset()
    changeStep(0)
  }

  function changeStep(index: number) {
    setStepIndex(index)
    setSelectedWarning(null)
  }

  function toggleWarning(message: string) {
    setSelectedWarning(message === selectedWarning ? null : message)
    netRef.current?.scrollIntoView({ block: 'nearest' })
  }

  function startExport(includeBusiness: boolean) {
    setDialog(null)
    if (result) report.mutate({ result, includeBusiness })
  }

  const exportError = report.error && (
    <ErrorPanel title="Ekspor PDF gagal" errors={errorsOf(report.error)} />
  )

  const pages: Record<Section, ReactNode> = {
    dataset: (
      <Page crumbs={['Dataset', dataset.filename]} title="Dataset">
        <div className="card space-y-6 p-6">
          <DatasetDetails dataset={dataset} />
          <div className="flex flex-wrap gap-2 border-t border-line pt-6">
            <Button onClick={() => setDialog('filter')}>Filter dataset</Button>
            <Button onClick={onChangeDataset}>Ganti dataset</Button>
          </div>
        </div>
      </Page>
    ),
    discovery: (
      <Page
        crumbs={['Penemuan proses', METHODS[method]]}
        title="Penemuan proses"
        actions={<MethodSwitch method={method} onChange={changeMethod} />}
      >
        {exportError}
        {method === 'heuristic' && heuristic.data && (
          <ParameterPanel
            overrides={overrides}
            onChange={setOverrides}
            used={heuristic.data.parameters}
            numCases={dataset.summary.num_cases}
          />
        )}
        {query.error && (
          <ErrorPanel title="Perhitungan gagal" errors={[query.error.message]}>
            <Button className="mt-3" onClick={() => query.refetch()}>
              Coba lagi
            </Button>
          </ErrorPanel>
        )}
        {!result && query.isFetching && <PetriNetSkeleton label={`Menghitung ${METHODS[method]}...`} />}
        {result && (
          <div aria-busy={query.isPlaceholderData} className="space-y-4">
            <WarningPanel
              key={method}
              autoCollapse
              warnings={result.warnings}
              selected={selectedWarning}
              onSelect={toggleWarning}
            />
            {/* Menempel di atas supaya sorotan tetap terlihat saat membaca langkah. */}
            <div
              ref={netRef}
              className={`z-10 bg-background lg:h-[max(55vh,27rem)] ${showAll ? '' : 'tall:lg:sticky tall:lg:top-0'}`}
            >
              <NetWithReplay
                datasetId={id}
                method={method}
                settings={settings}
                result={result}
                stale={query.isPlaceholderData}
                highlight={warning?.related ?? stepHighlight}
                reveal={reveal}
                onShowFull={() => setFullModel(true)}
              />
            </div>
            <StepViewer
              steps={result.steps}
              activeIndex={activeIndex}
              onActiveIndexChange={changeStep}
              showAll={showAll}
              onShowAllChange={setShowAll}
              fullModel={fullModel}
              onFullModelChange={setFullModel}
            />
          </div>
        )}
      </Page>
    ),
    comparison: (
      <Page crumbs={['Perbandingan model']} title="Perbandingan model">
        <EvaluationCard datasetId={id} settings={settings} />
      </Page>
    ),
    business: (
      <Page crumbs={['Analisis bisnis']} title="Analisis bisnis">
        <Suspense fallback={<p role="status">Membuka analisis bisnis...</p>}>
          <BusinessAnalysis key={id} datasetId={id} />
        </Suspense>
      </Page>
    ),
    export: (
      <Page
        crumbs={['Ekspor', METHODS[method]]}
        title="Ekspor PDF"
        actions={<MethodSwitch method={method} onChange={changeMethod} />}
      >
        {exportError}
        <div className="grid max-w-5xl items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="card p-6">
            <ExportForm
              key={method}
              methodName={METHODS[method]}
              withBusiness={false}
              disabled={!canExport}
              onExport={startExport}
            />
            {report.isPending && (
              <p role="status" className="mt-4 text-sm text-muted">
                Membuat PDF...
              </p>
            )}
            {!result && query.isFetching && (
              <p role="status" className="mt-4 text-sm text-muted">
                Menghitung {METHODS[method]} dulu...
              </p>
            )}
          </div>
          <ReportContents />
        </div>
      </Page>
    ),
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar section={section} onNavigate={setSection} onChangeDataset={onChangeDataset} />
      <div className="min-w-0 flex-1">
        <TopBar
          dataset={dataset}
          exportLabel={report.isPending ? 'Membuat PDF...' : 'Ekspor PDF'}
          exportDisabled={!canExport}
          onFilter={() => setDialog('filter')}
          onExport={() => setDialog('export')}
          onFilterRemoved={openDataset}
        />
        <motion.main
          key={section}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="mx-auto max-w-[1600px] px-6 py-6"
        >
          {pages[section]}
        </motion.main>
      </div>
      {dialog === 'filter' && (
        <FilterDialog dataset={dataset} onApplied={openDataset} onClose={() => setDialog(null)} />
      )}
      {dialog === 'export' && result && (
        <ExportDialog
          methodName={METHODS[method]}
          withBusiness={section === 'business'}
          onExport={startExport}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}

interface PageProps {
  crumbs: string[]
  title: string
  actions?: ReactNode
  children: ReactNode
}

function Page({ crumbs, title, actions, children }: PageProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Breadcrumb items={crumbs} />
          <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
        </div>
        {actions}
      </div>
      {children}
    </div>
  )
}


function errorsOf(error: Error): string[] {
  if (error instanceof ApiError) return error.body.errors
  return ['Gambar petri net tidak bisa dibuat. Muat ulang halaman, lalu coba lagi.']
}

/** Urutan bagian laporan, sama dengan yang disusun backend (`export/pdf.py`). */
const REPORT_PARTS = [
  ['Halaman judul', 'nama dataset, metode, jumlah event, case, aktivitas, varian, dan filter'],
  ['Peringatan', 'peringatan data dan keterbatasan algoritma, bila ada'],
  ['Ringkasan analisis bisnis', 'hanya bila dicentang'],
  ['Petri net', 'gambar dari layar beserta tabel alias aktivitas'],
  ['Langkah perhitungan', 'setiap langkah lengkap dengan rumus dan tabelnya'],
]

function ReportContents() {
  return (
    <section aria-labelledby="isi-laporan" className="card p-6">
      <h3 id="isi-laporan" className="font-semibold">
        Isi laporan
      </h3>
      <ol className="mt-4 space-y-3">
        {REPORT_PARTS.map(([title, detail], index) => (
          <li key={title} className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-subtle text-xs font-semibold text-muted">
              {index + 1}
            </span>
            <span>
              <span className="block text-sm font-semibold">{title}</span>
              <span className="block text-sm text-muted">{detail}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
