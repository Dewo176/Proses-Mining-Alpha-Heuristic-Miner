import { expect, it } from 'vitest'
import { durationUnit, formatDependency, formatMonth, formatPercent } from './format'

it('menandai dependency yang dibulatkan menjadi 1 dengan ≈, bukan >', () => {
  expect(formatDependency(0.99996)).toBe('≈1,000')
  expect(formatDependency(-0.99996)).toBe('≈-1,000')
  expect(formatDependency(0.9994)).toBe('0,999')
  expect(formatDependency(0.909)).toBe('0,909')
})

it('tidak menulis 0,00% untuk persentase yang sangat kecil', () => {
  expect(formatPercent(97.55)).toBe('97,55%')
  expect(formatPercent(0.003)).toBe('<0,01%')
  expect(formatPercent(0)).toBe('0,00%')
})

it('menulis bulan dalam Bahasa Indonesia', () => {
  expect(formatMonth('2022-08')).toMatch(/^Agu\w* 2022$/)
})

it('memilih satuan sumbu dari durasi terlama', () => {
  expect(durationUnit(35 * 86400).name).toBe('hari')
  expect(durationUnit(47 * 3600).name).toBe('jam')
  expect(durationUnit(90).name).toBe('menit')
  expect(durationUnit(0).name).toBe('detik')
})
