'use strict';
// Nouveaux types de demandes : problème signalé, proposition d'amélioration, récupération de compte.
module.exports = {
  async up(q) {
    for (const v of ['probleme', 'amelioration', 'recuperation_compte']) {
      await q.sequelize.query(`ALTER TYPE enum_demandes_type ADD VALUE IF NOT EXISTS '${v}'`);
    }
  },
  async down() { /* une valeur d'enum ne se retire pas simplement : sans effet */ },
};
