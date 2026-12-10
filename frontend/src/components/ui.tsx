import type { ReactNode } from 'react'
import type { Decision, Route } from '../types'

export const DECISION_LABEL: Record<Decision, string> = {
  covered: 'Couvert', not_covered: 'Non couvert', undetermined: 'Non tranché',
}
export const ROUTE_LABEL: Record<Route, string> = {
  automatic: 'Traitement automatique', human_review: 'Revue humaine', fraud_review: 'Revue fraude',
}
export const RISK_LABEL: Record<string, string> = { low: 'faible', medium: 'moyen', high: 'élevé', unknown: 'inconnu' }
export const SOURCE_LABEL: Record<string, string> = {
  form: 'Déclaration', image: 'Image', pdf: 'Document', audio: 'Audio', contract: 'Contrat',
}
export const ERROR_LABEL: Record<string, string> = {
  invalid_input: 'Entrée invalide', low_quality: 'Pièce inutilisable', extraction_failed: 'Extraction en échec',
  citation_invalid: 'Citation invalide', needs_human_review: 'Revue humaine requise',
}

const tone = {
  neutral: 'bg-stone-100 text-stone-700 ring-stone-300',
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-rose-50 text-rose-800 ring-rose-200',
  blue: 'bg-sky-50 text-sky-800 ring-sky-200',
} as const
export type Tone = keyof typeof tone

export function Badge({ children, t = 'neutral' }: { children: ReactNode; t?: Tone }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tone[t]}`}>
      {children}
    </span>
  )
}

export const routeTone = (r: Route): Tone => (r === 'automatic' ? 'green' : r === 'fraud_review' ? 'red' : 'amber')
export const decisionTone = (d: Decision): Tone => (d === 'covered' ? 'green' : d === 'not_covered' ? 'neutral' : 'amber')

export function Card({ title, aside, children, className = '' }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-line bg-white ${className}`}>
      {title && (
        <header className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h3 className="text-sm font-semibold">{title}</h3>
          {aside}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  )
}

export function ScoreBar({ value, threshold }: { value: number; threshold?: number }) {
  const color = value >= 0.5 ? 'bg-rose-600' : value >= 0.3 ? 'bg-amber-500' : 'bg-emerald-600'
  return (
    <div className="relative h-2 w-full rounded bg-stone-200" aria-label={`score ${value.toFixed(2)}`}>
      <div className={`h-2 rounded ${color}`} style={{ width: `${Math.max(2, value * 100)}%` }} />
      {threshold !== undefined && (
        <div className="absolute -top-1 h-4 w-px bg-ink" style={{ left: `${threshold * 100}%` }} title={`seuil de revue ${threshold}`} />
      )}
    </div>
  )
}

export function ErrorBox({ message }: { message: string }) {
  return <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{message}</div>
}

export const eur = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
