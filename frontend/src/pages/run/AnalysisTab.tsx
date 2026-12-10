import { AlertTriangle, CheckCircle2, CircleSlash, Info, Minus, OctagonAlert, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { Chip, useEvidence } from '../../components/evidence'
import { Badge, Card, Empty, eur } from '../../components/ui'
import { GAP_INFO, SEVERITY_LABEL, SIGNAL_INFO, STEP_LABEL, regions } from '../../lib/labels'
import type { Evidence, RunDetail } from '../../types'

export default function AnalysisTab({ run }: { run: RunDetail }) {
  return (
    <div className="space-y-6">
      <Comparison run={run} />
      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <Problems run={run} />
        <Specialists run={run} />
      </div>
    </div>
  )
}

// ----------------------------------------------------------------------------- comparison matrix
type Cell = { text: ReactNode; sub?: ReactNode; ids: string[] } | null
const COLS = ['Déclaration écrite', 'Déclaration orale', 'Devis', 'Photos', 'Contrat'] as const

function Comparison({ run }: { run: RunDetail }) {
  const { byId } = useEvidence()
  const evs = run.result.evidence_store.evidences
  const kind = (k: string) => evs.filter((e) => e.attributes.kind === k)
  const first = (k: string, pred: (e: Evidence) => boolean = () => true) => kind(k).find(pred)
  const isEstimate = (e: Evidence) => e.attributes.doc_type === 'repair_estimate'
  const cell = (e: Evidence | undefined, text: ReactNode): Cell => (e ? { text, ids: [e.evidence_id] } : null)

  const inc = first('incident_date'), trDate = first('transcript_date'), docDate = first('document_date', isEstimate)
  const period = first('policy_period')
  const area = first('declared_area'), desc = first('description'), trZone = first('transcript_zone')
  const docZone = first('document_zone', isEstimate)
  const imgs = kind('damage_assessment')
  const est = first('estimated_amount'), req = first('requested_reimbursement'), amt = first('document_amount', isEstimate)
  const lines = first('document_lines', isEstimate), ded = first('policy_deductible')
  const veh = first('vehicle'), plate = first('document_plate')

  const declaredRegions = [...new Set([...(area?.attributes.regions ?? []), ...(desc?.attributes.regions ?? [])])]
    .filter((r) => r !== 'mechanical')
  const assessed = imgs.filter((i) => i.attributes.assessed)
  const photoCell: Cell = imgs.length === 0 ? null : assessed.length
    ? { text: assessed.map((i) => i.attributes.damage_visible
        ? `${regions(i.attributes.regions)} (${SEVERITY_LABEL[i.attributes.severity] ?? i.attributes.severity})`
        : 'aucun dommage').join(' ; '), ids: assessed.map((i) => i.evidence_id) }
    : { text: <span className="text-muted">non évaluées (photos réelles, pas de modèle de vision)</span>, ids: imgs.map((i) => i.evidence_id) }

  const rows: { label: string; cells: Cell[] }[] = [
    { label: 'Date du sinistre', cells: [
      cell(inc, inc?.attributes.incident_date), cell(trDate, trDate?.attributes.date),
      cell(docDate, docDate && <>devis du {docDate.attributes.date}</>), null,
      cell(period, period && <>valide du {period.attributes.effective_from} au {period.attributes.effective_to}</>)] },
    { label: 'Zone endommagée', cells: [
      (area || desc) ? { text: regions(declaredRegions), ids: [area, desc].filter(Boolean).map((e) => e!.evidence_id) } : null,
      cell(trZone, regions(trZone?.attributes.regions)),
      docZone ? { text: regions(docZone.attributes.regions), sub: docZone.attributes.zone_text, ids: [docZone.evidence_id] } : null,
      photoCell, null] },
    { label: 'Montant', cells: [
      est || req ? { text: est ? <>déclaré {eur(est.attributes.amount_eur)}</> : null, sub: req && <>remboursement demandé {eur(req.attributes.amount_eur)}</>,
        ids: [est, req].filter(Boolean).map((e) => e!.evidence_id) } : null,
      null,
      amt ? { text: <>{eur(amt.attributes.amount_eur)} TTC</>, sub: lines && <>somme des lignes {eur(lines.attributes.lines_sum_eur)}, total HT {eur(lines.attributes.total_ht_eur)}</>,
        ids: [amt, lines].filter(Boolean).map((e) => e!.evidence_id) } : null,
      null, cell(ded, ded && <>franchise {eur(ded.attributes.deductible_eur)}</>)] },
    { label: 'Véhicule', cells: [
      cell(veh, veh && [veh.attributes.model, veh.attributes.plate].filter(Boolean).join(', ')), null,
      cell(plate, plate?.attributes.plate), null, null] },
  ]

  // evidence id -> worst signal level it takes part in
  const level = new Map<string, 'material' | 'weak'>()
  for (const s of run.result.fraud_report?.signals ?? []) {
    for (const id of s.evidence_ids) if (s.material || !level.has(id)) level.set(id, s.material ? 'material' : 'weak')
  }
  const cellLevel = (c: Cell) => (c ? (c.ids.some((i) => level.get(i) === 'material') ? 'material' : c.ids.some((i) => level.get(i)) ? 'weak' : null) : null)

  const shown = rows.filter((r) => r.cells.some(Boolean))
  return (
    <Card title="Comparaison des sources" subtitle="Ce que dit chaque pièce. Souligné en rouge : les pièces se contredisent. Surligné : à vérifier." pad={false}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] table-fixed text-sm">
          <thead>
            <tr className="border-y border-line text-left text-xs font-semibold text-brand">
              <th className="w-32 px-5 py-2.5"></th>
              {COLS.map((c) => <th key={c} className="px-3 py-2.5 font-medium">{c}</th>)}
              <th className="w-36 px-4 py-2.5">Verdict</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((r) => {
              const lv = r.cells.map(cellLevel)
              const filled = r.cells.filter(Boolean).length
              const verdict = lv.includes('material') ? 'bad' : lv.includes('weak') ? 'warn' : filled >= 2 ? 'ok' : 'partial'
              return (
                <tr key={r.label} className="align-top">
                  <th className="px-5 py-3 text-left font-medium">{r.label}</th>
                  {r.cells.map((c, i) => (
                    <td key={i} className="px-3 py-3">
                      {c ? (
                        <div>
                          <div className="leading-snug">
                            <span className={lv[i] === 'material' ? 'mark-red' : lv[i] === 'weak' ? 'mark-yellow' : ''}>{c.text ?? '—'}</span>
                          </div>
                          {c.sub && <div className="mt-0.5 text-xs leading-snug text-muted">{c.sub}</div>}
                          <div className="mt-1 flex flex-wrap gap-1">{c.ids.filter((id) => byId.has(id)).slice(0, 2).map((id) => <Chip key={id} id={id} />)}</div>
                        </div>
                      ) : <Minus size={14} className="mt-1.5 text-slate-300" />}
                    </td>
                  ))}
                  <td className="whitespace-nowrap px-4 py-3">
                    {verdict === 'bad' && <span className="flex items-center gap-1 text-sm font-semibold text-redpen"><XCircle size={14} /> Contradiction</span>}
                    {verdict === 'warn' && <span className="flex items-center gap-1 text-sm font-medium text-amber-700"><AlertTriangle size={14} /> À vérifier</span>}
                    {verdict === 'ok' && <span className="flex items-center gap-1 text-sm text-emerald-700"><CheckCircle2 size={14} /> Concordant</span>}
                    {verdict === 'partial' && <span className="text-sm text-muted">Une seule source</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

// ----------------------------------------------------------------------------- problems
type Problem = { level: 'critical' | 'warn' | 'gap' | 'info'; title: string; text: string; action: string; ids: string[] }
const LEVEL = {
  critical: { label: 'Contradiction majeure', bar: 'bg-redpen', tone: 'red' as const, icon: <OctagonAlert size={16} className="text-redpen" /> },
  warn: { label: 'À vérifier', bar: 'bg-marker', tone: 'amber' as const, icon: <AlertTriangle size={16} className="text-amber-600" /> },
  gap: { label: 'Pièce', bar: 'bg-amber-400', tone: 'amber' as const, icon: <CircleSlash size={16} className="text-amber-600" /> },
  info: { label: 'Information', bar: 'bg-slate-300', tone: 'neutral' as const, icon: <Info size={16} className="text-slate-500" /> },
}

function Problems({ run }: { run: RunDetail }) {
  const evs = run.result.evidence_store.evidences
  const list: Problem[] = []
  for (const s of [...(run.result.fraud_report?.signals ?? [])].sort((a, b) => Number(b.material) - Number(a.material))) {
    const info = SIGNAL_INFO[s.name] ?? { title: s.name, action: 'Examiner les pièces citées.' }
    list.push({ level: s.material ? 'critical' : 'warn', title: info.title, text: s.description, action: info.action, ids: s.evidence_ids })
  }
  for (const e of evs) {
    const k = e.attributes.kind ?? ''
    if (k in GAP_INFO) {
      const info = GAP_INFO[k]
      list.push({ level: k === 'scanned_document' ? 'info' : 'gap', title: info.title, text: e.claim, action: info.action, ids: [e.evidence_id] })
    }
  }
  for (const i of run.result.evidence_store.consistency.issues) {
    if (i.includes('remboursement demandé')) {
      const m = i.match(/^\[\w+\]\s*(.*?)\s*\[([^\]]+)\]$/)
      list.push({ level: 'info', title: 'Franchise non déduite de la demande', text: m?.[1] ?? i,
        action: 'Recalculer : montant du devis moins la franchise.', ids: m?.[2].split(', ') ?? [] })
    }
  }
  const counts = { critical: 0, warn: 0, gap: 0, info: 0 }
  list.forEach((p) => counts[p.level]++)

  return (
    <Card title="Problèmes détectés" pad={false}
      subtitle={list.length ? `${counts.critical} contradiction(s) majeure(s), ${counts.warn} point(s) à vérifier, ${counts.gap} pièce(s) manquante(s), ${counts.info} remarque(s)`
        : undefined}>
      {list.length === 0 ? (
        <div className="flex items-center gap-2 p-5 text-sm text-emerald-700"><CheckCircle2 size={16} /> Aucun problème : les pièces concordent.</div>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((p, k) => (
            <li key={k} className="relative flex gap-3 py-3.5 pl-6 pr-5">
              <span className={`absolute left-0 top-3 bottom-3 w-1 rounded-r ${LEVEL[p.level].bar}`} />
              <span className="mt-0.5">{LEVEL[p.level].icon}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{p.title}</span>
                  <Badge t={LEVEL[p.level].tone}>{LEVEL[p.level].label}</Badge>
                </div>
                <p className="mt-0.5 text-sm text-slate-600">{p.text}</p>
                <p className="mt-1 text-sm"><span className="font-semibold text-brand">À faire :</span> {p.action}</p>
                <div className="mt-1.5 flex flex-wrap gap-1">{p.ids.map((id) => <Chip key={id} id={id} />)}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.some((p) => p.level === 'critical') && (
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          Une contradiction n'est pas une preuve de fraude : elle impose un examen humain (clause C-04).
        </p>
      )}
    </Card>
  )
}

// ----------------------------------------------------------------------------- specialists
const AGENTS = ['form_agent', 'policy_agent', 'image_agent', 'pdf_agent', 'transcript_agent', 'completeness_check']

function Specialists({ run }: { run: RunDetail }) {
  const { byId } = useEvidence()
  const steps = run.result.trace.filter((t) => AGENTS.includes(t.step))
  return (
    <Card title="Agents spécialistes" subtitle="exécutés en parallèle ; chacun écrit ses conclusions dans l'EvidenceStore">
      {steps.length === 0 ? <Empty>La déclaration est inexploitable : aucun agent n'a été lancé.</Empty> : (
        <ul className="space-y-4">
          {steps.map((t) => {
            const ids: string[] = t.data.evidence_ids ?? []
            return (
              <li key={t.step}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    {t.status === 'ok' ? <CheckCircle2 size={15} className="text-emerald-600" />
                      : t.status === 'degraded' ? <AlertTriangle size={15} className="text-amber-600" />
                      : <XCircle size={15} className="text-redpen" />}
                    {STEP_LABEL[t.step] ?? t.step}
                  </span>
                  <span className="text-xs tabular text-muted">{ids.length} preuve(s), {t.duration_ms.toFixed(1)} ms</span>
                </div>
                {ids.length > 0 && (
                  <ul className="mt-1.5 space-y-1 pl-6">
                    {ids.slice(0, 3).map((id) => (
                      <li key={id} className="text-xs leading-relaxed text-slate-600">
                        {byId.get(id)?.claim ?? id}
                      </li>
                    ))}
                    {ids.length > 3 && <li className="text-xs text-muted">+ {ids.length - 3} autre(s)</li>}
                  </ul>
                )}
                {t.errors.map((e, k) => <p key={k} className="mt-1 pl-6 text-xs text-redpen">{e}</p>)}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
