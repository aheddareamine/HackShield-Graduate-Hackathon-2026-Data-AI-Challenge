import type { CaseInfo, ReviewRecord, RunDetail, RunSummary } from './types'

export class ApiError extends Error {
  code: string
  constructor(code: string, message: string) { super(message); this.code = code }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError('network', "Le serveur VeriClaim ne répond pas. Est-il lancé (uvicorn src.api.main:app) ?")
  }
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    const err = body?.error
    throw new ApiError(err?.code ?? `http_${res.status}`, err?.message ?? `Erreur HTTP ${res.status}`)
  }
  return body as T
}

export const api = {
  cases: () => call<CaseInfo[]>('/api/cases'),
  runCase: (caseId: string) => call<RunDetail>(`/api/claims/run/${encodeURIComponent(caseId)}`, { method: 'POST' }),
  upload: (files: File[]) => {
    const form = new FormData()
    files.forEach((f) => form.append('files', f, f.name))
    return call<RunDetail>('/api/claims/upload', { method: 'POST', body: form })
  },
  runs: (needsReview?: boolean) =>
    call<RunSummary[]>(`/api/claims${needsReview === undefined ? '' : `?needs_review=${needsReview}`}`),
  run: (runId: string) => call<RunDetail>(`/api/claims/${runId}`),
  review: (runId: string, body: { action: string; reviewer: string; final_decision?: string; comment: string }) =>
    call<ReviewRecord>(`/api/claims/${runId}/review`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }),
  metrics: () => call<Record<string, any>>('/api/metrics'),
}
