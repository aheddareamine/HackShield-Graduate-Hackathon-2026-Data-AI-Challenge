import { CheckCircle2, Loader2, UserRound } from 'lucide-react'
import { useState } from 'react'
import { api } from '../../api'
import { Button, ErrorBox } from '../../components/ui'
import { DECISION_LABEL } from '../../lib/labels'
import type { Decision, RunDetail } from '../../types'

const ACTIONS = [
  { id: 'approve', label: 'Valider la proposition' },
  { id: 'override', label: 'Modifier la décision' },
  { id: 'request_documents', label: 'Demander des pièces' },
] as const

export default function ReviewPanel({ run, onDone }: { run: RunDetail; onDone: () => void }) {
  const last = run.reviews?.at(-1)
  const [action, setAction] = useState<(typeof ACTIONS)[number]['id']>('request_documents')
  const [final, setFinal] = useState<Decision>('covered')
  const [reviewer, setReviewer] = useState('gestionnaire')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (last) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-5 py-3 text-sm">
        <CheckCircle2 size={16} className="text-emerald-600" />
        <span>Revu par <b>{last.reviewer}</b> le {new Date(last.at).toLocaleString('fr-FR')} :
          {' '}{ACTIONS.find((a) => a.id === last.action)?.label.toLowerCase()} · décision finale <b>{DECISION_LABEL[last.final_decision]}</b></span>
        {last.comment && <span className="text-muted">« {last.comment} »</span>}
      </div>
    )
  }
  const submit = async () => {
    setBusy(true); setError(null)
    try {
      await api.review(run.run_id, { action, reviewer, comment, ...(action === 'override' ? { final_decision: final } : {}) })
      onDone()
    } catch (e: any) { setError(e.message) }
    setBusy(false)
  }
  return (
    <section className="no-print rounded-xl border border-line bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2 text-sm font-semibold"><UserRound size={16} className="text-amber-600" /> Décision du gestionnaire</div>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="flex rounded-lg bg-slate-100 p-0.5">
          {ACTIONS.map((a) => (
            <button key={a.id} onClick={() => setAction(a.id)}
              className={`rounded-md px-3 py-1.5 text-sm transition ${action === a.id ? 'bg-white font-medium shadow-sm' : 'text-muted hover:text-ink'}`}>{a.label}</button>
          ))}
        </div>
        {action === 'override' && (
          <select value={final} onChange={(e) => setFinal(e.target.value as Decision)} className="rounded-lg px-2 py-1.5 text-sm ring-1 ring-line">
            {(['covered', 'not_covered', 'undetermined'] as Decision[]).map((d) => <option key={d} value={d}>{DECISION_LABEL[d]}</option>)}
          </select>
        )}
        <input value={reviewer} onChange={(e) => setReviewer(e.target.value)} placeholder="Nom"
          className="w-36 rounded-lg px-2.5 py-1.5 text-sm ring-1 ring-line" />
        <input value={comment} onChange={(e) => setComment(e.target.value)}
          placeholder={action === 'override' ? 'Motif (obligatoire)' : 'Commentaire'}
          className="min-w-56 flex-1 rounded-lg px-2.5 py-1.5 text-sm ring-1 ring-line" />
        <Button onClick={submit} disabled={busy || !reviewer.trim() || (action === 'override' && !comment.trim())}>
          {busy && <Loader2 size={15} className="animate-spin" />} Enregistrer
        </Button>
      </div>
      {error && <div className="mt-3"><ErrorBox message={error} /></div>}
      <p className="mt-2 text-xs text-muted">La décision automatique reste enregistrée à côté de la vôtre.</p>
    </section>
  )
}
