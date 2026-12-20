# TSNT Games — Cache-cache

Module indépendant du Loup-Garou. Il n'importe aucun code métier du Loup-Garou et ne modifie aucun de ses fichiers.

## Architecture
- `index.html` : interface de création, de connexion et de jeu.
- `cache.css` : styles isolés.
- `cache.js` : interface, géolocalisation, compte à rebours, sons et carte.
- `config.js` : URL Supabase et clé publique uniquement.
- `engine.js` : règles pures (équipes, rôles, indices, infection, géofence).
- `engine.test.js` : tests unitaires.
- `api.test.js` : tests d’intégration contre le backend.
- `tests-browser/cache-cache.spec.js` : tests Playwright mobile et multi-téléphones simulés.
- `supabase/functions/cache-game-api/index.ts` : API serveur avec jetons éphémères.
- `supabase/migrations/` : historique SQL des cinq migrations dédiées Cache-cache.

## Carte et terrain
Leaflet + tuiles OpenStreetMap. Le périmètre est un polygone GPS éditable avant la création du salon : ajout, déplacement des sommets et effacement.

## Synchronisation et sécurité
- Un organisateur crée un salon et partage un code aléatoire à 8 caractères.
- Chaque téléphone rejoint avec son propre prénom ; aucun compte joueur n’est nécessaire.
- Chaque joueur accepte explicitement le partage de position et autorise la géolocalisation du navigateur.
- Les jetons sont stockés sous forme de hash côté serveur ; les jetons en clair restent dans `sessionStorage` sur l’appareil concerné.
- Les tables `cache_rooms`, `cache_players`, `cache_events` et `cache_api_attempts` ont RLS activé et aucun droit de lecture/écriture accordé à `anon` ou `authenticated`. Seule l’Edge Function utilise la clé secrète côté serveur.
- L’organisateur voit les positions en direct. Les chasseurs et infectés ne reçoivent qu’un instantané des positions des joueurs encore cachés au déclenchement de chaque indice de trois minutes. Les joueurs cachés ne reçoivent ni la position des chasseurs, ni celle des autres joueurs.
- Les positions des indices comportent une heure et une précision GPS. Les positions trop anciennes ou absentes ne sont pas présentées comme fraîches.
- Les créations et tentatives de connexion sont limitées par IP (empreinte hachée, jamais l’IP en clair).
- Les positions GPS et leurs instantanés sont effacés à la fin de la partie. Les salons expirent au bout de 12 heures et sont purgés automatiquement chaque heure ; les empreintes anti-abus sont purgées après 24 heures.
- Les téléphones interrogent le serveur toutes les trois secondes. Les indices sont calculés depuis l’heure serveur de départ, pas depuis l’ouverture de chaque écran.

### Dépendance réseau
La synchronisation multi-téléphones exige un serveur commun. Le module utilise le projet Supabase TSNT-2.0 déjà existant : aucun compte Supabase n’est demandé aux joueurs et aucun nouvel abonnement n’est requis. Sans ce backend ou un service équivalent, le partage GPS entre téléphones n’est pas possible ; un éventuel mode local sur un seul téléphone serait un mode distinct.

## Limites mobiles
Les navigateurs mobiles peuvent suspendre le GPS, les minuteries et l’audio lorsque l’application passe en arrière-plan ou que l’écran est verrouillé. Le son doit être activé par une action du joueur et son volume est réglable. Une alerte sonore en arrière-plan ne peut pas être garantie depuis une PWA seule. Des essais réels sur iOS et Android restent nécessaires.

## État
- [x] Module indépendant, sans modification du Loup-Garou.
- [x] Nombre de joueurs attendu, blocage des inscriptions et du départ au bon seuil.
- [x] Modes classique et infecté ; individuel et équipes équilibrées.
- [x] Composition manuelle des équipes, noms personnalisés et rôles.
- [x] Carte OpenStreetMap et périmètre ajustable.
- [x] Salons multi-téléphones par code, jetons et présence.
- [x] Consentement GPS, positions privées et protections RLS.
- [x] Instantanés GPS transmis aux chasseurs toutes les trois minutes ; vue live réservée à l’organisateur.
- [x] Compte à rebours synchronisé et signal sonore réglable au changement d’indice lorsque l’application est active.
- [x] Sortie de zone avec marge GPS, délai de tolérance, retour possible et alerte organisateur.
- [x] Contamination, changement de rôle et animation.
- [x] Pause/reprise des chronomètres et de la tolérance de sortie de zone.
- [x] Déclaration d’un joueur trouvé, historique horodaté et purge des positions.
- [x] Tests unitaires et tests d’intégration automatisés réussis.
- [x] Tests Playwright mobiles et multi-téléphones simulés réussis dans GitHub Actions.
- [ ] Recette terrain sur de vrais téléphones iOS et Android.
- [ ] Validation du GPS et du son lorsque l’écran est verrouillé ou l’application en arrière-plan.
- [ ] QR code d’invitation (le code de partie est déjà opérationnel).
