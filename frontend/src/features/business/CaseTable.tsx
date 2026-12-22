import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { downloadCasesCsv, getDeviatingCases } from '../../api/client'
import type { CaseFilter, DeviationCategory } from '../../api/types'
import { ErrorPanel } from '../../components/ErrorPanel'
import { downloadBlob } from '../../lib/download'
import { formatInteger } from '../../lib/format'
import { useDebouncedValue } from '../../lib/useDebouncedValue'

const PAGE_SIZE = 10

interface Props {
  datasetId: string
  categories: DeviationCategory[]
  filter: CaseFilter
  onFilterChange: (filter: CaseFilter) => void
}

export function CaseTable({ datasetId, categories, filter, onFilterChange }: Props) {
  const settled = useDebouncedValue(filter, 250)
  // Halaman kembali ke awal setiap kali filter berubah.
  const [position, setPosition] = useState({ filter: settled, page: 0 })
  const page = position.filter === settled ? position.page : 0
  const cases = useQuery({
    queryKey: ['cases', datasetId, settled, page],
    queryFn: ({ signal }) =>
      getDeviatingCases(datasetId, settled, page * PAGE_SIZE, PAGE_SIZE, signal),
    placeholderData: keepPreviousData,
  })
  const csv = useMutation({
    mutationFn: () => downloadCasesCsv(datasetId, filter),
    onSuccess: (blob) => downloadBlob(blob, 'case-menyimpang.csv'),
  })
  const error = cases.error ?? csv.error
  const total = cases.data?.total ?? 0
  const first = page * PAGE_SIZE
  const last = Math.min(first + PAGE_SIZE, total)

  return (
    <div>
      <h3 className="text-lg font-semibold">Daftar case menyimpang</h3>
      <div className="my-2 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          Jenis
          <select
            value={filter.category}
            onChange={(event) => onFilterChange({ ...filter, category: event.target.value })}
            className="max-w-96 rounded-md border border-line bg-surface px-2 py-1.5"
          >
            <option value="">Semua jenis</option>
            {categories.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Cari
          <input
            type="search"
            value={filter.search}
            onChange={(event) => onFilterChange({ ...filter, search: event.target.value })}
            placeholder="case id atau isi kolom"
            className="w-64 rounded-md border border-line bg-surface px-2 py-1.5"
          />
        </label>
        <button
          className="btn ml-auto"
          disabled={csv.isPending || total === 0}
          onClick={() => csv.mutate()}
        >
          Unduh CSV
        </button>
      </div>
      {error && <ErrorPanel title="Daftar case tidak bisa dimuat" errors={[error.message]} />}
      {cases.data && (
        <>
          <div
            aria-busy={cases.isPlaceholderData}
            className="overflow-auto rounded-md border border-line"
          >
            <table aria-label="Daftar case menyimpang" className="w-full text-left text-sm">
              <thead className="bg-subtle">
                <tr>
                  {cases.data.columns.map((column) => (
                    <th key={column} className="px-3 py-1.5 whitespace-nowrap">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cases.data.rows.map((row) => (
                  <tr key={row[0]} className="border-t border-line align-top">
                    {row.map((cell, index) => (
                      <td
                        key={index}
                        className={`px-3 py-1 ${index === 1 ? 'min-w-72' : 'whitespace-nowrap'}`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {total === 0 && (
              <p className="px-3 py-6 text-center text-muted">Tidak ada case yang cocok.</p>
            )}
          </div>
          <div className="mt-2 flex items-center gap-3">
            <button
              className="btn"
              disabled={page === 0}
              onClick={() => setPosition({ filter: settled, page: page - 1 })}
            >
              Sebelumnya
            </button>
            <button
              className="btn"
              disabled={last >= total}
              onClick={() => setPosition({ filter: settled, page: page + 1 })}
            >
              Berikutnya
            </button>
            <span role="status" className="text-muted">
              {total > 0 && `${formatInteger(first + 1)}–${formatInteger(last)} dari `}
              {formatInteger(total)} case
            </span>
          </div>
        </>
      )}
    </div>
  )
}
