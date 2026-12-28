import { useEffect, useState } from 'react'

const STORAGE_KEY = 'model-lengkap'

/**
 * Pilihan "Tampilkan model lengkap": petri net tidak tumbuh mengikuti langkah.
 * Disimpan di browser supaya tetap sama setelah halaman dimuat ulang.
 */
export function useFullModel() {
  const [fullModel, setFullModel] = useState(() => localStorage.getItem(STORAGE_KEY) === '1')
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, fullModel ? '1' : '0')
  }, [fullModel])
  return [fullModel, setFullModel] as const
}
