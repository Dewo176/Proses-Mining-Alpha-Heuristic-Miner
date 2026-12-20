import type { DatasetSource, FilterCriteria } from '../api/types'

/** Dataset yang sedang dibuka, dan cara memuatnya lagi bila server restart. */
export interface Session {
  datasetId: string
  filename: string
  /** null setelah refresh halaman bila datasetnya berupa file dari pengguna. */
  source: DatasetSource | null
  criteria: FilterCriteria | null
}

// Disimpan per tab browser, supaya refresh tidak mengharuskan upload ulang.
const STORAGE_KEY = 'dataset'

export function readSession(): Session | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null')
    return typeof saved?.datasetId === 'string' ? saved : null
  } catch {
    return null
  }
}

export function saveSession(session: Session | null) {
  if (!session) {
    sessionStorage.removeItem(STORAGE_KEY)
    return
  }
  // Isi file tidak bisa disimpan di sini; hanya nama dataset contoh yang bisa.
  const source = session.source && 'sample' in session.source ? session.source : null
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...session, source }))
}
