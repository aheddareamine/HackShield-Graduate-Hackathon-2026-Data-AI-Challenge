import { FileText } from 'lucide-react'
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { SOURCE_LABEL } from '../lib/labels'
import type { Evidence, RunDetail } from '../types'
import { Badge, Drawer } from './ui'

type Ctx = { open: (id: string) => void; byId: Map<string, Evidence>; run: RunDetail }
const EvidenceCtx = createContext<Ctx | null>(null)
export const useEvidence = () => useContext(EvidenceCtx)!

const clauseEvidenceId = (id: string) => (id.startsWith('ev-') ? id : `ev-contract-${id.toLowerCase()}`)

export function EvidenceProvider({ run, children }: { run: RunDetail; children: ReactNode }) {
  const byId = useMemo(() => new Map(run.result.evidence_store.evidences.map((e) => [e.evidence_id, e])), [run])
  const [current, setCurrent] = useState<string | null>(null)
  const open = (id: string) => setCurrent(clauseEvidenceId(id))
  const ev = current ? byId.get(current) : undefined
  return (
    <EvidenceCtx.Provider value={{ open, byId, run }}>
      {children}
      <Drawer open={current !== null} onClose={() => setCurrent(null)}
        title={<span className="font-mono text-sm">{current}</span>}>
        {ev ? <EvidenceDetail ev={ev} cited={run.result.decision.citations.includes(ev.evidence_id)} /> :
          <p className="text-sm text-muted">Cette preuve n'existe pas dans l'EvidenceStore.</p>}
      </Drawer>
    </EvidenceCtx.Provider>
  )
}

function EvidenceDetail({ ev, cited }: { ev: Evidence; cited: boolean }) {
  const { run, open } = useEvidence()
  const support = (ev.attributes.supporting_evidence_ids as string[] | undefined) ?? []
  const file = ev.attributes.file as string | undefined
  const hasFile = !!file && run.dossier?.attachments.some((a) => a.name === file && a.size)
  const attrs = Object.fromEntries(Object.entries(ev.attributes).filter(([k]) => k !== 'supporting_evidence_ids'))
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1.5">
        <Badge t={ev.source_type === 'contract' ? 'blue' : 'neutral'}>{SOURCE_LABEL[ev.source_type]}</Badge>
        {ev.attributes.kind && <Badge>{ev.attributes.kind}</Badge>}
        {cited && <Badge t="violet">citée par la décision</Badge>}
      </div>
      <p className="text-[15px] leading-relaxed">{ev.claim}</p>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-xs text-muted">Confiance</dt><dd className="tabular font-medium">{Math.round(ev.confidence * 100)} %</dd></div>
        <div><dt className="text-xs text-muted">Source</dt><dd className="break-all font-mono text-xs">{ev.source_ref ?? '—'}</dd></div>
      </dl>
      {hasFile && (
        <a href={`/api/claims/${run.run_id}/files/${encodeURIComponent(file!)}`} target="_blank" rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline">
          <FileText size={15} /> Ouvrir la pièce « {file} »
        </a>
      )}
      {support.length > 0 && (
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted">Preuves qui appuient cette clause</div>
          <div className="flex flex-wrap gap-1">{support.map((s) => <Chip key={s} id={s} onClick={() => open(s)} />)}</div>
        </div>
      )}
      <div>
        <div className="mb-1.5 text-xs font-medium text-muted">Attributs structurés</div>
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-50 p-3 font-mono text-[11.5px] leading-relaxed">
          {JSON.stringify(attrs, null, 2)}
        </pre>
      </div>
    </div>
  )
}

export function Chip({ id, onClick }: { id: string; onClick?: () => void }) {
  const ctx = useContext(EvidenceCtx)
  const clause = !id.startsWith('ev-')
  return (
    <button onClick={onClick ?? (() => ctx?.open(id))} title="Voir la preuve"
      className={`max-w-full shrink-0 truncate whitespace-nowrap rounded-md px-1.5 py-0.5 font-mono text-[11px] ring-1 ring-inset transition hover:-translate-y-px ${
        clause ? 'bg-blue-50 text-blue-900 ring-blue-200 hover:bg-blue-100' : 'bg-slate-50 text-slate-700 ring-slate-200 hover:bg-slate-100'}`}>
      {id}
    </button>
  )
}
