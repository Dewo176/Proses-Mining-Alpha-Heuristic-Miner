import { expect, it } from 'vitest'
import { describeSettings } from './ParameterPanel'

it('hanya menyebut parameter yang diubah', () => {
  expect(describeSettings({})).toEqual([])
  expect(
    describeSettings({
      min_frequency_pct: 0,
      dependency_threshold: 0.8,
      all_tasks_connected: false,
    }),
  ).toEqual([
    'Dependency minimal 0,80',
    'Frekuensi minimal 0,0%',
    'Hubungkan semua aktivitas: tidak',
  ])
})
