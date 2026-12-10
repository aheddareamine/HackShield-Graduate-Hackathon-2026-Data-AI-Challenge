import { Check, CheckCircle2, FilePlus2, Loader2, PenLine, UserRound } from 'lucide-react'
import { useState } from 'react'
import { api } from '../../api'
import { Button, Card, ErrorBox, dateFr } from '../../components/ui'
import { DECISION_LABEL } from '../../lib/labels'
import { useHandler } from '../../lib/router'
import type { Decision, RunDetail } from '../../types'

const ACTIONS = [
  { id: 'approve', label: 'Valider', done: 'a validé la proposition', icon: <Check size={16} />,
    on: 'bg-emerald-50 text-ok ring-emerald-300', save: 'Valider la proposition' },
  { id: 'request_documents', label: 'Pièces', done: 'a demandé des pièces', icon: <FilePlus2 size={16} />,
    on: 'bg-amber-50 text-warn ring-amber-300', save: 'Demander les pièces' },
  { id: 'override', label: 'Modifier', done: 'a modifié la décision', icon: <PenLine size={16} />,
    on: 'bg-red-50 text-redpen ring-red-300', save: 'Modifier la décision' },
] as const

export default function ReviewPanel({ run, onDone }: { run: RunDetail; onDone: () => void }) {
  const last = run.reviews?.at(-1)
  const [handler] = useHandler()
  const [action, setAction] = useState<(typeof ACTIONS)[number]['id']>('request_documents')
  const [final, setFinal] = useState<Decision>('covered')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (last) {
    return (
      <Card title={<span className="flex items-center gap-2"><CheckCircle2 size={16} className="text-ok" /> Décision du gestionnaire</span>}>
        <p className="text-sm leading-relaxed"><b>{last.reviewer}</b> {ACTIONS.find((a) => a.id === last.action)?.done}, le {dateFr(last.at, true)}.
          Décision finale : <b>{DECISION_LABEL[last.final_decision]}</b>.</p>
        {last.comment && <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">« {last.comment} »</p>}
      </Card>
    )
  }
  const submit = async () => {
    setBusy(true); setError(null)
    try {
      await api.review(run.run_id, { action, reviewer: handler, comment, ...(action === 'override' ? { final_decision: final } : {}) })
      onDone()
    } catch (e: any) { setError(e.message) }
    setBusy(false)
  }
  return (
    <section className="no-print overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-[0_1px_2px_rgba(13,43,78,0.05)]">
      <div className="flex items-center gap-2 border-b border-amber-100 bg-amber-50/70 px-5 py-3 text-sm font-semibold"><UserRound size={16} className="text-warn" /> Votre décision</div>
      <div className="space-y-3 p-5">
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Action">
          {ACTIONS.map((a) => (
            <button key={a.id} role="radio" aria-checked={action === a.id} onClick={() => setAction(a.id)}
              className={`flex flex-col items-center gap-1 rounded-xl px-2 py-2.5 text-[13px] font-medium ring-1 ring-inset transition active:translate-y-px ${
                action === a.id ? `${a.on} shadow-sm` : 'bg-white text-muted ring-line hover:bg-slate-50 hover:text-ink'}`}>
              {a.icon}{a.label}
            </button>
          ))}
        </div>
        {action === 'override' && (
          <select value={final} onChange={(e) => setFinal(e.target.value as Decision)} className="w-full rounded-xl px-3 py-2 text-sm ring-1 ring-line">
            {(['covered', 'not_covered', 'undetermined'] as Decision[]).map((d) => <option key={d} value={d}>{DECISION_LABEL[d]}</option>)}
          </select>
        )}
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2}
          placeholder={action === 'override' ? 'Motif (obligatoire)' : action === 'request_documents' ? 'Pièces demandées' : 'Commentaire'}
          className="w-full resize-none rounded-xl px-3 py-2 text-sm ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-brand" />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted">signé {handler}</span>
          <Button onClick={submit} variant={action === 'override' ? 'danger' : 'primary'} disabled={busy || (action === 'override' && !comment.trim())}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : ACTIONS.find((a) => a.id === action)!.icon}
            {ACTIONS.find((a) => a.id === action)!.save}
          </Button>
        </div>
        {error && <ErrorBox message={error} />}
        <p className="text-xs text-muted">La proposition de VeriClaim reste enregistrée à côté de la vôtre.</p>
      </div>
    </section>
  )
}
