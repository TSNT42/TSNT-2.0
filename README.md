# TSNT 2.0

Nouvelle application web progressive de **Tous Solidaires Néo-Tuileries**.

## Architecture
- Frontend statique HTML/CSS/JavaScript, utilisable sur ordinateur, iPhone et Android.
- Supabase Auth par code e-mail.
- Supabase Database avec Row Level Security (RLS).
- Hébergement statique à configurer (Vercel ou Cloudflare Pages recommandés pour garder le dépôt privé).

## Configuration actuelle
Le projet Supabase est relié dans `app.js` avec son URL et sa clé **publishable**. Cette clé est conçue pour être utilisée dans un navigateur ; la sécurité repose sur les politiques RLS. Ne jamais ajouter une clé `service_role` ou une clé secrète dans ce dépôt.

## Hébergement\nLe dépôt est volontairement privé. GitHub Pages exige un forfait payant pour publier depuis un dépôt privé appartenant à un compte personnel ; sur GitHub Free, le dépôt devrait être public. Pour garder le code privé, utiliser un hébergeur statique qui accepte les dépôts GitHub privés (par exemple Vercel ou Cloudflare Pages). Ne pas rendre ce dépôt public sans décision explicite.\n\n## Réglages Supabase à effectuer avant les tests de connexion\nDans Authentication → URL Configuration, définir la Site URL et les Redirect URLs avec l'adresse réelle fournie par l'hébergeur. Vérifier également le modèle d'e-mail Magic Link/OTP et le fournisseur d'e-mail.\n\n## Fonctionnalités présentes dans cette première base
- Connexion par code e-mail.
- Espace adhérent : tableau de bord, activités, demande d'inscription, actualités, documents et profil.
- Espace dirigeants : création d'activités et publication d'actualités.
- Interface responsive et installation PWA.

## À terminer avant ouverture aux adhérents
- Auditer et finaliser les politiques RLS, notamment les accès familles et inscriptions.
- Gérer les inscriptions familiales et les participants multiples avec une vraie relation foyer.
- Gestion complète des adhérents, rôles personnalisables, cotisations et paiements.
- Dépôt privé des documents avec Supabase Storage et règles d'accès.
- Notifications e-mail, présence, exports et statistiques.
- Tester les flux sur iPhone, Android et ordinateur.

**Important :** cette version est une première fondation fonctionnelle, pas encore une version de production. L'accès aux données reste soumis aux politiques RLS de Supabase.


## TSNT Games — Loup-Garou

Le module de jeu est accessible depuis l’onglet **TSNT Games** de l’application après connexion, ou directement à l’adresse [`/games/loup-garou/`](https://tsnt42.github.io/TSNT-2.0/games/loup-garou/). Il fonctionne localement sur le téléphone du maître du jeu : les sauvegardes de partie restent dans le navigateur et ne sont pas envoyées à Supabase. Il s’agit d’une version de test ; consulter `games/loup-garou/README.md` pour le périmètre et les limites des règles implémentées.
