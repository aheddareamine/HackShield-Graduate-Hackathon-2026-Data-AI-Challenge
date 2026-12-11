import * as Accordion from '@radix-ui/react-accordion'
import * as Collapsible from '@radix-ui/react-collapsible'
import * as Dropdown from '@radix-ui/react-dropdown-menu'
import * as Radio from '@radix-ui/react-radio-group'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { toast } from 'sonner'
import { api } from '../api'
import { findingsFor } from '../components/viewer'
import { FACT_LABEL, readFact } from '../lib/facts'
import { PhotoStage } from '../ui/PhotoStage'
import {
  GROUP_LABEL, clauseLabel, deriveSteps, groupOf, pieceForEvidence, piecesOf, workQueue, type Group, type Piece, type Step,
} from '../lib/claims'
import { dayFr, dh, plural, receivedAgo } from '../lib/format'
import { DECISION_LABEL, GAP_INFO, INCIDENT_LABEL, SIGNAL_INFO } from '../lib/labels'
import { href, navigate, useHandler } from '../lib/router'
import { useData } from '../lib/useData'
import type { Decision, RunDetail, RunSummary } from '../types'
import {
  Chevron, Emblem, Failure, Fold, Gauge, IconSerious, IconTriangle, Loading, Pill, Primary, RiskMeter, Secondary, StatusBadge, Tech, useDemo,
} from '../ui/kit'

const narrow = () => window.innerWidth < 1100
const SPLIT_KEY = 'vericlaim.split'
const clampSplit = (v: number) => Math.min(80, Math.max(25, v))

/** Width of the left column in %, set by dragging the divider; kept between visits. */
function useSplit() {
  const [left, setLeft] = useState(() => clampSplit(Number(localStorage.getItem(SPLIT_KEY)) || 62))
  const [isNarrow, setNarrow] = useState(narrow)
  useEffect(() => { localStorage.setItem(SPLIT_KEY, String(Math.round(left))) }, [left])
  useEffect(() => {
    const f = () => setNarrow(narrow())
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  return { left, setLeft: (v: number) => setLeft(clampSplit(v)), isNarrow }
}

const fixText = (t: string) => t
  .replace(/à l'côté/g, 'sur le côté').replace(/à : (avant|arrière)/g, "à l'$1").replace(/concerne : côté/g, 'concerne le côté')
  .replace(/\(s\)/g, 's').replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, y, m, d) => dayFr(`${y}-${m}-${d}`)).replace(/C-(\d\d)/g, 'C\u2011$1')

export default function Claim({ runId }: { runId: string }) {
  const run = useData(() => api.run(runId), [runId])
  const all = useData(() => api.runs())
  if (run.error) return <Failure message={run.error} retry={run.reload} />
  if (!run.data) return <Loading label="Ouverture du dossier…" />
  return <ClaimView run={run.data} all={all.data ?? []} reload={run.reload} />
}

function ClaimView({ run, all, reload }: { run: RunDetail; all: RunSummary[]; reload: () => void }) {
  const [demo] = useDemo()
  const { left, setLeft, isNarrow } = useSplit()
  const row = useRef<HTMLDivElement>(null)
  const pieces = useMemo(() => piecesOf(run), [run])
  const steps = useMemo(() => deriveSteps(run), [run])
  const [step, setStep] = useState<string>('syn')
  const [seen, setSeen] = useState<Set<string>>(new Set())
  const [piece, setPiece] = useState<string>(() => steps[3].piece)
  const [choice, setChoice] = useState<string | null>(null)
  const group = groupOf(run)
  const queue = workQueue(all)
  const inGroup = queue.filter((s) => groupOf(s) === group)
  const pos = inGroup.findIndex((s) => s.run_id === run.run_id)
  const r = run.result

  const openPiece = (k: string) => setPiece(k)
  const goStep = (k: string) => {
    setStep(k)
    if (k !== 'syn') { setSeen((s) => new Set(s).add(k)); const st = steps.find((x) => x.key === k); if (st) openPiece(st.piece) }
  }

  const ev = (kind: string) => r.evidence_store.evidences.find((e) => e.attributes.kind === kind)
  const vehicle = ev('vehicle')?.claim.replace(/^Véhicule déclaré : /, '').replace(' · immatriculation ', ' ').replace(/\.$/, '')
  const place = ev('location')?.claim.match(/« (.+) »/)?.[1]?.split(',').pop()?.trim()
  const incident = run.incident_type ? INCIDENT_LABEL[run.incident_type] ?? run.incident_type : 'Sinistre'

  return (
    <div ref={row} className={`relative flex flex-1 ${isNarrow ? 'flex-col' : ''}`}>
      <section aria-label="Proposition et vérification" className="flex min-w-0 flex-col bg-canvas" style={isNarrow ? undefined : { flex: `0 0 ${left}%` }}>
        <div className="flex h-12 items-center gap-2 border-b border-line bg-white px-8 text-[13px] text-muted">
          <a href={href({ name: 'queue' })} className="text-muted">Dossiers</a><span aria-hidden="true">/</span>
          <span className="font-bold text-ink">{GROUP_LABEL[group]}</span>
          {pos >= 0 && <span className="num ml-auto">{pos + 1} sur {inGroup.length}</span>}
          {pos >= 0 && <>
            <NavBtn label="Dossier précédent" disabled={pos === 0} onClick={() => navigate({ name: 'run', runId: inGroup[pos - 1].run_id })}><ChevronLeft size={20} strokeWidth={1.75} /></NavBtn>
            <NavBtn label="Dossier suivant" disabled={pos === inGroup.length - 1} onClick={() => navigate({ name: 'run', runId: inGroup[pos + 1].run_id })}><ChevronRight size={20} strokeWidth={1.75} /></NavBtn>
          </>}
        </div>

        <div className="w-full max-w-[1100px] px-8 pt-6 pb-12">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] text-muted">{[run.claim_id, run.policyholder, vehicle, `${incident} du ${dayFr(run.incident_date)}${place ? `, ${place}` : ''}`, receivedAgo(run.created_at)].filter(Boolean).join(' · ')}</p>
            <div className="flex gap-2"><Secondary href={href({ name: 'report', runId: run.run_id })}>Rapport du dossier</Secondary>{demo && <Secondary href={href({ name: 'tech', runId: run.run_id })}>Vue technique</Secondary>}</div>
          </div>

          <Verdict run={run} group={group} />
          <Issues run={run} openPiece={openPiece} />
          <DecisionCard run={run} group={group} choice={choice} setChoice={setChoice} queue={queue} reload={reload} />
          <Track steps={steps} step={step} seen={seen} goStep={goStep} run={run} openPiece={openPiece} />
          {demo && (
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-dashed border-line-strong pt-4 text-sm">
              <span className="font-bold text-navy">Couches techniques</span>
              <a href={href({ name: 'tech', runId: run.run_id })}>Sorties des spécialistes, preuves et trace</a>
              <a href={api.exportUrl(run.run_id)}>Exporter le dossier (JSON)</a>
              <a href={href({ name: 'tools' })}>Outils de test</a>
            </div>
          )}
        </div>
      </section>

      {!isNarrow && <Divider left={left} setLeft={setLeft} row={row} />}
      <section aria-label="Pièce ouverte" className={`flex min-w-0 flex-1 flex-col bg-panel ${isNarrow ? 'border-t border-line' : ''}`}>
        <div className={isNarrow ? '' : 'sticky top-16 flex max-h-[calc(100vh-64px)] flex-col'}>
        <div className="z-10 flex min-h-12 flex-none items-center gap-1.5 border-b border-line bg-panel px-4 py-1.5">
          <PieceMenu pieces={pieces} value={piece} onChange={setPiece} />
          <NavBtn label="Pièce précédente" onClick={() => { const i = pieces.findIndex((p) => p.key === piece); setPiece(pieces[(i - 1 + pieces.length) % pieces.length].key) }}><ChevronLeft size={20} strokeWidth={1.75} /></NavBtn>
          <NavBtn label="Pièce suivante" onClick={() => { const i = pieces.findIndex((p) => p.key === piece); setPiece(pieces[(i + 1) % pieces.length].key) }}><ChevronRight size={20} strokeWidth={1.75} /></NavBtn>
        </div>
        <div className="min-h-0 overflow-auto p-4"><PieceView run={run} piece={pieces.find((p) => p.key === piece) ?? pieces[0]} onRequest={() => setChoice('request_documents')} /></div>
        </div>
      </section>
    </div>
  )
}

/** The bar between the two columns: drag it, or focus it and use the arrow keys. Double-click resets. */
function Divider({ left, setLeft, row }: { left: number; setLeft: (v: number) => void; row: React.RefObject<HTMLDivElement | null> }) {
  const [drag, setDrag] = useState(false)
  const move = (e: ReactPointerEvent) => {
    if (!drag || !row.current) return
    const r = row.current.getBoundingClientRect()
    setLeft(((e.clientX - r.left) / r.width) * 100)
  }
  const key = (e: ReactKeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2
    if (e.key === 'ArrowLeft') { e.preventDefault(); setLeft(left - step) }
    if (e.key === 'ArrowRight') { e.preventDefault(); setLeft(left + step) }
    if (e.key === 'Home') { e.preventDefault(); setLeft(25) }
    if (e.key === 'End') { e.preventDefault(); setLeft(80) }
  }
  return (
    <div role="separator" aria-orientation="vertical" aria-label="Largeur de la pièce" aria-valuemin={25} aria-valuemax={80} aria-valuenow={Math.round(left)}
      tabIndex={0} onKeyDown={key} onDoubleClick={() => setLeft(62)} title="Glisser pour redimensionner"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDrag(true); document.body.style.userSelect = 'none' }}
      onPointerMove={move}
      onPointerUp={(e) => { e.currentTarget.releasePointerCapture(e.pointerId); setDrag(false); document.body.style.userSelect = '' }}
      className="group relative z-20 -mx-1.5 w-3 flex-none cursor-col-resize touch-none outline-none">
      <span className={`absolute inset-y-0 left-1/2 -translate-x-1/2 transition-[width,background-color] duration-150 ${drag ? 'w-[3px] bg-navy' : 'w-px bg-line group-hover:w-[3px] group-hover:bg-[#8C9AC0] group-focus-visible:w-[3px] group-focus-visible:bg-red'}`} />
      <span aria-hidden="true" className={`sticky top-[calc(50vh)] mx-auto flex h-10 w-3 flex-col items-center justify-center gap-[3px] rounded-full ${drag ? 'bg-navy' : 'bg-white shadow-[0_0_0_1px_var(--color-line-strong)]'}`}>
        {[0, 1, 2].map((i) => <span key={i} className={`h-[3px] w-[3px] rounded-full ${drag ? 'bg-white' : 'bg-muted'}`} />)}
      </span>
    </div>
  )
}

function NavBtn({ children, label, onClick, disabled }: { children: ReactNode; label: string; onClick: () => void; disabled?: boolean }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}
    className="press hov-g grid h-8 w-8 place-items-center rounded-md text-navy disabled:opacity-35">{children}</button>
}

// ----------------------------------------------------------------------------- verdict
function Verdict({ run, group }: { run: RunDetail; group: Group }) {
  const d = run.result.decision
  const edge = group === 'fraude' ? 'var(--color-warn-ring)' : group === 'pieces' ? 'var(--color-miss)' : 'var(--color-navy)'
  const tag = group === 'fraude' ? <Pill tone="warn">Revue fraude</Pill> : group === 'pieces' ? <Pill tone="miss">Pièce manquante</Pill>
    : group === 'decider' ? <Pill tone="navy">À décider</Pill> : <Pill tone="navy">{GROUP_LABEL[group]}</Pill>
  const emblem = group === 'auto' ? 'auto' : group
  return (
    <div className="card mt-4 overflow-hidden">
      <div className="flex gap-5 px-6 py-5" style={{ boxShadow: `inset 4px 0 0 ${edge}` }}>
        <Emblem kind={emblem} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="text-[13px] text-muted">Proposition de VeriClaim</span>{tag}</div>
          <h1 className="mt-0.5 text-[34px] leading-tight font-bold text-navy">{DECISION_LABEL[d.decision]}{d.eligible_amount_eur != null && d.decision === 'covered' ? `, ${dh(d.eligible_amount_eur)}` : ''}</h1>
          <p className="mt-1.5 max-w-[660px] text-ink-2">{fixText(d.explanation)}</p>
          <Tech>route {d.route} · score {d.fraud_score.toFixed(2)} ({d.fraud_risk}) · confiance {d.confidence.toFixed(2)} · arbitre {d.arbiter} · {d.error_states.join(', ') || 'aucun état d’erreur'}</Tech>
        </div>
      </div>
      <div className="grid border-t border-line bg-paper sm:grid-cols-3">
        <div className="px-5 py-4"><Payout declared={run.declared_amount} eligible={d.eligible_amount_eur} deductible={d.deductible_eur} /></div>
        <div className="flex items-center gap-3.5 border-line px-5 py-4 sm:border-l">
          <Gauge value={d.confidence} label={`Fiabilité ${Math.round(d.confidence * 100)} %, seuil 70 %`} />
          <div><p className="text-[13px] text-muted">Fiabilité de l’analyse</p>
            <p className={`font-bold ${d.confidence >= 0.7 ? 'text-navy' : 'text-warn'}`}>{d.confidence >= 0.7 ? 'Suffisante' : 'Insuffisante'}</p>
            <p className="text-[13px] text-muted">le trait marque le seuil de 70&nbsp;%</p></div>
        </div>
        <div className="border-line px-5 py-4 sm:border-l">
          <RiskMeter risk={d.fraud_risk} score={d.fraud_score} />
          <p className="text-[13px] text-muted">{d.fraud_risk === 'unknown' ? 'Non évaluable sans toutes les pièces' : d.fraud_signals.length ? plural(d.fraud_signals.length, 'signal relevé', 'signaux relevés') : 'Aucun signal relevé'}</p>
        </div>
      </div>
    </div>
  )
}

/** Declared amount split into what is paid, the deductible, and what is not retained. */
function Payout({ declared, eligible, deductible }: { declared: number | null; eligible: number | null; deductible: number | null }) {
  const total = Math.max(declared ?? 0, (eligible ?? 0) + (deductible ?? 0))
  const pay = eligible ?? 0, ded = eligible != null ? deductible ?? 0 : 0
  const w = (n: number) => (total ? `${(n / total) * 100}%` : '0%')
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2"><span className="text-[13px] text-muted">Indemnité proposée</span><span className="num text-[13px] text-muted">sur {dh(declared)}</span></div>
      <p className="num mt-0.5 text-lg font-bold text-navy">{eligible != null ? dh(eligible) : 'En attente'}</p>
      <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={eligible != null ? `${dh(pay)} versés, ${dh(ded)} de franchise, sur ${dh(declared)} déclarés` : 'Montant pas encore calculé'}>
        {eligible != null ? <>
          <span className="bar-in h-full bg-navy" style={{ width: w(pay) }} />
          <span className="bar-in stripes h-full" style={{ width: w(ded) }} />
        </> : <span className="stripes h-full w-full" />}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 text-[12px] text-muted">
        {eligible != null ? <>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-navy" />versé</span>
          <span className="inline-flex items-center gap-1"><span className="stripes h-2 w-2 rounded-full ring-1 ring-line-strong" />franchise {dh(deductible)}</span>
        </> : <span>franchise {dh(deductible)} · calcul après décision</span>}
      </div>
    </div>
  )
}

// ----------------------------------------------------------------------------- issues ("À traiter")
type Issue = { kind: 'serious' | 'warn' | 'miss'; title: string; tag: string; detail: string; todo: string; chips: { label: string; piece: string }[]; ids: string[] }
function issuesOf(run: RunDetail): Issue[] {
  const r = run.result, out: Issue[] = []
  const chipsFor = (ids: string[]) => {
    const seen = new Set<string>()
    return ids.map((id) => pieceForEvidence(run, id)).filter((p) => !seen.has(p) && seen.add(p)).map((p) => ({ piece: p, label: p === 'decl' ? 'Déclaration' : p === 'contrat' ? 'Contrat' : p.startsWith('miss:') ? (p === 'miss:photo' ? 'Photo' : 'Devis') : p.slice(2) }))
  }
  for (const s of r.fraud_report?.signals ?? []) {
    if (!s.material && s.weight <= 0) continue
    const info = SIGNAL_INFO[s.name]
    out.push({ kind: s.material ? 'serious' : 'warn', title: info?.title ?? s.name, tag: s.material ? 'Contradiction majeure' : 'À vérifier', detail: fixText(s.description), todo: info?.action ?? 'Vérifier les pièces.', chips: chipsFor(s.evidence_ids), ids: [s.name, ...s.evidence_ids] })
  }
  for (const e of r.evidence_store.evidences.filter((x) => x.attributes.kind === 'missing_evidence')) {
    out.push({ kind: 'miss', title: /photo/.test(e.claim) ? 'Photo des dommages manquante' : /devis/.test(e.claim) ? 'Devis manquant' : GAP_INFO.missing_evidence.title, tag: 'Pièce manquante', detail: `${fixText(e.claim)} Exigée par la clause C-03 (pièces justificatives).`, todo: GAP_INFO.missing_evidence.action, chips: [...chipsFor([e.evidence_id]), { label: 'Contrat C-03', piece: 'contrat' }], ids: [e.evidence_id] })
  }
  if (r.error_states.includes('low_quality')) {
    for (const a of (run.dossier?.attachments ?? []).filter((x) => x.note)) out.push({ kind: 'miss', title: 'Pièce inutilisable', tag: 'Illisible', detail: `${a.name} : ${a.note}`, todo: GAP_INFO.unreadable_file.action, chips: [{ label: a.name, piece: `f:${a.name}` }], ids: [a.name] })
  }
  if (!out.length && r.decision.needs_human_review) {
    for (const t of r.decision.review_reasons.filter((x) => !x.startsWith('[material]'))) out.push({ kind: 'warn', title: 'Point à trancher', tag: 'À vérifier', detail: fixText(t), todo: 'Lire les pièces et décider.', chips: [{ label: 'Déclaration', piece: 'decl' }, { label: 'Contrat', piece: 'contrat' }], ids: [] })
  }
  return out
}

function Issues({ run, openPiece }: { run: RunDetail; openPiece: (k: string) => void }) {
  const list = issuesOf(run)
  if (!list.length) return null
  const n = (k: Issue['kind']) => list.filter((i) => i.kind === k).length
  const sub = [n('serious') && plural(n('serious'), 'contradiction majeure', 'contradictions majeures'), n('miss') && plural(n('miss'), 'pièce manquante', 'pièces manquantes'), n('warn') && plural(n('warn'), 'point à vérifier', 'points à vérifier')].filter(Boolean).join(', ')
  return (
    <section aria-labelledby="h-issues" className="card mt-4 overflow-hidden">
      <div className="px-5 py-4"><h2 id="h-issues" className="text-lg font-bold">À traiter</h2><p className="text-[13px] text-muted">{sub}</p></div>
      <Accordion.Root type="multiple" defaultValue={list.length <= 2 ? list.map((_, k) => String(k)) : ['0']}>
      {list.map((i, k) => (
        <Accordion.Item key={k} value={String(k)} className="border-t border-line" style={{ boxShadow: `inset 4px 0 0 ${i.kind === 'warn' ? '#C08A2E' : 'var(--color-miss)'}` }}>
          <Accordion.Header>
            <Accordion.Trigger className="group hov-row flex w-full items-center gap-3 px-5 py-3.5 text-left">
              <span className={`flex-none ${i.kind === 'warn' ? 'text-warn' : 'text-miss'}`}>{i.kind === 'warn' ? <IconTriangle /> : <IconSerious />}</span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1"><strong>{i.title}</strong><Pill tone={i.kind === 'warn' ? 'warn' : 'miss'}>{i.tag}</Pill></span>
              <Chevron />
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Content className="fold">
            <div className="-mt-1.5 pr-5 pb-4 pl-[52px]">
              <p className="text-ink-2">{i.detail}</p>
              <Tech>{i.ids.join(' · ')}</Tech>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span><strong className="text-navy">À faire :</strong> {i.todo}</span>
                {i.chips.map((c) => (
                  <button key={c.piece} type="button" onClick={() => openPiece(c.piece)}
                    className="press hov-o inline-flex h-7 items-center gap-1.5 rounded-full bg-white px-2.5 text-[13px] text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line-strong)]">
                    <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="M5 2h7l4 4v12H5z" /><path d="M12 2v4h4" /></svg>{c.label}
                  </button>
                ))}
              </div>
            </div>
          </Accordion.Content>
        </Accordion.Item>
      ))}
      </Accordion.Root>
    </section>
  )
}

// ----------------------------------------------------------------------------- decision
type Option = { id: 'approve' | 'request_documents' | 'override'; label: string; note?: string; confirm: string; done: string }
const OPT = {
  transmit: { id: 'approve', label: 'Transmettre à la cellule fraude', confirm: 'Confirmer la transmission', done: 'Transmis à la cellule fraude' },
  validate: { id: 'approve', label: 'Valider la proposition', confirm: 'Valider la proposition', done: 'Proposition validée' },
  request: { id: 'request_documents', label: 'Demander des pièces', confirm: 'Envoyer la demande', done: 'Pièces demandées' },
  override: { id: 'override', label: 'Modifier la décision', confirm: 'Enregistrer ma décision', done: 'Décision modifiée' },
} satisfies Record<string, Option>
const optionsFor = (g: Group): Option[] =>
  g === 'fraude' ? [{ ...OPT.transmit, note: 'recommandé' }, OPT.request, OPT.override]
    : g === 'pieces' ? [{ ...OPT.request, label: 'Demander les pièces', note: 'recommandé' }, OPT.override, OPT.validate]
      : [{ ...OPT.validate, note: 'recommandé' }, OPT.request, OPT.override]

function DecisionCard({ run, group, choice, setChoice, queue, reload }: {
  run: RunDetail; group: Group; choice: string | null; setChoice: (c: string) => void; queue: RunSummary[]; reload: () => void
}) {
  const [handler] = useHandler()
  const [comment, setComment] = useState('')
  const [final, setFinal] = useState<Decision>('covered')
  const [busy, setBusy] = useState(false)
  const opts = optionsFor(group)
  const cur = opts.find((o) => o.id === choice) ?? opts[0]
  const last = run.reviews?.at(-1)
  const needs = run.result.decision.needs_human_review

  const submit = async () => {
    if (cur.id === 'override' && !comment.trim()) { toast.error('Le motif est obligatoire pour modifier la décision.'); return }
    setBusy(true)
    try {
      await api.review(run.run_id, { action: cur.id, reviewer: handler, comment: comment.trim() || cur.done, ...(cur.id === 'override' ? { final_decision: final } : {}) })
      const next = queue.find((s) => s.run_id !== run.run_id)
      toast.success(`${cur.done} : ${run.claim_id}`, { description: next ? 'Dossier suivant ouvert.' : 'La file est vide.' })
      if (next) navigate({ name: 'run', runId: next.run_id }); else reload()
    } catch (e: any) { toast.error(e.message ?? 'Échec de l’enregistrement.') }
    setBusy(false)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && needs && !last) submit() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (last) {
    return (
      <section className="card mt-4 px-5 py-4" aria-label="Décision du gestionnaire">
        <h2 className="text-[17px] font-bold">Décision du gestionnaire</h2>
        <p className="mt-1"><b>{last.reviewer}</b> · {({ approve: 'proposition validée', request_documents: 'pièces demandées', override: 'décision modifiée' } as Record<string, string>)[last.action] ?? last.action} · le {dayFr(last.at)}. Décision finale : <b>{DECISION_LABEL[last.final_decision]}</b>.</p>
        {last.comment && <p className="mt-2 rounded-md bg-paper px-3 py-2 text-ink-2">« {last.comment} »</p>}
      </section>
    )
  }
  if (!needs) return null
  return (
    <section aria-labelledby="h-dec" className="card mt-4 overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#F0DDB0] bg-[#FFF9EC] px-5 py-3.5">
        <h2 id="h-dec" className="text-[17px] font-bold">Votre décision</h2>
      </div>
      <div className="px-5 py-4">
        <Radio.Root aria-label="Décision" value={cur.id + cur.label} onValueChange={(v) => setChoice(opts.find((o) => o.id + o.label === v)!.id)} className="flex flex-wrap gap-2">
          {opts.map((o) => (
            <Radio.Item key={o.label} value={o.id + o.label}
              className="press group flex min-h-16 flex-[1_1_170px] items-start gap-2.5 rounded-lg bg-white px-3 py-2.5 text-left text-[15px] leading-snug shadow-[inset_0_0_0_1px_var(--color-line-strong)] data-[state=checked]:bg-selected data-[state=checked]:shadow-[inset_0_0_0_2px_var(--color-navy)]">
              <span aria-hidden="true" className="mt-0.5 h-4 w-4 flex-none rounded-full shadow-[inset_0_0_0_2px_var(--color-line-strong)] group-data-[state=checked]:shadow-[inset_0_0_0_5px_var(--color-navy)]" />
              <span><strong className="block">{o.label}</strong>{o.note && <span className="text-[13px] text-muted">{o.note}</span>}</span>
            </Radio.Item>
          ))}
        </Radio.Root>
        {cur.id === 'override' && (
          <Radio.Root aria-label="Décision finale" value={final} onValueChange={(v) => setFinal(v as Decision)} className="mt-3 flex flex-wrap gap-2">
            {(['covered', 'not_covered', 'undetermined'] as Decision[]).map((d) => (
              <Radio.Item key={d} value={d} className="press h-9 rounded-md bg-white px-3 text-sm font-bold text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line-strong)] data-[state=checked]:bg-navy data-[state=checked]:text-white">{DECISION_LABEL[d]}</Radio.Item>
            ))}
          </Radio.Root>
        )}
        <label className="mt-3 block">
          <span className="sr-only">Commentaire</span>
          <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)}
            placeholder={cur.id === 'override' ? 'Motif (obligatoire)' : cur.id === 'request_documents' ? 'Pièces demandées (facultatif)' : 'Commentaire (facultatif)'}
            className="w-full resize-y rounded-md px-3 py-2.5 text-[15px] shadow-[inset_0_0_0_1px_var(--color-line-strong)] outline-none focus:shadow-[inset_0_0_0_2px_var(--color-navy)]" />
        </label>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[13px] text-muted">Signé {handler}</span>
          <Primary onClick={submit} disabled={busy} kbd="Ctrl+Entrée">{busy ? 'Enregistrement…' : cur.confirm}</Primary>
        </div>
      </div>
    </section>
  )
}

// ----------------------------------------------------------------------------- review track
function Track({ steps, step, seen, goStep, run, openPiece }: { steps: Step[]; step: string; seen: Set<string>; goStep: (k: string) => void; run: RunDetail; openPiece: (k: string) => void }) {
  const all = [{ key: 'syn', n: 0, title: 'Pourquoi', status: null as null | Step['status'] }, ...steps]
  const i = all.findIndex((s) => s.key === step)
  const cur = steps.find((s) => s.key === step)
  const [dir, setDir] = useState(0)
  const pick = (k: string) => { setDir(Math.sign(all.findIndex((s) => s.key === k) - i)); goStep(k) }
  const go = (d: number) => pick(all[Math.min(all.length - 1, Math.max(0, i + d))].key)
  return (
    <Collapsible.Root defaultOpen asChild>
    <section aria-labelledby="h-track" className="card mt-4 [container-type:inline-size]">
      <Collapsible.Trigger className="group hov-row flex w-full items-center gap-3 rounded-t-lg px-5 py-4 text-left">
        <h2 id="h-track" className="flex-1 text-xl font-bold text-navy">Parcours de vérification</h2>
        <span className="text-[13px] text-muted">Revu : {seen.size} sur 6</span>
        <Chevron />
      </Collapsible.Trigger>
      <Collapsible.Content className="fold"><div className="px-5 pb-5">
      <div className="grid grid-cols-7 gap-1">
        {all.map((s) => {
          const on = s.key === step, was = seen.has(s.key)
          const ring = !on && s.status === 'warn' ? 'shadow-[inset_0_0_0_1.5px_var(--color-warn-ring)]' : !on && s.status === 'missing' ? 'shadow-[inset_0_0_0_1.5px_var(--color-miss)]' : ''
          return (
            <button key={s.key} type="button" onClick={() => pick(s.key)} aria-current={on ? 'step' : undefined}
              aria-label={`${s.n ? `Étape ${s.n} : ` : ''}${s.title}${s.status ? `, ${({ ok: 'conforme', warn: 'à vérifier', missing: 'manquant' } as Record<string, string>)[s.status]}` : ''}${was ? ', revue' : ''}`}
              className={`min-h-11 min-w-0 text-left text-[13px] ${on ? 'font-bold text-navy' : 'text-ink-2'}`}>
              <span className={`block h-1.5 rounded-full ${on ? 'bg-navy' : was ? 'bg-[#8C9AC0]' : 'bg-line'} ${ring}`} />
              <span className="mt-1.5 flex min-w-0 items-center gap-1">
                <span className="truncate @max-[600px]:hidden">{s.title}</span><span className="hidden @max-[600px]:inline">{s.n || 'P'}</span>
                {s.status && <span className={`flex-none ${({ ok: 'text-navy', warn: 'text-warn', missing: 'text-miss' } as Record<string, string>)[s.status]}`}>{({ ok: <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 10.5l3.5 3.5L15 6.5" /></svg>, warn: <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7" /><path d="M10 6.5v4" /><path d="M10 13.5v.01" /></svg>, missing: <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7" strokeDasharray="3 2.5" /><path d="M7 10h6" /></svg> })[s.status]}</span>}
              </span>
            </button>
          )
        })}
      </div>
      <p className="mt-2 hidden text-sm font-bold text-navy @max-[600px]:block">{cur ? `Étape ${cur.n} sur 6 · ${cur.title}` : 'Pourquoi · vue d’ensemble'}</p>
      <div className="mt-5 rounded-lg shadow-[inset_0_0_0_1px_var(--color-line)]">
        {/* Every step sits in the same grid cell: the box keeps the height of the tallest one, so switching never moves the page. */}
        <div className="grid overflow-hidden p-5">
          {all.map((s) => {
            const on = s.key === step
            const st = steps.find((x) => x.key === s.key)
            return (
              <div key={s.key} className={`[grid-area:1/1] min-w-0 ${on ? '' : 'invisible'}`} aria-hidden={!on} inert={!on}>
                <div key={on ? `${s.key}-on` : s.key} className={on ? (dir > 0 ? 'step-in-next' : dir < 0 ? 'step-in-prev' : '') : ''}>
                  {st ? <StepDetail s={st} openPiece={openPiece} /> : <Why run={run} openPiece={openPiece} />}
                </div>
              </div>
            )
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
          <Secondary onClick={() => go(-1)} disabled={i === 0}>← Précédente</Secondary>
          <span className="num flex-1 text-center text-[13px] text-muted">{cur ? `Étape ${cur.n} sur 6` : 'Vue d’ensemble'}</span>
          <Secondary onClick={() => go(1)} disabled={i === all.length - 1}>{i === 0 ? 'Commencer la vérification →' : 'Suivante →'}</Secondary>
        </div>
      </div>
      </div></Collapsible.Content>
    </section>
    </Collapsible.Root>
  )
}

function StepDetail({ s, openPiece }: { s: Step; openPiece: (k: string) => void }) {
  const tile = { ok: 'bg-white shadow-[inset_0_0_0_1px_var(--color-line)]', warn: 'bg-warn-bg shadow-[inset_0_0_0_1px_var(--color-warn-line)]', missing: 'bg-miss-bg shadow-[inset_0_0_0_1px_var(--color-miss-line)]' } as const
  const valueCls = { ok: 'text-ink', warn: 'text-warn-ink', missing: 'text-miss' } as const
  const badge = { ok: 'bg-selected text-navy', warn: 'bg-warn-bg text-warn ring-1 ring-warn-line', missing: 'bg-miss-bg text-miss ring-1 ring-miss-line' } as const
  return (
    <div>
      <div className="flex items-start gap-4">
        <span className={`grid h-11 w-11 flex-none place-items-center rounded-full text-lg font-bold ${badge[s.status]}`}>{s.n}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h3 className="text-[22px] leading-tight font-bold text-navy">{s.title}</h3><StatusBadge s={s.status} /></div>
          <p className="mt-1 text-[17px] text-ink-2">{fixText(s.summary)}</p>
        </div>
        <Secondary onClick={() => openPiece(s.piece)}>Voir la pièce</Secondary>
      </div>
      <dl className="mt-5 grid gap-2.5 sm:grid-cols-2">
        {s.facts.map((f, k) => (
          <div key={k} className={`rounded-lg px-4 py-3 ${tile[f.tone]} ${f.quote || (f.note && f.note.length > 70) ? 'sm:col-span-2' : ''}`}>
            <dt className="flex items-center gap-1.5 text-[13px] text-muted">{f.label}{f.tone !== 'ok' && <span className={valueCls[f.tone]}>· {f.tone === 'warn' ? 'à vérifier' : 'manquant'}</span>}</dt>
            <dd className={`mt-0.5 ${valueCls[f.tone]}`}>
              {f.quote ? <p className="text-[17px] leading-relaxed text-ink">« {f.value} »</p> : <p className="num text-[19px] leading-snug font-bold [overflow-wrap:anywhere]">{f.value}</p>}
              {f.note && <p className="mt-1 text-[14px] leading-snug text-ink-2">{fixText(f.note)}</p>}
              <Tech>{f.ids.join(' · ')}</Tech>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

const SRC: [RegExp, string, string][] = [[/^ev-form/, 'Déclaration', 'decl'], [/^ev-image/, 'Photo', ''], [/^ev-pdf/, 'Devis', ''], [/^ev-policy/, 'Contrat', 'contrat']]
const KIND_ICON: Record<string, ReactNode> = {
  money: <path d="M3 6h14v9H3zM7 10.5h.01M13 10.5h.01M10 8.5a2 2 0 100 4 2 2 0 000-4z" />,
  photo: <><rect x="3" y="5" width="14" height="11" rx="1.5" /><circle cx="7.5" cy="9" r="1.3" /><path d="M17 13l-4-4-6 7" /></>,
  contract: <><path d="M5 2.5h7l3 3v12H5z" /><path d="M8 9h4M8 12h4" /></>,
  check: <path d="M5 10.5l3.5 3.5L15 6.5" />,
}

function Why({ run, openPiece }: { run: RunDetail; openPiece: (k: string) => void }) {
  const r = run.result
  const desc = r.evidence_store.evidences.find((e) => e.attributes.kind === 'description')?.claim.match(/« (.+) »/)?.[1]
  const declAt = r.evidence_store.evidences.find((e) => e.attributes.kind === 'declared_at')?.claim.match(/(\d{4}-\d{2}-\d{2})/)?.[1]
  const issues = issuesOf(run)
  const todo = [...new Set(issues.map((i) => i.todo))]
  const who = run.policyholder ?? 'L’assuré'
  const initials = who.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
  const how = run.channel ? (run.channel === "centre d'appels" ? 'au centre d’appels' : run.channel === 'agence' ? 'en agence' : `par ${run.channel}`) : ''

  const sources = (ids: string[], clauses: string[]) => {
    const out: { label: string; piece: string }[] = []
    for (const id of ids) {
      const m = SRC.find(([re]) => re.test(id))
      if (!m) continue
      const piece = m[2] || pieceForEvidence(run, id)
      if (!out.some((o) => o.label === m[1])) out.push({ label: m[1], piece })
    }
    for (const c of clauses) if (!out.some((o) => o.label === c)) out.push({ label: c, piece: 'contrat' })
    return out
  }
  const kindOf = (ids: string[], text: string) => /montant|DH/i.test(text) && ids.some((i) => /amount|deductible/.test(i)) ? 'money'
    : ids.some((i) => i.startsWith('ev-image')) ? 'photo' : ids.some((i) => i.startsWith('ev-policy') || i.startsWith('ev-contract')) ? 'contract' : 'check'
  const formula = (t: string) => t.match(/devis ([\d\s  ]+DH) - franchise ([\d\s  ]+DH) = ([\d\s  ]+DH)/)

  return (
    <div className="space-y-6">
      {desc && (
        <figure className="relative rounded-lg bg-paper px-5 pt-4 pb-3.5 shadow-[inset_0_0_0_1px_var(--color-line)]">
          <svg width="28" height="22" viewBox="0 0 28 22" aria-hidden="true" className="mb-1.5"><path d="M0 22V12C0 5 4 1 11 0l1 3.5C8 5 6.5 7.5 6.5 11H11v11zm16 0V12c0-7 4-11 11-12l1 3.5C24 5 22.5 7.5 22.5 11H27v11z" fill="#C9D2EC" /></svg>
          <blockquote className="text-[17px] leading-relaxed text-ink">{desc}</blockquote>
          <figcaption className="mt-3 flex items-center gap-2.5 text-[13px] text-muted">
            <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full bg-navy text-[11px] font-bold text-white">{initials}</span>
            <span><b className="text-ink-2">{who}</b>{how ? ` · ${how}` : ''}{declAt ? ` · ${dayFr(declAt)}` : ''}</span>
          </figcaption>
        </figure>
      )}

      <section>
        <h3 className="mb-2 text-[15px] font-bold text-navy">Ce que VeriClaim a établi</h3>
        <ol className="overflow-hidden rounded-lg shadow-[inset_0_0_0_1px_var(--color-line)]">
          {r.decision.statements.map((st, k) => {
            const f = formula(st.text)
            const kind = kindOf(st.evidence_ids, st.text)
            const text = fixText(st.text).replace(/\.?; L'image « ([^»]+) » montre/g, ' ; la photo $1 montre').replace(/ : L'image « [^»]+ » montre/, ' : la photo montre')
            return (
              <li key={k} className="flex gap-3.5 border-t border-line px-4 py-3.5 first:border-t-0">
                <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-selected text-navy">
                  <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{KIND_ICON[kind]}</svg>
                </span>
                <div className="min-w-0 flex-1">
                  {f ? (
                    <div className="num flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px]">
                      <span className="text-muted">Indemnité</span>
                      <span className="rounded bg-paper px-2 py-0.5 ring-1 ring-line">devis <b>{f[1].trim()}</b></span>
                      <span className="text-muted">−</span>
                      <span className="rounded bg-paper px-2 py-0.5 ring-1 ring-line">franchise <b>{f[2].trim()}</b></span>
                      <span className="text-muted">=</span>
                      <span className="rounded bg-navy px-2 py-0.5 font-bold text-white">{f[3].trim()}</span>
                    </div>
                  ) : <p className="text-[15px] leading-relaxed">{text}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[12px] text-muted">Sources</span>
                    {sources(st.evidence_ids, st.clause_ids).map((c) => (
                      <button key={c.label} type="button" onClick={() => openPiece(c.piece)} title={[...st.evidence_ids, ...st.clause_ids].join(' · ')}
                        className="press hov-o h-6 rounded-full bg-white px-2 text-[12px] text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line-strong)]">{c.label}</button>
                    ))}
                  </div>
                  <Tech>{[...st.evidence_ids, ...st.clause_ids].join(' · ')}</Tech>
                </div>
              </li>
            )
          })}
        </ol>
      </section>

      {todo.length > 0 && (
        <section>
          <h3 className="mb-2 text-[15px] font-bold text-navy">Ce qu’il reste à obtenir</h3>
          <ul className="space-y-2">{todo.map((t) => (
            <li key={t} className="flex items-center gap-3 text-[15px]">
              <span aria-hidden="true" className="h-4 w-4 flex-none rounded-[4px] shadow-[inset_0_0_0_1.5px_var(--color-warn-ring)]" />{t}
            </li>))}</ul>
        </section>
      )}
    </div>
  )
}

// ----------------------------------------------------------------------------- proof panel
function PieceMenu({ pieces, value, onChange }: { pieces: Piece[]; value: string; onChange: (k: string) => void }) {
  const cur = pieces.find((p) => p.key === value) ?? pieces[0]
  return (
    <Dropdown.Root>
      <Dropdown.Trigger className="press hov-o flex h-[34px] max-w-[200px] min-w-0 items-center gap-2 rounded-md bg-white pr-2.5 pl-3 text-sm font-bold text-navy shadow-[inset_0_0_0_1px_var(--color-line-strong)]">
        <span className="truncate">{cur.label}</span><ChevronDown size={16} strokeWidth={1.75} />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="start" sideOffset={6} className="z-50 w-72 rounded-md bg-white p-1.5 shadow-[0_0_0_1px_var(--color-line),0_12px_32px_rgba(7,35,88,0.12)]">
          <Dropdown.RadioGroup value={value} onValueChange={onChange}>
            {pieces.map((p) => (
              <Dropdown.RadioItem key={p.key} value={p.key} className="flex h-9 cursor-pointer items-center justify-between gap-3 rounded px-2.5 text-[15px] outline-none data-[highlighted]:bg-hover data-[state=checked]:bg-selected">
                <span className="truncate">{p.label}</span><span className={`text-[13px] ${p.kind === 'missing' ? 'text-miss' : 'text-muted'}`}>{p.note}</span>
              </Dropdown.RadioItem>
            ))}
          </Dropdown.RadioGroup>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  )
}

function PieceView({ run, piece, onRequest }: { run: RunDetail; piece: Piece; onRequest: () => void }) {
  const r = run.result
  const frame = 'rounded-md bg-white shadow-[inset_0_0_0_1px_var(--color-line)]'
  if (piece.kind === 'missing') {
    const photo = piece.key === 'miss:photo'
    return (
      <div className={`${frame} flex min-h-80 flex-col items-center justify-center gap-3 p-8 text-center`}>
        <svg width="32" height="32" viewBox="0 0 20 20" fill="none" stroke="var(--color-muted)" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><rect x="3" y="4.5" width="14" height="11" rx="1.5" strokeDasharray="2.5 2" /><circle cx="7.5" cy="8.5" r="1.25" /></svg>
        <p className="font-bold">{photo ? 'Aucune photo reçue' : 'Aucun devis reçu'}</p>
        <p className="max-w-80 text-sm text-muted">La clause C-03 demande {photo ? 'une photo exploitable des dommages' : 'un devis de réparation lisible'}.</p>
        <button type="button" onClick={onRequest} className="press hov-p mt-1 h-10 rounded-md bg-navy px-4 text-[15px] font-bold text-white">{photo ? 'Demander la photo' : 'Demander le devis'}</button>
      </div>
    )
  }
  if (piece.kind === 'decl') {
    const evs = r.evidence_store.evidences.filter((e) => e.source_type === 'form' && e.attributes.kind !== 'missing_evidence')
    return <article className={`${frame} p-8 text-[15px]`}><p className="mb-3 text-[13px] text-muted">Déclaration de sinistre · {run.claim_id}</p>
      <ul className="space-y-2">{evs.map((e) => <li key={e.evidence_id}>{fixText(e.claim)}<Tech>{e.evidence_id}</Tech></li>)}</ul></article>
  }
  if (piece.kind === 'contrat') {
    const pol = r.evidence_store.evidences.filter((e) => e.source_type === 'contract' && e.attributes.kind !== 'contract_clause')
    const cl = r.evidence_store.evidences.filter((e) => e.attributes.kind === 'contract_clause')
    return (
      <article className={`${frame} p-8 text-[15px]`}>
        <ul className="space-y-2">{pol.map((e) => <li key={e.evidence_id}>{fixText(e.claim)}<Tech>{e.evidence_id}</Tech></li>)}</ul>
        <h3 className="mt-5 mb-2 font-bold text-navy">Clauses examinées</h3>
        <Accordion.Root type="multiple" className="-mx-2">{cl.map((e) => { const id = e.claim.match(/C-\d+/)?.[0] ?? ''; return (
          <Accordion.Item key={e.evidence_id} value={e.evidence_id} className="border-t border-line first:border-t-0">
            <Accordion.Header><Accordion.Trigger className="group hov-row flex w-full items-center gap-3 rounded px-2 py-2.5 text-left font-bold"><span className="flex-1">{clauseLabel(id)}</span><Chevron /></Accordion.Trigger></Accordion.Header>
            <Accordion.Content className="fold"><p className="px-2 pb-3 text-sm text-ink-2" lang="en">{e.claim.replace(/^Clause C-\d+ \([^)]*\):\s*/, '')}</p></Accordion.Content>
          </Accordion.Item>) })}</Accordion.Root>
      </article>
    )
  }
  const a = run.dossier?.attachments.find((x) => x.name === piece.file)
  if (!a) return null
  const url = api.fileUrl(run.run_id, a.name)
  const evs = findingsFor(run, a.name)
  if (a.kind === 'image' || a.kind === 'scan') return <PhotoStage run={run} a={a} url={url} evs={evs} />
  const kb = a.size ? (a.size > 1e6 ? `${(a.size / 1e6).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(a.size / 1e3))} Ko`) : ''
  return (
    <figure className="card overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold">{a.name}</p>
          <p className="text-[13px] text-muted">{/devis/i.test(a.name) ? 'Devis' : 'Document'} · {a.name.split('.').pop()?.toUpperCase()}{kb ? ` · ${kb}` : ''}</p>
        </div>
        <a href={url} target="_blank" rel="noreferrer" className="press hov-o inline-flex h-8 items-center rounded-md bg-white px-3 text-[13px] font-bold text-navy shadow-[inset_0_0_0_1px_var(--color-line-strong)]">Ouvrir</a>
      </div>
      <div className="stage p-4">
        {a.media_type === 'application/pdf' ? <iframe title={a.name} src={`${url}#view=FitH&navpanes=0`} className="h-[calc(100vh-340px)] min-h-96 w-full rounded-md bg-white shadow-[0_0_0_1px_rgba(20,27,45,.06),0_8px_24px_-8px_rgba(7,35,88,.25)]" />
          : a.text ? <pre className="rounded-md bg-white p-5 font-sans text-sm leading-relaxed whitespace-pre-wrap shadow-[0_0_0_1px_rgba(20,27,45,.06)]">{a.text}</pre> : <p className="py-10 text-center text-muted">Aperçu indisponible.</p>}
      </div>
      {evs.length > 0 && (
        <Fold title="Ce que VeriClaim y a lu" meta={`${evs.length} information${evs.length > 1 ? 's' : ''}`} defaultOpen className="border-t border-line">
          <dl className="grid gap-x-5 gap-y-2.5 text-[15px] sm:grid-cols-[auto_minmax(0,1fr)]">{evs.map((e) => { const f = readFact(e); return (
            <div key={e.evidence_id} className="contents"><dt className="text-muted">{FACT_LABEL[e.attributes.kind ?? ''] ?? 'Information'}</dt>
              <dd className="min-w-0"><span className="num font-bold">{f.value}</span>{f.note && <span className="block text-[13px] text-muted">{f.note}</span>}<Tech>{e.evidence_id}</Tech></dd></div>) })}</dl>
        </Fold>
      )}
    </figure>
  )
}
