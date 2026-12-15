# Rapport de tests — ATLAS OS V2.2

Exécution réelle du 15 décembre 2026, Node v22.23.2 :

```bash
node --test tests/*.test.js
```

Résultat : **51 tests, 51 réussis, 0 échec** (2,0 s).

Les tests exécutent le vrai routeur, le vrai hachage et le vrai SQL sur une base SQLite en mémoire via un adaptateur qui expose l'interface Cloudflare D1. Les tests d'interface chargent le vrai `app.js` avec un DOM minimal et un `fetch` simulé.

## Sécurité — 16 tests

| Test | Résultat |
| --- | --- |
| `health` indique qu'une installation est requise sur une base vide | réussi |
| Installation refusée sans jeton ou avec un jeton erroné | réussi |
| Installation : hash PBKDF2, cookie HttpOnly/Secure/SameSite | réussi |
| Une seconde inscription avec la même adresse est refusée (409) | réussi |
| L'inscription est plafonnée par `MAX_ACCOUNTS` (403 au-delà) | réussi |
| Accès aux données refusé sans session ou avec un cookie forgé | réussi |
| Mauvais mot de passe, puis blocage après 8 échecs (429) | réussi |
| Connexion valide puis accès autorisé | réussi |
| CSRF : origine absente ou étrangère refusée sur une écriture | réussi |
| Déconnexion : session supprimée côté serveur | réussi |
| Session expirée rejetée et purgée | réussi |
| Injection SQL neutralisée sur les identifiants et les types | réussi |
| Cloisonnement : un second compte ne voit ni ne modifie les données du propriétaire | réussi |
| L'export ne contient aucun secret | réussi |
| IA non configurée : statut honnête et refus explicite (501) | réussi |
| Corps invalide rejeté (mauvais content-type) | réussi |
| Changement de mot de passe : ancien invalide, autres sessions révoquées | réussi |

## Synchronisation et données — 10 tests

| Test | Résultat |
| --- | --- |
| Création puis mise à jour incrémentent la révision | réussi |
| Conflit détecté quand un autre appareil a déjà écrit (409) | réussi |
| Lot en masse : écritures appliquées et conflits signalés | réussi |
| Pull incrémental : curseur sans doublon ni oubli | réussi |
| Suppression : tombstone synchronisée, absente de l'export | réussi |
| Import valide, import invalide refusé, restauration de sauvegarde | réussi |
| Remplacement complet par import (mode replace) | réussi |
| Sauvegardes limitées à 10 et listées | réussi |
| Validation : type inconnu, données non objet, enregistrement trop gros | réussi |
| Statistiques par type | réussi |

## Fichiers statiques, PWA et absence de fuite — 7 tests

| Test | Résultat |
| --- | --- |
| Les fichiers référencés par `index.html` existent | réussi |
| Le service worker ne met en cache que des fichiers présents et jamais `/api/` | réussi |
| Le manifeste PWA est valide et installable | réussi |
| Le `.gitignore` couvre les secrets et les données locales | réussi |
| Aucun secret en clair dans les fichiers du dépôt | réussi |
| La clé IA n'est jamais renvoyée par l'API | réussi |
| Les routes de données exigent une session serveur | réussi |

## Interface — 2 tests

| Test | Résultat |
| --- | --- |
| Le client affiche le formulaire de première installation quand la base est vide | réussi |
| Le client affiche la connexion quand un compte existe déjà | réussi |

## Mode local — 5 tests

| Test | Résultat |
| --- | --- |
| Création, révision et lecture d'un enregistrement local | réussi |
| Conflit de révision refusé (409) | réussi |
| Suppression logique exclue de l'export | réussi |
| Import, statistiques et sauvegarde locale | réussi |
| Santé et compte servis par le mode local | réussi |

Le mode local exécute les fonctions réelles de public/assets/local.js avec le vrai store.js ; sans IndexedDB, celui-ci retombe sur sa mémoire interne, exactement comme un navigateur sans stockage persistant.

## Comptes — 10 tests

`tests/accounts.test.js` exerce le module `public/assets/accounts.js`, l'API locale et le stockage :

| Test | Résultat |
| --- | --- |
| Création de compte, session et identité (`me`) | réussi |
| Adresse en double refusée | réussi |
| Mot de passe de moins de 12 caractères refusé | réussi |
| Mauvais mot de passe refusé | réussi |
| Écriture automatique sur le compte actif (révision 1) | réussi |
| Cloisonnement : le compte B ne voit rien du compte A | réussi |
| Espaces de stockage distincts (`u-<adresse>`) | réussi |
| La déconnexion ne supprime aucune donnée | réussi |
| Changement de mot de passe : ancien refusé, nouveau accepté | réussi |
| Le cache mémoire d'un compte ne contient pas les données d'un autre | réussi |

Les tests d'interface (`tests/ui.test.js`) chargent le vrai `app.js` et vérifient l'écran de création de compte sur une base vide, puis l'écran de connexion avec le sélecteur de comptes.

## Ce que ces tests ne prouvent pas

- Le comportement réel de Cloudflare D1 : le SQL est standard et testé sur SQLite, mais la production doit être vérifiée après déploiement.
- La synchronisation entre appareils n'existe qu'après déploiement du backend Cloudflare. Le mode local est vérifié en ligne sur https://leandrebasso.github.io/atlas-os/ : tableau de bord affiché, bandeau « Local », aucune erreur.
- Le rendu visuel et les gestes tactiles sur un vrai téléphone.
- Le service worker sur iOS, qui dépend du navigateur.
- Le relais Groq, non testé faute de clé : la route répond `501` tant qu'aucune clé n'existe, ce qui est le comportement attendu.
