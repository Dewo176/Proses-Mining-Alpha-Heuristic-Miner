import type { FormulaCard as Card } from '../api/types'
import type { Method } from '../features/mining/MethodSwitch'
import { cn } from '../lib/utils'
import { notationTokens } from './formulaNotation'

/** Pasangan `formula_card()` di backend/app/export/blocks.py. */
export function FormulaCard({ card, method }: { card: Card; method: Method }) {
  return (
    <section
      aria-label="Rumus"
      data-testid="kartu-rumus"
      className="max-w-[75ch] divide-y divide-line overflow-hidden rounded-xl border border-line bg-subtle/60"
    >
      {card.parts.map((part, index) => (
        <div key={index} className="space-y-1.5 px-5 py-4">
          <p className="text-lg leading-relaxed text-ink" data-testid="rumus">
            <Notation text={part.expression} variables />
          </p>
          <p className="text-sm leading-relaxed text-ink/90">
            <span className="font-semibold">Dibaca: </span>
            <Notation text={part.reading} />
          </p>
          {part.example && (
            <p
              className={cn(
                'text-sm leading-relaxed',
                method === 'alpha' ? 'text-alpha-ink' : 'text-heuristic-ink',
              )}
            >
              <span className="font-semibold">Di data ini: </span>
              <Notation text={part.example} />
            </p>
          )}
        </div>
      ))}
      {card.symbols.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1.5 px-5 py-3 text-sm text-muted">
          <span className="font-semibold text-ink">Simbol:</span>
          <dl className="contents">
            {card.symbols.map((item) => (
              <div key={item.symbol} className="flex items-baseline gap-1.5">
                <dt className="font-semibold text-ink">
                  <Notation text={item.symbol} />
                </dt>
                <dd>= {item.meaning}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  )
}

function Notation({ text, variables = false }: { text: string; variables?: boolean }) {
  return notationTokens(text, variables).map((token, index) => {
    switch (token.kind) {
      case 'variable':
        return <i key={index}>{token.text}</i>
      case 'subscript':
        return <sub key={index}>{token.text}</sub>
      default:
        return token.text
    }
  })
}
