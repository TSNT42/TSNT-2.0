# TSNT Games — Cache-cache

Module indépendant du Loup-Garou.

## Architecture
- `index.html` : interface de création, de connexion et de jeu.
- `cache.css` : styles isolés.
- `cache.js` : interface, géolocalisation, compte à rebours, sons et carte.
- `config.js` : URL Supabase et clé publique (aucun secret serveur).
- `engine.js` : règles pures (équipes, rôles, indices, infection, géofence).
- `engine.test.js` : tests unitaires.
- `api.test.js` : tests d’intégration contre le backend de test/projet.
- `tests-browser/cache-cache.spec.js` : tests Playwright mobile et multi-téléphones.
- `supabase/functions/cache-game-api/index.ts` : API serveur avec jetons de salon/joueur.
- `supabase/migrations/` : historique SQL des trois migrations dédiées Cache-cache.

## Carte et terrain
Leaflet + tuiles OpenStreetMap. Le périmètre est un polygone GPS, éditable avant la création du salon. Les positions des joueurs ne sont jamais lues directement depuis le Data API.

## Synchronisation et sécurité
- Un organisateur crée un salon et partage un code aléatoire à 8 caractères.
- Chaque téléphone rejoint avec son propre prénom et reçoit un jeton aléatoire éphémère.
- Les jetons sont stockés sous forme de hash côté serveur ; les jetons en clair restent dans `sessionStorage` sur l'appareil concerné.
- Les tables `cache_rooms`, `cache_players` et `cache_events` ont RLS activé et aucun droit de lecture/écriture accordé à `anon` ou `authenticated`. Seule l'Edge Function utilise la clé secrète côté serveur.
- Les positions sont accessibles à l'organisateur et aux chasseurs/infectés pour les joueurs encore cachés. Les joueurs cachés ne reçoivent ni la position des chasseurs, ni celle des autres joueurs.
- Les codes font 8 caractères ; les créations et tentatives de connexion sont limitées par IP (IP hachée côté serveur) ; les salons expirent au bout de 12 heures. Les données GPS sont effacées à la fin de la partie, l’historique des statuts est conservé.
- Les téléphones interrogent le serveur toutes les 3 secondes et transmettent les positions GPS lorsqu'ils sont actifs. Les indices sont calculés depuis l'heure serveur de départ, pas depuis l'ouverture de l'écran.

## Limites mobiles à ne pas masquer
Les navigateurs mobiles peuvent suspendre le GPS, les minuteries et l'audio lorsque l'application passe en arrière-plan ou que l'écran est verrouillé. Le son est débloqué par une action explicite du joueur ; une alerte en arrière-plan ne peut pas être garantie depuis une PWA seule. Un test réel sur iOS et Android reste nécessaire.

## État
- [x] Module séparé créé sur une branche dédiée.
- [x] Nombre de joueurs attendu configuré au lancement, avec blocage des inscriptions et du départ au bon seuil.
- [x] Modes classique et infecté ; individuel et équipes équilibrées.
- [x] Carte OpenStreetMap et périmètre ajustable.
- [x] Backend de salons multi-téléphones avec codes, jetons et présence.
- [x] Répartition aléatoire équilibrée et composition manuelle (noms des équipes, affectation des joueurs et rôles).
- [x] Affichage privé du rôle du joueur.
- [x] Envoi GPS et visibilité des positions limitée aux chasseurs et à l'organisateur.
- [x] Compte à rebours synchronisé et signal sonore au changement d'indice (application active).
- [x] Tolérance de sortie de zone côté serveur, alertes organisateur et contamination.
- [x] Limitation des tentatives de création et de connexion par IP hachée.
- [x] Historique horodaté des joueurs trouvés, contaminés et incidents de zone.
- [x] Historique de trouvé/contaminé et suppression des positions à la fin.
- [x] Tests unitaires et tests d’intégration automatisés.
- [ ] Tests navigateur multi-appareils à valider dans la CI.
- [ ] Recette terrain multi-téléphones sur iOS et Android.
- [ ] Validation des comportements GPS/audio en arrière-plan.
- [ ] QR code d'invitation et limitation anti-abus avancée des tentatives de code.
