# Sécurité ATLAS OS V2

## Modèle de menace

L'application est publiée sur Internet : le dépôt privé ne protège pas l'URL. La protection repose donc sur le serveur, pas sur le secret de l'adresse.

## Contrôles en place

| Risque | Contrôle |
| --- | --- |
| Accès non authentifié | `requireUser()` sur chaque route de données, session vérifiée en base |
| Vol de session | Cookie `HttpOnly`, `Secure`, `SameSite=Lax`, jeton opaque haché en base, expiration 30 j |
| Force brute | 8 échecs par IP / 15 min, `429` + `Retry-After: 900` |
| CSRF | `SameSite=Lax`, contrôle d'origine, corps JSON obligatoire |
| Injection SQL | Requêtes préparées et paramétrées partout, identifiants et types validés par liste blanche |
| Fuite de données entre comptes | `user_id` issu de la session, filtre sur chaque requête, clé primaire composite `(user_id, id)` |
| Fuite de clé API | Clé uniquement en secret Cloudflare, jamais renvoyée par l'API ni incluse dans l'export |
| Perte de données | Sauvegarde avant import/restauration, 10 snapshots serveur, révisions et tombstones |
| Écrasement silencieux | Conflit `409`, version serveur préservée, version locale conservée en copie |
| XSS | Aucun `innerHTML` de contenu utilisateur non échappé : helper `esc()` sur toutes les valeurs |
| Fuite par cache | API en `no-store`, service worker qui n'intercepte jamais `/api/` |
| Énumération | Message de connexion identique quel que soit le compte, inscription fermée |

## Ce qui n'est pas couvert

- Pas de 2FA (non demandée) ; le mot de passe est l'unique facteur.
- Pas de limitation distribuée par e-mail (seulement par IP), suffisant pour un compte unique.
- Les journaux Cloudflare restent soumis à la politique de l'hébergeur.
