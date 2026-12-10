# Rapport de tests — ATLAS OS V2

Exécution réelle du 10 décembre 2026, Node v22.23.2, commande :

```bash
node --test tests/security.test.js tests/sync.test.js tests/assets.test.js
```

Résultat : **33 tests, 33 réussis, 0 échec** (durée 1,5 s).

Les tests exécutent le vrai routeur, le vrai hachage et le vrai SQL, sur une base SQLite en mémoire via un adaptateur qui expose l'interface Cloudflare D1.

## Sécurité (15 tests)

| Test | Résultat |
| --- | --- |
| `health` indique qu'une installation est requise sur une base vide | réussi |
| Installation refusée sans jeton ou avec un jeton erroné | réussi |
| Installation : hash PBKDF2, cookie HttpOnly/Secure/SameSite | réussi |
| Une seconde inscription est impossible | réussi |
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
| Changement de mot de passe : ancien invalide, autres sessions révoquées | réussi |

## Synchronisation et données (11 tests)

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
| Corps invalide rejeté (mauvais content-type) | réussi |

## Fichiers statiques, PWA et absence de fuite (7 tests)

| Test | Résultat |
| --- | --- |
| Les fichiers référencés par `index.html` existent | réussi |
| Le service worker ne met en cache que des fichiers présents et jamais `/api/` | réussi |
| Le manifeste PWA est valide et installable | réussi |
| Le `.gitignore` couvre les secrets et les données locales | réussi |
| Aucun secret en clair dans les fichiers du dépôt | réussi |
| La clé IA n'est jamais renvoyée par l'API | réussi |
| Les routes de données exigent une session serveur | réussi |

## Ce que ces tests ne prouvent pas

- Le comportement réel de Cloudflare D1 (le SQL est standard, mais la production doit être vérifiée après déploiement).
- Le rendu visuel et les gestes tactiles sur un vrai téléphone.
- Le bon fonctionnement du service worker sur iOS, qui dépend du navigateur.
- Le relais Groq, non testé faute de clé : la route répond `501` tant qu'aucune clé n'existe, ce qui est le comportement attendu.
