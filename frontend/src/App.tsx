import { useState } from 'react'
import { Toaster } from 'sonner'
import CasesPage from './pages/CasesPage'
import Claim from './pages/Claim'
import Home from './pages/Home'
import NewClaim from './pages/NewClaim'
import ProjectReport from './pages/ProjectReport'
import Queue from './pages/Queue'
import Reliability from './pages/Reliability'
import ReportPage from './pages/ReportPage'
import RunPage from './pages/RunPage'
import { href, useHandler, useRoute } from './lib/router'
import { Logo, useDemo } from './ui/kit'

const NAV = [
  { name: 'dashboard', label: 'Accueil' },
  { name: 'queue', label: 'Dossiers' },
  { name: 'cases', label: 'Nouveau dossier' },
  { name: 'metrics', label: 'Fiabilité' },
  { name: 'project', label: 'Rapport du projet' },
] as const

export default function App() {
  const route = useRoute()
  const [demo, setDemo] = useDemo()
  if (route.name === 'report') return <ReportPage runId={route.runId} />
  const active = route.name === 'run' || route.name === 'tech' ? 'queue' : route.name === 'tools' ? 'cases' : route.name

  return (
    <div className="flex min-h-screen flex-col">
      <header className="no-print sticky top-0 z-30 bg-navy text-white">
        <div className="flex min-h-16 flex-wrap items-center gap-x-8 gap-y-2 px-8">
          <a href="#/" className="flex items-center gap-2.5" aria-label="VeriClaim, accueil">
            <Logo ring />
            <span className="flex flex-col leading-tight"><span className="text-lg font-bold">VeriClaim</span><span className="text-xs text-demo-soft">Gestion des sinistres auto</span></span>
          </a>
          <nav aria-label="Navigation principale" className="flex flex-wrap gap-1">
            {NAV.map((n) => (
              <a key={n.name} href={href({ name: n.name })} aria-current={active === n.name ? 'page' : undefined}
                className={`flex h-9 items-center whitespace-nowrap rounded-md px-3 text-[15px] ${active === n.name ? 'bg-white/15 font-bold text-white' : 'text-demo-soft hover:bg-white/10 hover:text-white'}`}>
                {n.label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-4">
            <Handler />
            <button type="button" onClick={() => setDemo(!demo)} aria-pressed={demo}
              className={`press h-9 rounded-md px-3.5 text-sm font-bold ${demo ? 'bg-white text-navy' : 'text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,.5)] hover:bg-white/10'}`}>
              Démo
            </button>
          </div>
        </div>
      </header>
      <div className="no-print border-b border-[#F0DDB0] bg-warn-bg px-4 py-1.5 text-center text-[13px] text-warn-ink">
        Prototype, données entièrement fictives. Équipe OBORO, HackShield 2026.
      </div>
      {demo && (
        <div role="status" className="no-print flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 bg-navy-2 px-8 py-2 text-sm text-white">
          <span className="h-2 w-2 rounded-full bg-red" /><strong>Mode démo</strong>
          <span className="flex-1 text-demo-soft">Les couches techniques sont visibles : routes, scores, identifiants de preuves, trace.</span>
          <button type="button" onClick={() => setDemo(false)} className="press h-[30px] rounded-md bg-white/10 px-3 font-bold hover:bg-white/20">Quitter le mode démo</button>
        </div>
      )}
      <main className="flex flex-1 flex-col">
        {route.name === 'dashboard' && <Home />}
        {route.name === 'queue' && <Queue />}
        {route.name === 'run' && <Claim key={route.runId} runId={route.runId} />}
        {route.name === 'cases' && <NewClaim />}
        {route.name === 'metrics' && <Reliability />}
        {route.name === 'project' && <div className="mx-auto w-full max-w-7xl px-8 py-8"><ProjectReport /></div>}
        {route.name === 'tech' && <div className="mx-auto w-full max-w-7xl px-8 py-8"><RunPage runId={route.runId} /></div>}
        {route.name === 'tools' && <div className="mx-auto w-full max-w-7xl px-8 py-8"><CasesPage /></div>}
      </main>
      <Toaster position="bottom-right" toastOptions={{ style: { fontFamily: 'Arial, Helvetica, sans-serif', borderRadius: 8 } }} />
    </div>
  )
}

function Handler() {
  const [name, setName] = useHandler()
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState(name)
  const initials = name.replace(/\./g, '').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
  return edit ? (
    <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) setName(v.trim()); setEdit(false) }}>
      <label className="sr-only" htmlFor="handler">Nom du gestionnaire</label>
      <input id="handler" autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={() => setEdit(false)}
        className="h-9 w-40 rounded-md bg-white/10 px-2 text-[15px] text-white ring-1 ring-white/30 outline-none" />
    </form>
  ) : (
    <button type="button" onClick={() => { setV(name); setEdit(true) }} title="Changer de gestionnaire"
      className="flex max-w-[220px] items-center gap-2 rounded-md px-1 py-1 text-[15px] hover:bg-white/10">
      <span aria-hidden="true" className="grid h-7 w-7 flex-none place-items-center rounded-full bg-white/15 text-xs font-bold">{initials}</span>
      <span className="truncate">{name}</span>
    </button>
  )
}
