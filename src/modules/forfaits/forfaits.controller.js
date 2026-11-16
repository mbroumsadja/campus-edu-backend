const { Op } = require('sequelize');
const { Forfait, Abonnement, Utilisateur } = require('../../models');
const { success, created, error, paginated } = require('../../utils/apiResponse');
const { assurerForfaits, lireReglages, ecrireReglages, forfaitsActifsDe } = require('../../utils/acces');

const JOUR = 24 * 3600 * 1000;
const fmtForfait = (f) => ({ code: f.code, nom: f.nom, description: f.description, prix: f.prix, duree_jours: f.duree_jours, actif: f.actif });
const fmtAbo = (a) => ({
  id: a.id, forfait_code: a.forfait_code, debut: a.debut, fin: a.fin, statut: a.statut,
  source: a.source, reference: a.reference, montant: a.montant, created_at: a.createdAt,
  utilisateur: a.utilisateur ? { id: a.utilisateur.id, matricule: a.utilisateur.matricule, nom: a.utilisateur.nom, prenom: a.utilisateur.prenom } : undefined,
});

// GET /forfaits — public : tarifs, état des forfaits et, si connecté, les forfaits de l'utilisateur
const lister = async (req, res, next) => {
  try {
    await assurerForfaits();
    const [forfaits, reglages, possedes] = await Promise.all([
      Forfait.findAll({ where: { actif: true }, order: [['prix', 'ASC']] }),
      lireReglages(),
      forfaitsActifsDe(req.user),
    ]);
    return success(res, {
      actifs: reglages.actifs,
      libre_jusqu_au: reglages.libre_jusqu_au,
      instructions_paiement: reglages.instructions_paiement,
      forfaits: forfaits.map((f) => ({ ...fmtForfait(f), possede: possedes.has(f.code) })),
    });
  } catch (err) { next(err); }
};

// GET /forfaits/moi — abonnements de l'utilisateur connecté
const moi = async (req, res, next) => {
  try {
    const lignes = await Abonnement.findAll({
      where: { utilisateur_id: req.user.id, statut: 'actif', fin: { [Op.gte]: new Date() } },
      order: [['fin', 'DESC']],
    });
    return success(res, lignes.map(fmtAbo));
  } catch (err) { next(err); }
};

// GET /forfaits/admin — réglages, forfaits (même inactifs) et chiffres
const etat = async (_req, res, next) => {
  try {
    await assurerForfaits();
    const maintenant = new Date();
    const [forfaits, reglages, actifs, expires] = await Promise.all([
      Forfait.findAll({ order: [['prix', 'ASC']] }),
      lireReglages(),
      Abonnement.findAll({ where: { statut: 'actif', fin: { [Op.gte]: maintenant } }, attributes: ['forfait_code', 'montant'] }),
      Abonnement.count({ where: { [Op.or]: [{ statut: 'annule' }, { fin: { [Op.lt]: maintenant } }] } }),
    ]);
    const parForfait = {};
    let recettes = 0;
    actifs.forEach((a) => { parForfait[a.forfait_code] = (parForfait[a.forfait_code] || 0) + 1; recettes += a.montant || 0; });
    return success(res, { reglages, forfaits: forfaits.map(fmtForfait), stats: { actifs: actifs.length, expires_ou_annules: expires, par_forfait: parForfait, recettes } });
  } catch (err) { next(err); }
};

// PATCH /forfaits/reglage
const reglage = async (req, res, next) => {
  try {
    const { actifs, libre_jusqu_au, active_le, instructions_paiement } = req.body;
    if (actifs !== undefined && typeof actifs !== 'boolean') return error(res, 'actifs doit être true ou false.', 400);
    if (libre_jusqu_au !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(libre_jusqu_au)) return error(res, 'libre_jusqu_au doit être au format AAAA-MM-JJ.', 400);
    if (active_le !== undefined && Number.isNaN(Date.parse(active_le))) return error(res, 'active_le est invalide.', 400);
    if (instructions_paiement !== undefined && (typeof instructions_paiement !== 'string' || instructions_paiement.length > 600)) {
      return error(res, 'instructions_paiement : 600 caractères maximum.', 400);
    }
    return success(res, await ecrireReglages({ actifs, libre_jusqu_au, active_le, instructions_paiement }), 'Réglage enregistré.');
  } catch (err) { next(err); }
};

// PATCH /forfaits/:code — prix, durée, nom, visibilité
const modifier = async (req, res, next) => {
  try {
    await assurerForfaits();
    const f = await Forfait.findByPk(req.params.code);
    if (!f) return error(res, 'Forfait introuvable.', 404);
    const { prix, duree_jours, nom, description, actif } = req.body;
    if (prix !== undefined) {
      if (!Number.isInteger(prix) || prix < 0 || prix > 1000000) return error(res, 'prix doit être un entier en FCFA.', 400);
      f.prix = prix;
    }
    if (duree_jours !== undefined) {
      if (!Number.isInteger(duree_jours) || duree_jours < 1 || duree_jours > 1830) return error(res, 'duree_jours doit être compris entre 1 et 1830.', 400);
      f.duree_jours = duree_jours;
    }
    if (nom !== undefined) f.nom = String(nom).slice(0, 80);
    if (description !== undefined) f.description = String(description).slice(0, 400);
    if (actif !== undefined) {
      if (typeof actif !== 'boolean') return error(res, 'actif doit être true ou false.', 400);
      f.actif = actif;
    }
    await f.save();
    return success(res, fmtForfait(f), 'Forfait mis à jour.');
  } catch (err) { next(err); }
};

// GET /forfaits/abonnements?q=&statut=actif|expire|annule&page=&limit=
const abonnements = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const where = {};
    const maintenant = new Date();
    if (req.query.statut === 'actif') { where.statut = 'actif'; where.fin = { [Op.gte]: maintenant }; }
    if (req.query.statut === 'expire') { where.statut = 'actif'; where.fin = { [Op.lt]: maintenant }; }
    if (req.query.statut === 'annule') where.statut = 'annule';
    if (req.query.forfait) where.forfait_code = String(req.query.forfait);
    const q = String(req.query.q || '').trim();
    const include = [{ model: Utilisateur, as: 'utilisateur', attributes: ['id', 'matricule', 'nom', 'prenom'],
      ...(q ? { where: { [Op.or]: [{ matricule: { [Op.iLike]: `%${q}%` } }, { nom: { [Op.iLike]: `%${q}%` } }, { prenom: { [Op.iLike]: `%${q}%` } }] } } : {}) }];
    const { rows, count } = await Abonnement.findAndCountAll({ where, include, order: [['id', 'DESC']], limit, offset: (page - 1) * limit });
    return paginated(res, rows.map(fmtAbo), count, page, limit);
  } catch (err) { next(err); }
};

// POST /forfaits/abonnements — activation manuelle après vérification du paiement
// { matricule, forfait_code, reference?, montant?, duree_jours? }
const accorder = async (req, res, next) => {
  try {
    await assurerForfaits();
    const { matricule, forfait_code, reference, montant, duree_jours } = req.body;
    if (!matricule || !forfait_code) return error(res, 'matricule et forfait_code sont requis.', 400);
    const [user, forfait] = await Promise.all([
      Utilisateur.findOne({ where: { matricule: String(matricule).trim() }, attributes: ['id', 'matricule', 'nom', 'prenom', 'role'] }),
      Forfait.findByPk(forfait_code),
    ]);
    if (!user) return error(res, 'Aucun utilisateur avec ce matricule.', 404);
    if (!forfait) return error(res, 'Forfait introuvable.', 404);
    const jours = duree_jours === undefined ? forfait.duree_jours : duree_jours;
    if (!Number.isInteger(jours) || jours < 1 || jours > 1830) return error(res, 'duree_jours doit être compris entre 1 et 1830.', 400);
    if (montant !== undefined && (!Number.isInteger(montant) || montant < 0)) return error(res, 'montant doit être un entier en FCFA.', 400);

    // Renouvellement : la période s'ajoute à la fin de l'abonnement encore en cours
    const encours = await Abonnement.findOne({
      where: { utilisateur_id: user.id, forfait_code, statut: 'actif', fin: { [Op.gte]: new Date() } }, order: [['fin', 'DESC']],
    });
    const debut = encours ? encours.fin : new Date();
    const abo = await Abonnement.create({
      utilisateur_id: user.id, forfait_code, debut: encours ? encours.debut : debut,
      fin: new Date(debut.getTime() + jours * JOUR), source: 'manuel',
      reference: reference ? String(reference).slice(0, 100) : null,
      montant: montant === undefined ? forfait.prix : montant, accorde_par: req.user.id,
    });
    abo.utilisateur = user;
    return created(res, fmtAbo(abo), 'Forfait activé.');
  } catch (err) { next(err); }
};

// PATCH /forfaits/abonnements/:id/annuler
const annuler = async (req, res, next) => {
  try {
    const abo = await Abonnement.findByPk(req.params.id);
    if (!abo) return error(res, 'Abonnement introuvable.', 404);
    abo.statut = 'annule';
    await abo.save();
    return success(res, fmtAbo(abo), 'Abonnement annulé.');
  } catch (err) { next(err); }
};

module.exports = { lister, moi, etat, reglage, modifier, abonnements, accorder, annuler };
