import { Camera, Download, FileQuestion, FileText, Mic, RotateCw, ScanLine, Send, Square, ZoomIn, ZoomOut } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { api } from '../api'
import { KIND_LABEL, SEVERITY_LABEL } from '../lib/labels'
import { useHandler } from '../lib/router'
import type { DossierAttachment, Evidence, Note, RunDetail } from '../types'
import { Badge, Button, dateFr } from './ui'

export type Detection = {
  label: string; part_label: string | null; severity: string; confidence: number; confirmed: boolean
  box: [number, number, number, number]
}

const SEV_COLOR: Record<string, string> = { minor: '#d97706', moderate: '#ea580c', severe: '#b42318' }

/** A photo with the damage the models found drawn on it (boxes are in 0-1 image coordinates). */
export function PhotoWithBoxes({ url, detections, className = '', show = true }: {
  url: string; detections?: Detection[]; className?: string; show?: boolean
}) {
  return (
    <div className={`relative inline-block overflow-hidden bg-slate-50 ${className}`}>
      <img src={url} alt="" className="block max-h-[inherit] w-full object-contain" />
      {show && detections?.map((d, i) => {
        const [x1, y1, x2, y2] = d.box
        const c = SEV_COLOR[d.severity] ?? '#b42318'
        return (
          <div key={i} className="absolute rounded-md" style={{
            left: `${x1 * 100}%`, top: `${y1 * 100}%`, width: `${(x2 - x1) * 100}%`, height: `${(y2 - y1) * 100}%`,
            border: `2px solid ${c}`, boxShadow: '0 0 0 1px rgba(255,255,255,.7)' }}>
            <span className="absolute -top-px left-0 -translate-y-full whitespace-nowrap rounded-t-md px-1.5 py-0.5 text-[10.5px] font-medium text-white"
              style={{ background: c }}>
              {d.label}{d.part_label ? `, ${d.part_label}` : ''}
            </span>
          </div>
        )
      })}
    </div>
  )
}

export const KIND_ICON: Record<string, ReactNode> = {
  image: <Camera size={15} />, document: <FileText size={15} />, transcript: <Mic size={15} />,
  scan: <ScanLine size={15} />, missing: <FileQuestion size={15} />, unsupported: <FileQuestion size={15} />,
}

export const findingsFor = (run: RunDetail, name: string) =>
  run.result.evidence_store.evidences.filter((e) => e.attributes.file === name && e.attributes.kind !== 'transcript_text')

export function detectionsOf(evs: Evidence[]): Detection[] | undefined {
  return evs.find((e) => e.attributes.kind === 'damage_assessment')?.attributes.detections
}

export function DocumentViewer({ run, initial, notes, onNote }: {
  run: RunDetail; initial: string; notes: Note[]; onNote: (n: Note) => void
}) {
  const atts = run.dossier?.attachments ?? []
  const [current, setCurrent] = useState(initial)
  const [zoom, setZoom] = useState(1)
  const [rot, setRot] = useState(0)
  const [boxes, setBoxes] = useState(true)
  const a = atts.find((x) => x.name === current) ?? atts[0]
  if (!a) return <p className="p-5 text-sm text-muted">Aucune pièce dans ce dossier.</p>
  const url = api.fileUrl(run.run_id, a.name)
  const evs = findingsFor(run, a.name)
  const det = detectionsOf(evs)
  const isPic = (a.kind === 'image' || a.kind === 'scan') && a.size
  const pick = (n: string) => { setCurrent(n); setZoom(1); setRot(0) }

  return (
    <div className="grid min-h-[78vh] lg:grid-cols-[220px_1fr_320px]">
      <nav className="border-b border-line bg-slate-50/60 p-3 lg:border-r lg:border-b-0">
        <div className="mb-2 px-2 text-xs font-medium text-muted">{atts.length} pièce(s)</div>
        <ul className="space-y-1">
          {atts.map((x) => {
            const n = notes.filter((k) => k.document === x.name).length
            return (
              <li key={x.name}>
                <button onClick={() => pick(x.name)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm transition ${x.name === a.name ? 'bg-white font-medium shadow-sm ring-1 ring-line' : 'text-slate-600 hover:bg-white'}`}>
                  <span className="text-muted">{KIND_ICON[x.kind] ?? <FileText size={15} />}</span>
                  <span className="min-w-0 flex-1 truncate">{x.name}</span>
                  {n > 0 && <span className="rounded-full bg-brand-soft px-1.5 text-[11px] text-brand">{n}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      </nav>

      <div className="flex min-w-0 flex-col">
        <div className="flex flex-wrap items-center gap-1 border-b border-line px-3 py-2">
          <Badge>{KIND_LABEL[a.kind] ?? a.kind}</Badge>
          {isPic && <>
            <Button variant="ghost" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} title="Dézoomer"><ZoomOut size={16} /></Button>
            <span className="w-12 text-center text-xs tabular text-muted">{Math.round(zoom * 100)} %</span>
            <Button variant="ghost" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} title="Zoomer"><ZoomIn size={16} /></Button>
            <Button variant="ghost" onClick={() => setRot((r) => (r + 90) % 360)} title="Pivoter"><RotateCw size={16} /></Button>
            {det && det.length > 0 && (
              <Button variant="ghost" onClick={() => setBoxes(!boxes)}><Square size={15} /> {boxes ? 'Masquer' : 'Afficher'} les dommages</Button>
            )}
          </>}
          {a.size && <a href={url} download={a.name} className="ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm text-muted hover:bg-slate-100 hover:text-ink">
            <Download size={15} /> Télécharger</a>}
        </div>
        <div className="flex-1 overflow-auto bg-slate-100/70 p-4">
          {!a.size ? <p className="text-sm text-muted">{a.kind === 'missing' ? 'Ce fichier est absent du dossier.' : 'Aperçu indisponible.'}</p>
            : isPic ? (
              <div className="flex min-h-full items-start justify-center">
                <div style={{ width: `${zoom * 100}%`, transform: `rotate(${rot}deg)`, transformOrigin: 'center', transition: 'width .15s' }}>
                  <PhotoWithBoxes url={url} detections={det} show={boxes} className="rounded-lg shadow" />
                </div>
              </div>
            ) : a.media_type === 'application/pdf' ? (
              <iframe title={a.name} src={url} className="h-[70vh] w-full rounded-lg border border-line bg-white" />
            ) : a.text ? (
              <pre className="mx-auto max-w-2xl whitespace-pre-wrap rounded-lg bg-white p-6 text-sm leading-relaxed shadow-sm">{a.text}</pre>
            ) : <p className="text-sm text-muted">Aperçu indisponible pour ce format.</p>}
        </div>
      </div>

      <aside className="space-y-5 border-t border-line p-4 lg:border-t-0 lg:border-l">
        <Findings a={a} evs={evs} det={det} />
        <DocNotes run={run} doc={a.name} notes={notes.filter((n) => n.document === a.name)} onNote={onNote} />
      </aside>
    </div>
  )
}

function Findings({ a, evs, det }: { a: DossierAttachment; evs: Evidence[]; det?: Detection[] }) {
  return (
    <section>
      <h4 className="text-sm font-semibold">Ce que VeriClaim y a lu</h4>
      {a.note && <p className="mt-1 text-xs text-muted">{a.note}</p>}
      {evs.length === 0 ? <p className="mt-2 text-sm text-muted">Rien n'a été extrait de cette pièce : à vérifier à l'écran.</p> : (
        <ul className="mt-2 space-y-2">
          {evs.slice(0, 6).map((e) => <li key={e.evidence_id} className="text-sm leading-relaxed text-slate-700">{e.claim}</li>)}
        </ul>
      )}
      {det && det.length > 0 && (
        <table className="data-table mt-3 overflow-hidden rounded-xl border border-line text-xs">
          <thead><tr><th className="px-2 py-1.5">Dommage</th><th className="px-2 py-1.5">Pièce</th><th className="px-2 py-1.5">Gravité</th></tr></thead>
          <tbody>{det.map((d, i) => (
            <tr key={i}>
              <td className="px-2 py-1.5">{d.label}{d.confirmed && <span title="vu par les deux modèles"> ✓</span>}</td>
              <td className="px-2 py-1.5">{d.part_label ?? '—'}</td>
              <td className="px-2 py-1.5">{SEVERITY_LABEL[d.severity] ?? d.severity}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      {det && det.length > 0 && <p className="mt-1.5 text-[11px] leading-snug text-muted">Repérage automatique, à confirmer à l'œil. La gravité est estimée d'après la surface touchée, pas un chiffrage.</p>}
    </section>
  )
}

export function DocNotes({ run, doc, notes, onNote, placeholder }: {
  run: RunDetail; doc: string | null; notes: Note[]; onNote: (n: Note) => void; placeholder?: string
}) {
  const [handler] = useHandler()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const send = async () => {
    if (!text.trim()) return
    setBusy(true); setErr(null)
    try { onNote(await api.note(run.run_id, { author: handler, text, document: doc })); setText('') } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }
  return (
    <section>
      <h4 className="text-sm font-semibold">{doc ? 'Notes sur cette pièce' : 'Notes du dossier'}</h4>
      {notes.length === 0 ? <p className="mt-1 text-sm text-muted">Aucune note.</p> : (
        <ul className="mt-2 space-y-2">
          {notes.map((n) => (
            <li key={n.id} className="rounded-xl bg-amber-50/70 px-3 py-2 text-sm ring-1 ring-amber-100">
              <p className="whitespace-pre-wrap leading-relaxed">{n.text}</p>
              <p className="mt-1 text-[11px] text-muted">{n.author}, {dateFr(n.at, true)}{!doc && n.document ? `, sur ${n.document}` : ''}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 rounded-xl bg-white ring-1 ring-line focus-within:ring-2 focus-within:ring-brand">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send() }}
          placeholder={placeholder ?? 'Ajouter une note'}
          className="block w-full resize-none rounded-t-xl bg-transparent px-3 pt-2 text-sm outline-none" />
        <div className="flex items-center justify-between gap-2 px-2 pb-2">
          <span className="pl-1 text-[11px] text-muted">Ctrl + Entrée</span>
          <Button onClick={send} disabled={busy || !text.trim()} className="px-3 py-1.5"><Send size={14} /> Ajouter</Button>
        </div>
      </div>
      {err && <p className="mt-1 text-xs text-redpen">{err}</p>}
    </section>
  )
}
