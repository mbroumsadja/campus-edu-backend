# Consignes pour Claude

Règle de branches (voir CONTRIBUTING.md) : tout changement va d'abord dans `develop`, puis `release/v2.0.0`, puis `main`.

- Partir de `develop` à jour pour tout travail ; créer une branche `feat/…` ou `fix/…` depuis `develop` et ouvrir la PR vers `develop`.
- Ne jamais pousser directement sur `release/v2.0.0` ni sur `main`, ni ouvrir de PR d'une branche de travail vers `main`.
- Publication : PR `develop` → `release/v2.0.0`, puis PR `release/v2.0.0` → `main`, puis tag `vX.Y.Z` et release GitHub.
- Les GitHub Actions ne tournent pas : lancer les tests et le build à la main avant les PR vers `release/v2.0.0` et `main`.
