import { useState } from 'react'
import type { ColumnRole } from '../../api/types'

const ROLES: { role: ColumnRole; label: string; hint: string }[] = [
  { role: 'case_col', label: 'Case id', hint: 'Penanda satu kasus, misalnya nomor klaim' },
  { role: 'activity_col', label: 'Activity', hint: 'Nama langkah yang dikerjakan' },
  { role: 'timestamp_col', label: 'Timestamp', hint: 'Tanggal dan waktu kejadian' },
]

interface Props {
  columns: string[]
  detected?: Record<ColumnRole, string | null>
  onSubmit: (mapping: Record<ColumnRole, string>) => void
}

export function MappingForm({ columns, detected, onSubmit }: Props) {
  const [mapping, setMapping] = useState<Record<ColumnRole, string>>({
    case_col: detected?.case_col ?? '',
    activity_col: detected?.activity_col ?? '',
    timestamp_col: detected?.timestamp_col ?? '',
  })
  const complete = Object.values(mapping).every(Boolean)

  return (
    <form
      aria-label="Mapping kolom"
      className="card space-y-5 p-6"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(mapping)
      }}
    >
      <div>
        <h2 className="text-xl font-semibold">Tentukan kolomnya sendiri</h2>
        <p className="text-sm text-muted">
          Pilih kolom mana di file yang berisi ketiga data wajib. Kolom yang sudah dikenali terisi
          otomatis.
        </p>
      </div>
      {ROLES.map(({ role, label, hint }) => (
        <div key={role} className="grid items-center gap-x-4 sm:grid-cols-2">
          <div>
            <label htmlFor={role} className="block font-semibold">
              {label}
            </label>
            <span className="text-sm text-muted">{hint}</span>
          </div>
          <select
            id={role}
            value={mapping[role]}
            onChange={(event) => setMapping({ ...mapping, [role]: event.target.value })}
            className="h-9 rounded-lg border border-line-strong bg-surface px-3 text-sm"
          >
            <option value="">Pilih kolom...</option>
            {columns.map((column) => (
              <option key={column}>{column}</option>
            ))}
          </select>
        </div>
      ))}
      <button className="btn-primary" disabled={!complete}>
        Coba lagi dengan mapping ini
      </button>
    </form>
  )
}
