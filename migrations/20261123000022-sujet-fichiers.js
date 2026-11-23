'use strict';
// Plusieurs fichiers (sujets et corrigés) par sujet d'examen.
module.exports = {
  async up(q, Sequelize) {
    const { DataTypes } = Sequelize;
    await q.createTable('sujet_fichiers', {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      sujet_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'sujets', key: 'id' }, onDelete: 'CASCADE' },
      role: { type: DataTypes.ENUM('sujet', 'corrige'), allowNull: false, defaultValue: 'sujet' },
      chemin_fichier: { type: DataTypes.STRING(500), allowNull: false },
      nom_origine: { type: DataTypes.STRING(255) },
      taille_octets: { type: DataTypes.BIGINT },
      mime: { type: DataTypes.STRING(100) },
      sha256: { type: DataTypes.CHAR(64) },
      ordre: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });
    await q.addIndex('sujet_fichiers', ['sujet_id', 'role', 'ordre'], { name: 'sujet_fichiers_sujet_idx' });
    await q.addIndex('sujet_fichiers', ['sha256'], { name: 'sujet_fichiers_sha256_unique', unique: true });
    // Reprise des fichiers existants
    await q.sequelize.query(`
      INSERT INTO sujet_fichiers (sujet_id, role, chemin_fichier, nom_origine, taille_octets, mime, sha256, ordre)
      SELECT id, 'sujet', chemin_fichier, nom_origine, taille_octets, mime, sha256, 0 FROM sujets WHERE chemin_fichier IS NOT NULL`);
    await q.sequelize.query(`
      INSERT INTO sujet_fichiers (sujet_id, role, chemin_fichier, sha256, ordre)
      SELECT id, 'corrige', chemin_corrige, corrige_sha256, 0 FROM sujets WHERE avec_corrige = true AND chemin_corrige IS NOT NULL`);
  },
  async down(q) {
    await q.dropTable('sujet_fichiers');
    await q.sequelize.query('DROP TYPE IF EXISTS "enum_sujet_fichiers_role"');
  },
};
