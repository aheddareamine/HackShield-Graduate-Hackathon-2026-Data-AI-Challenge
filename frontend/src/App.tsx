import { ClipboardCheck, FolderOpen, Gauge } from 'lucide-react'
import { useState } from 'react'
import CasesPage from './pages/CasesPage'
import MetricsPage from './pages/MetricsPage'
import ReviewQueue from './pages/ReviewQueue'
import RunPage from './pages/RunPage'

export type View = { name: 'cases' } | { name: 'run'; runId: string } | { name: 'review' } | { name: 'metrics' }

const NAV = [
  { name: 'cases', label: 'Dossiers', icon: FolderOpen },
  { name: 'review', label: 'Revue', icon: ClipboardCheck },
  { name: 'metrics', label: 'Mesures', icon: Gauge },
] as const

export default function App() {
  const [view, setView] = useState<View>({ name: 'cases' })
  const open = (runId: string) => setView({ name: 'run', runId })
  const active = view.name === 'run' ? 'cases' : view.name

  return (
    <div className="flex min-h-full">
      <aside className="sticky top-0 flex h-screen self-start w-56 shrink-0 flex-col border-r border-line bg-ink text-stone-200">
        <div className="px-5 py-5">
          <div className="text-lg font-semibold tracking-tight text-white">VeriClaim</div>
          <div className="text-xs text-stone-400">Tri des sinistres auto · OBORO</div>
        </div>
        <nav className="flex flex-col gap-0.5 px-2">
          {NAV.map(({ name, label, icon: Icon }) => (
            <button key={name} onClick={() => setView({ name } as View)}
              className={`flex items-center gap-2.5 rounded px-3 py-2 text-left text-sm transition ${
                active === name ? 'bg-white/10 text-white' : 'text-stone-300 hover:bg-white/5'}`}>
              <Icon size={16} strokeWidth={1.75} /> {label}
            </button>
          ))}
        </nav>
        <div className="mt-auto px-5 py-4 text-[11px] leading-relaxed text-stone-400">
          Prototype · données synthétiques.<br />Aucune décision réelle d'assurance.
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-8 py-7">
        {view.name === 'cases' && <CasesPage onOpen={open} />}
        {view.name === 'run' && <RunPage runId={view.runId} onBack={() => setView({ name: 'cases' })} />}
        {view.name === 'review' && <ReviewQueue onOpen={open} />}
        {view.name === 'metrics' && <MetricsPage />}
      </main>
    </div>
  )
}
