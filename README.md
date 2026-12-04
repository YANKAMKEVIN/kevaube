# Kevaube — Chroniques d'un village au bout du monde

Jeu de gestion de colonie, en français, jouable dans le navigateur (ordinateur et téléphone).

Huit fondateurs, une charrette et un feu au fond d'une vallée. Les villageois vivent seuls : ils mangent, dorment, ont froid, tombent malades, s'aiment, ont des enfants, vieillissent et meurent. Vous ne les commandez pas un par un. Vous décidez de ce que le village bâtit, de qui y travaille et de ce qu'il découvre, puis vous les regardez faire face aux saisons.

## Ce qu'il y a dans le jeu

- **Une campagne de 12 chapitres** qui va du premier feu jusqu'à l'allumage du Grand Phare, une merveille bâtie en trois étapes. Comptez plusieurs heures de jeu : en difficulté « Rude », il faut 8 à 15 années de jeu pour en voir le bout. Après la victoire, la partie continue en mode libre.
- **Des villageois autonomes.** Chacun a cinq besoins (faim, repos, chaleur, santé, humeur), des traits de caractère, des souvenirs qui pèsent sur son humeur, un foyer, un métier et une famille. Les enfants deviennent adultes, et les générations se succèdent.
- **Quatre saisons qui changent tout.** Les champs ne poussent qu'en été. L'hiver apporte neige et grand froid, si bien qu'il faut prévoir bûches, manteaux et réserves.
- **26 bâtiments et 14 ressources**, avec des chaînes de production : bois → bûches, grain → pain, fer → outils, cuir → manteaux.
- **18 découvertes**, faites à l'école.
- **13 événements** : loups, blizzard, fièvre, incendie, caravanes marchandes, aurores, fêtes…
- **3 vallées** (Val d'Aube, Lac des Brumes, Hauts Plateaux) et **3 difficultés** (Douce, Rude, Implacable). Chaque partie se joue sur une carte générée.
- **Direction artistique « conte nordique à l'aube ».** Tout est peint par le code : un sol en relief, des forêts qui changent de couleur selon la saison, la neige, la nuit avec des fenêtres éclairées, la météo. La musique est une harpe pentatonique et l'ambiance (vent, oiseaux) est synthétisée en direct.

## Jouer

```bash
npm install
npm run dev
```

Ajouter `?seed=42` à l'adresse fixe la vallée générée, ce qui permet de rejouer une partie à l'identique.

Les commandes :

| Action | Ordinateur | Téléphone |
|---|---|---|
| Se déplacer | glisser, ou flèches / ZQSD | glisser |
| Zoomer | molette | pincer |
| Bâtir | B, choisir, puis cliquer sur la carte ; sans souris : B, Tab jusqu'au bâtiment, Entrée, flèches pour viser, Entrée pour bâtir | « Bâtir », choisir, toucher pour viser, puis toucher l'aperçu |
| Vitesse | Espace (pause), 1 à 4 | boutons en haut à droite |
| Annuler / Menu | Échap | ☰ |
| Boutons et fenêtres | Tab / Maj+Tab, Entrée | toucher |

## Identité : chronique gravée sur bois (1.3.0)

Le menu est un objet du monde du jeu : un feuillet de chronique posé sur le village, qui vit dans la vignette gravée au milieu de la page.

- **Matière.** Parchemin à double filet gravé pour les pages (feuillet de titre, fenêtres, fiches, page de chapitre), bois encré pour la réglette d'outils et la consigne. Plus de cartes arrondies ni de pastilles : coins vifs partout.
- **Lettrage.** IM Fell English SC pour les titres et les boutons (fichier woff2 embarqué dans `src/fonts/`, licence OFL à côté : `src/fonts/OFL-IM-Fell-English-SC.txt`). Chaque titre porte sa lettrine dans un bloc d'encre.
- **Boutons.** Une ligne de chronique avec sa lettrine (`src/ui/chronique/ligne.ts`), des renvois à pied-de-mouche, des cartouches à pans coupés pour les petites actions.
- **Vocabulaire.** On ne « joue » pas : on **ouvre la chronique**, on **reprend le récit**, on consigne la partie, on referme la chronique (`src/ui/chronique/texte.ts`).
- **Mouvement.** La braise respire sous la lettrine principale (opacité et échelle seulement) ; elle reste fixe sous `prefers-reduced-motion`.
- **Couleurs.** Encre `#23201C`, parchemin `#E8DCC0`, vert-de-gris `#5F6B58` pour ce qui est accompli, et la braise `#E86A2A`, seule couleur vive : lettrine principale, alerte, ce qui avance. Les glyphes des ressources sont passés à l'encre. `tests/palette.test.ts` et `tests/chronique.test.ts` le vérifient.

## Qualité et technique

- **TypeScript strict** et modulaire. Le cœur de la simulation (`src/core`) est indépendant du rendu (`src/render`) et de l'interface (`src/ui`). Aucun fichier ne dépasse 400 lignes, et une règle ESLint l'impose.
- **Simulation déterministe** à pas fixe (10 tics par seconde à vitesse ×1). Une même graine jouée avec les mêmes commandes donne exactement le même monde.
- **Sauvegarde versionnée et robuste.** Elle utilise :
  - une enveloppe JSON avec somme de contrôle ;
  - des migrations successives (v1 → v2 → v3), toutes testées ;
  - un nettoyage défensif des données ;
  - une copie de secours automatique pour chaque emplacement ;
  - 4 emplacements, dont la sauvegarde automatique à chaque aube ;
  - un repli en mémoire si le stockage du navigateur est bloqué.

  Une partie rechargée reprend au tic près.
- **Performance mobile.**
  - Le sol est pré-rendu par blocs de 16×16 cases, et les sprites de bâtiments et d'arbres sont mis en cache par palier de zoom.
  - L'éclairage est calculé en demi-résolution.
  - La qualité baisse toute seule si le rendu dépasse 14 ms.
  - La densité de pixels est plafonnée selon la qualité (2× au plus, même sur un écran 3×).
  - Onglet caché : la boucle d'images s'arrête (ni simulation, ni rendu, ni son) et reprend sans rattrapage.
  - Pas d'allocation inutile par image : liste de dessin recyclée, bâtiments, habitants et loups dessinés par un « peintre » unique (aucune fermeture par objet), caches de sprites à clés numériques (aucune chaîne fabriquée), couleurs de l'eau et des cultures précalculées, projection caméra sans objet temporaire. Mesuré sur un village de 76 bâtiments et 44 habitants : 167 Ko alloués par image avant, 77 Ko après.
  - L'écran titre s'affiche tout de suite : le village de démonstration joue ses 30 jours d'avance par tranches de 6 ms par image au lieu de bloquer le démarrage.
- **Tests automatisés (Vitest).** Ils couvrent :
  - le générateur aléatoire et le bruit ;
  - les cartes et la recherche de chemin ;
  - le placement et l'accès aux entrées ;
  - les besoins et la population ;
  - les événements, le savoir et les chapitres ;
  - la sauvegarde : migrations, corruption, copie de secours, quota plein ;
  - les chantiers, les chemins et le Grand Phare ;
  - les saisons : pousse des cultures, gel, neige, sécheresse ;
  - la boucle de jeu : pas fixe, plafond de densité de pixels, qualité automatique, jalons de partie ;
  - le premier geste guidé (ce que la main désigne à chaque étape) et le profil du joueur, avec sa migration ;
  - la fin de partie : surtitres, phrase d'exploit, cause de l'échec, suite annoncée ;
  - la palette : contrastes d'au moins 4,5:1, simulation de daltonisme (ΔE d'au moins 10), jamais la couleur seule ;
  - **une campagne entière gagnée par le bot**.
- **Parcours complet automatisé (Playwright)** : `npm run e2e` joue dans un vrai navigateur. Il est **déterministe** : graine fixe et horloge simulée (`?clock=manual`), la partie n'avance que par commandes, jamais au rythme des images réelles. La victoire tombe donc toujours le même jour (la CI le vérifie avec `E2E_EXPECT_DAY`).
  1. Il fonde un village et pose des bâtiments à la souris.
  2. Il trace un chemin à la souris, ouvre toutes les fenêtres, sauvegarde, puis laisse le bot jouer jusqu'à la victoire.
  3. Il recharge la page, reprend la sauvegarde automatique et charge l'emplacement 1.
  4. Il vérifie qu'un onglet caché arrête la boucle, puis qu'elle reprend.
  5. Il termine par un parcours tactile sur un écran de téléphone 3× (densité de pixels plafonnée).

  Les captures vont dans `e2e/out/`. Variables utiles : `E2E_PORT` (port du serveur ; par défaut un port libre tiré entre 5200 et 5999, jamais un serveur déjà lancé, et la page servie est vérifiée), `E2E_SEED`, `E2E_MAX_DAYS`, `E2E_EXPECT_DAY` (jour de victoire attendu), `CHROMIUM_PATH`.
- **Accessibilité** (`npm run e2e:acces`, 153 vérifications dans Chromium).
  - **Clavier.** Chaque fenêtre est une fenêtre de dialogue : le focus y entre, Tab et Maj+Tab y restent, Échap la ferme et rend le focus au bouton qui l’avait ouverte. Un contour épais (encre sur le parchemin, braise sur le bois et la carte) montre toujours le focus. On bâtit sans souris (voir les commandes). Le chapitre se replie avec Entrée. Les flèches ne déplacent plus la carte derrière une fenêtre, et une flèche tenue pendant un Alt+Tab ne fait plus défiler la carte sans fin.
  - **Fenêtres vivantes.** La fiche d’un bâtiment et les fenêtres Habitants, Savoir, Caravane et Chronique se redessinent 4 fois par seconde. Elles gardent maintenant le focus clavier, et attendent qu’un bouton enfoncé soit relâché avant de se redessiner.
  - **Au doigt.** Sur sept tailles, du 320 px au téléphone couché et à la tablette, chaque bouton fait au moins 44 px, tient dans l’écran et n’est recouvert par rien. Sur téléphone couché, le chapitre est replié et la fiche ne cache plus les vitesses. Les tailles des boutons ne changent pas à la souris.
- **Grille mobile** (`npm run e2e:grille`, 242 vérifications dans Chromium, sur 412 × 915 et 360 × 640).
  - **Accueil.** Une seule ligne à lettrine de braise (« Ouvrir la chronique », ou « Reprendre le récit » quand une partie est gardée), centrée entre 72 et 79 % de la hauteur, d'au moins 240 × 52 px. Le reste tient en renvois discrets (¶).
  - **Deux touchers avant de jouer.** L'écran de fondation tient sur un petit téléphone sans défiler.
  - **Premier geste guidé.** Une main désigne « Bâtir », la cabane, puis une clairière ; la cible est éclairée, le reste assombri. La main ne prend aucun toucher, s'efface à la première cabane posée et ne revient plus (profil versionné `kevaube.profil`, les appareils d'avant la 1.2.0 sont migrés).
  - **Contrastes mesurés pixel par pixel** sur une carte toute blanche (le pire paysage : la neige), alpha composé : 4,5:1 au moins pour chaque texte, 3:1 pour le logo.
  - **Jamais la couleur seule.** Pastille « ! » sur les alertes, « max » sur une réserve pleine, « manque » sur un coût impayable, croix et tirets sur un emplacement refusé.
  - **Fin de partie.** Huit surtitres de victoire, une phrase qui nomme l'exploit, des lignes qui arrivent toutes les 300 ms et finissent sur le prochain défi. L'échec dit sa cause (faim, froid, fièvre…) et se relance en un toucher.
- **CI bloquante** (`.github/workflows/ci.yml`). Elle enchaîne types, lint, tests, build, parcours navigateur, accessibilité et grille mobile. En parallèle, un balayage de graines (`scripts/seeds.ts`) vérifie que le bot gagne sur 19 parties : Val, Lac et Plateaux en Rude, Val, Lac et Plateaux en Implacable, Val en Douce. Le bot gère sa forêt comme un joueur attentif : une cabane de bûcheron qui n'a plus d'arbre mûr est remplacée par une autre au cœur d'un bois, ses bûcherons y passent, et le forestier se pose au pied des cabanes pour que la forêt repousse. Le déploiement sur GitHub Pages n'a lieu que si tout est vert.

```bash
npm run ci          # tout ce que fait la CI, en local
npx tsx scripts/sim.ts 42 900 val rude   # partie complète sans écran (équilibrage)
npx tsx scripts/seeds.ts lac rude 1400 1 2 3   # le bot gagne-t-il sur ces graines ? (échec = code 1)
```

## Appli Android

APK installable (Capacitor), plein écran, icône et écran de démarrage tirés du village de l’écran titre. L’APK se télécharge depuis le téléphone : <https://github.com/yankamkevin/kevaube/releases/latest/download/kevaube.apk> (l’ouvrir, puis autoriser l’installation).

- Bouton retour, dans le même ordre que la touche Échap :
  - il referme d’abord la fenêtre ouverte, puis le tiroir de construction, repose l’outil en main, désélectionne ;
  - en partie, sinon, il ouvre la pause ;
  - sur la fondation ou le chargement, il revient au titre ; au titre, il replie l’aide puis quitte l’appli.
- Quand l’appli passe derrière, la partie est sauvegardée, le son se coupe et la pause attend au retour.
- Tout est embarqué, polices comprises : l’appli marche hors ligne.

La CI (`.github/workflows/android.yml`) construit l’APK, le fait jouer au doigt sur un émulateur Android (`e2e/android.mjs` : fondation, construction d’une cabane au doigt, fiche, bouton retour, arrière-plan, paysage) puis le publie dans les Releases à chaque fusion. Signature : secrets `ANDROID_KEYSTORE_BASE64` et `ANDROID_KEYSTORE_PASSWORD`, créés par `bash mobile/creer-cle.sh`.

## À décider par Kevin

- **Chemins, rasage et sélection au clavier.** Aujourd’hui on bâtit au clavier (l’aperçu suit le centre de l’écran), mais tracer un chemin, raser ou ouvrir la fiche d’un bâtiment demande encore la souris ou le doigt. Il faudrait un curseur de case au clavier : à quoi doit-il ressembler, et quelles touches ?
- **Manette.** Elle n’est pas prise en charge. Faut-il l’ajouter pour ce jeu de gestion ?
- **Taille des boutons à la souris.** Au doigt, toutes les cibles font 44 px. À la souris, les boutons de vitesse (26 px de haut) et les fermetures (30 px) gardent leur taille d’origine. Faut-il les agrandir aussi ?
- **Notifications sur petit téléphone.** Elles passent au-dessus de la fiche et du tiroir, en transparence (choix d’origine). Faut-il les déplacer ou les masquer pendant qu’une fiche est ouverte ?

## Reste à faire (grille mobile)

- **Nom public, icône et fiche store** : à trancher par Kevin (« Kev » reste une marque discrète).
- **Rétention** : série quotidienne, coffre, vallée du jour. Rien de cela n'existe encore.
- **Notifications** : aucune n'est demandée. Si elles arrivent un jour, pas avant le chapitre 3.
- **Vérification sur le Galaxy A17 de QA** : la grille n'est mesurée que dans Chromium.

## Arborescence

```
src/core/     simulation : monde, colons, besoins, travail, construction, saisons, événements, sauvegarde, bot
src/data/     bâtiments, ressources, découvertes, chapitres, noms
src/render/   rendu Canvas 2D : caméra, sol, bâtiments, personnages, lumière, météo
src/ui/       interface : barre d'état, chapitre, construction, fiches, fenêtres, écrans
src/ui/chronique/  habillage « chronique gravée » : lettrines, lignes de chronique, vocabulaire
src/fonts/    police de titre embarquée (IM Fell English SC, OFL)
src/game/     boucle de jeu (app, horloge, jalons), commandes du joueur, fenêtres, stockage, conseils, premier geste, fin de partie
src/audio/    son synthétisé (WebAudio)
tests/        tests Vitest
e2e/          parcours complet, accessibilité et grille mobile (Playwright)
scripts/      outils d'équilibrage sans écran
```
