# ATLAS OS V2.2

Centre de contrôle personnel : projets, tâches, notes et assistant, accessibles depuis un ordinateur ou un téléphone, derrière une authentification stricte et une base de données serveur.

## État réel du projet

- Dépôt public : `leandrebasso/atlas-os`, ouvert pour permettre l'hébergement gratuit. Aucun secret, jeton ni donnée personnelle n'y figure.
- Aucune version V1 ni branche `v2-secure` n'était présente dans le dépôt au moment de la reprise : le dépôt était vide (0 fichier, 0 branche, aucun tag) et aucun autre dépôt du compte ne contenait ATLAS.
- Cette V2 est donc une reconstruction complète de l'application, à partir de l'identité visuelle décrite (sombre, bleu électrique, violet, cartes, animations, graphiques, navigation) et des exigences fonctionnelles transmises.
- Interface sans étape de build : HTML, CSS et modules JavaScript natifs. Aucune dépendance npm à installer, donc aucun risque de build cassé sur l'hébergeur et un chargement plus rapide sur mobile.

## Accès en ligne

- Application : https://leandrebasso.github.io/atlas-os/ (GitHub Pages, gratuit, sans carte bancaire).
- Hébergement statique : GitHub Pages sert uniquement `public/`. Les modules `functions/` et la base D1 ne sont pas exécutés sur Pages.
- Mode local : sans API joignable, le client bascule automatiquement sur IndexedDB (`public/assets/local.js`). Les données restent sur l'appareil, l'application fonctionne hors connexion et s'installe comme PWA.
- Synchronisation entre appareils : elle nécessite le petit serveur Cloudflare (Pages Functions + D1), toujours gratuit. Une fois déployé, le même client détecte `/api/health` et repasse en mode serveur sans modification.

## Comptes (version 2.2)

- Plusieurs comptes par appareil : chacun a son adresse e-mail, son mot de passe et ses données.
- À l'ouverture, l'application demande le compte. Le premier lancement crée le compte et reprend les données de l'ancienne version anonyme.
- Changement de compte en deux gestes (barre latérale ou Réglages → Comptes sur cet appareil), sans perte : chaque compte garde sa propre base IndexedDB (`atlas-os-cache::u-<email>`).
- Se déconnecter ne supprime rien ; seul « Oublier » efface les données locales d'un compte, après saisie du mot de passe.
- Mode local : mot de passe vérifié dans le navigateur (PBKDF2-SHA256, 210 000 itérations, sel aléatoire), 12 comptes maximum par appareil.
- Mode serveur : `POST /api/auth/register` crée le compte, les données restent cloisonnées par `user_id` et l'inscription est plafonnée par `MAX_ACCOUNTS` (25 par défaut) avec limitation de débit.
- Détail du fonctionnement : `docs/COMPTES.md`.

## Architecture

| Élément | Choix |
| --- | --- |
| Code source | GitHub public (`leandrebasso/atlas-os`) |
| Frontend | GitHub Pages (`public/`), ou Cloudflare Pages pour le mode serveur |
| Backend | Cloudflare Pages Functions (`functions/api/[[path]].js`) |
| Base de données | Cloudflare D1 (SQLite managé), schéma dans `schema.sql` |
| Authentification | Session opaque en cookie `HttpOnly; Secure; SameSite=Lax`, hachage PBKDF2-SHA256 210 000 itérations |
| PWA | `manifest.webmanifest` + service worker `sw.js` |

Coût : offres gratuites Cloudflare Pages et D1, sans carte bancaire. Aucun abonnement, aucun service payant, aucune clé côté navigateur.

## Sécurité

- Inscription ouverte mais plafonnée : `POST /api/auth/register` vérifie l'e-mail et un mot de passe de 12 caractères minimum, limite les tentatives par IP et par adresse, répond `409` si l'adresse existe et `403` au-delà de `MAX_ACCOUNTS` (25 par défaut). `POST /api/setup` reste disponible pour l'installation initiale avec `SETUP_TOKEN`.
- Chaque compte est cloisonné : toutes les requêtes filtrent sur le `user_id` de la session, jamais sur une valeur envoyée par le client.
- Toutes les routes de données appellent `requireUser()` : le `user_id` vient de la session en base, jamais du client.
- Toutes les requêtes SQL sont paramétrées (`?` + `bind`), y compris les identifiants et les types.
- Anti-CSRF : `SameSite=Lax`, contrôle d'origine sur toute méthode d'écriture, corps JSON obligatoire.
- Anti-bruteforce : 8 échecs par IP sur 15 minutes, puis `429` avec `Retry-After`.
- Sessions révocables, expiration 30 jours, purge automatique des sessions expirées, changement de mot de passe qui ferme les autres sessions.
- Aucun secret dans le dépôt : `.gitignore` exclut `.dev.vars`, `.env*`, `*.sqlite`, exports. La clé IA est un secret Cloudflare (`GROQ_API_KEY`).
- L'export JSON ne contient que les enregistrements de l'utilisateur, jamais de hash ni de clé.

## Fonctionnalités

- Tableau de bord : indicateurs, activité sur 14 jours, anneau de complétion, échéances, avancement des projets, ajout rapide.
- Projets : statut, avancement, couleur, tâches rattachées.
- Tâches : priorité, échéance, statut, filtre, case à cocher.
- Notes : titre, contenu, épinglage.
- Assistant : relais serveur vers Groq ; tant que la clé n'est pas configurée, le serveur répond `501 ai_not_configured` (aucune simulation).
- Données : export JSON, import JSON (fusion ou remplacement, sauvegarde préalable), sauvegardes serveur (10 dernières), restauration.
- Synchronisation : curseur incrémental `(updated_at, id)`, révisions par enregistrement, détection de conflit `409` avec conservation de la version locale en copie, file d'attente hors connexion.

## Tests

```bash
npm test        # ou : node --test tests/
```

Les tests exécutent la vraie logique serveur (routeur, hachage, SQL) sur une base SQLite en mémoire via un adaptateur D1, ainsi que les modules client (comptes, stockage par compte, API locale). `tests/accounts.test.js` vérifie la création de compte, le cloisonnement des données, la survie des données à la déconnexion, le changement de mot de passe et l'isolation du cache. Voir `docs/RAPPORT-TESTS.md`.

## Déploiement (Cloudflare, gratuit, sans carte)

1. Créer un jeton API Cloudflare limité à `Pages:Edit`, `D1:Edit`, `Account:Read`.
2. Créer la base D1 `atlas-db`, appliquer `schema.sql`.
3. Créer le projet Pages `atlas-os`, téléverser `public/` et `functions/` (déploiement direct, sans build).
4. Variables et secrets du projet Pages :
   - `SETUP_TOKEN` (secret) : jeton d'installation à usage unique.
   - `GROQ_API_KEY` (secret, optionnel) : clé IA, jamais côté navigateur.
   - `GROQ_MODEL` (variable, optionnel).
   - `ATLAS_DB` (binding D1).
5. Ouvrir l'application, saisir le jeton pour créer le premier compte, puis fermer l'onglet d'installation. Les comptes suivants se créent depuis l'écran de connexion (« Créer un autre compte »).

## Développement local

```bash
cp .dev.vars.example .dev.vars   # renseigner SETUP_TOKEN
npx wrangler pages dev public --d1 ATLAS_DB
```

`.dev.vars` n'est jamais versionné.

## Limites connues

- La V1 d'origine n'étant pas récupérable, son code exact (React 18 + Vite) n'a pas été conservé : l'interface est reconstruite à l'identique sur le plan visuel et fonctionnel, en modules natifs.
- L'assistant IA reste inactif tant qu'aucune clé n'est configurée côté serveur.
- Les tests couvrent la logique serveur et la sécurité ; ils ne remplacent pas une vérification manuelle sur un vrai téléphone après déploiement.
