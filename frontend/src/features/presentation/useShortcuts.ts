import { useEffect, useRef } from 'react'
import { shortcutFor, type Shortcut } from './shortcuts'

/**
 * Mendengarkan keyboard di seluruh halaman. `handle` mengembalikan false bila
 * pintasan tidak berlaku di halaman ini; tombolnya lalu bekerja seperti biasa
 * (misalnya Spasi menggulir halaman).
 */
export function useShortcuts(presenting: boolean, handle: (shortcut: Shortcut) => boolean) {
  const latest = useRef(handle)
  useEffect(() => {
    latest.current = handle
  })
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return
      const shortcut = shortcutFor(event, presenting)
      if (shortcut && latest.current(shortcut)) event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [presenting])
}
