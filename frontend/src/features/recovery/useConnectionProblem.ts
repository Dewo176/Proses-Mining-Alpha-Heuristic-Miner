import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ApiError } from '../../api/client'

/** Mengawasi semua permintaan: server mati, atau datasetnya sudah hilang. */
export function useConnectionProblem() {
  const queryClient = useQueryClient()
  const [problem, setProblem] = useState<ApiError | null>(null)

  useEffect(() => {
    const check = (event: { type: string; action?: { type: string; error?: unknown } }) => {
      if (event.type !== 'updated' || event.action?.type !== 'error') return
      const { error } = event.action
      if (error instanceof ApiError && error.connection) setProblem(error)
    }
    const unsubscribe = [
      queryClient.getQueryCache().subscribe(check),
      queryClient.getMutationCache().subscribe(check),
    ]
    return () => unsubscribe.forEach((stop) => stop())
  }, [queryClient])

  return [problem, setProblem] as const
}
