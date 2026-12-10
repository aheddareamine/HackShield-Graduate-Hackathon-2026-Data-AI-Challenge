import { CheckCircle2, CircleSlash, TriangleAlert, XCircle } from 'lucide-react'
import { Card } from '../../components/ui'
import { STEP_LABEL } from '../../lib/labels'
import type { RunDetail } from '../../types'

const ICON = {
  ok: <CheckCircle2 size={16} className="text-emerald-600" />, degraded: <TriangleAlert size={16} className="text-amber-600" />,
  failed: <XCircle size={16} className="text-rose-600" />, skipped: <CircleSlash size={16} className="text-slate-400" />,
}

export default function TraceTab({ run }: { run: RunDetail }) {
  const t = run.result.trace
  const max = Math.max(1, ...t.map((s) => s.duration_ms))
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      <Card title="Étapes du traitement" subtitle={`${t.length} étapes · ${run.latency_ms.toFixed(0)} ms au total · 0 € (aucun appel à un modèle)`}>
        <ol className="relative space-y-4 border-l border-line pl-6">
          {t.map((s, i) => (
            <li key={i} className="relative">
              <span className="absolute -left-[33px] top-0 rounded-full bg-white p-0.5">{ICON[s.status]}</span>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">{STEP_LABEL[s.step] ?? s.step}</span>
                <span className="flex w-40 items-center gap-2">
                  <span className="h-1.5 flex-1 rounded-full bg-slate-100"><span className="block h-1.5 rounded-full bg-blue-300" style={{ width: `${s.duration_ms / max * 100}%` }} /></span>
                  <span className="w-14 text-right text-xs tabular text-muted">{s.duration_ms.toFixed(1)} ms</span>
                </span>
              </div>
              {s.detail && <p className="mt-0.5 text-xs text-muted">{s.detail}</p>}
              {s.errors.map((e, k) => <p key={k} className="mt-0.5 text-xs text-rose-700">{e}</p>)}
            </li>
          ))}
        </ol>
      </Card>
      <Card title="Sorties rejetées" subtitle="ce que les garde-fous ont refusé pendant ce traitement">
        {run.result.rejected_outputs.length === 0 ? <p className="text-sm text-muted">Aucune.</p> : (
          <ul className="space-y-3 text-sm">{run.result.rejected_outputs.map((r, i) => (
            <li key={i}><div className="font-medium">{r.component}</div>
              <ul className="mt-1 list-disc pl-5 text-xs text-rose-700">{r.reasons.map((x, k) => <li key={k}>{x}</li>)}</ul></li>
          ))}</ul>
        )}
      </Card>
    </div>
  )
}
