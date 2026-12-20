import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { MinerResult, TableBlock } from '../api/types'
import alphaL1 from '../test/fixtures/alpha-l1.json'
import heuristicXor from '../test/fixtures/heuristic-xor.json'
import { BlockRenderer } from './BlockRenderer'

const alpha = alphaL1 as MinerResult
const heuristic = heuristicXor as MinerResult

function table(overrides: Partial<TableBlock>): TableBlock {
  return { type: 'table', caption: 'Tabel', columns: ['A'], rows: [['x']], cell_styles: null, ...overrides }
}

describe('table', () => {
  it('memformat angka gaya Indonesia dan membiarkan teks apa adanya', () => {
    render(
      <BlockRenderer
        block={table({ columns: ['Arc', 'Frekuensi', 'Nilai'], rows: [['a → b', 29807, 0.987]] })}
      />,
    )
    expect(screen.getByText('Tabel')).toBeInTheDocument()
    expect(screen.getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
      'a → b',
      '29.807',
      '0,987',
    ])
  })

  it('mewarnai footprint matrix dari cell_styles', () => {
    const footprint = alpha.steps.find((step) => step.id === 'footprint')!.blocks[0]
    render(<BlockRenderer block={footprint} />)
    const rowB = screen.getByRole('row', { name: /^b / })
    // Baris b: ← terhadap a, # terhadap b, || terhadap c, → terhadap d.
    const cells = within(rowB).getAllByRole('cell').slice(0, 4)
    expect(cells.map((cell) => [cell.textContent, cell.dataset.style])).toEqual([
      ['←', 'reverse'],
      ['#', 'unrelated'],
      ['||', 'parallel'],
      ['→', 'causal'],
    ])
    expect(new Set(cells.map((cell) => cell.className)).size).toBe(4)
  })

  it('memberi keterangan bila tabel dipotong', () => {
    render(
      <BlockRenderer block={table({ caption: 'Varian (ditampilkan 100 dari 1234 baris)' })} />,
    )
    expect(screen.getByText('Varian')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('ditampilkan 100 dari 1.234 baris')
  })

  it('tidak memberi keterangan bila tabel lengkap', () => {
    render(<BlockRenderer block={table({})} />)
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })
})

it('menampilkan sets, termasuk himpunan kosong', () => {
  render(
    <BlockRenderer
      block={{
        type: 'sets',
        items: [
          { label: 'T_O', value: ['d', 'e'] },
          { label: 'X_L', value: [] },
        ],
      }}
    />,
  )
  expect(screen.getByText('{ d, e }')).toBeInTheDocument()
  expect(screen.getByText('∅')).toBeInTheDocument()
})

it('menampilkan text', () => {
  render(<BlockRenderer block={{ type: 'text', content: 'Petri net terdiri dari 7 place.' }} />)
  expect(screen.getByText('Petri net terdiri dari 7 place.')).toBeInTheDocument()
})

it('bisa menampilkan semua block dari kedua miner', () => {
  for (const block of [...alpha.steps, ...heuristic.steps].flatMap((step) => step.blocks)) {
    const { container, unmount } = render(<BlockRenderer block={block} />)
    expect(container).not.toBeEmptyDOMElement()
    unmount()
  }
})
