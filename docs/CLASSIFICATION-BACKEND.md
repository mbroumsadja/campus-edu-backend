# Classification du backend CampusEdu

Document généré à partir du code (routes, modèles, middlewares, scripts) au 21 novembre 2026. Toutes les routes sont préfixées par `/api/v1`.

Légende des accès : Public (sans connexion), Connecté (jeton valide), Étudiant, Enseignant, Admin (admin et super admin).

## 1. Organisation générale

| Couche | Dossier | Rôle |
|---|---|---|
| Point d'entrée | `src/app.js` | Express, CORS, limiteurs globaux, montage de `/api/v1`, documentation OpenAPI |
| Routage | `src/routes/api.js` | Monte les 14 modules |
| Modules métier | `src/modules/<nom>/` | Un dossier par domaine : `*.routes.js` (validation et droits) et `*.controller.js` (logique) |
| Transversal | `src/middlewares/`, `src/utils/`, `src/config/` | Authentification, limites, stockage, mails, règles d'accès |
| Données | `src/models/index.js`, `migrations/` | 19 modèles Sequelize (PostgreSQL), 20 migrations |
| Exploitation | `scripts/`, `docs/` | Audit, sauvegarde, diagnostic Blob, runbooks |

## 2. Modules et fonctionnalités

### 2.1 Identité et accès

#### auth (`/auth`)
| Fonctionnalité | Route | Accès |
|---|---|---|
| Connexion par matricule et mot de passe | POST `/login` | Public |
| Inscription étudiante (compte créé après confirmation) | POST `/register` | Public |
| Confirmation par code à 6 chiffres reçu par mail | POST `/register/verifier` | Public |
| Renvoi du code | POST `/register/renvoyer` | Public |
| Renouvellement du jeton (rotation du refresh token) | POST `/refresh` | Public (jeton de renouvellement) |
| Déconnexion de l'appareil courant | POST `/logout` | Connecté |
| Liste des appareils connectés | GET `/sessions` | Connecté |
| Déconnexion d'un appareil précis | DELETE `/sessions/:id` | Connecté |
| Profil de l'utilisateur | GET `/me` | Connecté |
| Préférence de notifications par mail | PATCH `/me/notifications` | Connecté |
| Changement de mot de passe (révoque les autres sessions) | PUT `/change-password` | Connecté |

#### users (`/users`)
| Fonctionnalité | Route | Accès |
|---|---|---|
| Lister et consulter les utilisateurs | GET `/`, GET `/:id` | Admin |
| Créer un compte (étudiant, enseignant, admin) | POST `/` | Admin |
| Modifier un utilisateur | PUT `/:id` | Admin |
| Activer, désactiver, mettre en attente | PATCH `/:id/statut` | Admin |
| Changer le rôle (super admin pour nommer un admin) | PATCH `/:id/role` | Admin |
| Supprimer | DELETE `/:id` | Admin |

### 2.2 Structure académique

#### ecoles (`/ecoles`)
| Fonctionnalité | Route | Accès |
|---|---|---|
| Lister et lire une école (cache HTTP public) | GET `/`, GET `/:id` | Public |
| Créer, modifier, supprimer | POST, PUT `/:id`, DELETE `/:id` | Admin |

#### filieres (`/filieres`), filières et unités d'enseignement
| Fonctionnalité | Route | Accès |
|---|---|---|
| Lister et lire une filière | GET `/`, GET `/:id` | Public |
| Lister les UE d'une filière | GET `/:id/ues` | Public |
| Créer, modifier, supprimer une filière | POST, PUT, DELETE | Admin |
| Créer, modifier, supprimer une UE | POST `/:id/ues`, PUT et DELETE `/:id/ues/:ueId` | Admin |

### 2.3 Contenus pédagogiques

#### cours (`/cours`), cours et supports de révision
Un support de révision est un cours de catégorie `support`.
| Fonctionnalité | Route | Accès |
|---|---|---|
| Lister les cours (filtres, pagination) | GET `/` | Connecté |
| Détail d'un cours | GET `/:id` | Connecté |
| Télécharger un document de cours | GET `/:coursId/documents/:documentId/telecharger` | Public (forfait et règles de support appliqués) |
| Déposer un cours avec fichiers (tronc commun possible) | POST `/` | Enseignant, Admin |
| Modifier (propriétaire ou admin) | PUT `/:id` | Enseignant, Admin |
| Valider ou rejeter | PATCH `/:id/statut` | Admin |
| Supprimer un document d'un cours | DELETE `/:id/documents/:documentId` | Enseignant, Admin |
| Supprimer un cours | DELETE `/:id` | Enseignant, Admin |

#### sujets (`/sujets`), anciens sujets d'examen
| Fonctionnalité | Route | Accès |
|---|---|---|
| Lister et lire | GET `/`, GET `/:id` | Connecté |
| Télécharger (sujet ou corrigé) | GET `/:id/telecharger` | Connecté |
| Déposer, modifier, supprimer | POST, PUT, DELETE | Enseignant, Admin |
| Valider ou rejeter | PATCH `/:id/statut` | Admin |

#### upload (`/upload`), dépôt de fichiers vers Vercel Blob
| Fonctionnalité | Route | Accès |
|---|---|---|
| Jeton d'envoi direct vers le Blob | POST `/client-token` | Enseignant, Admin |
| Détection de doublon par empreinte SHA-256 | POST `/verifier-doublon` | Enseignant, Admin |
| Diagnostic du Blob (quota, écriture, lecture, suppression) | GET `/blob-test` | Admin |

#### search (`/search`), recherche publique
| Fonctionnalité | Route | Accès |
|---|---|---|
| Recherche de documents insensible aux accents et à la casse, avec filtres | GET `/documents` | Public |
| Téléchargement unifié (lien direct, JSON, ou aperçu sans comptage avec `apercu=1`) | GET `/documents/telecharger` | Public (forfait appliqué) |

### 2.4 Monétisation

#### forfaits (`/forfaits`)
| Fonctionnalité | Route | Accès |
|---|---|---|
| Tarifs et état des forfaits (et ceux de l'utilisateur s'il est connecté) | GET `/` | Public |
| Mes abonnements | GET `/moi` | Connecté |
| État et réglage global (activer les forfaits, date de gratuité, instructions de paiement) | GET `/admin`, PATCH `/reglage` | Admin |
| Modifier un forfait (cours, sujets, supports) | PATCH `/:code` | Admin |
| Lister, accorder, annuler un abonnement | GET et POST `/abonnements`, PATCH `/abonnements/:id/annuler` | Admin |

#### paiements (`/paiements`), Orange Money et MTN MoMo via Fapshi
| Fonctionnalité | Route | Accès |
|---|---|---|
| Démarrer un paiement | POST `/` | Connecté |
| Suivre un paiement (idempotent, appelé au retour de l'étudiant) | GET `/:id` | Connecté |
| Webhook Fapshi | POST `/webhook` | Public (vérifié auprès de Fapshi) |
| Lister les paiements | GET `/admin` | Admin |
| Revérifier un paiement | POST `/:id/verifier` | Admin |

### 2.5 Relation avec les utilisateurs

#### demandes (`/demandes`)
| Fonctionnalité | Route | Accès |
|---|---|---|
| Créer une demande : cours demandé, sujet manquant, signalement (anti-spam : 5 par heure et par IP, champ piège, doublon sur 24 h, contact obligatoire pour un cours demandé) | POST `/` | Public |
| Lister avec filtres | GET `/` | Admin |
| Compteurs par statut | GET `/compteurs` | Admin |
| Changer le statut | PATCH `/:id/statut` | Admin |

#### notifications (`/notifications`), mails aux étudiants à la publication d'un cours
| Fonctionnalité | Route | Accès |
|---|---|---|
| État (SMTP configuré, interrupteur, abonnés, envois récents) | GET `/etat` | Admin |
| Historique des envois | GET `/historique` | Admin |
| Activer ou couper les envois | PATCH `/reglage` | Admin |
| Signaler un incident | POST `/incident` | Admin |
| Renvoyer la notification d'un cours | POST `/renvoyer/:coursId` | Admin |

### 2.6 Pilotage et application

#### stats (`/stats`)
| Fonctionnalité | Route | Accès |
|---|---|---|
| Tableau de bord : téléchargements par jour, top documents, recherches sans résultat, avec dernier jour d'activité | GET `/` | Admin |
| Badges « à traiter » (contenus en attente, demandes nouvelles) | GET `/a-traiter` | Admin |
| Appareils utilisant l'application (total et connectés) | GET `/appareils` | Admin |

#### config (`/config`)
| Fonctionnalité | Route | Accès |
|---|---|---|
| Version du serveur, version minimale de l'application mobile (cache 5 min) | GET `/` | Public |

## 3. Éléments transversaux

### Middlewares (`src/middlewares/`)
| Fichier | Fonction |
|---|---|
| `auth.js` | Vérification du jeton, rôles (`authorize`), propriété d'une ressource (`canManageOwnedResource`) |
| `optionalAuth.js` | Identifie l'utilisateur s'il est connecté sans bloquer |
| `rateLimiters.js`, `downloadLimiter.js` | Limites : global, connexion, inscription, téléchargement, demandes |
| `validate.js` | Rejet des requêtes invalides (express-validator) |
| `upload.js` | Gestion des fichiers stockés et téléchargement (redirection ou JSON) |
| `cachePublic.js` | Cache HTTP des listes publiques |
| `appVersion.js` | Contrôle de la version minimale de l'application mobile |
| `deprecated.js` | Marque une route comme dépréciée |
| `errorHandler.js` | Gestion centrale des erreurs |

### Services et règles (`src/utils/`)
| Domaine | Fichiers |
|---|---|
| Accès et droits | `acces.js` (forfaits), `supports.js` (règles des supports), `roles.js` (super admin) |
| Abonnements et paiement | `abonnements.js`, `fapshi.js` |
| Fichiers | `fileUrl.js` (anti-SSRF), `fileName.js`, `doublons.js`, `fichiersPartages.js`, `blobTest.js` |
| Inscription | `codeInscription.js`, `identite.js` |
| Communication | `mailer.js` (SMTP), `notifications.js` |
| Recherche et statistiques | `searchText.js`, `unaccentSetup.js`, `stats.js` |
| Journalisation et conformité | `logger.js`, `audit.js`, `retention.js` (IP et user-agent conservés 30 jours) |
| Réponses et exploitation | `apiResponse.js`, `migrationsEnAttente.js` |

### Configuration (`src/config/`)
`cors.js` (liste d'origines explicite), `database_production.js` (pool de connexions), `sequelize-cli.js` (migrations).

## 4. Modèles de données par domaine

| Domaine | Modèles |
|---|---|
| Structure académique | Ecole, Filiere, UE |
| Identité et sécurité | Utilisateur, Session, InscriptionEnAttente, AuditLog |
| Contenus | Cours, CoursDocument, Sujet, Telechargement |
| Monétisation | Forfait, Abonnement, Paiement |
| Relation utilisateurs | Demande, NotificationEnvoi |
| Pilotage | StatQuotidienne, RechercheVide, Parametre |

## 5. Exploitation

| Élément | Usage |
|---|---|
| `npm run db:migrate`, `db:migrate:status` | Appliquer ou lister les migrations (20 à ce jour) |
| `npm run db:audit` | Détecter les enregistrements orphelins |
| `npm run blob:doublons`, `blob:test` | Doublons de fichiers, diagnostic du stockage |
| `npm run db:purge-ip` | Purge des adresses IP au-delà de la rétention |
| `npm run db:backfill-sujets` | Reprise des métadonnées des sujets |
| `npm run doc:endpoints` | Génération de la documentation des endpoints |
| `scripts/backup-db.sh`, `restore-test.sh` | Sauvegarde et test de restauration |
| `docs/deploiement-preprod.md`, `runbook-sauvegarde.md` | Procédures |

## 6. Points d'attention relevés pendant le classement

- `sujets.routes.js` applique `verifyToken` à tout le routeur, puis `optionalAuth` sur le téléchargement : le second est sans effet. Le téléchargement public passe par `/search/documents/telecharger`.
- `cours` et `sujets` n'ont pas la même politique de lecture publique : les cours se téléchargent sans connexion, les sujets exigent un jeton.
- `forfaits.routes.js` déclare ses routes publiques (`/`, `/moi`) avant `router.use(verifyToken, authorize('admin'))` : l'ordre des déclarations porte la sécurité, à ne pas modifier sans test.
- Les compteurs de téléchargement montent au moment de la demande du lien, avant l'envoi du fichier.
