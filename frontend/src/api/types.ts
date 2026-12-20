/**
 * Bentuk JSON yang dikirim backend. Sumbernya:
 * - backend/app/api/routes.py dan errors.py (dataset, error 422)
 * - backend/app/core/steps.py dan petri_net.py (langkah, petri net)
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

export interface Step {
  id: string
  title: string
  explanation: string
  formula: string | null
  blocks: Block[]
  highlight: Highlight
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
