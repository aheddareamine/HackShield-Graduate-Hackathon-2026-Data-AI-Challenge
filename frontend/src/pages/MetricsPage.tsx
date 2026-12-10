import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { Badge, Card, ErrorBox, ROUTE_LABEL } from '../components/ui'

const SPLITS = [
  { key: 'dev', label: 'Cas obligatoires', hint: '4 cas CLM-SYN — jeu de développement' },
  { key: 'test', label: 'Jeu de test séparé', hint: '15 dossiers TST — jamais utilisés pour régler les règles' },
  { key: 'perturbation', label: 'Perturbations', hint: 'pièces retirées, corrompues ou contradictoires' },
] as const

const pct = (v: number | null | undefined) => (v === null || v === undefined ? 'n/a' : `${Math.round(v * 100)} %`)

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-md border border-line bg-white px-3 py-2.5">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-0.5 text-xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-muted">{sub}</div>}
    </div>
  )
}

export default function MetricsPage() {
  const [m, setM] = useState<Record<string, any> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [split, setSplit] = useState<(typeof SPLITS)[number]['key']>('test')

  useEffect(() => { api.metrics().then(setM).catch((e) => setError(e.message)) }, [])

  if (error) return <div className="mx-auto max-w-5xl"><ErrorBox message={error} /></div>
  if (!m) return <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Chargement…</div>

  const s = m[split]
  const ext = m.extraction_test
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Mesures</h1>
        <p className="mt-1 text-sm text-muted">
          Résultats de <code className="font-mono text-xs">python -m src.evaluate</code> (results/metrics.json).
          Chaîne hors ligne et déterministe : coût par dossier {m.cost?.cost_eur_per_claim ?? 0} €.
        </p>
      </header>

      <nav className="flex gap-1 border-b border-line">
        {SPLITS.map((x) => (
          <button key={x.key} onClick={() => setSplit(x.key)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${split === x.key ? 'border-ink font-medium' : 'border-transparent text-muted hover:text-ink'}`}>
            {x.label} <span className="text-xs text-muted">({m[x.key]?.n_cases})</span>
          </button>
        ))}
      </nav>
      <p className="text-xs text-muted">{SPLITS.find((x) => x.key === split)?.hint}</p>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Décision + orientation exactes" value={pct(s.joint_accuracy)} sub={`${s.n_cases} dossiers`} />
        <Stat label="Décisions sans citation valide" value={pct(s.citations.decisions_without_valid_citation_rate)} sub="objectif : 0 %" />
        <Stat label="Taux de revue humaine" value={pct(s.human_review_rate)} sub={`ambigus envoyés à un humain : ${s.routing.ambiguous_cases_sent_to_human}`} />
        <Stat label="Plantages" value={String(s.crashes.length)} sub={`latence p95 ${s.operations.latency_ms_p95} ms`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Fraude (revue fraude vs. étiquette)">
          {s.fraud.f1 === null ? <p className="text-sm text-muted">Pas de cas de fraude étiqueté dans ce jeu.</p> : (
            <>
              <div className="grid grid-cols-3 gap-3">
                <Stat label="Précision" value={pct(s.fraud.precision)} />
                <Stat label="Rappel" value={pct(s.fraud.recall)} />
                <Stat label="F1" value={pct(s.fraud.f1)} />
              </div>
              <ConfusionMatrix cm={s.fraud.confusion_matrix} />
              <h4 className="mt-4 text-xs font-medium uppercase tracking-wide text-muted">Score seul, selon le seuil</h4>
              <table className="mt-1 w-full text-sm tabular-nums">
                <thead><tr className="text-left text-xs text-muted"><th className="py-1">Seuil</th><th>Précision</th><th>Rappel</th><th>F1</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {Object.entries(s.fraud.score_only_threshold_sweep as Record<string, any>).map(([t, v]) => (
                    <tr key={t}><td className="py-1">{t}</td><td>{pct(v.precision)}</td><td>{pct(v.recall)}</td><td>{pct(v.f1)}</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-muted">
                Le score seul rate les contradictions isolées : c'est pourquoi toute contradiction majeure envoie aussi le dossier en revue fraude, quel que soit le score.
              </p>
            </>
          )}
        </Card>

        <Card title="Citations et extraction">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Row k="Citations existantes" v={pct(s.citations.citations_existing_rate)} />
            <Row k="Règles de justification respectées" v={pct(s.citations.decisions_passing_support_rules_rate)} />
            <Row k="Clauses attendues citées" v={pct(s.citations.required_clause_recall)} />
            <Row k="Montant indemnisable exact" v={pct(s.eligible_amount_exact_match)} />
            <Row k="États d'erreur attendus détectés" v={s.expected_error_state_detected ?? 'n/a'} />
            <Row k="Sorties rejetées / replis" v={`${s.operations.rejected_outputs} / ${s.operations.safe_fallbacks}`} />
          </dl>
          {ext && (
            <>
              <h4 className="mt-4 text-xs font-medium uppercase tracking-wide text-muted">Extraction de champs (jeu de test)</h4>
              <dl className="mt-1 grid grid-cols-2 gap-2 text-sm">
                {Object.entries(ext.field_exact_match as Record<string, string>).map(([k, v]) => <Row key={k} k={k} v={v} mono />)}
              </dl>
            </>
          )}
        </Card>
      </div>

      <Card title="Détail par dossier">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-muted">
              <th className="pb-2 font-medium">Dossier</th><th className="pb-2 font-medium">Scénario</th>
              <th className="pb-2 font-medium">Attendu</th><th className="pb-2 font-medium">Obtenu</th>
              <th className="pb-2 text-right font-medium">Score fraude</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(s.cases as any[]).map((c) => (
              <tr key={c.claim_id}>
                <td className="py-1.5 pr-3 font-mono text-xs">{c.claim_id}</td>
                <td className="py-1.5 pr-3 text-stone-700">{c.scenario ?? '—'}</td>
                <td className="py-1.5 pr-3 text-xs">{ROUTE_LABEL[c.expected.route as keyof typeof ROUTE_LABEL]}</td>
                <td className="py-1.5 pr-3"><Badge t={c.correct ? 'green' : 'red'}>{ROUTE_LABEL[c.predicted.route as keyof typeof ROUTE_LABEL]}</Badge></td>
                <td className="py-1.5 text-right tabular-nums">{c.fraud_score.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-2 border-b border-line pb-1">
      <dt className={`text-muted ${mono ? 'font-mono text-xs' : ''}`}>{k}</dt><dd className="whitespace-nowrap tabular-nums">{v}</dd>
    </div>
  )
}

function ConfusionMatrix({ cm }: { cm: { tp: number; fp: number; fn: number; tn: number } }) {
  const cell = 'border border-line px-3 py-1.5 text-center tabular-nums'
  return (
    <table className="mt-4 text-sm">
      <thead><tr className="text-xs text-muted"><th /><th className="px-3 font-normal">prédit fraude</th><th className="px-3 font-normal">prédit non</th></tr></thead>
      <tbody>
        <tr><th className="pr-2 text-right text-xs font-normal text-muted">fraude réelle</th><td className={cell}>{cm.tp}</td><td className={cell}>{cm.fn}</td></tr>
        <tr><th className="pr-2 text-right text-xs font-normal text-muted">pas de fraude</th><td className={cell}>{cm.fp}</td><td className={cell}>{cm.tn}</td></tr>
      </tbody>
    </table>
  )
}
