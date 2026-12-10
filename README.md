# ATLAS OS V2

Centre de contrôle personnel : projets, tâches, notes et assistant, accessibles depuis un ordinateur ou un téléphone, derrière une authentification stricte et une base de données serveur.

## État réel du projet

- Dépôt privé : `leandrebasso/atlas-os`.
- Aucune version V1 ni branche `v2-secure` n'était présente dans le dépôt au moment de la reprise : le dépôt était vide (0 fichier, 0 branche, aucun tag) et aucun autre dépôt du compte ne contenait ATLAS.
- Cette V2 est donc une reconstruction complète de l'application, à partir de l'identité visuelle décrite (sombre, bleu électrique, violet, cartes, animations, graphiques, navigation) et des exigences fonctionnelles transmises.
- Interface sans étape de build : HTML, CSS et modules JavaScript natifs. Aucune dépendance npm à installer, donc aucun risque de build cassé sur l'hébergeur et un chargement plus rapide sur mobile.

## Architecture

| Élément | Choix |
| --- | --- |
| Code source | GitHub privé (`leandrebasso/atlas-os`) |
| Frontend | Cloudflare Pages, fichiers statiques dans `public/` |
| Backend | Cloudflare Pages Functions (`functions/api/[[path]].js`) |
| Base de données | Cloudflare D1 (SQLite managé), schéma dans `schema.sql` |
| Authentification | Session opaque en cookie `HttpOnly; Secure; SameSite=Lax`, hachage PBKDF2-SHA256 210 000 itérations |
| PWA | `manifest.webmanifest` + service worker `sw.js` |

Coût : offres gratuites Cloudflare Pages et D1, sans carte bancaire. Aucun abonnement, aucun service payant, aucune clé côté navigateur.

## Sécurité

- Un seul compte possible : `POST /api/setup` exige le secret serveur `SETUP_TOKEN` et se ferme dès que la table `users` contient une ligne. Aucune route d'inscription.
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

Les tests exécutent la vraie logique serveur (routeur, hachage, SQL) sur une base SQLite en mémoire via un adaptateur D1. Voir `docs/RAPPORT-TESTS.md`.

## Déploiement (Cloudflare, gratuit, sans carte)

1. Créer un jeton API Cloudflare limité à `Pages:Edit`, `D1:Edit`, `Account:Read`.
2. Créer la base D1 `atlas-db`, appliquer `schema.sql`.
3. Créer le projet Pages `atlas-os`, téléverser `public/` et `functions/` (déploiement direct, sans build).
4. Variables et secrets du projet Pages :
   - `SETUP_TOKEN` (secret) : jeton d'installation à usage unique.
   - `GROQ_API_KEY` (secret, optionnel) : clé IA, jamais côté navigateur.
   - `GROQ_MODEL` (variable, optionnel).
   - `ATLAS_DB` (binding D1).
5. Ouvrir l'application, saisir le jeton pour créer l'unique compte, puis fermer l'onglet d'installation.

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
