import { BookOpen, Camera, FileText, Mic, ScanLine, ScrollText, UserRound } from 'lucide-react'
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Evidence, RunDetail } from '../types'
import { Badge, Drawer } from './ui'
import { PhotoWithBoxes } from './viewer'

type Ctx = { open: (id: string) => void; openDoc: (name: string) => void; byId: Map<string, Evidence>; run: RunDetail }
const EvidenceCtx = createContext<Ctx | null>(null)
export const useEvidence = () => useContext(EvidenceCtx)!

const clauseEvidenceId = (id: string) => (id.startsWith('ev-') ? id : `ev-contract-${id.toLowerCase()}`)

/** What a person calls the source of a finding: the document name, "Déclaration", "Clause C-01"... */
export function sourceName(ev: Evidence | undefined, id: string): string {
  if (!id.startsWith('ev-')) return `Clause ${id}`
  if (!ev) return 'Source'
  if (ev.source_type === 'contract') return ev.attributes.clause_id ? `Clause ${ev.attributes.clause_id}` : 'Contrat'
  if (ev.attributes.file) return ev.attributes.file
  if (ev.evidence_id.startsWith('ev-policy')) return 'Contrat'
  if (ev.source_type === 'form') return 'Déclaration'
  return 'Analyse'
}

const ICON: Record<string, ReactNode> = {
  form: <UserRound size={12} />, image: <Camera size={12} />, pdf: <FileText size={12} />,
  audio: <Mic size={12} />, contract: <BookOpen size={12} />, scan: <ScanLine size={12} />,
}

export function EvidenceProvider({ run, children, onOpenDoc }: { run: RunDetail; children: ReactNode; onOpenDoc?: (name: string) => void }) {
  const byId = useMemo(() => new Map(run.result.evidence_store.evidences.map((e) => [e.evidence_id, e])), [run])
  const [current, setCurrent] = useState<string | null>(null)
  const open = (id: string) => setCurrent(clauseEvidenceId(id))
  const openDoc = (name: string) => { setCurrent(null); onOpenDoc?.(name) }
  const ev = current ? byId.get(current) : undefined
  return (
    <EvidenceCtx.Provider value={{ open, openDoc, byId, run }}>
      {children}
      <Drawer open={current !== null} onClose={() => setCurrent(null)} title={ev ? sourceName(ev, ev.evidence_id) : 'Source'}>
        {ev ? <SourceDetail ev={ev} /> : <p className="text-sm text-muted">Source introuvable dans ce dossier.</p>}
      </Drawer>
    </EvidenceCtx.Provider>
  )
}

function SourceDetail({ ev }: { ev: Evidence }) {
  const { run, openDoc, byId, open } = useEvidence()
  const file = ev.attributes.file as string | undefined
  const att = file ? run.dossier?.attachments.find((a) => a.name === file && a.size) : undefined
  const url = att ? `/api/claims/${run.run_id}/files/${encodeURIComponent(att.name)}` : null
  const support = ((ev.attributes.supporting_evidence_ids as string[] | undefined) ?? []).filter((s) => byId.has(s))
  const isContract = ev.source_type === 'contract'
  return (
    <div className="space-y-5">
      <p className="text-[15px] leading-relaxed">{ev.claim}</p>
      {isContract && ev.attributes.text && (
        <blockquote className="rounded-xl border border-line bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-700">
          <ScrollText size={14} className="mb-1 text-brand" />{ev.attributes.text}
        </blockquote>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">Fiabilité de la lecture</span>
        <Badge t={ev.confidence >= 0.8 ? 'green' : ev.confidence >= 0.6 ? 'amber' : 'red'}>{Math.round(ev.confidence * 100)} %</Badge>
      </div>
      {url && att && (
        <div className="space-y-2">
          {att.kind === 'image' || att.kind === 'scan'
            ? <PhotoWithBoxes url={url} detections={att.kind === 'image' ? ev.attributes.detections : undefined} className="max-h-72 rounded-xl border border-line" />
            : att.text ? <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">{att.text}</pre> : null}
          <button onClick={() => openDoc(att.name)} className="text-sm font-medium text-brand hover:underline">Ouvrir dans la visionneuse</button>
        </div>
      )}
      {support.length > 0 && (
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted">Pièces qui remplissent les conditions de cette clause</div>
          <div className="flex flex-wrap gap-1.5">{support.map((s) => <Chip key={s} id={s} onClick={() => open(s)} />)}</div>
        </div>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-line pt-3 text-xs text-muted">
        <dt>Référence de preuve</dt><dd><code className="rounded bg-slate-100 px-1.5 py-0.5 text-ink">{ev.evidence_id}</code></dd>
        <dt>Emplacement</dt><dd className="break-all">{ev.source_ref}</dd>
      </dl>
    </div>
  )
}

/** A link to the source of a statement, named after the document. */
export function Chip({ id, onClick }: { id: string; onClick?: () => void }) {
  const ctx = useContext(EvidenceCtx)
  const ev = ctx?.byId.get(clauseEvidenceId(id))
  const clause = !id.startsWith('ev-') || ev?.source_type === 'contract'
  return (
    <button onClick={onClick ?? (() => ctx?.open(id))} title="Voir la source"
      className={`inline-flex max-w-full shrink-0 items-center gap-1 truncate whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] ring-1 ring-inset transition ${
        clause ? 'bg-brand-soft text-brand ring-blue-200 hover:bg-blue-100' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'}`}>
      {ICON[clause ? 'contract' : ev?.attributes.kind === 'scanned_document' ? 'scan' : ev?.attributes.file && /\.(png|jpe?g|webp)$/i.test(ev.attributes.file) ? 'image' : ev?.source_type ?? 'form']}
      <span className="truncate">{sourceName(ev, id)}</span>
    </button>
  )
}

/** Unique source links for a list of ids (several findings often come from the same document). */
export function Sources({ ids, max = 4 }: { ids: string[]; max?: number }) {
  const ctx = useContext(EvidenceCtx)
  const seen = new Map<string, string>()
  for (const id of ids) {
    const name = sourceName(ctx?.byId.get(clauseEvidenceId(id)), id)
    if (!seen.has(name)) seen.set(name, id)
  }
  const list = [...seen.values()]
  if (!list.length) return null
  return (
    <div className="flex flex-wrap gap-1">
      {list.slice(0, max).map((id) => <Chip key={id} id={id} />)}
      {list.length > max && <span className="text-xs text-muted">+{list.length - max}</span>}
    </div>
  )
}
