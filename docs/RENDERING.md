# Rendu WebGL2 et repli Canvas

Le jeu possède deux rendus. Le moteur WebGL2 dessine le temple par défaut ; le
rendu Canvas2D d'origine, décrit plus bas, prend le relais si WebGL2 manque, si un
programme échoue, si le contexte est perdu ou si l'appareil est trop lent. Il sert
aussi pendant la compilation initiale et pour la qualité « Économie ». Aucune
bibliothèque, aucun fichier graphique supplémentaire ni téléchargement n'est requis.

| Fichier | Rôle |
| --- | --- |
| `src/atmosphere.js` | Météo, éclairs, astres, brèches du plafond, paliers et régulateur. Fonctions pures. |
| `src/shaders.js` | Programmes GLSL. |
| `src/renderer.js` | Ressources, diffusion en flux et enchaînement des passes. |

## Techniques

Les noms commerciaux de moteurs désignent ici une inspiration, pas une intégration :
AZIZ n'embarque ni Lumen, ni Nanite, ni Unreal Engine.

- **Diffusion atmosphérique.** L'air du ciel est intégré en diffusion simple de Rayleigh
  et de Mie, avec absorption de l'ozone, pour la lune puis le soleil sous l'horizon.
  Les diffusions multiples de l'aube sont approchées par un dégradé.
- **Ciel et nuages.** Un panorama 3D (Perlin-Worley, auto-ombrage vers la lune,
  double diffusion) est recalculé par bandes puis fondu. Le même panorama éclaire
  le temple par les brèches. Couverture, densité, vent et sable viennent de la météo.
- **Météo.** Chaque chapitre a un cycle : nuit claire, voile, vent de sable, brume,
  averse, orage. L'état dépend seulement du chapitre et du temps simulé ; il n'est pas
  ajouté aux sauvegardes. Le sol reste mouillé après la pluie. Le tonnerre suit
  l'éclair selon la distance. Aucun effet ne modifie les menaces ni les règles.
- **Éclairage indirect.** Un cache d'irradiance de 4 × 4 sondes par case lance des
  rayons à chaque image et réinjecte ses propres résultats : rebonds multiples de la
  lampe, du projecteur, du magnésium, de la lune et du ciel.
- **Rayon d'Aziz.** Trajet calculé au chargement (couloirs droits, un relais par virage).
  Les dix segments les plus proches éclairent la scène et sont tracés par distance
  exacte au regard, masqués par la profondeur ; le repli Canvas les masque par colonne.
- **Volumes.** Brume, poussière, faisceaux et rayons de lune sont intégrés le long de
  la vue ; pluie et sable restent sous les brèches.
- **Cartes d'ombre.** Les objets et menaces proches (sept au plus) sont rendus en
  profondeur depuis la lampe et depuis le projecteur ; la pénombre s'élargit avec la
  distance au bloqueur, et ces ombres découpent aussi les faisceaux. Murs et brèches
  gardent leurs ombres exactes, les colonnes leur occultation analytique. Palier mobile :
  occultation analytique seule.
- **Diffusion sous la surface.** Lin, voile, feuilles, pétales et main tenue laissent
  passer la lumière à contre-jour, selon leur épaisseur mesurée dans le volume.
- **Particules instanciées.** Embruns des pas dans l'eau et de la pluie, éclats de
  magnésium, braises, poussière : un seul appel `drawArraysInstanced`, 96 à 768
  particules selon le palier. Décor seulement ; rien n'est sauvegardé.
- **Diffusion des textures.** Une version 128² s'affiche aussitôt, puis les tuiles
  fines de 256² arrivent une par image. La zone suivante est préparée ensuite et les
  zones quittées sont libérées. Les matériaux sont synthétisés sur l'appareil.
- **LOD.** Mipmaps anisotropes, parallaxe limitée aux surfaces proches, nombre de pas
  des objets selon leur taille à l'écran, objets masqués ou minuscules ignorés.
- **Résolution.** Le monde est calculé à une résolution interne puis reconstruit par
  accumulation temporelle. En Automatique, le régulateur ajuste résolution et palier.
- **Objets et menaces.** Volumes signés éclairés comme le décor, modelés dans le code :
  visages, mains, drapés, pattes articulées, hiéroglyphes gravés, dorure et laque usées.
  Le micro-relief n'est calculé que près du joueur. Ils font face au joueur, sauf pylône,
  cloche, écho, bidon et décors, afin que cadrans et repères restent lisibles. Trois
  décors s'y ajoutent sans être interactifs : gardien-chacal, sarcophage, vases canopes.
- **Eau.** Bassins creusés dans la géométrie (margelle, marche, fond). Une simulation
  d'ondes sur grille réagit aux pas, aux menaces, à la pluie et aux gouttes. La surface
  combine réfraction, absorption selon l'épaisseur, reflets de l'image puis reflets
  tracés, Fresnel et poussière de rive ; les caustiques éclairent le fond et les murs.
  Lotus bleus et papyrus y poussent : décor seulement, on les traverse.
- **Sommeil d'Aziz.** `aziz.dim` module la puissance du projecteur dans les deux rendus ;
  endormi, il s'éteint et les yeux des menaces s'intensifient (`uDark`). Le portrait du HUD
  et les scènes de fin partagent `drawAziz` (`src/visuals.js`), dessiné sans image.
- **Défaite d'une menace.** Elle se dissout en braises pendant 1,6 s ; elle est déjà
  inoffensive et cet état n'est pas sauvegardé.
- **Colonnes.** Fûts papyriformes tracés avec les murs ; elles arrêtent lumière et regard.
- **Coût.** Une sonde sur deux est recalculée par image, les rebonds traitent les colonnes
  comme des cylindres, la brume est calculée au quart des pixels avec quatre occultants, et chaque objet est tracé
  dans une boîte ajustée à son volume.

## Techniques demandées et leur état

| Technique | État | Où |
| --- | --- | --- |
| Albédo | Déjà présent | `SURFACE` (sortie `oA`), couleurs de matière des objets, éclairage GGX |
| GPU instancing | Ajouté pour les particules | `SPRAY_VERTEX`, `Renderer.draw` |
| Shadow mapping | Ajouté pour les objets et menaces | `mapped`, cibles `uShadowLamp`, `uShadowProj` |
| Diffusion atmosphérique | Ajoutée | `scatter` dans `PANORAMA` |
| Diffusion sous la surface | Ajoutée | `through`, `objectShader`, `VIEWMODEL` |
| Projection de particules | Ajoutée | `Atmosphere.createSpray`, `updateSpray` |
| God rays | Déjà présents, désormais découpés par les ombres | `FOG`, `VOLUME` |
| Tone mapping filmique | Déjà présent (courbe ACES approchée) | `FINAL`, `VIEWMODEL` |

L'instanciation ne s'applique pas aux murs (un seul tracé plein écran) ni aux objets :
chacun est un volume signé avec ses propres paramètres, et quelques dizaines d'appels suffisent.
Ces effets n'existent qu'en WebGL2, pas dans le repli Canvas.

## Plans des chapitres

Les six cartes sont dessinées à la main dans `PLANS` (`src/data.js`), une lettre par
case. Dimensions, entrée, sortie et identifiants restent ceux des sauvegardes. Une
position enregistrée devenue un mur est déplacée vers la case libre la plus proche.
Aucun objectif, archive ou sortie n'oblige à traverser l'eau. En Canvas, les bassins
sont des surfaces planes ; colonnes et décors y sont des blocs de mur.

## Gestes et souvenirs

`Visuals.enemyPose` tire l’élan, la frappe et l’affaissement des minuteries du jeu ; WebGL2 les applique au volume (`uPose`), Canvas à la silhouette. Tout se fige donc en pause. Les yeux s’embrasent pendant l’élan ; les fissures du Pharaon signalent son ombre ouverte. Le modèle `memory` choisit l’un des quatre souvenirs par `uS0.x`.

## Lumière dessinée, lumière efficace

`Mechanics.LAMP`, `PROJECTOR_MODES`, `spotlight` et `steadiness` sont l’unique source de portée, d’ouverture et d’instabilité. `lightAt` (dégâts, révélation), les uniformes `uLamp`/`uProj` et les murs Canvas les lisent tous. Dans `spot()`, le cœur s’éteint exactement au bord de la zone efficace, en angle comme en distance ; au-delà, un halo huit fois plus faible adoucit le bord sans rien brûler. Sous 28 % de lien, le faisceau se coupe à l’écran et dans les effets en même temps ; avec « Réduire les flashs », les deux baissent à 80 % sans clignoter.

## Miroirs et Puits

`strayBeam` calcule le reflet d’un miroir mal tourné (relais, autres miroirs, murs, herses). Quatre modèles s’ajoutent : `eye`, `well`, `emblem`, `conduit`. Le repli Canvas dessine les yeux, enseignes et conduits ; la margelle y est un bloc vert-de-gris.

## Récit et brèches

Le plafond effondré laisse voir la nuit du 18 novembre 1926. Le Trône reste scellé,
conformément au décret, jusqu'à l'alignement des quatre miroirs : l'aube entre alors.

## Accessibilité

« Réduire les flashs » supprime éclairs, magnésium plein écran, ses éclats et vacillements.
« Réduction des mouvements » retire pluie, sable, poussière, particules et animations d'objets.
« Contraste renforcé » relève la lumière minimale et les contours. Le regard vertical
est facultatif : aucune interaction n'en dépend.

## Vérification et limites

`tests/atmosphere.test.mjs` couvre météo, brèches, régulateur, bascule et sauvegarde.
`tests/level-design.test.mjs` couvre plans, accès à pied sec, boucles et eau.
`tests/playthrough.test.mjs` fait terminer la campagne par un joueur automatique, au
clavier, dans les trois difficultés. Il prouve l'absence de blocage, pas l'équilibrage.
Les shaders ont été compilés et les images contrôlées dans Chromium avec un GPU
logiciel (SwiftShader). La fluidité sur cartes graphiques et téléphones réels, ainsi
que Safari et Firefox, **n'ont pas été mesurés**.

## Organisation du code

Scripts classiques, chargés dans cet ordre par `index.html`, sans outil de
construction. Chacun publie un seul objet `window.AZIZ_*`.

| Fichier | Rôle |
| --- | --- |
| `texts.js` | Textes français du moteur et des menus, avec paramètres |
| `data.js`, `mechanics.js` | Contenu des chapitres ; règles pures |
| `visuals.js`, `atmosphere.js`, `shaders.js`, `renderer.js` | Rendu |
| `profile.js` | Commandes, options, profil, collection |
| `storage.js`, `audio.js`, `input.js` | Sauvegardes ; sons et voix ; périphériques |
| `game.js` | Chapitres, menaces, rayon, affichage en jeu, repli Canvas |
| `interface.js` | Menus, options, journal, dialogues, démarrage |

Le jeu n'appelle les menus que par les quatre rappels de `AZIZ_GAME.ui`, remplis par
`interface.js`. Les tests chargent ces mêmes fichiers (`tests/helpers/engine.mjs`).

---

# Repli Canvas — accessoires et ancrages

Ce lot conserve le moteur Canvas2D, les cartes, les identifiants de contenu, la
version 1.2.0 et les données de sauvegarde. `src/visuals.js` est chargé avant le
moteur. Il contient la géométrie native, son manifeste de dimensions et les
fonctions `drawProp` / `drawViewmodel`. Aucun bitmap, modèle externe, bibliothèque
ou téléchargement n'est nécessaire.

## Choix de représentation

Les accessoires sont des silhouettes procédurales regroupées dans un module,
avec une branche explicite par famille dans `drawProp`. Ce choix remplace la
proposition d'un fichier image par accessoire de WD-010 : les formes, dimensions,
matériaux et états restent modifiables et testables dans le moteur existant. Les
palettes et primitives communes sont partagées ; il n'y a pas d'images artificielles
produites seulement pour satisfaire une convention de nommage.

| Famille | Représentation | Largeur × hauteur, en cases |
| --- | --- | --- |
| Huile | Bidon ambré, bouchon, anse et goutte | 0,20 × 0,29 |
| Magnésium | Plaque de métal froid, angles coupés et nervures | 0,28 × 0,11 |
| Archive | Folio ouvert avec reliure | 0,28 × 0,28 |
| Sceau | Disque octogonal sur stèle | 0,42 × 0,64 |
| Miroir | Disque elliptique sur pied | 0,48 × 0,84 |
| Écho | Trois résonateurs tubulaires | 0,58 × 0,58 |
| Souvenir | Portrait encastré dans une stèle | 0,46 × 0,68 |
| Pylône | Obélisque à trois chevrons | 0,42 × 1,02 |
| Miroir final | Disque à montants et couronne | 0,70 × 1,04 |
| Cloche | Corps évasé, anneau et battant | 0,38 × 0,48 |
| Seuil | Encadrement en pierre | 0,76 × 1,10 |
| Inscription | Tablette dressée sur socle | 0,60 × 0,50 |
| Sortie | Passage à linteau et seuil | 0,88 × 1,16 |

Ces valeurs définissent les enveloppes nominales des silhouettes, pas des
mesures archéologiques. Le pivot est en bas, le support est le sol et le décalage
vertical vaut zéro. Les objets déjà utilisés gardent leur support ; les archives,
huiles et plaques ramassées disparaissent comme auparavant.

## Perspective et visibilité

La focale est `largeur / (2 × tan(FOV / 2))`. Murs et accessoires utilisent ce
même plan image et la profondeur perpendiculaire à la caméra. Les rayons passent
par le centre des colonnes. La hauteur des murs vaut 1,20 case et la hauteur
d'œil 0,65 case. Le pied d'un objet est projeté à
`horizon + hauteur_œil × focale / profondeur`.

Les dimensions ne sont plus uniformes ni plafonnées selon la hauteur d'écran.
Un plan proche de 0,06 case élimine les projections derrière la caméra et les
singularités. Le tri et les masques par colonnes de WD-045 sont conservés : la
partie d'un objet cachée par un mur reste exclue. Les anciennes silhouettes des
menaces reçoivent également une échelle et un pivot au sol ; leur comportement
et leurs collisions ne changent pas.

## États réellement représentés

- La sortie existe avant le déverrouillage : panneau et barres fermés, puis
  ouverture sombre, liseré clair et flèche. Son repère textuel de destination et
  son déclenchement appartiennent au moteur/HUD et ne sont pas ajoutés par ce module.
- Les objectifs accessibles ou insuffisamment liés gardent leurs deux teintes
  d'accent. Un objectif validé reçoit aussi une coche, indépendante de la couleur.
- Le support et les quatre repères d'un miroir restent fixes. Seule son aiguille
  tourne. La direction cible reçoit un point après `revealed`, jamais avant.
  Un miroir essayé mais encore désaligné porte une croix discrète.
- Une canalisation en cours reçoit des crochets fixes et une jauge sur son socle.
  Un souvenir pendant le défi de réponse reçoit ces crochets et un portrait éclairci.
- Aucune erreur de séquence n'est inventée dans le rendu : le jeu ne conserve
  pas d'état individuel d'erreur pour ces objets. Le retour d'erreur existant
  reste assuré par le message de jeu et la remise à zéro de la séquence.

## Matériel tenu et accessibilité

Le modèle FPS associe manche, main, lampe et boîtier de signal au poignet. Sa
pose dépend seulement des dimensions du viewport ; elle ne dépend ni du FOV,
ni de l'angle du joueur, ni du temps, ni du tremblement du monde. Le réticule
reste libre. La lampe distingue allumage et batterie épuisée. Le boîtier montre
le mode du projecteur, l'état du lien et le signal en cours, sans ajouter une
commande ou modifier son délai.

`brightness` vaut 1 en l'absence de réglage et est borné localement entre 0,7 et
1,6. Le filtre s'applique au monde et au matériel, en conservant le contraste
renforcé. Le rendu n'écrit pas dans les options.

`reduceFlashes` supprime le flash de magnésium, le clignotement de lien faible et
le voile oscillant plein écran. Il conserve des témoins locaux fixes sur le
boîtier. La classe CSS `reduce-flashes` fige aussi le repère de lien du HUD.
Le magnésium n'a pas de modèle d'arme dédié : sa plaque est représentée
dans le monde et son utilisation par ce témoin. `flashTime`, l'étourdissement,
les dégâts, les délais et les défis ne sont pas modifiés. `reduceMotion` coupe
le tremblement et fige aussi le voile si les éclats restent autorisés.

## Vérification et limites

Les tests Node exécutent les méthodes de production avec un contexte Canvas
espion. Ils couvrent les régressions de sortie et d'occlusion, les géométries
distinctes, les états, les rapports de perspective, les appuis sur 320×568,
640×360, 1280×720 et 2560×1080 aux FOV 50°, 66° et 90°, la stabilité du matériel,
la luminosité et les effets réduits sans avance du temps de simulation.

Ces tests vérifient calculs et commandes de dessin ; ils ne mesurent pas les
pixels ni la lisibilité humaine. La recette visuelle reste ouverte pour WD-008,
WD-010, WD-011, WD-013, WD-016, WD-018 et WD-025 : reconnaissance en basse lumière,
contraste renforcé, états côte à côte, proportions ressenties en mouvement,
proximité des murs, recouvrement du HUD/tactile en portrait et confort des effets.
Aucun navigateur ni recette humaine n'a été exécuté pour ce lot.

Le build copie `src/`. Le manifeste généré du lot d'intégration inclut
`src/visuals.js` et son empreinte SHA-256 parmi les 14 fichiers du précache.
Le test de build vérifie l'égalité entre sources et artefact ; la stratégie
atomique du cache est décrite dans le rapport d'audit.
