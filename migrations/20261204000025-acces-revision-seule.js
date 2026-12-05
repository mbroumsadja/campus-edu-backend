'use strict';
// Compte étudiant limité aux supports de révision (ni cours ni sujets d'examen), réglé depuis l'administration.
module.exports = {
  async up(q, Sequelize) {
    await q.addColumn('utilisateurs', 'acces_revision_seule', { type: Sequelize.DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
  },
  async down(q) { await q.removeColumn('utilisateurs', 'acces_revision_seule'); },
};
