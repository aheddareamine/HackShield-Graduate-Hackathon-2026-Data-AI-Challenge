import { AlertOctagon, ArrowLeft, CheckCircle2, CircleHelp, Clock, Loader2, ShieldAlert, UserRound, XCircle } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { EvidenceProvider } from '../components/evidence'
import { Badge, ErrorBox, ScoreBar, eur } from '../components/ui'
import { DECISION_LABEL, ERROR_LABEL, RISK_LABEL, ROUTE_LABEL } from '../lib/labels'
import type { RunDetail } from '../types'
import { TITLES } from './CasesPage'
import AnalysisTab from './run/AnalysisTab'
import DecisionTab from './run/DecisionTab'
import DossierTab from './run/DossierTab'
import EvidenceTab from './run/EvidenceTab'
import LetterTab from './run/LetterTab'
import ReviewPanel from './run/ReviewPanel'
import Tools from './run/Tools'
import TraceTab from './run/TraceTab'

type Tab = 'dossier' | 'analysis' | 'decision' | 'evidence' | 'letter' | 'trace'
const TABS: { id: Tab; label: string; n: number }[] = [
  { id: 'dossier', label: 'Dossier entrant', n: 1 },
  { id: 'analysis', label: 'Analyse croisée', n: 2 },
  { id: 'decision', label: 'Décision', n: 3 },
  { id: 'evidence', label: 'Preuves', n: 4 },
  { id: 'letter', label: 'Lettre', n: 5 },
  { id: 'trace', label: 'Traitement', n: 6 },
]

export const caseIdOf = (source: string) => (source.startsWith('case:') ? source.slice(5).split(' ')[0] : null)

export default function RunPage({ runId }: { runId: string }) {
  const [run, setRun] = useState<RunDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('analysis')

  const load = useCallback(() => api.run(runId).then(setRun).catch((e) => setError(e.message)), [runId])
  useEffect(() => { load() }, [load])

  if (error) return <div className="space-y-4"><Back /><ErrorBox message={error} /></div>
  if (!run) return <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Analyse en cours…</div>

  const caseId = caseIdOf(run.source)
  const degraded = run.source.includes(' + ')
  return (
    <EvidenceProvider run={run}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Back />
          {caseId && <Tools run={run} caseId={caseId} />}
        </div>

        <header>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="font-mono">{run.claim_id}</span><span>·</span>
            <span>{run.source.replace('case:', 'cas ')}</span><span>·</span>
            <span className="flex items-center gap-1"><Clock size={12} /> analysé en {run.latency_ms.toFixed(0)} ms</span>
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{TITLES[run.claim_id] ?? run.claim_id}</h1>
          {degraded && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-3 py-1.5 text-sm text-violet-800 ring-1 ring-violet-200">
              Version dégradée : {run.source.split(' + ')[1]}. Les données d'origine ne sont pas modifiées.
            </p>
          )}
        </header>

        <Verdict run={run} />
        {run.needs_human_review && <ReviewPanel run={run} onDone={load} />}

        <nav className="no-print flex gap-1 overflow-x-auto border-b border-line">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm transition ${
                tab === t.id ? 'border-brand font-medium text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
              <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold ${
                tab === t.id ? 'bg-brand text-white' : 'bg-slate-100 text-slate-500'}`}>{t.n}</span>
              {t.label}
            </button>
          ))}
        </nav>

        {tab === 'dossier' && <DossierTab run={run} />}
        {tab === 'analysis' && <AnalysisTab run={run} />}
        {tab === 'decision' && <DecisionTab run={run} />}
        {tab === 'evidence' && <EvidenceTab run={run} />}
        {tab === 'letter' && <LetterTab run={run} />}
        {tab === 'trace' && <TraceTab run={run} />}
      </div>
    </EvidenceProvider>
  )
}

function Back() {
  return (
    <a href="#/" className="no-print inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
      <ArrowLeft size={14} /> Tous les dossiers
    </a>
  )
}

function Verdict({ run }: { run: RunDetail }) {
  const d = run.result.decision
  const style = {
    automatic: d.decision === 'covered'
      ? { box: 'border-emerald-200 bg-emerald-50/60', icon: <CheckCircle2 className="text-emerald-600" size={28} /> }
      : { box: 'border-slate-300 bg-slate-50', icon: <XCircle className="text-slate-600" size={28} /> },
    human_review: { box: 'border-amber-200 bg-amber-50/60', icon: <UserRound className="text-amber-600" size={28} /> },
    fraud_review: { box: 'border-rose-200 bg-rose-50/60', icon: <ShieldAlert className="text-rose-600" size={28} /> },
  }[d.route]
  const threshold = run.result.fraud_report?.review_threshold ?? 0.5
  const states = run.error_states.filter((s) => s !== 'needs_human_review')
  return (
    <section className={`grid gap-6 rounded-2xl border p-6 lg:grid-cols-[1fr_auto] ${style.box}`}>
      <div className="flex gap-4">
        <div className="mt-0.5 shrink-0">{style.icon}</div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">{ROUTE_LABEL[d.route]}</h2>
            <Badge t={d.decision === 'covered' ? 'green' : d.decision === 'not_covered' ? 'neutral' : 'amber'}>
              {DECISION_LABEL[d.decision]}
            </Badge>
            {states.map((s) => <Badge key={s} t="red"><AlertOctagon size={11} />{ERROR_LABEL[s] ?? s}</Badge>)}
          </div>
          <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-slate-700">{d.explanation}</p>
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-6 self-center lg:min-w-[420px]">
        <div>
          <dt className="text-xs font-medium text-muted">Montant indemnisable</dt>
          <dd className="mt-1 text-xl font-semibold tabular">{eur(d.eligible_amount_eur)}</dd>
          {d.deductible_eur !== null && <dd className="text-xs text-muted">franchise {eur(d.deductible_eur)}</dd>}
        </div>
        <div>
          <dt className="flex items-center gap-1 text-xs font-medium text-muted">
            Confiance <span title="Confiance minimale des preuves clés, réduite par le risque de fraude. En dessous de 70 %, pas de décision automatique."><CircleHelp size={12} /></span>
          </dt>
          <dd className="mt-1 text-xl font-semibold tabular">{Math.round(d.confidence * 100)} %</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted">Risque de fraude · {RISK_LABEL[d.fraud_risk]}</dt>
          <dd className="mt-1 text-xl font-semibold tabular">{d.fraud_score.toFixed(2)}</dd>
          <ScoreBar value={d.fraud_score} threshold={threshold} className="mt-1.5" />
        </div>
      </dl>
    </section>
  )
}
