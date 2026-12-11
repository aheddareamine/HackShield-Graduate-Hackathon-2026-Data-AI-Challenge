import * as Dropdown from '@radix-ui/react-dropdown-menu'
import * as Radio from '@radix-ui/react-radio-group'
import { ChevronDown, ChevronLeft, ChevronRight, PanelRightClose, PanelRightOpen } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { api } from '../api'
import { PhotoWithBoxes, detectionsOf, findingsFor } from '../components/viewer'
import {
  CLAUSE_FR, GROUP_LABEL, clauseLabel, deriveSteps, groupOf, pieceForEvidence, piecesOf, workQueue, type Group, type Piece, type Step,
} from '../lib/claims'
import { dayFr, dh, plural, receivedAgo } from '../lib/format'
import { DECISION_LABEL, GAP_INFO, INCIDENT_LABEL, SIGNAL_INFO } from '../lib/labels'
import { href, navigate, useHandler } from '../lib/router'
import { useData } from '../lib/useData'
import type { Decision, RunDetail, RunSummary } from '../types'
import {
  Failure, Gauge, IconSerious, IconTriangle, Loading, Pill, Primary, RiskMeter, Secondary, StatusBadge, Tech, useDemo,
} from '../ui/kit'

type Split = 'third' | 'half' | 'two' | 'closed'
const RATIO: Record<Split, [number, number]> = { third: [2, 1], half: [1, 1], two: [1, 2], closed: [1, 0] }
const narrow = () => window.innerWidth < 1100

const fixText = (t: string) => t
  .replace(/à l'côté/g, 'sur le côté').replace(/à : (avant|arrière)/g, "à l'$1").replace(/concerne : côté/g, 'concerne le côté')
  .replace(/\(s\)/g, 's').replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, y, m, d) => dayFr(`${y}-${m}-${d}`))

export default function Claim({ runId }: { runId: string }) {
  const run = useData(() => api.run(runId), [runId])
  const all = useData(() => api.runs())
  if (run.error) return <Failure message={run.error} retry={run.reload} />
  if (!run.data) return <Loading label="Ouverture du dossier…" />
  return <ClaimView run={run.data} all={all.data ?? []} reload={run.reload} />
}

function ClaimView({ run, all, reload }: { run: RunDetail; all: RunSummary[]; reload: () => void }) {
  const [demo] = useDemo()
  const [split, setSplit] = useState<Split>(() => (narrow() ? 'closed' : 'third'))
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

  const openPiece = (k: string) => { setPiece(k); if (split === 'closed') setSplit(narrow() ? 'half' : 'third') }
  const goStep = (k: string) => {
    setStep(k)
    if (k !== 'syn') { setSeen((s) => new Set(s).add(k)); const st = steps.find((x) => x.key === k); if (st && !narrow()) openPiece(st.piece) }
  }
  const [a, b] = RATIO[split]

  const ev = (kind: string) => r.evidence_store.evidences.find((e) => e.attributes.kind === kind)
  const vehicle = ev('vehicle')?.claim.replace(/^Véhicule déclaré : /, '').replace(' · immatriculation ', ' ').replace(/\.$/, '')
  const place = ev('location')?.claim.match(/« (.+) »/)?.[1]?.split(',').pop()?.trim()
  const incident = run.incident_type ? INCIDENT_LABEL[run.incident_type] ?? run.incident_type : 'Sinistre'

  return (
    <div className="relative flex flex-1">
      <section aria-label="Proposition et vérification" className="flex min-w-0 flex-col bg-canvas" style={{ flex: `${a} 1 0` }}>
        <div className="flex h-12 items-center gap-2 border-b border-line bg-white px-8 text-[13px] text-muted">
          <a href={href({ name: 'queue' })} className="text-muted">Dossiers</a><span aria-hidden="true">/</span>
          <span className="font-bold text-ink">{GROUP_LABEL[group]}</span>
          {pos >= 0 && <span className="num ml-auto">{pos + 1} sur {inGroup.length}</span>}
          {pos >= 0 && <>
            <NavBtn label="Dossier précédent" disabled={pos === 0} onClick={() => navigate({ name: 'run', runId: inGroup[pos - 1].run_id })}><ChevronLeft size={20} strokeWidth={1.75} /></NavBtn>
            <NavBtn label="Dossier suivant" disabled={pos === inGroup.length - 1} onClick={() => navigate({ name: 'run', runId: inGroup[pos + 1].run_id })}><ChevronRight size={20} strokeWidth={1.75} /></NavBtn>
          </>}
        </div>

        <div className="w-full max-w-[880px] px-8 pt-6 pb-12">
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

      {split !== 'closed' ? (
        <section aria-label="Pièce ouverte" className="flex min-w-0 flex-col border-l border-line bg-panel max-[1100px]:fixed max-[1100px]:inset-y-0 max-[1100px]:right-0 max-[1100px]:z-40 max-[1100px]:w-[min(560px,92vw)] max-[1100px]:shadow-[-12px_0_32px_rgba(7,35,88,0.18)]" style={{ flex: `${b} 1 0` }}>
          <div className="sticky top-16 flex min-h-12 items-center gap-1.5 border-b border-line bg-panel px-4 py-1.5">
            <PieceMenu pieces={pieces} value={piece} onChange={setPiece} />
            <NavBtn label="Pièce précédente" onClick={() => { const i = pieces.findIndex((p) => p.key === piece); setPiece(pieces[(i - 1 + pieces.length) % pieces.length].key) }}><ChevronLeft size={20} strokeWidth={1.75} /></NavBtn>
            <NavBtn label="Pièce suivante" onClick={() => { const i = pieces.findIndex((p) => p.key === piece); setPiece(pieces[(i + 1) % pieces.length].key) }}><ChevronRight size={20} strokeWidth={1.75} /></NavBtn>
            <span className="min-w-0 flex-1" />
            <div role="group" aria-label="Largeur de la pièce" className="flex overflow-hidden rounded-md shadow-[inset_0_0_0_1px_var(--color-line-strong)] max-[1100px]:hidden">
              {(['third', 'half', 'two'] as Split[]).map((k) => (
                <button key={k} type="button" aria-pressed={split === k} onClick={() => setSplit(k)}
                  className={`h-[30px] w-9 text-[13px] font-bold ${split === k ? 'bg-navy text-white' : 'bg-white text-muted hover:bg-hover'}`}>{({ third: '⅓', half: '½', two: '⅔' } as Record<string, string>)[k]}</button>
              ))}
            </div>
            <NavBtn label="Masquer la pièce" onClick={() => setSplit('closed')}><PanelRightClose size={20} strokeWidth={1.75} /></NavBtn>
          </div>
          <div className="flex-1 p-4"><PieceView run={run} piece={pieces.find((p) => p.key === piece) ?? pieces[0]} onRequest={() => setChoice('request_documents')} /></div>
        </section>
      ) : (
        <aside aria-label="Pièce masquée" className="flex w-14 flex-none flex-col items-center border-l border-line bg-panel pt-2">
          <NavBtn label="Afficher la pièce" onClick={() => setSplit(narrow() ? 'half' : 'third')}><PanelRightOpen size={20} strokeWidth={1.75} /></NavBtn>
        </aside>
      )}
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
  return (
    <div className="card mt-4 overflow-hidden">
      <div className="px-6 py-5" style={{ boxShadow: `inset 4px 0 0 ${edge}` }}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="text-[13px] text-muted">Proposition de VeriClaim</span>{tag}</div>
        <h1 className="mt-0.5 text-[34px] leading-tight font-bold text-navy">{DECISION_LABEL[d.decision]}{d.eligible_amount_eur != null && d.decision === 'covered' ? `, ${dh(d.eligible_amount_eur)}` : ''}</h1>
        <p className="mt-1.5 max-w-[660px] text-ink-2">{fixText(d.explanation)}</p>
        <Tech>route {d.route} · score {d.fraud_score.toFixed(2)} ({d.fraud_risk}) · confiance {d.confidence.toFixed(2)} · arbitre {d.arbiter} · {d.error_states.join(', ') || 'aucun état d’erreur'}</Tech>
      </div>
      <div className="grid border-t border-line bg-paper sm:grid-cols-3">
        <div className="px-5 py-4">
          <p className="text-[13px] text-muted">Indemnité proposée</p>
          <p className="mt-1 text-lg font-bold text-navy">{d.eligible_amount_eur != null ? dh(d.eligible_amount_eur) : 'Aucune pour l’instant'}</p>
          <p className="text-[13px] text-muted">franchise : {dh(d.deductible_eur)} · déclaré : {dh(run.declared_amount)}</p>
        </div>
        <div className="flex items-center gap-3 border-line px-5 py-4 sm:border-l">
          <Gauge value={d.confidence} label={`Fiabilité ${Math.round(d.confidence * 100)} %`} />
          <div><p className="text-[13px] text-muted">Fiabilité de l’analyse</p>
            <p className={`font-bold ${d.confidence >= 0.7 ? 'text-navy' : 'text-warn'}`}>{d.confidence >= 0.7 ? 'Suffisante' : 'Insuffisante'}</p>
            <p className="text-[13px] text-muted">seuil automatique 70&nbsp;%</p></div>
        </div>
        <div className="border-line px-5 py-4 sm:border-l">
          <RiskMeter risk={d.fraud_risk} score={d.fraud_score} />
          <p className="mt-1.5 text-[13px] text-muted">{d.fraud_risk === 'unknown' ? 'non évaluable sans toutes les pièces' : plural(d.fraud_signals.length, 'signal relevé', 'signaux relevés')}</p>
        </div>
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
      {list.map((i, k) => (
        <div key={k} className="flex gap-3 border-t border-line px-5 py-4" style={{ boxShadow: `inset 4px 0 0 ${i.kind === 'warn' ? '#C08A2E' : 'var(--color-miss)'}` }}>
          <span className={`mt-0.5 flex-none ${i.kind === 'warn' ? 'text-warn' : 'text-miss'}`}>{i.kind === 'warn' ? <IconTriangle /> : <IconSerious />}</span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><strong>{i.title}</strong><Pill tone={i.kind === 'warn' ? 'warn' : 'miss'}>{i.tag}</Pill></div>
            <p className="mt-1 text-ink-2">{i.detail}</p>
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
        </div>
      ))}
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
        <p className="mt-2 text-[13px] text-muted">La proposition de VeriClaim reste enregistrée à côté de cette décision.</p>
      </section>
    )
  }
  if (!needs) {
    return (
      <section className="card mt-4 px-5 py-4" aria-label="Traitement automatique">
        <h2 className="text-[17px] font-bold">Réglé automatiquement</h2>
        <p className="mt-1 text-ink-2">Toutes les pièces concordent et la fiabilité dépasse le seuil : aucune action n’est demandée.</p>
      </section>
    )
  }
  return (
    <section aria-labelledby="h-dec" className="card mt-4 overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#F0DDB0] bg-[#FFF9EC] px-5 py-3.5">
        <h2 id="h-dec" className="text-[17px] font-bold">Votre décision</h2><span className="text-[13px] text-muted">Personne n’a encore traité ce dossier</span>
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
        <p className="mt-2.5 text-[13px] text-muted">La proposition de VeriClaim reste enregistrée à côté de la vôtre.</p>
      </div>
    </section>
  )
}

// ----------------------------------------------------------------------------- review track
function Track({ steps, step, seen, goStep, run, openPiece }: { steps: Step[]; step: string; seen: Set<string>; goStep: (k: string) => void; run: RunDetail; openPiece: (k: string) => void }) {
  const all = [{ key: 'syn', n: 0, title: 'Pourquoi', status: null as null | Step['status'] }, ...steps]
  const i = all.findIndex((s) => s.key === step)
  const cur = steps.find((s) => s.key === step)
  return (
    <section aria-labelledby="h-track" className="card mt-4 p-5 [container-type:inline-size]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="h-track" className="text-xl font-bold text-navy">Parcours de vérification</h2>
        <span className="text-[13px] text-muted">Revu : {seen.size} sur 6</span>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1">
        {all.map((s) => {
          const on = s.key === step, was = seen.has(s.key)
          const ring = !on && s.status === 'warn' ? 'shadow-[inset_0_0_0_1.5px_var(--color-warn-ring)]' : !on && s.status === 'missing' ? 'shadow-[inset_0_0_0_1.5px_var(--color-miss)]' : ''
          return (
            <button key={s.key} type="button" onClick={() => goStep(s.key)} aria-current={on ? 'step' : undefined}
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
      <div className="mt-5 rounded-md p-5 shadow-[inset_0_0_0_1px_var(--color-line)]">
        {cur ? <StepDetail s={cur} openPiece={openPiece} /> : <Why run={run} />}
        <div className="mt-4 flex flex-wrap gap-2">
          <Secondary onClick={() => goStep(all[Math.max(0, i - 1)].key)} disabled={i === 0}>Étape précédente</Secondary>
          <Secondary onClick={() => goStep(all[Math.min(all.length - 1, i + 1)].key)} disabled={i === all.length - 1}>Étape suivante</Secondary>
        </div>
      </div>
    </section>
  )
}

function StepDetail({ s, openPiece }: { s: Step; openPiece: (k: string) => void }) {
  const col = { ok: 'text-ink', warn: 'text-warn-ink', missing: 'text-miss' } as const
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-baseline gap-x-4 gap-y-1"><h3 className="text-lg font-bold text-navy">{s.title}</h3><StatusBadge s={s.status} />
        <button type="button" onClick={() => openPiece(s.piece)} className="ml-auto text-sm font-bold text-navy underline underline-offset-4">Voir la pièce</button></div>
      <p className="mb-2 text-ink-2">{fixText(s.summary)}</p>
      <dl className="text-[15px]">
        {s.facts.map((f, k) => (
          <div key={k} className="grid grid-cols-[minmax(110px,150px)_minmax(0,1fr)] gap-4 border-t border-line py-2.5">
            <dt className="text-muted">{f.label}</dt><dd className={`min-w-0 ${col[f.tone]}`}>{fixText(f.value)}<Tech>{f.ids.join(' · ')}</Tech></dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function Why({ run }: { run: RunDetail }) {
  const r = run.result
  const desc = r.evidence_store.evidences.find((e) => e.attributes.kind === 'description')?.claim.match(/« (.+) »/)?.[1]
  const declAt = r.evidence_store.evidences.find((e) => e.attributes.kind === 'declared_at')?.claim.match(/(\d{4}-\d{2}-\d{2})/)?.[1]
  const issues = issuesOf(run)
  return (
    <div>
      {desc && (
        <figure className="mb-5 border-b border-line pb-4">
          <blockquote className="text-[17px] italic">« {desc} »</blockquote>
          <figcaption className="mt-1.5 text-sm text-muted">{run.policyholder ?? 'L’assuré'}{run.channel ? `, ${run.channel === "centre d'appels" ? 'au centre d’appels' : run.channel === 'agence' ? 'en agence' : `par ${run.channel}`}` : ''}{declAt ? `, le ${dayFr(declAt)}` : ''}</figcaption>
        </figure>
      )}
      <h3 className="mb-1 flex items-center gap-2 text-[15px] font-bold text-navy">Ce que VeriClaim a établi</h3>
      <ul className="mb-5 list-disc space-y-1.5 pl-6 text-[15px]">
        {r.decision.statements.map((s, k) => <li key={k}>{fixText(s.text)}<Tech>{[...s.evidence_ids, ...s.clause_ids].join(' · ')}</Tech></li>)}
      </ul>
      {issues.length > 0 && <>
        <h3 className="mb-1 text-[15px] font-bold text-navy">Ce qu’il reste à obtenir</h3>
        <ul className="list-disc space-y-1 pl-6 text-[15px]">{[...new Set(issues.map((i) => i.todo))].map((t) => <li key={t}>{t}</li>)}</ul>
      </>}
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
        <p className="max-w-80 text-sm text-muted">La clause C-03 demande {photo ? 'une photo exploitable des dommages' : 'un devis de réparation lisible'}. Aucune conclusion n’est tirée de son absence.</p>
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
        <ul className="space-y-3">{cl.map((e) => { const id = e.claim.match(/C-\d+/)?.[0] ?? ''; return (
          <li key={e.evidence_id}><b>{clauseLabel(id)}</b><span className="mt-0.5 block text-sm text-muted" lang="en">{e.claim.replace(/^Clause C-\d+ \([^)]*\):\s*/, '')}</span></li>) })}</ul>
        <p className="mt-4 text-[13px] text-muted">Texte des clauses : en anglais dans le contrat source.{Object.keys(CLAUSE_FR).length ? '' : ''}</p>
      </article>
    )
  }
  const a = run.dossier?.attachments.find((x) => x.name === piece.file)
  if (!a) return null
  const url = api.fileUrl(run.run_id, a.name)
  const evs = findingsFor(run, a.name)
  return (
    <figure className={`${frame} flex flex-col overflow-hidden`}>
      <div className="grid flex-1 place-items-center p-4">
        {a.kind === 'image' || a.kind === 'scan'
          ? <PhotoWithBoxes url={url} detections={detectionsOf(evs)} className="max-h-[calc(100vh-280px)] w-full max-w-[640px] rounded" />
          : a.media_type === 'application/pdf' ? <iframe title={a.name} src={url} className="h-[calc(100vh-260px)] min-h-96 w-full rounded" />
            : a.text ? <pre className="w-full whitespace-pre-wrap font-sans text-sm leading-relaxed">{a.text}</pre> : <p className="text-muted">Aperçu indisponible.</p>}
      </div>
      {evs.length > 0 && (
        <figcaption className="border-t border-line px-4 py-3 text-sm">
          <p className="mb-1 font-bold">Ce que VeriClaim y a lu</p>
          <ul className="space-y-1 text-ink-2">{evs.slice(0, 6).map((e) => <li key={e.evidence_id}>{fixText(e.claim)}<Tech>{e.evidence_id}</Tech></li>)}</ul>
        </figcaption>
      )}
    </figure>
  )
}
