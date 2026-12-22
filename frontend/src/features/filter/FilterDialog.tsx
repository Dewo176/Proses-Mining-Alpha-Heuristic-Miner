import { useMutation, useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { ApiError, filterDataset, getFilterOptions } from '../../api/client'
import type { Dataset, FilterCriteria, FilterOptions } from '../../api/types'
import { Dialog } from '../../components/Dialog'
import { ErrorPanel } from '../../components/ErrorPanel'
import { formatInteger } from '../../lib/format'

interface Props {
  dataset: Dataset
  onApplied: (dataset: Dataset) => void
  onClose: () => void
}

export function FilterDialog({ dataset, onApplied, onClose }: Props) {
  // Filter baru menggantikan yang lama, jadi selalu dihitung dari dataset asalnya.
  const sourceId = dataset.filter?.source_dataset_id ?? dataset.dataset_id
  const options = useQuery({
    queryKey: ['filter-options', sourceId],
    queryFn: ({ signal }) => getFilterOptions(sourceId, signal),
  })
  return (
    <Dialog title="Filter dataset" onClose={onClose}>
      {options.error && (
        <ErrorPanel title="Pilihan filter tidak bisa dimuat" errors={[options.error.message]} />
      )}
      {options.isPending && <p role="status">Memuat pilihan filter...</p>}
      {options.data ? (
        <FilterForm
          sourceId={sourceId}
          options={options.data}
          current={dataset.filter?.criteria}
          onApplied={onApplied}
          onClose={onClose}
        />
      ) : (
        <button className="btn mt-4" onClick={onClose}>
          Batal
        </button>
      )}
    </Dialog>
  )
}

interface FormProps {
  sourceId: string
  options: FilterOptions
  current: FilterCriteria | undefined
  onApplied: (dataset: Dataset) => void
  onClose: () => void
}

function FilterForm({ sourceId, options, current, onApplied, onClose }: FormProps) {
  const [startDate, setStartDate] = useState(current?.start_date ?? '')
  const [endDate, setEndDate] = useState(current?.end_date ?? '')
  const [values, setValues] = useState(current?.values ?? {})
  const filter = useMutation({
    mutationFn: (criteria: FilterCriteria) => filterDataset(sourceId, criteria),
    onSuccess: onApplied,
  })
  const isEmpty = !startDate && !endDate && Object.keys(values).length === 0

  function toggle(column: string, value: string) {
    const before = values[column] ?? []
    const after = before.includes(value) ? before.filter((v) => v !== value) : [...before, value]
    const { [column]: _, ...others } = values
    setValues(after.length ? { ...others, [column]: after } : others)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    filter.mutate({ start_date: startDate || null, end_date: endDate || null, values })
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <fieldset>
        <legend className="font-semibold">Tanggal case dimulai</legend>
        <div className="mt-2 flex flex-wrap gap-4">
          <DateInput label="Dari" value={startDate} options={options} onChange={setStartDate} />
          <DateInput label="Sampai" value={endDate} options={options} onChange={setEndDate} />
        </div>
      </fieldset>
      {options.columns.map(({ column, values: choices }) => (
        <fieldset key={column}>
          <legend className="font-semibold">
            {column}
            {!values[column] && <span className="font-normal text-muted"> (semua)</span>}
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {choices.map(({ value, cases }) => (
              <label
                key={value}
                className="flex cursor-pointer items-center gap-2 rounded-full border border-line px-3 py-1 transition-colors hover:bg-subtle has-[:checked]:border-accent has-[:checked]:bg-accent-soft"
              >
                <input
                  type="checkbox"
                  checked={values[column]?.includes(value) ?? false}
                  onChange={() => toggle(column, value)}
                />
                {value} <span className="text-sm text-muted">{formatInteger(cases)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {/* Menempel di bawah, supaya pesan error tidak perlu dicari dengan menggulir. */}
      <div className="sticky -bottom-6 -mx-6 -mb-6 space-y-3 border-t border-line bg-surface px-6 py-4">
        {filter.error && (
          <ErrorPanel
            title="Filter tidak bisa diterapkan"
            errors={
              filter.error instanceof ApiError ? filter.error.body.errors : [filter.error.message]
            }
          />
        )}
        <div className="flex justify-end gap-3">
          <button type="button" className="btn" onClick={onClose}>
            Batal
          </button>
          <button className="btn-primary" disabled={isEmpty || filter.isPending}>
            {filter.isPending ? 'Menerapkan...' : 'Terapkan filter'}
          </button>
        </div>
      </div>
    </form>
  )
}

interface DateProps {
  label: string
  value: string
  options: FilterOptions
  onChange: (value: string) => void
}

function DateInput({ label, value, options, onChange }: DateProps) {
  return (
    <label className="flex items-center gap-2">
      {label}
      <input
        type="date"
        value={value}
        min={options.start_date}
        max={options.end_date}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 rounded-lg border border-line-strong bg-surface px-2.5"
      />
    </label>
  )
}
