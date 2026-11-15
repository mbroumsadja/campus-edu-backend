// Règles d'accès aux supports de révision (cours de catégorie « support »).
// - connexion obligatoire ;
// - un étudiant n'accède qu'aux supports de sa filière et de son niveau ;
//   enseignants et administrateurs ne sont pas restreints.
const { UE } = require('../models');

/**
 * Retourne null si l'accès est autorisé, sinon { status, message }.
 * `cours` doit contenir categorie et ue_id (ou une UE déjà chargée).
 */
const refuserAccesSupport = async (user, cours) => {
  if (cours.categorie !== 'support') return null;
  if (!user) return { status: 401, message: 'Connexion requise pour accéder à un support de révision.' };
  if (user.role !== 'etudiant') return null;

  const ue = cours.ue || await UE.findByPk(cours.ue_id, { attributes: ['id', 'filiere_id', 'niveau'] });
  if (!ue || ue.filiere_id !== user.filiere_id || ue.niveau !== user.niveau) {
    return { status: 403, message: 'Ce support n\'est pas disponible pour votre filière et votre niveau.' };
  }
  return null;
};

module.exports = { refuserAccesSupport };
