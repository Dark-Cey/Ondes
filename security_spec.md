# Spécification de sécurité Firestore — Ondes

## Invariants de données
1. Un document `/users/{userId}` ne peut être lu ou modifié que par l'utilisateur authentifié dont `request.auth.uid == userId`, à l'exception du propriétaire vérifié (`lyssarcey@gmail.com`, `email_verified == true`) qui peut uniquement mettre à jour les champs `['isPremium', 'updatedAt']` pour attribuer ou retirer la certification par code OND.
2. L'opération `list` (agrégation/comptage) sur `/users` est strictement réservée au propriétaire vérifié (`lyssarcey@gmail.com`, `email_verified == true`), et reste totalement désactivée (`allow list: if false`) sur `/users/{userId}/private` et `/users/{userId}/backup`.
3. Les coordonnées personnelles (`email`, `phoneNumber`) sont isolées dans `/users/{userId}/private/contact` et ne peuvent exister sans un document parent `/users/{userId}` valide.
4. Toutes les écritures exigent une identité vérifiée (`email_verified == true` ou fournisseur `'phone'`) et des horodatages serveur (`request.time`).
5. Le registre `/users/{userId}/owner_stats/summary` est strictement limité au propriétaire vérifié (`lyssarcey@gmail.com` avec `email_verified == true`), ne contient aucune donnée personnelle (seulement des empreintes anonymes bornées et un compteur monotone) et ne peut jamais diminuer.
6. La collection `/registered_accounts/{userId}` ne contient aucune donnée personnelle (uniquement une empreinte hexadécimale de 16 caractères, le type de fournisseur et les horodatages serveur) ; chaque session authentifiée (y compris anonyme) ne peut créer/lire/modifier que son propre document `userId == request.auth.uid`, et seul le propriétaire vérifié (`lyssarcey@gmail.com`) peut lister la collection.
7. La collection `/push_subscriptions/{userId}` stocke les points de terminaison Web Push chiffrés ; seul le propriétaire du document (`userId == request.auth.uid`) ou l'administrateur vérifié (`lyssarcey@gmail.com`) peut lire un document individuel, et seul l'administrateur vérifié peut lister la collection.
8. Le document `/announcements/urgent` ne peut être créé, modifié ou supprimé que par l'administrateur vérifié (`lyssarcey@gmail.com`), avec horodatage serveur `request.time`.
9. La collection `/rencontre_profiles/{ondesCode}` contient uniquement les champs publics de découverte (`uid`, `ondesCode`, `displayName`, `bio`, `city`, `mood`, `interests`, `isPremium`, `rencontreVisible`, `updatedAt`) sans aucune donnée personnelle (`email`, `phoneNumber`, `syncKey`) ; les requêtes `list` ne peuvent exposer que les profils dont `rencontreVisible == true` (ou l'administrateur vérifié), et chaque écriture est strictement bornée à `incoming().uid == request.auth.uid` (ou `isOwnerAdmin()` lors de la migration initiale).
10. Le document `/users/{userId}/owner_calibration/current` est strictement réservé au propriétaire vérifié (`lyssarcey@gmail.com` avec `email_verified == true`), requiert le document parent `/users/{userId}` et borne tous les compteurs entiers entre `0` et `1 000 000`.

## Cas de test (« Dirty Dozen ») devant retourner PERMISSION_DENIED
1. Lecture non authentifiée sur `/users/u1`.
2. Lecture d'un autre utilisateur `/users/u2` par `u1`.
3. Requête `list` / `count` sur `/users` par tout utilisateur autre que `lyssarcey@gmail.com` vérifié (ou avec `email_verified: false`).
4. Création de `/users/u1` avec un `uid` usurpé (`u2`).
5. Création de `/users/u1` avec un champ fantôme (`isAdmin: true`).
6. Création de `/users/u1` avec un `createdAt` falsifié côté client (différent de `request.time`).
7. Création de `/users/u1` avec `email_verified: false` et fournisseur `password`.
8. Mise à jour de `/users/u1` tentant de modifier `createdAt` ou `uid`.
9. Injection d'un `displayName` dépassant 64 caractères (`RESOURCE_POISONING`).
10. Injection d'un `ondesCode` invalide ne respectant pas `^OND-[A-Z0-9\-]+$`.
11. Création de `/users/u1/private/other` (docId autre que `contact`).
12. Lecture de `/users/u1/private/contact` par un autre utilisateur `u2`.
13. Lecture ou écriture sur `/users/{userId}/owner_stats/summary` ou `/users/{userId}/owner_calibration/current` par tout compte autre que `lyssarcey@gmail.com` vérifié, ou tentative de réduire `highWaterTotal`.
14. Requête `list` sur `/registered_accounts` par tout utilisateur autre que `lyssarcey@gmail.com` vérifié.
15. Création de `/registered_accounts/u1` par `u2`, ou avec un `regHash` invalide / un champ PII fantôme (`phoneNumber`).
16. Création ou écriture sur `/users/{userId}` par un utilisateur anonyme (`sign_in_provider == 'anonymous'`).
17. Requête `list` ou lecture d'un autre utilisateur `/push_subscriptions/u2` par `u1` (non propriétaire).
18. Création de `/push_subscriptions/u1` avec un `endpoint` non HTTPS (`http://...` ou `javascript:...`).
19. Création ou modification de `/announcements/urgent` par tout utilisateur autre que `lyssarcey@gmail.com` vérifié.
20. Lecture non authentifiée de `/announcements/urgent` ou création d'un autre document `/announcements/other`.
21. Lecture ou requête `list` non authentifiée sur `/rencontre_profiles`, ou tentative d'un non-admin de lister un profil ayant `rencontreVisible: false`.
22. Création de `/rencontre_profiles/OND-TEST` avec un champ PII fantôme (`email` ou `syncKey`) ou `ondesCode != profileId`.
23. Modification de `/rencontre_profiles/OND-TEST` par un autre `uid` tentant de changer `uid` ou `ondesCode`.
24. Injection de plus de 5 centres d'intérêt ou d'une bio dépassant 140 caractères dans `/rencontre_profiles/OND-TEST`.
