'use strict';
// Volume réel de recherches par jour : total et sans résultat (taux de réussite réel dans les statistiques).
module.exports = {
  async up(q, Sequelize) {
    const { DataTypes } = Sequelize;
    await q.createTable('recherches_quotidiennes', {
      jour: { type: DataTypes.DATEONLY, allowNull: false, primaryKey: true },
      total: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      sans_resultat: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    });
  },
  async down(q) { await q.dropTable('recherches_quotidiennes'); },
};
