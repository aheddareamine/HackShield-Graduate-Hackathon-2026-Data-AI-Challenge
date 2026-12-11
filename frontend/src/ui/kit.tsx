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

// ----------------------------------------------------------------------------- figures
export function Gauge({ value, label }: { value: number; label: string }) {
  const r = 18, L = 2 * Math.PI * r
  return (
    <svg width="52" height="52" viewBox="0 0 52 52" role="img" aria-label={label}>
      <circle cx="26" cy="26" r={r} fill="none" stroke="var(--color-line)" strokeWidth="5" />
      <circle cx="26" cy="26" r={r} fill="none" stroke={value >= 0.7 ? 'var(--color-navy)' : 'var(--color-warn-ring)'} strokeWidth="5" strokeLinecap="round"
        strokeDasharray={`${(L * value).toFixed(1)} ${L.toFixed(1)}`} transform="rotate(-90 26 26)" />
      <text x="26" y="30" textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--color-ink)">{Math.round(value * 100)}%</text>
    </svg>
  )
}
export function RiskMeter({ risk, score }: { risk: string; score: number }) {
  const level = ({ low: 1, medium: 2, high: 3 } as Record<string, number>)[risk] ?? 0
  return (
    <div>
      <div className="flex items-baseline justify-between"><span className="text-[13px] text-muted">Risque de fraude</span>
        <span className="num text-sm font-bold">{level ? `${Math.round(score * 100)}/100` : 'Inconnu'}</span></div>
      {level ? <>
        <div className="mt-2 grid grid-cols-3 gap-1">{[1, 2, 3].map((i) => <span key={i} className={`h-1.5 rounded-full ${i <= level ? (level === 1 ? 'bg-navy' : 'bg-warn-ring') : 'bg-line'}`} />)}</div>
        <div className="mt-1 grid grid-cols-3 gap-1 text-xs">{['Faible', 'Moyen', 'Élevé'].map((l, i) => <span key={l} className={i + 1 === level ? 'font-bold text-ink' : 'text-muted'}>{l}</span>)}</div>
      </> : <div className="stripes mt-2 h-1.5 rounded-full ring-1 ring-line" />}
    </div>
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
