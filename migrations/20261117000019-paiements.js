'use strict';
// Paiements en ligne (Fapshi) des forfaits.

module.exports = {
  async up(q, Sequelize) {
    await q.createTable('paiements', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      utilisateur_id: { type: Sequelize.INTEGER, allowNull: false, references: { model: 'utilisateurs', key: 'id' }, onDelete: 'CASCADE' },
      forfait_code: { type: Sequelize.STRING(20), allowNull: false, references: { model: 'forfaits', key: 'code' } },
      montant: { type: Sequelize.INTEGER, allowNull: false },
      fournisseur: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'fapshi' },
      trans_id: { type: Sequelize.STRING(60), unique: true },
      lien: { type: Sequelize.TEXT },
      statut: { type: Sequelize.STRING(12), allowNull: false, defaultValue: 'en_attente' },
      abonnement_id: { type: Sequelize.INTEGER, references: { model: 'abonnements', key: 'id' }, onDelete: 'SET NULL' },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
    });
    await q.addIndex('paiements', ['utilisateur_id', 'created_at'], { name: 'paiements_utilisateur_created' });
  },
  async down(q) { await q.dropTable('paiements'); },
};
