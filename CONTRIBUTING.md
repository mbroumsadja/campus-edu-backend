# Règles de contribution

## Branches

Le dépôt a trois branches permanentes :

| Branche | Rôle |
|---|---|
| `develop` | Développement. Tout le code arrive ici en premier. Elle est toujours à jour. |
| `release/v2.0.0` | Préparation de la publication. Reçoit `develop` quand une version est prête à être testée. |
| `main` | Production. Ne reçoit que `release/v2.0.0`, au moment de publier. |

Le code suit toujours ce chemin :

```
branche de travail  →  develop  →  release/v2.0.0  →  main
```

## Règles

1. On ne pousse jamais directement sur `release/v2.0.0` ni sur `main`.
2. Chaque modification part de `develop` : créer une branche de travail (`feat/…`, `fix/…`), puis l'intégrer dans `develop` par une pull request. Un petit correctif peut aller directement dans `develop`.
3. Avant de commencer un travail, mettre `develop` à jour : `git checkout develop && git pull`.
4. Quand `develop` contient une version prête : pull request `develop` → `release/v2.0.0`, puis tests et vérifications sur `release/v2.0.0`.
5. Pour publier : pull request `release/v2.0.0` → `main`, puis tag `vX.Y.Z` sur `main` et release GitHub.
6. Un correctif urgent en production suit le même chemin (`develop` → `release/v2.0.0` → `main`), sans raccourci.
7. Après chaque publication, `develop`, `release/v2.0.0` et `main` pointent sur le même commit.

## Versions

Numérotation SemVer (`MAJEURE.MINEURE.CORRECTIF`). Le numéro est changé dans `package.json` et `CHANGELOG.md` sur `develop`, avant de passer à `release/v2.0.0`.

## Intégration continue

Les GitHub Actions ne tournent pas sur ce dépôt. Les tests et le build se lancent à la main avant chaque pull request vers `release/v2.0.0` et vers `main`.

Commandes de vérification : `npm run test:unit`, puis `npm test -- --runInBand` sur une base PostgreSQL de test réglée en UTC (`DB_URL`, `DB_SSL=false`).
