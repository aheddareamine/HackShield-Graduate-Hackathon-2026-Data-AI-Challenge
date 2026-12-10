# VeriClaim Hackathon

> ## Équipe OBORO : lancer notre prototype (branche `BRANCH_OBORO`)
>
> Il faut Python 3.11 ou plus récent. La chaîne tourne hors ligne et donne toujours le même résultat pour le même dossier : pas de clé d'API, pas de modèle à télécharger, et un coût nul par dossier.
>
> ```bash
> python -m venv .venv && source .venv/bin/activate   # Windows : .venv\Scripts\activate
> pip install -r requirements.txt
> uvicorn src.api.main:app                            # interface : http://127.0.0.1:8000, API : /docs
> ```
>
> L'interface est déjà compilée dans `frontend/dist`, Node n'est donc pas nécessaire. La page d'accueil propose deux dossiers de démonstration réalistes (un correct, un falsifié), les 4 cas du sujet et le jeu de test séparé, ou le dépôt d'un dossier. Pour chaque dossier, on voit les pièces reçues, un tableau qui compare ce que dit chaque pièce, les problèmes détectés avec l'action à mener, la décision avec ses citations, les preuves, la lettre et les étapes du traitement. Deux boutons permettent d'abîmer le dossier ou de falsifier la décision pour vérifier que le validateur la rejette. Les dossiers orientés vers un humain arrivent dans la file de revue ; une page affiche les mesures.
>
> En ligne de commande :
>
> ```bash
> python -m src.main synthetic all                             # les 4 cas obligatoires
> python -m src.main folder data/test-kit/kit-002 --letter     # le dossier falsifié du kit de démonstration
> python -m src.main folder data/eval-split/tst-007 --letter   # un dossier dégradé (photo corrompue)
> python -m pytest                                             # 89 tests
> python -m src.evaluate                                       # mesures dans results/metrics.json et results/evaluation-report.md
> ```
>
> Pour modifier l'interface : `cd frontend && npm install && npm run dev` (l'API doit tourner sur le port 8000), puis `npm run build`.
>
> Le rapport est dans [`docs/rapport-vericlaim-oboro.pdf`](docs/rapport-vericlaim-oboro.pdf). L'[architecture et les choix techniques](docs/architecture.md) et le [protocole d'évaluation, les résultats et les limites](docs/evaluation.md) sont détaillés dans `docs/`.
> Les résultats des 4 dossiers synthétiques (décision, EvidenceStore, trace et lettre) sont dans [`results/synthetic-claims/`](results/synthetic-claims/README.md), avec des exemples de sorties dans [`results/example-decision.json`](results/example-decision.json) et [`results/example-evidence-store.json`](results/example-evidence-store.json).

VeriClaim est un prototype de tri et d'arbitrage de sinistres d'assurance. Le systeme recoit un dossier de sinistre automobile et produit une decision traceable, un score de risque de fraude et un projet de lettre.

Ce depot est le kit de depart des equipes. Il contient le sujet, le perimetre recommande, les contrats d'echange, un dossier de demonstration et la grille d'evaluation.

## Demarrage rapide

1. Lire [BRIEF.md](BRIEF.md), puis choisir un niveau d'ambition.
2. Prendre connaissance du contrat [contracts/evidence-store.schema.json](contracts/evidence-store.schema.json).
3. Executer la chaine sur [data/sample-claim](data/sample-claim/).
4. Mesurer le resultat avec [EVALUATION.md](EVALUATION.md).
5. Pour noter les equipes, suivre [EVALUATOR_GUIDE.md](EVALUATOR_GUIDE.md).
6. Completer [SUBMISSION.md](SUBMISSION.md) avant la soutenance.
7. Pour le workflow des branches et les acces directs, suivre [COLLABORATION.md](COLLABORATION.md).
8. Pour les resultats et metriques a fournir, suivre [RESULTS_EXPECTATIONS.md](RESULTS_EXPECTATIONS.md).

## Travail demande aux equipes

Construire un prototype qui transforme un dossier de sinistre automobile en decision exploitable et verifiable.

Le prototype doit au minimum :

- recevoir et valider un dossier de sinistre ;
- analyser au moins deux modalites, par exemple formulaire + image ou formulaire + document ;
- produire des conclusions structurees dans l'EvidenceStore ;
- rechercher les clauses pertinentes du contrat et citer les preuves utilisees ;
- calculer un score de risque de fraude avec des signaux explicables ;
- prendre une decision ou orienter le dossier vers une revue humaine ;
- gerer au moins un fichier manquant, une information contradictoire ou une sortie invalide ;
- fournir une demonstration, des tests et des mesures ;
- documenter les choix techniques, les limites, la latence et le cout estime.

Les equipes peuvent choisir le niveau de base, intermediaire ou avance decrit dans [BRIEF.md](BRIEF.md). Elles doivent privilegier une chaine complete et mesuree plutot qu'une couverture superficielle de toutes les modalites.

## Dataset principal recommande

Le projet recommande **VehiDE** pour l'analyse des dommages automobiles. Il contient environ 13 945 photos haute resolution et plus de 32 000 instances annotees. La page du dataset indique une licence Apache 2.0. Les instructions de telechargement reproductibles sont dans [data/vehide/README.md](data/vehide/README.md).

Les images ne sont pas incluses dans GitHub en raison de leur taille ; chaque equipe les telecharge localement.

Le pack de cas synthetiques inclut aussi des declarations, polices, clauses de contrat et resultats attendus pour tester le flux complet : [data/synthetic-dataset/README.md](data/synthetic-dataset/README.md).



## Principes non negociables

- Les donnees de demonstration sont synthetiques : ne jamais deposer de donnees personnelles reelles.
- L'arbitre ne lit que l'EvidenceStore, jamais les pieces brutes.
- Toute affirmation de decision doit citer un `evidence_id` existant.
- Une sortie invalide doit etre rejetee explicitement et rester observable.
- Les secrets restent dans un fichier `.env` local et ne sont jamais commites.

## Structure

```text
BRIEF.md                 Sujet et objectifs
ARCHITECTURE.md          Architecture cible et flux de demo
DATASETS.md              Donnees autorisees et regles de confidentialite
EVALUATION.md            Mesures et grille de notation
SUBMISSION.md            Checklist de rendu des equipes
EVALUATOR_GUIDE.md       Procedure de notation commune
contracts/               Contrats JSON de l'interface entre agents
data/sample-claim/       Dossier synthetique de demonstration
data/synthetic-dataset/  Cas, polices et contrat synthetiques
data/vehide/             Instructions pour le dataset image principal
```

## Services optionnels

Une implementation locale est acceptable. Les services suivants sont facultatifs : un fournisseur LLM, Supabase pour la persistance et Langfuse pour la tracabilite. Les equipes doivent documenter leurs choix et les limites de leur prototype.

## Licence des donnees

Chaque equipe doit verifier la licence des jeux de donnees externes utilises et l'indiquer dans sa presentation. Le dossier `data/sample-claim` est synthetique et fourni uniquement pour la demonstration.