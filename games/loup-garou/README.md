# Module TSNT Games — Loup-Garou

Ce dossier contient exclusivement le module Loup-Garou. Il est conçu pour pouvoir être retiré sans toucher aux autres fonctions de TSNT-2.0.

## Règles d'isolation

- Aucun changement des tables, fonctions, politiques ou données métier existantes de TSNT-2.0.
- Le module fonctionne sans table Supabase : aucune donnée de partie n’est envoyée au serveur.
- Tous les fichiers du jeu restent dans `games/loup-garou/`.
- L'application principale ne fera qu'exposer un point d'entrée vers le module.
- Le module ne doit pas modifier les profils, rôles associatifs, adhésions, activités, inscriptions, comptabilité ou documents.
- Aucun secret Supabase ne sera placé dans le navigateur.
- La suppression du module devra être documentée dans un script de désinstallation dédié, sans requête destructive exécutée automatiquement.

## Périmètre de la première version

1. Préparation de partie et liste de joueurs.
2. Catalogue des rôles et filtres par boîte/extension.
3. Composition automatique selon le nombre de joueurs, avec ajustement manuel.
4. Attribution secrète des rôles.
5. Conduite de partie locale sur un seul téléphone partagé, avec maître du jeu ; pas de synchronisation multi-appareils.
6. Conduite des nuits, pouvoirs, votes, égalités et morts.
7. Conditions de victoire et fin de partie.
8. Mode maître du jeu sur un seul téléphone, en paysage, avec table circulaire et narration textuelle contextuelle.
9. Écrans d'interaction privés : le maître du jeu tend le téléphone au joueur concerné, qui effectue son choix sans voir les informations des autres rôles.
10. Sauvegarde locale et reprise d’une partie sur le même appareil et le même navigateur.

## Architecture prévue

- `index.html` : entrée autonome du prototype.
- `app.js` : préparation, table circulaire, narration contextuelle et conduite de partie.
- `engine.js` : moteur local et transitions d'état.
- `roles.js` : catalogue des rôles et métadonnées.
- `interactions.js` et `interaction-ui.js` : écrans privés remis au joueur concerné.
- `game.css` et `interaction.css` : styles strictement limités au module.
- `engine.test.js` : tests du moteur avec Node.js (`npm test`).
- `data/` : scénarios et compositions proposées.
- `tests/` : tests des règles et des cas limites.
- Aucun backend ni migration Supabase ne sont requis pour ce mode local.

## Principes de jeu

- Le maître du jeu peut être un joueur externe à la partie ou un joueur qui participe.
- Les rôles et informations privées ne doivent jamais être transmis aux joueurs qui ne sont pas autorisés à les voir.
- Les actions sensibles et les transitions sont validées par le moteur local ; aucune base de données n’est nécessaire.
- Le mode retenu est celui avec maître du jeu et téléphone partagé ; le mode sans narrateur est volontairement mis de côté.
- Le téléphone du maître du jeu affiche la table, les joueurs, les rôles et le texte de narration adapté à la composition.
- Pour une action secrète, l'écran bascule sur une interface privée dédiée au joueur concerné, puis revient à la conduite de partie après validation.
- La voix de synthèse est facultative : le maître du jeu n'a pas à lire les textes à voix haute.
- Les interactions privées et les transitions doivent être utilisables en orientation paysage, avec un avertissement si le téléphone reste en portrait.
- Les règles particulières (égalité, révélation des rôles, ordre des pouvoirs, amoureux, rôles évolutifs) seront paramétrables lorsque les variantes officielles divergent.

## Propriété intellectuelle

Les noms des personnages peuvent être référencés pour identifier les rôles. Les descriptions, aides de jeu, illustrations et éléments d'interface de TSNT seront rédigés ou créés spécifiquement pour le projet. Aucun scan de carte, illustration commerciale ou texte de livret ne sera reproduit.

## État

- [x] Branche de développement créée depuis `main`.
- [x] Dépôt et architecture actuelle inspectés.
- [x] Projet Supabase TSNT-2.0 identifié en lecture seule.
- [x] Catalogue des rôles du périmètre actuel structuré ; les fonctions et rôles nécessitant des cartes physiques sont signalés.
- [x] Moteur local étendu ; 87 tests unitaires (80 moteur + 7 sauvegarde) et 8 passages de recette navigateur (4 scénarios sur ordinateur et mobile paysage) ; dernier contrôle CI réussi : 87/87 tests unitaires et 8/8 passages navigateur.
- [x] Interface de préparation et table circulaire du maître du jeu.
- [x] Temps d’échange configurable au lancement : 1 minute par défaut, de 30 secondes à 10 minutes ou sans minuterie ; compte à rebours automatique à chaque réveil du village et passage anticipé au vote possible.
- [x] Première base des interactions privées (Sorcière, Voyante, Cupidon, Renard, Voleur, Chasseur, Joueur de Flûte, Corbeau, Loups-Garous, Salvateur).
- [x] Table circulaire, cartes joueurs, consultation du rôle et narration contextuelle.
- [x] Branchement initial des interactions privées sur le moteur (Sorcière, Voyante, Cupidon, Renard, Corbeau, Salvateur, Loups-Garous).
- [x] Premiers pouvoirs avancés branchés : infection du Père des Loups, attaque conditionnelle du Grand Méchant Loup, attaque individuelle du Loup-Garou Blanc, résistance initiale de l’Ancien, perte des pouvoirs villageois (y compris les indices passifs) si l’Ancien est éliminé par le village, révélation de l’Idiot du Village et victoire du Joueur de Flûte.
- [x] Réaction du Chasseur après élimination, y compris si sa mort est provoquée par le chagrin d’un amoureux ; les tirs peuvent déclencher une nouvelle réaction en chaîne.
- [x] Bouc Émissaire : remplace les joueurs ex æquo lors d’une égalité et choisit qui pourra voter ou non le lendemain ; le vote est attribué nominativement pour faire respecter cette restriction.
- [x] Chevalier à l’Épée Rouillée : si les loups le dévorent, le premier loup coupable situé à sa gauche est contaminé et meurt au début de la nuit suivante ; sa disparition est annoncée au matin.
- [x] Réactions à la mort du Colosse : choix d'un attaquant parmi les loups encore vivants.
- [x] Petite Fille : phase d'espionnage pendant l'action des loups ; le narrateur confirme si elle a été repérée et le moteur applique sa substitution à la victime.
- [x] Voleur : deux cartes de réserve réellement ajoutées à la composition (joueurs + 2), sans duplication aléatoire ; échange obligatoire si les deux réserves sont des Loups-Garous.
- [x] Capitaine : élection au premier jour, voix double, départage des égalités et transmission du titre après élimination.
- [x] Chien-Loup : choix définitif du camp à la première nuit ; s'il rejoint les loups, il est intégré à leur groupe de vote.
- [x] Deux Sœurs et Trois Frères : réveil groupé lors de la première nuit et reconnaissance des membres du groupe.
- [x] Villageois-Villageois : identité marquée comme publiquement connue dès la préparation.
- [x] Ange : victoire s’il est éliminé par le village au premier jour.
- [x] Juge Bègue : second vote consécutif sans débat, déclenché par un signal secret.
- [x] Juge Bègue : signal secret mémorisé la première nuit, activation par le maître du jeu pendant le premier vote, puis second vote immédiat sans débat ; pouvoir utilisable une seule fois.
- [ ] Finaliser les pouvoirs avancés et vérifier les variantes officielles avec les règles choisies par l’association.
- [x] Mode local sans Supabase retenu ; aucune synchronisation multi-appareils prévue.
- [ ] Intégration dans le menu TSNT-2.0 après validation du prototype.
- [ ] Exécuter le plan de recette manuelle sur un vrai téléphone partagé : `MANUAL_TEST_PLAN.md` (la recette automatisée navigateur ne remplace pas ce test réel).


## Victoire des amoureux de camps opposés

Lorsque les deux derniers joueurs vivants sont les amoureux et que l'un appartient au camp des Loups-Garous tandis que l'autre appartient à un camp opposé, ils remportent seuls la partie. Le moteur vérifie aussi qu'aucune victoire prématurée du couple n'est déclenchée tant qu'un troisième joueur survit.

## Servante Dévouée

Après une élimination par le vote du village et avant la révélation de la carte, la Servante Dévouée encore vivante peut choisir de conserver son rôle ou d'endosser secrètement celui de la personne éliminée. Elle ne peut pas utiliser ce pouvoir si elle est amoureuse. En cas d'échange, la carte de la personne éliminée devient celle de la Servante ; le nouveau rôle est réinitialisé pour sa prochaine activation nocturne, avec les exceptions qui nécessitent un traitement dédié. Les effets personnels non transmissibles (amour, charme, titre de Capitaine) ne sont pas copiés.

## Fiabilisation de la distribution du Voleur

Le mélange a été corrigé pour garantir que le Voleur et au moins un Loup-Garou soient bien distribués aux joueurs, quelles que soient leurs positions après mélange. Les deux cartes de réserve restent réellement au centre. Un test répète 200 mélanges pour contrôler cette contrainte.

## Sauvegarde et reprise locale

Depuis le lot de sauvegarde, l'application enregistre automatiquement l'état de la partie dans le stockage local du navigateur après les transitions de jeu et à intervalles réguliers pendant le compte à rebours. La durée restante est restaurée à la reprise au lieu de repartir de zéro. Au retour sur l'écran de préparation, le maître du jeu peut reprendre la dernière partie sauvegardée. La reprise restaure les joueurs, les rôles, les phases, les votes, les interactions déjà résolues, les options du Capitaine et le temps d'échange restant.

La sauvegarde est strictement locale à l'appareil et au navigateur utilisés : elle n'est ni chiffrée, ni synchronisée, ni envoyée à Supabase. Il faut donc protéger l'accès au téléphone partagé. Le bouton « Nouvelle partie » efface la sauvegarde après confirmation. Les sauvegardes d'une version de schéma inconnue ou corrompues sont ignorées.

## Prototype jouable local — état actuel

Le prototype est autonome et ne nécessite pas Supabase. Il permet de saisir les joueurs, d'ajuster une composition (avec deux cartes supplémentaires pour le Voleur), de distribuer les rôles, de conduire les nuits, d'afficher les interactions privées, de gérer l'espionnage de la Petite Fille, d'élire le Capitaine, de transmettre son titre, de révéler le jour, de comptabiliser les votes et de gérer un départage. Le narrateur consulte les cartes en touchant les joueurs autour de la table.

Les règles non encore implémentées sont volontairement signalées dans l'interface et ne doivent pas être considérées comme prises en charge. Le prototype ne doit pas être fusionné dans main ni ajouté au menu de production avant les tests fonctionnels et la validation de l'association.


## Règles déjà traitées dans le moteur

Le moteur gère maintenant, en plus des pouvoirs précédents :

- La première attaque des Loups-Garous ne tue pas l'Ancien ; son avantage est ensuite consommé.
- L'Infect Père des Loups peut convertir la victime de l'attaque en membre du camp des loups, une seule fois.
- Le Grand Méchant Loup dispose d'une action supplémentaire tant qu'aucune infection n'a eu lieu ; il peut aussi choisir de ne pas l'utiliser.
- Le Loup-Garou Blanc dispose d'une action individuelle une nuit sur deux et vise un autre membre du camp des loups.
- L'Idiot du Village survit à sa première élimination par vote et perd ensuite son droit de vote.
- Le Joueur de Flûte remporte la partie lorsque tous les autres joueurs encore vivants sont charmés.

Ces règles constituent une implémentation de travail. Les rôles à variantes, les réactions en chaîne et les conditions de victoire de tous les solitaires ne sont pas encore considérés comme finalisés. Une validation avec les règles exactes retenues par TSNT reste nécessaire.


## Temps d'échange avant le vote

Le maître du jeu choisit la durée pendant la préparation de la partie. La valeur initiale est d'une minute. Les choix proposés vont de 30 secondes à 10 minutes, avec une option sans minuterie. Le compte à rebours démarre à chaque réveil du village après la résolution de la nuit. À la fin du temps, le maître du jeu peut activer le mode vote ; il peut également écourter la discussion si le village est prêt. Le vote ne peut être clôturé qu'après activation du mode vote. Le workflow vérifie également la syntaxe des principaux fichiers JavaScript avec `node --check`.


## Réaction du Chasseur

Lorsqu'un Chasseur est éliminé, le moteur met sa réaction en attente et suspend la suite de la partie. Le maître du jeu choisit avec lui une cible encore vivante sur le téléphone. Si cette cible est liée à un amoureux qui possède lui aussi une réaction, celle-ci est ajoutée à la file et résolue à son tour. La vérification de victoire et la reprise de la journée n'ont lieu qu'après la dernière réaction.


- Si l'Ancien est éliminé par le village, le moteur désactive les actions nocturnes des rôles du camp villageois pour les nuits suivantes. Cette règle ne se déclenche pas lorsque l'Ancien est éliminé par les loups.


La dernière évolution du moteur ajoute la résolution interactive du dernier tir du Chasseur et la conséquence de l'élimination de l'Ancien par le village. Le workflow vérifie les tests du moteur et la syntaxe des principaux fichiers JavaScript.


## Bouc Émissaire

En cas d'égalité au vote du village, si le Bouc Émissaire est vivant, il est éliminé à la place des joueurs ex æquo. Sa dernière prérogative est ensuite présentée sur le téléphone : il sélectionne les joueurs qui seront les seuls autorisés à voter le lendemain, ou ceux qui en seront privés. La restriction ne s'applique qu'à la prochaine journée puis est automatiquement levée. Sans Bouc Émissaire vivant, le départage manuel existant reste disponible.

Cette mécanique suit la règle de l'extension Nouvelle Lune. La composition et les variantes retenues restent configurables par le maître du jeu.


## Chevalier à l'Épée Rouillée

Si le Chevalier est tué par l'attaque du groupe des Loups-Garous (et non par une autre cause), le moteur parcourt les places vers sa gauche et identifie le premier loup ayant participé à cette attaque. Ce loup reste vivant pendant la journée suivante, puis est éliminé au démarrage de la nuit d'après. Son élimination est ajoutée au bilan révélé au matin. La règle tient compte des places conservées autour de la table, même après des éliminations.

## Ange

L'Ange remporte immédiatement la partie s'il est éliminé par le vote du village au premier jour. Une élimination par une autre cause ou lors d'une journée ultérieure ne déclenche pas sa victoire.

## Votes nominatifs après le Bouc Émissaire

Lorsque la restriction du Bouc Émissaire est active, le maître du jeu enregistre chaque vote en sélectionnant d'abord le votant autorisé, puis la cible de son vote. Le moteur refuse les votes des joueurs interdits, empêche un même joueur de voter deux fois et calcule le résultat à partir des votes effectivement enregistrés.


## Rôles ajoutés au dernier lot

Le Voleur dispose de deux cartes supplémentaires réellement issues de la composition : elles ne sont pas dupliquées aléatoirement et sa carte est toujours distribuée à un joueur. La Petite Fille est appelée au moment de l'action des loups ; le maître du jeu indique si elle a été repérée, et le moteur applique alors la substitution de victime. Le Chien-Loup choisit son camp avant le réveil collectif des loups. Les Deux Sœurs et les Trois Frères sont appelés ensemble pour se reconnaître. Le Villageois-Villageois est signalé comme identité connue publiquement.

Le Capitaine est optionnel dans la préparation. Lorsqu'il est activé, une élection est proposée au premier jour ; son vote compte double et il transmet son titre à un successeur s'il est éliminé.


## Abominable Sectaire

Quand le rôle est présent, le maître du jeu répartit les joueurs en deux groupes publics (A/B) pendant la préparation. Le groupe de chaque joueur est visible sur sa carte. L'Abominable Sectaire gagne seul dès qu'il est encore vivant, conserve son camp solo et qu'aucun membre du groupe opposé ne survit. S'il est infecté par le Père des Loups, il rejoint le camp des Loups-Garous et ne peut plus gagner comme Sectaire. Le maître du jeu attribue librement le groupe A ou B à chaque joueur avant la distribution des rôles ; la répartition est publique et reste attachée aux sièges pendant toute la partie.


## Comédien

La préparation exige trois jetons de pouvoirs compatibles : Voyante, Renard, Corbeau ou Salvateur. Si l'un de ces rôles figure aussi dans la composition, sa carte est mise de côté et remplacée par un Simple Villageois afin qu'elle ne soit pas distribuée deux fois. Le Comédien est appelé chaque nuit tant qu'il lui reste des jetons. Il choisit un jeton, puis utilise immédiatement l'interaction correspondante sur le téléphone. Le jeton utilisé est consommé et ne peut pas être repris ; les autres restent disponibles pour les nuits suivantes. Après le troisième pouvoir, le Comédien devient Simple Villageois. Cette première intégration limite volontairement les choix à quatre pouvoirs nocturnes dont l'action est déjà prise en charge par le moteur, afin d'éviter de proposer des rôles dont les règles ne sont pas exécutées.


## Rôles de l’édition anniversaire

- **Colosse** : s'il est éliminé par l'attaque nocturne des loups, il choisit l'un de ses attaquants encore vivant et l'entraîne dans sa chute. Le choix est géré comme une réaction du maître du jeu.
- **Marionnettiste** : la première attaque collective des loups détruit sa marionnette ; il survit, son identité est révélée et l'interface indique qu'il ne peut plus parler. Une nouvelle élimination le tue normalement.
- **Singe Savant** : il est appelé chaque nuit jusqu'à ce qu'il utilise son enquête. Il peut observer plusieurs villageois au cours d'une même nuit, puis arrêter ; s'il découvre un Loup-Garou, il est éliminé immédiatement.
- **Puissante Mère des Loups** : après l'action collective des loups, elle peut choisir un villageois lors de chacune des deux premières nuits pour le transformer secrètement en Simple Villageois. Le lien amoureux éventuel est conservé.


## Pyromane et Vagabonds

Le Pyromane peut désigner une maison une seule fois. Dans cette version numérique, chaque siège de joueur représente une maison : son occupant devient Vagabond, mais reste en jeu avec son rôle et son camp. Si la maison incendiée abrite la victime de l'attaque collective des loups, le premier loup attaquant situé à sa droite est éliminé à sa place et l'attaque ne fait aucune autre victime. Les Vagabonds ne peuvent plus être ciblés par le Pyromane ni par le Corbeau. Cette représentation par siège est une adaptation de l'extension Le Village ; elle ne reproduit pas les bâtiments physiques ni les autres pouvoirs de bâtiments.


## Gitane (sans philtre)

La Gitane peut confier une carte Spiritisme physique à un joueur vivant désigné comme Spirite, une fois par nuit. Le module suit les cinq utilisations disponibles, conserve plusieurs séances en attente si nécessaire et mémorise le premier joueur éliminé, qui répond à chaque question par oui ou non. Les cartes Spiritisme officielles de l'extension Nouvelle Lune restent nécessaires : leur texte n'est pas reproduit dans l'application.


## Garde Champêtre

Le Garde Champêtre est traité comme une fonction publique, et non comme une carte personnage. Le maître du jeu peut activer cette fonction à la préparation ; après l'élection, le Capitaine nomme un joueur vivant différent de lui. Le titulaire peut annoncer une carte Événement à partir du jour suivant, être révoqué par le Capitaine, ou être remplacé après son élimination. L'application conserve l'annonce dans le journal, mais l'effet de la carte reste appliqué manuellement à partir du paquet physique Nouvelle Lune.


## Limites d'extensions et matériel physique

Le module couvre les cartes personnages listées dans le catalogue et les pouvoirs explicitement décrits ci-dessus. Certains éléments d'extension restent volontairement liés au matériel physique : les cartes Spiritisme de la Gitane et les cartes Événement du Garde Champêtre doivent être fournies par le jeu. Les effets des cartes Événement sont annoncés et consignés dans le journal, mais ne sont pas automatiquement interprétés par le moteur. Les autres pouvoirs de bâtiments du Village (Fermier, Confesseur, Rebouteux, Bailli, etc.) ne sont pas inclus dans ce périmètre. Le Pyromane utilise une adaptation numérique où chaque siège représente une maison.


Le plan de recette manuelle est dans [MANUAL_TEST_PLAN.md](./MANUAL_TEST_PLAN.md). Il reste à exécuter sur un vrai téléphone avant toute intégration en production.


## Vérification navigateur

Le workflow GitHub Actions exécute les tests unitaires du moteur et de la sauvegarde, vérifie la syntaxe JavaScript, puis lance quatre scénarios Playwright sur Chromium ordinateur et mobile en paysage : préparation et action privée, rejet des prénoms en double, sauvegarde et reprise après actualisation, présence du point d’entrée TSNT Games dans l’application associative. Les résultats détaillés sont conservés comme artefact du workflow en cas d’échec.


## Nouveau parcours de distribution (version 2)

1. La première étape affiche une table centrale et des places numérotées. Les joueurs sont saisis dans l’ordre autour de la table ; les places peuvent être ajoutées ou retirées (5 à 24 joueurs).
2. La deuxième étape propose une composition adaptée au nombre de prénoms saisis. Les rôles peuvent être ajustés avant validation.
3. Le téléphone circule ensuite entre les joueurs : chacun voit son prénom, touche « Dévoiler mon rôle », lit le résumé privé, puis touche « Masquer et passer au joueur suivant ». Le rôle est masqué avant l’arrivée du joueur suivant.
4. À la fin, le téléphone revient au maître du jeu qui démarre la première nuit.

La progression de distribution et l’état de révélation sont sauvegardés localement pour permettre une reprise après actualisation. Les rôles non publiquement révélés ne sont plus affichés sur les places de la table pendant la partie.
