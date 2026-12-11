import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { api } from '../api'
import { plural } from '../lib/format'
import { ROUTE_SHORT, STEP_LABEL } from '../lib/labels'
import { href, navigate } from '../lib/router'
import { useData } from '../lib/useData'
import type { RunDetail } from '../types'
import { IconOk, Primary, Secondary, Tech, useDemo } from '../ui/kit'

const STEPS = ['intake_validation', 'form_agent', 'image_agent', 'policy_agent', 'pdf_agent', 'completeness_check', 'fraud_aggregator', 'contract_reasoner', 'coherence_auditor', 'schema_validation', 'arbiter']
const kindOf = (f: File) => (f.name === 'claim.json' ? 'Déclaration' : f.type.startsWith('image/') || /\.svg$/i.test(f.name) ? 'Photo' : /pdf|txt/i.test(f.name) ? 'Document' : 'Autre')
const size = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(n / 1e3))} Ko`)

export default function NewClaim() {
  const cases = useData(() => api.cases())
  const [demo] = useDemo()
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const add = (l: FileList | null) => l && setFiles((f) => [...f, ...Array.from(l)].slice(0, 10))

  const open = (r: RunDetail) => {
    toast.success(`Dossier ${r.claim_id} analysé`, { description: `${ROUTE_SHORT[r.route]} · ${plural(r.result.trace.length, 'étape', 'étapes')} en ${(r.result.latency_ms / 1000).toFixed(1).replace('.', ',')} s` })
    navigate({ name: 'run', runId: r.run_id })
  }
  const analyse = async () => {
    setBusy('upload')
    try { open(await api.upload(files)) } catch (e: any) { toast.error(e.message) }
    setBusy(null)
  }
  const example = async (id: string) => {
    setBusy(id)
    try { open(await api.runCase(id)) } catch (e: any) { toast.error(e.message) }
    setBusy(null)
  }
  const has = (k: string) => files.some((f) => kindOf(f) === k)
  const examples = (cases.data ?? []).filter((c) => c.split === 'kit' || c.split === 'dev')

  return (
    <div className="mx-auto w-full max-w-[1100px] px-8 pt-8 pb-16">
      <h1 className="text-[34px] leading-tight font-bold text-navy">Nouveau dossier</h1>
      <p className="mt-1.5 max-w-[760px] text-[17px] text-ink-2">Déposez les pièces d’un sinistre : VeriClaim les lit, les compare au contrat et propose une décision.</p>
      <div className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
        <div className="card p-6">
          <div onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files) }}
            className={`rounded-md p-7 text-center ${over ? 'bg-selected shadow-[inset_0_0_0_2px_var(--color-navy)]' : 'bg-paper shadow-[inset_0_0_0_2px_var(--color-line-strong)]'}`}>
            <svg width="36" height="36" viewBox="0 0 20 20" fill="none" stroke="var(--color-navy)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mx-auto"><path d="M10 13V4M6.5 7.5L10 4l3.5 3.5" /><path d="M4 12v3.5h12V12" /></svg>
            <p className="mt-2 font-bold">Glissez les fichiers ici ou <button type="button" onClick={() => input.current?.click()} className="text-navy underline underline-offset-4">choisissez-les</button></p>
            <p className="mt-1 text-[13px] text-muted">claim.json, photos (JPG, PNG, SVG), devis (PDF ou texte) · 10 fichiers, 15 Mo chacun au plus</p>
            <input ref={input} type="file" multiple className="sr-only" onChange={(e) => add(e.target.files)} />
          </div>
          {files.length > 0 && (
            <ul className="mt-4">
              {files.map((f, i) => (
                <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-t border-line py-2.5 text-[15px]">
                  <span className="min-w-0 truncate"><b>{f.name}</b> <span className="text-muted">· {kindOf(f)}</span></span>
                  <span className="num text-[13px] text-muted">{size(f.size)}</span>
                  <button type="button" onClick={() => setFiles((l) => l.filter((_, k) => k !== i))} className="text-[13px] text-navy underline">Retirer</button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 rounded-md bg-selected px-3.5 py-3 text-sm">
            <b>Pièces obligatoires (C-03) :</b> déclaration {has('Déclaration') ? '✓' : '—'} · photo du dommage {has('Photo') ? '✓' : '—'} · devis {has('Document') ? '✓' : '—'}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Primary onClick={analyse} disabled={!files.length || !!busy}>{busy === 'upload' ? 'Analyse en cours…' : 'Analyser le dossier'}</Primary>
            <span className="text-[13px] text-muted">Une pièce manquante ou illisible est signalée, jamais ignorée.</span>
          </div>
          {busy && (
            <ol className="mt-5 grid gap-x-6 gap-y-1 border-t border-line pt-4 sm:grid-cols-2" aria-live="polite">
              {STEPS.map((s) => <li key={s} className="flex items-center gap-2 text-sm text-ink-2"><span className="text-muted"><IconOk /></span>{STEP_LABEL[s]}<Tech>{s}</Tech></li>)}
            </ol>
          )}
        </div>
        <aside className="space-y-4">
          <div className="card p-5">
            <h2 className="font-bold">Ou partir d’un exemple</h2>
            <p className="mt-1 mb-2 text-[13px] text-muted">Dossiers fictifs prêts à analyser.</p>
            {examples.map((c) => (
              <button key={c.case_id} type="button" onClick={() => example(c.case_id)} disabled={!!busy}
                className="hov-row block w-full border-t border-line px-1.5 py-2.5 text-left disabled:opacity-60">
                <b className="block text-[15px]">{(c.title ?? c.case_id).replace(/^./, (x) => x.toUpperCase())}</b>
                <span className="text-[13px] text-muted">{c.case_id}{c.expected_route ? ` · attendu : ${ROUTE_SHORT[c.expected_route].toLowerCase()}` : ''}{busy === c.case_id ? ' · analyse en cours…' : ''}</span>
              </button>
            ))}
          </div>
          {demo && (
            <div className="card p-5">
              <h2 className="font-bold">Outils de test</h2>
              <p className="mt-1 mb-3 text-[13px] text-muted">Abîmer un dossier, falsifier une décision : voir comment VeriClaim réagit.</p>
              <Secondary href={href({ name: 'tools' })}>Ouvrir les outils de test</Secondary>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
