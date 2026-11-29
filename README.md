# TSNT 2.0

Nouvelle application web progressive de **Tous Solidaires Néo-Tuileries**.

## Architecture
- Frontend statique HTML/CSS/JavaScript, utilisable sur ordinateur, iPhone et Android.
- Supabase Auth par code e-mail.
- Supabase Database avec Row Level Security (RLS).
- GitHub Pages pour l'hébergement.

## Configuration actuelle
Le projet Supabase est relié dans `app.js` avec son URL et sa clé **publishable**. Cette clé est conçue pour être utilisée dans un navigateur ; la sécurité repose sur les politiques RLS. Ne jamais ajouter une clé `service_role` ou une clé secrète dans ce dépôt.

## Déploiement GitHub Pages
1. Ouvrir Settings → Pages.
2. Dans Build and deployment, choisir Deploy from a branch.
3. Choisir la branche `main` et le dossier `/ (root)`, puis Save.
4. L'adresse sera `https://tsnt42.github.io/TSNT-2.0/` si GitHub Pages est disponible pour ce dépôt privé avec le forfait du compte.

## Réglages Supabase à effectuer avant les tests de connexion
Dans Authentication → URL Configuration :
- Site URL : `https://tsnt42.github.io/TSNT-2.0/`
- Ajouter cette URL dans Redirect URLs.
- Vérifier le modèle d'e-mail Magic Link/OTP et le fournisseur d'e-mail.

## Fonctionnalités présentes dans cette première base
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
