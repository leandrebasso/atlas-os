# Sécurité ATLAS OS V2.2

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
| Énumération | Message de connexion identique que l'adresse existe ou non, délai constant, limitation par IP |
| Abus d'inscription | Inscription plafonnée (`MAX_ACCOUNTS`, 25 par défaut), 5 créations par IP et par heure, réponse `403` au-delà |
| Comptes sur un appareil | Un espace IndexedDB par compte (nom dérivé de l'adresse), session séparée, aucune donnée partagée entre comptes |
| Mot de passe local | Jamais stocké en clair : PBKDF2-SHA256, 210 000 itérations, sel de 16 octets, comparaison à temps constant |

## Comptes (version 2.2)

- Le mode local (GitHub Pages) n'a pas de serveur : le contrôle d'accès protège l'usage courant de l'application, pas un adversaire qui aurait physiquement l'appareil et ouvrirait les outils de développement. Les données locales ne sont pas chiffrées au repos ; les mots de passe, eux, ne sont stockés que hachés.
- Le mode serveur reste le seul qui protège réellement les données en cas de perte ou de vol de l'appareil : les enregistrements ne quittent jamais le serveur sans session valide.
- « Oublier un compte » supprime la base locale du compte après vérification du mot de passe ; les autres comptes ne sont pas touchés.

## Ce qui n'est pas couvert

- Pas de 2FA (non demandée) ; le mot de passe est l'unique facteur.
- Pas de limitation distribuée par e-mail (seulement par IP), suffisante pour un usage personnel.
- Pas de chiffrement des données locales au repos en mode statique.
- Les journaux Cloudflare restent soumis à la politique de l'hébergeur.
