import type { CaseInfo, Dashboard, Degradation, Note, ReviewRecord, RunDetail, RunSummary, TamperResult } from './types'

export class ApiError extends Error {
  code: string
  constructor(code: string, message: string) { super(message); this.code = code }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError('network', "Le serveur VeriClaim ne répond pas. Réessayez dans un instant.")
  }
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    const err = body?.error
    throw new ApiError(err?.code ?? `http_${res.status}`, err?.message ?? `Erreur HTTP ${res.status}`)
  }
  return body as T
}

const post = (body?: unknown): RequestInit => ({
  method: 'POST',
  ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
})

export const api = {
  cases: () => call<CaseInfo[]>('/api/cases'),
  degradations: () => call<Degradation[]>('/api/degradations'),
  runCase: (caseId: string) => call<RunDetail>(`/api/claims/run/${encodeURIComponent(caseId)}`, post()),
  degrade: (caseId: string, key: string) =>
    call<RunDetail>(`/api/claims/run/${encodeURIComponent(caseId)}/degrade/${encodeURIComponent(key)}`, post()),
  upload: (files: File[]) => {
    const form = new FormData()
    files.forEach((f) => form.append('files', f, f.name))
    return call<RunDetail>('/api/claims/upload', { method: 'POST', body: form })
  },
  runs: (needsReview?: boolean) =>
    call<RunSummary[]>(`/api/claims${needsReview === undefined ? '' : `?needs_review=${needsReview}`}`),
  run: (runId: string) => call<RunDetail>(`/api/claims/${runId}`),
  review: (runId: string, body: { action: string; reviewer: string; final_decision?: string; comment: string }) =>
    call<ReviewRecord>(`/api/claims/${runId}/review`, post(body)),
  tamper: (runId: string, mode: string) => call<TamperResult>(`/api/claims/${runId}/tamper`, post({ mode })),
  note: (runId: string, body: { author: string; text: string; document?: string | null }) =>
    call<Note>(`/api/claims/${runId}/notes`, post(body)),
  dashboard: () => call<Dashboard>('/api/dashboard'),
  exportUrl: (runId: string) => `/api/claims/${runId}/export`,
  importCase: (file: File) => {
    const form = new FormData()
    form.append('file', file, file.name)
    return call<RunSummary>('/api/claims/import', { method: 'POST', body: form })
  },
  metrics: () => call<Record<string, any>>('/api/metrics'),
  fileUrl: (runId: string, name: string) => `/api/claims/${runId}/files/${encodeURIComponent(name)}`,
}
