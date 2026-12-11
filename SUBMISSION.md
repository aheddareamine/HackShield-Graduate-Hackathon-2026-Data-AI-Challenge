# Checklist de rendu

## A remettre

- [x] depot lisible avec instructions d'installation ; *OBORO : haut du [README](README.md)*
- [x] prototype executable sur au moins un dossier complet ; *`uvicorn src.api.main:app` ou `python -m src.main synthetic all`*
- [x] schema ou contrat de l'EvidenceStore ; *[contracts/evidence-store.schema.json](contracts/evidence-store.schema.json), valide a chaque traitement*
- [x] au moins une decision avec citations verifiables ; *[results/synthetic-claims/](results/synthetic-claims/README.md), [results/example-decision.json](results/example-decision.json)*
- [x] score de fraude et explication des signaux ; *[docs/architecture.md](docs/architecture.md#fraud-score)*
- [x] cas d'erreur ou de revue humaine ; *CLM-SYN-002, CLM-SYN-003 et 16 copies abimees ([docs/evaluation.md](docs/evaluation.md))*
- [x] evaluation avec protocole et chiffres ; *[docs/evaluation.md](docs/evaluation.md), [results/metrics.json](results/metrics.json)*
- [x] limites, cout, latence et risques ; *[docs/evaluation.md](docs/evaluation.md#what-is-not-measured-limits)*
- [x] presentation de 5 a 8 minutes ; *diaporama de 13 diapositives (environ 7 min, notes de l'orateur et script de démo inclus), présenté en soutenance ; [vidéo de démonstration de 4 min 40](https://github.com/aheddareamine/HackShield-Graduate-Hackathon-2026-Data-AI-Challenge/blob/BRANCH_OBORO/docs/demo/vericlaim-demo.mp4)*
- [x] aucune donnee personnelle ni secret dans le depot. *Donnees fictives uniquement, pas de `.env`, poids des modeles hors depot*

## Format de demonstration

1. Presenter le dossier entrant.
2. Montrer les sorties des specialistes.
3. Montrer l'EvidenceStore et les identifiants de preuves.
4. Afficher la decision, les citations et le score de fraude.
5. Executer un cas degrade et expliquer le comportement attendu.

## Questions de soutenance

- Quelle partie est deterministe et quelle partie est probabiliste ?
- Comment empechez-vous l'arbitre d'utiliser une piece brute ?
- Comment detectez-vous une citation inventee ?
- Quels cas doivent obligatoirement etre transmis a un humain ?
- Qu'avez-vous mesure, et quelles erreurs restent non mesurees ?