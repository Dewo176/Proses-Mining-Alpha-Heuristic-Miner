import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { MinerResult, Step } from '../api/types'
import alphaL1 from '../test/fixtures/alpha-l1.json'
import heuristicXor from '../test/fixtures/heuristic-xor.json'
import { FormulaCard } from './FormulaCard'
import { StepViewer } from './StepViewer'

const alpha = alphaL1 as MinerResult
const heuristic = heuristicXor as MinerResult

function step(result: MinerResult, id: string): Step {
  return result.steps.find((s) => s.id === id)!
}

function showStep(result: MinerResult, target: Step) {
  render(
    <StepViewer
      steps={[target]}
      method={result.algorithm}
      activeIndex={0}
      onActiveIndexChange={() => {}}
      showAll={false}
      onShowAllChange={null}
      fullModel
      onFullModelChange={() => {}}
    />,
  )
}

describe('FormulaCard', () => {
  it('menampilkan setiap bagian rumus, cara membaca, dan contohnya', () => {
    const card = step(alpha, 'activity_sets').formula_card!
    render(<FormulaCard card={card} method="alpha" />)
    const formulas = screen.getAllByTestId('rumus')
    expect(formulas.map((f) => f.textContent)).toEqual([
      'TL = { t | ∃σ ∈ L : t ∈ σ }',
      'TI = { t | ∃σ ∈ L : t = first(σ) }',
      'TO = { t | ∃σ ∈ L : t = last(σ) }',
    ])
    // T_I ditulis dengan subscript, dan variabel dicetak miring.
    expect(within(formulas[1]).getByText('I').tagName).toBe('SUB')
    expect(within(formulas[1]).getAllByText('t')[0].tagName).toBe('I')
    expect(screen.getAllByText('Dibaca:')).toHaveLength(3)
    expect(screen.getAllByText('Di data ini:')).toHaveLength(3)
    expect(screen.getByText(/semua 6 case dimulai dengan a/)).toBeInTheDocument()
  })

  it('menjelaskan simbol yang dipakai di rumus itu saja', () => {
    const card = step(alpha, 'directly_follows').formula_card!
    render(<FormulaCard card={card} method="alpha" />)
    expect(screen.getByText('Simbol:')).toBeInTheDocument()
    expect(screen.getByText('= ada setidaknya satu')).toBeInTheDocument()
    expect(screen.queryByText('= untuk setiap')).not.toBeInTheDocument()
  })

  it('mewarnai contoh dari data dengan warna metode', () => {
    const card = step(heuristic, 'dependency').formula_card!
    render(<FormulaCard card={card} method="heuristic" />)
    const example = screen.getAllByText('Di data ini:')[0].parentElement!
    expect(example).toHaveClass('text-heuristic-ink')
    expect(example.textContent).toMatch(/[a-z]⇒[a-z] = \(.+\) \/ \(.+\)/)
  })
})

describe('StepViewer', () => {
  it('memakai kartu rumus bila tersedia', () => {
    showStep(alpha, step(alpha, 'footprint'))
    expect(screen.getByTestId('kartu-rumus')).toBeInTheDocument()
    expect(document.querySelector('pre')).toBeNull()
  })

  it('kembali ke rumus biasa bila langkah tidak punya kartu', () => {
    const plain = { ...step(alpha, 'footprint'), formula_card: null, formula: 'x = y' }
    showStep(alpha, plain)
    expect(screen.queryByTestId('kartu-rumus')).not.toBeInTheDocument()
    expect(screen.getByText('x = y').tagName).toBe('PRE')
  })

  it('langkah seleksi arc dan dependency graph kini juga punya rumus', () => {
    for (const id of ['arc_selection', 'dependency_graph']) {
      expect(step(heuristic, id).formula_card?.parts.length).toBeGreaterThan(0)
    }
  })
})
