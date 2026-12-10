import { Loader2, Printer } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { EvidenceProvider, sourceName } from '../components/evidence'
import { Button, ErrorBox, dateFr, dh } from '../components/ui'
import { DECISION_LABEL, GAP_INFO, INCIDENT_LABEL, KIND_LABEL, RISK_LABEL, ROUTE_LABEL, SIGNAL_INFO, STATUS_LABEL } from '../lib/labels'
import { useHandler } from '../lib/router'
import type { RunDetail } from '../types'

/** A one-file case report to print or save as PDF: what VeriClaim found and what the handler added. */
export default function ReportPage({ runId }: { runId: string }) {
  const [run, setRun] = useState<RunDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [handler] = useHandler()
  useEffect(() => { api.run(runId).then(setRun).catch((e) => setError(e.message)) }, [runId])
  if (error) return <div className="p-8"><ErrorBox message={error} /></div>
  if (!run) return <div className="flex items-center gap-2 p-8 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Préparation du rapport…</div>

  const d = run.result.decision
  const form = run.dossier?.form ?? {}
  const inc = form.incident ?? {}
  const meta = form.meta ?? {}
  const byId = new Map(run.result.evidence_store.evidences.map((e) => [e.evidence_id, e]))
  const src = (ids: string[]) => [...new Set(ids.map((i) => sourceName(byId.get(i.startsWith('ev-') ? i : `ev-contract-${i.toLowerCase()}`), i)))].join(', ')
  const signals = [...(run.result.fraud_report?.signals ?? [])].sort((a, b) => Number(b.material) - Number(a.material))
  const gaps = run.result.evidence_store.evidences.filter((e) => (e.attributes.kind ?? '') in GAP_INFO)

  return (
    <EvidenceProvider run={run}>
      <div className="min-h-screen bg-slate-100 py-8 print:bg-white print:py-0">
        <div className="no-print mx-auto mb-4 flex max-w-[820px] justify-end gap-2 px-4">
          <Button onClick={() => window.print()}><Printer size={15} /> Imprimer ou enregistrer en PDF</Button>
        </div>
        <article className="mx-auto max-w-[820px] space-y-7 rounded-2xl bg-white px-12 py-10 text-[13.5px] leading-relaxed shadow print:max-w-none print:rounded-none print:px-0 print:py-0 print:shadow-none">
          <header className="flex items-start justify-between gap-6 border-b-2 border-navy pb-4">
            <div>
              <div className="text-xs font-semibold text-brand">VeriClaim, rapport d'analyse de sinistre</div>
              <h1 className="mt-1 text-2xl font-semibold">Dossier {run.claim_id}</h1>
              <p className="text-muted">{meta.policyholder ?? 'Assuré'}, {(INCIDENT_LABEL[inc.type] ?? 'sinistre').toLowerCase()} du {dateFr(inc.date)}{inc.location ? `, ${inc.location}` : ''}</p>
            </div>
            <div className="text-right text-xs text-muted">Édité le {dateFr(new Date().toISOString(), true)}<br />par {handler}<br />Données fictives</div>
          </header>

          <section>
            <h2 className="mb-2 text-base font-semibold text-navy">1. Proposition de VeriClaim</h2>
            <table className="data-table overflow-hidden rounded-xl border border-line">
              <tbody>
                <Row k="Orientation" v={ROUTE_LABEL[d.route]} />
                <Row k="Décision proposée" v={DECISION_LABEL[d.decision]} />
                <Row k="Indemnité proposée" v={`${dh(d.eligible_amount_eur)}${d.deductible_eur !== null ? ` (franchise ${dh(d.deductible_eur)})` : ''}`} />
                <Row k="Montant déclaré" v={dh(inc.estimated_amount_eur ?? run.declared_amount)} />
                <Row k="Risque de fraude" v={`${RISK_LABEL[d.fraud_risk]} (indice ${Math.round(d.fraud_score * 100)} / 100)`} />
                <Row k="Fiabilité de l'analyse" v={`${Math.round(d.confidence * 100)} %`} />
              </tbody>
            </table>
            <p className="mt-3">{d.explanation}</p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold text-navy">2. Justification</h2>
            <ol className="list-decimal space-y-1.5 pl-5">
              {d.statements.map((s, i) => <li key={i}>{s.text} <span className="text-xs text-muted">[{src([...s.clause_ids, ...s.evidence_ids])}]</span></li>)}
            </ol>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold text-navy">3. Points relevés et actions</h2>
            {signals.length + gaps.length === 0 ? <p>Aucun : les pièces concordent.</p> : (
              <table className="data-table overflow-hidden rounded-xl border border-line">
                <thead><tr><th className="px-3 py-2">Constat</th><th className="px-3 py-2">Niveau</th><th className="px-3 py-2">Action</th></tr></thead>
                <tbody>
                  {signals.map((s) => (
                    <tr key={s.name} className="align-top">
                      <td className="px-3 py-2"><b>{SIGNAL_INFO[s.name]?.title ?? s.name}</b><br /><span className="text-slate-600">{s.description}</span></td>
                      <td className="px-3 py-2 whitespace-nowrap">{s.material ? 'Contradiction' : 'À vérifier'}</td>
                      <td className="px-3 py-2">{SIGNAL_INFO[s.name]?.action ?? 'Examiner les pièces.'}</td>
                    </tr>
                  ))}
                  {gaps.map((g) => (
                    <tr key={g.evidence_id} className="align-top">
                      <td className="px-3 py-2"><b>{GAP_INFO[g.attributes.kind!].title}</b><br /><span className="text-slate-600">{g.claim}</span></td>
                      <td className="px-3 py-2">Pièce</td><td className="px-3 py-2">{GAP_INFO[g.attributes.kind!].action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold text-navy">4. Suivi par le gestionnaire</h2>
            {(run.reviews ?? []).length === 0 && (run.notes ?? []).length === 0 ? <p className="text-muted">Aucune action ni note pour l'instant.</p> : (
              <table className="data-table overflow-hidden rounded-xl border border-line">
                <thead><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Gestionnaire</th><th className="px-3 py-2">Action ou note</th></tr></thead>
                <tbody>
                  {[...(run.reviews ?? []).map((r) => ({ at: r.at, who: r.reviewer,
                    what: `${STATUS_LABEL[r.action]} : décision finale « ${DECISION_LABEL[r.final_decision]} »${r.comment ? `. ${r.comment}` : ''}` })),
                    ...(run.notes ?? []).map((n) => ({ at: n.at, who: n.author, what: `${n.document ? `Note sur ${n.document} : ` : 'Note : '}${n.text}` }))]
                    .sort((a, b) => a.at.localeCompare(b.at)).map((e, i) => (
                      <tr key={i} className="align-top"><td className="whitespace-nowrap px-3 py-2">{dateFr(e.at, true)}</td><td className="px-3 py-2">{e.who}</td><td className="px-3 py-2">{e.what}</td></tr>
                    ))}
                </tbody>
              </table>
            )}
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold text-navy">5. Pièces du dossier</h2>
            <ul className="list-disc pl-5">
              {(run.dossier?.attachments ?? []).map((a) => <li key={a.name}>{a.name} ({KIND_LABEL[a.kind] ?? a.kind}){a.note ? `, ${a.note}` : ''}</li>)}
            </ul>
          </section>

          <footer className="border-t border-line pt-3 text-[11px] text-muted">
            Ce rapport présente une proposition d'aide à la décision. Les incohérences relevées ne constituent pas une preuve de fraude.
            Prototype VeriClaim, équipe OBORO, données fictives.
          </footer>
        </article>
      </div>
    </EvidenceProvider>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return <tr><th className="w-52 bg-slate-50 px-3 py-2 text-left font-medium">{k}</th><td className="px-3 py-2">{v}</td></tr>
}
