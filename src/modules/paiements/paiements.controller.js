const { sequelize, Forfait, Paiement, Utilisateur } = require('../../models');
const { success, created, error, paginated } = require('../../utils/apiResponse');
const { accorderAbonnement } = require('../../utils/abonnements');
const { assurerForfaits, lireReglages } = require('../../utils/acces');
const fapshi = require('../../utils/fapshi');
const logger = require('../../utils/logger');

// FRONTEND_URL désigne l'administration : le retour de paiement va toujours à la page publique
const pageUrl = () => (process.env.PAGE_URL || 'https://campus-edu-theta.vercel.app').split(',')[0].trim().replace(/\/$/, '');
const fmt = (p) => ({ id: p.id, forfait_code: p.forfait_code, montant: p.montant, statut: p.statut, created_at: p.createdAt });

// Interroge Fapshi et applique le résultat. Idempotent : appelé par le retour de l'étudiant et par le webhook.
const reconcilier = async (paiement) => {
  if (paiement.statut !== 'en_attente' || !paiement.trans_id) return paiement;
  const r = await fapshi.statutPaiement(paiement.trans_id);
  const st = String(r.status || '').toUpperCase();
  if (st === 'SUCCESSFUL') {
    await sequelize.transaction(async (t) => {
      const p = await Paiement.findByPk(paiement.id, { transaction: t, lock: t.LOCK.UPDATE });
      if (p.statut !== 'en_attente') return;
      const forfait = await Forfait.findByPk(p.forfait_code, { transaction: t });
      const abo = await accorderAbonnement({
        utilisateurId: p.utilisateur_id, forfait, source: 'paiement', reference: p.trans_id, montant: p.montant, transaction: t,
      });
      await p.update({ statut: 'reussi', abonnement_id: abo.id }, { transaction: t });
    });
  } else if (st === 'FAILED') await paiement.update({ statut: 'echoue' });
  else if (st === 'EXPIRED') await paiement.update({ statut: 'expire' });
  return paiement.reload();
};

// POST /paiements — { forfait_code } → { paiement_id, lien }
const demarrer = async (req, res, next) => {
  try {
    if (!fapshi.configure()) return error(res, 'Le paiement en ligne n\'est pas disponible. Contactez l\'administration.', 503);
    if (req.user.role !== 'etudiant') return error(res, 'Les forfaits concernent les comptes étudiants.', 403);
    await assurerForfaits();
    const forfait = await Forfait.findOne({ where: { code: String(req.body.forfait_code || ''), actif: true } });
    if (!forfait) return error(res, 'Forfait introuvable.', 404);
    if (!(await lireReglages()).actifs) return error(res, 'Les forfaits ne sont pas encore ouverts.', 409);

    // Une tentative récente non terminée est reprise au lieu d'en créer une seconde
    const recent = await Paiement.findOne({
      where: { utilisateur_id: req.user.id, forfait_code: forfait.code, statut: 'en_attente' }, order: [['id', 'DESC']],
    });
    if (recent && recent.lien && Date.now() - new Date(recent.createdAt).getTime() < 10 * 60 * 1000) {
      return success(res, { paiement_id: recent.id, lien: recent.lien }, 'Paiement en cours.');
    }

    const paiement = await Paiement.create({ utilisateur_id: req.user.id, forfait_code: forfait.code, montant: forfait.prix });
    const user = await Utilisateur.findByPk(req.user.id, { attributes: ['id', 'email'] });
    try {
      const r = await fapshi.initierPaiement({
        amount: forfait.prix, email: user.email || undefined, userId: user.id, externalId: `CE-${paiement.id}`,
        redirectUrl: `${pageUrl()}/compte?paiement=${paiement.id}`, message: `Campus Edu : ${forfait.nom}`,
      });
      if (!r.link || !r.transId) throw new fapshi.FapshiError('Réponse de Fapshi incomplète.', 502);
      await paiement.update({ trans_id: r.transId, lien: r.link });
      return created(res, { paiement_id: paiement.id, lien: r.link }, 'Paiement créé.');
    } catch (err) {
      await paiement.update({ statut: 'echoue' });
      throw err;
    }
  } catch (err) {
    if (err instanceof fapshi.FapshiError) { logger.error(`Fapshi : ${err.message}`); return error(res, err.message, err.status); }
    next(err);
  }
};

// GET /paiements/:id — état d'un paiement de l'utilisateur, vérifié auprès de Fapshi s'il est en attente
const etat = async (req, res, next) => {
  try {
    const p = await Paiement.findOne({ where: { id: req.params.id, utilisateur_id: req.user.id } });
    if (!p) return error(res, 'Paiement introuvable.', 404);
    try { await reconcilier(p); } catch (err) { logger.error(`Vérification Fapshi : ${err.message}`); }
    return success(res, fmt(p));
  } catch (err) { next(err); }
};

// POST /paiements/webhook — notification Fapshi. Le corps n'est jamais cru : l'état est relu chez Fapshi.
const webhook = async (req, res) => {
  try {
    const transId = String(req.body?.transId || '');
    const p = transId && await Paiement.findOne({ where: { trans_id: transId } });
    if (p) await reconcilier(p);
  } catch (err) { logger.error(`Webhook Fapshi : ${err.message}`); }
  return res.status(200).json({ success: true });
};

// GET /paiements/admin?statut=&page=&limit= — paiements en ligne (admin)
const lister = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const where = {};
    if (['en_attente', 'reussi', 'echoue', 'expire'].includes(req.query.statut)) where.statut = req.query.statut;
    const { rows, count } = await Paiement.findAndCountAll({
      where, order: [['id', 'DESC']], limit, offset: (page - 1) * limit,
      include: [{ model: Utilisateur, as: 'utilisateur', attributes: ['id', 'matricule', 'nom', 'prenom'] }],
    });
    return paginated(res, rows.map((p) => ({
      ...fmt(p), trans_id: p.trans_id,
      utilisateur: p.utilisateur && { matricule: p.utilisateur.matricule, nom: p.utilisateur.nom, prenom: p.utilisateur.prenom },
    })), count, page, limit);
  } catch (err) { next(err); }
};

// POST /paiements/:id/verifier — relit l'état chez Fapshi et active le forfait si le paiement est réussi (admin)
const verifier = async (req, res, next) => {
  try {
    const p = await Paiement.findByPk(req.params.id);
    if (!p) return error(res, 'Paiement introuvable.', 404);
    if (!p.trans_id) return error(res, 'Ce paiement n\'a pas de transaction Fapshi.', 409);
    await reconcilier(p);
    const msg = { reussi: 'Paiement confirmé, forfait activé.', echoue: 'Le paiement a échoué chez Fapshi.', expire: 'Le paiement a expiré chez Fapshi.', en_attente: 'Fapshi indique que le paiement n\'est pas encore terminé.' }[p.statut];
    return success(res, fmt(p), msg);
  } catch (err) {
    if (err instanceof fapshi.FapshiError) return error(res, err.message, err.status);
    next(err);
  }
};

module.exports = { demarrer, etat, webhook, lister, verifier };
