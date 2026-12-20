import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { ApiError, exportPdf, mineAlpha, mineHeuristic } from '../../api/client'
import type { Dataset, HeuristicSettings, MinerResult } from '../../api/types'
import { ErrorPanel } from '../../components/ErrorPanel'
import { renderForPdf } from '../../components/petriNetExport'
import { PetriNetView } from '../../components/PetriNetView'
import { StepViewer } from '../../components/StepViewer'
import { SummaryChips } from '../../components/SummaryChips'
import { WarningPanel } from '../../components/WarningPanel'
import { downloadBlob } from '../../lib/download'
import { useDebouncedValue } from '../../lib/useDebouncedValue'
import { ParameterPanel } from './ParameterPanel'

type Method = MinerResult['algorithm']
type Tab = 'model' | 'business'

const METHODS: Record<Method, string> = { alpha: 'Alpha Miner', heuristic: 'Heuristic Miner' }
const TABS: Record<Tab, string> = {
  model: 'Petri net & langkah',
  business: 'Analisis bisnis',
}

interface Props {
  dataset: Dataset
  onChangeDataset: () => void
}

export function Workspace({ dataset, onChangeDataset }: Props) {
  const [tab, setTab] = useState<Tab>('model')
  const [method, setMethod] = useState<Method>('alpha')
  const [overrides, setOverrides] = useState<Partial<HeuristicSettings>>({})
  const [stepIndex, setStepIndex] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const [selectedWarning, setSelectedWarning] = useState<string | null>(null)
  const netRef = useRef<HTMLDivElement>(null)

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
    mutationFn: async ({ petri_net, warnings }: MinerResult) =>
      exportPdf(
        id,
        method,
        method === 'heuristic' ? settings : {},
        renderForPdf(petri_net, warnings),
      ),
    onSuccess: ({ blob, filename }) => downloadBlob(blob, filename),
  })
  // Selama slider digeser, gambar di layar belum sesuai dengan parameternya.
  const isSettled = !query.isFetching && (method === 'alpha' || settings === overrides)

  // Jumlah langkah bisa berubah bila perhitungan dihentikan batas pengaman.
  const activeIndex = result ? Math.min(stepIndex, result.steps.length - 1) : 0
  // Peringatan yang diklik didahulukan dari sorotan langkah.
  const warning = result?.warnings.find(({ message }) => message === selectedWarning)
  const stepHighlight = showAll ? undefined : result?.steps[activeIndex].highlight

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

  return (
    <>
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
          <h1 className="text-lg font-bold [overflow-wrap:anywhere]">{dataset.filename}</h1>
          <SummaryChips summary={dataset.summary} />
          <div className="ml-auto flex gap-2">
            {tab === 'model' && (
              <button
                className="btn-primary"
                disabled={!result || !isSettled || report.isPending}
                onClick={() => result && report.mutate(result)}
              >
                {report.isPending ? 'Membuat PDF...' : 'Ekspor PDF'}
              </button>
            )}
            <button className="btn" onClick={onChangeDataset}>
              Ganti dataset
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1800px] space-y-3 px-4 py-3">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line">
          <div role="tablist" className="flex gap-1">
            {(Object.keys(TABS) as Tab[]).map((name) => (
              <button
                key={name}
                role="tab"
                aria-selected={tab === name}
                onClick={() => setTab(name)}
                className={`-mb-px border-b-4 px-3 py-1.5 font-semibold ${
                  tab === name
                    ? 'border-accent text-accent'
                    : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                {TABS[name]}
              </button>
            ))}
          </div>
          {tab === 'model' && (
            <div
              role="group"
              aria-label="Metode"
              className="mb-2 flex rounded-lg bg-slate-200 p-1"
            >
              {(Object.keys(METHODS) as Method[]).map((name) => (
                <button
                  key={name}
                  aria-pressed={method === name}
                  onClick={() => changeMethod(name)}
                  className={`rounded-md px-4 py-1 font-semibold ${
                    method === name ? 'bg-accent text-white' : 'hover:bg-slate-300'
                  }`}
                >
                  {METHODS[name]}
                </button>
              ))}
            </div>
          )}
        </div>

        {tab === 'business' ? (
          <p role="tabpanel" className="card px-6 py-16 text-center text-xl text-muted">
            Segera hadir
          </p>
        ) : (
          <div role="tabpanel" className="space-y-3">
            {report.error && (
              <ErrorPanel title="Ekspor PDF gagal" errors={errorsOf(report.error)} />
            )}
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
                {query.error instanceof ApiError && query.error.status === 404 ? (
                  <button className="btn mt-3" onClick={onChangeDataset}>
                    Upload ulang
                  </button>
                ) : (
                  <button className="btn mt-3" onClick={() => query.refetch()}>
                    Coba lagi
                  </button>
                )}
              </ErrorPanel>
            )}
            {!result && query.isFetching && (
              <p role="status" className="card px-6 py-16 text-center text-lg">
                Menghitung {METHODS[method]}...
              </p>
            )}
            {result && (
              <div aria-busy={query.isPlaceholderData} className="space-y-3">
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
                  className={`z-10 h-[55vh] min-h-80 bg-canvas ${showAll ? '' : 'tall:sticky tall:top-0'}`}
                >
                  <PetriNetView
                    net={result.petri_net}
                    highlight={warning?.related ?? stepHighlight}
                    warnings={result.warnings}
                    exportName={`petri-net-${method}`}
                  />
                </div>
                <StepViewer
                  steps={result.steps}
                  activeIndex={activeIndex}
                  onActiveIndexChange={changeStep}
                  showAll={showAll}
                  onShowAllChange={setShowAll}
                />
              </div>
            )}
          </div>
        )}
      </main>
    </>
  )
}

function errorsOf(error: Error): string[] {
  if (error instanceof ApiError) return error.body.errors
  return ['Gambar petri net tidak bisa dibuat. Muat ulang halaman, lalu coba lagi.']
}
