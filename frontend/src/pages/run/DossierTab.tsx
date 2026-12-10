import { AlertTriangle, ExternalLink, FileQuestion, FileText, Image as ImageIcon, Mic, ScanLine } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { api } from '../../api'
import { Chip, useEvidence } from '../../components/evidence'
import { Badge, Card, Empty, Modal, eur } from '../../components/ui'
import { INCIDENT_LABEL, KIND_LABEL } from '../../lib/labels'
import type { DossierAttachment, RunDetail } from '../../types'

export default function DossierTab({ run }: { run: RunDetail }) {
  const form = run.dossier?.form
  const atts = run.dossier?.attachments ?? []
  const { byId } = useEvidence()
  const policy = ['ev-policy-period', 'ev-policy-coverage', 'ev-policy-deductible'].map((id) => byId.get(id)).filter(Boolean)

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <div className="space-y-6">
        <Card title="Déclaration" subtitle="ce que l'assuré a saisi (claim.json)">
          {form ? <FormFields form={form} /> : <Empty>La déclaration est absente ou illisible.</Empty>}
        </Card>
        <Card title="Contrat" subtitle="police retrouvée pour ce dossier">
          {policy.length ? (
            <ul className="space-y-3 text-sm">
              {policy.map((e) => <li key={e!.evidence_id}>
                <p className="leading-relaxed">{e!.claim}</p><Chip id={e!.evidence_id} /></li>)}
            </ul>
          ) : <Empty>Aucun contrat trouvé.</Empty>}
        </Card>
      </div>
      <div>
        <div className="mb-3 flex items-baseline justify-between">
          <h3 className="text-[15px] font-semibold">Pièces jointes ({atts.length})</h3>
          <span className="text-xs text-muted">sous chaque pièce : ce que la chaîne en a extrait</span>
        </div>
        {atts.length === 0 ? <Card><Empty>Aucune pièce jointe.</Empty></Card> : (
          <div className="grid items-start gap-4 xl:grid-cols-2">
            {atts.map((a) => <AttachmentCard key={a.name} runId={run.run_id} a={a} />)}
          </div>
        )}
      </div>
    </div>
  )
}

function FormFields({ form }: { form: Record<string, any> }) {
  const inc = form.incident ?? {}
  const rows: [string, ReactNode][] = [
    ['Dossier', <span className="font-mono text-xs">{form.claim_id}</span>],
    ['Date du sinistre', inc.date],
    ['Type', INCIDENT_LABEL[inc.type] ?? inc.type],
    ['Lieu', inc.location],
    ['Description', inc.description && <span className="italic">« {inc.description} »</span>],
    ['Zone endommagée', inc.damaged_area],
    ['Montant déclaré', inc.estimated_amount_eur ?? form.estimated_amount_eur ? eur(inc.estimated_amount_eur ?? form.estimated_amount_eur) : null],
    ['Remboursement demandé', inc.requested_reimbursement_eur ? eur(inc.requested_reimbursement_eur) : null],
    ['Véhicule', [form.vehicle?.model, form.vehicle?.plate].filter(Boolean).join(', ')],
    ['Contrat', form.policy_id ?? form.policy?.policy_id],
    ['Déclaré le', form.declared_at?.slice(0, 10)],
  ]
  return (
    <dl className="space-y-2.5 text-sm">
      {rows.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => (
        <div key={k} className="grid grid-cols-[130px_1fr] gap-2">
          <dt className="text-muted">{k}</dt><dd className="leading-relaxed">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

const ICON: Record<string, ReactNode> = {
  image: <ImageIcon size={16} />, document: <FileText size={16} />, transcript: <Mic size={16} />,
  scan: <ScanLine size={16} />, missing: <FileQuestion size={16} />, unsupported: <AlertTriangle size={16} />,
}

function AttachmentCard({ runId, a }: { runId: string; a: DossierAttachment }) {
  const { run } = useEvidence()
  const [zoom, setZoom] = useState(false)
  const url = api.fileUrl(runId, a.name)
  // the transcript text is already quoted above the list, so its evidence item is not repeated
  const evs = run.result.evidence_store.evidences.filter((e) => e.attributes.file === a.name && e.attributes.kind !== 'transcript_text')
  const unusable = evs.some((e) => ['unreadable_file', 'extraction_failed'].includes(e.attributes.kind ?? ''))
  const problem = a.kind === 'missing' || a.kind === 'unsupported' || unusable
  const isImage = (a.kind === 'image' || a.kind === 'scan') && a.size && !unusable
  return (
    <div className={`flex flex-col overflow-hidden rounded-lg border bg-white ${problem ? 'border-red-200' : 'border-line'}`}>
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <span className="text-muted">{ICON[a.kind] ?? <FileText size={16} />}</span>
          <span className="truncate">{a.name}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <Badge t={problem ? 'red' : a.kind === 'scan' ? 'amber' : 'neutral'}>{KIND_LABEL[a.kind] ?? a.kind}</Badge>
          {a.size && <a href={url} target="_blank" rel="noreferrer" className="text-muted hover:text-brand" title="Ouvrir"><ExternalLink size={14} /></a>}
        </span>
      </header>

      {isImage && (
        <button onClick={() => setZoom(true)} className="group relative block h-48 overflow-hidden bg-slate-50">
          <img src={url} alt={a.name} className="h-full w-full object-contain transition group-hover:scale-[1.02]" />
        </button>
      )}
      {(a.kind === 'document' || a.kind === 'transcript') && a.text && (
        a.kind === 'transcript'
          ? <blockquote className="mx-4 mt-3 border-l-2 border-violet-300 pl-3 text-sm italic leading-relaxed text-slate-700">« {a.text} »</blockquote>
          : <pre className="mx-4 mt-3 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700">{a.text}</pre>
      )}
      {(a.note || a.text_error) && (
        <p className={`mx-4 mt-3 text-xs ${problem ? 'text-redpen' : 'text-muted'}`}>{a.text_error ?? a.note}</p>
      )}

      <div className="mt-auto px-4 py-3">
        {evs.length > 0 ? (
          <ul className="space-y-2.5">
            {evs.slice(0, 6).map((e) => (
              <li key={e.evidence_id} className="text-xs">
                <p className="leading-relaxed text-slate-600">{e.claim}</p>
                <Chip id={e.evidence_id} />
              </li>
            ))}
            {evs.length > 6 && <li className="text-xs text-muted">+ {evs.length - 6} autre(s) dans l'onglet Preuves</li>}
          </ul>
        ) : <p className="text-xs text-muted">{a.kind === 'missing' ? 'Fichier absent du dossier.' : 'Aucune information extraite.'}</p>}
      </div>

      <Modal open={zoom} onClose={() => setZoom(false)} title={a.name} wide>
        <img src={url} alt={a.name} className="mx-auto max-h-[75vh] object-contain" />
      </Modal>
    </div>
  )
}
