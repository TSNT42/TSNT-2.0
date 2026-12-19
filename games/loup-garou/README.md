# Module TSNT Games — Loup-Garou

Ce dossier contient exclusivement le module Loup-Garou. Il est conçu pour pouvoir être retiré sans toucher aux autres fonctions de TSNT-2.0.

## Règles d'isolation

- Aucun changement des tables, fonctions, politiques ou données métier existantes de TSNT-2.0.
- Toutes les futures tables du jeu auront le préfixe `games_`.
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
5. Lobby et synchronisation temps réel.
6. Conduite des nuits, pouvoirs, votes, égalités et morts.
7. Conditions de victoire et fin de partie.
8. Mode maître du jeu sur un seul téléphone, en paysage, avec table circulaire et narration textuelle contextuelle.
9. Écrans d'interaction privés : le maître du jeu tend le téléphone au joueur concerné, qui effectue son choix sans voir les informations des autres rôles.
10. Reconnexion et reprise d'une partie.

## Architecture prévue

- `index.js` : point d'entrée du module.
- `engine.js` : règles pures et transitions d'état, sans dépendance à l'interface.
- `roles.js` : catalogue des rôles et métadonnées.
- `ui.js` : affichage et interactions.
- `styles.css` : styles strictement limités au module.
- `data/` : scénarios et compositions proposées.
- `tests/` : tests des règles et des cas limites.
- `supabase/` : migration SQL et script de désinstallation dédiés au jeu.

## Principes de jeu

- Le maître du jeu peut être un joueur externe à la partie ou un joueur qui participe.
- Les rôles et informations privées ne doivent jamais être transmis aux joueurs qui ne sont pas autorisés à les voir.
- Les actions sensibles et les transitions officielles de partie seront validées côté base de données, pas uniquement par le navigateur.
- Le développement se concentre d'abord sur le mode avec maître du jeu ; le mode sans narrateur est mis de côté.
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
- [ ] Catalogue des rôles vérifié et structuré.
- [ ] Moteur de règles et tests.
- [ ] Interface de préparation.
- [x] Première base des interactions privées (Sorcière, Voyante, Cupidon, Renard, Voleur, Chasseur, Joueur de Flûte, Corbeau, Loups-Garous, Salvateur).
- [ ] Table circulaire du maître du jeu, cartes joueurs et narration dynamique.
- [ ] Branchement des interactions sur le moteur de règles et tests automatisés.
- [ ] Synchronisation Supabase et règles RLS.
- [ ] Intégration dans le menu TSNT-2.0.
- [ ] Tests multi-joueurs et validation avant fusion.
