# Comptes ATLAS OS

Version 2.2 — plusieurs comptes par appareil, chacun avec ses propres données.

## Ce qui change

| Avant | Maintenant |
| --- | --- |
| Un seul espace, sans compte, ouvert à quiconque tient l'appareil | Chaque accès demande l'adresse e-mail et le mot de passe du compte |
| Une seule base locale anonyme | Une base par compte : `atlas-os-cache :: u-<email>` |
| Déconnexion = effacement des données locales | Déconnexion = fermeture de la session, les données restent |
| Aucun moyen de prêter l'application | Plusieurs comptes, changement en deux gestes |

## Créer un compte

1. Ouvrir l'application : le premier lancement propose « Votre compte ».
2. Renseignez un prénom, une adresse e-mail et un mot de passe de 12 caractères minimum.
3. Les données de l'ancienne version anonyme sont reprises automatiquement dans ce premier compte
   (projets, tâches, notes, réglages). Un message indique le nombre d'éléments repris.

## Changer de compte

- Bouton **Changer de compte** dans la barre latérale, ou **Réglages → Comptes sur cet appareil**.
- La liste affiche les comptes déjà ouverts sur l'appareil, le dernier utilisé en premier.
- Sélectionner une adresse, saisir son mot de passe : l'application bascule sur la base de ce compte.
- Aucune donnée n'est supprimée ni fusionnée : chaque compte retrouve exactement son contenu.

## Ajouter un compte

« Créer un autre compte » sur l'écran de connexion, ou « Ajouter un compte » dans les réglages.
Douze comptes maximum par appareil.

## Oublier un compte

Réglages → Comptes sur cet appareil → **Oublier**. Le mot de passe est demandé et les données
locales de ce compte sont supprimées. Exportez d'abord en JSON si vous voulez les conserver.

## Où vivent les données

- **Mode local** (GitHub Pages, cas actuel) : tout reste dans le navigateur, dans une base
  IndexedDB par compte. Le mot de passe n'est jamais stocké en clair : PBKDF2-SHA256,
  210 000 itérations, sel aléatoire de 16 octets.
- **Mode serveur** (Cloudflare Pages + D1, quand il sera déployé) : les enregistrements sont
  cloisonnés côté serveur par `user_id`, le mot de passe est vérifié par l'API et la session
  vit dans un cookie `HttpOnly`, `Secure`, `SameSite=Lax`. L'appareil ne garde alors que la
  liste des adresses pour proposer le changement de compte.

Conséquence à connaître : en mode local, un compte créé sur un appareil n'existe pas sur un
autre. Pour retrouver ses données ailleurs, il faut exporter en JSON puis importer, ou activer
le mode serveur.
