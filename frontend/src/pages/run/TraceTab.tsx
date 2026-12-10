import { CheckCircle2, CircleSlash, Inbox, MessageSquare, TriangleAlert, UserRound, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card, dateFr } from '../../components/ui'
import { DocNotes } from '../../components/viewer'
import { DECISION_LABEL, ROUTE_LABEL, STATUS_LABEL, STEP_LABEL } from '../../lib/labels'
import type { Note, RunDetail } from '../../types'

const ICON = {
  ok: <CheckCircle2 size={16} className="text-ok" />, degraded: <TriangleAlert size={16} className="text-warn" />,
  failed: <XCircle size={16} className="text-redpen" />, skipped: <CircleSlash size={16} className="text-slate-400" />,
}
const STATUS = { ok: 'fait', degraded: 'fait, avec des réserves', failed: 'impossible', skipped: 'non nécessaire' }

export default function TraceTab({ run, onNote }: { run: RunDetail; onNote: (n: Note) => void }) {
  const events: { at: string; icon: ReactNode; text: ReactNode }[] = [
    { at: run.created_at, icon: <Inbox size={15} className="text-brand" />,
      text: <>Dossier reçu et analysé : <b>{ROUTE_LABEL[run.route].toLowerCase()}</b>, proposition « {DECISION_LABEL[run.decision].toLowerCase()} »</> },
    ...(run.reviews ?? []).map((r) => ({ at: r.at, icon: <UserRound size={15} className="text-warn" />,
      text: <><b>{r.reviewer}</b> : {STATUS_LABEL[r.action]?.toLowerCase()}, décision finale « {DECISION_LABEL[r.final_decision].toLowerCase()} »{r.comment && <> : « {r.comment} »</>}</> })),
    ...(run.notes ?? []).map((n) => ({ at: n.at, icon: <MessageSquare size={15} className="text-slate-500" />,
      text: <><b>{n.author}</b>{n.document ? <> (sur {n.document})</> : null} : {n.text}</> })),
  ].sort((a, b) => a.at.localeCompare(b.at))
  const steps = run.result.trace.filter((s) => s.step in STEP_LABEL && s.step !== 'schema_validation' && s.step !== 'specialists')

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <Card title="Historique du dossier">
          <ol className="relative space-y-4 border-l border-line pl-6">
            {events.map((e, i) => (
              <li key={i} className="relative">
                <span className="absolute -left-[33px] top-0 rounded-full bg-white p-0.5">{e.icon}</span>
                <div className="text-xs text-muted">{dateFr(e.at, true)}</div>
                <p className="text-sm leading-relaxed">{e.text}</p>
              </li>
            ))}
          </ol>
        </Card>
        <Card><DocNotes run={run} doc={null} notes={run.notes ?? []} onNote={onNote} /></Card>
      </div>
      <Card title="Contrôles effectués par VeriClaim">
        <ul className="space-y-2.5">
          {steps.map((s, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-0.5">{ICON[s.status]}</span>
              <div className="min-w-0">
                <div className="text-sm">{STEP_LABEL[s.step]}</div>
                <div className="text-xs text-muted">{STATUS[s.status]}</div>
              </div>
            </li>
          ))}
        </ul>
        {run.result.rejected_outputs.length > 0 && (
          <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
            {run.result.rejected_outputs.length} proposition(s) sans source suffisante ont été écartées et remplacées par une décision prudente.
          </p>
        )}
      </Card>
    </div>
  )
}
