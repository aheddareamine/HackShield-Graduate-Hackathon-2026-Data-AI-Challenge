import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Chip } from '../../components/evidence'
import { Badge, Card } from '../../components/ui'
import { SOURCE_LABEL } from '../../lib/labels'
import type { RunDetail } from '../../types'

export default function EvidenceTab({ run }: { run: RunDetail }) {
  const [q, setQ] = useState('')
  const [src, setSrc] = useState<string>('all')
  const [citedOnly, setCitedOnly] = useState(false)
  const store = run.result.evidence_store
  const cited = new Set(run.result.decision.citations)
  const sources = ['all', ...new Set(store.evidences.map((e) => e.source_type))]
  const rows = useMemo(() => store.evidences.filter((e) =>
    (src === 'all' || e.source_type === src) && (!citedOnly || cited.has(e.evidence_id)) &&
    (!q || `${e.evidence_id} ${e.claim}`.toLowerCase().includes(q.toLowerCase()))), [store, src, citedOnly, q])
  return (
    <div className="space-y-6">
      <Card pad={false} title={`${store.evidences.length} preuves dans l'EvidenceStore`}
        subtitle="la seule chose que l'arbitre voit ; cliquer un identifiant pour le détail"
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm ring-1 ring-line">
              <Search size={14} className="text-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrer" className="w-32 outline-none" />
            </label>
            <select value={src} onChange={(e) => setSrc(e.target.value)} className="rounded-lg px-2 py-1.5 text-sm ring-1 ring-line">
              {sources.map((s) => <option key={s} value={s}>{s === 'all' ? 'Toutes sources' : SOURCE_LABEL[s]}</option>)}
            </select>
            <label className="flex items-center gap-1.5 text-sm text-muted">
              <input type="checkbox" checked={citedOnly} onChange={(e) => setCitedOnly(e.target.checked)} /> citées
            </label>
          </div>}>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line bg-slate-50/70 text-left text-xs text-muted">
            <th className="px-5 py-2.5 font-medium">Identifiant</th><th className="px-3 py-2.5 font-medium">Source</th>
            <th className="px-3 py-2.5 font-medium">Constat</th><th className="px-5 py-2.5 text-right font-medium">Confiance</th>
          </tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((e) => (
              <tr key={e.evidence_id} className={`align-top ${cited.has(e.evidence_id) ? 'bg-violet-50/40' : ''}`}>
                <td className="px-5 py-2.5"><Chip id={e.evidence_id} /></td>
                <td className="px-3 py-2.5"><Badge t={e.source_type === 'contract' ? 'blue' : 'neutral'}>{SOURCE_LABEL[e.source_type]}</Badge></td>
                <td className="px-3 py-2.5 leading-relaxed">{e.claim}</td>
                <td className="px-5 py-2.5 text-right tabular">{Math.round(e.confidence * 100)} %</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-5 text-sm text-muted">Aucune preuve ne correspond au filtre.</p>}
      </Card>
      <Card title="Cohérence" subtitle={`statut : ${store.consistency.status}`}>
        {store.consistency.issues.length === 0 ? <p className="text-sm text-emerald-700">Aucune incohérence.</p> : (
          <ul className="space-y-1.5 text-sm">{store.consistency.issues.map((i, k) => <li key={k} className="leading-relaxed">{i}</li>)}</ul>
        )}
      </Card>
    </div>
  )
}
