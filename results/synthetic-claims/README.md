# Résultats des 4 dossiers synthétiques obligatoires

Généré par `python -m src.evaluate`. Attendu : `data/synthetic-dataset/expected-results.json`.

| Dossier | Décision attendue | Décision obtenue | Route attendue | Route obtenue | Risque fraude attendu | Score / risque obtenu | Clauses requises | Clauses citées | Montant | OK |
|---|---|---|---|---|---|---|---|---|---|---|
| CLM-SYN-001 | covered | covered | automatic | automatic | low | 0.00 / low | C-01, C-05 | C-01, C-05 | 1550.00 EUR | oui |
| CLM-SYN-002 | undetermined | undetermined | human_review | human_review | unknown | 0.17 / unknown | C-03 | C-03 | — | oui |
| CLM-SYN-003 | undetermined | undetermined | fraud_review | fraud_review | high | 0.56 / high | C-01, C-04 | C-04, C-01 | — | oui |
| CLM-SYN-004 | not_covered | not_covered | automatic | automatic | low | 0.04 / low | C-02 | C-02 | — | oui |

Pour chaque dossier : `*-decision.json` (décision, citations, explication), `*-evidence-store.json` (conforme à `contracts/evidence-store.schema.json`), `*-trace.json` (étapes et durées), `*-letter.txt` (projet de lettre).
