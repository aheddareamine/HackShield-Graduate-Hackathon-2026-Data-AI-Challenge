import { useEffect, useState } from 'react'

// Hash router: survives refresh and back/forward without server configuration.
export type Route =
  | { name: 'dashboard' }
  | { name: 'queue' }
  | { name: 'cases' }
  | { name: 'run'; runId: string }
  | { name: 'report'; runId: string }
  | { name: 'metrics' }
  | { name: 'project' }
  | { name: 'tech'; runId: string }
  | { name: 'tools' }

function parse(hash: string): Route {
  const [a, b] = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (a === 'dossier' && b) return { name: 'run', runId: b }
  if (a === 'technique' && b) return { name: 'tech', runId: b }
  if (a === 'outils') return { name: 'tools' }
  if (a === 'rapport' && b) return { name: 'report', runId: b }
  if (a === 'dossiers' || a === 'revue') return { name: 'queue' }
  if (a === 'nouveau') return { name: 'cases' }
  if (a === 'qualite' || a === 'mesures') return { name: 'metrics' }
  if (a === 'rapport-projet') return { name: 'project' }
  return { name: 'dashboard' }
}

export const href = (r: Route) => {
  switch (r.name) {
    case 'run': return `#/dossier/${r.runId}`
    case 'tech': return `#/technique/${r.runId}`
    case 'tools': return '#/outils'
    case 'report': return `#/rapport/${r.runId}`
    case 'queue': return '#/dossiers'
    case 'cases': return '#/nouveau'
    case 'metrics': return '#/qualite'
    case 'project': return '#/rapport-projet'
    default: return '#/'
  }
}

export function navigate(r: Route) {
  window.location.hash = href(r)
  window.scrollTo({ top: 0 })
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(window.location.hash))
  useEffect(() => {
    const on = () => setRoute(parse(window.location.hash))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

// The handler's name, kept in the browser so notes and decisions are signed.
const KEY = 'vericlaim.handler'
export function useHandler(): [string, (v: string) => void] {
  const [name, setName] = useState(() => localStorage.getItem(KEY) || 'S. Bennani')
  const set = (v: string) => { setName(v); localStorage.setItem(KEY, v); window.dispatchEvent(new Event('handler')) }
  useEffect(() => {
    const on = () => setName(localStorage.getItem(KEY) || 'S. Bennani')
    window.addEventListener('handler', on)
    return () => window.removeEventListener('handler', on)
  }, [])
  return [name, set]
}
