'use strict';
// Classement et badges : sessions de révision QCM envoyées par l'application, et choix de visibilité de l'étudiant.
module.exports = {
  async up(q, Sequelize) {
    const { DataTypes } = Sequelize;
    await q.createTable('sessions_revision', {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      utilisateur_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'utilisateurs', key: 'id' }, onDelete: 'CASCADE' },
      client_id: { type: DataTypes.STRING(64), allowNull: false },
      support_ref: { type: DataTypes.STRING(120), allowNull: false },
      titre: { type: DataTypes.STRING(200), allowNull: false },
      mode: { type: DataTypes.ENUM('apprentissage', 'examen', 'rythme'), allowNull: false },
      nb_questions: { type: DataTypes.INTEGER, allowNull: false },
      nb_justes: { type: DataTypes.INTEGER, allowNull: false },
      nb_fausses: { type: DataTypes.INTEGER, allowNull: false },
      nb_sans_reponse: { type: DataTypes.INTEGER, allowNull: false },
      score: { type: DataTypes.INTEGER, allowNull: false },
      points: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      duree_secondes: { type: DataTypes.INTEGER },
      termine_le: { type: DataTypes.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
      created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
    });
    await q.addIndex('sessions_revision', ['utilisateur_id', 'client_id'], { unique: true, name: 'sessions_revision_client_unique' });
    await q.addIndex('sessions_revision', ['utilisateur_id', 'termine_le']);
    await q.addIndex('sessions_revision', ['termine_le']);
    await q.addColumn('utilisateurs', 'classement_visible', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true });
  },
  async down(q) {
    await q.removeColumn('utilisateurs', 'classement_visible');
    await q.dropTable('sessions_revision');
    await q.sequelize.query('DROP TYPE IF EXISTS enum_sessions_revision_mode');
  },
};
