# Vraies photos de véhicules endommagés (portefeuille de démonstration)

46 photos (29 chocs avant, 17 chocs arrière) tirées du jeu HuggingFace
[`DrBimmer/comprehensive-car-damage`](https://huggingface.co/datasets/DrBimmer/comprehensive-car-damage),
licence MIT, la même source que les photos de `data/test-kit/`. Les plaques sont floutées dans la source.
Les fichiers ne sont pas modifiés ; `manifest.json` donne pour chacun le fichier d'origine et son empreinte SHA-256.

`scripts/build_portfolio.py` les répartit dans les dossiers fictifs de `data/portfolio/` selon la zone du choc,
chacune une seule fois. Les chocs latéraux et les bris de glace gardent un schéma : la source n'a pas de photo de ce type.

## Comment elles ont été choisies

Nous avons téléchargé 240 photos (60 par catégorie : avant cassé, avant enfoncé, arrière cassé, arrière enfoncé)
et passé chacune dans les modèles de vision du projet (`src/vision/damage.py`).

* 44 photos retenues : celles où les modèles voient un dommage dans la bonne zone avec une confiance d'au moins 0,70.
  Sur les 238 photos lisibles, c'est le cas de 65 ; sur 90 d'entre elles, les modèles ne voient aucun dommage alors
  qu'il y en a un. Ce taux n'est pas une mesure de précision : la catégorie de la source dit seulement « avant » ou
  « arrière », sans boîte ni gravité.
* 2 photos gardées exprès bien que les modèles n'y voient rien (`fb_11.jpg`, `rc_12.jpg`) : leurs dossiers partent
  en revue humaine, ce qui montre le comportement réel quand le modèle se trompe.

Ce choix porte sur des données de démonstration. Il n'a modifié aucune règle ni aucun seuil, et ces photos ne font
partie d'aucun jeu d'évaluation.
