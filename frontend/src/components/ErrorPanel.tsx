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
      className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-danger-ink"
    >
      <h2 className="font-semibold">{title}</h2>
      <ul className="mt-1 list-disc space-y-1 pl-5 [overflow-wrap:anywhere]">
        {errors.map((error) => (
          <li key={error}>{error}</li>
        ))}
      </ul>
      {children}
    </section>
  )
}
