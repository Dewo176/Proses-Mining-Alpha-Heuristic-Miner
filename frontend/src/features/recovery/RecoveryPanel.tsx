import { ApiError } from '../../api/client'

const PROBLEMS = {
  offline: {
    title: 'Server tidak bisa dihubungi',
    explanation:
      'Server aplikasi mati atau sedang dimulai ulang. Bila jendela Backend sudah tertutup, ' +
      'jalankan lagi start-demo.ps1. Setelah itu tekan "Muat ulang dataset".',
  },
  lost: {
    title: 'Dataset hilang dari memori server',
    explanation:
      'Server sempat dimulai ulang, sedangkan dataset hanya disimpan di memori. ' +
      'Tekan "Muat ulang dataset" untuk memuatnya lagi.',
  },
}

export function describeProblem(error: ApiError) {
  return PROBLEMS[error.connection ?? 'offline']
}

interface Props {
  problem: ApiError
  isPending: boolean
  /** Kegagalan saat memuat ulang. */
  error: Error | null
  onReload: () => void
  onGiveUp: () => void
}

export function RecoveryPanel({ problem, isPending, error, onReload, onGiveUp }: Props) {
  return (
    <>
      <p>{describeProblem(problem).explanation}</p>
      <div role="status" className="mt-3 empty:hidden">
        {isPending
          ? 'Memuat ulang dataset... File besar bisa butuh beberapa detik.'
          : error && <span className="font-semibold text-danger-ink">{failureOf(error)}</span>}
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <button className="btn-primary" disabled={isPending} onClick={onReload} autoFocus>
          Muat ulang dataset
        </button>
        <button className="btn" disabled={isPending} onClick={onGiveUp}>
          Kembali ke halaman upload
        </button>
      </div>
    </>
  )
}

function failureOf(error: Error): string {
  if (error instanceof ApiError && error.connection === 'offline') {
    return 'Server masih belum bisa dihubungi. Tunggu sebentar, lalu coba lagi.'
  }
  return error.message
}
