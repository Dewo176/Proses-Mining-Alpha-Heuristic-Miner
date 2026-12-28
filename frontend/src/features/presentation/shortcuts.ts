/** Pintasan keyboard mode presentasi. Fungsi murni, supaya bisa diuji Vitest. */
import type { Section } from '../shell/sections'

export type Shortcut =
  | { kind: 'toggle' }
  | { kind: 'exit' }
  | { kind: 'help' }
  | { kind: 'step'; delta: -1 | 1 }
  | { kind: 'method' }
  | { kind: 'play' }
  | { kind: 'fit' }
  | { kind: 'section'; section: Section }

/** Tombol angka 1–4 membuka halaman ini. */
export const NUMBERED_SECTIONS: Section[] = ['discovery', 'comparison', 'business', 'export']

/** Isi overlay bantuan, berurutan. */
export const SHORTCUT_HELP: { keys: string[]; action: string }[] = [
  { keys: ['←', '→'], action: 'Langkah perhitungan sebelumnya / berikutnya' },
  { keys: ['M'], action: 'Ganti metode (Alpha ↔ Heuristic)' },
  { keys: ['Spasi'], action: 'Putar atau jeda simulasi token' },
  { keys: ['F'], action: 'Pas layar: petri net muat di kanvas' },
  { keys: ['1'], action: 'Penemuan proses' },
  { keys: ['2'], action: 'Perbandingan model' },
  { keys: ['3'], action: 'Analisis bisnis' },
  { keys: ['4'], action: 'Ekspor' },
  { keys: ['?'], action: 'Tampilkan atau tutup bantuan ini' },
  { keys: ['P'], action: 'Masuk atau keluar mode presentasi' },
  { keys: ['Esc'], action: 'Keluar dari mode presentasi' },
]

export interface KeyInput {
  key: string
  ctrlKey?: boolean
  altKey?: boolean
  metaKey?: boolean
  /** Elemen yang sedang fokus. */
  target?: EventTarget | null
}

/**
 * Kolom isian yang memakai tombol huruf dan panah sendiri. Dropdown tidak
 * termasuk: setelah varian dipilih dengan mouse, Spasi tetap memutar token.
 */
export function isEditable(target: EventTarget | null | undefined): boolean {
  if (!target || typeof (target as Element).tagName !== 'string') return false
  const element = target as HTMLElement
  if (element.isContentEditable) return true
  const tag = element.tagName.toLowerCase()
  if (tag === 'textarea') return true
  if (tag !== 'input') return false
  const type = ((element as HTMLInputElement).type || 'text').toLowerCase()
  return !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(type)
}

/**
 * Pintasan untuk satu tombol, atau null bila tombol itu dibiarkan. Di luar mode
 * presentasi hanya P yang aktif. Saat fokus di kolom isian semua pintasan mati,
 * kecuali Esc.
 */
export function shortcutFor(input: KeyInput, presenting: boolean): Shortcut | null {
  if (input.ctrlKey || input.altKey || input.metaKey) return null
  if (input.key === 'Escape') return presenting ? { kind: 'exit' } : null
  if (isEditable(input.target)) return null
  const key = input.key.length === 1 ? input.key.toLowerCase() : input.key
  if (key === 'p') return { kind: 'toggle' }
  if (!presenting) return null
  switch (key) {
    case '?':
      return { kind: 'help' }
    case 'ArrowLeft':
      return { kind: 'step', delta: -1 }
    case 'ArrowRight':
      return { kind: 'step', delta: 1 }
    case 'm':
      return { kind: 'method' }
    case ' ':
      return { kind: 'play' }
    case 'f':
      return { kind: 'fit' }
  }
  const number = Number(key)
  if (Number.isInteger(number) && number >= 1 && number <= NUMBERED_SECTIONS.length) {
    return { kind: 'section', section: NUMBERED_SECTIONS[number - 1] }
  }
  return null
}
