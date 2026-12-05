# Documentation de l'API Campus Edu

## Présentation
Cette API qui expose les ressources d'une plateforme d'archivage pour gérer :
- l'authentification des utilisateurs (étudiants, enseignants, admin)
- la gestion des utilisateurs
- la gestion des filières et des unités d'enseignement (UE)
- la gestion des cours
- la gestion des sujets d'examen
- la recherche publique parmi les cours et sujets

## Principe de fonctionnement

1. Les routes API sont structurées par module .
2. Les routes protégées avec JWT si nécessaire, des contrôles de rôle .
3. Les fichiers uploadés sont gérés et enregistrés.
4. Les erreurs sont normalisées avec un gestionnaire global et des réponses API cohérentes

## Format des réponses

### Réponse de succès simple

```json
{
  "success": true,
  "message": "...",
  "data": { ... }
}
```

### Réponse paginée

```json
{
  "success": true,
  "data": [...],
  "pagination": {
    "total": 120,
    "page": 1,
    "limit": 20,
    "totalPages": 6,
    "hasNext": true,
    "hasPrev": false
  }
}
```

### Erreur

```json
{
  "success": false,
  "message": "...",
  "errors": [ { "field": "...", "message": "..." } ]
}
```

## Endpoints

La référence à jour de toutes les routes (tableau ci-dessous, généré) vient du contrat OpenAPI ; la documentation interactive est sur `/api/v1/docs`. Les sections suivantes détaillent les règles métier des groupes principaux.

### Référence complète des endpoints

<!-- ENDPOINTS:DEBUT -->
Généré depuis `src/docs/openapi.js` (86 opérations). Les paramètres, corps et réponses détaillés sont dans `/api/v1/docs`. Les routes sont aussi servies sous `/api` (alias de `/api/v1`).

#### Auth

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| POST | `/api/v1/auth/login` | non | Connexion (10 essais / 15 min par IP + matricule) |
| POST | `/api/v1/auth/register` | non | Inscription publique d'un étudiant (5 / heure / IP) |
| POST | `/api/v1/auth/refresh` | non | Renouveler les jetons |
| POST | `/api/v1/auth/logout` | oui | Déconnexion de cet appareil (ou de tous) |
| GET | `/api/v1/auth/sessions` | oui | Appareils connectés |
| DELETE | `/api/v1/auth/sessions/{id}` | oui | Déconnecter un appareil |
| GET | `/api/v1/auth/me` | oui | Profil de l'utilisateur connecté |
| PATCH | `/api/v1/auth/me/notifications` | oui | Activer ou couper les mails de publication (cours, supports) |
| POST | `/api/v1/auth/register/verifier` | non | Confirmer l'inscription avec le code reçu par mail : crée le compte et ouvre la session |
| POST | `/api/v1/auth/register/renvoyer` | non | Renvoyer le code (1 par minute, 5 au plus) |
| PUT | `/api/v1/auth/change-password` | oui | Changer son mot de passe |

#### Utilisateurs

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| GET | `/api/v1/users` | oui | Lister les utilisateurs (admin) |
| POST | `/api/v1/users` | oui | Créer un utilisateur (admin) |
| GET | `/api/v1/users/{id}` | oui | Détail (admin) |
| PUT | `/api/v1/users/{id}` | oui | Modifier (admin) |
| DELETE | `/api/v1/users/{id}` | oui | Supprimer (admin) |
| PATCH | `/api/v1/users/{id}/statut` | oui | Changer le statut (admin) |
| PATCH | `/api/v1/users/{id}/acces` | oui | Limiter un étudiant aux supports de révision, sans cours ni sujets d'examen (admin) |
| PATCH | `/api/v1/users/{id}/role` | oui | Changer le rôle (admin : étudiant/enseignant ; super_admin : tous) |

#### Cours

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| GET | `/api/v1/cours` | oui | Lister les cours ou les supports de révision (?categorie=cours\|support\|tous) |
| POST | `/api/v1/cours` | oui | Déposer un cours (enseignant, admin) |
| GET | `/api/v1/cours/{id}` | non | Détail d'un cours (support de révision : connexion requise, filière et niveau de l'étudiant) |
| PUT | `/api/v1/cours/{id}` | oui | Modifier un cours (propriétaire ou admin) |
| DELETE | `/api/v1/cours/{id}` | oui | Supprimer un cours (propriétaire ou admin) |
| PATCH | `/api/v1/cours/{id}/statut` | oui | Changer le statut (admin) |
| DELETE | `/api/v1/cours/{id}/documents/{documentId}` | oui | Retirer un fichier d'un cours (tout ou rien avec le stockage) |
| GET | `/api/v1/cours/{coursId}/documents/{documentId}/telecharger` | non | Télécharger un document d'un cours (déprécié) |

#### Sujets

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| GET | `/api/v1/sujets` | oui | Lister les sujets publiés |
| POST | `/api/v1/sujets` | oui | Déposer un sujet (enseignant, admin) — un fichier déjà présent (SHA-256) est refusé |
| DELETE | `/api/v1/sujets/{id}/fichiers/{fichierId}` | oui | Retirer un fichier (sujet ou corrigé) d'un sujet |
| GET | `/api/v1/sujets/{id}` | oui | Détail d'un sujet |
| PUT | `/api/v1/sujets/{id}` | oui | Modifier un sujet (propriétaire ou admin) |
| DELETE | `/api/v1/sujets/{id}` | oui | Supprimer un sujet (propriétaire ou admin) |
| PATCH | `/api/v1/sujets/{id}/statut` | oui | Changer le statut (admin) |
| GET | `/api/v1/sujets/{id}/telecharger` | oui | Télécharger un sujet ou son corrigé (déprécié) |

#### Filières

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| GET | `/api/v1/filieres` | non | Lister les filières |
| POST | `/api/v1/filieres` | oui | Créer une filière (admin) |
| GET | `/api/v1/filieres/{id}` | non | Détail |
| PUT | `/api/v1/filieres/{id}` | oui | Modifier (admin) |
| DELETE | `/api/v1/filieres/{id}` | oui | Désactiver (admin) |
| GET | `/api/v1/filieres/{id}/ues` | non | UE d'une filière |
| POST | `/api/v1/filieres/{id}/ues` | oui | Créer une UE (admin) |
| PUT | `/api/v1/filieres/{id}/ues/{ueId}` | oui | Modifier une UE (admin) |
| DELETE | `/api/v1/filieres/{id}/ues/{ueId}` | oui | Désactiver une UE (admin) |

#### Écoles

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| GET | `/api/v1/ecoles` | non | Lister les écoles |
| POST | `/api/v1/ecoles` | oui | Créer une école (admin) |
| GET | `/api/v1/ecoles/{id}` | non | Détail |
| PUT | `/api/v1/ecoles/{id}` | oui | Modifier (admin) |
| DELETE | `/api/v1/ecoles/{id}` | oui | Supprimer (admin) — refusé tant qu'elle a des filières |

#### Recherche

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| GET | `/api/v1/search/documents` | oui | Rechercher des sujets et des cours (sans accents ni casse) — sujets d'abord, année académique décroissante |
| GET | `/api/v1/search/documents/telecharger` | oui | Télécharger un document (route unique ; compte connecté requis) |

#### Upload

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| POST | `/api/v1/upload/client-token` | oui | Jeton d'upload direct vers Vercel Blob (enseignant, admin) |
| GET | `/api/v1/upload/blob-test` | oui | Diagnostic du Blob (admin) |
| POST | `/api/v1/upload/verifier-doublon` | oui | Vérifier si un fichier existe déjà (empreinte SHA-256), avant l'upload |

#### Demandes

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| GET | `/api/v1/demandes` | oui | Consulter les demandes (admin) |
| POST | `/api/v1/demandes` | non | Demander un sujet manquant ou signaler un sujet (public, 5 / heure / IP) |
| GET | `/api/v1/demandes/compteurs` | oui | Nombre de demandes par statut (admin) |
| PATCH | `/api/v1/demandes/{id}/statut` | oui | Changer le statut d'une demande (admin) |

#### Notifications

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| GET | `/api/v1/notifications/etat` | oui | État du service de mails : SMTP, interrupteur, abonnés (admin) |
| GET | `/api/v1/notifications/historique` | oui | Historique des envois de mails (admin) |
| PATCH | `/api/v1/notifications/reglage` | oui | Suspendre ou réactiver les mails de publication (admin) |
| POST | `/api/v1/notifications/incident` | oui | Prévenir tous les comptes actifs d'un incident du système (admin, 1 envoi / 5 min) |
| POST | `/api/v1/notifications/renvoyer/{coursId}` | oui | Renvoyer le mail d'un contenu publié (admin) |

#### Forfaits

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| GET | `/api/v1/forfaits` | non | Tarifs, état des forfaits et forfaits possédés si connecté (public) |
| GET | `/api/v1/forfaits/moi` | oui | Mes abonnements en cours |
| GET | `/api/v1/forfaits/admin` | oui | Réglages, forfaits et chiffres (admin) |
| PATCH | `/api/v1/forfaits/reglage` | oui | Activer les forfaits, période gratuite, instructions de paiement (admin) |
| PATCH | `/api/v1/forfaits/{code}` | oui | Modifier le prix, la durée ou la visibilité d'un forfait (admin) |
| GET | `/api/v1/forfaits/abonnements` | oui | Lister les abonnements (admin) |
| POST | `/api/v1/forfaits/abonnements` | oui | Activer un forfait par matricule après vérification du paiement (admin) |
| PATCH | `/api/v1/forfaits/abonnements/{id}/annuler` | oui | Annuler un abonnement (admin) |

#### Paiements

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| POST | `/api/v1/paiements` | oui | Payer un forfait par Fapshi : renvoie le lien de paiement (étudiant) |
| GET | `/api/v1/paiements/admin` | oui | Lister les paiements en ligne (admin) |
| POST | `/api/v1/paiements/{id}/verifier` | oui | Revérifier un paiement chez Fapshi et activer le forfait s'il est réussi (admin) |
| GET | `/api/v1/paiements/{id}` | oui | État d'un de mes paiements (vérifié chez Fapshi, active le forfait si réussi) |
| POST | `/api/v1/paiements/webhook` | non | Notification Fapshi (l'état est toujours relu chez Fapshi) |

#### Classement

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| GET | `/api/v1/classement` | oui | Classement des étudiants de ma filière et de mon niveau |
| GET | `/api/v1/classement/badges` | oui | Mes statistiques de révision et mes badges |
| PATCH | `/api/v1/classement/visibilite` | oui | Apparaître ou non dans le classement |
| POST | `/api/v1/classement/sessions` | oui | Enregistrer une session de révision terminée (rejouable grâce à client_id) |
| POST | `/api/v1/classement/sessions/lot` | oui | Envoyer plusieurs sessions terminées hors connexion (50 au plus) |

#### Statistiques

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| GET | `/api/v1/stats/a-traiter` | oui | Compteurs de contenus à valider : cours, supports, sujets, demandes (admin) |
| GET | `/api/v1/stats/appareils` | oui | Nombre d'appareils utilisant l'application : total et actifs (connectés actuellement) (admin) |
| GET | `/api/v1/stats` | oui | Tableau de bord : téléchargements par jour, documents les plus téléchargés, recherches sans résultat (admin) |

#### Configuration

| Méthode | Chemin | Connexion | Description |
|---|---|---|---|
| GET | `/api/v1/config` | non | Configuration publique pour l'app mobile |
| GET | `/api/v1/ping` | non | Test de disponibilité |

<!-- ENDPOINTS:FIN -->


### Authentification `/api/auth`

- `POST /api/auth/login`
  - corps JSON : `{ "matricule": "...", "password": "..." }`
  - réponse : `{ accessToken, refreshToken, utilisateur }`
- `POST /api/auth/refresh`
  - corps JSON : `{ "refreshToken": "..." }`
  - réponse : nouveaux tokens
- `POST /api/auth/logout`
  - protégé
  - invalide le refresh token stocké en base
- `GET /api/auth/me`
  - protégé
  - renvoie le profil de l'utilisateur connecté, dont `notificationsEmail`
- `PATCH /api/auth/me/notifications`
  - protégé
  - corps JSON : `{ "notificationsEmail": true | false }` (mails de publication)
- `PUT /api/auth/change-password`
  - protégé
  - corps JSON : `{ "ancienPassword": "...", "nouveauPassword": "..." }`

### Utilisateurs `/api/users`

- `GET /api/users`
  - accès : `admin`
  - query params : `role`, `statut`, `filiere_id`, `search`, `page`, `limit`
  - liste paginée des utilisateurs
- `GET /api/users/:id`
  - accès : `admin`
  - renvoie un utilisateur
- `POST /api/users`
  - accès : `admin`
  - corps JSON : `{ matricule, nom, prenom, email?, role, niveau?, filiere_id?, password? }`
  - crée un utilisateur; si `password` absent, le mot de passe par défaut est le `matricule`
- `PUT /api/users/:id`
  - accès : `admin`
  - met à jour le profil de l'utilisateur
- `PATCH /api/users/:id/statut`
  - accès : `admin`
  - corps JSON : `{ statut: "actif" | "en_attente" | "suspendu" }`
- `DELETE /api/users/:id`
  - accès : `admin`
  - supprime un utilisateur (auto-suppression interdite)

### Filières `/api/filieres`

- `GET /api/filieres`
  - accès : authentifié
  - renvoie les filières actives
- `GET /api/filieres/:id`
  - accès : authentifié
  - renvoie la filière et ses UEs actives
- `GET /api/filieres/:id/ues`
  - accès : authentifié
  - query params : `niveau`
  - renvoie les UEs d'une filière
- `POST /api/filieres`
  - accès : `admin`
  - corps JSON : `{ code, nom, departement? }`
- `PUT /api/filieres/:id`
  - accès : `admin`
  - met à jour la filière
- `POST /api/filieres/:id/ues`
  - accès : `admin`
  - corps JSON : `{ code, intitule, niveau, semestre, credits? }`

### Cours `/api/cours`
 
- `GET /api/cours`
  - accès : authentifié
  - query params : `ue_id`, `type`, `annee`, `search`, `categorie` (`cours` par défaut, `support`, `tous`), `page`, `limit`
  - les étudiants voient uniquement les cours de leur filière et niveau
  - `categorie=support` : supports de révision, connexion obligatoire, limités à la filière et au niveau de l'étudiant
- `GET /api/cours/:id`
  - accès : authentifié
  - renvoie le cours si publié ou si l'utilisateur a le droit de le voir
- `GET /api/cours/:id/telecharger`
  - accès : public via `optionalAuth`
  - renvoie le fichier du cours
  - téléchargement gratuit, accès libre
- `POST /api/cours`
  - accès : `enseignant`, `admin`
  - upload multipart form-data avec champ `fichier`
  - champs : `titre`, `ue_id`, `type?`, `description?`, `anneAcademique?`, `categorie?` (`cours` ou `support`)
  - le statut est `publie` si admin, sinon `en_attente`
  - une publication (création par un admin ou passage à `publie`) envoie un mail aux étudiants concernés (voir « Notifications par mail »)
- `PATCH /api/cours/:id/statut`
  - accès : `admin`
  - corps JSON : `{ statut: "publie" | "archive" | "en_attente" }`
- `DELETE /api/cours/:id`
  - accès : `admin`

### Sujets `/api/sujets`
 
- `GET /api/sujets`
  - accès : authentifié
  - query params : `ue_id`, `type`, `session`, `annee`, `search`, `page`, `limit`
  - les étudiants voient uniquement les sujets de leur filière et niveau
- `GET /api/sujets/:id`
  - accès : authentifié
- `GET /api/sujets/:id/telecharger?corrige=true`
  - accès : authentifié
  - renvoie soit le sujet, soit le corrigé si disponible
  - téléchargement réservé aux comptes utilisateurs actifs
- `POST /api/sujets`
  - accès : `enseignant`, `admin`
  - upload multipart form-data avec champs `sujet` et facultatif `corrige`
  - champs : `titre`, `type`, `session`, `annee`, `ue_id`
  - le statut est `publie` si admin, sinon `en_attente`
- `PATCH /api/sujets/:id/statut`
  - accès : `admin`
  - corps JSON : `{ statut: "publie" | "archive" | "en_attente" }`

### Recherche publique `/api/search/documents`

- `GET /api/search/documents`
  - public
  - query params : `q`, `nom`, `ecole`, `ecole_id`, `filiere`, `filiere_id`, `niveau`, `annee`, `type`
  - recherche groupée par UE avec les cours et sujets associés

### Routes utilitaires

- `GET /health`
  - route de healthcheck
- `GET /api/ping`
  - route de test de fonctionnement

## Sécurité et protections

- les headers de sécurité
- Les origines sont restreint de l'interface front-end
- compression des requete pour réduire la taille des réponses
- limiter les requêtes globales et les tentatives de login
- Les entrées sont validees
- gestion centralisée des erreurs
- logs HTTP lisibles en développement avec méthode, URL, statut, durée et taille

## Remerciement 

Ceci est un projet realiser grace a l'aide des ainees 


## Migrations de base de données (CE-09 à CE-11)

Le schéma ne change plus que par migrations (`sync({ alter | force })` est interdit en production).

```bash
npm run db:migrate          # appliquer les migrations en attente
npm run db:migrate:status   # état
npm run db:migrate:undo     # annuler la dernière
npm run db:audit            # rapport des lignes orphelines (sujets, cours, UE, filières)
npm run db:audit -- --fix   # rattache les orphelins à « Non classé / NC-000 » (sauvegardez avant)
npm run db:backfill-sujets -- --dry-run   # calcule sha256/taille/mime des sujets existants
```

Ordre conseillé sur une copie ou sur la production : sauvegarde, `db:audit`, `db:audit -- --fix` si besoin,
`db:migrate`, puis `db:backfill-sujets`.

Variables : `DB_URL`, `DB_SSL=false` (PostgreSQL local). Les tests (`npm test`) exigent une base locale
ou dont le nom se termine par `_test` : ils vident toutes les tables.

## Versionnement de l'API (CE-15)

- Version courante : `/api/v1/...`. L'ancien préfixe `/api/...` fonctionne encore mais répond avec les en-têtes
  `Deprecation: true` et `Link: </api/v1/...>; rel="successor-version"`. Les clients doivent migrer vers `/api/v1`.
- Contrat OpenAPI : `GET /api/v1/openapi.json`. Un test échoue si une route n'y figure pas (ou s'il y a une route fantôme).
- Configuration publique pour l'app : `GET /api/v1/config`.
- L'app mobile envoie `X-App-Version: 1.4.0`. En dessous de `APP_MIN_VERSION`, l'API répond `426` avec
  `{ code: "APP_UPDATE_REQUIRED", minVersion, updateUrl }`. Sans en-tête, jamais de blocage.

| Variable | Rôle |
|---|---|
| `APP_MIN_VERSION` | Version minimale de l'app acceptée (défaut `1.0.0`) |
| `APP_LATEST_VERSION` | Dernière version publiée |
| `APP_UPDATE_URL` | Lien de mise à jour (Play Store, APK) |
| `APP_UPDATE_MESSAGE` | Message affiché dans l'app |

## Recherche sans accents (CE-16)

La migration `recherche-sans-accents` crée la fonction SQL `f_unaccent(text)` :
- avec l'extension PostgreSQL `unaccent` si la base la propose (Supabase, Neon) ;
- sinon avec une fonction SQL pure équivalente (`UNACCENT_MODE=fallback` pour la forcer).

La recherche (`/search/documents`, `/cours?search=`, `/sujets?search=`, `/users?search=`) ignore la casse et les accents
(« systeme » trouve « Système »), et `%` / `_` saisis par l'utilisateur sont cherchés littéralement.
Si `pg_trgm` est disponible, des index accélèrent les recherches sur les titres.
Au démarrage, l'API avertit dans les logs si `f_unaccent` est absente : lancez alors `npm run db:migrate`.

## Documentation de l'API

- `GET /api/v1/docs` : page de documentation générée depuis le contrat OpenAPI (tous les endpoints, paramètres,
  corps, réponses, exemples curl, filtre, mode sombre). Aucune ressource externe : elle fonctionne hors ligne et avec une CSP stricte.
- `GET /api/v1/docs/swagger` : Swagger UI pour tester les appels (script chargé depuis jsDelivr).
- `GET /api/v1/openapi.json` : le contrat brut (Postman, Insomnia, générateurs de client).
- `DOCS_ENABLED=false` désactive les deux pages ; le contrat JSON reste servi.

La page se met à jour toute seule : un test échoue si une route Express n'est pas dans `src/docs/openapi.js`.

## Journaux et rétention (CE-13)

- `Utilisateur` exclut `password` et `refreshToken` par défaut ; `Utilisateur.scope('avecSecrets')` les inclut (login, refresh, changement de mot de passe).
- Journal d'audit et compteurs sont écrits **avant** l'envoi de la réponse (`src/utils/audit.js`), car une promesse non attendue est coupée en serverless. Une panne du journal n'interrompt jamais la requête.
- Les IP et user-agents de `audit_logs` et `telechargements` sont effacés après `IP_RETENTION_DAYS` jours (30 par défaut) : planifier `npm run db:purge-ip` chaque jour.

## Index de lecture (CE-14)

Migration `20261030000006` : index `sujets (ue_id, statut, annee_academique DESC, id DESC)`. Sur 30 000 sujets, la liste d'une UE passe de 6,7 ms (tri sur 5 000 lignes) à 0,12 ms (lecture directe de 20 lignes dans l'ordre de l'index). Penser à `npm run db:migrate` au déploiement.

## Sauvegardes (CE-07)

`scripts/backup-db.sh` (pg_dump vérifié) et `scripts/restore-test.sh` (restauration dans une base jetable) sont planifiés par `.github/workflows/backup.yml`. Procédure, secrets à créer et objectifs RPO 24 h / RTO 4 h : `docs/runbook-sauvegarde.md`.

## Détection de doublons avant upload

`POST /api/v1/upload/verifier-doublon` (enseignant, admin) : `{ "sha256": "…" }` ou `{ "sha256s": ["…"] }` (20 max). Répond, pour chaque empreinte, si le fichier existe déjà (sujet, corrigé ou document de cours) et où. À appeler **avant** l'envoi vers Blob. Les dépôts de sujets et de cours refusent ensuite un doublon avec 409. Migration `20261030000008` (colonne `cours_documents.sha256`).

## Sessions multi-appareils (CE-12)

Chaque connexion crée une session (table `sessions`, refresh token **haché** SHA-256, jamais en clair) ; web et mobile restent connectés en parallèle. Le refresh token est renouvelé à chaque `/auth/refresh` ; rejeter un ancien token (après 10 s de grâce) révoque tout l'appareil (vol présumé).
- `POST /auth/login` accepte `appareil` (nom affiché) ; `GET /auth/sessions` liste les appareils ; `DELETE /auth/sessions/:id` en déconnecte un ; `POST /auth/logout` coupe l'appareil courant, ou tous avec `{ "tous": true }`.
- Un changement de mot de passe et une suspension coupent les autres appareils ; `MAX_SESSIONS_PER_USER` (10 par défaut) limite les appareils actifs.
- Migration `20261030000009` : reprend les anciens refresh tokens (hachés) pour ne déconnecter personne, puis vide `utilisateurs.refresh_token` (colonne à supprimer dans une phase « contracter »).
- Chaque requête authentifiée vérifie que l'appareil n'a pas été déconnecté (1 requête indexée de plus).

## Téléchargement par redirection (CE-18)

Après contrôle du statut, du limiteur et du comptage (fait avant la réponse), les routes de téléchargement répondent **302** vers l'URL Vercel Blob validée (`?download=1`) : aucun octet de fichier ne transite par la fonction. Les clients doivent suivre les redirections (comportement par défaut des navigateurs et d'OkHttp). `DOWNLOAD_MODE=proxy` rétablit l'ancien relais du fichier (nom de fichier lisible garanti), utile en cas de retour arrière.

## Route de téléchargement unique (CE-19)

Route recommandée : `GET /api/v1/search/documents/telecharger?type=sujet|cours&id=…[&document_id=…][&corrige=true]` (publique, 30/h pour un anonyme). `GET /sujets/:id/telecharger` et `GET /cours/:coursId/documents/:documentId/telecharger` restent servies mais répondent `Deprecation: true` et `Link: <nouvelle route>; rel="successor-version"` (`DEPRECATION_SUNSET` ajoute l'en-tête `Sunset`). À supprimer quand plus aucune version d'APK ne les appelle.

## Demandes de sujet manquant et signalements (CE-20)

`POST /api/v1/demandes` (public, connexion facultative) : `{ type: "sujet_manquant" | "signalement", message (10–1000), contact?, ue_id | sujet_id, site_web }`. Anti-spam : 5 envois / heure / IP (`DEMANDE_RATE_LIMIT_MAX`), champ piège `site_web` (à masquer dans le formulaire et laisser vide : rempli, la demande est ignorée en silence), 1 lien maximum, doublon (même auteur, même cible, 24 h) ignoré. L'IP n'est jamais stockée (empreinte HMAC). Admin : `GET /demandes` (filtres `statut`, `type`) et `PATCH /demandes/:id/statut`. Migration `20261030000010`.

## Statistiques quotidiennes (CE-21)

Chaque téléchargement fait un UPSERT atomique dans `stats_quotidiennes (jour, type, cible_id)` : une ligne par jour et par document, quel que soit le trafic. L'historique par utilisateur (`telechargements`) est limité à une ligne par (utilisateur, cours). Les recherches sans résultat sont comptées par jour dans `recherches_vides` (terme normalisé, 100 caractères max). `GET /api/v1/stats?depuis=&jusqua=` (admin) renvoie total, courbe par jour, 10 documents les plus téléchargés et 20 termes sans résultat. `npm run db:purge-ip` supprime aussi les termes de plus de `STATS_RETENTION_DAYS` jours (180 par défaut). Migration `20261030000011` : reprend l'historique existant, agrégé par jour (le retour arrière ne restaure pas les lignes dédoublonnées).

## Évolutions de novembre 2026

Résumé de ce qui a été ajouté après CE-21. Les migrations `20261030000012` à `20261030000015` sont dans `migrations/`. La base de production n'a pas de table `SequelizeMeta` : le SQL se lance à la main sur Vercel, **une commande par exécution** (l'éditeur refuse plusieurs commandes à la fois).

### Rôles et super administrateur

Quatre rôles : `etudiant`, `enseignant`, `admin`, `super_admin` (`src/utils/roles.js` : `estSuperAdmin`, `estAdmin`, `estCompteAdmin`). `authorize('admin')` accepte aussi `super_admin`.

- Un compte admin créé par un admin simple démarre `en_attente`. Seul un `super_admin` peut l'activer, le suspendre, changer son statut ou son rôle, ou le supprimer.
- Un admin peut faire passer un compte entre `etudiant` et `enseignant`. Le `super_admin` peut attribuer tous les rôles (`PATCH /users/:id/role`, `PATCH /users/:id/statut`).
- Gardes : pas de changement de son propre rôle, pas d'auto-désactivation, le dernier `super_admin` actif est protégé. Une suspension, un passage en attente ou un changement de rôle révoque les sessions du compte.
- Migration `20261030000013` : ajoute `super_admin` à l'enum, promeut ADM-0010, supprime la colonne `cree_par` de la migration `…012` (règle abandonnée au profit du rôle).

### Suppression « tout ou rien » entre la base et Vercel Blob

Supprimer un cours ou un sujet, ou le remplacer, se fait dans une transaction SQL : les fichiers Blob orphelins sont supprimés avant le commit. Si Blob échoue, la transaction est annulée et l'API répond `502` : rien n'est supprimé.

- Un fichier partagé (cours de tronc commun) est conservé tant qu'une autre ligne le référence (`fichierEncoreUtilise`).
- `DELETE /cours/:id/documents/:documentId` retire un seul fichier d'un cours, avec la même règle. Un cours garde au moins un fichier.
- Code : `deleteStoredFilesStrict` et `StockageError` (`src/middlewares/upload.js`), `supprimerFichiersOrphelins` (`src/utils/fichiersPartages.js`).

### Supports de révision séparés des cours

Colonne `cours.categorie` (`cours` ou `support`, migration `20261030000015`). Avant, un support était un cours dont le titre commençait par « 100 ».

- `GET /cours` renvoie les cours par défaut. `?categorie=support` renvoie les supports, `?categorie=tous` les deux.
- Les supports sont absents de `GET /search/documents`.
- Accès : connexion obligatoire (`401` sinon) ; un étudiant ne voit et ne télécharge que les supports de **sa filière et de son niveau** (`403` sinon) ; enseignants et admins : tout. Règle dans `src/utils/supports.js`, appliquée à la liste, au détail et aux deux routes de téléchargement.
- Compatibilité : un ancien client qui envoie encore le préfixe « 100 » sans `categorie` crée un support, préfixe retiré.
- `GET /stats/a-traiter` sépare `cours_en_attente`, `supports_en_attente`, `sujets_en_attente` et `demandes_nouvelles`.

SQL de production, à lancer dans cet ordre, une commande par exécution :

```sql
ALTER TABLE cours ADD COLUMN IF NOT EXISTS categorie VARCHAR(20) NOT NULL DEFAULT 'cours';
ALTER TABLE cours DROP CONSTRAINT IF EXISTS cours_categorie_check;
ALTER TABLE cours ADD CONSTRAINT cours_categorie_check CHECK (categorie IN ('cours','support'));
CREATE INDEX IF NOT EXISTS cours_categorie ON cours (categorie);
-- lecture seule : lignes qui vont être converties
SELECT id, titre FROM cours WHERE titre ~* '^\s*100\s+';
-- conversion (fais une sauvegarde avant)
UPDATE cours SET categorie = 'support', titre = regexp_replace(titre, '^\s*100\s+', '') WHERE titre ~* '^\s*100\s+';
SELECT categorie, count(*) FROM cours GROUP BY categorie;
```

### Demandes de cours et vue admin

Nouveau type `cours_demande` avec les champs `nom_etudiant` et `nom_cours` (migration `20261030000014` : valeur d'enum + deux colonnes). `GET /demandes` renvoie l'auteur avec son niveau et sa filière, et `traitePar`. `GET /demandes/compteurs[?type=]` donne le nombre de demandes par statut.

### Statistiques d'administration

- `GET /stats/a-traiter` : compteurs de la file de validation (badge du menu admin, relevé toutes les 60 s).
- `GET /stats/appareils` : `total` (appareils distincts depuis le début) et `actifs` (sessions non révoquées et non expirées), comptés par `sessions.famille_id`. Estimation : une reconnexion sur le même téléphone compte comme un nouvel appareil tant que l'application n'envoie pas d'identifiant d'appareil stable.

### Audit des doublons Blob

`npm run blob:doublons` (lecture seule) : liste les fichiers identiques (SHA-256) entre `cours`, `cours_documents` et `sujets`, avec un rapport CSV (`--out`, `--concurrence`). Il ne supprime rien. La phase de nettoyage (garder un fichier par groupe, repointer les lignes, supprimer les copies en tout ou rien) et la réorganisation des chemins par école, filière, niveau, semestre et UE restent à écrire, une fois le rapport lu et une sauvegarde faite.

### Correctif

`GET /cours` répondait `500 column "ue.filiere_id" does not exist` pour tout compte étudiant : `filiere_id` manquait dans les attributs de l'UE. Corrigé.

### Reste à faire

- Application Android : écran des supports (`GET /cours?categorie=support`), gestion du `401` quand l'utilisateur n'est pas connecté.
- Envoyer un identifiant d'appareil stable pour des chiffres exacts d'appareils.
- Nettoyage des doublons Blob et réorganisation des chemins (voir plus haut).
- Idées admin déjà évoquées : supports publiés sans validation (décision à prendre).

### Inscription publique (page web)

`POST /api/v1/auth/register` crée un compte étudiant (rôle forcé à `etudiant`) : matricule, nom, prénom, e-mail, `filiere_id`, niveau, mot de passe de 8 caractères minimum. Limite de 5 créations par heure et par IP. Les matricules `ADM` et `ENS` sont refusés.

| Variable | Effet |
|---|---|
| `INSCRIPTION_OUVERTE=false` | ferme les inscriptions (403) |
| `INSCRIPTION_VALIDATION=true` | le compte reste `en_attente` jusqu'à validation par un admin, sans jeton renvoyé |
| `REGISTER_RATE_LIMIT_MAX` | remplace la limite de 5 par heure |
| `CORS_ORIGINS` | origines autorisées en plus de `FRONTEND_URL` (la page `https://campus-edu-theta.vercel.app` est déjà dans la liste) |

Sans `INSCRIPTION_VALIDATION`, le compte est actif tout de suite : la filière et le niveau sont déclarés par l'étudiant et donnent accès aux supports correspondants.

### Notifications par mail (publication d'un cours ou d'un support)

Quand un cours ou un support passe à « publié », les étudiants concernés reçoivent un mail : étudiants actifs, avec une adresse, de la filière et du niveau de l'UE, qui n'ont pas coupé les notifications.

- Déclencheurs : création par un admin (publication immédiate) et `PATCH /cours/:id/statut` avec `publie` (validation d'un dépôt d'enseignant). Un cours en attente ne notifie personne.
- Un seul mail par contenu : `cours.notifie_le` est renseigné avant l'envoi, donc archiver puis republier ne renvoie rien. Les contenus déjà publiés lors de la migration sont marqués comme notifiés.
- Tronc commun : les copies dans plusieurs UE donnent un seul mail par étudiant.
- Envoi par lots de 40 en copie cachée (`MAIL_BATCH_SIZE`). Un lot en échec est journalisé et n'arrête ni les suivants ni la publication. Sur Vercel, l'envoi continue après la réponse (`waitUntil`).
- Désabonnement : `PATCH /auth/me/notifications` avec `{ "notificationsEmail": false }` ; la valeur est renvoyée par `GET /auth/me`. Il reste à ajouter l'interrupteur dans l'application Android.
- Configuration (variables d'environnement Vercel). Sans `SMTP_HOST` et `MAIL_FROM`, aucun mail n'est envoyé et l'API fonctionne normalement :

| Variable | Rôle |
|---|---|
| `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_SECURE` (`true` pour 465) | Serveur SMTP |
| `SMTP_USER`, `SMTP_PASS` | Identifiants |
| `MAIL_FROM` | Expéditeur, par exemple `Campus Edu <noreply@exemple.com>` |
| `MAIL_BATCH_SIZE` | Destinataires par envoi (40 par défaut) |

SQL de production (une commande par exécution dans l'éditeur Vercel) :

```sql
ALTER TABLE utilisateurs ADD COLUMN notifications_email boolean NOT NULL DEFAULT true;
```
```sql
ALTER TABLE cours ADD COLUMN notifie_le timestamptz;
```
```sql
UPDATE cours SET notifie_le = now() WHERE statut = 'publie';
```

Administration (`/api/v1/notifications`, rôle admin) : `GET /etat` (SMTP configuré, interrupteur général, nombre d'abonnés, résultats récents), `GET /historique`, `PATCH /reglage` (`{ "actives": false }` suspend les mails ; les contenus publiés pendant la pause restent à notifier et peuvent être renvoyés), `POST /test` (`{ "email" }`), `POST /renvoyer/:coursId`. Chaque envoi est consigné dans `notification_envois` (destinataires, envoyés, échecs, statut).

SQL supplémentaire pour l'administration (une commande par exécution) :

```sql
CREATE TABLE IF NOT EXISTS notification_envois (id serial PRIMARY KEY, cours_id integer, titre varchar(255) NOT NULL, categorie varchar(20) NOT NULL DEFAULT 'cours', destinataires integer NOT NULL DEFAULT 0, envoyes integer NOT NULL DEFAULT 0, echecs integer NOT NULL DEFAULT 0, statut varchar(20) NOT NULL, erreur text, created_at timestamptz NOT NULL DEFAULT now());
```
```sql
CREATE INDEX IF NOT EXISTS notification_envois_created_at ON notification_envois (created_at);
```
```sql
CREATE INDEX IF NOT EXISTS notification_envois_cours_id ON notification_envois (cours_id);
```
```sql
CREATE TABLE IF NOT EXISTS parametres (cle varchar(60) PRIMARY KEY, valeur text NOT NULL);
```


## Forfaits annuels

Trois forfaits à durée d'un an : `cours` (500 FCFA), `sujets` (1000) et `supports` (2000). Les prix, durées et textes se règlent depuis l'administration.

- Tant que le réglage `actifs` est faux, tout reste gratuit (état par défaut).
- À l'activation, le contenu déjà publié reste gratuit jusqu'à `libre_jusqu_au` (défaut 2027-09-30). Le contenu publié après l'activation est payant tout de suite.
- Enseignants et administrateurs ne paient pas.
- Un téléchargement refusé renvoie `401` (`CONNEXION_REQUISE`) pour un visiteur ou `402` (`FORFAIT_REQUIS`) avec `data.forfait` (code, nom, prix, instructions de paiement).
- Les résultats de recherche portent `forfait` et `acces` (`libre`, `autorise`, `forfait_requis`).
- Activation manuelle : `POST /api/v1/forfaits/abonnements` avec le matricule, après vérification du paiement mobile. Un renouvellement s'ajoute à la fin de l'abonnement en cours.

SQL de production (migration `20261116000018`), à lancer une commande par exécution. Les trois forfaits sont aussi créés automatiquement au premier appel si la table est vide.

```sql
CREATE TABLE forfaits (code VARCHAR(20) PRIMARY KEY, nom VARCHAR(80) NOT NULL, description TEXT, prix INTEGER NOT NULL, duree_jours INTEGER NOT NULL DEFAULT 365, actif BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
```

```sql
CREATE TABLE abonnements (id SERIAL PRIMARY KEY, utilisateur_id INTEGER NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE, forfait_code VARCHAR(20) NOT NULL REFERENCES forfaits(code), debut TIMESTAMPTZ NOT NULL, fin TIMESTAMPTZ NOT NULL, statut VARCHAR(10) NOT NULL DEFAULT 'actif', source VARCHAR(20) NOT NULL DEFAULT 'manuel', reference VARCHAR(100), montant INTEGER, accorde_par INTEGER REFERENCES utilisateurs(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
```

```sql
CREATE INDEX abonnements_utilisateur_forfait_fin ON abonnements (utilisateur_id, forfait_code, fin);
```

```sql
INSERT INTO forfaits (code, nom, description, prix) VALUES ('cours', 'Accès aux cours', 'Tous les cours de votre parcours pendant un an.', 500), ('sujets', 'Accès aux sujets d''examen', 'Sujets d''examen et corrigés pendant un an.', 1000), ('supports', 'Accès aux supports de révision', 'Supports de révision pendant un an.', 2000);
```


### Paiement en ligne (Fapshi)

Variables à définir dans Vercel : `FAPSHI_API_USER`, `FAPSHI_API_KEY` (une clé `FAK_TEST_…` utilise le bac à sable), `PAGE_URL` (adresse de la page publique, défaut `https://campus-edu-theta.vercel.app` ; ne pas y mettre l’adresse de l’administration).

Dans le tableau de bord Fapshi, déclarer le webhook : `https://<backend>/api/v1/paiements/webhook`.

Déroulement : `POST /api/v1/paiements` crée le paiement et renvoie le lien Fapshi. Au retour, la page appelle `GET /api/v1/paiements/{id}`. Le webhook fait la même vérification. Dans les deux cas l'état est relu chez Fapshi (`GET /payment-status/{transId}`), jamais déduit du corps reçu, et le forfait est activé une seule fois. Sans les variables, `GET /forfaits` renvoie `paiement_en_ligne: false` et l'activation manuelle reste possible.

SQL de production (migration `20261117000019`) :

```sql
CREATE TABLE paiements (id SERIAL PRIMARY KEY, utilisateur_id INTEGER NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE, forfait_code VARCHAR(20) NOT NULL REFERENCES forfaits(code), montant INTEGER NOT NULL, fournisseur VARCHAR(20) NOT NULL DEFAULT 'fapshi', trans_id VARCHAR(60) UNIQUE, lien TEXT, statut VARCHAR(12) NOT NULL DEFAULT 'en_attente', abonnement_id INTEGER REFERENCES abonnements(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
```

```sql
CREATE INDEX paiements_utilisateur_created ON paiements (utilisateur_id, created_at);
```


## Inscription : noms et adresses contrôlés

L'inscription refuse les noms ou prénoms fantaisistes (test, teste, essai, aaaa, chiffres, suite de consonnes) et les adresses jetables ou d'exemple (mailinator, yopmail, example.com, `test@…`). Elle vérifie aussi que le domaine de l'adresse peut recevoir du courrier (enregistrement MX, à défaut A). Une panne DNS passagère n'empêche pas l'inscription. `VERIFIER_MAIL_DNS=false` désactive ce contrôle DNS.

## Avis d'incident

`POST /api/v1/notifications/incident` (admin) envoie un message à tous les comptes actifs ayant une adresse, quelle que soit leur préférence de mails de publication. Un envoi par tranche de 5 minutes. Le mail de test a été retiré.


## Confirmation de l'inscription par code

Quand l'envoi de mails est configuré (`SMTP_HOST`, `MAIL_FROM`), `POST /auth/register` n'ouvre pas de compte : il envoie un code à 6 chiffres à l'adresse indiquée et répond `{ verification: true, email, expire_dans, renvoi_dans }`. Le compte est créé par `POST /auth/register/verifier` avec `{ email, code }`, qui renvoie la session comme l'inscription directe.

- Code valable 15 minutes, 5 essais, usage unique, stocké haché.
- `POST /auth/register/renvoyer` : un code par minute, 5 envois au plus.
- Le matricule n'est pas réservé pendant l'attente : une inscription en attente ne bloque personne.
- Sans SMTP, ou avec `INSCRIPTION_CODE=false`, l'inscription crée le compte directement comme avant.
- `INSCRIPTION_VALIDATION=true` reste possible après la confirmation du code.

SQL de production (migration `20261117000020`) :

```sql
CREATE TABLE inscriptions_en_attente (id SERIAL PRIMARY KEY, email VARCHAR(150) NOT NULL UNIQUE, matricule VARCHAR(20) NOT NULL, nom VARCHAR(80) NOT NULL, prenom VARCHAR(80) NOT NULL, filiere_id INTEGER NOT NULL, niveau VARCHAR(5) NOT NULL, password_hash VARCHAR(100) NOT NULL, code_hash VARCHAR(64) NOT NULL, expire_le TIMESTAMPTZ NOT NULL, tentatives INTEGER NOT NULL DEFAULT 0, envois INTEGER NOT NULL DEFAULT 1, dernier_envoi TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
```
