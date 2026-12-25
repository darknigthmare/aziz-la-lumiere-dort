# Économie de lumière mesurée

Document produit par `node scripts-economy.mjs` : neuf campagnes entières jouées par le joueur automatique, avec les vraies règles et des tirages fixes. Il prouve les marges, pas le plaisir ; une personne prend plus de temps et plus de coups. À relancer après tout changement de règle : aucun test ne compare ce fichier.

- **Prudent** : lampe allumée, miroirs lus en Balayage, appels dès 45 % de veille.
- **Novice** : court, tourne les miroirs à l’aveugle, n’appelle qu’une fois Aziz endormi.
- **Économe** : éteint la lampe dans le rayon ou loin des menaces.

## Campagnes

| Difficulté | Style | Durée | Morts | Coups | Erreurs | Menaces défaites par le rayon | Confiance | Corruption | Fin |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| Exploration | prudent | 16 min | 0 | 0 | 0 | 4 | 81 | 3 | L’Aube véritable |
| Exploration | novice | 11 min | 0 | 0 | 8 | 2 | 78 | 0 | Le Gardien |
| Exploration | économe | 14 min | 0 | 0 | 0 | 4 | 80 | 1 | L’Aube véritable |
| Expédition | prudent | 16 min | 0 | 0 | 0 | 4 | 83 | 4 | L’Aube véritable |
| Expédition | novice | 12 min | 0 | 0 | 8 | 2 | 77 | 0 | Le Gardien |
| Expédition | économe | 15 min | 0 | 0 | 0 | 4 | 84 | 2 | L’Aube véritable |
| Éclipse | prudent | 16 min | 0 | 0 | 0 | 4 | 84 | 2 | L’Aube véritable |
| Éclipse | novice | 11 min | 0 | 0 | 8 | 2 | 78 | 0 | Le Gardien |
| Éclipse | économe | 15 min | 0 | 0 | 0 | 4 | 85 | 1 | L’Aube véritable |

## Huile : réserve la plus basse, en %

| Difficulté | Style | I | II | III | IV | V | VI |
|---|---|---:|---:|---:|---:|---:|---:|
| Exploration | prudent | 76 | 56 | 38 | 39 | 43 | 28 |
| Exploration | novice | 82 | 77 | 63 | 70 | 72 | 40 |
| Exploration | économe | 98 | 77 | 82 | 96 | 96 | 94 |
| Expédition | prudent | 66 | 14 | 24 | 44 | 37 | 12 |
| Expédition | novice | 74 | 51 | 44 | 58 | 48 | 26 |
| Expédition | économe | 98 | 44 | 73 | 91 | 93 | 68 |
| Éclipse | prudent | 59 | 18 | 8 | 31 | 31 | 0 |
| Éclipse | novice | 69 | 49 | 43 | 37 | 37 | 8 |
| Éclipse | économe | 98 | 60 | 49 | 71 | 84 | 70 |

## Veille d’Aziz : niveau le plus bas, en %

| Difficulté | Style | I | II | III | IV | V | VI |
|---|---|---:|---:|---:|---:|---:|---:|
| Exploration | prudent | 74 | 54 | 53 | 75 | 49 | 45 |
| Exploration | novice | 82 | 63 | 54 | 73 | 47 | 28 |
| Exploration | économe | 74 | 54 | 53 | 75 | 49 | 45 |
| Expédition | prudent | 63 | 50 | 48 | 61 | 45 | 45 |
| Expédition | novice | 73 | 54 | 52 | 65 | 37 | 24 |
| Expédition | économe | 63 | 50 | 48 | 64 | 45 | 45 |
| Éclipse | prudent | 63 | 46 | 47 | 57 | 45 | 45 |
| Éclipse | novice | 65 | 49 | 51 | 66 | 40 | 24 |
| Éclipse | économe | 63 | 47 | 48 | 54 | 45 | 45 |

## Appels à Aziz

| Difficulté | Style | I | II | III | IV | V | VI |
|---|---|---:|---:|---:|---:|---:|---:|
| Exploration | prudent | 1 | 2 | 2 | 4 | 0 | 12 |
| Exploration | novice | 1 | 0 | 1 | 4 | 1 | 4 |
| Exploration | économe | 1 | 2 | 2 | 4 | 0 | 8 |
| Expédition | prudent | 2 | 3 | 4 | 5 | 4 | 18 |
| Expédition | novice | 1 | 1 | 2 | 4 | 2 | 7 |
| Expédition | économe | 2 | 3 | 4 | 5 | 3 | 14 |
| Éclipse | prudent | 2 | 5 | 7 | 6 | 6 | 18 |
| Éclipse | novice | 1 | 2 | 3 | 5 | 2 | 8 |
| Éclipse | économe | 2 | 5 | 5 | 6 | 5 | 16 |

## Plaques de magnésium brûlées

| Difficulté | Style | I | II | III | IV | V | VI |
|---|---|---:|---:|---:|---:|---:|---:|
| Exploration | prudent | 0 | 0 | 0 | 0 | 0 | 6 |
| Exploration | novice | 0 | 0 | 0 | 0 | 0 | 0 |
| Exploration | économe | 0 | 0 | 0 | 0 | 0 | 1 |
| Expédition | prudent | 0 | 0 | 0 | 0 | 0 | 6 |
| Expédition | novice | 0 | 0 | 0 | 0 | 0 | 6 |
| Expédition | économe | 0 | 0 | 0 | 0 | 0 | 4 |
| Éclipse | prudent | 0 | 0 | 0 | 0 | 1 | 6 |
| Éclipse | novice | 0 | 0 | 0 | 0 | 0 | 3 |
| Éclipse | économe | 0 | 0 | 0 | 0 | 1 | 1 |

## Règles réglées depuis ces mesures

- Lampe : 0,36 % d’huile par seconde au lieu de 0,44. Avant, un joueur prudent passait une à trois minutes sans huile au Trône, en Expédition comme en Éclipse.
- Appel : il coûte de 0,2 à 2 points de confiance selon le repos d’Aziz ; sous 28 % de veille, il en rapporte 0,9. Avant, le prix fixe était de 0,35.
- Signal en rythme et réveil à temps : leur gain diminue quand la confiance monte. Avant, elle finissait entre 89 et 100, quoi qu’on fasse.
- Magnésium : il réveille aussi Aziz et, tiré dans le rayon, frappe tout ce que le rayon touche. Avant, les plaques s’accumulaient sans servir jusqu’au Trône.
