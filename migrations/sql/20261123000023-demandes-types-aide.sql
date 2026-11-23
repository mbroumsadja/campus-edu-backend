-- Nouveaux types de demandes : problème, amélioration, récupération de compte
ALTER TYPE enum_demandes_type ADD VALUE IF NOT EXISTS 'probleme';
ALTER TYPE enum_demandes_type ADD VALUE IF NOT EXISTS 'amelioration';
ALTER TYPE enum_demandes_type ADD VALUE IF NOT EXISTS 'recuperation_compte';

INSERT INTO sequelize_meta (name)
SELECT '20261123000023-demandes-types-aide.js'
WHERE NOT EXISTS (SELECT 1 FROM sequelize_meta WHERE name = '20261123000023-demandes-types-aide.js');
