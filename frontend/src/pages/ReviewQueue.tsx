import { Inbox, Loader2, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { Badge, Button, ErrorBox, ScoreBar, Stat, routeTone } from '../components/ui'
import { ROUTE_SHORT } from '../lib/labels'
import { navigate } from '../lib/router'
import type { RunSummary } from '../types'
import { TITLES } from './CasesPage'

type Filter = 'todo' | 'fraud' | 'done' | 'all'

export default function ReviewQueue() {
  const [runs, setRuns] = useState<RunSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('todo')
  const load = () => { setRuns(null); api.runs().then(setRuns).catch((e) => setError(e.message)) }
  useEffect(load, [])

  const all = runs ?? []
  const review = all.filter((r) => r.needs_human_review)
  const todo = review.filter((r) => r.review_status === 'pending')
  const shown = {
    todo, fraud: todo.filter((r) => r.route === 'fraud_review'),
    done: review.filter((r) => r.review_status !== 'pending'), all,
  }[filter].slice().sort((a, b) => Number(b.route === 'fraud_review') - Number(a.route === 'fraud_review') || b.fraud_score - a.fraud_score)

  const tabs: { id: Filter; label: string; n: number }[] = [
    { id: 'todo', label: 'À traiter', n: todo.length }, { id: 'fraud', label: 'Revue fraude', n: todo.filter((r) => r.route === 'fraud_review').length },
    { id: 'done', label: 'Traités', n: review.length - todo.length }, { id: 'all', label: 'Tous', n: all.length },
  ]
  return (
    <div className="space-y-6">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">File de revue</h1>
          <p className="mt-1 text-sm text-muted">Les dossiers que VeriClaim n'a pas tranchés seul, les plus risqués en premier.</p>
        </div>
        <Button variant="secondary" onClick={load}><RefreshCw size={15} /> Actualiser</Button>
      </header>
      {error && <ErrorBox message={error} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Dossiers analysés" value={all.length} />
        <Stat label="Décidés automatiquement" value={all.filter((r) => r.route === 'automatic').length} />
        <Stat label="En attente d'un humain" value={todo.length} />
        <Stat label="Dont revue fraude" value={todo.filter((r) => r.route === 'fraud_review').length} tone={todo.some((r) => r.route === 'fraud_review') ? 'bad' : undefined} />
      </div>
      <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 w-fit">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setFilter(t.id)}
            className={`rounded-md px-3 py-1.5 text-sm transition ${filter === t.id ? 'bg-white font-medium shadow-sm' : 'text-muted hover:text-ink'}`}>
            {t.label} <span className="ml-1 tabular text-xs text-muted">{t.n}</span>
          </button>
        ))}
      </div>
      {runs === null ? <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Chargement…</div>
        : shown.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line py-14 text-center text-sm text-muted">
            <Inbox size={24} className="text-slate-300" /> Rien ici. Analysez un dossier depuis la page Dossiers.
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line bg-slate-50/70 text-left text-xs text-muted">
                <th className="px-5 py-2.5 font-medium">Dossier</th><th className="px-3 py-2.5 font-medium">Orientation</th>
                <th className="px-3 py-2.5 font-medium">Raison principale</th><th className="w-40 px-3 py-2.5 font-medium">Risque de fraude</th>
                <th className="px-5 py-2.5 font-medium">Statut</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => (
                  <tr key={r.run_id} onClick={() => navigate({ name: 'run', runId: r.run_id })} className="cursor-pointer align-top transition hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <div className="font-medium">{TITLES[r.claim_id] ?? r.claim_id}</div>
                      <div className="font-mono text-[11px] text-muted">{r.claim_id}{r.source.includes(' + ') ? ` · ${r.source.split(' + ')[1]}` : ''}</div>
                    </td>
                    <td className="px-3 py-3"><Badge t={routeTone(r.route)}>{ROUTE_SHORT[r.route]}</Badge></td>
                    <td className="max-w-md px-3 py-3 text-slate-600"><span className="line-clamp-2">{r.main_reason ?? '—'}</span></td>
                    <td className="px-3 py-3"><div className="flex items-center gap-2"><ScoreBar value={r.fraud_score} threshold={0.5} /><span className="w-8 text-xs tabular">{r.fraud_score.toFixed(2)}</span></div></td>
                    <td className="px-5 py-3">
                      {r.review_status === 'pending' ? <Badge t="amber">à traiter</Badge>
                        : r.review_status === 'not_required' ? <Badge t="green">automatique</Badge>
                        : <Badge t="blue">{r.review_status === 'approve' ? 'validé' : r.review_status === 'override' ? 'modifié' : 'pièces demandées'}</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  )
}
