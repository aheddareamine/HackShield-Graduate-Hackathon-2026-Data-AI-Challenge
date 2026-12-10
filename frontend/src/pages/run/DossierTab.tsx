import { FileText, MessageSquare, Maximize2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { api } from '../../api'
import { useEvidence } from '../../components/evidence'
import { Badge, Card, Empty, dateFr, dh } from '../../components/ui'
import { KIND_ICON, PhotoWithBoxes, detectionsOf, findingsFor } from '../../components/viewer'
import { INCIDENT_LABEL, KIND_LABEL } from '../../lib/labels'
import type { DossierAttachment, RunDetail } from '../../types'

export default function DossierTab({ run, onOpen }: { run: RunDetail; onOpen: (name: string) => void }) {
  const form = run.dossier?.form
  const atts = run.dossier?.attachments ?? []
  const { byId } = useEvidence()
  const policy = ['ev-policy-period', 'ev-policy-coverage', 'ev-policy-deductible'].map((id) => byId.get(id)).filter(Boolean)

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[360px_1fr]">
      <div className="space-y-6">
        <Card title="Déclaration de l'assuré">
          {form ? <FormFields form={form} /> : <Empty>La déclaration est absente ou illisible.</Empty>}
        </Card>
        <Card title="Contrat">
          {policy.length ? (
            <ul className="space-y-2 text-sm leading-relaxed">{policy.map((e) => <li key={e!.evidence_id}>{e!.claim}</li>)}</ul>
          ) : <Empty>Aucun contrat trouvé.</Empty>}
        </Card>
      </div>
      <div>
        <h3 className="mb-3 text-[15px] font-semibold">Pièces jointes ({atts.length})</h3>
        {atts.length === 0 ? <Card><Empty>Aucune pièce jointe.</Empty></Card> : (
          <div className="grid items-start gap-4 xl:grid-cols-2">
            {atts.map((a) => <AttachmentCard key={a.name} run={run} a={a} onOpen={() => onOpen(a.name)} />)}
          </div>
        )}
      </div>
    </div>
  )
}

function FormFields({ form }: { form: Record<string, any> }) {
  const inc = form.incident ?? {}
  const meta = form.meta ?? {}
  const amount = inc.estimated_amount_eur ?? form.estimated_amount_eur
  const rows: [string, ReactNode][] = [
    ['Assuré', meta.policyholder],
    ['Date du sinistre', inc.date && dateFr(inc.date)],
    ['Type', INCIDENT_LABEL[inc.type] ?? inc.type],
    ['Lieu', inc.location],
    ['Récit', inc.description && <span className="italic">« {inc.description} »</span>],
    ['Zone endommagée', inc.damaged_area],
    ['Montant déclaré', amount ? dh(amount) : null],
    ['Remboursement demandé', inc.requested_reimbursement_eur ? dh(inc.requested_reimbursement_eur) : null],
    ['Véhicule', [form.vehicle?.model, form.vehicle?.plate].filter(Boolean).join(', ')],
    ['Garage', meta.garage],
    ['Contrat', form.policy_id ?? form.policy?.policy_id],
    ['Déclaré le', form.declared_at && dateFr(form.declared_at)],
  ]
  return (
    <dl className="divide-y divide-line text-sm">
      {rows.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => (
        <div key={k} className="grid grid-cols-[120px_1fr] gap-2 py-2 first:pt-0">
          <dt className="text-muted">{k}</dt><dd className="leading-relaxed">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function AttachmentCard({ run, a, onOpen }: { run: RunDetail; a: DossierAttachment; onOpen: () => void }) {
  const url = api.fileUrl(run.run_id, a.name)
  const evs = findingsFor(run, a.name)
  const det = detectionsOf(evs)
  const unusable = evs.some((e) => ['unreadable_file', 'extraction_failed'].includes(e.attributes.kind ?? ''))
  const problem = a.kind === 'missing' || a.kind === 'unsupported' || unusable
  const isPic = (a.kind === 'image' || a.kind === 'scan') && a.size && !unusable
  const nNotes = (run.notes ?? []).filter((n) => n.document === a.name).length
  return (
    <div className={`flex flex-col overflow-hidden rounded-2xl border bg-white shadow-[0_1px_2px_rgba(13,43,78,0.05)] ${problem ? 'border-red-200' : 'border-line'}`}>
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <span className="text-muted">{KIND_ICON[a.kind] ?? <FileText size={15} />}</span>
          <span className="truncate">{a.name}</span>
        </span>
        <span className="flex items-center gap-1.5">
          {nNotes > 0 && <span className="inline-flex items-center gap-0.5 text-xs text-muted"><MessageSquare size={12} />{nNotes}</span>}
          <Badge t={problem ? 'red' : a.kind === 'scan' ? 'amber' : 'neutral'}>{KIND_LABEL[a.kind] ?? a.kind}</Badge>
        </span>
      </header>
      {isPic ? (
        <button onClick={onOpen} className="group relative block bg-slate-50">
          <PhotoWithBoxes url={url} detections={det} className="max-h-60 w-full" />
          <span className="absolute right-2 bottom-2 hidden rounded-lg bg-navy/80 p-1.5 text-white group-hover:block"><Maximize2 size={14} /></span>
        </button>
      ) : a.text ? (
        <button onClick={onOpen} className="mx-4 mt-3 text-left">
          {a.kind === 'transcript'
            ? <blockquote className="border-l-2 border-violet-300 pl-3 text-sm italic leading-relaxed text-slate-700">« {a.text} »</blockquote>
            : <pre className="max-h-44 overflow-hidden whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-[11.5px] leading-relaxed text-slate-700">{a.text}</pre>}
        </button>
      ) : null}
      {(a.text_error || (a.note && evs.length === 0)) && <p className={`mx-4 mt-3 text-xs ${problem ? 'text-redpen' : 'text-muted'}`}>{a.text_error ?? a.note}</p>}
      <div className="mt-auto px-4 py-3">
        {evs.length > 0 ? (
          <ul className="space-y-1.5">
            {evs.slice(0, 3).map((e) => <li key={e.evidence_id} className="text-xs leading-relaxed text-slate-600">{e.claim}</li>)}
            {evs.length > 3 && <li className="text-xs text-muted">+ {evs.length - 3} autre(s) dans la visionneuse</li>}
          </ul>
        ) : <p className="text-xs text-muted">{a.kind === 'missing' ? 'Fichier absent du dossier.' : 'Aucune information lue automatiquement : à vérifier à l’écran.'}</p>}
        {a.size ? <button onClick={onOpen} className="mt-2 text-sm font-medium text-brand hover:underline">Ouvrir dans la visionneuse</button> : null}
      </div>
    </div>
  )
}
