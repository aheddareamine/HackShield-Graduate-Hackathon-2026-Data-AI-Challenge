import * as Collapsible from '@radix-ui/react-collapsible'
import { useEffect, useState, type ReactNode } from 'react'
import type { StepStatus } from '../lib/claims'

// ----------------------------------------------------------------------------- demo mode (shared, kept in the browser)
const DEMO_KEY = 'vericlaim.demo'
export function useDemo(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(() => localStorage.getItem(DEMO_KEY) === '1')
  useEffect(() => {
    const f = () => setOn(localStorage.getItem(DEMO_KEY) === '1')
    window.addEventListener('demo', f)
    return () => window.removeEventListener('demo', f)
  }, [])
  return [on, (v) => { localStorage.setItem(DEMO_KEY, v ? '1' : '0'); window.dispatchEvent(new Event('demo')) }]
}
/** Technical line, visible in demo mode only. */
export function Tech({ children }: { children: ReactNode }) {
  const [demo] = useDemo()
  return demo ? <span className="block font-mono text-xs leading-relaxed text-muted [overflow-wrap:anywhere]">{children}</span> : null
}

// ----------------------------------------------------------------------------- logo and the custom marks
export function Logo({ size = 32, ring = false }: { size?: number; ring?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <defs><clipPath id="vc-logo"><rect width="100" height="100" rx="14" /></clipPath></defs>
      <g clipPath="url(#vc-logo)">
        <rect width="100" height="100" fill={ring ? '#0B2E6E' : '#072358'} />
        <path d="M18 40H40L52.5 60L68.3 38H84.3L49.8 89.5Z" fill="#fff" />
        <path d="M68.3 38H84.3L109.7 0H93.7Z" fill="#D70F15" />
      </g>
      {ring && <rect x="1" y="1" width="98" height="98" rx="13" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="2" />}
    </svg>
  )
}
const sv = { width: 16, height: 16, viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
export const IconOk = () => <svg {...sv}><path d="M5 10.5l3.5 3.5L15 6.5" /></svg>
export const IconWarn = () => <svg {...sv}><circle cx="10" cy="10" r="7" /><path d="M10 6.5v4" /><path d="M10 13.5v.01" /></svg>
export const IconMiss = () => <svg {...sv}><circle cx="10" cy="10" r="7" strokeDasharray="3 2.5" /><path d="M7 10h6" /></svg>
export const IconSerious = () => <svg {...sv} width={20} height={20} strokeWidth={1.8}><circle cx="10" cy="10" r="7.5" /><path d="M10 6v5" /><path d="M10 14v.01" /></svg>
export const IconTriangle = () => <svg {...sv} width={20} height={20} strokeWidth={1.8}><path d="M10 3l8 14H2z" /><path d="M10 8v4" /><path d="M10 14.5v.01" /></svg>
export const IconDecide = () => <svg {...sv}><path d="M4 10h12M11 5l5 5-5 5" /></svg>

export const STATUS = {
  ok: { word: 'Conforme', cls: 'text-navy', icon: <IconOk /> },
  warn: { word: 'À vérifier', cls: 'text-warn', icon: <IconWarn /> },
  missing: { word: 'Manquant', cls: 'text-miss', icon: <IconMiss /> },
} as const
export function StatusBadge({ s }: { s: StepStatus }) {
  const x = STATUS[s]
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-bold ${x.cls}`}>{x.icon}{x.word}</span>
}

export function Pill({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'warn' | 'miss' | 'neutral' | 'navy' }) {
  const t = { warn: 'bg-warn-bg text-warn-ink ring-warn-line', miss: 'bg-miss-bg text-miss ring-miss-line', neutral: 'bg-white text-ink-2 ring-line-strong', navy: 'bg-selected text-navy ring-[#C9D2EC]' }[tone]
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-px text-[13px] ring-1 ring-inset ${t}`}>{children}</span>
}

// ----------------------------------------------------------------------------- buttons
type BtnProps = { children: ReactNode; onClick?: () => void; disabled?: boolean; kbd?: string; className?: string; type?: 'button' | 'submit'; title?: string; href?: string }
export function Primary({ children, onClick, disabled, kbd, className = '', type = 'button', href }: BtnProps) {
  const cls = `press hov-fade inline-flex h-12 items-center gap-3 rounded-md bg-navy px-6 text-base font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 ${className}`
  const inner = <>{children}{kbd && <kbd className="rounded-[3px] border border-white/45 px-1.5 font-sans text-xs font-bold">{kbd}</kbd>}</>
  return href ? <a href={href} className={cls}>{inner}</a> : <button type={type} onClick={onClick} disabled={disabled} className={cls}>{inner}</button>
}
export function Secondary({ children, onClick, disabled, className = '', title, href }: BtnProps) {
  const cls = `press hov-o inline-flex h-9 items-center gap-2 rounded-md bg-white px-3.5 text-sm font-bold text-navy shadow-[inset_0_0_0_1px_var(--color-line-strong)] disabled:opacity-50 ${className}`
  return href ? <a href={href} className={cls} title={title}>{children}</a> : <button type="button" onClick={onClick} disabled={disabled} title={title} className={cls}>{children}</button>
}
export function Tertiary({ children, onClick, className = '', href }: BtnProps) {
  const cls = `press hov-g inline-flex h-10 items-center rounded-md px-3.5 text-[15px] font-bold text-navy ${className}`
  return href ? <a href={href} className={cls}>{children}</a> : <button type="button" onClick={onClick} className={cls}>{children}</button>
}

/** Button label that rolls up on hover: the text slides out the top and a copy comes in from the bottom. */
export function Roll({ children }: { children: ReactNode }) {
  return (
    <span className="roll">
      <span className="roll-in"><span>{children}</span><span aria-hidden="true">{children}</span></span>
    </span>
  )
}

/** A section that folds: the header stays, the body opens and closes. */
export function Fold({ title, meta, children, defaultOpen = true, className = '', headingClass = 'text-[15px] font-bold' }: {
  title: ReactNode; meta?: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string; headingClass?: string
}) {
  return (
    <Collapsible.Root defaultOpen={defaultOpen} className={className}>
      <Collapsible.Trigger className="group hov-row flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className={`flex-1 ${headingClass}`}>{title}</span>
        {meta && <span className="text-[13px] text-muted">{meta}</span>}
        <Chevron />
      </Collapsible.Trigger>
      <Collapsible.Content className="fold"><div className="px-4 pb-4">{children}</div></Collapsible.Content>
    </Collapsible.Root>
  )
}
export const Chevron = () => (
  <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="var(--color-muted)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    className="flex-none transition-transform duration-200 group-data-[state=open]:rotate-180"><path d="M5 7.5l5 5 5-5" /></svg>
)

// ----------------------------------------------------------------------------- figures
/** Reliability ring with a tick at the 70 % automatic threshold. */
export function Gauge({ value, label, size = 64 }: { value: number; label: string; size?: number }) {
  const r = 24, L = 2 * Math.PI * r, ok = value >= 0.7
  const t = (0.7 * 2 - 0.5) * Math.PI // threshold angle, from the top, clockwise
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={label} className="flex-none">
      <circle cx="32" cy="32" r={r} fill="none" stroke="var(--color-line)" strokeWidth="6" />
      <circle cx="32" cy="32" r={r} fill="none" stroke={ok ? 'var(--color-navy)' : 'var(--color-warn-ring)'} strokeWidth="6" strokeLinecap="round"
        strokeDasharray={`${(L * value).toFixed(1)} ${L.toFixed(1)}`} transform="rotate(-90 32 32)" className="gauge-arc" style={{ ['--L' as string]: L.toFixed(1) }} />
      <line x1={32 + Math.cos(t) * 19.5} y1={32 + Math.sin(t) * 19.5} x2={32 + Math.cos(t) * 30} y2={32 + Math.sin(t) * 30} stroke="var(--color-ink)" strokeWidth="2" strokeLinecap="round" />
      <text x="32" y="36.5" textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--color-ink)">{Math.round(value * 100)}%</text>
    </svg>
  )
}

/** Fraud risk on a three-zone track with a needle at the score. */
export function RiskMeter({ risk, score }: { risk: string; score: number }) {
  const known = risk === 'low' || risk === 'medium' || risk === 'high'
  const pos = Math.min(100, Math.max(0, score * 100))
  const word = ({ low: 'Faible', medium: 'Moyen', high: 'Élevé' } as Record<string, string>)[risk]
  return (
    <div>
      <p className="text-[13px] text-muted">Risque de fraude</p>
      <p className={`num mt-0.5 text-lg font-bold ${risk === 'low' ? 'text-navy' : known ? 'text-warn' : 'text-muted'}`}>{known ? word : 'Inconnu'}{known && <span className="ml-1.5 text-[13px] font-normal text-muted">{Math.round(pos)}/100</span>}</p>
      {known ? (
        <div className="relative mt-2 pb-5">
          <div className="flex h-2 gap-[3px] overflow-hidden rounded-full">
            <span className="flex-[25] bg-[#DCE2EE]" /><span className="flex-[25] bg-[#F3DFB3]" /><span className="flex-[50] bg-[#EBC9A6]" />
          </div>
          <span className="needle absolute -top-1.5 flex -translate-x-1/2 flex-col items-center" style={{ left: `${pos}%` }}>
            <span className={`h-5 w-[3px] rounded-full ${risk === 'low' ? 'bg-navy' : 'bg-warn'}`} />
          </span>
          <div className="absolute inset-x-0 bottom-0 flex text-[11px] text-muted"><span className="flex-[25]">Faible</span><span className="flex-[25]">Moyen</span><span className="flex-[50]">Élevé</span></div>
        </div>
      ) : <div className="stripes mt-2 mb-5 h-2 rounded-full ring-1 ring-line" />}
    </div>
  )
}

/** The verdict's emblem: one shape per situation, so each claim reads at a glance. */
export function Emblem({ kind }: { kind: 'auto' | 'fraude' | 'pieces' | 'decider' | 'attente' | 'traite' }) {
  const c = { auto: ['#E9EDF5', '#072358'], traite: ['#E9EDF5', '#072358'], decider: ['#E9EDF5', '#072358'], attente: ['#EEF0F5', '#586079'], fraude: ['#FFF5E0', '#7A4A00'], pieces: ['#FCEBEC', '#A30B10'] }[kind]
  const p = { fill: 'none', stroke: c[1], strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" className="emblem flex-none">
      {kind === 'fraude' ? <path d="M32 6l20 7v15c0 13-8.5 23-20 29C20.5 51 12 41 12 28V13z" fill={c[0]} stroke={c[1]} strokeWidth="2" />
        : kind === 'pieces' ? <path d="M17 8h21l10 10v38H17z" fill={c[0]} stroke={c[1]} strokeWidth="2" strokeDasharray="4 3" />
        : <circle cx="32" cy="32" r="27" fill={c[0]} stroke={c[1]} strokeWidth="2" strokeDasharray={kind === 'auto' || kind === 'traite' ? '0' : '0'} />}
      {(kind === 'auto' || kind === 'traite') && <><circle cx="32" cy="32" r="21" {...p} strokeWidth="1.2" strokeDasharray="2 3" /><path d="M22 32.5l7 7 13-14" {...p} strokeWidth="3" /></>}
      {kind === 'fraude' && <><path d="M32 20v13" {...p} strokeWidth="3.2" /><circle cx="32" cy="41" r="2" fill={c[1]} /></>}
      {kind === 'pieces' && <><path d="M38 8v10h10" {...p} strokeWidth="2" /><path d="M26 34h14" {...p} strokeWidth="3" /></>}
      {kind === 'decider' && <><path d="M32 17v29M24 46h16M18 23h28" {...p} /><path d="M18 23l-5 11h10zM46 23l-5 11h10z" {...p} strokeWidth="1.8" /><path d="M13 34a5 3 0 0010 0M41 34a5 3 0 0010 0" {...p} strokeWidth="1.8" /></>}
      {kind === 'attente' && <path d="M24 18h16M24 46h16M26 18c0 8 12 8 12 14s-12 6-12 14M38 18c0 8-12 8-12 14s12 6 12 14" {...p} />}
    </svg>
  )
}

export function Loading({ label = 'Chargement…' }: { label?: string }) {
  return <p className="py-16 text-center text-muted" role="status">{label}</p>
}
export function Failure({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="card mx-auto my-12 max-w-lg p-6 text-center" role="alert">
      <p className="font-bold">Impossible d’afficher cette page.</p>
      <p className="mt-1 text-ink-2">{message}</p>
      {retry && <div className="mt-4"><Secondary onClick={retry}>Réessayer</Secondary></div>}
    </div>
  )
}
