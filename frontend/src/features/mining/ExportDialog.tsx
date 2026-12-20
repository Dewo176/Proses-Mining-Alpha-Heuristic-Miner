import { useState } from 'react'
import { Dialog } from '../../components/Dialog'

interface Props {
  methodName: string
  /** Nilai awal centang "Sertakan ringkasan analisis bisnis". */
  withBusiness: boolean
  onExport: (includeBusiness: boolean) => void
  onClose: () => void
}

export function ExportDialog({ methodName, withBusiness, onExport, onClose }: Props) {
  const [includeBusiness, setIncludeBusiness] = useState(withBusiness)
  return (
    <Dialog title="Ekspor PDF" onClose={onClose}>
      <p>
        Laporan berisi petri net dan langkah perhitungan <strong>{methodName}</strong>.
      </p>
      <label className="mt-3 flex items-start gap-2.5">
        <input
          type="checkbox"
          className="mt-1 size-5"
          checked={includeBusiness}
          onChange={(event) => setIncludeBusiness(event.target.checked)}
        />
        <span>
          <strong>Sertakan ringkasan analisis bisnis</strong>
          <span className="block text-sm text-muted">
            KPI, bottleneck, perbandingan mesin dan manusia, serta kasus menyimpang
          </span>
        </span>
      </label>
      <div className="mt-5 flex justify-end gap-3">
        <button className="btn" onClick={onClose}>
          Batal
        </button>
        <button className="btn-primary" onClick={() => onExport(includeBusiness)}>
          Buat PDF
        </button>
      </div>
    </Dialog>
  )
}
