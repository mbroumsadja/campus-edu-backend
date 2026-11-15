'use strict';
// Notifications par mail : préférence de l'utilisateur et marqueur d'envoi sur le cours.

module.exports = {
  async up(q, Sequelize) {
    await q.addColumn('utilisateurs', 'notifications_email', {
      type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true,
    });
    await q.addColumn('cours', 'notifie_le', { type: Sequelize.DATE, allowNull: true });
    // Les contenus déjà publiés ne déclenchent aucun mail rétroactif.
    await q.sequelize.query("UPDATE cours SET notifie_le = now() WHERE statut = 'publie'");
  },
  async down(q) {
    await q.removeColumn('cours', 'notifie_le');
    await q.removeColumn('utilisateurs', 'notifications_email');
  },
};
