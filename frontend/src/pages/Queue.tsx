import * as Collapsible from '@radix-ui/react-collapsible'
import * as Tabs from '@radix-ui/react-tabs'
import { useMemo, useState } from 'react'
import { api } from '../api'
import { GROUP_LABEL, GROUP_WHAT, QUEUE, groupOf, shortReason, workQueue, type Group } from '../lib/claims'
import { daysSince, dh, plural } from '../lib/format'
import { RISK_LABEL } from '../lib/labels'
import { href, navigate } from '../lib/router'
import { useData } from '../lib/useData'
import type { RunSummary } from '../types'
import { Chevron, Failure, Loading, Pill, Primary, Tech } from '../ui/kit'
import { GROUP_CLS, GROUP_ICON } from './Home'

const COLS = 'grid-cols-[170px_minmax(0,2.2fr)_minmax(0,1.3fr)_88px_110px_96px]'

export default function Queue() {
  const runs = useData(() => api.runs())
  const [q, setQ] = useState('')
  const [tab, setTab] = useState('todo')
  const all = runs.data ?? []
  const filter = (l: RunSummary[]) => {
    const t = q.trim().toLowerCase()
    return t ? l.filter((s) => [s.claim_id, s.policyholder, s.plate, s.city].some((v) => v?.toLowerCase().includes(t))) : l
  }
  const lists = useMemo(() => ({
    todo: workQueue(all),
    attente: all.filter((s) => groupOf(s) === 'attente'),
    auto: all.filter((s) => groupOf(s) === 'auto'),
    tous: [...all].sort((a, b) => b.created_at.localeCompare(a.created_at)),
  }), [all])
  if (runs.error) return <Failure message={runs.error} retry={runs.reload} />
  if (!runs.data) return <Loading />
  const queue = lists.todo

  return (
    <div className="mx-auto w-full max-w-[1240px] px-8 pt-8 pb-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[34px] leading-tight font-bold text-navy">Dossiers</h1>
          <p className="mt-1.5 text-[17px] text-ink-2">{queue.length ? `${plural(queue.length, 'dossier', 'dossiers')} à traiter, dans l’ordre de la file. Le plus ancien attend depuis ${plural(daysSince(queue[0].created_at), 'jour', 'jours')}.` : 'Aucun dossier à traiter.'}</p>
        </div>
        {queue[0] && <Primary onClick={() => navigate({ name: 'run', runId: queue[0].run_id })}>Commencer la file</Primary>}
      </div>
      <Tabs.Root value={tab} onValueChange={setTab} className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs.List aria-label="Groupes de dossiers" className="flex flex-wrap gap-1 rounded-lg bg-panel p-1">
            {([['todo', 'À traiter', queue.length], ['attente', 'En attente de pièces', lists.attente.length], ['auto', 'Réglés automatiquement', lists.auto.length], ['tous', 'Tous', all.length]] as const).map(([v, l, n]) => (
              <Tabs.Trigger key={v} value={v} className="press h-10 rounded-md px-3.5 text-[15px] text-ink-2 data-[state=active]:bg-white data-[state=active]:font-bold data-[state=active]:text-navy data-[state=active]:shadow-[0_0_0_1px_var(--color-line),0_1px_3px_rgba(20,27,45,.06)]">
                {l} <span className="num font-normal text-muted">{n}</span>
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <label className="relative">
            <span className="sr-only">Rechercher un dossier</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="N° de dossier, nom, immatriculation, ville"
              className="h-10 w-80 rounded-md bg-white pr-3 pl-9 text-[15px] shadow-[inset_0_0_0_1px_var(--color-line-strong)] outline-none focus:shadow-[inset_0_0_0_2px_var(--color-navy)]" />
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="var(--color-muted)" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="absolute top-3 left-3"><circle cx="9" cy="9" r="5.5" /><path d="M13 13l4 4" /></svg>
          </label>
        </div>
        <Tabs.Content value="todo" className="mt-4">
          <Table empty="Aucun dossier à traiter.">{QUEUE.map((g) => <Section key={g} g={g} rows={filter(queue.filter((s) => groupOf(s) === g))} />)}</Table>
        </Tabs.Content>
        <Tabs.Content value="attente" className="mt-4"><Table empty="Aucun dossier en attente de pièces.">{filter(lists.attente).map((s) => <Row key={s.run_id} s={s} />)}</Table></Tabs.Content>
        <Tabs.Content value="auto" className="mt-4"><Table empty="Aucun dossier réglé automatiquement.">{filter(lists.auto).map((s) => <Row key={s.run_id} s={s} />)}</Table></Tabs.Content>
        <Tabs.Content value="tous" className="mt-4"><Table empty="Aucun dossier.">{filter(lists.tous).map((s) => <Row key={s.run_id} s={s} />)}</Table></Tabs.Content>
      </Tabs.Root>
    </div>
  )
}

function Table({ children, empty }: { children: React.ReactNode; empty: string }) {
  const has = Array.isArray(children) ? children.flat().some(Boolean) : !!children
  return (
    <div role="table" aria-label="Dossiers" className="card overflow-hidden">
      <div role="row" className={`grid ${COLS} gap-3 px-4 py-2.5 text-[13px] font-bold text-muted`}>
        <span role="columnheader">État</span><span role="columnheader">Motif</span><span role="columnheader">Assuré</span><span role="columnheader">Reçu</span>
        <span role="columnheader" className="text-right">Montant déclaré</span><span role="columnheader" className="text-right">Risque fraude</span>
      </div>
      {has ? children : <p className="border-t border-line px-4 py-6 text-muted">{empty}</p>}
    </div>
  )
}

function Section({ g, rows }: { g: Group; rows: RunSummary[] }) {
  if (!rows.length) return null
  return (
    <Collapsible.Root defaultOpen role="rowgroup">
      <Collapsible.Trigger className={`group flex w-full items-center gap-2 border-t border-line bg-paper px-4 py-2.5 text-left font-bold hover:bg-hover ${GROUP_CLS[g]}`}>{GROUP_ICON[g]}{GROUP_LABEL[g]}
        <span className="num flex-1 font-normal text-muted">· {rows.length} · {GROUP_WHAT[g]}</span><Chevron /></Collapsible.Trigger>
      <Collapsible.Content className="fold">{rows.map((s) => <Row key={s.run_id} s={s} grouped />)}</Collapsible.Content>
    </Collapsible.Root>
  )
}

function Row({ s, grouped = false }: { s: RunSummary; grouped?: boolean }) {
  const g = groupOf(s)
  return (
    <a role="row" href={href({ name: 'run', runId: s.run_id })} className={`hov-row grid ${COLS} items-center gap-3 border-t border-line px-4 py-3 text-[15px]`}>
      <span role="cell" className={`inline-flex items-center gap-1.5 text-[13px] font-bold ${grouped ? 'text-muted font-normal' : GROUP_CLS[g] ?? 'text-muted'}`}>{grouped ? <span className="num">{s.claim_id.replace('SIN-2026-', 'n° ')}</span> : <>{GROUP_ICON[g]}{GROUP_LABEL[g]}</>}</span>
      <span role="cell" className="min-w-0"><b className="block">{shortReason(s)}</b><span className="text-[13px] text-muted">{s.claim_id}</span><Tech>{s.route} · score {s.fraud_score.toFixed(2)}</Tech></span>
      <span role="cell" className="min-w-0"><span className="block truncate">{s.policyholder ?? '—'}</span><span className="text-[13px] text-muted">{[s.city, s.plate].filter(Boolean).join(' · ')}</span></span>
      <span role="cell" className="num text-sm text-ink-2">il&nbsp;y&nbsp;a {daysSince(s.created_at)}&nbsp;j</span>
      <span role="cell" className="num text-right">{dh(s.declared_amount)}</span>
      <span role="cell" className="text-right">{s.fraud_risk === 'medium' || s.fraud_risk === 'high' ? <Pill tone="warn">{RISK_LABEL[s.fraud_risk]}</Pill> : <span className="text-[13px] text-muted">{RISK_LABEL[s.fraud_risk] ?? '—'}</span>}</span>
    </a>
  )
}
