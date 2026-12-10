import { Download, ExternalLink, FileText, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ErrorBox, dateFr } from '../components/ui'

type Outline = { pages: number; sections: { number: number; title: string; page: number }[]; updated: string; size_kb: number }
const URL_PDF = '/api/project-report'

export default function ProjectReport() {
  const [o, setO] = useState<Outline | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  useEffect(() => {
    fetch(`${URL_PDF}/outline`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('Rapport du projet introuvable'))))
      .then(setO).catch((e) => setError(e.message))
  }, [])
  if (error) return <ErrorBox message={error} />
  if (!o) return <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Chargement…</div>

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[280px_1fr]">
      <aside className="space-y-5 lg:sticky lg:top-24">
        <div>
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-navy text-white"><FileText size={20} /></span>
          <h1 className="mt-3 text-xl font-semibold tracking-tight">Rapport du projet</h1>
          <p className="mt-1 text-sm text-muted">VeriClaim, équipe OBORO. {o.pages} pages, mis à jour le {dateFr(o.updated)}.</p>
        </div>
        <div className="flex gap-2">
          <a href={URL_PDF} download="rapport-vericlaim-oboro.pdf"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-[#2563b8] to-brand px-3 py-2 text-sm font-medium text-white shadow-[0_1px_2px_rgba(13,43,78,.25),inset_0_1px_0_rgba(255,255,255,.18)] hover:to-navy-2">
            <Download size={15} /> Télécharger
          </a>
          <a href={URL_PDF} target="_blank" rel="noreferrer" title="Ouvrir en plein écran"
            className="inline-flex items-center justify-center rounded-xl bg-white px-3 py-2 text-sm shadow-[0_1px_2px_rgba(13,43,78,.08)] ring-1 ring-inset ring-line hover:bg-slate-50">
            <ExternalLink size={15} />
          </a>
        </div>
        <nav className="rounded-2xl border border-line bg-white p-2 shadow-[0_1px_2px_rgba(13,43,78,0.05)]">
          <div className="px-3 pt-2 pb-1 text-xs font-medium text-muted">Sommaire</div>
          <ol>
            {o.sections.map((s) => (
              <li key={s.number}>
                <button onClick={() => setPage(s.page)}
                  className={`flex w-full items-baseline gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition ${page === s.page ? 'bg-brand-soft text-brand' : 'text-slate-700 hover:bg-slate-50'}`}>
                  <span className="w-5 shrink-0 text-right text-xs tabular text-muted">{s.number}</span>
                  <span className="flex-1 leading-snug">{s.title}</span>
                  <span className="text-[11px] tabular text-muted">p. {s.page}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      </aside>
      <section className="overflow-hidden rounded-2xl bg-[#525a66] p-3 shadow-[0_8px_30px_rgba(13,43,78,0.18)] sm:p-5">
        <iframe key={page} title="Rapport du projet" src={`${URL_PDF}#page=${page}&view=FitH&navpanes=0`}
          className="h-[82vh] w-full rounded-lg bg-white" />
      </section>
    </div>
  )
}
