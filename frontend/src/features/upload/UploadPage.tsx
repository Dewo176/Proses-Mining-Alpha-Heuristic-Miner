import { useMutation } from '@tanstack/react-query'
import { useState, type DragEvent } from 'react'
import { ApiError, loadSource } from '../../api/client'
import type { Dataset, DatasetSource } from '../../api/types'
import { ErrorPanel } from '../../components/ErrorPanel'
import { SummaryChips } from '../../components/SummaryChips'
import { WarningPanel } from '../../components/WarningPanel'
import { MappingForm } from './MappingForm'
import { SampleMenu } from './SampleMenu'

interface UploadInput {
  /** Nama file, untuk ditampilkan. */
  name: string
  source: DatasetSource
}

interface Props {
  /** Alasan pengguna dikembalikan ke halaman ini. */
  notice: string | null
  onReady: (dataset: Dataset, source: DatasetSource) => void
}

export function UploadPage({ notice, onReady }: Props) {
  const upload = useMutation<Dataset, Error, UploadInput>({
    mutationFn: ({ source }) => loadSource(source),
  })
  const input = upload.variables
  const rejection = upload.error instanceof ApiError ? upload.error.body : null
  const isOffline = upload.error instanceof ApiError && upload.error.connection === 'offline'

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-10">
      <header>
        <h1 className="text-3xl font-semibold">Process Mining</h1>
        <p className="mt-1 text-lg text-muted">
          Ekstrak petri net dari event log dengan Alpha Miner dan Heuristic Miner, lengkap dengan
          langkah perhitungannya.
        </p>
      </header>

      {upload.isPending ? (
        <div role="status" className="card flex items-center gap-4 px-6 py-10">
          <span className="size-8 shrink-0 animate-spin rounded-full border-4 border-line-strong border-t-accent" />
          <div>
            <p className="text-lg font-semibold">Memproses event log...</p>
            <p className="text-muted">
              {input?.name}. File besar bisa butuh beberapa detik.
            </p>
          </div>
        </div>
      ) : upload.data && input ? (
        <UploadSummary
          dataset={upload.data}
          onContinue={() => onReady(upload.data, input.source)}
          onReset={() => upload.reset()}
        />
      ) : (
        <>
          {notice && !upload.error && (
            <p role="alert" className="card border-accent bg-accent-soft px-4 py-3">
              {notice}
            </p>
          )}
          {upload.error && (
            <ErrorPanel
              title={
                isOffline ? 'Server tidak bisa dihubungi' : `${input?.name} tidak bisa diproses`
              }
              errors={rejection?.errors ?? [upload.error.message]}
            >
              {isOffline && input && (
                <button className="btn mt-3" onClick={() => upload.mutate(input)}>
                  Coba lagi
                </button>
              )}
            </ErrorPanel>
          )}
          {input && rejection?.available_columns?.length ? (
            <MappingForm
              // Form dibuat ulang setiap kali ada jawaban baru dari backend.
              key={upload.submittedAt}
              columns={rejection.available_columns}
              detected={rejection.detected_mapping}
              onSubmit={(mapping) =>
                upload.mutate({ ...input, source: { ...input.source, mapping } })
              }
            />
          ) : null}
          <Dropzone onFile={(file) => upload.mutate({ name: file.name, source: { file } })} />
          <SampleMenu
            onChoose={({ name, filename }) =>
              upload.mutate({ name: filename, source: { sample: name } })
            }
          />
        </>
      )}
    </main>
  )
}

function Dropzone({ onFile }: { onFile: (file: File) => void }) {
  const [dragging, setDragging] = useState(false)

  function handleDrop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (file) onFile(file)
  }

  return (
    <label
      onDragOver={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`flex cursor-pointer flex-col items-center gap-3 rounded-lg border-2 border-dashed px-6 py-12 text-center focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-accent ${
        dragging ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface hover:bg-subtle'
      }`}
    >
      <span className="text-lg font-semibold">Tarik file event log ke sini</span>
      <span className="btn-primary">Pilih file</span>
      <span className="text-muted">
        File .csv atau .xlsx yang berisi case id, activity, dan timestamp
      </span>
      <input
        type="file"
        accept=".csv,.xlsx"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) onFile(file)
        }}
      />
    </label>
  )
}

interface SummaryProps {
  dataset: Dataset
  onContinue: () => void
  onReset: () => void
}

function UploadSummary({ dataset, onContinue, onReset }: SummaryProps) {
  const { mapping, summary, warnings, filename } = dataset
  return (
    <>
      <section className="card space-y-4 p-5">
        <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">{filename} berhasil dibaca</h2>
        <SummaryChips summary={summary} />
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-muted">Kolom case id</dt>
          <dd className="font-mono">{mapping.case_col}</dd>
          <dt className="text-muted">Kolom activity</dt>
          <dd className="font-mono">{mapping.activity_col}</dd>
          <dt className="text-muted">Kolom timestamp</dt>
          <dd className="font-mono">{mapping.timestamp_col}</dd>
          <dt className="text-muted">Kolom lain</dt>
          <dd className="font-mono">{summary.attribute_columns.join(', ') || 'tidak ada'}</dd>
        </dl>
        <div className="flex gap-2">
          <button className="btn-primary" onClick={onContinue} autoFocus>
            Lanjut ke analisis
          </button>
          <button className="btn" onClick={onReset}>
            Pilih file lain
          </button>
        </div>
      </section>
      <WarningPanel title="Peringatan data" warnings={warnings.map((message) => ({ message }))} />
    </>
  )
}
