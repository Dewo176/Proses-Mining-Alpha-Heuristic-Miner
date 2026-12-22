import { useMutation } from '@tanstack/react-query'
import { BarChart3, FileDown, ListOrdered, UploadCloud } from 'lucide-react'
import { useState, type DragEvent } from 'react'
import { ApiError, loadSource } from '../../api/client'
import type { Dataset, DatasetSource } from '../../api/types'
import { ErrorPanel } from '../../components/ErrorPanel'
import { LogoMark } from '../../components/Logo'
import { Button } from '../../components/ui/button'
import { APP_NAME, APP_TAGLINE } from '../../lib/brand'
import { cn } from '../../lib/utils'
import { DatasetDetails } from '../dataset/DatasetDetails'
import { ThemeToggle } from '../shell/ThemeToggle'
import { MappingForm } from './MappingForm'
import { SampleCards } from './SampleCards'
import { UploadProgress } from './UploadProgress'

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

const BENEFITS = [
  {
    icon: ListOrdered,
    title: 'Langkah demi langkah',
    text: 'Setiap tabel, himpunan, dan threshold ditampilkan, lalu disorot di petri net.',
  },
  {
    icon: FileDown,
    title: 'Laporan PDF',
    text: 'Gambar petri net dan seluruh langkah perhitungan dalam satu file.',
  },
  {
    icon: BarChart3,
    title: 'Untuk pemilik bisnis',
    text: 'Bottleneck, varian, segmentasi, dan kasus menyimpang yang berisiko.',
  },
]

export function UploadPage({ notice, onReady }: Props) {
  const upload = useMutation<Dataset, Error, UploadInput>({
    mutationFn: ({ source }) => loadSource(source),
  })
  const input = upload.variables
  const rejection = upload.error instanceof ApiError ? upload.error.body : null
  const isOffline = upload.error instanceof ApiError && upload.error.connection === 'offline'
  const isIdle = !upload.isPending && !upload.data

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-end px-6">
        <ThemeToggle />
      </header>
      <main className="mx-auto max-w-6xl space-y-12 px-6 pb-16">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <div className="space-y-8 lg:pt-4">
            <div className="space-y-4">
              <LogoMark className="h-12 w-20" />
              <h1 className="text-3xl font-semibold tracking-tight">{APP_NAME}</h1>
              <p className="text-xl text-muted">{APP_TAGLINE}.</p>
            </div>
            <ul className="space-y-4">
              {BENEFITS.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex gap-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-ink">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <span>
                    <span className="block font-semibold">{title}</span>
                    <span className="text-sm text-muted">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-4">
            {upload.isPending && input ? (
              <UploadProgress name={input.name} />
            ) : upload.data && input ? (
              <UploadSummary
                dataset={upload.data}
                onContinue={() => onReady(upload.data, input.source)}
                onReset={() => upload.reset()}
              />
            ) : (
              <>
                {notice && !upload.error && (
                  <p role="alert" className="rounded-xl border border-accent/30 bg-accent-soft px-4 py-3 text-accent-ink">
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
                      <Button className="mt-3" onClick={() => upload.mutate(input)}>
                        Coba lagi
                      </Button>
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
              </>
            )}
          </div>
        </div>
        {isIdle && (
          <SampleCards
            onChoose={({ name, filename }) =>
              upload.mutate({ name: filename, source: { sample: name } })
            }
          />
        )}
      </main>
    </div>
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
      className={cn(
        'flex cursor-pointer flex-col items-center gap-4 rounded-xl border-2 border-dashed px-8 py-12 text-center transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent',
        dragging ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface hover:border-accent',
      )}
    >
      <span className="grid size-14 place-items-center rounded-full bg-accent-soft text-accent-ink">
        <UploadCloud aria-hidden className="size-7" />
      </span>
      <span className="space-y-1">
        <span className="block text-lg font-semibold">Tarik file event log ke sini</span>
        <span className="block text-sm text-muted">atau</span>
      </span>
      <span className="btn-primary">Pilih file</span>
      <span className="space-y-2 text-sm text-muted">
        <span className="block">File .csv atau .xlsx. Kolom wajib:</span>
        <span className="flex flex-wrap justify-center gap-1.5">
          {['case id', 'activity', 'timestamp'].map((column) => (
            <span key={column} className="rounded-md bg-subtle px-2 py-0.5 font-mono text-xs text-ink">
              {column}
            </span>
          ))}
        </span>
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
  return (
    <section className="card space-y-6 p-6">
      <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">
        {dataset.filename} berhasil dibaca
      </h2>
      <DatasetDetails dataset={dataset} />
      <div className="flex gap-2 border-t border-line pt-6">
        <Button variant="primary" onClick={onContinue} autoFocus>
          Lanjut ke analisis
        </Button>
        <Button onClick={onReset}>Pilih file lain</Button>
      </div>
    </section>
  )
}
