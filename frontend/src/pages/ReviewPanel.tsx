import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { api } from '../api'
import { Badge, DECISION_LABEL, ErrorBox } from '../components/ui'
import type { Decision, RunDetail } from '../types'

const ACTION_LABEL: Record<string, string> = {
  approve: 'Valider', override: 'Modifier la décision', request_documents: 'Demander des pièces',
}

export default function ReviewPanel({ run, onDone }: { run: RunDetail; onDone: () => void }) {
  const [action, setAction] = useState<'approve' | 'override' | 'request_documents'>('request_documents')
  const [finalDecision, setFinalDecision] = useState<Decision>('covered')
  const [reviewer, setReviewer] = useState('')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reviews = run.reviews ?? []

  const submit = async () => {
    setBusy(true); setError(null)
    try {
      await api.review(run.run_id, {
        action, reviewer, comment, ...(action === 'override' ? { final_decision: finalDecision } : {}),
      })
      setComment(''); onDone()
    } catch (e: any) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <section className="rounded-lg border border-amber-200 bg-amber-50/60 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Revue humaine requise</h3>
        <span className="text-xs text-muted">La décision du gestionnaire est enregistrée à côté de la décision automatique, jamais à sa place.</span>
      </div>

      {reviews.length > 0 && (
        <ul className="mt-3 space-y-1.5 text-sm">
          {reviews.map((r, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-muted">{r.at.replace('T', ' ').slice(0, 16)}</span>
              <span className="font-medium">{r.reviewer}</span>
              <Badge t="blue">{ACTION_LABEL[r.action] ?? r.action}</Badge>
              {r.action === 'override' && <span>→ {DECISION_LABEL[r.final_decision]}</span>}
              {r.comment && <span className="text-stone-600">« {r.comment} »</span>}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 grid gap-3 md:grid-cols-[180px_1fr_1fr_auto] md:items-end">
        <label className="text-xs text-muted">Gestionnaire
          <input value={reviewer} onChange={(e) => setReviewer(e.target.value)} placeholder="Nom"
            className="mt-1 w-full rounded border border-line bg-white px-2 py-1.5 text-sm text-ink" />
        </label>
        <label className="text-xs text-muted">Action
          <div className="mt-1 flex gap-2">
            <select value={action} onChange={(e) => setAction(e.target.value as typeof action)}
              className="w-full rounded border border-line bg-white px-2 py-1.5 text-sm text-ink">
              {Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            {action === 'override' && (
              <select value={finalDecision} onChange={(e) => setFinalDecision(e.target.value as Decision)}
                className="w-full rounded border border-line bg-white px-2 py-1.5 text-sm text-ink">
                {(['covered', 'not_covered', 'undetermined'] as Decision[]).map((d) => <option key={d} value={d}>{DECISION_LABEL[d]}</option>)}
              </select>
            )}
          </div>
        </label>
        <label className="text-xs text-muted">Commentaire {action === 'override' && '(obligatoire)'}
          <input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000}
            className="mt-1 w-full rounded border border-line bg-white px-2 py-1.5 text-sm text-ink" />
        </label>
        <button onClick={submit} disabled={busy || !reviewer.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded bg-ink px-3 py-1.5 text-sm font-medium text-white hover:bg-accent disabled:opacity-40">
          {busy && <Loader2 size={14} className="animate-spin" />} Enregistrer
        </button>
      </div>
      {error && <div className="mt-2"><ErrorBox message={error} /></div>}
    </section>
  )
}
