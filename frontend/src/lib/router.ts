import { useEffect, useState } from 'react'

// Minimal hash router: #/ , #/dossier/<runId> , #/revue , #/mesures. Survives refresh and back/forward.
export type Route =
  | { name: 'cases' }
  | { name: 'run'; runId: string }
  | { name: 'review' }
  | { name: 'metrics' }

function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (parts[0] === 'dossier' && parts[1]) return { name: 'run', runId: parts[1] }
  if (parts[0] === 'revue') return { name: 'review' }
  if (parts[0] === 'mesures') return { name: 'metrics' }
  return { name: 'cases' }
}

export const href = (r: Route) =>
  r.name === 'run' ? `#/dossier/${r.runId}` : r.name === 'review' ? '#/revue' : r.name === 'metrics' ? '#/mesures' : '#/'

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
