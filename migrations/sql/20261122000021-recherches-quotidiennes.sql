-- Volume réel de recherches par jour (migration 20261122000021-recherches-quotidiennes)
CREATE TABLE IF NOT EXISTS recherches_quotidiennes (
  jour          DATE    NOT NULL PRIMARY KEY,
  total         INTEGER NOT NULL DEFAULT 0,
  sans_resultat INTEGER NOT NULL DEFAULT 0
);

-- Marque la migration comme appliquée pour que « npm run db:migrate » ne la rejoue pas
INSERT INTO sequelize_meta (name)
SELECT '20261122000021-recherches-quotidiennes.js'
WHERE NOT EXISTS (SELECT 1 FROM sequelize_meta WHERE name = '20261122000021-recherches-quotidiennes.js');
