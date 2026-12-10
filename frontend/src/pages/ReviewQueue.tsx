import { Loader2, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { Badge, Card, ERROR_LABEL, ErrorBox, RISK_LABEL, ROUTE_LABEL, ScoreBar, routeTone } from '../components/ui'
import type { RunSummary } from '../types'

const STATUS: Record<string, { label: string; t: 'amber' | 'green' | 'blue' }> = {
  pending: { label: 'En attente', t: 'amber' }, approve: { label: 'Validé', t: 'green' },
  override: { label: 'Décision modifiée', t: 'blue' }, request_documents: { label: 'Pièces demandées', t: 'blue' },
}

export default function ReviewQueue({ onOpen }: { onOpen: (runId: string) => void }) {
  const [runs, setRuns] = useState<RunSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [onlyPending, setOnlyPending] = useState(true)

  const load = () => { setError(null); api.runs(true).then(setRuns).catch((e) => setError(e.message)) }
  useEffect(load, [])

  // fraud reviews first, then by descending fraud score
  const rows = (runs ?? [])
    .filter((r) => !onlyPending || r.review_status === 'pending')
    .sort((a, b) => Number(b.route === 'fraud_review') - Number(a.route === 'fraud_review') || b.fraud_score - a.fraud_score)

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">File de revue</h1>
          <p className="mt-1 text-sm text-muted">Dossiers que la chaîne n'a pas tranchés seule : pièces manquantes, contradictions, faible confiance.</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} /> En attente uniquement
          </label>
          <button onClick={load} className="inline-flex items-center gap-1.5 rounded border border-line bg-white px-2.5 py-1 text-sm hover:bg-stone-50">
            <RefreshCw size={14} /> Actualiser
          </button>
        </div>
      </header>
      {error && <ErrorBox message={error} />}
      {runs === null && !error && <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Chargement…</div>}

      {runs !== null && (
        <Card>
          {rows.length === 0 ? (
            <p className="text-sm text-muted">Aucun dossier en attente. Traitez des dossiers depuis l'onglet « Dossiers » (ex. CLM-SYN-002 ou CLM-SYN-003).</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-muted">
                  <th className="pb-2 font-medium">Dossier</th><th className="pb-2 font-medium">Orientation</th>
                  <th className="pb-2 font-medium">Motifs</th><th className="w-40 pb-2 font-medium">Risque de fraude</th>
                  <th className="pb-2 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.run_id} onClick={() => onOpen(r.run_id)} className="cursor-pointer hover:bg-stone-50">
                    <td className="py-2.5 pr-3"><div className="font-mono text-xs">{r.claim_id}</div>
                      <div className="text-[11px] text-muted">{r.created_at.replace('T', ' ').slice(0, 16)}</div></td>
                    <td className="py-2.5 pr-3"><Badge t={routeTone(r.route)}>{ROUTE_LABEL[r.route]}</Badge></td>
                    <td className="py-2.5 pr-3"><div className="flex flex-wrap gap-1">
                      {r.error_states.filter((s) => s !== 'needs_human_review').map((s) => <Badge key={s}>{ERROR_LABEL[s] ?? s}</Badge>)}
                      {r.route === 'fraud_review' && <Badge t="red">contradictions</Badge>}
                    </div>{r.main_reason && <div className="mt-1 text-xs text-stone-600">{r.main_reason}</div>}</td>
                    <td className="py-2.5 pr-3"><div className="flex items-center gap-2">
                      <span className="w-8 tabular-nums">{r.fraud_score.toFixed(2)}</span><ScoreBar value={r.fraud_score} />
                    </div><div className="text-[11px] text-muted">{RISK_LABEL[r.fraud_risk]}</div></td>
                    <td className="py-2.5"><Badge t={STATUS[r.review_status]?.t ?? 'amber'}>{STATUS[r.review_status]?.label ?? r.review_status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </div>
  )
}
