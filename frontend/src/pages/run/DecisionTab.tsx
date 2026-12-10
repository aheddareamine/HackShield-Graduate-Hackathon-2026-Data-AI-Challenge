import { Scale, ShieldCheck } from 'lucide-react'
import { Chip, useEvidence } from '../../components/evidence'
import { Badge, Card, Empty, ScoreBar } from '../../components/ui'
import { SIGNAL_INFO } from '../../lib/labels'
import type { RunDetail } from '../../types'

// "[material] plate_mismatch: text (poids=…, preuves=[…])" -> "Contradiction majeure — <titre> : text"
function readable(r: string) {
  const m = r.match(/^\[(material|minor|weak)\]\s*(\w+)\s*:\s*(.*?)\s*\(poids=.*$/)
  if (!m) return r.replace(/^score de fraude ([\d.]+) \/ cohérence « (\w+) »$/, 'Score de fraude $1, cohérence des pièces : $2')
  return <><b>{SIGNAL_INFO[m[2]]?.title ?? m[2]}</b>{m[1] === 'material' ? ' (contradiction majeure)' : ''} : {m[3]}</>
}

export default function DecisionTab({ run }: { run: RunDetail }) {
  const d = run.result.decision
  const fr = run.result.fraud_report
  const { byId } = useEvidence()
  const clauses = d.citations.filter((c) => !c.startsWith('ev-'))
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
      <div className="space-y-6">
        <Card title="Justification" subtitle="chaque phrase cite les preuves et les clauses qui la fondent ; cliquer pour les voir">
          {d.statements.length === 0 ? <Empty>Aucune justification.</Empty> : (
            <ol className="space-y-4">
              {d.statements.map((s, i) => (
                <li key={i} className="flex gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{i + 1}</span>
                  <div className="min-w-0">
                    <p className="leading-relaxed">{s.text}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {s.clause_ids.map((c) => <Chip key={c} id={c} />)}
                      {s.evidence_ids.map((e) => <Chip key={e} id={e} />)}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
        {d.review_reasons.length > 0 && (
          <Card title="Pourquoi un humain doit regarder ce dossier">
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed">{d.review_reasons.map((r, i) => <li key={i}>{readable(r)}</li>)}</ul>
          </Card>
        )}
        {clauses.length > 0 && (
          <Card title="Clauses du contrat appliquées">
            <ul className="space-y-3">
              {clauses.map((c) => {
                const ev = byId.get(`ev-contract-${c.toLowerCase()}`)
                return (
                  <li key={c} className="flex gap-3">
                    <Scale size={16} className="mt-0.5 shrink-0 text-blue-700" />
                    <div><div className="flex items-center gap-2"><Chip id={c} /><span className="text-sm font-medium">{ev?.attributes.title}</span></div>
                      <p className="mt-1 text-sm leading-relaxed text-slate-600">{ev?.attributes.text ?? ev?.claim}</p></div>
                  </li>
                )
              })}
            </ul>
          </Card>
        )}
      </div>

      <div className="space-y-6">
        <Card title="Score de fraude" subtitle="combinaison « noisy-OR » de signaux explicables ; ce n'est pas une accusation">
          {!fr ? <Empty>Pas de score : la déclaration est inexploitable.</Empty> : (
            <>
              <div className="flex items-baseline justify-between">
                <span className="text-3xl font-semibold tabular">{fr.score.toFixed(2)}</span>
                <span className="text-xs text-muted">seuil de revue {fr.review_threshold.toFixed(2)}</span>
              </div>
              <ScoreBar value={fr.score} threshold={fr.review_threshold} className="mt-2" />
              {fr.signals.length === 0 ? <p className="mt-4 text-sm text-emerald-700">Aucun signal.</p> : (
                <ul className="mt-5 space-y-3">
                  {[...fr.signals].sort((a, b) => b.weight * b.confidence - a.weight * a.confidence).map((s) => (
                    <li key={s.name}>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium">{SIGNAL_INFO[s.name]?.title ?? s.name}</span>
                        <span className="tabular text-xs text-muted">+{(s.weight * s.confidence).toFixed(2)}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1.5 flex-1 rounded-full bg-slate-100">
                          <div className={`h-1.5 rounded-full ${s.material ? 'bg-rose-500' : 'bg-amber-400'}`} style={{ width: `${s.weight * s.confidence / 0.4 * 100}%` }} />
                        </div>
                        {s.material && <Badge t="red">majeur</Badge>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {!fr.evidence_complete && <p className="mt-4 text-xs text-amber-700">Pièces incomplètes : le score est incertain.</p>}
              <p className="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-muted">
                Une contradiction majeure envoie le dossier en revue fraude même sous le seuil.
              </p>
            </>
          )}
        </Card>
        <Card title="Garde-fous">
          <ul className="space-y-2 text-sm">
            <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-600" />L'arbitre ne voit que l'EvidenceStore, jamais les fichiers bruts.</li>
            <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-600" />Le validateur rejette toute citation inventée, non justifiée, ou toute certitude de fraude.</li>
            <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-600" />En dessous de 70 % de confiance, pas de décision automatique.</li>
          </ul>
          <p className="mt-3 text-xs text-muted">Décidé par : <span className="font-mono">{d.arbiter}</span></p>
        </Card>
      </div>
    </div>
  )
}
