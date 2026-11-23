'use strict';
// Plusieurs fichiers (sujets et corrigés) par sujet d'examen.
// Rejouable sans erreur : exécute le même SQL que migrations/sql/20261123000022-sujet-fichiers.sql
// (sans la ligne sequelize_meta, que sequelize-cli enregistre lui-même).
const fs = require('fs');
const path = require('path');

module.exports = {
  async up(q) {
    const fichier = path.join(__dirname, 'sql', '20261123000022-sujet-fichiers.sql');
    const sql = fs.readFileSync(fichier, 'utf8').split('INSERT INTO sequelize_meta')[0];
    await q.sequelize.query(sql);
  },
  async down(q) {
    await q.sequelize.query('DROP TABLE IF EXISTS sujet_fichiers');
    await q.sequelize.query('DROP TYPE IF EXISTS enum_sujet_fichiers_role');
  },
};
