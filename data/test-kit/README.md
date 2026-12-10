# Kit de test réaliste (2 dossiers fictifs)

Repris de la version v7 de VeriClaim de l'équipe et converti au format `claim.json` du prototype.

| Dossier | Contenu | Attendu |
|---|---|---|
| `kit-001` (CLM-KIT-001) | dossier correct : déclaration, 2 photos réelles, devis PDF, transcription de la déclaration orale, constat amiable et carte grise scannés | revue humaine : tout concorde, mais sans modèle de vision les photos réelles ne sont pas évaluées (C-03) |
| `kit-002` (CLM-KIT-002) | dossier falsifié : devis daté avant l'accident, autre immatriculation, réparation à l'arrière alors que le choc est à l'avant, somme des lignes ≠ total HT, montant déclaré supérieur au devis, franchise non déduite, déclaration orale contradictoire | revue fraude (C-04) |

Les attentes ont été écrites avant d'exécuter la chaîne sur ces dossiers. Ce kit sert à la démonstration et
au développement ; le jeu de test séparé reste `data/eval-split/`.

* Photos : dataset HuggingFace `DrBimmer/comprehensive-car-damage`, licence MIT.
* Constat, carte grise, devis et déclaration orale : documents fictifs (aucune donnée réelle). Le constat et la
  carte grise sont joints comme documents scannés : ils ne sont pas lus automatiquement (pas d'OCR).
