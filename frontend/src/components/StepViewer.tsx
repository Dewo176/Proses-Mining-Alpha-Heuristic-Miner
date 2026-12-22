import { useRef } from 'react'
import type { Step } from '../api/types'
import { BlockRenderer } from './BlockRenderer'

interface Props {
  steps: Step[]
  activeIndex: number
  onActiveIndexChange: (index: number) => void
  showAll: boolean
  onShowAllChange: (showAll: boolean) => void
}

export function StepViewer({
  steps,
  activeIndex,
  onActiveIndexChange,
  showAll,
  onShowAllChange,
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
      className="card tall:min-h-[calc(45vh-1rem)] tall:scroll-mt-[calc(55vh+0.5rem)]"
    >
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <h2 className="text-lg font-semibold">Langkah perhitungan</h2>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {!showAll && (
            <>
              <span aria-live="polite" className="mr-1 font-semibold text-muted">
                Langkah {activeIndex + 1} dari {steps.length}
              </span>
              <button
                className="btn"
                disabled={activeIndex === 0}
                onClick={() => goTo(activeIndex - 1)}
              >
                Sebelumnya
              </button>
              <button
                className="btn-primary"
                disabled={activeIndex === steps.length - 1}
                onClick={() => goTo(activeIndex + 1)}
              >
                Berikutnya
              </button>
            </>
          )}
          <button className="btn" onClick={() => onShowAllChange(!showAll)}>
            {showAll ? 'Tampilkan per langkah' : 'Tampilkan semua langkah'}
          </button>
        </div>
      </header>

      {showAll ? (
        <div className="divide-y divide-line px-5">
          {steps.map((step, index) => (
            <StepContent key={step.id} step={step} number={index + 1} />
          ))}
        </div>
      ) : (
        <div className="grid md:grid-cols-[17rem_1fr]">
          <nav aria-label="Daftar langkah" className="border-line p-2 max-md:border-b md:border-r">
            <ol>
              {steps.map((step, index) => (
                <li key={step.id}>
                  <button
                    onClick={() => goTo(index)}
                    aria-current={index === activeIndex ? 'step' : undefined}
                    className={`flex w-full gap-2 rounded-md px-2.5 py-1.5 text-left leading-snug ${
                      index === activeIndex
                        ? 'bg-accent font-semibold text-white'
                        : 'hover:bg-subtle'
                    }`}
                  >
                    <span className="w-5 shrink-0 text-right tabular-nums">{index + 1}.</span>
                    {step.title}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <div className="min-w-0 px-5">
            <StepContent step={steps[activeIndex]} number={activeIndex + 1} />
          </div>
        </div>
      )}
    </section>
  )
}

function StepContent({ step, number }: { step: Step; number: number }) {
  return (
    <article className="space-y-4 py-4">
      <h3 className="text-xl font-semibold">
        {number}. {step.title}
      </h3>
      <p className="max-w-[75ch] leading-relaxed">{step.explanation}</p>
      {step.formula && (
        <pre className="w-fit max-w-full rounded-md bg-[#0f172a] px-4 py-2.5 font-mono whitespace-pre-wrap text-white">
          {step.formula}
        </pre>
      )}
      {step.blocks.map((block, index) => (
        <BlockRenderer key={index} block={block} />
      ))}
    </article>
  )
}
