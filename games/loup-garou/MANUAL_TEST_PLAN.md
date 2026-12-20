# Plan de recette manuelle — TSNT Games / Loup-Garou

Ce plan doit être exécuté sur un vrai téléphone avant toute intégration à la version de production. Le mode cible est un seul téléphone partagé au centre de la table, avec un maître du jeu.

## Préparation
- [ ] Se connecter à TSNT-2.0, ouvrir l’onglet « TSNT Games », puis lancer le Loup-Garou dans un nouvel onglet.
- [ ] Vérifier que l’adresse directe `/games/loup-garou/` ouvre également le module.
- [ ] Ouvrir `games/loup-garou/index.html` dans un navigateur mobile ou via l'hébergement de prévisualisation.
- [ ] Vérifier l'affichage en portrait et en paysage ; le mode paysage doit rester confortable.
- [ ] Créer une partie avec 8 joueurs, puis vérifier les noms, la composition, le Capitaine et le minuteur d'échange réglé par défaut à 1 minute.
- [ ] Vérifier qu'une composition invalide (mauvais nombre de cartes, rôle office ajouté comme carte, groupes du Sectaire incomplets) est refusée avec un message compréhensible.

## Déroulement d'une partie
- [ ] Jouer une première nuit complète avec Voleur, Cupidon, Voyante, Loups-Garous et Sorcière ; vérifier l'ordre des rôles et les interactions privées.
- [ ] Vérifier qu'un téléphone passé à un joueur ne révèle pas les rôles ou choix précédents.
- [ ] Jouer une nuit avec Petite Fille, Pyromane et Corbeau ; vérifier l'interception de l'attaque, le statut Vagabond et les cibles interdites.
- [ ] Tester le Grand Méchant Loup avec une seconde attaque, puis vérifier qu'elle est bloquée après l'élimination d'un Loup-Garou, d'un Chien-Loup ou d'un Enfant Sauvage.
- [ ] Tester le Loup-Garou Blanc avec la meute, puis seul après l'élimination des autres loups.
- [ ] Tester le Colosse tué par l'attaque collective puis par la seconde attaque du Grand Méchant Loup.
- [ ] Tester le Chevalier éliminé par les Loups, par le village et après une réaction de la Servante ; vérifier le choix du premier loup à gauche.
- [ ] Tester la Servante qui prend puis refuse le rôle de l'Ange, du Chevalier et du Pyromane.
- [ ] Tester le Comédien sur trois nuits ; vérifier que les jetons ne sont pas distribués deux fois et qu'il devient Simple Villageois après le troisième pouvoir.
- [ ] Tester la Gitane avec plusieurs cartes Spiritisme en attente et le premier joueur éliminé comme répondant. Les cartes physiques sont nécessaires.
- [ ] Activer le Garde Champêtre ; le Capitaine doit nommer un autre joueur, annoncer au plus un événement par jour et pouvoir le remplacer. Les cartes Événement physiques sont nécessaires.
- [ ] Tester l'Abominable Sectaire avec deux groupes non vides et vérifier sa victoire individuelle.
- [ ] Tester Capitaine, succession, vote double, Bouc Émissaire, Juge Bègue, amoureux de camps opposés et toutes les conditions de victoire.

## Sauvegarde et robustesse
- [ ] Sauvegarder en pleine partie, fermer puis rouvrir le navigateur et reprendre la partie.
- [ ] Vérifier que le minuteur reprend avec le temps restant, sans repartir à une minute.
- [ ] Tester une actualisation pendant une interaction privée, pendant une nuit et pendant le vote.
- [ ] Vérifier que les noms, rôles, choix, journal et réactions restent cohérents après reprise.
- [ ] Tester une partie jusqu'à la victoire et vérifier l'écran final et le récapitulatif.

## Conditions de validation
- [ ] Aucun blocage empêchant de terminer une partie.
- [ ] Aucune révélation accidentelle de rôle pendant le passage du téléphone.
- [ ] Aucun joueur éliminé ne vote ou n'agit encore, sauf règle explicitement prévue.
- [ ] Tous les contrôles tactiles sont utilisables sur le téléphone cible.
- [ ] Tous les tests automatisés passent après les éventuelles corrections.

**Limites connues :** les pouvoirs de bâtiments du Village autres que l'adaptation du Pyromane ne sont pas inclus ; les effets des cartes Événement et les cartes Spiritisme restent gérés avec les cartes physiques.
