import type { Evidence } from '../types'
import { dayFr } from './format'

/** One piece of evidence, rewritten for a human: the value up front, the context as a short note. */
export type ReadFact = { value: string; note?: string; quote?: boolean }

const cap = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t)
const iso = (t: string) => t.replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, y, m, d) => dayFr(`${y}-${m}-${d}`))
const SEV: Record<string, string> = { important: 'importants', moyen: 'moyens', léger: 'légers' }

/** Put typographic spaces back: thin space in thousands, no-break space before DH. */
const tidy = (f: ReadFact): ReadFact => {
  const t = (x?: string) => x?.replace(/(\d) (\d{3})\b/g, '$1\u202f$2').replace(/ DH\b/g, '\u00a0DH').replace(/C-(\d\d)/g, 'C\u2011$1')
  return { ...f, value: t(f.value)!, note: t(f.note) }
}

export function readFact(e: Evidence): ReadFact {
  return tidy(read(e))
}

function read(e: Evidence): ReadFact {
  const c = e.claim.replace(/[\u00a0\u202f]/g, ' ')
  const k = e.attributes.kind
  let m: RegExpMatchArray | null
  switch (k) {
    case 'document_amount': if ((m = c.match(/total de (.+?)\.?$/))) return { value: m[1], note: 'total TTC du devis' }; break
    case 'document_date': if ((m = c.match(/daté du (\S+?)\.?$/))) return { value: iso(m[1]) }; break
    case 'document_type': if ((m = c.match(/est une? (.+?)\.?$/))) return { value: cap(m[1]) }; break
    case 'document_lines':
      if ((m = c.match(/détaille (\d+) ligne\(s\) pour ([^;]+?) ; total hors taxes indiqué : (.+?) \(([^)]+)\)/)))
        return { value: `${m[1]} ligne${+m[1] > 1 ? 's' : ''} · ${m[2]} HT`, note: m[4] === 'cohérent' ? `Somme des lignes égale au total HT (${m[3]})` : `Total HT indiqué : ${m[3]} (${m[4]})` }
      break
    case 'document_plate': if ((m = c.match(/immatriculation (\S+?)\.?$/))) return { value: m[1] }; break
    case 'document_zone': if ((m = c.match(/concerne : (.+?)\.?$/))) return { value: cap(m[1]) }; break
    case 'incident_type': if ((m = c.match(/« (.+?) »/))) return { value: cap(m[1]) }; break
    case 'incident_date': if ((m = c.match(/(\d{4}-\d{2}-\d{2})/))) return { value: iso(m[1]) }; break
    case 'declared_at':
      if ((m = c.match(/le (\d{4}-\d{2}-\d{2}), (\d+) jour\(s\)/))) return { value: iso(m[1]), note: `${m[2]} jour${+m[2] > 1 ? 's' : ''} après les faits` }
      break
    case 'location': if ((m = c.match(/« (.+?) »/))) return { value: cap(m[1]) }; break
    case 'declared_area':
      if ((m = c.match(/« (.+?) »(?: \((.+?)\))?/))) return { value: cap(m[1]), note: m[2] && m[2] !== 'zone non précisée' ? `zone : ${m[2]}` : 'zone non précisée' }
      break
    case 'description': case 'transcript_text': if ((m = c.match(/« (.+) »/s))) return { value: m[1], quote: true }; break
    case 'estimated_amount': if ((m = c.match(/à (.+?)\.?$/))) return { value: m[1], note: 'estimation de l’assuré' }; break
    case 'requested_reimbursement': if ((m = c.match(/de (.+?)\.?$/))) return { value: m[1], note: 'remboursement demandé' }; break
    case 'vehicle': if ((m = c.match(/: (.+?) · immatriculation (\S+?)\.?$/))) return { value: m[1], note: m[2] }; break
    case 'transcript_date': if ((m = c.match(/le (\d{4}-\d{2}-\d{2})/))) return { value: iso(m[1]), note: 'selon la déclaration orale' }; break
    case 'transcript_zone': if ((m = c.match(/à : (.+?)\.?$/))) return { value: cap(m[1]), note: 'selon la déclaration orale' }; break
    case 'policy_period':
      if ((m = c.match(/(\S+) est en vigueur du (\S+) au (\S+) ; sinistre dans la période : (\w+)/)))
        return { value: `${iso(m[2])} → ${iso(m[3])}`, note: `${m[1]} · sinistre ${m[4] === 'oui' ? 'dans' : 'hors de'} la période` }
      break
    case 'policy_deductible': if ((m = c.match(/de (.+?)\.?$/))) return { value: m[1] }; break
    case 'policy_coverage':
      if ((m = c.match(/couvre : (.+?) ; le sinistre déclaré relève de « (.+?) » : ([\p{L} ]+)/u)))
        return { value: `${cap(m[2])} : ${m[3]}`, note: `Garanties du contrat : ${m[1]}` }
      break
    case 'damage_assessment':
      if ((m = c.match(/montre un dommage (\p{L}+) \((.+?)\)(?: : (.+?))?\.?$/u)))
        return { value: `Dommages ${SEV[m[1]] ?? m[1]}, ${m[2]}`, note: m[3] ? cap(m[3]) : undefined }
      break
    case 'scanned_document': if ((m = c.match(/\((.+?)\) : (.+?)\.?$/))) return { value: cap(m[1]), note: cap(m[2]) }; break
    case 'unreadable_file': if ((m = c.match(/inutilisable : (.+?)\.?$/))) return { value: 'Fichier illisible', note: m[1] }; break
    case 'missing_evidence': if ((m = c.match(/: (.+?)\.?$/))) return { value: 'Manquante', note: cap(m[1]) }; break
  }
  return { value: iso(c.replace(/^(Le document|L'image|La pièce) « [^»]+ » /, '').replace(/\(s\)/g, 's')) }
}

export const FACT_LABEL: Record<string, string> = {
  document_amount: 'Montant', document_date: 'Date', document_type: 'Document', document_lines: 'Lignes',
  document_plate: 'Immatriculation', document_zone: 'Réparations', damage_assessment: 'Dommages',
  scanned_document: 'Document scanné', unreadable_file: 'Fichier', transcript_text: 'Transcription',
  transcript_date: 'Date citée', transcript_zone: 'Zone citée',
}
