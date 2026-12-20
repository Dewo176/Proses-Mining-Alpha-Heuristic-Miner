import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

it('menampilkan pesan dan tombol, bukan layar kosong', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const Broken = () => {
    throw new Error('x is undefined')
  }
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  )
  expect(screen.getByRole('alert')).toHaveTextContent('Halaman ini mengalami masalah')
  expect(screen.getByRole('alert')).not.toHaveTextContent('undefined')
  expect(screen.getByRole('button', { name: 'Muat ulang halaman' })).toBeVisible()
})
