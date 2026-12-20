# Quiz Battle — TSNT Games

Module indépendant de TSNT Games, servi par GitHub Pages.

## Fonctionnalités présentes

- Deux modes : multitéléphones par code, ou un seul téléphone piloté par l’animateur (équipes qui répondent à voix haute).
- Répartition automatique équilibrée ou affectation manuelle par l'animateur.
- Équipes renommables et palette de couleurs.
- Manches classique, vrai/faux, buzzer, mystère et finale.
- Banque de questions intégrée et banque personnelle locale avec import/export JSON.
- Chronomètre synchronisé par le serveur, pause/reprise et révélation automatique à zéro.
- Score, correction animateur, classement et écran public.
- QR code d'invitation en multitéléphones et sons désactivables.
- Mode local sans connexion ni réseau : lancement immédiat, buzzer attribué par l’animateur, chronomètre, indices, révélations et scores gérés sur le même appareil.

## Tests

Dans ce dossier, exécuter `npm test` avec Node.js 20 ou plus récent. Les tests vérifient la banque et la génération des manches.

Le test de concurrence du buzzer est également validé en base par deux appels successifs à la fonction atomique `quiz_claim_buzzer` dans une transaction annulée.

## Backend

L'API Edge Function `quiz-battle-api` utilise le service role côté serveur uniquement. Les tables Quiz Battle ont RLS activé et aucun droit de lecture/écriture direct pour les rôles anon/authenticated. Les réponses correctes ne sont envoyées aux joueurs qu'après révélation.
