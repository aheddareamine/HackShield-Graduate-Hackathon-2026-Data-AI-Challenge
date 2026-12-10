import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { Badge, Card, ErrorBox, Stat, pct, routeTone } from '../components/ui'
import { DECISION_LABEL, ROUTE_SHORT } from '../lib/labels'
import { TITLES } from './CasesPage'

export default function MetricsPage() {
  const [m, setM] = useState<Record<string, any> | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { api.metrics().then(setM).catch((e) => setError(e.message)) }, [])
  if (error) return <ErrorBox message={error} />
  if (!m) return <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Chargement…</div>

  const t = m.test, p = m.perturbation, f = t.fraud
  const sweep = Object.entries(f.score_only_threshold_sweep as Record<string, any>)
  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Mesures</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted">Calculées par <code className="font-mono text-xs">python -m src.evaluate</code> sur un jeu de test
          séparé ({t.n_cases} dossiers) que les règles n'ont jamais vu, et sur {p.n_cases} versions abîmées des cas obligatoires.
          Les petits effectifs rendent ces chiffres indicatifs : chaque pourcentage est un compte de dossiers.</p>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat label="Décision + orientation justes" value={pct(t.joint_accuracy)} sub={`jeu de test, ${t.n_cases} dossiers`} tone="good" />
        <Stat label="Dossiers abîmés bien orientés" value={pct(p.joint_accuracy)} sub={`${p.n_cases} dégradations`} tone="good" />
        <Stat label="Décisions sans citation valide" value={pct(t.citations.decisions_without_valid_citation_rate)} sub="objectif 0 %" tone="good" />
        <Stat label="Fraude : F1" value={pct(f.f1)} sub={`${f.confusion_matrix.tp} vrais positifs, ${f.confusion_matrix.fp} faux positifs`} />
        <Stat label="Extraction des champs" value={pct(m.extraction_test.overall)} sub="montants, dates, types, zones" />
        <Stat label="Coût par dossier" value={`${m.cost.cost_eur_per_claim} €`} sub={`${t.operations.latency_ms_mean.toFixed(0)} ms en moyenne`} />
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Orientation" subtitle="le plus important : aucun cas ambigu ne doit être décidé automatiquement">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt>Cas ambigus envoyés à un humain</dt><dd className="font-semibold tabular">{t.routing.ambiguous_cases_sent_to_human}</dd></div>
            <div className="flex justify-between"><dt>Précision des décisions automatiques</dt><dd className="font-semibold tabular">{pct(t.routing.automatic.precision)}</dd></div>
            <div className="flex justify-between"><dt>Taux de revue humaine</dt><dd className="font-semibold tabular">{pct(t.human_review_rate)}</dd></div>
            <div className="flex justify-between"><dt>Montant indemnisable exact</dt><dd className="font-semibold tabular">{pct(t.eligible_amount_exact_match)}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-muted">Le taux de revue est élevé à dessein : sans modèle de vision, une vraie photo ne peut pas être évaluée.</p>
        </Card>
        <Card title="Seuil du score de fraude" subtitle="rappel si l'on se fiait au score seul ; en pratique, une contradiction majeure suffit">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="py-1 font-medium">Seuil</th><th className="py-1 font-medium">Précision</th><th className="py-1 font-medium">Rappel</th></tr></thead>
            <tbody>{sweep.map(([k, v]) => (
              <tr key={k} className={k === '0.50' ? 'font-semibold' : ''}>
                <td className="py-1 tabular">{k}{k === '0.50' && ' (retenu)'}</td><td className="py-1 tabular">{pct(v.precision)}</td><td className="py-1 tabular">{pct(v.recall)}</td>
              </tr>))}</tbody>
          </table>
          <p className="mt-3 text-xs text-muted">Comme toute contradiction majeure envoie le dossier en revue fraude, le rappel réel est de {pct(f.recall)} au seuil 0,50.</p>
        </Card>
      </div>

      <Card title="Jeu de test, dossier par dossier" pad={false}>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line bg-slate-50/70 text-left text-xs text-muted">
            <th className="px-5 py-2.5 font-medium">Dossier</th><th className="px-3 py-2.5 font-medium">Attendu</th>
            <th className="px-3 py-2.5 font-medium">Obtenu</th><th className="px-3 py-2.5 text-right font-medium">Fraude</th><th className="px-5 py-2.5 font-medium"></th>
          </tr></thead>
          <tbody className="divide-y divide-line">
            {t.cases.map((c: any) => (
              <tr key={c.claim_id}>
                <td className="px-5 py-2.5"><div className="font-medium">{TITLES[c.claim_id] ?? c.scenario}</div><div className="font-mono text-[11px] text-muted">{c.claim_id}</div></td>
                <td className="px-3 py-2.5"><Badge t={routeTone(c.expected.route)}>{ROUTE_SHORT[c.expected.route as 'automatic']}</Badge> <span className="text-xs text-muted">{DECISION_LABEL[c.expected.decision as 'covered']}</span></td>
                <td className="px-3 py-2.5"><Badge t={routeTone(c.predicted.route)}>{ROUTE_SHORT[c.predicted.route as 'automatic']}</Badge> <span className="text-xs text-muted">{DECISION_LABEL[c.predicted.decision as 'covered']}</span></td>
                <td className="px-3 py-2.5 text-right tabular">{c.fraud_score.toFixed(2)}</td>
                <td className="px-5 py-2.5">{c.correct ? <Badge t="green">juste</Badge> : <Badge t="red">erreur</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
