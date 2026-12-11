import { api } from '../api'
import { href } from '../lib/router'
import { useData } from '../lib/useData'
import { Failure, Loading, Tech } from '../ui/kit'

const ROUTE_FR: Record<string, string> = { automatic: 'Automatique', human_review: 'Revue humaine', fraud_review: 'Revue fraude' }

export default function Reliability() {
  const m = useData(() => api.metrics())
  if (m.error) return <Failure message={m.error} retry={m.reload} />
  if (!m.data) return <Loading />
  const t = m.data.test, p = m.data.perturbation, ext = m.data.extraction_test, cost = m.data.cost
  const cm = t.fraud.confusion_matrix
  const byRoute: Record<string, { n: number; ok: number }> = {}
  for (const c of t.cases) { const k = c.expected.route; byRoute[k] ??= { n: 0, ok: 0 }; byRoute[k].n++; if (c.predicted.route === k) byRoute[k].ok++ }
  const okDec = t.cases.filter((c: any) => c.correct).length
  const fields = Object.values(ext.field_exact_match as Record<string, string>).reduce((a, v) => [a[0] + +v.split('/')[0], a[1] + +v.split('/')[1]], [0, 0])
  const pOk = Math.round(p.route_accuracy * p.n_cases)
  const uncited = Math.max(t.citations.decisions_without_valid_citation_rate, p.citations.decisions_without_valid_citation_rate, m.data.dev.citations.decisions_without_valid_citation_rate)
  const FIELD_FR: Record<string, string> = { doc_amount_eur: 'Montant du devis', doc_date: 'Date du devis', incident_type: 'Type de sinistre', image_region: 'Zone sur la photo' }

  const Stat = ({ label, value, note }: { label: string; value: string; note: string }) => (
    <div className="card p-4"><p className="text-[13px] text-muted">{label}</p><p className="num mt-1 text-[30px] leading-tight font-bold">{value}</p><p className="mt-1 text-[13px] text-muted">{note}</p></div>
  )
  return (
    <div className="mx-auto w-full max-w-[1240px] px-8 pt-8 pb-16">
      <h1 className="text-[34px] leading-tight font-bold text-navy">Fiabilité</h1>
      <p className="mt-1.5 max-w-[760px] text-[17px] text-ink-2">Ce que VeriClaim fait bien, mesuré sur des dossiers qu’il n’a jamais vus pendant sa mise au point, et ce que ces chiffres ne prouvent pas.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Décisions justes" value={`${okDec}/${t.n_cases}`} note="jeu de test séparé, jamais utilisé pour régler les règles" />
        <Stat label="Fraudes repérées" value={`${cm.tp}/${cm.tp + cm.fn}`} note={`${cm.fp} fausse alerte sur ${cm.fp + cm.tn} dossiers sains`} />
        <Stat label="Décisions sans citation valide" value={`${Math.round(uncited * 100)} %`} note="dev, test et perturbations" />
        <Stat label="Dossiers abîmés bien orientés" value={`${pOk}/${p.n_cases}`} note={`pièces manquantes, corrompues, contradictoires · ${p.crashes.length} plantage`} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <section className="card p-5">
          <h2 className="mb-3 text-lg font-bold">Orientation des {t.n_cases} dossiers de test</h2>
          <table className="w-full text-[15px]">
            <thead><tr className="text-left text-[13px] text-muted"><th className="py-1.5 font-bold">Orientation attendue</th><th className="text-right font-bold">Dossiers</th><th className="text-right font-bold">Bien orientés</th></tr></thead>
            <tbody>{Object.entries(byRoute).map(([k, v]) => <tr key={k} className="border-t border-line"><td className="py-2">{ROUTE_FR[k] ?? k}</td><td className="num text-right">{v.n}</td><td className="num text-right">{v.ok}/{v.n}</td></tr>)}</tbody>
          </table>
          <p className="mt-3 text-sm text-ink-2">Les {t.routing.ambiguous_cases_sent_to_human.split('/')[1]} dossiers ambigus ont été confiés à un gestionnaire ({t.routing.ambiguous_cases_sent_to_human}) : VeriClaim ne tranche seul que quand tout concorde.</p>
        </section>
        <section className="card p-5">
          <h2 className="mb-3 text-lg font-bold">Lecture des pièces</h2>
          <p className="text-[15px]"><span className="num text-2xl font-bold">{fields[0]}/{fields[1]}</span> champs bien extraits</p>
          <ul className="mt-2 list-disc pl-5 text-sm text-ink-2">{Object.entries(ext.field_exact_match as Record<string, string>).map(([k, v]) => <li key={k}>{FIELD_FR[k] ?? k} : {v}</li>)}</ul>
          <p className="mt-3 text-[15px]"><span className="num text-2xl font-bold">{cost.cost_eur_per_claim}&nbsp;DH</span> par dossier · hors ligne, sans modèle de langage</p>
        </section>
      </div>
      <section className="card mt-4 p-5 !bg-[#FFF9EC] !shadow-[0_0_0_1px_#F0DDB0]">
        <h2 className="mb-2 text-lg font-bold text-warn-ink">Ce que ces chiffres ne prouvent pas</h2>
        <ul className="grid list-disc gap-1.5 pl-5 text-ink-2">
          <li>Les jeux de test sont petits ({t.n_cases} dossiers) et écrits par l’équipe qui a écrit les règles : des scores parfaits doivent être lus avec prudence.</li>
          <li>Les images de démonstration sont des dessins annotés ; seules les vraies photos passent par les modèles de vision, qui sont probabilistes.</li>
          <li>Le détail des mesures et leurs limites est au chapitre 8 du <a href={href({ name: 'project' })}>rapport du projet</a>.</li>
        </ul>
      </section>
      <Tech>results/metrics.json · decision_accuracy {t.decision_accuracy} · route_accuracy {t.route_accuracy} · fraud f1 {t.fraud.f1} (seuil {t.fraud.review_threshold}) · schema_errors {t.operations.schema_errors} · safe_fallbacks {t.operations.safe_fallbacks} · latence p95 {t.operations.latency_ms_p95} ms</Tech>
    </div>
  )
}
