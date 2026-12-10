import { ShieldCheck } from 'lucide-react'
import CasesPage from './pages/CasesPage'
import MetricsPage from './pages/MetricsPage'
import ReviewQueue from './pages/ReviewQueue'
import RunPage from './pages/RunPage'
import { href, useRoute } from './lib/router'

const NAV = [
  { name: 'cases', label: 'Dossiers' },
  { name: 'review', label: 'File de revue' },
  { name: 'metrics', label: 'Mesures' },
] as const

export default function App() {
  const route = useRoute()
  const active = route.name === 'run' ? 'cases' : route.name

  return (
    <div className="flex min-h-screen flex-col">
      <header className="no-print sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:gap-8 sm:px-6">
          <a href="#/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white"><ShieldCheck size={18} /></span>
            <span className="hidden leading-tight sm:block">
              <span className="block text-[15px] font-semibold tracking-tight">VeriClaim</span>
              <span className="block text-[11px] text-muted">Tri des sinistres auto</span>
            </span>
          </a>
          <nav className="flex gap-1 overflow-x-auto">
            {NAV.map((n) => (
              <a key={n.name} href={href({ name: n.name })}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition ${
                  active === n.name ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-slate-100 hover:text-ink'}`}>
                {n.label}
              </a>
            ))}
          </nav>
          <span className="ml-auto hidden text-xs text-muted md:block">Prototype sur données fictives, équipe OBORO</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        {route.name === 'cases' && <CasesPage />}
        {route.name === 'run' && <RunPage key={route.runId} runId={route.runId} />}
        {route.name === 'review' && <ReviewQueue />}
        {route.name === 'metrics' && <MetricsPage />}
      </main>
    </div>
  )
}
