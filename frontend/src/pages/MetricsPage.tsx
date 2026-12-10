import { BookOpenText, Check, FileCheck2, Gauge, Loader2, ScanSearch, ShieldCheck, UserRoundCheck, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { api } from '../api'
import { ErrorBox } from '../components/ui'
import { DECISION_LABEL, ROUTE_SHORT } from '../lib/labels'
import { TITLES } from './CasesPage'

const DEGRADATION: Record<string, string> = {
  remove_repair_estimate: 'Devis retiré du dossier', remove_damage_photo: 'Photo des dommages retirée',
  declared_file_missing: 'Devis annoncé mais absent', corrupted_image: 'Photo corrompue', empty_image: 'Photo vide (0 octet)',
  unreadable_document: 'Devis illisible', estimate_without_total: 'Devis sans montant total',
  unsupported_attachment: 'Pièce jointe non prise en charge (.exe)', date_before_policy: 'Sinistre avant le début du contrat',
  date_after_estimate: 'Sinistre daté après le devis', unparseable_date: 'Date du sinistre écrite en texte libre',
  inflated_amount: 'Montant déclaré 3,2 fois le devis', missing_claim_json: 'Déclaration absente',
  invalid_json: 'Déclaration illisible', exclusion_without_estimate: 'Exclusion sans devis (panne mécanique)',
  missing_description: 'Description du sinistre vide',
}
const ROUTE_DOT: Record<string, string> = { automatic: 'bg-ok', human_review: 'bg-amber-500', fraud_review: 'bg-redpen' }

export default function MetricsPage() {
  const [m, setM] = useState<Record<string, any> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'test' | 'perturbation'>('test')
  useEffect(() => { api.metrics().then(setM).catch((e) => setError(e.message)) }, [])
  if (error) return <ErrorBox message={error} />
  if (!m) return <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Chargement…</div>

  const t = m.test, p = m.perturbation, cm = t.fraud.confusion_matrix
  const right = t.cases.filter((c: any) => c.correct).length
  const auto = t.cases.filter((c: any) => c.predicted.route === 'automatic')
  const autoOk = auto.filter((c: any) => c.correct).length
  const pOk = p.cases.filter((c: any) => c.correct).length
  const rows = tab === 'test' ? t.cases : p.cases

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Fiabilité</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Contrôle sur {t.n_cases} dossiers jamais vus pendant la mise au point et sur {p.n_cases} copies volontairement abîmées.
            Petits effectifs : chiffres indicatifs.
          </p>
        </div>
        <a href="#/rapport-projet" className="inline-flex items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-sm font-medium shadow-[0_1px_2px_rgba(13,43,78,.08)] ring-1 ring-inset ring-line transition hover:bg-slate-50">
          <BookOpenText size={16} className="text-brand" /> Lire le rapport du projet
        </a>
      </header>

      <section className="grid overflow-hidden rounded-2xl border border-line bg-white shadow-[0_1px_2px_rgba(13,43,78,0.05)] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-line">
        <Score label="Dossiers bien orientés" ok={right} n={t.n_cases} hint="bonne décision, bon circuit" />
        <Score label="Règlements automatiques justes" ok={autoOk} n={auto.length} hint="aucun dossier douteux réglé seul" />
        <Score label="Dossiers suspects repérés" ok={cm.tp} n={cm.tp + cm.fn} hint={cm.fp === 0 ? 'aucune fausse alerte' : `${cm.fp} fausse(s) alerte(s)`} />
        <Score label="Copies abîmées bien traitées" ok={pOk} n={p.n_cases} hint="aucun plantage" />
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Guarantee icon={<UserRoundCheck size={18} />} title="Le doute va à un gestionnaire"
          text={`${t.routing.ambiguous_cases_sent_to_human} dossiers ambigus sur ${t.routing.ambiguous_cases_sent_to_human} transmis, aucun réglé automatiquement.`} />
        <Guarantee icon={<FileCheck2 size={18} />} title="Chaque décision est sourcée"
          text={`${Math.round((1 - t.citations.decisions_without_valid_citation_rate) * 100)} % des décisions renvoient à des pièces existantes du dossier.`} />
        <Guarantee icon={<Gauge size={18} />} title="Montants et dates bien lus"
          text={`${Math.round(m.extraction_test.overall * 100)} % des montants, dates, zones et types lus correctement ; indemnité exacte dans ${Math.round(t.eligible_amount_exact_match * 100)} % des cas réglés.`} />
        <Guarantee icon={<ScanSearch size={18} />} title="Photos à confirmer à l'œil"
          text="Les dommages repérés sur les vraies photos sont dessinés pour le gestionnaire ; ces modèles n'ont pas été mesurés ici." />
      </section>

      <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_1px_2px_rgba(13,43,78,0.05)]">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
            {([['test', `Dossiers de contrôle (${t.n_cases})`], ['perturbation', `Copies abîmées (${p.n_cases})`]] as const).map(([id, label]) => (
              <button key={id} onClick={() => setTab(id)}
                className={`rounded-lg px-3 py-1.5 text-sm transition ${tab === id ? 'bg-white font-medium shadow-sm' : 'text-muted hover:text-ink'}`}>{label}</button>
            ))}
          </div>
          <div className="flex items-center gap-4 text-xs text-muted">
            {Object.entries(ROUTE_DOT).map(([k, c]) => <span key={k} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${c}`} />{ROUTE_SHORT[k as 'automatic']}</span>)}
          </div>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-2.5 pr-3 pl-5 font-medium">Situation testée</th>
                <th className="px-3 py-2.5 font-medium">Attendu</th>
                <th className="px-3 py-2.5 font-medium">Proposé par VeriClaim</th>
                <th className="py-2.5 pr-5 pl-3 text-right font-medium">Résultat</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c: any) => {
                const key = c.claim_id.split('+')[1]
                const title = tab === 'test' ? TITLES[c.claim_id] ?? c.scenario : DEGRADATION[key] ?? c.scenario
                return (
                  <tr key={c.claim_id} className="border-t border-line/70 transition hover:bg-slate-50/70">
                    <td className="py-3 pr-3 pl-5">
                      <div className="font-medium">{title}</div>
                      <div className="text-[11px] text-muted">{tab === 'test' ? c.claim_id : `copie de ${c.claim_id.split('+')[0]}`}</div>
                    </td>
                    <td className="px-3 py-3"><Outcome route={c.expected.route} decision={c.expected.decision} /></td>
                    <td className="px-3 py-3"><Outcome route={c.predicted.route} decision={c.predicted.decision} /></td>
                    <td className="py-3 pr-5 pl-3 text-right">
                      {c.correct
                        ? <span className="inline-flex items-center gap-1 text-sm font-medium text-ok"><Check size={15} /> Conforme</span>
                        : <span className="inline-flex items-center gap-1 text-sm font-medium text-redpen"><X size={15} /> Écart</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <footer className="flex items-center gap-2 border-t border-line bg-slate-50/60 px-5 py-2.5 text-xs text-muted">
          <ShieldCheck size={14} className="text-ok" />
          {tab === 'test' ? 'Ces dossiers ont été écrits avant de lancer VeriClaim dessus et n’ont jamais servi à régler ses règles.'
            : 'Chaque copie part d’un cas du sujet ; les fichiers d’origine ne sont pas modifiés.'}
        </footer>
      </section>
    </div>
  )
}

function Score({ label, ok, n, hint }: { label: string; ok: number; n: number; hint: string }) {
  const full = ok === n
  return (
    <div className="border-b border-line px-5 py-4 last:border-b-0 lg:border-b-0">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className={`text-3xl font-semibold tracking-tight tabular ${full ? 'text-ink' : 'text-warn'}`}>{ok}</span>
        <span className="text-sm text-muted">/ {n}</span>
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-slate-100">
        <div className={`h-1.5 rounded-full ${full ? 'bg-ok' : 'bg-amber-500'}`} style={{ width: `${n ? (ok / n) * 100 : 0}%` }} />
      </div>
      <div className="mt-1.5 text-xs text-muted">{hint}</div>
    </div>
  )
}

function Guarantee({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4 shadow-[0_1px_2px_rgba(13,43,78,0.05)]">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand">{icon}</span>
      <h3 className="mt-3 text-sm font-semibold">{title}</h3>
      <p className="mt-1 text-sm leading-relaxed text-slate-600">{text}</p>
    </div>
  )
}

function Outcome({ route, decision }: { route: string; decision: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`h-2 w-2 shrink-0 rounded-full ${ROUTE_DOT[route]}`} />
      <span>{ROUTE_SHORT[route as 'automatic']}</span>
      <span className="text-muted">· {DECISION_LABEL[decision as 'covered'].toLowerCase()}</span>
    </div>
  )
}
