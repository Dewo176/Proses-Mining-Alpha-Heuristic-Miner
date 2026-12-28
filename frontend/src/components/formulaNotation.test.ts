import { describe, expect, it } from 'vitest'
import { notationTokens } from './formulaNotation'

describe('notationTokens', () => {
  it('menulis T_L sebagai subscript', () => {
    expect(notationTokens('T_I = { a }')).toEqual([
      { kind: 'text', text: 'T' },
      { kind: 'subscript', text: 'I' },
      { kind: 'text', text: ' = { a }' },
    ])
  })

  it('membiarkan nama parameter dengan garis bawah', () => {
    expect(notationTokens('min_frequency dan dependency_threshold, loop1_threshold')).toEqual([
      { kind: 'text', text: 'min_frequency dan dependency_threshold, loop1_threshold' },
    ])
  })

  it('mengubah subscript Unicode menjadi subscript biasa', () => {
    expect(notationTokens('tᵢ₊₁ dan F₂')).toEqual([
      { kind: 'text', text: 't' },
      { kind: 'subscript', text: 'i+1' },
      { kind: 'text', text: ' dan F' },
      { kind: 'subscript', text: '2' },
    ])
  })

  it('memiringkan huruf tunggal di rumus, bukan kata', () => {
    expect(notationTokens('a > b dan p(A,B) ∈ Y_L', true)).toEqual([
      { kind: 'variable', text: 'a' },
      { kind: 'text', text: ' > ' },
      { kind: 'variable', text: 'b' },
      { kind: 'text', text: ' dan ' },
      { kind: 'variable', text: 'p' },
      { kind: 'text', text: '(' },
      { kind: 'variable', text: 'A' },
      { kind: 'text', text: ',' },
      { kind: 'variable', text: 'B' },
      { kind: 'text', text: ') ∈ ' },
      { kind: 'variable', text: 'Y' },
      { kind: 'subscript', text: 'L' },
    ])
  })

  it('tidak memiringkan huruf di dalam kata seperti first(σ)', () => {
    expect(notationTokens('t = first(σ)', true)).toEqual([
      { kind: 'variable', text: 't' },
      { kind: 'text', text: ' = first(σ)' },
    ])
  })
})
