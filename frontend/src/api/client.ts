import type {
  AlphaResult,
  ColumnRole,
  Dataset,
  ErrorBody,
  HeuristicResult,
  HeuristicSettings,
  MinerResult,
} from './types'

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

export class ApiError extends Error {
  constructor(
    /** 0 bila server tidak bisa dihubungi. */
    readonly status: number,
    readonly body: ErrorBody,
  ) {
    super(body.errors.join(' '))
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
  throw new ApiError(response.status, await readError(response))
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

export function uploadDataset(
  file: File,
  mapping?: Record<ColumnRole, string>,
): Promise<Dataset> {
  const form = new FormData()
  form.append('file', file)
  for (const [role, column] of Object.entries(mapping ?? {})) form.append(role, column)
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
  const query = new URLSearchParams(
    Object.entries(settings).map(([name, value]) => [name, String(value)]),
  )
  return request(`/datasets/${datasetId}/mine/heuristic?${query}`, { signal })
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
): Promise<PdfReport> {
  const response = await send(`/datasets/${datasetId}/export/pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method, parameters: settings, petri_net_image: image }),
  })
  const disposition = response.headers.get('Content-Disposition') ?? ''
  return {
    blob: await response.blob(),
    filename: /filename="(.+)"/.exec(disposition)?.[1] ?? `process-mining_${method}.pdf`,
  }
}
