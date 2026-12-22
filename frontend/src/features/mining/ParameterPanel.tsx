import type { HeuristicParameters, HeuristicSettings } from '../../api/types'
import { Term } from '../../components/Term'
import { Button } from '../../components/ui/button'
import type { GlossaryKey } from '../../lib/glossary'
import { formatDecimal, formatInteger } from '../../lib/format'

interface SliderSpec {
  name: Exclude<keyof HeuristicSettings, 'all_tasks_connected'>
  label: string
  hint: string
  term?: GlossaryKey
}

const MAIN_SLIDERS: SliderSpec[] = [
  {
    name: 'dependency_threshold',
    label: 'Dependency minimal',
    hint: 'Makin tinggi, makin sedikit arc',
    term: 'dependency',
  },
  { name: 'min_frequency_pct', label: 'Frekuensi minimal', hint: '', term: 'frequency' },
  {
    name: 'relative_to_best',
    label: 'Selisih dari arc terbaik',
    hint: 'Makin kecil, makin ketat',
    term: 'relativeToBest',
  },
  {
    name: 'and_threshold',
    label: 'Batas AND',
    hint: 'Di bawah ini, cabang dianggap XOR',
    term: 'andThreshold',
  },
]

const LOOP_SLIDERS: SliderSpec[] = [
  { name: 'loop1_threshold', label: 'Loop panjang 1', hint: 'Aktivitas yang langsung berulang' },
  { name: 'loop2_threshold', label: 'Loop panjang 2', hint: 'Dua aktivitas yang bergantian' },
]

/** Nilai yang diubah pengguna, misalnya "Dependency minimal 0,80". */
export function describeSettings(settings: Partial<HeuristicSettings>): string[] {
  const changes = [...MAIN_SLIDERS, ...LOOP_SLIDERS]
    .filter(({ name }) => settings[name] !== undefined)
    .map(({ name, label }) => `${label} ${sliderText(name, settings[name]!)}`)
  if (settings.all_tasks_connected !== undefined) {
    changes.push(`Hubungkan semua aktivitas: ${settings.all_tasks_connected ? 'ya' : 'tidak'}`)
  }
  return changes
}

function sliderText(name: SliderSpec['name'], value: number): string {
  return name === 'min_frequency_pct' ? `${formatDecimal(value, 1)}%` : formatDecimal(value, 2)
}

interface Props {
  /** Hanya nilai yang diubah pengguna; sisanya mengikuti default backend. */
  overrides: Partial<HeuristicSettings>
  onChange: (overrides: Partial<HeuristicSettings>) => void
  /** Nilai yang dipakai backend pada hasil terakhir. */
  used: HeuristicParameters
  numCases: number
}

export function ParameterPanel({ overrides, onChange, used, numCases }: Props) {
  function slider({ name, label, hint, term }: SliderSpec) {
    const value = overrides[name] ?? used[name] ?? 0
    const isPercent = name === 'min_frequency_pct'
    const text = sliderText(name, value)
    return (
      <div key={name}>
        <div className="flex items-baseline justify-between gap-2 text-sm font-semibold">
          <span className="flex items-center gap-1.5">
            <label htmlFor={name}>{label}</label>
            {term && <Term name={term} />}
          </span>
          <output htmlFor={name} className="rounded-md bg-heuristic-soft px-1.5 text-heuristic-ink tabular-nums">
            {text}
          </output>
        </div>
        <input
          id={name}
          type="range"
          aria-valuetext={text}
          min={0}
          // Backend menerima sampai 100%, tetapi rentang yang berguna ada di bawah 10%.
          max={isPercent ? 10 : 1}
          step={isPercent ? 0.1 : 0.01}
          value={value}
          onChange={(event) => onChange({ ...overrides, [name]: Number(event.target.value) })}
          className="mt-1 block w-full accent-[var(--heuristic-strong)]"
        />
        <p className="text-xs text-muted">
          {isPercent
            ? `Minimal ${formatInteger(used.min_frequency)} kali dari ${formatInteger(numCases)} case`
            : hint}
        </p>
      </div>
    )
  }

  return (
    <section aria-label="Parameter Heuristic Miner" className="card px-5 py-4">
      <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        {MAIN_SLIDERS.map(slider)}
      </div>
      <div className="mt-3 flex flex-wrap items-start gap-x-6 gap-y-2 border-t border-line pt-3 text-sm">
        <label className="flex items-center gap-2 py-1 font-semibold">
          <input
            type="checkbox"
            className="size-4 accent-[var(--heuristic-strong)]"
            checked={overrides.all_tasks_connected ?? used.all_tasks_connected}
            onChange={(event) =>
              onChange({ ...overrides, all_tasks_connected: event.target.checked })
            }
          />
          Hubungkan semua aktivitas
        </label>
        <details className="min-w-64 flex-1 py-1">
          <summary className="w-fit font-semibold">Pengaturan lanjutan</summary>
          <div className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">{LOOP_SLIDERS.map(slider)}</div>
        </details>
        <Button
          size="sm"
          disabled={Object.keys(overrides).length === 0}
          onClick={() => onChange({})}
        >
          Reset ke default
        </Button>
      </div>
    </section>
  )
}
