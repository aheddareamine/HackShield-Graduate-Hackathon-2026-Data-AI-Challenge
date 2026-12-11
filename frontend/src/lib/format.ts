// Numbers, dates and plurals the way the design system writes them.
const NUM = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })

/** 5 880 DH: thin space for thousands, no-break space before DH. */
export const dh = (n: number | null | undefined) =>
  n == null ? '—' : `${NUM.format(Math.round(n)).replace(/\s/g, ' ')} DH`

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
/** 27 nov. 2026 */
export function dayFr(iso: string | null | undefined, withYear = true) {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ''}`
}

export const daysSince = (iso: string) =>
  Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000))

/** "reçu il y a 13 jours", "reçu aujourd’hui" */
export function receivedAgo(iso: string) {
  const d = daysSince(iso)
  return d === 0 ? 'reçu aujourd’hui' : `reçu il y a ${d} ${d === 1 ? 'jour' : 'jours'}`
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export const pct = (x: number) => `${Math.round(x * 100)} %`
