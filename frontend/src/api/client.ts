import type {
  AlphaResult,
  BusinessReport,
  CaseFilter,
  CasePage,
  ColumnRole,
  Dataset,
  DatasetSource,
  ErrorBody,
  Evaluation,
  FilterCriteria,
  FilterOptions,
  HeuristicResult,
  HeuristicSettings,
  MinerResult,
  ReplayResult,
  Sample,
} from './types'

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

export class ApiError extends Error {
  constructor(
    /** 0 bila server tidak bisa dihubungi. */
    readonly status: number,
    readonly body: ErrorBody,
    private readonly path = '',
  ) {
    super(body.errors.join(' '))
  }

  /** Server mati, atau dataset hilang dari memorinya karena sempat restart. */
  get connection(): 'offline' | 'lost' | null {
    if (this.status === 0) return 'offline'
    return this.status === 404 && this.path.startsWith('/datasets/') ? 'lost' : null
  }
}

async function send(path: string, init?: RequestInit): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`${BASE_URL}/api${path}`, init)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(0, {
      errors: [`Tidak bisa terhubung ke server di ${BASE_URL}. Pastikan backend sudah berjalan.`],
    })
  }
  if (response.ok) return response
  throw new ApiError(response.status, await readError(response), path)
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  return (await send(path, init)).json()
}

/** 422 berbentuk {errors: [...]}, sedangkan 404 berbentuk {detail: "..."}. */
async function readError(response: Response): Promise<ErrorBody> {
  const body = await response.json().catch(() => null)
  if (Array.isArray(body?.errors)) return body
  if (typeof body?.detail === 'string') return { errors: [body.detail] }
  return { errors: [`Terjadi kesalahan di server (kode ${response.status}).`] }
}

export function getSamples(signal?: AbortSignal): Promise<Sample[]> {
  return request('/samples', { signal })
}

/** Upload file pengguna, atau minta server memuat dataset contoh miliknya. */
export function loadSource(source: DatasetSource): Promise<Dataset> {
  const form = new FormData()
  const mapping: Partial<Record<ColumnRole, string>> = source.mapping ?? {}
  for (const [role, column] of Object.entries(mapping)) form.append(role, column)
  if ('sample' in source) {
    return request(`/samples/${source.sample}`, { method: 'POST', body: form })
  }
  form.append('file', source.file)
  return request('/datasets/upload', { method: 'POST', body: form })
}

export function getDataset(datasetId: string, signal?: AbortSignal): Promise<Dataset> {
  return request(`/datasets/${datasetId}/summary`, { signal })
}

export function mineAlpha(datasetId: string, signal?: AbortSignal): Promise<AlphaResult> {
  return request(`/datasets/${datasetId}/mine/alpha`, { signal })
}

/** Parameter yang tidak dikirim memakai default dari backend. */
export function mineHeuristic(
  datasetId: string,
  settings: Partial<HeuristicSettings>,
  signal?: AbortSignal,
): Promise<HeuristicResult> {
  return request(`/datasets/${datasetId}/mine/heuristic?${settingsQuery(settings)}`, { signal })
}

function settingsQuery(settings: Partial<HeuristicSettings>): URLSearchParams {
  return new URLSearchParams(
    Object.entries(settings).map(([name, value]) => [name, String(value)]),
  )
}

export function getEvaluation(
  datasetId: string,
  settings: Partial<HeuristicSettings>,
  signal?: AbortSignal,
): Promise<Evaluation> {
  return request(`/datasets/${datasetId}/evaluation?${settingsQuery(settings)}`, { signal })
}

/** Token-based replay satu varian. Parameter Heuristic sama dengan endpoint mining. */
export function getReplay(
  datasetId: string,
  method: 'alpha' | 'heuristic',
  settings: Partial<HeuristicSettings>,
  variantIndex: number,
  signal?: AbortSignal,
): Promise<ReplayResult> {
  const query = settingsQuery(method === 'heuristic' ? settings : {})
  query.set('variant_index', String(variantIndex))
  return request(`/datasets/${datasetId}/replay/${method}?${query}`, { signal })
}

export function getFilterOptions(
  datasetId: string,
  signal?: AbortSignal,
): Promise<FilterOptions> {
  return request(`/datasets/${datasetId}/filter-options`, { signal })
}

/** Membuat dataset turunan; dataset asalnya tidak berubah. */
export function filterDataset(datasetId: string, criteria: FilterCriteria): Promise<Dataset> {
  return request(`/datasets/${datasetId}/filter`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(criteria),
  })
}

export function getAnalysis(datasetId: string, signal?: AbortSignal): Promise<BusinessReport> {
  return request(`/datasets/${datasetId}/analysis`, { signal })
}

export function getDeviatingCases(
  datasetId: string,
  filter: CaseFilter,
  offset: number,
  limit: number,
  signal?: AbortSignal,
): Promise<CasePage> {
  const query = caseQuery(filter)
  query.set('offset', String(offset))
  query.set('limit', String(limit))
  return request(`/datasets/${datasetId}/analysis/cases?${query}`, { signal })
}

/** Semua case yang lolos filter, bukan hanya halaman yang sedang tampil. */
export async function downloadCasesCsv(datasetId: string, filter: CaseFilter): Promise<Blob> {
  const path = `/datasets/${datasetId}/analysis/cases.csv?${caseQuery(filter)}`
  return (await send(path)).blob()
}

function caseQuery({ category, search }: CaseFilter): URLSearchParams {
  return new URLSearchParams(
    Object.entries({ category, search }).filter(([, value]) => value !== ''),
  )
}

export interface PdfReport {
  blob: Blob
  filename: string
}

/** `image` berupa PNG base64, atau null bila petri net tidak dibentuk. */
export async function exportPdf(
  datasetId: string,
  method: MinerResult['algorithm'],
  settings: Partial<HeuristicSettings>,
  image: string | null,
  includeBusiness: boolean,
): Promise<PdfReport> {
  const response = await send(`/datasets/${datasetId}/export/pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      method,
      parameters: settings,
      petri_net_image: image,
      include_business_analysis: includeBusiness,
    }),
  })
  const disposition = response.headers.get('Content-Disposition') ?? ''
  return {
    blob: await response.blob(),
    filename: /filename="(.+)"/.exec(disposition)?.[1] ?? `process-mining_${method}.pdf`,
  }
}
