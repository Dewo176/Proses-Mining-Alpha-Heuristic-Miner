import { ChevronLeft, ChevronRight, List, Rows3 } from 'lucide-react'
import { useRef } from 'react'
import type { Step } from '../api/types'
import { cn } from '../lib/utils'
import type { Method } from '../features/mining/MethodSwitch'
import { BlockRenderer } from './BlockRenderer'
import { FormulaCard } from './FormulaCard'
import { Button } from './ui/button'

interface Props {
  steps: Step[]
  /** Menentukan warna aksen contoh "Di data ini" di kartu rumus. */
  method: Method
  activeIndex: number
  onActiveIndexChange: (index: number) => void
  showAll: boolean
  /** null: pilihan "Tampilkan semua langkah" tidak tersedia (mode presentasi). */
  onShowAllChange: ((showAll: boolean) => void) | null
  /** Matikan efek petri net yang tumbuh mengikuti langkah. */
  fullModel: boolean
  onFullModelChange: (fullModel: boolean) => void
}

export function StepViewer({
  steps,
  method,
  activeIndex,
  onActiveIndexChange,
  showAll,
  onShowAllChange,
  fullModel,
  onFullModelChange,
}: Props) {
  const sectionRef = useRef<HTMLElement>(null)

  function goTo(index: number) {
    onActiveIndexChange(index)
    // Setelah langkah baru tampil, mulai baca dari atas, tepat di bawah petri net.
    requestAnimationFrame(() => sectionRef.current?.scrollIntoView())
  }

  return (
    <section
      ref={sectionRef}
      aria-label="Langkah perhitungan"
      className="card tall:min-h-[calc(45vh-1rem)] tall:scroll-mt-[calc(max(55vh,27rem)+1rem)]"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
        <h2 className="text-lg font-semibold">Langkah perhitungan</h2>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {!showAll && (
            <>
              <label className="mr-2 flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-accent"
                  checked={fullModel}
                  onChange={(event) => onFullModelChange(event.target.checked)}
                />
                Tampilkan model lengkap
              </label>
              <span aria-live="polite" className="mr-2 text-sm text-muted tabular-nums">
                Langkah {activeIndex + 1} dari {steps.length}
              </span>
              <Button size="sm" disabled={activeIndex === 0} onClick={() => goTo(activeIndex - 1)}>
                <ChevronLeft aria-hidden />
                Sebelumnya
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={activeIndex === steps.length - 1}
                onClick={() => goTo(activeIndex + 1)}
              >
                Berikutnya
                <ChevronRight aria-hidden />
              </Button>
            </>
          )}
          {onShowAllChange && (
            <Button size="sm" variant="ghost" onClick={() => onShowAllChange(!showAll)}>
              {showAll ? <List aria-hidden /> : <Rows3 aria-hidden />}
              {showAll ? 'Tampilkan per langkah' : 'Tampilkan semua langkah'}
            </Button>
          )}
        </div>
      </header>

      {showAll ? (
        <div className="divide-y divide-line px-6">
          {steps.map((step, index) => (
            <StepContent key={step.id} step={step} number={index + 1} method={method} />
          ))}
        </div>
      ) : (
        <div className="grid md:grid-cols-[17rem_1fr]">
          <nav aria-label="Daftar langkah" className="border-line p-3 max-md:border-b md:border-r">
            <ol className="space-y-0.5">
              {steps.map((step, index) => (
                <li key={step.id}>
                  <button
                    onClick={() => goTo(index)}
                    aria-current={index === activeIndex ? 'step' : undefined}
                    className={cn(
                      'flex w-full gap-2.5 rounded-lg px-3 py-2 text-left text-sm leading-snug transition-colors',
                      index === activeIndex
                        ? 'bg-accent-soft font-semibold text-accent-ink'
                        : 'text-muted hover:bg-subtle hover:text-ink',
                    )}
                  >
                    <span
                      className={cn(
                        'grid size-5 shrink-0 place-items-center rounded-full text-xs tabular-nums',
                        index === activeIndex ? 'bg-[#4f46e5] text-white' : 'bg-subtle',
                      )}
                    >
                      {index + 1}
                    </span>
                    {step.title}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <div className="min-w-0 px-6">
            <StepContent step={steps[activeIndex]} number={activeIndex + 1} method={method} />
          </div>
        </div>
      )}
    </section>
  )
}

function StepContent({ step, number, method }: { step: Step; number: number; method: Method }) {
  return (
    <article className="space-y-5 py-6">
      <h3 className="text-xl font-semibold tracking-tight">
        {number}. {step.title}
      </h3>
      <p className="max-w-[75ch] leading-relaxed text-ink/90">{step.explanation}</p>
      {step.formula_card ? (
        <FormulaCard card={step.formula_card} method={method} />
      ) : (
        step.formula && (
          <pre className="w-fit max-w-full rounded-lg bg-[#0f172a] px-4 py-3 font-mono text-sm whitespace-pre-wrap text-[#e2e8f0] dark:border dark:border-line">
            {step.formula}
          </pre>
        )
      )}
      {step.blocks.map((block, index) => (
        <BlockRenderer key={index} block={block} />
      ))}
    </article>
  )
}
