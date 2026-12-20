# TSNT Games — Cache-cache

Module indépendant du Loup-Garou.

## Architecture
- `index.html` : interface autonome.
- `cache.css` : styles isolés.
- `cache.js` : interface, configuration et carte.
- `engine.js` : règles pures (équipes, rôles, indices, infection, géofence).
- `engine.test.js` : tests unitaires Node.

## Carte
Leaflet + tuiles OpenStreetMap. L'organisateur peut tracer un périmètre polygonal et le modifier avant le lancement.

## Architecture multi-téléphones — décision technique
GitHub Pages ne fournit ni base de données ni serveur temps réel. Un jeu multi-téléphones ne peut donc pas être synchronisé de façon fiable avec du seul JavaScript statique. Le moteur et l'interface restent indépendants du transport réseau ; une couche de transport dédiée devra fournir les salons, la présence, la synchronisation serveur des indices et les positions privées. Aucun service externe ni aucune donnée de localisation ne sont activés dans cette première étape.

Avant d'activer le jeu réel multi-appareils, il faudra sélectionner et sécuriser un transport (par exemple un canal temps réel avec authentification éphémère et règles d'accès). Le module ne doit pas exposer les positions cachées aux survivants ni les secrets de partie à un participant non autorisé.

## État
- [x] Module séparé créé sur une branche de développement.
- [x] Moteur des règles initial (équipes, mode classique/infecté, indices synchronisés sur un temps de départ, sortie de zone, contamination).
- [x] Carte OpenStreetMap interactive et dessin du périmètre.
- [ ] Salons multi-téléphones et transport temps réel sécurisé.
- [ ] GPS en direct et contrôle anti-fausse sortie.
- [ ] Son et notifications en arrière-plan sur Android/iOS.
- [ ] Recette terrain multi-téléphones.
