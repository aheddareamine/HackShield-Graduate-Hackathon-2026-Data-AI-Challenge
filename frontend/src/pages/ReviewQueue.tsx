import { FileUp, Inbox, Loader2, MessageSquare, RefreshCw, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { Badge, Button, ErrorBox, dateFr, dh, routeTone } from '../components/ui'
import { INCIDENT_LABEL, ROUTE_SHORT, STATUS_LABEL } from '../lib/labels'
import { navigate } from '../lib/router'
import type { RunSummary } from '../types'
import { TITLES } from './CasesPage'

type Filter = 'todo' | 'fraud' | 'done' | 'auto' | 'all'

export default function ReviewQueue() {
  const [runs, setRuns] = useState<RunSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('todo')
  const [q, setQ] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const load = () => { setRuns(null); api.runs().then(setRuns).catch((e) => setError(e.message)) }
  useEffect(load, [])

  const importFile = async (f?: File) => {
    if (!f) return
    setError(null)
    try { navigate({ name: 'run', runId: (await api.importCase(f)).run_id }) } catch (e: any) { setError(e.message) }
  }

  const all = runs ?? []
  const todo = all.filter((r) => r.needs_human_review && r.review_status === 'pending')
  const groups: Record<Filter, RunSummary[]> = {
    todo, fraud: todo.filter((r) => r.route === 'fraud_review'),
    done: all.filter((r) => r.needs_human_review && r.review_status !== 'pending'),
    auto: all.filter((r) => !r.needs_human_review), all,
  }
  const needle = q.trim().toLowerCase()
  const shown = groups[filter]
    .filter((r) => !needle || [r.claim_id, r.policyholder, r.city, r.plate, r.garage, TITLES[r.claim_id]]
      .some((v) => v?.toLowerCase().includes(needle)))
    .slice().sort((a, b) => Number(b.route === 'fraud_review') - Number(a.route === 'fraud_review') || b.created_at.localeCompare(a.created_at))

  const tabs: { id: Filter; label: string }[] = [
    { id: 'todo', label: 'À traiter' }, { id: 'fraud', label: 'Alertes fraude' }, { id: 'done', label: 'Traités' },
    { id: 'auto', label: 'Réglés automatiquement' }, { id: 'all', label: 'Tous' },
  ]
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dossiers</h1>
          <p className="mt-1 text-sm text-muted">Les alertes fraude en premier, puis les plus récents.</p>
        </div>
        <div className="flex gap-2">
          <input ref={input} type="file" accept=".json,application/json" className="hidden"
            onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = '' }} />
          <Button variant="secondary" onClick={() => input.current?.click()} title="Rouvrir un dossier exporté, avec ses notes">
            <FileUp size={15} /> Importer un dossier
          </Button>
          <Button variant="secondary" onClick={load}><RefreshCw size={15} /> Actualiser</Button>
        </div>
      </header>
      {error && <ErrorBox message={error} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl bg-white p-1 ring-1 ring-line">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setFilter(t.id)}
              className={`rounded-lg px-3 py-1.5 text-sm transition ${filter === t.id ? 'bg-navy font-medium text-white' : 'text-muted hover:bg-slate-50 hover:text-ink'}`}>
              {t.label} <span className={`ml-1 tabular text-xs ${filter === t.id ? 'text-blue-100' : 'text-muted'}`}>{groups[t.id].length}</span>
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-line focus-within:ring-2 focus-within:ring-brand">
          <Search size={15} className="text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="N° de dossier, assuré, ville, immatriculation"
            className="w-72 outline-none" />
        </label>
      </div>

      {runs === null ? <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Chargement…</div>
        : shown.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line bg-white py-14 text-center text-sm text-muted">
            <Inbox size={24} className="text-slate-300" /> Aucun dossier dans cette liste.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-line bg-white shadow-[0_1px_2px_rgba(13,43,78,0.05)]">
            <table className="data-table min-w-[1050px] text-sm">
              <thead><tr>
                <th className="px-4 py-2.5">Dossier</th><th className="px-3 py-2.5">Assuré</th><th className="px-3 py-2.5">Sinistre</th>
                <th className="px-3 py-2.5 text-right">Montant déclaré</th><th className="px-3 py-2.5">Orientation</th>
                <th className="w-[30%] px-3 py-2.5">Motif</th><th className="px-3 py-2.5">Statut</th>
              </tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.run_id} onClick={() => navigate({ name: 'run', runId: r.run_id })} className="cursor-pointer align-top transition hover:bg-brand-soft/40">
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="font-medium">{r.claim_id}</div>
                      <div className="text-[11px] text-muted">reçu le {dateFr(r.created_at)}{r.source === 'import' ? ', importé' : ''}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div>{r.policyholder ?? TITLES[r.claim_id] ?? '—'}</div>
                      <div className="text-[11px] text-muted">{[r.city, r.plate].filter(Boolean).join(', ')}</div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <div>{INCIDENT_LABEL[r.incident_type ?? ''] ?? r.incident_type ?? '—'}</div>
                      <div className="text-[11px] text-muted">le {dateFr(r.incident_date)}</div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular">{dh(r.declared_amount)}</td>
                    <td className="px-3 py-3"><Badge t={routeTone(r.route)}>{ROUTE_SHORT[r.route]}</Badge></td>
                    <td className="px-3 py-3 text-slate-600"><span className="line-clamp-2">{r.route === 'automatic' ? `Indemnité proposée : ${dh(r.eligible_amount)}` : r.main_reason ?? '—'}</span></td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <Badge t={r.review_status === 'pending' ? 'amber' : r.review_status === 'not_required' ? 'green' : 'blue'}>
                        {STATUS_LABEL[r.review_status] ?? r.review_status}
                      </Badge>
                      {r.notes_count > 0 && <span className="ml-1.5 inline-flex items-center gap-0.5 text-xs text-muted"><MessageSquare size={12} />{r.notes_count}</span>}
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
