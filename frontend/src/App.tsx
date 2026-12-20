import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { getDataset } from './api/client'
import type { Dataset } from './api/types'
import { ErrorPanel } from './components/ErrorPanel'
import { Workspace } from './features/mining/Workspace'
import { UploadPage } from './features/upload/UploadPage'

// Disimpan per tab browser, supaya refresh tidak mengharuskan upload ulang.
const STORAGE_KEY = 'dataset_id'

export function App() {
  const queryClient = useQueryClient()
  const [datasetId, setDatasetId] = useState(() => sessionStorage.getItem(STORAGE_KEY))
  const dataset = useQuery({
    queryKey: ['dataset', datasetId],
    queryFn: ({ signal }) => getDataset(datasetId!, signal),
    enabled: datasetId !== null,
  })

  function openDataset(ready: Dataset) {
    queryClient.setQueryData(['dataset', ready.dataset_id], ready)
    sessionStorage.setItem(STORAGE_KEY, ready.dataset_id)
    setDatasetId(ready.dataset_id)
  }

  function closeDataset() {
    sessionStorage.removeItem(STORAGE_KEY)
    setDatasetId(null)
  }

  if (datasetId === null) return <UploadPage onReady={openDataset} />
  if (dataset.data) {
    // Tanpa `key`: tab dan slider tetap sama saat filter dipasang atau dihapus.
    return (
      <Workspace
        dataset={dataset.data}
        onOpenDataset={openDataset}
        onChangeDataset={closeDataset}
      />
    )
  }
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      {dataset.error ? (
        <ErrorPanel title="Dataset tidak bisa dibuka" errors={[dataset.error.message]}>
          <button className="btn mt-3" onClick={closeDataset}>
            Kembali ke halaman upload
          </button>
        </ErrorPanel>
      ) : (
        <p role="status">Membuka dataset...</p>
      )}
    </main>
  )
}
