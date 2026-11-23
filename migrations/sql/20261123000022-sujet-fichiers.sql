-- Plusieurs fichiers (sujets et corrigés) par sujet d'examen (migration 20261123000022-sujet-fichiers)
DO $$ BEGIN
  CREATE TYPE enum_sujet_fichiers_role AS ENUM ('sujet', 'corrige');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS sujet_fichiers (
  id             SERIAL PRIMARY KEY,
  sujet_id       INTEGER NOT NULL REFERENCES sujets(id) ON DELETE CASCADE,
  role           enum_sujet_fichiers_role NOT NULL DEFAULT 'sujet',
  chemin_fichier VARCHAR(500) NOT NULL,
  nom_origine    VARCHAR(255),
  taille_octets  BIGINT,
  mime           VARCHAR(100),
  sha256         CHAR(64),
  ordre          INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS sujet_fichiers_sujet_idx ON sujet_fichiers (sujet_id, role, ordre);
CREATE UNIQUE INDEX IF NOT EXISTS sujet_fichiers_sha256_unique ON sujet_fichiers (sha256);

-- Reprise des fichiers existants (une seule fois)
INSERT INTO sujet_fichiers (sujet_id, role, chemin_fichier, nom_origine, taille_octets, mime, sha256, ordre)
SELECT s.id, 'sujet', s.chemin_fichier, s.nom_origine, s.taille_octets, s.mime, s.sha256, 0
FROM sujets s
WHERE s.chemin_fichier IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM sujet_fichiers f WHERE f.sujet_id = s.id AND f.role = 'sujet');

INSERT INTO sujet_fichiers (sujet_id, role, chemin_fichier, sha256, ordre)
SELECT s.id, 'corrige', s.chemin_corrige, s.corrige_sha256, 0
FROM sujets s
WHERE s.avec_corrige = true AND s.chemin_corrige IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM sujet_fichiers f WHERE f.sujet_id = s.id AND f.role = 'corrige');

INSERT INTO sequelize_meta (name)
SELECT '20261123000022-sujet-fichiers.js'
WHERE NOT EXISTS (SELECT 1 FROM sequelize_meta WHERE name = '20261123000022-sujet-fichiers.js');
