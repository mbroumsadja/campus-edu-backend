// Création ou renouvellement d'un abonnement (activation manuelle et paiement en ligne).
const { Op } = require('sequelize');
const { Abonnement } = require('../models');

const JOUR = 24 * 3600 * 1000;

// Un renouvellement s'ajoute à la fin de l'abonnement encore en cours.
const accorderAbonnement = async ({ utilisateurId, forfait, jours, source, reference, montant, accordePar, transaction }) => {
  const duree = jours ?? forfait.duree_jours;
  const encours = await Abonnement.findOne({
    where: { utilisateur_id: utilisateurId, forfait_code: forfait.code, statut: 'actif', fin: { [Op.gte]: new Date() } },
    order: [['fin', 'DESC']], transaction,
  });
  const depart = encours ? encours.fin : new Date();
  return Abonnement.create({
    utilisateur_id: utilisateurId, forfait_code: forfait.code, debut: encours ? encours.debut : depart,
    fin: new Date(new Date(depart).getTime() + duree * JOUR), source,
    reference: reference ? String(reference).slice(0, 100) : null,
    montant: montant ?? forfait.prix, accorde_par: accordePar ?? null,
  }, { transaction });
};

module.exports = { accorderAbonnement };
