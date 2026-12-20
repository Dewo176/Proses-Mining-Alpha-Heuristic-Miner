import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { MinerResult, MinerWarning } from '../api/types'
import alphaL1 from '../test/fixtures/alpha-l1.json'
import heuristicXor from '../test/fixtures/heuristic-xor.json'
import { PetriNetLegend } from './PetriNetLegend'

const warning = (kind: MinerWarning['kind'], transitions: string[]): MinerWarning => ({
  message: kind,
  kind,
  related: { places: [], transitions, arcs: [] },
})

function legendOf(result: unknown, warnings: MinerWarning[] = []) {
  const { unmount } = render(
    <PetriNetLegend net={(result as MinerResult).petri_net} warnings={warnings} />,
  )
  const names = screen.getAllByRole('listitem').map((item) => item.textContent)
  unmount()
  return names
}

it('hanya menampilkan jenis elemen yang ada', () => {
  const basic = ['Place', 'Transition', 'Token awal', 'Place akhir']
  expect(legendOf(alphaL1)).toEqual(basic)
  expect(legendOf(heuristicXor)).toEqual([
    'Place', 'Transition', 'Silent transition (τ)', 'Token awal', 'Place akhir',
  ])
  expect(legendOf(alphaL1, [warning('noise', ['t_b'])])).toEqual(basic)
  expect(legendOf(alphaL1, [warning('structural', ['t_b'])])).toEqual([
    ...basic, 'Masalah struktural',
  ])
})

it('tidak tampil bila petri net kosong', () => {
  render(<PetriNetLegend net={{ places: [], transitions: [], arcs: [] }} warnings={[]} />)
  expect(screen.queryByLabelText('Legenda')).not.toBeInTheDocument()
})
