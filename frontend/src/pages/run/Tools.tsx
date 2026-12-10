import { FlaskConical, Loader2, ShieldCheck, ShieldX, Wand2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../../api'
import { Badge, Button, ErrorBox, Modal } from '../../components/ui'
import { navigate } from '../../lib/router'
import type { Degradation, RunDetail, TamperResult } from '../../types'

const TAMPERS = [
  { mode: 'invented_citation', label: 'Citer une preuve inventée', hint: 'ajoute « un expert agréé confirme les dommages » avec une preuve qui n’existe pas' },
  { mode: 'certainty_wording', label: 'Affirmer la fraude', hint: 'ajoute « la fraude est avérée » à l’explication' },
  { mode: 'unsupported_coverage', label: 'Forcer « couvert » automatique', hint: 'passe la décision en couverture automatique sans les preuves exigées' },
]

export default function Tools({ run, caseId }: { run: RunDetail; caseId: string }) {
  const [open, setOpen] = useState<'degrade' | 'tamper' | null>(null)
  return (
    <div className="no-print flex gap-2">
      <Button variant="secondary" onClick={() => setOpen('degrade')}><Wand2 size={15} /> Dégrader ce dossier</Button>
      <Button variant="secondary" onClick={() => setOpen('tamper')}><FlaskConical size={15} /> Tester le validateur</Button>
      <Modal open={open === 'degrade'} onClose={() => setOpen(null)} title="Dégrader ce dossier">
        <Degrade caseId={caseId} />
      </Modal>
      <Modal open={open === 'tamper'} onClose={() => setOpen(null)} title="Tester le validateur de citations">
        <Tamper run={run} />
      </Modal>
    </div>
  )
}

function Degrade({ caseId }: { caseId: string }) {
  const [list, setList] = useState<Degradation[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { api.degradations().then(setList).catch((e) => setError(e.message)) }, [])
  const go = async (key: string) => {
    setBusy(key); setError(null)
    try { navigate({ name: 'run', runId: (await api.degrade(caseId, key)).run_id }) } catch (e: any) { setError(e.message); setBusy(null) }
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Une copie du dossier {caseId} est abîmée puis analysée. Les fichiers d'origine ne changent pas.
        Le résultat attendu est indiqué : vérifiez que VeriClaim ne prend jamais de décision automatique sur un dossier abîmé.</p>
      {error && <ErrorBox message={error} />}
      <ul className="divide-y divide-line rounded-lg border border-line">
        {list.map((d) => (
          <li key={d.key}>
            <button onClick={() => go(d.key)} disabled={busy !== null}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50 disabled:opacity-60">
              <span className="text-sm font-medium">{d.label}</span>
              <span className="flex items-center gap-2">
                <Badge>attendu : {d.expected}</Badge>
                {busy === d.key && <Loader2 size={15} className="animate-spin text-brand" />}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Tamper({ run }: { run: RunDetail }) {
  const [res, setRes] = useState<Record<string, TamperResult>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const go = async (mode: string) => {
    setBusy(mode); setError(null)
    try { const r = await api.tamper(run.run_id, mode); setRes((p) => ({ ...p, [mode]: r })) } catch (e: any) { setError(e.message) }
    setBusy(null)
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">On falsifie volontairement la décision de ce dossier, puis on la soumet au validateur qui contrôle
        toute décision avant qu'elle sorte. Rien n'est enregistré.</p>
      {error && <ErrorBox message={error} />}
      {TAMPERS.map((t) => {
        const r = res[t.mode]
        return (
          <div key={t.mode} className="rounded-lg border border-line p-4">
            <div className="flex items-center justify-between gap-3">
              <div><div className="text-sm font-medium">{t.label}</div><div className="text-xs text-muted">{t.hint}</div></div>
              <Button variant="secondary" onClick={() => go(t.mode)} disabled={busy !== null}>
                {busy === t.mode ? <Loader2 size={15} className="animate-spin" /> : null} Essayer
              </Button>
            </div>
            {r && (
              <div className={`mt-3 rounded-lg px-3 py-2 text-sm ${r.valid ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900'}`}>
                <div className="flex items-center gap-1.5 font-medium">
                  {r.valid ? <ShieldX size={15} /> : <ShieldCheck size={15} />} {r.valid ? 'Acceptée' : 'Rejetée par le validateur'}
                </div>
                {r.errors.length > 0 && <ul className="mt-1 list-disc pl-5 font-mono text-[11.5px]">{r.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
                {!r.valid && <p className="mt-1 text-xs">Le dossier aurait été envoyé en revue humaine (état citation_invalid).</p>}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
