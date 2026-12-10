import { AlertTriangle, ArrowLeft, CheckCircle2, CircleSlash, Loader2, XCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import {
  Badge, Card, DECISION_LABEL, ERROR_LABEL, ErrorBox, Field, RISK_LABEL, ROUTE_LABEL, SOURCE_LABEL, ScoreBar,
  decisionTone, eur, routeTone,
} from '../components/ui'
import type { Evidence, RunDetail, StepTrace } from '../types'
import ReviewPanel from './ReviewPanel'

type Tab = 'decision' | 'evidence' | 'trace' | 'letter'
const TABS: { id: Tab; label: string }[] = [
  { id: 'decision', label: 'Décision' },
  { id: 'evidence', label: 'Preuves (EvidenceStore)' },
  { id: 'trace', label: 'Traitement' },
  { id: 'letter', label: 'Lettre' },
]

export default function RunPage({ runId, onBack }: { runId: string; onBack: () => void }) {
  const [run, setRun] = useState<RunDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('decision')
  const [focus, setFocus] = useState<string | null>(null)

  const load = () => api.run(runId).then(setRun).catch((e) => setError(e.message))
  useEffect(() => { load() }, [runId]) // eslint-disable-line react-hooks/exhaustive-deps

  const cite = (id: string) => {
    setFocus(id.startsWith('ev-') ? id : `ev-contract-${id.toLowerCase()}`)
    setTab('evidence')
  }

  if (error) return <ErrorBox message={error} />
  if (!run) return <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Chargement…</div>

  const d = run.result.decision
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <button onClick={onBack} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft size={14} /> Dossiers
      </button>

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-xs text-muted">traitement {run.run_id} · {run.source}</div>
          <h1 className="text-2xl font-semibold tracking-tight">{run.claim_id}</h1>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {run.error_states.filter((s) => s !== 'needs_human_review').map((s) => <Badge key={s} t="red">{ERROR_LABEL[s] ?? s}</Badge>)}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-white p-4 md:grid-cols-3 lg:grid-cols-6">
        <Field label="Décision"><Badge t={decisionTone(d.decision)}>{DECISION_LABEL[d.decision]}</Badge></Field>
        <Field label="Orientation"><Badge t={routeTone(d.route)}>{ROUTE_LABEL[d.route]}</Badge></Field>
        <Field label="Montant indemnisable">{eur(d.eligible_amount_eur)}</Field>
        <Field label="Confiance">{(d.confidence * 100).toFixed(0)} %</Field>
        <Field label={`Risque de fraude · ${RISK_LABEL[d.fraud_risk]}`}>
          <div className="flex items-center gap-2">
            <span className="tabular-nums">{d.fraud_score.toFixed(2)}</span>
            <div className="w-full"><ScoreBar value={d.fraud_score} threshold={run.result.fraud_report?.review_threshold} /></div>
          </div>
        </Field>
        <Field label="Durée">{run.latency_ms.toFixed(0)} ms</Field>
      </div>

      {d.needs_human_review && <ReviewPanel run={run} onDone={load} />}

      <nav className="flex gap-1 border-b border-line">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === t.id ? 'border-ink font-medium' : 'border-transparent text-muted hover:text-ink'}`}>
            {t.label}
          </button>
        ))}
      </nav>

      {tab === 'decision' && <DecisionTab run={run} onCite={cite} />}
      {tab === 'evidence' && <EvidenceTab run={run} focus={focus} onCite={cite} />}
      {tab === 'trace' && <TraceTab run={run} />}
      {tab === 'letter' && (
        <Card title="Projet de lettre au client" aside={<span className="text-xs text-muted">à relire avant envoi</span>}>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{run.result.letter}</pre>
        </Card>
      )}
    </div>
  )
}

// '[material] name : description (poids=…, preuves=[…])' -> 'description'; the details are in the signals card
const cleanReason = (r: string) => r.replace(/^\[(material|minor|info)\]\s*\w+\s*:\s*/, '').replace(/\s*\(poids=.*\)$/, '')

export function Chip({ id, onCite }: { id: string; onCite: (id: string) => void }) {
  const clause = !id.startsWith('ev-')
  return (
    <button onClick={() => onCite(id)} title="Voir la preuve"
      className={`rounded px-1.5 py-0.5 font-mono text-[11px] ring-1 ring-inset hover:bg-stone-100 ${
        clause ? 'bg-sky-50 text-sky-900 ring-sky-200' : 'bg-stone-50 text-stone-700 ring-stone-300'}`}>
      {id}
    </button>
  )
}

function DecisionTab({ run, onCite }: { run: RunDetail; onCite: (id: string) => void }) {
  const d = run.result.decision
  const fr = run.result.fraud_report
  const cons = run.result.evidence_store.consistency
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <div className="space-y-5">
        <Card title="Justification">
          <p className="mb-4 text-[15px] leading-relaxed">{d.explanation}</p>
          <ol className="space-y-3">
            {d.statements.map((s, i) => (
              <li key={i} className="border-l-2 border-line pl-3">
                <p className="text-sm leading-relaxed">{s.text}</p>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {[...s.clause_ids, ...s.evidence_ids].map((c) => <Chip key={c} id={c} onCite={onCite} />)}
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs text-muted">
            Chaque citation a été vérifiée automatiquement : elle existe dans l'EvidenceStore ou dans le contrat fourni.
            Une décision citant une preuve inexistante est rejetée.
          </p>
        </Card>

        {d.review_reasons.length > 0 && (
          <Card title="Motifs de revue">
            <ul className="list-disc space-y-1 pl-5 text-sm">{d.review_reasons.map((r, i) => <li key={i}>{cleanReason(r)}</li>)}</ul>
          </Card>
        )}
      </div>

      <div className="space-y-5">
        <Card title="Signaux de fraude" aside={<span className="text-xs text-muted">seuil de revue {fr?.review_threshold}</span>}>
          {!fr || fr.signals.length === 0 ? <p className="text-sm text-muted">Aucun signal détecté.</p> : (
            <ul className="space-y-3">
              {fr.signals.map((s, i) => (
                <li key={i}>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs">{s.name}</span>
                    {s.material ? <Badge t="red">contradiction</Badge> : <Badge>signal faible</Badge>}
                    <span className="ml-auto text-xs tabular-nums text-muted">{s.weight.toFixed(2)} × {s.confidence.toFixed(2)}</span>
                  </div>
                  <p className="mt-0.5 text-sm">{s.description}</p>
                  <div className="mt-1 flex flex-wrap gap-1">{s.evidence_ids.map((c) => <Chip key={c} id={c} onCite={onCite} />)}</div>
                </li>
              ))}
            </ul>
          )}
          {d.disclaimer && <p className="mt-4 rounded bg-stone-50 p-2 text-xs text-stone-600">{d.disclaimer}</p>}
        </Card>

        <Card title="Cohérence entre les pièces" aside={
          <Badge t={cons.status === 'consistent' ? 'green' : cons.status === 'ambiguous' ? 'amber' : 'red'}>
            {{ consistent: 'cohérent', ambiguous: 'ambigu', inconsistent: 'incohérent' }[cons.status]}
          </Badge>}>
          {cons.issues.length === 0 ? <p className="text-sm text-muted">Aucune incohérence relevée.</p> : (
            <ul className="space-y-1.5 text-sm">
              {cons.issues.map((i, k) => {
                const m = i.match(/^\[(\w+)\]\s*(.*)$/)
                const level = m?.[1] ?? 'info'
                return (
                  <li key={k} className="flex items-start gap-2">
                    <Badge t={level === 'material' ? 'red' : level === 'minor' ? 'amber' : 'neutral'}>
                      {{ material: 'majeur', minor: 'mineur', info: 'info' }[level] ?? level}
                    </Badge>
                    <span>{m?.[2] ?? i}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}

function EvidenceTab({ run, focus, onCite }: { run: RunDetail; focus: string | null; onCite: (id: string) => void }) {
  const store = run.result.evidence_store
  const cited = useMemo(() => new Set(run.result.decision.citations), [run])
  const [open, setOpen] = useState<string | null>(focus)

  useEffect(() => {
    if (!focus) return
    setOpen(focus)
    document.getElementById(focus)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [focus])

  const order = ['form', 'image', 'pdf', 'contract', 'audio']
  const rows = [...store.evidences].sort((a, b) => order.indexOf(a.source_type) - order.indexOf(b.source_type))

  return (
    <Card title={`${store.evidences.length} preuves · ${cited.size} citées par la décision`}
      aside={<span className="text-xs text-muted">schéma contracts/evidence-store.schema.json</span>}>
      <table className="w-full table-fixed text-sm">
        <colgroup><col className="w-64" /><col className="w-28" /><col /><col className="w-24" /></colgroup>
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-muted">
            <th className="pb-2 font-medium">Identifiant</th><th className="pb-2 font-medium">Source</th>
            <th className="pb-2 font-medium">Affirmation</th><th className="pb-2 text-right font-medium">Confiance</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((e) => (
            <EvidenceRow key={e.evidence_id} e={e} cited={cited.has(e.evidence_id)} focused={focus === e.evidence_id}
              open={open === e.evidence_id} onToggle={() => setOpen(open === e.evidence_id ? null : e.evidence_id)} onCite={onCite} />
          ))}
        </tbody>
      </table>
    </Card>
  )
}

function EvidenceRow({ e, cited, focused, open, onToggle, onCite }: {
  e: Evidence; cited: boolean; focused: boolean; open: boolean; onToggle: () => void; onCite: (id: string) => void
}) {
  const support = (e.attributes.supporting_evidence_ids as string[] | undefined) ?? []
  return (
    <>
      <tr id={e.evidence_id} onClick={onToggle}
        className={`cursor-pointer align-top ${focused ? 'bg-amber-50' : 'hover:bg-stone-50'}`}>
        <td className="py-2 pr-3">
          <span className="break-all font-mono text-xs">{e.evidence_id}</span>
          {cited && <span className="ml-1.5 text-[10px] font-medium uppercase text-accent">cité</span>}
        </td>
        <td className="py-2 pr-3"><Badge t={e.source_type === 'contract' ? 'blue' : 'neutral'}>{SOURCE_LABEL[e.source_type]}</Badge></td>
        <td className="py-2 pr-3 leading-relaxed">{e.claim}</td>
        <td className="py-2 text-right tabular-nums">{(e.confidence * 100).toFixed(0)} %</td>
      </tr>
      {open && (
        <tr className="bg-stone-50">
          <td colSpan={4} className="px-3 py-3">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="text-xs text-muted">Référence source : <span className="font-mono text-ink">{e.source_ref ?? '—'}</span></div>
              {support.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 text-xs text-muted">
                  Appuyée par : {support.map((s) => <Chip key={s} id={s} onCite={onCite} />)}
                </div>
              )}
            </div>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded border border-line bg-white p-2 font-mono text-[11px] leading-relaxed">
              {JSON.stringify(e.attributes, null, 2)}
            </pre>
          </td>
        </tr>
      )}
    </>
  )
}

const STEP_LABEL: Record<string, string> = {
  intake_validation: 'Réception et validation', form_agent: 'Agent déclaration', policy_agent: 'Agent contrat (police)',
  image_agent: 'Agent image', pdf_agent: 'Agent document', completeness_check: 'Contrôle de complétude (C-03)',
  fraud_aggregator: 'Agrégateur de fraude', contract_reasoner: 'Raisonneur contractuel (RAG)',
  coherence_auditor: 'Auditeur de cohérence', schema_validation: 'Validation du schéma', specialists: 'Agents spécialistes',
  arbiter: 'Arbitre aveugle + validateur de citations', arbiter_fallback: 'Décision de repli (revue humaine)',
}

function StepIcon({ s }: { s: StepTrace['status'] }) {
  if (s === 'ok') return <CheckCircle2 size={16} className="text-emerald-600" />
  if (s === 'degraded') return <AlertTriangle size={16} className="text-amber-600" />
  if (s === 'skipped') return <CircleSlash size={16} className="text-stone-400" />
  return <XCircle size={16} className="text-rose-600" />
}

function TraceTab({ run }: { run: RunDetail }) {
  const intake = run.result.trace.find((t) => t.step === 'intake_validation')
  const files = (intake?.data.attachments as { file: string; kind: string; note: string | null }[] | undefined) ?? []
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <Card title="Étapes de la chaîne (orchestrateur déterministe)">
        <ol className="space-y-2.5">
          {run.result.trace.map((t, i) => (
            <li key={i} className="flex gap-3">
              <StepIcon s={t.status} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium">{STEP_LABEL[t.step] ?? t.step}</span>
                  <span className="text-xs tabular-nums text-muted">{t.duration_ms.toFixed(1)} ms</span>
                </div>
                {t.detail && <p className="text-xs text-muted">{t.detail}</p>}
                {t.errors.map((e, k) => <p key={k} className="text-xs text-rose-700">{e}</p>)}
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-xs text-muted">
          L'ordre des étapes est fixé dans le code (src/orchestrator.py) ; aucun modèle ne choisit la suite du traitement.
          Les agents image, document et déclaration s'exécutent en parallèle.
        </p>
      </Card>
      <div className="space-y-5">
        <Card title="Pièces reçues">
          {files.length === 0 ? <p className="text-sm text-muted">Aucune pièce jointe.</p> : (
            <ul className="space-y-1.5 text-sm">
              {files.map((f) => (
                <li key={f.file} className="flex items-start justify-between gap-2">
                  <span className="font-mono text-xs">{f.file}</span>
                  <span className="text-right">
                    <Badge t={['missing', 'unsupported'].includes(f.kind) ? 'red' : 'neutral'}>{f.kind}</Badge>
                    {f.note && <div className="text-xs text-muted">{f.note}</div>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Sorties rejetées">
          {run.result.rejected_outputs.length === 0 ? <p className="text-sm text-muted">Aucune sortie rejetée.</p> : (
            <ul className="space-y-2 text-sm">
              {run.result.rejected_outputs.map((r, i) => (
                <li key={i}><span className="font-mono text-xs">{r.component}</span>
                  <ul className="list-disc pl-5 text-xs text-rose-700">{r.reasons.map((x, k) => <li key={k}>{x}</li>)}</ul></li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
