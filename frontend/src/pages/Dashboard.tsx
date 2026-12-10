import { AlertOctagon, ArrowRight, CheckCircle2, Clock, Loader2, ShieldAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { Badge, Card, ErrorBox, Stat, dateFr, dh, routeTone } from '../components/ui'
import { INCIDENT_LABEL, ROUTE_SHORT, SIGNAL_INFO } from '../lib/labels'
import { navigate } from '../lib/router'
import type { Dashboard as D, RunSummary } from '../types'

export default function Dashboard() {
  const [d, setD] = useState<D | null>(null)
  const [runs, setRuns] = useState<RunSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let t: number | undefined
    const load = () => Promise.all([api.dashboard(), api.runs()]).then(([a, b]) => {
      setD(a); setRuns(b)
      if (!a.portfolio.done) t = window.setTimeout(load, 1500)
    }).catch((e) => setError(e.message))
    load()
    return () => clearTimeout(t)
  }, [])
  if (error) return <ErrorBox message={error} />
  if (!d) return <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Chargement…</div>

  const todo = runs.filter((r) => r.needs_human_review && r.review_status === 'pending')
    .sort((a, b) => Number(b.route === 'fraud_review') - Number(a.route === 'fraud_review') || b.fraud_score - a.fraud_score)
  const auto = d.routes.automatic ?? 0
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Tableau de bord</h1>
          <p className="mt-1 text-sm text-muted">Activité du portefeuille sinistres automobile.</p>
        </div>
        {!d.portfolio.done && d.portfolio.total > 0 && (
          <span className="flex items-center gap-2 text-sm text-muted"><Loader2 size={15} className="animate-spin" />
            Chargement du portefeuille : {d.portfolio.loaded} / {d.portfolio.total}</span>
        )}
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Dossiers reçus" value={d.total} sub="sur les 35 derniers jours" />
        <Stat label="Réglés automatiquement" value={auto} sub={d.total ? `${Math.round(auto / d.total * 100)} % des dossiers` : undefined}
          tone="good" icon={<CheckCircle2 size={15} className="text-ok" />} />
        <Stat label="À traiter" value={d.status['à traiter'] ?? 0} sub={`${dh(d.pending_amount)} déclarés`} tone="warn" icon={<Clock size={15} className="text-warn" />} />
        <Stat label="Alertes fraude ouvertes" value={d.fraud_alerts} tone={d.fraud_alerts ? 'bad' : undefined}
          icon={<ShieldAlert size={15} className="text-redpen" />} sub="contradictions entre pièces" />
        <Stat label="Indemnités proposées" value={dh(d.settled_amount)} sub="dossiers réglés automatiquement" />
      </section>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card title="À traiter en priorité" subtitle="alertes fraude d'abord, puis pièces manquantes"
          aside={<a href="#/dossiers" className="flex items-center gap-1 text-sm font-medium text-brand hover:underline">Tous les dossiers <ArrowRight size={14} /></a>} pad={false}>
          {todo.length === 0 ? <p className="p-5 text-sm text-muted">Aucun dossier en attente.</p> : (
            <table className="data-table text-sm">
              <thead><tr><th className="px-5 py-2">Dossier</th><th className="px-3 py-2">Assuré</th><th className="px-3 py-2">Motif</th><th className="px-3 py-2">Orientation</th></tr></thead>
              <tbody>
                {todo.slice(0, 7).map((r) => (
                  <tr key={r.run_id} onClick={() => navigate({ name: 'run', runId: r.run_id })} className="cursor-pointer hover:bg-slate-50">
                    <td className="whitespace-nowrap px-5 py-2.5 font-medium">{r.claim_id}<div className="text-[11px] font-normal text-muted">reçu le {dateFr(r.created_at)}</div></td>
                    <td className="px-3 py-2.5">{r.policyholder ?? '—'}<div className="text-[11px] text-muted">{r.city ?? ''}</div></td>
                    <td className="px-3 py-2.5 text-slate-600"><span className="line-clamp-2">{r.main_reason ?? '—'}</span></td>
                    <td className="px-3 py-2.5"><Badge t={routeTone(r.route)}>{r.route === 'fraud_review' && <AlertOctagon size={11} />}{ROUTE_SHORT[r.route]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Orientation des dossiers" subtitle="décidée par VeriClaim à réception">
          <RouteSplit routes={d.routes} total={d.total} />
          <h4 className="mt-6 text-sm font-semibold">Incohérences les plus fréquentes</h4>
          {Object.keys(d.signals).length === 0 ? <p className="mt-1 text-sm text-muted">Aucune.</p> : (
            <HBars data={Object.fromEntries(Object.entries(d.signals).map(([k, v]) => [SIGNAL_INFO[k]?.title ?? k, v]))} />
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Dossiers reçus par jour">
          <Columns data={d.per_day} />
        </Card>
        <Card title="Dossiers par ville">
          <HBars data={d.cities} />
          <p className="mt-4 text-xs text-muted">Par type : {Object.entries(d.types).map(([k, v]) => `${INCIDENT_LABEL[k] ?? k} ${v}`).join(', ')}</p>
        </Card>
      </div>
    </div>
  )
}

function RouteSplit({ routes, total }: { routes: Record<string, number>; total: number }) {
  const parts = [
    { k: 'automatic', color: 'bg-ok', icon: <CheckCircle2 size={14} className="text-ok" /> },
    { k: 'human_review', color: 'bg-amber-500', icon: <Clock size={14} className="text-warn" /> },
    { k: 'fraud_review', color: 'bg-redpen', icon: <ShieldAlert size={14} className="text-redpen" /> },
  ] as const
  return (
    <div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {parts.map((p) => (routes[p.k] ?? 0) > 0 && (
          <div key={p.k} className={`${p.color} first:rounded-l-full last:rounded-r-full`} style={{ width: `${(routes[p.k] / Math.max(1, total)) * 100}%` }}
            title={`${ROUTE_SHORT[p.k]} : ${routes[p.k]}`} />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5 text-sm">
        {parts.map((p) => (
          <li key={p.k} className="flex items-center justify-between">
            <span className="flex items-center gap-2">{p.icon}{ROUTE_SHORT[p.k]}</span>
            <span className="tabular text-muted">{routes[p.k] ?? 0}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function HBars({ data }: { data: Record<string, number> }) {
  const entries = Object.entries(data).slice(0, 8)
  const max = Math.max(1, ...entries.map(([, v]) => v))
  return (
    <ul className="mt-2 space-y-2">
      {entries.map(([k, v]) => (
        <li key={k} className="group grid grid-cols-[minmax(0,1fr)_90px_24px] items-center gap-3 text-sm" title={`${k} : ${v}`}>
          <span className="truncate text-slate-700">{k}</span>
          <span className="h-2 rounded-full bg-slate-100"><span className="block h-2 rounded-full bg-brand group-hover:bg-navy-2" style={{ width: `${(v / max) * 100}%` }} /></span>
          <span className="text-right tabular text-muted">{v}</span>
        </li>
      ))}
    </ul>
  )
}

function Columns({ data }: { data: Record<string, number> }) {
  const days = Object.keys(data).sort()
  if (!days.length) return <p className="text-sm text-muted">Aucune donnée.</p>
  // fill missing days so the time axis is regular
  const all: string[] = []
  for (let t = new Date(`${days[0]}T12:00:00`); t <= new Date(`${days.at(-1)}T12:00:00`); t.setDate(t.getDate() + 1)) all.push(t.toISOString().slice(0, 10))
  const max = Math.max(1, ...Object.values(data))
  return (
    <div>
      <div className="flex h-40 items-end gap-0.5 border-b border-line">
        {all.map((day) => {
          const v = data[day] ?? 0
          return (
            <div key={day} className="group relative flex h-full flex-1 items-end justify-center">
              <div className="w-full max-w-4 rounded-t bg-brand group-hover:bg-navy-2" style={{ height: `${(v / max) * 100}%`, minHeight: v ? 3 : 0 }} />
              <span className="pointer-events-none absolute bottom-full mb-1 hidden whitespace-nowrap rounded-md bg-ink px-2 py-1 text-[11px] text-white group-hover:block">
                {dateFr(day)} : {v} dossier(s)
              </span>
            </div>
          )
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted"><span>{dateFr(all[0])}</span><span>{dateFr(all.at(-1))}</span></div>
    </div>
  )
}
