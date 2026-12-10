export type Decision = 'covered' | 'not_covered' | 'undetermined'
export type Route = 'automatic' | 'human_review' | 'fraud_review'

export interface Evidence {
  evidence_id: string
  source_type: 'form' | 'image' | 'pdf' | 'audio' | 'contract'
  source_ref?: string
  claim: string
  confidence: number
  attributes: Record<string, any> & { kind?: string }
}

export interface EvidenceStore {
  claim_id: string
  domain: 'auto'
  evidences: Evidence[]
  fraud: { score: number; signals: string[] }
  consistency: { status: 'consistent' | 'ambiguous' | 'inconsistent'; issues: string[] }
}

export interface Statement { text: string; evidence_ids: string[]; clause_ids: string[] }

export interface DecisionOut {
  claim_id: string
  decision: Decision
  route: Route
  needs_human_review: boolean
  fraud_score: number
  fraud_risk: 'low' | 'medium' | 'high' | 'unknown'
  fraud_signals: string[]
  eligible_amount_eur: number | null
  deductible_eur: number | null
  citations: string[]
  statements: Statement[]
  confidence: number
  review_reasons: string[]
  error_states: string[]
  explanation: string
  arbiter: string
  disclaimer: string | null
}

export interface FraudSignal {
  name: string; description: string; weight: number; confidence: number
  evidence_ids: string[]; material: boolean
}

export interface StepTrace {
  step: string; status: 'ok' | 'degraded' | 'failed' | 'skipped'
  duration_ms: number; detail?: string | null; errors: string[]; data: Record<string, any>
}

export interface PipelineResult {
  claim_id: string
  decision: DecisionOut
  evidence_store: EvidenceStore
  fraud_report: { score: number; risk: string; signals: FraudSignal[]; evidence_complete: boolean; review_threshold: number } | null
  letter: string
  trace: StepTrace[]
  rejected_outputs: { component: string; reasons: string[] }[]
  error_states: string[]
  latency_ms: number
}

export type ReviewStatus = 'pending' | 'not_required' | 'approve' | 'override' | 'request_documents'

export interface RunSummary {
  run_id: string; claim_id: string; source: string; created_at: string
  decision: Decision; route: Route; needs_human_review: boolean
  fraud_score: number; fraud_risk: string; confidence: number
  error_states: string[]; latency_ms: number; main_reason: string | null
  review_status: ReviewStatus
  policyholder: string | null; city: string | null; garage: string | null; channel: string | null
  incident_type: string | null; incident_date: string | null; declared_amount: number | null
  eligible_amount: number | null; plate: string | null; notes_count: number
}

export interface Note { id: string; run_id: string; claim_id: string; at: string; author: string; text: string; document: string | null }

export interface Dashboard {
  total: number; routes: Record<string, number>; status: Record<string, number>; cities: Record<string, number>
  types: Record<string, number>; per_day: Record<string, number>; signals: Record<string, number>
  settled_amount: number; pending_amount: number; fraud_alerts: number
  portfolio: { loaded: number; total: number; done: boolean }
}

export interface ReviewRecord {
  run_id: string; claim_id: string; at: string; action: string; reviewer: string; comment: string
  automated_decision: Decision; automated_route: Route; final_decision: Decision
}

export interface DossierAttachment {
  name: string; declared_type: string | null; kind: string; note: string | null
  size: number | null; media_type: string | null; text: string | null; text_error?: string
}

export interface RunDetail extends RunSummary {
  result: PipelineResult
  reviews?: ReviewRecord[]
  notes?: Note[]
  dossier?: { form: Record<string, any> | null; attachments: DossierAttachment[] }
}

export interface CaseInfo { case_id: string; split: 'kit' | 'dev' | 'test'; title: string | null; expected_route: Route | null }
export interface Degradation { key: string; label: string; expected: string }
export interface TamperResult { mode: string; description: string; valid: boolean; errors: string[]; outcome: string }
