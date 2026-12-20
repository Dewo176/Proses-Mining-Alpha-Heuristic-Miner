import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WarningPanel, type WarningItem } from './WarningPanel'

const related = { places: [], transitions: ['t_e'], arcs: [] }
const noInput: WarningItem = { message: 'Tanpa place input: e. Penjelasan panjang.', related }
const noise: WarningItem = { message: 'Kemungkinan noise: c || e. Penjelasan lain.', related }
const button = (name: string | RegExp) => screen.getByRole('button', { name })

const fakeHeight = (height: number) =>
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(height)

afterEach(() => vi.restoreAllMocks())

describe('ciut otomatis', () => {
  it('meringkas lebih dari satu peringatan, dan bisa dibuka', () => {
    render(<WarningPanel autoCollapse warnings={[noInput, noise]} />)
    expect(screen.getByText('Tanpa place input')).toBeInTheDocument()
    expect(screen.queryByText(/Penjelasan/)).not.toBeInTheDocument()
    fireEvent.click(button('Tampilkan'))
    expect(screen.getAllByText(/Penjelasan/)).toHaveLength(2)
  })

  it('membuka satu peringatan yang pendek', () => {
    fakeHeight(120)
    render(<WarningPanel autoCollapse warnings={[noInput]} />)
    expect(screen.getByText(/Penjelasan/)).toBeInTheDocument()
  })

  it('menciutkan satu peringatan yang tingginya lebih dari 120 px, tetapi tetap bisa dibuka', () => {
    fakeHeight(121)
    render(<WarningPanel autoCollapse warnings={[noInput]} />)
    expect(screen.queryByText(/Penjelasan/)).not.toBeInTheDocument()
    fireEvent.click(button('Tampilkan'))
    expect(screen.getByText(/Penjelasan/)).toBeInTheDocument()
  })

  it('berlaku lagi saat isi peringatan berubah', () => {
    const { rerender } = render(<WarningPanel autoCollapse warnings={[noInput, noise]} />)
    fireEvent.click(button('Tampilkan'))
    rerender(<WarningPanel autoCollapse warnings={[noise, noInput]} />)
    expect(screen.queryByText(/Penjelasan/)).not.toBeInTheDocument()
  })
})

it('mengirim peringatan yang diklik, dari ringkasan maupun daftar lengkap', () => {
  const onSelect = vi.fn()
  render(
    <WarningPanel autoCollapse warnings={[noInput, noise]} selected={noise.message} onSelect={onSelect} />,
  )
  expect(button('Kemungkinan noise')).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(button('Tanpa place input'))
  fireEvent.click(button('Tampilkan'))
  fireEvent.click(button(/^Tanpa place input: e/))
  expect(onSelect.mock.calls).toEqual([[noInput.message], [noInput.message]])
})

it('tidak membuat tombol bila peringatan tidak menyebut elemen petri net', () => {
  render(<WarningPanel warnings={[{ message: 'Perhitungan dihentikan.' }]} onSelect={vi.fn()} />)
  expect(screen.getAllByRole('button')).toEqual([button('Ciutkan')])
})
