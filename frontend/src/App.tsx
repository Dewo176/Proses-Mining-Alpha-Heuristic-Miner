import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ApiError, filterDataset, getDataset, loadSource } from './api/client'
import type { Dataset } from './api/types'
import { Dialog } from './components/Dialog'
import { toast } from './components/ui/toaster'
import { ErrorPanel } from './components/ErrorPanel'
import { Workspace } from './features/mining/Workspace'
import { describeProblem, RecoveryPanel } from './features/recovery/RecoveryPanel'
import { useConnectionProblem } from './features/recovery/useConnectionProblem'
import { UploadPage } from './features/upload/UploadPage'
import { readSession, saveSession, type Session } from './lib/session'

export function App() {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(readSession)
  const [notice, setNotice] = useState<string | null>(null)
  const [problem, setProblem] = useConnectionProblem()
  const dataset = useQuery({
    queryKey: ['dataset', session?.datasetId],
    queryFn: ({ signal }) => getDataset(session!.datasetId, signal),
    enabled: session !== null,
  })
  const recovery = useMutation({
    mutationFn: recoverDataset,
    onSuccess: (recovered, { filename }) => {
      if (!recovered) {
        closeDataset(`Server sempat dimulai ulang. Pilih lagi file ${filename} untuk melanjutkan.`)
        return
      }
      openDataset(recovered)
      toast.success('Dataset dimuat ulang', { description: recovered.filename })
      // Dataset yang sama: cukup ulangi permintaan yang tadi gagal.
      queryClient.refetchQueries({
        type: 'active',
        predicate: (query) => query.state.status === 'error',
      })
    },
  })

  /** Tanpa `source`: dataset berasal dari file yang sama, misalnya hasil filter. */
  function openDataset(ready: Dataset, source = session?.source ?? null) {
    const next: Session = {
      datasetId: ready.dataset_id,
      filename: ready.filename,
      source,
      criteria: ready.filter?.criteria ?? null,
    }
    queryClient.setQueryData(['dataset', next.datasetId], ready)
    saveSession(next)
    setSession(next)
    setNotice(null)
    setProblem(null)
  }

  function closeDataset(reason: string | null = null) {
    saveSession(null)
    setSession(null)
    setNotice(reason)
    setProblem(null)
    recovery.reset()
  }

  if (session === null) {
    return (
      <UploadPage
        notice={notice}
        onReady={(ready, source) => {
          openDataset(ready, source)
          toast.success(`${ready.filename} dimuat`, {
            description: `${ready.summary.num_cases.toLocaleString('id-ID')} case siap dianalisis`,
          })
        }}
      />
    )
  }

  const panel = (shown: ApiError) => (
    <RecoveryPanel
      problem={shown}
      isPending={recovery.isPending}
      error={recovery.error}
      onReload={() => recovery.mutate(session)}
      onGiveUp={() => closeDataset()}
    />
  )
  if (dataset.data) {
    // Tanpa `key`: tab dan slider tetap sama saat filter dipasang atau dihapus.
    return (
      <>
        <Workspace
          dataset={dataset.data}
          onOpenDataset={openDataset}
          onChangeDataset={() => closeDataset()}
        />
        {problem && (
          <Dialog title={describeProblem(problem).title} onClose={() => setProblem(null)}>
            {panel(problem)}
          </Dialog>
        )}
      </>
    )
  }
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      {dataset.error instanceof ApiError && dataset.error.connection ? (
        <section role="alert" className="card p-6">
          <h1 className="mb-3 text-xl font-semibold">{describeProblem(dataset.error).title}</h1>
          {panel(dataset.error)}
        </section>
      ) : dataset.error ? (
        <ErrorPanel title="Dataset tidak bisa dibuka" errors={[dataset.error.message]}>
          <button className="btn mt-3" onClick={() => closeDataset()}>
            Kembali ke halaman upload
          </button>
        </ErrorPanel>
      ) : (
        <p role="status">Membuka dataset...</p>
      )}
    </main>
  )
}

/** Null bila filenya tidak lagi diingat, sehingga harus dipilih ulang. */
async function recoverDataset({ datasetId, source, criteria }: Session): Promise<Dataset | null> {
  try {
    return await getDataset(datasetId)
  } catch (error) {
    if (!(error instanceof ApiError && error.connection === 'lost')) throw error
  }
  if (!source) return null
  const dataset = await loadSource(source)
  return criteria ? filterDataset(dataset.dataset_id, criteria) : dataset
}
