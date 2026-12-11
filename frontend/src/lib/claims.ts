import type { Evidence, RunDetail, RunSummary } from '../types'
import { readFact } from './facts'
import { dayFr } from './format'
import { SIGNAL_INFO } from './labels'

// ----------------------------------------------------------------------------- queue groups
export type Group = 'fraude' | 'pieces' | 'decider' | 'attente' | 'auto' | 'traite'

export const GROUP_LABEL: Record<Group, string> = {
  fraude: 'Revue fraude', pieces: 'Pièces manquantes', decider: 'À décider',
  attente: 'En attente de pièces', auto: 'Réglé automatiquement', traite: 'Traité',
}
export const GROUP_WHAT: Record<Group, string> = {
  fraude: 'à transmettre à la cellule fraude', pieces: 'pièce à demander', decider: 'à trancher par vous',
  attente: 'pièces déjà demandées', auto: 'aucune action', traite: 'décision enregistrée',
}
export const QUEUE: Group[] = ['fraude', 'pieces', 'decider']

const MISSING = /manquante|inutilisable|illisible/i
export function groupOf(s: RunSummary): Group {
  if (s.review_status === 'request_documents') return 'attente'
  if (s.review_status !== 'pending') return s.route === 'automatic' && s.review_status === 'not_required' ? 'auto' : 'traite'
  if (s.route === 'fraud_review') return 'fraude'
  if (s.error_states.includes('low_quality') || MISSING.test(s.main_reason ?? '')) return 'pieces'
  return 'decider'
}

/** The working queue: fraud review, then missing pieces, then to decide; oldest first in each. */
export function workQueue(all: RunSummary[]) {
  const by = (g: Group) => all.filter((s) => groupOf(s) === g).sort((a, b) => a.created_at.localeCompare(b.created_at))
  return QUEUE.flatMap(by)
}

// ----------------------------------------------------------------------------- one-line reason
/** The pipeline's main reason, rewritten as a short French phrase for lists. */
export function shortReason(s: RunSummary): string {
  const r = s.main_reason ?? ''
  let m
  if (/photos montrent/.test(r)) {
    const z = r.match(/déclaré (?:à l'|à la |sur le |à |au )\s*(\p{L}+)/u)?.[1]
    const p = r.match(/montrent un dommage (?:à l'|à : |à |au |sur le )\s*(\p{L}+)/u)?.[1]
    return `Zone déclarée${z ? ` (${z})` : ''} différente des photos${p ? ` (${p})` : ''}`
  }
  if ((m = r.match(/immatriculation ([\w-]+)/))) return `Le devis concerne un autre véhicule (${m[1]})`
  if ((m = r.match(/soit (\d+) jour/))) return `Devis daté ${m[1]} jours avant le sinistre`
  if ((m = r.match(/montant déclaré ([\d\s ]+) DH contre ([\d\s ]+) DH au devis \(x([\d.]+)\)/)))
    return `Montant déclaré ${m[1].trim()} DH, devis ${m[2].trim()} DH (×${m[3].replace('.', ',')})`
  if (/devis de réparation lisible/.test(r)) return 'Devis lisible manquant'
  if (/photo exploitable/.test(r)) return 'Photo des dommages manquante'
  if (/inutilisable|illisible/.test(r)) return 'Photo illisible (fichier abîmé)'
  if (/aucune clause/.test(r)) return 'Aucune clause ne couvre ce type de sinistre'
  if (/C-01 non remplies/.test(r)) return 'Conditions de la garantie C-01 non remplies'
  if (/ambiguous/.test(r)) return 'Pièces ambiguës, cohérence à confirmer'
  if (s.route === 'automatic') return s.decision === 'covered' ? 'Couvert, réglé automatiquement' : 'Réglé automatiquement'
  return r ? r.charAt(0).toUpperCase() + r.slice(1) : '—'
}

// ----------------------------------------------------------------------------- clauses
export const CLAUSE_FR: Record<string, string> = {
  'C-01': 'Dommages collision', 'C-02': 'Panne mécanique', 'C-03': 'Pièces justificatives',
  'C-04': 'Revue fraude', 'C-05': 'Franchise', 'C-06': 'Bris de glace', 'C-07': 'Vol',
}
export const clauseLabel = (id: string) => (CLAUSE_FR[id] ? `${id} ${CLAUSE_FR[id]}` : id)

// ----------------------------------------------------------------------------- pieces shown in the proof panel
export type Piece = { key: string; label: string; note: string; kind: 'decl' | 'contrat' | 'file' | 'missing'; file?: string }

const REQ_LABEL: Record<string, string> = { description: 'Description', damage_image: 'Photo du dommage', repair_estimate: 'Devis' }
export const completeness = (run: RunDetail) => {
  const d = run.result.trace.find((t) => t.step === 'completeness_check')?.data ?? {}
  const status: Record<string, boolean> = d.status ?? {}
  return (d.required as string[] | undefined ?? []).map((k) => ({ key: k, label: REQ_LABEL[k] ?? k, ok: !!status[k] }))
}

export function piecesOf(run: RunDetail): Piece[] {
  const atts = run.dossier?.attachments ?? []
  const out: Piece[] = [{ key: 'decl', label: 'Déclaration', note: 'formulaire', kind: 'decl' }]
  atts.forEach((a) => {
    const label = a.kind === 'image' ? 'Photo' : /devis|estimate/i.test(a.name) ? 'Devis' : a.kind === 'transcript' ? 'Déclaration orale' : 'Document'
    out.push({ key: `f:${a.name}`, label: `${label} · ${a.name}`, note: a.kind === 'missing' ? 'absent' : '', kind: a.kind === 'missing' ? 'missing' : 'file', file: a.name })
  })
  if (completeness(run).some((c) => c.key === 'damage_image' && !c.ok)) out.push({ key: 'miss:photo', label: 'Photo · manquante', note: 'manquante', kind: 'missing' })
  if (completeness(run).some((c) => c.key === 'repair_estimate' && !c.ok)) out.push({ key: 'miss:devis', label: 'Devis · manquant', note: 'manquant', kind: 'missing' })
  const clauses = run.result.evidence_store.evidences.filter((e) => e.attributes.kind === 'contract_clause').length
  out.push({ key: 'contrat', label: 'Contrat', note: `${clauses} clause${clauses > 1 ? 's' : ''}`, kind: 'contrat' })
  return out
}

/** Which piece an evidence id points to. */
export function pieceForEvidence(run: RunDetail, id: string): string {
  const ev = run.result.evidence_store.evidences.find((e) => e.evidence_id === id)
  if (!ev) return 'decl'
  if (ev.source_type === 'contract') return 'contrat'
  if (ev.attributes.kind === 'missing_evidence') return /devis/.test(ev.claim) ? 'miss:devis' : 'miss:photo'
  if (ev.attributes.file) return `f:${ev.attributes.file}`
  return 'decl'
}

// ----------------------------------------------------------------------------- review steps
export type StepStatus = 'ok' | 'warn' | 'missing'
export type Fact = { label: string; value: string; note?: string; quote?: boolean; tone: StepStatus; ids: string[] }
export type Step = { key: string; n: number; title: string; status: StepStatus; summary: string; piece: string; facts: Fact[] }

const clean = (t: string) => t.replace(/\(s\)/g, 's').replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, y, m, d) => dayFr(`${y}-${m}-${d}`))

export function deriveSteps(run: RunDetail): Step[] {
  const r = run.result
  const evs = r.evidence_store.evidences
  const signals = (r.fraud_report?.signals ?? []).filter((s) => s.material || s.weight > 0)
  const cited = new Set(signals.flatMap((s) => s.evidence_ids))
  const comp = completeness(run)
  const firstFile = (t: string) => (run.dossier?.attachments ?? []).find((a) => a.kind === t)?.name
  const tone = (e: Evidence): StepStatus => (e.attributes.kind === 'missing_evidence' ? 'missing' : cited.has(e.evidence_id) ? 'warn' : 'ok')
  const fact = (label: string, e: Evidence): Fact => ({ label, ...readFact(e), tone: tone(e), ids: [e.evidence_id] })
  const bySrc = (src: string) => evs.filter((e) => e.source_type === src && e.attributes.kind !== 'missing_evidence')
  const sigOn = (src: string) => signals.some((s) => s.evidence_ids.some((id) => evs.find((e) => e.evidence_id === id)?.source_type === src))
  const statusOf = (missing: boolean, warn: boolean): StepStatus => (missing ? 'missing' : warn ? 'warn' : 'ok')

  const missingAny = comp.some((c) => !c.ok)
  const lowQ = r.error_states.includes('low_quality')
  const atts = run.dossier?.attachments ?? []
  const s1: Step = {
    key: 's1', n: 1, title: 'Pièces reçues', status: statusOf(missingAny, lowQ), piece: missingAny ? (comp.find((c) => c.key === 'damage_image' && !c.ok) ? 'miss:photo' : 'miss:devis') : 'decl',
    summary: missingAny ? `Pièce obligatoire manquante : ${comp.filter((c) => !c.ok).map((c) => c.label.toLowerCase()).join(', ')}.` : lowQ ? 'Une pièce reçue est inutilisable.' : 'Toutes les pièces obligatoires sont là.',
    facts: [
      { label: 'Pièces obligatoires', value: `${comp.filter((c) => c.ok).length} sur ${comp.length}`, note: `${comp.map((c) => `${c.label} ${c.ok ? '✓' : '✗'}`).join(' · ')} (clause C-03)`, tone: missingAny ? 'missing' : 'ok', ids: evs.filter((e) => e.attributes.kind === 'missing_evidence').map((e) => e.evidence_id) },
      { label: 'Fichiers reçus', value: `${atts.length + 1} fichier${atts.length ? 's' : ''}`, note: ['Déclaration', ...atts.map((a) => a.name)].join(', '), tone: lowQ ? 'warn' : 'ok', ids: ['intake_validation'] },
    ],
  }
  const formEvs = bySrc('form')
  const FORM_LABEL: Record<string, string> = { incident_type: 'Type', incident_date: 'Date des faits', declared_at: 'Déclaré le', location: 'Lieu', declared_area: 'Zone déclarée', description: 'Récit', estimated_amount: 'Préjudice estimé', vehicle: 'Véhicule' }
  const declAt = formEvs.find((e) => e.attributes.kind === 'declared_at')
  const s2: Step = {
    key: 's2', n: 2, title: 'Déclaration', status: statusOf(false, signals.some((s) => s.evidence_ids.length && s.evidence_ids.every((id) => id.startsWith('ev-form')))), piece: 'decl',
    summary: declAt ? clean(declAt.claim).replace(/^Le sinistre a été déclaré le /, 'Déclaré le ') : 'Déclaration lue.',
    facts: formEvs.map((e) => fact(FORM_LABEL[e.attributes.kind ?? ''] ?? 'Information', e)),
  }
  const pol = bySrc('contract').filter((e) => e.attributes.kind !== 'contract_clause')
  const reasoner = r.trace.find((t) => t.step === 'contract_reasoner')?.data ?? {}
  const trig: string[] = reasoner.triggered ?? []
  const retr: string[] = (reasoner.retrieved ?? []).filter((c: string) => !trig.includes(c))
  const s3: Step = {
    key: 's3', n: 3, title: 'Contrat', status: statusOf(false, sigOn('contract')), piece: 'contrat',
    summary: pol.find((e) => e.attributes.kind === 'policy_period') ? 'Contrat lu : période, garantie et franchise.' : 'Contrat à vérifier.',
    facts: [
      ...pol.map((e) => fact(e.attributes.kind === 'policy_period' ? 'Période' : e.attributes.kind === 'policy_deductible' ? 'Franchise' : 'Garantie', e)),
      { label: 'Clauses appliquées', value: trig.length ? trig.join(', ') : 'Aucune', note: [trig.map(clauseLabel).join(', '), retr.length ? `Consultées : ${retr.map(clauseLabel).join(', ')}` : ''].filter(Boolean).join(' · ') || undefined, tone: 'ok', ids: ['contract_reasoner'] },
    ],
  }
  const imgs = bySrc('image')
  const noPhoto = comp.some((c) => c.key === 'damage_image' && !c.ok)
  const s4: Step = {
    key: 's4', n: 4, title: 'Photos', status: statusOf(noPhoto || (lowQ && !imgs.length), sigOn('image')), piece: noPhoto ? 'miss:photo' : firstFile('image') ? `f:${firstFile('image')}` : 'decl',
    summary: noPhoto ? 'Aucune photo exploitable reçue.' : sigOn('image') ? 'La photo ne montre pas ce qui est déclaré.' : 'Les photos concordent avec la déclaration.',
    facts: noPhoto ? [{ label: 'Photo des dommages', value: 'Manquante', note: 'Demander une photo exploitable de la zone déclarée.', tone: 'missing', ids: ['ev-completeness-missing-damage-image'] }]
      : imgs.map((e, i) => fact(`Photo ${i + 1}`, e)),
  }
  const pdfs = bySrc('pdf')
  const noDevis = comp.some((c) => c.key === 'repair_estimate' && !c.ok)
  const PDF_LABEL: Record<string, string> = { document_type: 'Document', document_date: 'Date', document_amount: 'Montant', document_lines: 'Lignes', document_plate: 'Immatriculation', document_zone: 'Réparations' }
  const s5: Step = {
    key: 's5', n: 5, title: 'Devis', status: statusOf(noDevis, sigOn('pdf')), piece: noDevis ? 'miss:devis' : firstFile('document') ? `f:${firstFile('document')}` : 'decl',
    summary: noDevis ? 'Aucun devis lisible reçu.' : sigOn('pdf') ? 'Le devis contredit la déclaration.' : 'Devis cohérent avec la déclaration.',
    facts: noDevis ? [{ label: 'Devis', value: 'Manquant', note: 'Demander un devis de réparation lisible.', tone: 'missing', ids: [] }] : pdfs.map((e) => fact(PDF_LABEL[e.attributes.kind ?? ''] ?? 'Information', e)),
  }
  const consist = r.evidence_store.consistency.status
  const fr = r.fraud_report
  const s6: Step = {
    key: 's6', n: 6, title: 'Cohérence', status: statusOf(false, signals.length > 0 || consist !== 'consistent' || missingAny), piece: s4.piece,
    summary: signals.length ? `${signals.length} contradiction${signals.length > 1 ? 's' : ''} relevée${signals.length > 1 ? 's' : ''}.` : missingAny ? 'Comparaison incomplète : une pièce manque.' : consist === 'consistent' ? 'Les pièces concordent.' : 'Cohérence à confirmer.',
    facts: [
      ...signals.map((s) => ({ label: 'Contradiction', value: SIGNAL_INFO[s.name]?.title ?? s.name, note: clean(s.description).replace(/^./, (x) => x.toUpperCase()), tone: 'warn' as StepStatus, ids: [s.name, ...s.evidence_ids] })),
      { label: 'Risque de fraude', value: fr?.risk === 'unknown' ? 'Inconnu' : ({ low: 'Faible', medium: 'Moyen', high: 'Élevé' } as Record<string, string>)[fr?.risk ?? ''] ?? '—', note: fr?.risk === 'unknown' ? 'Pas assez de pièces pour l’évaluer.' : 'Un signal n’est pas une preuve de fraude (C-04).', tone: 'ok', ids: [`score ${r.decision.fraud_score.toFixed(2)}`, `cohérence ${consist}`] },
    ],
  }
  return [s1, s2, s3, s4, s5, s6]
}
