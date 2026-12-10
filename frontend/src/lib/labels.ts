import type { Decision, Route } from '../types'

export const DECISION_LABEL: Record<Decision, string> = {
  covered: 'Couvert', not_covered: 'Non couvert', undetermined: 'Non tranché',
}
export const ROUTE_LABEL: Record<Route, string> = {
  automatic: 'Traitement automatique', human_review: 'Revue humaine', fraud_review: 'Revue fraude',
}
export const ROUTE_SHORT: Record<Route, string> = {
  automatic: 'Automatique', human_review: 'Revue humaine', fraud_review: 'Revue fraude',
}
export const RISK_LABEL: Record<string, string> = { low: 'faible', medium: 'moyen', high: 'élevé', unknown: 'inconnu' }
export const SOURCE_LABEL: Record<string, string> = {
  form: 'Déclaration', image: 'Photo', pdf: 'Document', audio: 'Déclaration orale', contract: 'Contrat',
}
export const ERROR_LABEL: Record<string, string> = {
  invalid_input: 'Entrée invalide', low_quality: 'Pièce inutilisable', extraction_failed: 'Extraction en échec',
  citation_invalid: 'Citation invalide', needs_human_review: 'Revue humaine requise',
}
export const REGION_LABEL: Record<string, string> = {
  front: 'avant', rear: 'arrière', side: 'côté', glass: 'vitrage', mechanical: 'mécanique',
}
export const SEVERITY_LABEL: Record<string, string> = {
  none: 'aucun', minor: 'léger', moderate: 'modéré', severe: 'important',
}
export const INCIDENT_LABEL: Record<string, string> = {
  collision: 'Collision', glass: 'Bris de glace', theft: 'Vol', mechanical_failure: 'Panne mécanique',
}
export const KIND_LABEL: Record<string, string> = {
  image: 'Photo', document: 'Document', transcript: 'Déclaration orale', scan: 'Document scanné',
  audio: 'Audio', missing: 'Fichier absent', unsupported: 'Non pris en charge', form: 'Formulaire',
}
export const STEP_LABEL: Record<string, string> = {
  intake_validation: 'Réception du dossier', form_agent: 'Lecture de la déclaration', policy_agent: 'Lecture du contrat',
  image_agent: 'Examen des photos', pdf_agent: 'Lecture des documents', transcript_agent: 'Lecture de la déclaration orale',
  completeness_check: 'Contrôle des pièces obligatoires', fraud_aggregator: 'Recherche d’incohérences',
  contract_reasoner: 'Recherche des clauses du contrat', coherence_auditor: 'Comparaison des pièces entre elles',
  schema_validation: 'Contrôle du format', specialists: 'Lecture des pièces',
  arbiter: 'Proposition de décision et vérification des sources', arbiter_fallback: 'Décision prudente par défaut',
}

export const regions = (rs: string[] | undefined) => (rs?.length ? rs.map((r) => REGION_LABEL[r] ?? r).join(', ') : '—')

// Fraud signals and gaps, written for a claim handler: what it is, and what to do next.
export const SIGNAL_INFO: Record<string, { title: string; action: string }> = {
  amount_mismatch: { title: 'Montant déclaré très différent du devis', action: 'Vérifier le montant réclamé et demander le détail du préjudice.' },
  amount_above_estimate: { title: 'Montant déclaré supérieur au devis', action: 'Aligner la demande sur le devis.' },
  document_predates_incident: { title: "Devis daté avant l'accident", action: "Demander des explications au garage et vérifier la date de l'accident." },
  damage_location_contradiction: { title: 'La zone déclarée ne correspond pas aux photos', action: 'Demander des photos de la zone déclarée.' },
  declared_area_undamaged_in_photo: { title: 'Aucun dommage visible sur la zone déclarée', action: 'Demander une photo plus proche ou sous un autre angle.' },
  estimate_photo_location_mismatch: { title: 'Le devis répare une autre zone que celle des photos', action: 'Demander une justification au garage.' },
  estimate_declaration_location_mismatch: { title: 'Le devis répare une autre zone que celle déclarée', action: 'Demander une justification au garage.' },
  plate_mismatch: { title: 'Immatriculation différente sur le devis', action: 'Vérifier que le devis concerne bien le véhicule assuré.' },
  estimate_arithmetic_error: { title: 'Le total du devis ne correspond pas à ses lignes', action: 'Demander au garage de corriger le devis.' },
  severity_mismatch: { title: 'Gravité déclarée différente de la gravité visible', action: 'Faire examiner le véhicule par un expert.' },
  oral_date_contradiction: { title: "Date de l'accident différente à l'oral", action: "Recontacter l'assuré pour confirmer la date." },
  oral_zone_contradiction: { title: 'Dommages décrits différemment à l’oral', action: "Recontacter l'assuré pour confirmer les dommages." },
  declared_before_incident: { title: 'Déclaration antérieure à la date des faits', action: 'Vérifier les dates saisies.' },
  late_declaration: { title: 'Déclaration tardive', action: 'Demander le motif du délai.' },
  early_claim: { title: 'Sinistre peu après la souscription', action: "Vérifier l'historique du contrat." },
  unrelated_attachment: { title: 'Pièce sans rapport avec le sinistre', action: "Demander la bonne pièce à l'assuré." },
}
export const GAP_INFO: Record<string, { title: string; action: string }> = {
  missing_evidence: { title: 'Pièce manquante', action: "Demander la pièce à l'assuré." },
  unreadable_file: { title: 'Pièce inutilisable', action: 'Demander une version lisible.' },
  extraction_failed: { title: "Information impossible à extraire", action: 'Vérifier la pièce manuellement.' },
  scanned_document: { title: 'Document scanné non lu', action: 'À vérifier à l’écran par le gestionnaire.' },
}

export const STATUS_LABEL: Record<string, string> = {
  pending: 'À traiter', not_required: 'Réglé automatiquement', approve: 'Validé', override: 'Décision modifiée',
  request_documents: 'Pièces demandées',
}
export const CHANNEL_LABEL: Record<string, string> = {
  agence: 'Agence', 'application mobile': 'Application', courtier: 'Courtier', "centre d'appels": 'Téléphone',
}
