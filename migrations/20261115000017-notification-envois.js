'use strict';
// Historique des envois de mails de publication et table de réglages clé/valeur.

module.exports = {
  async up(q, Sequelize) {
    await q.createTable('notification_envois', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      cours_id: { type: Sequelize.INTEGER, allowNull: true },
      titre: { type: Sequelize.STRING(255), allowNull: false },
      categorie: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'cours' },
      destinataires: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      envoyes: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      echecs: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      statut: { type: Sequelize.STRING(20), allowNull: false },
      erreur: { type: Sequelize.TEXT },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
    });
    await q.addIndex('notification_envois', ['created_at'], { name: 'notification_envois_created_at' });
    await q.addIndex('notification_envois', ['cours_id'], { name: 'notification_envois_cours_id' });
    await q.createTable('parametres', {
      cle: { type: Sequelize.STRING(60), primaryKey: true },
      valeur: { type: Sequelize.TEXT, allowNull: false },
    });
  },
  async down(q) {
    await q.dropTable('parametres');
    await q.dropTable('notification_envois');
  },
};
