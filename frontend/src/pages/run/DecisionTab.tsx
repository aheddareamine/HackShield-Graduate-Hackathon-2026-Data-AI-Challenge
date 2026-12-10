import { Scale, ShieldCheck } from 'lucide-react'
import { Chip, Sources, useEvidence } from '../../components/evidence'
import { Badge, Card, Empty, ScoreBar } from '../../components/ui'
import { SIGNAL_INFO } from '../../lib/labels'
import type { RunDetail } from '../../types'

// "[material] plate_mismatch: text (poids=…, preuves=[…])" -> "<titre> (contradiction majeure) : text"
function readable(r: string) {
  const m = r.match(/^\[(material|minor|weak)\]\s*(\w+)\s*:\s*(.*?)\s*\(poids=.*$/)
  if (!m) return r.replace(/^score de fraude ([\d.]+) \/ cohérence « (\w+) »$/, (_, sc, c) => `Indice de risque ${Math.round(parseFloat(sc) * 100)} / 100, pièces ${c === 'inconsistent' ? 'contradictoires' : c === 'ambiguous' ? 'à préciser' : 'cohérentes'}`).replace(/cohérence « ambiguous », confiance ([\d.]+)/, (_, x) => `pièces à préciser, fiabilité ${Math.round(parseFloat(x) * 100)} %`)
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
        <Card title="Justification" subtitle="chaque phrase renvoie aux pièces et aux clauses sur lesquelles elle s'appuie">
          {d.statements.length === 0 ? <Empty>Aucune justification.</Empty> : (
            <ol className="space-y-4">
              {d.statements.map((s, i) => (
                <li key={i} className="flex gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{i + 1}</span>
                  <div className="min-w-0">
                    <p className="leading-relaxed">{s.text}</p>
                    <div className="mt-1.5"><Sources ids={[...s.clause_ids, ...s.evidence_ids]} max={5} /></div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
        {d.review_reasons.length > 0 && (
          <Card title="Pourquoi ce dossier vous est transmis">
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
        <Card title="Indice de risque" subtitle="calculé à partir des incohérences relevées ; ce n'est pas une accusation">
          {!fr ? <Empty>Pas de score : la déclaration est inexploitable.</Empty> : (
            <>
              <div className="flex items-baseline justify-between">
                <span className="text-3xl font-semibold tabular">{Math.round(fr.score * 100)} / 100</span>
                <span className="text-xs text-muted">revue à partir de {Math.round(fr.review_threshold * 100)}</span>
              </div>
              <ScoreBar value={fr.score} threshold={fr.review_threshold} className="mt-2" />
              {fr.signals.length === 0 ? <p className="mt-4 text-sm text-ok">Aucune incohérence relevée.</p> : (
                <ul className="mt-5 space-y-3">
                  {[...fr.signals].sort((a, b) => b.weight * b.confidence - a.weight * a.confidence).map((s) => (
                    <li key={s.name}>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium">{SIGNAL_INFO[s.name]?.title ?? s.name}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1.5 flex-1 rounded-full bg-slate-100">
                          <div className={`h-1.5 rounded-full ${s.material ? 'bg-redpen' : 'bg-amber-400'}`} style={{ width: `${s.weight * s.confidence / 0.4 * 100}%` }} />
                        </div>
                        {s.material && <Badge t="red">majeur</Badge>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {!fr.evidence_complete && <p className="mt-4 text-xs text-amber-700">Pièces incomplètes : l'indice est incertain.</p>}
              <p className="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-muted">
                Une contradiction majeure suffit à envoyer le dossier en revue fraude.
              </p>
            </>
          )}
        </Card>
        <Card title="Règles de prudence">
          <ul className="space-y-2 text-sm">
            <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-ok" />Chaque phrase de la décision renvoie à une pièce ou à une clause du dossier ; une phrase sans source est refusée.</li>
            <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-ok" />VeriClaim ne conclut jamais à la fraude : il signale des incohérences à un gestionnaire.</li>
            <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-ok" />En dessous de 70 % de fiabilité, aucune décision n'est prise automatiquement.</li>
          </ul>
        </Card>
      </div>
    </div>
  )
}
