/**
 * Bentuk JSON yang dikirim backend. Sumbernya:
 * - backend/app/api/routes.py dan errors.py (dataset, error 422)
 * - backend/app/core/steps.py dan petri_net.py (langkah, petri net)
 * - backend/app/analysis/ (analisis bisnis)
 * - backend/app/miners/alpha.py dan heuristic.py (stats, parameters)
 */

export type ColumnRole = 'case_col' | 'activity_col' | 'timestamp_col'

export interface DatasetSummary {
  num_events: number
  num_cases: number
  num_activities: number
  num_variants: number
  start_date: string
  end_date: string
  attribute_columns: string[]
}

export interface Dataset {
  dataset_id: string
  filename: string
  mapping: Record<ColumnRole, string>
  summary: DatasetSummary
  warnings: string[]
  /** null untuk dataset asli, terisi untuk dataset hasil filter. */
  filter: DatasetFilter | null
}

export interface Sample {
  name: string
  filename: string
  title: string
  description: string
  cases: number
  /** false bila filenya belum disalin ke server. */
  available: boolean
}

/** Asal sebuah dataset, supaya bisa dimuat lagi setelah server restart. */
export type DatasetSource = ({ file: File } | { sample: string }) & {
  mapping?: Record<ColumnRole, string>
}

export interface DatasetFilter {
  source_dataset_id: string
  criteria: FilterCriteria
  /** Satu teks per syarat, misalnya "user_type: RPA". */
  description: string[]
}

export interface FilterCriteria {
  start_date: string | null
  end_date: string | null
  values: Record<string, string[]>
}

export interface FilterOptions {
  start_date: string
  end_date: string
  columns: { column: string; values: { value: string; cases: number }[] }[]
}

/** Body 422. Hanya upload yang menyertakan kolom dan mapping. */
export interface ErrorBody {
  errors: string[]
  available_columns?: string[]
  detected_mapping?: Record<ColumnRole, string | null>
}

export type CellStyle =
  | 'causal'
  | 'reverse'
  | 'parallel'
  | 'unrelated'
  | 'accepted'
  | 'rejected'
  | 'forced'

export interface TableBlock {
  type: 'table'
  caption: string
  columns: string[]
  rows: (string | number)[][]
  cell_styles: (CellStyle | null)[][] | null
}

export interface SetsBlock {
  type: 'sets'
  items: { label: string; value: string[] }[]
}

export interface TextBlock {
  type: 'text'
  content: string
}

export type Block = TableBlock | SetsBlock | TextBlock

/** Daftar id elemen petri net. */
export interface Highlight {
  places: string[]
  transitions: string[]
  arcs: string[]
}

/** Satu bagian rumus. Di `expression`, `T_L` berarti T dengan subscript L. */
export interface FormulaPart {
  expression: string
  /** "Dibaca:" dalam bahasa sehari-hari. */
  reading: string
  /** "Di data ini:" dengan angka dari dataset; null bila tidak ada contoh. */
  example: string | null
}

export interface FormulaSymbol {
  symbol: string
  meaning: string
}

export interface FormulaCard {
  parts: FormulaPart[]
  /** Hanya simbol yang dipakai di rumus langkah itu. */
  symbols: FormulaSymbol[]
}

export interface Step {
  id: string
  title: string
  explanation: string
  formula: string | null
  /** Rumus per bagian beserta cara membaca dan contohnya; null bila tidak ada. */
  formula_card: FormulaCard | null
  blocks: Block[]
  highlight: Highlight
  /** Bagian petri net yang sudah terlihat pada langkah ini (mode wizard). */
  reveal: Reveal
}

/** Arc dependency graph a → b antar transition; tidak ada di `petri_net`. */
export interface DependencyArc {
  id: string
  source: string
  target: string
  dependency: number
}

/** τ yang dihapus saat penyederhanaan, digambar memudar di place hasil gabungan. */
export interface RemovedSilent {
  id: string
  label: string
  place: string
}

export interface Reveal extends Highlight {
  dependency_arcs: DependencyArc[]
  removed_silents: RemovedSilent[]
  /** Ditulis di kanvas bila belum ada yang terlihat. */
  message: string | null
}

export interface Place {
  id: string
  label: string
  type: 'source' | 'sink' | 'normal'
}

export interface Transition {
  id: string
  alias: string
  label: string
  frequency: number
  silent: boolean
}

export interface Arc {
  id: string
  source: string
  target: string
  /** null pada Alpha Miner, yang tidak memakai frekuensi. */
  frequency: number | null
  /** Hanya terisi pada satu arc untuk setiap arc di dependency graph. */
  dependency: number | null
}

export interface PetriNet {
  places: Place[]
  transitions: Transition[]
  arcs: Arc[]
}

export interface MinerWarning {
  message: string
  /** Hanya `structural` yang ditandai otomatis di petri net. */
  kind: 'structural' | 'noise' | 'split_join' | 'other'
  /** Elemen petri net yang disebut di pesan; kosong bila tidak ada. */
  related: Highlight
}

interface MinerResultBase {
  aliases: Record<string, string>
  steps: Step[]
  petri_net: PetriNet
  warnings: MinerWarning[]
}

export interface AlphaResult extends MinerResultBase {
  algorithm: 'alpha'
  stats: {
    num_places: number
    num_transitions: number
    num_arcs: number
    size_x_l: number
    size_y_l: number
    stopped_early: boolean
    execution_time_ms: number
  }
}

/** Parameter yang bisa diubah pengguna lewat panel. */
export interface HeuristicSettings {
  dependency_threshold: number
  min_frequency_pct: number
  relative_to_best: number
  and_threshold: number
  all_tasks_connected: boolean
  loop1_threshold: number
  loop2_threshold: number
}

export interface HeuristicParameters extends Omit<HeuristicSettings, 'min_frequency_pct'> {
  /** null bila min_frequency diisi langsung. */
  min_frequency_pct: number | null
  /** Angka absolut yang benar-benar dipakai. */
  min_frequency: number
}

export interface HeuristicResult extends MinerResultBase {
  algorithm: 'heuristic'
  parameters: HeuristicParameters
  stats: {
    arcs_accepted: number
    arcs_rejected: number
    arcs_forced: number
    num_places: number
    num_transitions: number
    num_transitions_visible: number
    num_transitions_silent: number
    num_arcs: number
    stopped_early: boolean
    execution_time_ms: number
  }
}

export type MinerResult = AlphaResult | HeuristicResult

// ---------------------------------------------------------------------------
// Analisis bisnis
// ---------------------------------------------------------------------------

/** `seconds` untuk grafik dan pengurutan, `text` untuk ditampilkan. */
export interface Duration {
  seconds: number
  text: string
}

export interface Kpi {
  num_cases: number
  median_duration: Duration
  p90_duration: Duration
  main_variant_cases: number
  main_variant_percentage: number
  deviating_cases: number
  deviating_percentage: number
  value: { column: string; total: number; mean: number; cases_without_value: number } | null
  insight: string
  note: string | null
}

export interface Variant {
  number: number
  activities: string[]
  cases: number
  percentage: number
  cumulative_percentage: number
  median_duration: Duration
}

export interface Variants {
  items: Variant[]
  total: number
  insight: string
}

export interface WaitingTransition {
  source: string
  target: string
  count: number
  median: Duration
  p90: Duration
  mean: Duration
  share_of_time: number
  frequent: boolean
  heat: number
}

export interface Waiting {
  activities: { name: string; events: number }[]
  transitions: WaitingTransition[]
  total: number
  bottlenecks: { source: string; target: string; explanation: string }[]
  insight: string
  note: string
}

export interface Segment {
  value: string
  cases: number
  percentage: number
  median_duration: Duration
  main_variant_percentage: number
  mean_value: number | null
}

export interface SegmentColumn {
  column: string
  automation: boolean
  segments: Segment[]
  insight: string
}

export interface Segmentation {
  columns: SegmentColumn[]
  value_column: string | null
  skipped: {
    name: string
    kind: 'numeric' | 'high_cardinality' | 'constant' | 'varying'
    num_values: number
    note: string
  }[]
  insight: string
}

export interface Trend {
  months: { month: string; cases: number; median_duration: Duration | null }[]
  insight: string
  note: string
}

export type Risk = 'high' | 'medium' | 'unrated'

export interface DeviationCategory {
  id: string
  label: string
  kind: 'order' | 'skipped' | 'repeated' | 'extra' | 'other'
  risk: Risk
  explanation: string
  cases: number
  percentage: number
  affected_value: number | null
}

export interface Deviations {
  cases: number
  percentage: number
  affected_value: number | null
  high_risk_cases: number
  high_risk_value: number | null
  value_column: string | null
  categories: DeviationCategory[]
  total_categories: number
  insight: string
  note: string
}

export interface BusinessReport {
  kpi: Kpi
  variants: Variants
  waiting: Waiting
  segmentation: Segmentation
  trend: Trend
  deviations: Deviations
}

/** Ukuran bernilai null bila tidak bisa dihitung; alasannya ada di `note`. */
export interface ModelQuality {
  name: string
  fitness: number | null
  fitting_cases: number | null
  precision: number | null
  sound: boolean | null
  note: string | null
}

export interface Evaluation {
  /** Alpha, Heuristic default, dan Heuristic dengan parameter slider. */
  models: ModelQuality[]
  /** Alpha dibandingkan dengan Heuristic default. */
  conclusion: string
  /** Alpha dibandingkan dengan Heuristic berparameter slider. */
  current_conclusion: string
}

/** Satu halaman tabel case menyimpang; isinya sudah berupa teks siap tampil. */
export interface CasePage {
  columns: string[]
  rows: string[][]
  total: number
}

export interface CaseFilter {
  category: string
  search: string
}

/** Token-based replay satu varian (`app/analysis/replay.py`). */
export interface ReplayTotals {
  produced: number
  consumed: number
  missing: number
  remaining: number
}

export interface ReplayEvent {
  kind: 'start' | 'fire' | 'skip' | 'end'
  transition: string | null
  silent: boolean
  activity: string | null
  /** Id place; satu entri per token. */
  consumed: string[]
  produced: string[]
  /** Token yang dipaksa muncul sebelum transition dijalankan. */
  missing: string[]
  /** Token yang tertinggal di akhir; hanya pada kejadian "end". */
  remaining: string[]
  /** p, c, m, r setelah kejadian ini. */
  totals: ReplayTotals
  explanation: string
}

export interface VariantOption {
  /** 0 = varian tersering. */
  index: number
  activities: string[]
  cases: number
  percentage: number
}

export interface ReplayResult {
  algorithm: 'alpha' | 'heuristic'
  variant: VariantOption
  /** Pilihan dropdown, paling banyak 100. */
  variants: VariantOption[]
  total_variants: number
  events: ReplayEvent[]
  totals: ReplayTotals
  fitness: number
  /** Tidak ada token dipaksa maupun tertinggal. */
  fits: boolean
  conclusion: string
}
