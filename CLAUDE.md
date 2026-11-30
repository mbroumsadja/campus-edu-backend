# Consignes pour Claude

Règle de branches (voir CONTRIBUTING.md) : tout changement va d'abord dans `develop`, puis `release`, puis `main`.

- Partir de `develop` à jour pour tout travail ; créer une branche `feat/…` ou `fix/…` depuis `develop` et ouvrir la PR vers `develop`.
- Ne jamais pousser directement sur `release` ni sur `main`, ni ouvrir de PR d'une branche de travail vers `main`.
- Publication : PR `develop` → `release`, puis PR `release` → `main`, puis tag `vX.Y.Z` et release GitHub.
- Les GitHub Actions ne tournent pas : lancer les tests et le build à la main avant les PR vers `release` et `main`.
