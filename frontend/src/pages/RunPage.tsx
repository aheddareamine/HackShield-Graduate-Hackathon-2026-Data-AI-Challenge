import { AlertOctagon, ArrowLeft, CheckCircle2, Download, FolderOpen, Loader2, Printer, ShieldAlert, UserRound, XCircle } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { EvidenceProvider } from '../components/evidence'
import { Badge, Button, ErrorBox, Modal, dateFr, dh } from '../components/ui'
import { DocumentViewer } from '../components/viewer'
import { DECISION_LABEL, ERROR_LABEL, INCIDENT_LABEL, ROUTE_LABEL } from '../lib/labels'
import type { Note, RunDetail } from '../types'
import { TITLES } from './CasesPage'
import { Comparison } from './run/AnalysisTab'
import DecisionTab from './run/DecisionTab'
import DossierTab from './run/DossierTab'
import LetterTab from './run/LetterTab'
import SummaryTab from './run/SummaryTab'
import Tools from './run/Tools'
import TraceTab from './run/TraceTab'

type Tab = 'summary' | 'pieces' | 'compare' | 'decision' | 'letter' | 'history'
const TABS: { id: Tab; label: string }[] = [
  { id: 'summary', label: 'Synthèse' },
  { id: 'pieces', label: 'Pièces' },
  { id: 'compare', label: 'Comparaison' },
  { id: 'decision', label: 'Décision' },
  { id: 'letter', label: 'Lettre' },
  { id: 'history', label: 'Historique' },
]

export const caseIdOf = (source: string) => (source.startsWith('case:') ? source.slice(5).split(' ')[0] : null)

export default function RunPage({ runId }: { runId: string }) {
  const [run, setRun] = useState<RunDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('summary')
  const [viewer, setViewer] = useState<string | null>(null)

  const load = useCallback(() => api.run(runId).then(setRun).catch((e) => setError(e.message)), [runId])
  useEffect(() => { load() }, [load])

  if (error) return <div className="space-y-4"><Back /><ErrorBox message={error} /></div>
  if (!run) return <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Analyse en cours…</div>

  const notes = run.notes ?? []
  const addNote = (n: Note) => setRun({ ...run, notes: [...notes, n], notes_count: notes.length + 1 })
  const caseId = caseIdOf(run.source)
  const degraded = run.source.includes(' + ')
  const form = run.dossier?.form ?? {}
  const inc = form.incident ?? {}
  const meta = form.meta ?? {}
  const atts = run.dossier?.attachments ?? []
  return (
    <EvidenceProvider run={run} onOpenDoc={setViewer}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Back />
          <div className="no-print flex flex-wrap gap-2">
            {atts.length > 0 && <Button variant="secondary" onClick={() => setViewer(atts[0].name)}><FolderOpen size={15} /> Examiner les pièces</Button>}
            <Button variant="secondary" onClick={() => window.open(`#/rapport/${run.run_id}`, '_blank')}><Printer size={15} /> Rapport</Button>
            <a href={api.exportUrl(run.run_id)} download
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-sm font-medium shadow-[0_1px_2px_rgba(13,43,78,.08)] ring-1 ring-inset ring-line transition hover:bg-slate-50 hover:ring-slate-300 active:translate-y-px"
              title="Fichier à transmettre ou à rouvrir plus tard, avec vos notes"><Download size={15} /> Exporter</a>
            {caseId && <Tools run={run} caseId={caseId} />}
          </div>
        </div>

        <header>
          <div className="text-xs text-muted">Dossier {run.claim_id}{run.source === 'import' ? ', rouvert depuis un export' : ''}</div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {meta.policyholder ? `${meta.policyholder}, ${(INCIDENT_LABEL[inc.type] ?? 'sinistre').toLowerCase()} du ${dateFr(inc.date)}` : TITLES[run.claim_id] ?? run.claim_id}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {[inc.location, [form.vehicle?.model, form.vehicle?.plate].filter(Boolean).join(' '), meta.garage && `garage : ${meta.garage}`,
              meta.channel && `déclaré via ${meta.channel}`].filter(Boolean).join(', ')}
          </p>
          {degraded && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-violet-50 px-3 py-1.5 text-sm text-violet-800 ring-1 ring-violet-200">
              Version d'essai : {run.source.split(' + ')[1]}. Le dossier d'origine n'est pas modifié.
            </p>
          )}
        </header>

        <Verdict run={run} />

        <nav className="no-print flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-line">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`shrink-0 rounded-lg px-4 py-2 text-sm transition ${tab === t.id ? 'bg-navy font-medium text-white' : 'text-muted hover:bg-slate-50 hover:text-ink'}`}>
              {t.label}{t.id === 'history' && notes.length > 0 ? ` (${notes.length})` : ''}
            </button>
          ))}
        </nav>

        {tab === 'summary' && <SummaryTab run={run} onDone={load} onNote={addNote} />}
        {tab === 'pieces' && <DossierTab run={run} onOpen={setViewer} />}
        {tab === 'compare' && <Comparison run={run} />}
        {tab === 'decision' && <DecisionTab run={run} />}
        {tab === 'letter' && <LetterTab run={run} />}
        {tab === 'history' && <TraceTab run={run} onNote={addNote} />}
      </div>
      <Modal open={viewer !== null} onClose={() => setViewer(null)} title={`Pièces du dossier ${run.claim_id}`} size="full">
        {viewer && <DocumentViewer run={run} initial={viewer} notes={notes} onNote={addNote} />}
      </Modal>
    </EvidenceProvider>
  )
}

function Back() {
  return (
    <a href="#/dossiers" className="no-print inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
      <ArrowLeft size={14} /> Dossiers
    </a>
  )
}

function Verdict({ run }: { run: RunDetail }) {
  const d = run.result.decision
  const style = {
    automatic: d.decision === 'covered'
      ? { bar: 'bg-ok', icon: <CheckCircle2 className="text-ok" size={28} /> }
      : { bar: 'bg-slate-400', icon: <XCircle className="text-slate-600" size={28} /> },
    human_review: { bar: 'bg-amber-500', icon: <UserRound className="text-warn" size={28} /> },
    fraud_review: { bar: 'bg-redpen', icon: <ShieldAlert className="text-redpen" size={28} /> },
  }[d.route]
  const threshold = run.result.fraud_report?.review_threshold ?? 0.5
  const states = run.error_states.filter((s) => s !== 'needs_human_review')
  const last = run.reviews?.at(-1)
  return (
    <section className="relative overflow-hidden rounded-2xl border border-line bg-white shadow-[0_1px_2px_rgba(13,43,78,0.05)]">
      <span className={`absolute inset-y-0 left-0 w-1.5 ${style.bar}`} />
      <div className="grid gap-6 p-6 pl-7 lg:grid-cols-[1fr_auto]">
        <div className="flex gap-4">
          <div className="mt-0.5 shrink-0">{style.icon}</div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold">{ROUTE_LABEL[d.route]}</h2>
              <Badge t={d.decision === 'covered' ? 'green' : d.decision === 'not_covered' ? 'neutral' : 'amber'}>{DECISION_LABEL[d.decision]}</Badge>
              {states.map((s) => <Badge key={s} t="red"><AlertOctagon size={11} />{ERROR_LABEL[s] ?? s}</Badge>)}
              {last && <Badge t="blue">{last.reviewer} : {DECISION_LABEL[last.final_decision].toLowerCase()}</Badge>}
            </div>
            <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-slate-700">{d.explanation}</p>
          </div>
        </div>
        <dl className="grid grid-cols-1 divide-y divide-line self-center rounded-2xl bg-slate-50/80 ring-1 ring-line sm:grid-cols-3 sm:divide-x sm:divide-y-0 lg:min-w-[540px]">
          <div className="px-5 py-4">
            <dt className="text-xs font-medium text-muted">Indemnité proposée</dt>
            {d.eligible_amount_eur !== null ? (
              <>
                <dd className="mt-1.5 text-2xl font-semibold tracking-tight tabular">{dh(d.eligible_amount_eur)}</dd>
                <dd className="mt-0.5 text-xs text-muted">après franchise de {dh(d.deductible_eur)}</dd>
              </>
            ) : (
              <>
                <dd className="mt-1.5 text-base font-semibold text-slate-500">Aucune pour l'instant</dd>
                <dd className="mt-0.5 text-xs text-muted">{d.deductible_eur !== null ? `franchise du contrat : ${dh(d.deductible_eur)}` : 'à fixer par le gestionnaire'}</dd>
              </>
            )}
          </div>
          <div className="flex items-center gap-3 px-5 py-4" title="En dessous de 70 %, VeriClaim ne décide jamais seul.">
            <Ring value={d.confidence} />
            <div>
              <dt className="text-xs font-medium text-muted">Fiabilité de l'analyse</dt>
              <dd className={`mt-0.5 text-sm font-semibold ${d.confidence >= 0.7 ? 'text-ok' : 'text-warn'}`}>{d.confidence >= 0.7 ? 'Suffisante' : 'Insuffisante'}</dd>
              <dd className="text-xs text-muted">seuil automatique 70 %</dd>
            </div>
          </div>
          <div className="px-5 py-4">
            <dt className="flex items-baseline justify-between text-xs font-medium text-muted">Risque de fraude<span className="tabular">{Math.round(d.fraud_score * 100)}/100</span></dt>
            <RiskScale risk={d.fraud_risk} />
            <dd className="mt-1 text-xs text-muted">{run.route === 'fraud_review' ? 'contradictions à examiner' : d.fraud_score >= threshold ? 'au-dessus du seuil de revue' : 'sous le seuil de revue'}</dd>
          </div>
        </dl>
      </div>
    </section>
  )
}

function Ring({ value }: { value: number }) {
  const r = 20, c = 2 * Math.PI * r, ok = value >= 0.7
  return (
    <svg width="54" height="54" viewBox="0 0 54 54" className="shrink-0" aria-label={`${Math.round(value * 100)} %`}>
      <circle cx="27" cy="27" r={r} fill="none" stroke="#e2e8f0" strokeWidth="5" />
      <circle cx="27" cy="27" r={r} fill="none" stroke={ok ? 'var(--color-ok)' : '#d97706'} strokeWidth="5" strokeLinecap="round"
        strokeDasharray={`${c * value} ${c}`} transform="rotate(-90 27 27)" />
      <text x="27" y="31" textAnchor="middle" className="fill-ink text-[12px] font-semibold">{Math.round(value * 100)}%</text>
    </svg>
  )
}

function RiskScale({ risk }: { risk: string }) {
  const steps = [
    { k: 'low', label: 'Faible', on: 'bg-ok' },
    { k: 'medium', label: 'Moyen', on: 'bg-amber-500' },
    { k: 'high', label: 'Élevé', on: 'bg-redpen' },
  ]
  const idx = steps.findIndex((x) => x.k === risk)
  return (
    <dd className="mt-2">
      <div className="grid grid-cols-3 gap-1">
        {steps.map((x, i) => <span key={x.k} className={`h-2 rounded-full ${i <= idx ? steps[idx].on : 'bg-slate-200'}`} />)}
      </div>
      <div className="mt-1 grid grid-cols-3 gap-1 text-[11px]">
        {steps.map((x, i) => <span key={x.k} className={i === idx ? 'font-semibold text-ink' : 'text-muted'}>{x.label}</span>)}
      </div>
    </dd>
  )
}
