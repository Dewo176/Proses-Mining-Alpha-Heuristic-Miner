import '@fontsource/inter/400.css'
import '@fontsource/inter/600.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'framer-motion'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Toaster } from './components/ui/toaster'
import { TooltipProvider } from './components/ui/tooltip'
import './index.css'
import { ThemeProvider } from './lib/theme'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Isi dataset tidak pernah berubah, jadi hasilnya tidak pernah basi.
      staleTime: Infinity,
      retry: false,
      // Backend berjalan di laptop yang sama, jadi tetap bisa tanpa internet.
      networkMode: 'always',
    },
    mutations: { networkMode: 'always' },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      {/* Animasi framer-motion ikut pengaturan "kurangi gerakan" di sistem. */}
      <MotionConfig reducedMotion="user">
        <TooltipProvider delayDuration={250}>
          <ErrorBoundary>
            <QueryClientProvider client={queryClient}>
              <App />
            </QueryClientProvider>
          </ErrorBoundary>
          <Toaster />
        </TooltipProvider>
      </MotionConfig>
    </ThemeProvider>
  </StrictMode>,
)
