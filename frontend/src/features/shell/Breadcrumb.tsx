import { ChevronRight } from 'lucide-react'

export function Breadcrumb({ items }: { items: string[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted">
      <ol className="flex items-center gap-1.5">
        {items.map((item, index) => {
          const last = index === items.length - 1
          return (
            <li
              key={item}
              aria-current={last ? 'page' : undefined}
              className={`flex items-center gap-1.5 ${last ? 'font-semibold text-ink' : ''}`}
            >
              {index > 0 && <ChevronRight aria-hidden className="size-3.5 text-muted" />}
              {item}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
