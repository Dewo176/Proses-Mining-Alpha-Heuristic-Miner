import type { ReactNode } from 'react'

interface Props {
  title: string
  errors: string[]
  children?: ReactNode
}

export function ErrorPanel({ title, errors, children }: Props) {
  return (
    <section
      role="alert"
      className="rounded-lg border-2 border-red-400 bg-red-50 px-4 py-3 text-red-950"
    >
      <h2 className="font-bold">{title}</h2>
      <ul className="mt-1 list-disc space-y-1 pl-5 [overflow-wrap:anywhere]">
        {errors.map((error) => (
          <li key={error}>{error}</li>
        ))}
      </ul>
      {children}
    </section>
  )
}
