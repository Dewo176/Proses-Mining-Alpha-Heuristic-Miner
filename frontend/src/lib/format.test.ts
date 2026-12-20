import { expect, it } from 'vitest'
import { formatDependency } from './format'

it('menandai dependency yang dibulatkan menjadi 1 dengan ≈, bukan >', () => {
  expect(formatDependency(0.99996)).toBe('≈1,000')
  expect(formatDependency(-0.99996)).toBe('≈-1,000')
  expect(formatDependency(0.9994)).toBe('0,999')
  expect(formatDependency(0.909)).toBe('0,909')
})
