import { Expand, Minus, Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PhotoWithBoxes, detectionsOf } from '../components/viewer'
import type { DossierAttachment, Evidence, RunDetail } from '../types'
import { Fold, Tech } from './kit'

const REGION_FR: Record<string, string> = { front: 'avant', rear: 'arrière', side: 'côté', left: 'gauche', right: 'droite', roof: 'toit', windshield: 'pare-brise' }
const SEV_FR: Record<string, string> = { minor: 'Légers', moderate: 'Moyens', severe: 'Importants', none: 'Aucun' }
const size = (n?: number | null) => (n == null ? '' : n > 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} Mo` : n > 1e3 ? `${Math.round(n / 1e3)} Ko` : `${n} o`)
const ext = (name: string) => name.split('.').pop()?.toUpperCase() ?? ''
const Z = [0.5, 0.75, 1, 1.5, 2, 3]
const ic = { size: 18, strokeWidth: 1.75 }

/** A photo shown on a quiet stage, with zoom, a full-screen view and what VeriClaim read in it. */
export function PhotoStage({ run, a, url, evs }: { run: RunDetail; a: DossierAttachment; url: string; evs: Evidence[] }) {
  const [z, setZ] = useState(2)
  const [full, setFull] = useState(false)
  const det = detectionsOf(evs)
  const dmg = evs.find((e) => e.attributes.kind === 'damage_assessment')
  const seen: string[] = dmg?.attributes.regions ?? []
  const declared = run.result.evidence_store.evidences.find((e) => e.attributes.kind === 'declared_area')
  const declRegions: string[] = declared?.attributes.regions ?? []
  const match = !seen.length || !declRegions.length ? null : seen.some((r) => declRegions.includes(r))

  useEffect(() => {
    if (!full) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [full])

  const tool = 'press hov-g grid h-8 w-8 place-items-center rounded-md text-navy disabled:opacity-35'
  return (
    <figure className="card overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold">{a.name}</p>
          <p className="text-[13px] text-muted">Photo · {ext(a.name)}{a.size ? ` · ${size(a.size)}` : ''}</p>
        </div>
        <div className="flex items-center gap-0.5 rounded-md bg-canvas p-0.5">
          <button type="button" aria-label="Réduire" title="Réduire" className={tool} disabled={z === 0} onClick={() => setZ(z - 1)}><Minus {...ic} /></button>
          <button type="button" title="Taille réelle" onClick={() => setZ(2)} className="num h-8 min-w-12 rounded-md px-1 text-[13px] font-bold text-ink-2 hover:bg-white">{Math.round(Z[z] * 100)}&nbsp;%</button>
          <button type="button" aria-label="Agrandir" title="Agrandir" className={tool} disabled={z === Z.length - 1} onClick={() => setZ(z + 1)}><Plus {...ic} /></button>
        </div>
        <button type="button" aria-label="Plein écran" title="Plein écran" className={tool} onClick={() => setFull(true)}><Expand {...ic} /></button>
      </div>

      <div className="stage relative max-h-[calc(100vh-300px)] min-h-72 overflow-auto">
        <div className="grid min-h-72 place-items-center p-8" style={{ width: Z[z] > 1 ? `${Z[z] * 100}%` : undefined }}>
          <button type="button" onClick={() => setFull(true)} aria-label="Voir en plein écran" className="block cursor-zoom-in rounded-md bg-white p-2 shadow-[0_0_0_1px_rgba(20,27,45,.06),0_8px_24px_-8px_rgba(7,35,88,.25)]"
            style={{ width: `${Math.min(Z[z], 1) * 100}%`, maxWidth: Z[z] > 1 ? 'none' : 560 }}>
            <PhotoWithBoxes url={url} detections={det} className="w-full rounded-[3px] bg-white" />
          </button>
        </div>
      </div>

      {dmg && (
        <Fold title="Ce que VeriClaim y a lu" defaultOpen className="border-t border-line">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-[15px]">
            <dt className="text-muted">Dommages</dt>
            <dd>{dmg.attributes.damage_visible === false ? 'Aucun dommage visible' : `${SEV_FR[dmg.attributes.severity] ?? '—'}${seen.length ? `, ${seen.map((r) => REGION_FR[r] ?? r).join(' et ')}` : ''}`}</dd>
            {typeof dmg.attributes.damage_area_ratio === 'number' && <><dt className="text-muted">Surface touchée</dt><dd className="num">{Math.round(dmg.attributes.damage_area_ratio * 100)}&nbsp;% de l’image</dd></>}
            {declared && <>
              <dt className="text-muted">Déclaré</dt>
              <dd className={match === false ? 'text-warn-ink' : ''}>
                « {declared.attributes.text} »
                {match === false && <span className="ml-2 rounded-full bg-warn-bg px-2 py-px text-[13px] ring-1 ring-warn-line ring-inset">ne correspond pas</span>}
                {match === true && <span className="ml-2 rounded-full bg-selected px-2 py-px text-[13px] text-navy">concorde</span>}
              </dd>
            </>}
          </dl>
          <Tech>{dmg.evidence_id} · {dmg.attributes.method} · confiance {dmg.confidence}</Tech>
        </Fold>
      )}

      {full && (
        <div role="dialog" aria-modal="true" aria-label={a.name} onClick={() => setFull(false)}
          className="fade-in fixed inset-0 z-50 grid place-items-center bg-[rgba(4,23,61,.82)] p-10">
          <button type="button" aria-label="Fermer" onClick={() => setFull(false)} className="press absolute top-4 right-4 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"><X size={20} strokeWidth={1.75} /></button>
          <div onClick={(e) => e.stopPropagation()} className="max-h-full max-w-[min(1100px,100%)] rounded-lg bg-white p-3 shadow-2xl">
            <PhotoWithBoxes url={url} detections={det} className="max-h-[80vh] w-full rounded bg-white" />
            <p className="mt-2 px-1 text-[13px] text-muted">{a.name} · Échap pour fermer</p>
          </div>
        </div>
      )}
    </figure>
  )
}
