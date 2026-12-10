import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import type { Decision, Route } from '../types'

const tones = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-red-50 text-redpen ring-red-200',
  blue: 'bg-brand-soft text-brand ring-blue-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
} as const
export type Tone = keyof typeof tones

export function Badge({ children, t = 'neutral', className = '' }: { children: ReactNode; t?: Tone; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tones[t]} ${className}`}>
      {children}
    </span>
  )
}

export const routeTone = (r: Route): Tone => (r === 'automatic' ? 'green' : r === 'fraud_review' ? 'red' : 'amber')
export const decisionTone = (d: Decision): Tone => (d === 'covered' ? 'green' : d === 'not_covered' ? 'neutral' : 'amber')

export function Card({ title, subtitle, aside, children, className = '', pad = true }: {
  title?: ReactNode; subtitle?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; pad?: boolean
}) {
  return (
    <section className={`rounded-lg border border-line bg-white ${className}`}>
      {title && (
        <header className="flex items-start justify-between gap-3 px-5 pt-4 pb-1">
          <div>
            <h3 className="text-base font-semibold">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {aside}
        </header>
      )}
      <div className={pad ? 'px-5 pb-5 pt-3' : 'pt-3'}>{children}</div>
    </section>
  )
}

export function Button({ children, onClick, disabled, variant = 'primary', className = '', title }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: 'primary' | 'secondary' | 'ghost'; className?: string; title?: string
}) {
  const v = {
    primary: 'bg-brand text-white hover:bg-[#2249a3]',
    secondary: 'bg-white text-ink ring-1 ring-inset ring-line hover:bg-slate-50',
    ghost: 'text-muted hover:text-ink hover:bg-slate-100',
  }[variant]
  return (
    <button onClick={onClick} disabled={disabled} title={title}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${v} ${className}`}>
      {children}
    </button>
  )
}

export function ScoreBar({ value, threshold, className = '' }: { value: number; threshold?: number; className?: string }) {
  const color = threshold !== undefined && value >= threshold ? 'bg-redpen' : value >= 0.3 ? 'bg-amber-500' : 'bg-emerald-500'
  return (
    <div className={`relative h-2 w-full rounded-full bg-slate-100 ${className}`} aria-label={`score ${value.toFixed(2)}`}>
      <div className={`h-2 rounded-full ${color}`} style={{ width: `${Math.max(1.5, Math.min(1, value) * 100)}%` }} />
      {threshold !== undefined && (
        <div className="absolute -top-1 h-4 w-0.5 rounded bg-slate-700" style={{ left: `${threshold * 100}%` }} title={`seuil de revue ${threshold}`} />
      )}
    </div>
  )
}

export function ErrorBox({ message }: { message: string }) {
  return <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-redpen">{message}</div>
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>
}

export function Modal({ open, onClose, title, children, wide }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-6 animate-fade-in" onClick={onClose}>
      <div className={`mt-10 w-full ${wide ? 'max-w-5xl' : 'max-w-xl'} rounded-lg bg-white shadow-xl`} onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h3 className="font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-md p-1 text-muted hover:bg-slate-100 hover:text-ink" aria-label="Fermer"><X size={18} /></button>
        </header>
        <div className="p-5">{children}</div>
      </div>
    </div>
  )
}

export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/20 animate-fade-in" onClick={onClose}>
      <aside className="h-full w-full max-w-lg overflow-y-auto border-l border-line bg-white shadow-xl animate-slide-in" onClick={(e) => e.stopPropagation()}>
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-5 py-3.5">
          <div className="min-w-0 font-semibold">{title}</div>
          <button onClick={onClose} className="rounded-md p-1 text-muted hover:bg-slate-100 hover:text-ink" aria-label="Fermer"><X size={18} /></button>
        </header>
        <div className="p-5">{children}</div>
      </aside>
    </div>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-lg border border-line bg-white px-4 py-3">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular ${tone === 'good' ? 'text-emerald-700' : tone === 'bad' ? 'text-redpen' : ''}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  )
}

export const eur = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
export const pct = (v: number | null | undefined) => (v === null || v === undefined ? 'n/a' : `${Math.round(v * 100)} %`)
