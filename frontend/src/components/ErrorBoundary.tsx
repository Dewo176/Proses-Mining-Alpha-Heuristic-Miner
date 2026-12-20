import { Component, type ReactNode } from 'react'
import { ErrorPanel } from './ErrorPanel'

/** Jaring pengaman: bug di tampilan tidak boleh berakhir dengan layar kosong. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <ErrorPanel
          title="Halaman ini mengalami masalah"
          errors={['Muat ulang halaman untuk melanjutkan. Dataset yang sudah dibuka tidak hilang.']}
        >
          <button className="btn-primary mt-3" onClick={() => window.location.reload()}>
            Muat ulang halaman
          </button>
        </ErrorPanel>
      </main>
    )
  }
}
