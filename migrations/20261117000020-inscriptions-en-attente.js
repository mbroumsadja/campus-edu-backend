'use strict';
// Inscriptions en attente de confirmation par code reçu par mail.

module.exports = {
  async up(q, Sequelize) {
    await q.createTable('inscriptions_en_attente', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      email: { type: Sequelize.STRING(150), allowNull: false, unique: true },
      matricule: { type: Sequelize.STRING(20), allowNull: false },
      nom: { type: Sequelize.STRING(80), allowNull: false },
      prenom: { type: Sequelize.STRING(80), allowNull: false },
      filiere_id: { type: Sequelize.INTEGER, allowNull: false },
      niveau: { type: Sequelize.STRING(5), allowNull: false },
      password_hash: { type: Sequelize.STRING(100), allowNull: false },
      code_hash: { type: Sequelize.STRING(64), allowNull: false },
      expire_le: { type: Sequelize.DATE, allowNull: false },
      tentatives: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      envois: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
      dernier_envoi: { type: Sequelize.DATE, allowNull: false },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
    });
  },
  async down(q) { await q.dropTable('inscriptions_en_attente'); },
};
