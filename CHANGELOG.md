# Changelog

Toutes les évolutions notables de l'API Campus Edu sont listées ici.
Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), numérotation [SemVer](https://semver.org/lang/fr/).

## [2.0.0] - 2026-11-30

Version majeure : la recherche et le téléchargement de documents demandent désormais un compte connecté.

### Changements cassants

- Recherche et téléchargement réservés aux comptes connectés (`verifyToken`). Les clients doivent envoyer `Authorization: Bearer <jeton>` sur `/search/documents` et `/search/documents/telecharger`. Une app mobile qui ne l'envoie pas reçoit 401.
- L'API est servie sous `/api/v1`. L'ancien chemin `/api` répond encore mais renvoie `Deprecation: true` et un `Link rel="successor-version"`.
- Les anciennes routes de téléchargement sont dépréciées au profit de `GET /search/documents/telecharger`.
- Modèle Sujet v2 et relations rendues obligatoires (migrations `…02` et `…03`). Ces migrations ne sont pas rétro-compatibles.
- Contrôle de version de l'app : en dessous de `APP_MIN_VERSION`, l'API répond 426 (`APP_UPDATE_REQUIRED`). `GET /config` donne la version minimale et la dernière version.

### Ajouté

Comptes et sécurité
- Inscription publique des étudiants (`POST /auth/register`) avec confirmation de l'adresse par code à 6 chiffres envoyé par mail, refus des noms et adresses fantaisistes.
- Sessions multi-appareils, refresh tokens hachés avec rotation, déconnexion des appareils.
- Rôle super admin : validation des comptes administrateurs, garde-fous (pas d'auto-modification, on ne retire pas le dernier super admin).
- Modification complète d'un compte (matricule, mot de passe, filière, niveau) ; les comptes admin sont réservés au super admin.
- `PATCH /users/:id/role` et changement de statut (actif, en attente, suspendu).

Documents
- Cours en tronc commun : création multi-UE (`ue_ids`) avec un seul fichier partagé et protégé.
- Sujets d'examen en tronc commun (`ue_ids`, admin uniquement).
- Plusieurs sujets et plusieurs corrigés par sujet d'examen (table `sujet_fichiers`, ajout, retrait, téléchargement par fichier).
- Supports de révision séparés des cours (`categorie` = `cours` ou `support`), exclus de la recherche et limités à la filière et au niveau de l'étudiant.
- File de validation des contenus en attente, `?statut=tous` pour l'admin, compteurs `/stats/a-traiter`.
- Vérification des doublons avant upload (empreinte SHA-256 des documents).
- Suppression en tout ou rien (base et Blob), `DELETE /cours/:id/documents/:documentId`.
- Aperçu : `?apercu=1&format=json` renvoie l'adresse du fichier sans forfait ni compteur.
- Téléchargement en `format=json` pour les clients qui envoient le jeton en en-tête.
- Tri `tri=recent` sur les sujets, `recents=1` sur la recherche.

Recherche
- Recherche insensible aux accents et à la casse, pagination, sujets avant cours, tri par année académique.

Forfaits et paiements
- Forfaits annuels : abonnements, contrôle au téléchargement, activation manuelle, numéro WhatsApp de l'administration.
- Paiement par Fapshi : initiation, webhook, vérification, liste admin et revérification. Le retour de paiement va à la page publique.

Demandes
- Demandes de cours, de sujet manquant et signalements, avec anti-spam.
- Types problème, amélioration et récupération de compte.
- Contact obligatoire et validé (téléphone ou e-mail), repris du compte si absent.
- Filière et niveau de l'auteur, « traité par », compteurs par statut (`GET /demandes/compteurs`).

Notifications
- Administration des notifications par mail : état SMTP, interrupteur, test, historique, renvoi manuel, avis d'incident à tous les comptes.

Statistiques
- Compteurs quotidiens, recherches sans résultat, volume et taux de réussite des recherches.
- Appareils total, actifs et en ligne (`GET /stats/appareils`).
- Dernier jour d'activité par document et par terme recherché.

Exploitation et documentation
- Contrat OpenAPI, page de documentation autonome sur `/api/v1/docs`, README généré depuis OpenAPI.
- Migrations sequelize-cli et avertissement au démarrage si des migrations sont en attente.
- Sauvegarde quotidienne chiffrée et test de restauration.
- Scripts `blob:test`, `blob:doublons`, `db:audit`, `db:purge-ip`, `db:backfill-sujets`, `doc:endpoints`.
- `GET /upload/blob-test` (admin) pour diagnostiquer le Blob depuis le serveur déployé.
- Cache HTTP public pour la navigation écoles, filières et UE.
- Rétention des IP limitée à 30 jours.

### Modifié

- Limite d'upload par défaut portée à 100 Mo (`MAX_FILE_SIZE_MB` reste prioritaire).
- Téléchargement par redirection 302 vers le CDN Blob, mode proxy en repli.
- Plus de mail automatique à la publication d'un cours ou d'un support : l'envoi se fait à la main via « Renvoyer ».
- Noms de fichiers lisibles en base et au téléchargement (plus de `%20`).

### Corrigé

- `GET /cours` pour les étudiants (erreur 500, `filiere_id` manquant).
- Apostrophe qui cassait `openapi.js` et empêchait le serveur de démarrer.
- Requête des cours récents sans sous-requête.
- Migration `sujet_fichiers` rejouable sans erreur.

### Sécurité

- Anti-SSRF, rate limiting par fenêtre de 15 minutes, CORS explicite.
- `npm audit fix` : failles corrigées dans proxy-addr (critique), body-parser, lodash et undici.

### Déploiement

1. Sauvegarder la base.
2. Lancer `npm run db:migrate` (23 migrations, de `20261030000001` à `20261123000023`). Pour la production sans sequelize-cli, les fichiers SQL sont dans `migrations/sql/`.
3. Renseigner les nouvelles variables d'environnement utiles : `CORS_ORIGINS`, `PAGE_URL`, `APP_MIN_VERSION`, `APP_LATEST_VERSION`, `APP_UPDATE_URL`, `APP_UPDATE_MESSAGE`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `FAPSHI_API_USER`, `FAPSHI_API_KEY`, `FAPSHI_BASE_URL`, `INSCRIPTION_OUVERTE`, `INSCRIPTION_VALIDATION`, `DB_SSL`, `DOWNLOAD_MODE`. Les autres (limites de débit, cache, rétention) ont des valeurs par défaut.
4. Publier une version de l'app mobile qui envoie le jeton sur la recherche et le téléchargement, puis relever `APP_MIN_VERSION`.

Voir aussi `docs/deploiement-preprod.md`.

## [1.1.6] - 2026-10-08

Mise à jour de la documentation.
