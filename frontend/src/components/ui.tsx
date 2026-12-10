import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import type { Decision, Route } from '../types'

const tones = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
  green: 'bg-emerald-50 text-ok ring-emerald-200',
  amber: 'bg-amber-50 text-warn ring-amber-200',
  red: 'bg-red-50 text-redpen ring-red-200',
  blue: 'bg-brand-soft text-brand ring-blue-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
} as const
export type Tone = keyof typeof tones

export function Badge({ children, t = 'neutral', className = '' }: { children: ReactNode; t?: Tone; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tones[t]} ${className}`}>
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
    <section className={`overflow-hidden rounded-2xl border border-line bg-white shadow-[0_1px_2px_rgba(13,43,78,0.05)] ${className}`}>
      {title && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-1">
          <div>
            <h3 className="text-[15px] font-semibold">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {aside}
        </header>
      )}
      <div className={pad ? 'px-5 pb-5 pt-3' : 'pt-3'}>{children}</div>
    </section>
  )
}

export function Button({ children, onClick, disabled, variant = 'primary', className = '', title, type = 'button' }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  className?: string; title?: string; type?: 'button' | 'submit'
}) {
  const v = {
    primary: 'bg-gradient-to-b from-[#2563b8] to-brand text-white shadow-[0_1px_2px_rgba(13,43,78,.25),inset_0_1px_0_rgba(255,255,255,.18)] ring-1 ring-inset ring-navy-2/40 hover:from-brand hover:to-navy-2',
    secondary: 'bg-white text-ink shadow-[0_1px_2px_rgba(13,43,78,.08)] ring-1 ring-inset ring-line hover:bg-slate-50 hover:ring-slate-300',
    ghost: 'text-muted hover:text-ink hover:bg-slate-100',
    danger: 'bg-redpen text-white shadow-sm hover:bg-red-800',
  }[variant]
  return (
    <button type={type} onClick={onClick} disabled={disabled} title={title}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none ${v} ${className}`}>
      {children}
    </button>
  )
}

export function ScoreBar({ value, threshold, className = '' }: { value: number; threshold?: number; className?: string }) {
  const color = threshold !== undefined && value >= threshold ? 'bg-redpen' : value >= 0.25 ? 'bg-amber-500' : 'bg-emerald-500'
  return (
    <div className={`relative h-2 w-full rounded-full bg-slate-100 ${className}`}>
      <div className={`h-2 rounded-full ${color}`} style={{ width: `${Math.max(2, Math.min(1, value) * 100)}%` }} />
      {threshold !== undefined && <div className="absolute -top-1 h-4 w-0.5 rounded bg-slate-600" style={{ left: `${threshold * 100}%` }} />}
    </div>
  )
}

export function ErrorBox({ message }: { message: string }) {
  return <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-redpen">{message}</div>
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>
}

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
}

export function Modal({ open, onClose, title, children, size = 'md' }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; size?: 'md' | 'lg' | 'full'
}) {
  useEscape(open, onClose)
  if (!open) return null
  const w = { md: 'mt-10 max-w-xl', lg: 'mt-10 max-w-5xl', full: 'my-4 max-w-[1400px]' }[size]
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy/45 p-4 animate-fade-in" onClick={onClose}>
      <div className={`w-full ${w} overflow-hidden rounded-2xl bg-white shadow-xl`} onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h3 className="min-w-0 font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-muted hover:bg-slate-100 hover:text-ink" aria-label="Fermer"><X size={18} /></button>
        </header>
        <div className={size === 'full' ? '' : 'p-5'}>{children}</div>
      </div>
    </div>
  )
}

export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  useEscape(open, onClose)
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-navy/25 animate-fade-in" onClick={onClose}>
      <aside className="h-full w-full max-w-lg overflow-y-auto rounded-l-2xl border-l border-line bg-white shadow-xl animate-slide-in" onClick={(e) => e.stopPropagation()}>
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-5 py-3.5">
          <div className="min-w-0 font-semibold">{title}</div>
          <button onClick={onClose} className="rounded-lg p-1 text-muted hover:bg-slate-100 hover:text-ink" aria-label="Fermer"><X size={18} /></button>
        </header>
        <div className="p-5">{children}</div>
      </aside>
    </div>
  )
}

export function Stat({ label, value, sub, tone, icon }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' | 'warn'; icon?: ReactNode }) {
  const c = tone === 'good' ? 'text-ok' : tone === 'bad' ? 'text-redpen' : tone === 'warn' ? 'text-warn' : ''
  return (
    <div className="rounded-2xl border border-line bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(13,43,78,0.05)]">
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted">{label}{icon}</div>
      <div className={`mt-1 text-2xl font-semibold tabular ${c}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  )
}

/** Amount in dirhams: 4080 -> "4 080 DH". */
export const dh = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 }).replace(/ /g, ' ')} DH`
export const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${Math.round(v * 100)} %`)
export const dateFr = (iso: string | null | undefined, time = false) => {
  if (!iso) return '—'
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
  return time ? d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}
