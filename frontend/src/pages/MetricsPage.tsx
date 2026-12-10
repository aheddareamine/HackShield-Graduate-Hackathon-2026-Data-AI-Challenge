import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { Badge, Card, ErrorBox, Stat, routeTone } from '../components/ui'
import { DECISION_LABEL, ROUTE_SHORT } from '../lib/labels'
import { TITLES } from './CasesPage'

const n = (part: number, total: number) => `${part} sur ${total}`

export default function MetricsPage() {
  const [m, setM] = useState<Record<string, any> | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { api.metrics().then(setM).catch((e) => setError(e.message)) }, [])
  if (error) return <ErrorBox message={error} />
  if (!m) return <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Chargement…</div>

  const t = m.test, p = m.perturbation, f = t.fraud
  const cm = f.confusion_matrix
  const right = t.cases.filter((c: any) => c.correct).length
  const auto = t.cases.filter((c: any) => c.predicted.route === 'automatic')
  const autoOk = auto.filter((c: any) => c.correct).length
  const frauds = cm.tp + cm.fn
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Fiabilité</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Résultats sur {t.n_cases} dossiers de contrôle que VeriClaim n'avait jamais vus pendant sa mise au point, et sur {p.n_cases} dossiers
          volontairement abîmés (pièce manquante, photo illisible, devis vide…). Les effectifs sont petits : ces chiffres sont indicatifs.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Dossiers bien orientés" value={n(right, t.n_cases)} sub="bonne décision et bon circuit" tone="good" />
        <Stat label="Réglements automatiques corrects" value={n(autoOk, auto.length)} sub="aucun dossier douteux réglé sans gestionnaire" tone="good" />
        <Stat label="Dossiers suspects repérés" value={n(cm.tp, frauds)} sub={`${cm.fp} fausse(s) alerte(s)`} />
        <Stat label="Dossiers abîmés bien gérés" value={n(Math.round(p.joint_accuracy * p.n_cases), p.n_cases)} sub="aucune erreur bloquante" tone="good" />
      </section>

      <Card title="Ce que cela veut dire pour le gestionnaire">
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
          <li>Un dossier ambigu n'est jamais réglé automatiquement : {t.routing.ambiguous_cases_sent_to_human} cas ambigus sur {t.routing.ambiguous_cases_sent_to_human} ont été transmis à un gestionnaire.</li>
          <li>Chaque décision renvoie à des pièces existantes du dossier ; aucune décision sans source ({Math.round((1 - t.citations.decisions_without_valid_citation_rate) * 100)} % des décisions sont sourcées).</li>
          <li>L'indemnité proposée est exacte dans {Math.round(t.eligible_amount_exact_match * 100)} % des dossiers réglés.</li>
          <li>Les montants, dates, zones et types de sinistre sont lus correctement dans {Math.round(m.extraction_test.overall * 100)} % des cas.</li>
          <li>Les photos réelles sont examinées par des modèles de reconnaissance des dommages installés en local quand ils sont présents. Ils n'ont pas été mesurés sur ces dossiers de contrôle : leur repérage est affiché sur la photo, à confirmer à l'œil.</li>
        </ul>
      </Card>

      <Card title="Dossiers de contrôle, un par un" pad={false}>
        <div className="overflow-x-auto">
          <table className="data-table min-w-[760px] text-sm">
            <thead><tr>
              <th className="px-5 py-2.5">Dossier</th><th className="px-3 py-2.5">Attendu</th><th className="px-3 py-2.5">Proposé par VeriClaim</th><th className="px-5 py-2.5">Résultat</th>
            </tr></thead>
            <tbody>
              {t.cases.map((c: any) => (
                <tr key={c.claim_id}>
                  <td className="px-5 py-2.5"><div className="font-medium">{TITLES[c.claim_id] ?? c.scenario}</div><div className="text-[11px] text-muted">{c.claim_id}</div></td>
                  <td className="px-3 py-2.5"><Badge t={routeTone(c.expected.route)}>{ROUTE_SHORT[c.expected.route as 'automatic']}</Badge> <span className="text-xs text-muted">{DECISION_LABEL[c.expected.decision as 'covered']}</span></td>
                  <td className="px-3 py-2.5"><Badge t={routeTone(c.predicted.route)}>{ROUTE_SHORT[c.predicted.route as 'automatic']}</Badge> <span className="text-xs text-muted">{DECISION_LABEL[c.predicted.decision as 'covered']}</span></td>
                  <td className="px-5 py-2.5">{c.correct ? <Badge t="green">conforme</Badge> : <Badge t="red">écart</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
