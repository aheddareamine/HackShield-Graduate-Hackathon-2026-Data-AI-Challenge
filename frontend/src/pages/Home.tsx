import { useEffect } from 'react'
import { api } from '../api'
import { GROUP_LABEL, GROUP_WHAT, QUEUE, groupOf, shortReason, workQueue, type Group } from '../lib/claims'
import { daysSince, dh, plural, receivedAgo } from '../lib/format'
import { href, navigate } from '../lib/router'
import { useData } from '../lib/useData'
import type { RunSummary } from '../types'
import { Failure, IconDecide, IconMiss, IconWarn, Loading, Pill, Primary, Roll, Tech } from '../ui/kit'

export const GROUP_ICON: Record<string, React.ReactNode> = { fraude: <IconWarn />, pieces: <IconMiss />, decider: <IconDecide /> }
export const GROUP_CLS: Record<string, string> = { fraude: 'text-warn', pieces: 'text-miss', decider: 'text-navy' }

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

export default function Home() {
  const runs = useData(() => api.runs())
  const dash = useData(() => api.dashboard())
  const loading = dash.data && !dash.data.portfolio.done
  useEffect(() => {
    if (!loading) return
    const t = setTimeout(() => { runs.reload(); dash.reload() }, 1500)
    return () => clearTimeout(t)
  }, [loading, runs.data, dash.data]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' && !(e.target as HTMLElement).closest('input,textarea,button,a')) start() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (runs.error || dash.error) return <Failure message={(runs.error ?? dash.error)!} retry={() => { runs.reload(); dash.reload() }} />
  if (!runs.data || !dash.data) return <Loading />
  const all = runs.data, d = dash.data
  const queue = workQueue(all)
  const groups = Object.fromEntries((['fraude', 'pieces', 'decider', 'attente', 'auto'] as Group[]).map((g) => [g, all.filter((s) => groupOf(s) === g).sort((a, b) => a.created_at.localeCompare(b.created_at))])) as Record<Group, RunSummary[]>
  const first = queue[0]
  function start() { if (first) navigate({ name: 'run', runId: first.run_id }) }
  const now = new Date()

  return (
    <div className="mx-auto w-full max-w-[1080px] px-8 pt-10 pb-16">
      <p className="text-sm text-muted">{DAYS[now.getDay()].replace(/^./, (c) => c.toUpperCase())} {now.getDate()} {MONTHS[now.getMonth()]} {now.getFullYear()}</p>
      {loading && <p className="mt-2 text-sm text-muted" role="status">Chargement du portefeuille : {d.portfolio.loaded} sur {d.portfolio.total} dossiers…</p>}
      {queue.length ? <>
        <h1 className="mt-1 max-w-[780px] text-[34px] leading-tight font-bold text-navy">
          {plural(queue.length, 'dossier à traiter', 'dossiers à traiter')}{groups.fraude.length ? `, dont ${groups.fraude.length} en revue fraude` : ''}.
        </h1>
        <p className="mt-2 max-w-[780px] text-[17px] text-ink-2">
          Le plus urgent attend depuis {plural(daysSince(first.created_at), 'jour', 'jours')} : {shortReason(first).toLowerCase()} ({first.claim_id}{first.policyholder ? `, ${first.policyholder}` : ''}).
        </p>
      </> : <>
        <h1 className="mt-1 text-[34px] leading-tight font-bold text-navy">Rien à traiter pour l’instant.</h1>
        <p className="mt-2 text-[17px] text-ink-2">{plural(groups.auto.length, 'dossier réglé', 'dossiers réglés')} automatiquement, {plural(groups.attente.length, 'dossier', 'dossiers')} en attente de pièces.</p>
      </>}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {first && <Primary onClick={start} className="roll-host"><Roll>Commencer</Roll></Primary>}
        <a href={href({ name: 'queue' })} className="press roll-host inline-flex h-12 items-center rounded-md bg-white px-5 text-base font-bold text-navy no-underline shadow-[inset_0_0_0_1.5px_var(--color-navy)]"><Roll>Voir tous les dossiers</Roll></a>
        <a href={href({ name: 'cases' })} className="press roll-host inline-flex h-12 items-center rounded-md bg-white px-5 text-base font-bold text-navy no-underline shadow-[inset_0_0_0_1.5px_var(--color-navy)]"><Roll>Nouveau dossier</Roll></a>
      </div>

      <section className="mt-10" aria-labelledby="h-file">
        <h2 id="h-file" className="mb-3 text-xl font-bold text-navy">Votre file</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {QUEUE.map((g, i) => (
            <a key={g} href={href({ name: "queue" })} style={{ animationDelay: `${[0, 220, 420][i]}ms` }} className="rise press card hov-row grid grid-cols-[auto_1fr] items-center gap-x-4 p-4">
              <span className="num min-w-11 text-[34px] leading-none font-bold text-navy">{groups[g].length}</span>
              <span>
                <span className="flex items-center gap-1.5 font-bold text-navy">{GROUP_ICON[g]}{GROUP_LABEL[g]}</span>
                <span className="block text-[13px] text-muted">{GROUP_WHAT[g]}{groups[g][0] ? ` · le plus ancien : ${plural(daysSince(groups[g][0].created_at), 'jour', 'jours')}` : ''}</span>
              </span>
            </a>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted">Et {plural(groups.attente.length, 'dossier', 'dossiers')} en attente de pièces déjà demandées, {groups.auto.length} réglés automatiquement.</p>
      </section>

      {queue.length > 0 && (
        <section className="mt-10" aria-labelledby="h-first">
          <div className="flex items-baseline justify-between"><h2 id="h-first" className="text-xl font-bold text-navy">À traiter en premier</h2><a href={href({ name: 'queue' })} className="text-sm">Toute la file</a></div>
          <div className="card mt-3 overflow-hidden">
            {queue.slice(0, 5).map((s) => <ClaimRow key={s.run_id} s={s} />)}
          </div>
        </section>
      )}

      <section className="mt-12 grid gap-8 border-t border-line pt-6 md:grid-cols-2">
        <div>
          <h2 className="mb-2 text-[15px] font-bold text-muted">Montants</h2>
          <p className="text-[15px]"><span className="num text-xl font-bold">{dh(d.settled_amount)}</span> réglés automatiquement ({groups.auto.length} dossiers)</p>
          <p className="mt-1 text-[15px]"><span className="num text-xl font-bold">{dh(d.pending_amount)}</span> déclarés, en attente de votre décision</p>
        </div>
        <div>
          <h2 className="mb-2 text-[15px] font-bold text-muted">Dossiers reçus par jour · {d.total} au total</h2>
          <PerDay data={d.per_day} />
        </div>
      </section>
    </div>
  )
}

export function ClaimRow({ s, showGroup = true }: { s: RunSummary; showGroup?: boolean }) {
  const g = groupOf(s)
  return (
    <a href={href({ name: 'run', runId: s.run_id })}
      className={`hov-row grid items-baseline gap-x-4 gap-y-1 border-t border-line px-4 py-3 first:border-t-0 ${showGroup ? 'grid-cols-[170px_minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]'}`}>
      {showGroup && <span className={`inline-flex items-center gap-1.5 text-[13px] font-bold whitespace-nowrap ${GROUP_CLS[g] ?? 'text-muted'}`}>{GROUP_ICON[g]}{GROUP_LABEL[g]}</span>}
      <span className="min-w-0">
        <b className="block">{shortReason(s)}</b>
        <span className="block text-[13px] text-muted">{s.claim_id}{s.policyholder ? ` · ${s.policyholder}` : ''}{s.city ? ` · ${s.city}` : ''} · {receivedAgo(s.created_at)}</span>
        <Tech>{s.route} · score {s.fraud_score.toFixed(2)} · confiance {s.confidence.toFixed(2)}</Tech>
      </span>
      <span className="flex items-baseline gap-2.5 whitespace-nowrap">
        {(s.fraud_risk === 'medium' || s.fraud_risk === 'high') && <Pill tone="warn">risque {s.fraud_risk === 'high' ? 'élevé' : 'moyen'}</Pill>}
        <span className="num text-[15px]">{dh(s.declared_amount)}</span>
      </span>
    </a>
  )
}

function PerDay({ data }: { data: Record<string, number> }) {
  const keys = Object.keys(data).sort()
  if (!keys.length) return <p className="text-sm text-muted">Aucun dossier pour l’instant.</p>
  const start = new Date(keys[0]), end = new Date(keys[keys.length - 1])
  const n = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1
  const vals = Array.from({ length: n }, (_, i) => data[new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10)] ?? 0)
  const max = Math.max(...vals), W = 420, H = 88, bw = W / n
  const lab = (k: string) => `${+k.slice(8, 10)}/${k.slice(5, 7)}`
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`Dossiers reçus par jour, du ${lab(keys[0])} au ${lab(keys[keys.length - 1])}`}>
      <line x1="0" x2={W} y1={H - 18} y2={H - 18} stroke="var(--color-line-strong)" />
      {vals.map((v, i) => v ? (
        <rect key={i} x={i * bw + 1} y={H - 18 - (v / max) * (H - 30)} width={Math.max(1, bw - 2)} height={(v / max) * (H - 30)} rx="2" fill="var(--color-navy)">
          <title>{lab(new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10))} : {v} dossier{v > 1 ? 's' : ''}</title>
        </rect>) : null)}
      <text x="0" y={H - 4} fontSize="11" fill="var(--color-muted)">{lab(keys[0])}</text>
      <text x={W} y={H - 4} fontSize="11" fill="var(--color-muted)" textAnchor="end">{lab(keys[keys.length - 1])}</text>
    </svg>
  )
}
