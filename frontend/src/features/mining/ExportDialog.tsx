import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { Button } from '../../components/ui/button'

interface FormProps {
  methodName: string
  /** Nilai awal centang "Sertakan ringkasan analisis bisnis". */
  withBusiness: boolean
  disabled?: boolean
  onExport: (includeBusiness: boolean) => void
  onCancel?: () => void
}

export function ExportForm({ methodName, withBusiness, disabled, onExport, onCancel }: FormProps) {
  const [includeBusiness, setIncludeBusiness] = useState(withBusiness)
  return (
    <div>
      <p>
        Laporan berisi petri net dan langkah perhitungan <strong>{methodName}</strong>.
      </p>
      <label className="mt-4 flex items-start gap-3 rounded-lg border border-line p-3">
        <input
          type="checkbox"
          className="mt-0.5 size-4"
          checked={includeBusiness}
          onChange={(event) => setIncludeBusiness(event.target.checked)}
        />
        <span>
          <span className="font-semibold">Sertakan ringkasan analisis bisnis</span>
          <span className="block text-sm text-muted">
            KPI, bottleneck, perbandingan mesin dan manusia, serta kasus menyimpang
          </span>
        </span>
      </label>
      <div className="mt-6 flex justify-end gap-2">
        {onCancel && <Button onClick={onCancel}>Batal</Button>}
        <Button variant="primary" disabled={disabled} onClick={() => onExport(includeBusiness)}>
          Buat PDF
        </Button>
      </div>
    </div>
  )
}

interface Props extends Omit<FormProps, 'onCancel'> {
  onClose: () => void
}

export function ExportDialog({ onClose, ...props }: Props) {
  return (
    <Dialog title="Ekspor PDF" onClose={onClose}>
      <ExportForm {...props} onCancel={onClose} />
    </Dialog>
  )
}
