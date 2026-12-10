import { ShieldCheck, UserRound } from 'lucide-react'
import { useState } from 'react'
import CasesPage from './pages/CasesPage'
import Dashboard from './pages/Dashboard'
import MetricsPage from './pages/MetricsPage'
import ProjectReport from './pages/ProjectReport'
import ReportPage from './pages/ReportPage'
import ReviewQueue from './pages/ReviewQueue'
import RunPage from './pages/RunPage'
import { href, useHandler, useRoute } from './lib/router'

const NAV = [
  { name: 'dashboard', label: 'Tableau de bord' },
  { name: 'queue', label: 'Dossiers' },
  { name: 'cases', label: 'Nouveau dossier' },
  { name: 'metrics', label: 'Fiabilité' },
  { name: 'project', label: 'Rapport du projet' },
] as const

export default function App() {
  const route = useRoute()
  if (route.name === 'report') return <ReportPage runId={route.runId} />
  const active = route.name === 'run' ? 'queue' : route.name

  return (
    <div className="flex min-h-screen flex-col">
      <header className="no-print sticky top-0 z-30 bg-navy text-white shadow-sm">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:gap-8 sm:px-6">
          <a href="#/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20"><ShieldCheck size={18} /></span>
            <span className="hidden leading-tight sm:block">
              <span className="block text-[15px] font-semibold tracking-tight">VeriClaim</span>
              <span className="block text-[11px] text-blue-100/80">Gestion des sinistres auto</span>
            </span>
          </a>
          <nav className="flex gap-1 overflow-x-auto">
            {NAV.map((n) => (
              <a key={n.name} href={href({ name: n.name })}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  active === n.name ? 'bg-white/15 text-white' : 'text-blue-100/80 hover:bg-white/10 hover:text-white'}`}>
                {n.label}
              </a>
            ))}
          </nav>
          <HandlerBadge />
        </div>
      </header>
      <div className="no-print border-b border-amber-200 bg-amber-50 text-center text-xs text-amber-900">
        <div className="mx-auto max-w-7xl px-4 py-1">Prototype, données entièrement fictives. Équipe OBORO, HackShield 2026.</div>
      </div>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        {route.name === 'dashboard' && <Dashboard />}
        {route.name === 'cases' && <CasesPage />}
        {route.name === 'run' && <RunPage key={route.runId} runId={route.runId} />}
        {route.name === 'queue' && <ReviewQueue />}
        {route.name === 'metrics' && <MetricsPage />}
        {route.name === 'project' && <ProjectReport />}
      </main>
    </div>
  )
}

function HandlerBadge() {
  const [name, setName] = useHandler()
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState(name)
  return (
    <div className="ml-auto hidden items-center gap-2 text-sm md:flex">
      <UserRound size={16} className="text-blue-100/80" />
      {edit ? (
        <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) setName(v.trim()); setEdit(false) }}>
          <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={() => setEdit(false)}
            className="w-36 rounded-lg bg-white/10 px-2 py-1 text-sm text-white ring-1 ring-white/30 outline-none" />
        </form>
      ) : (
        <button onClick={() => { setV(name); setEdit(true) }} title="Changer de gestionnaire" className="rounded-lg px-2 py-1 hover:bg-white/10">
          {name}
        </button>
      )}
    </div>
  )
}
