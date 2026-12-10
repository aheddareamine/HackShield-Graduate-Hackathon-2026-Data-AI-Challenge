import { Loader2, Play, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { Badge, Card, ErrorBox, ROUTE_LABEL, routeTone } from '../components/ui'
import type { CaseInfo, RunSummary } from '../types'

export default function CasesPage({ onOpen }: { onOpen: (runId: string) => void }) {
  const [cases, setCases] = useState<CaseInfo[]>([])
  const [runs, setRuns] = useState<RunSummary[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    api.cases().then(setCases).catch((e) => setError(e.message))
    api.runs().then(setRuns).catch(() => {})
  }, [])

  const run = async (caseId: string) => {
    setBusy(caseId); setError(null)
    try { onOpen((await api.runCase(caseId)).run_id) } catch (e: any) { setError(e.message) } finally { setBusy(null) }
  }

  const upload = async (list: FileList | null) => {
    if (!list?.length) return
    setBusy('upload'); setError(null)
    try { onOpen((await api.upload(Array.from(list))).run_id) } catch (e: any) { setError(e.message) } finally {
      setBusy(null); if (fileInput.current) fileInput.current.value = ''
    }
  }

  const group = (split: CaseInfo['split']) => cases.filter((c) => c.split === split)

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Dossiers de sinistre</h1>
        <p className="mt-1 text-sm text-muted">
          Lancez un cas fourni ou déposez un dossier (claim.json + photos + devis). Chaque décision cite les preuves qui la justifient.
        </p>
      </header>
      {error && <ErrorBox message={error} />}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <CaseTable title="Cas obligatoires (CLM-SYN)" hint="Jeu de développement — étiquettes visibles"
            cases={group('dev')} busy={busy} onRun={run} />
          <CaseTable title="Jeu de test séparé (TST)" hint="Jamais utilisé pour régler les règles"
            cases={group('test')} busy={busy} onRun={run} />
        </div>

        <div className="space-y-6">
          <Card title="Déposer un dossier">
            <p className="mb-3 text-sm text-muted">
              Sélectionnez tous les fichiers du dossier, y compris <code className="font-mono text-xs">claim.json</code>.
              Un fichier manquant ou illisible est signalé, jamais ignoré.
            </p>
            <input ref={fileInput} type="file" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
            <button onClick={() => fileInput.current?.click()} disabled={busy !== null}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-stone-400 px-3 py-6 text-sm text-ink hover:bg-stone-50 disabled:opacity-50">
              {busy === 'upload' ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
              Choisir les fichiers
            </button>
          </Card>

          <Card title="Traitements récents">
            {runs.length === 0 ? <p className="text-sm text-muted">Aucun traitement pour l'instant.</p> : (
              <ul className="divide-y divide-line">
                {runs.slice(0, 8).map((r) => (
                  <li key={r.run_id}>
                    <button onClick={() => onOpen(r.run_id)} className="flex w-full items-center justify-between py-2 text-left hover:opacity-80">
                      <span className="font-mono text-xs">{r.claim_id}</span>
                      <Badge t={routeTone(r.route)}>{ROUTE_LABEL[r.route]}</Badge>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}

function CaseTable({ title, hint, cases, busy, onRun }: {
  title: string; hint: string; cases: CaseInfo[]; busy: string | null; onRun: (id: string) => void
}) {
  return (
    <Card title={title} aside={<span className="text-xs text-muted">{hint}</span>}>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-muted">
            <th className="pb-2 font-medium">Dossier</th><th className="pb-2 font-medium">Scénario</th>
            <th className="pb-2 font-medium">Attendu</th><th />
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {cases.map((c) => (
            <tr key={c.case_id}>
              <td className="whitespace-nowrap py-2 pr-3 font-mono text-xs">{c.case_id}</td>
              <td className="py-2 pr-3 text-stone-700">{c.title}</td>
              <td className="py-2 pr-3">{c.expected_route && <Badge t={routeTone(c.expected_route)}>{ROUTE_LABEL[c.expected_route]}</Badge>}</td>
              <td className="py-2 text-right">
                <button onClick={() => onRun(c.case_id)} disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 rounded bg-ink px-2.5 py-1 text-xs font-medium text-white hover:bg-accent disabled:opacity-40">
                  {busy === c.case_id ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} Traiter
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

