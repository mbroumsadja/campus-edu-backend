'use strict';
// Forfaits annuels (cours, sujets, supports) et abonnements des étudiants.

module.exports = {
  async up(q, Sequelize) {
    await q.createTable('forfaits', {
      code: { type: Sequelize.STRING(20), primaryKey: true },
      nom: { type: Sequelize.STRING(80), allowNull: false },
      description: { type: Sequelize.TEXT },
      prix: { type: Sequelize.INTEGER, allowNull: false },
      duree_jours: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 365 },
      actif: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
    });
    await q.createTable('abonnements', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      utilisateur_id: { type: Sequelize.INTEGER, allowNull: false, references: { model: 'utilisateurs', key: 'id' }, onDelete: 'CASCADE' },
      forfait_code: { type: Sequelize.STRING(20), allowNull: false, references: { model: 'forfaits', key: 'code' } },
      debut: { type: Sequelize.DATE, allowNull: false },
      fin: { type: Sequelize.DATE, allowNull: false },
      statut: { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'actif' },
      source: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'manuel' },
      reference: { type: Sequelize.STRING(100) },
      montant: { type: Sequelize.INTEGER },
      accorde_par: { type: Sequelize.INTEGER, references: { model: 'utilisateurs', key: 'id' }, onDelete: 'SET NULL' },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
    });
    await q.addIndex('abonnements', ['utilisateur_id', 'forfait_code', 'fin'], { name: 'abonnements_utilisateur_forfait_fin' });
    await q.bulkInsert('forfaits', [
      { code: 'cours', nom: 'Accès aux cours', description: 'Tous les cours de votre parcours pendant un an.', prix: 500, duree_jours: 365, actif: true, created_at: new Date(), updated_at: new Date() },
      { code: 'sujets', nom: "Accès aux sujets d'examen", description: "Sujets d'examen et corrigés pendant un an.", prix: 1000, duree_jours: 365, actif: true, created_at: new Date(), updated_at: new Date() },
      { code: 'supports', nom: 'Accès aux supports de révision', description: 'Supports de révision pendant un an.', prix: 2000, duree_jours: 365, actif: true, created_at: new Date(), updated_at: new Date() },
    ]);
  },
  async down(q) {
    await q.dropTable('abonnements');
    await q.dropTable('forfaits');
  },
};
