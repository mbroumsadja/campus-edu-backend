const { Op } = require('sequelize');
const { Utilisateur, Cours, NotificationEnvoi } = require('../../models');
const { success, error, paginated } = require('../../utils/apiResponse');
const mailer = require('../../utils/mailer');
const {
  notificationsActives, definirNotificationsActives, notifierPublication,
} = require('../../utils/notifications');

// GET /notifications/etat — configuration SMTP, interrupteur général, abonnés, résultats récents
const etat = async (_req, res, next) => {
  try {
    const etudiants = { role: 'etudiant', statut: 'actif' };
    const [abonnes, desabonnes, sansEmail, recents] = await Promise.all([
      Utilisateur.count({ where: { ...etudiants, notificationsEmail: true, email: { [Op.ne]: null } } }),
      Utilisateur.count({ where: { ...etudiants, notificationsEmail: false, email: { [Op.ne]: null } } }),
      Utilisateur.count({ where: { ...etudiants, email: null } }),
      NotificationEnvoi.findAll({ order: [['created_at', 'DESC']], limit: 50, attributes: ['statut', 'envoyes', 'echecs'] }),
    ]);
    return success(res, {
      smtp: mailer.configuration(),
      actives: await notificationsActives(),
      abonnes: { abonnes, desabonnes, sansEmail },
      recents: {
        envois: recents.length,
        mailsEnvoyes: recents.reduce((a, r) => a + r.envoyes, 0),
        echecs: recents.reduce((a, r) => a + r.echecs, 0),
      },
    });
  } catch (err) { next(err); }
};

// PATCH /notifications/reglage — { actives: boolean }
const reglage = async (req, res, next) => {
  try {
    if (typeof req.body.actives !== 'boolean') return error(res, 'actives doit être true ou false.', 400);
    await definirNotificationsActives(req.body.actives);
    return success(res, { actives: req.body.actives },
      req.body.actives ? 'Notifications par mail activées.' : 'Notifications par mail suspendues.');
  } catch (err) { next(err); }
};

// GET /notifications/historique?page=&limit=
const historique = async (req, res, next) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const { rows, count } = await NotificationEnvoi.findAndCountAll({
      order: [['created_at', 'DESC'], ['id', 'DESC']], limit, offset: (page - 1) * limit,
    });
    return paginated(res, rows, count, page, limit);
  } catch (err) { next(err); }
};

// POST /notifications/test — { email } : un mail de test pour vérifier la configuration SMTP
const test = async (req, res, next) => {
  try {
    const email = String(req.body.email ?? '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return error(res, 'Adresse e-mail invalide.', 400);
    if (!mailer.actif()) return error(res, 'SMTP non configuré : renseignez SMTP_HOST et MAIL_FROM dans Vercel.', 409);
    const r = await mailer.envoyerEnLots([email], {
      sujet: 'Test des notifications Campus Edu',
      texte: 'Ce message confirme que l\'envoi de mails fonctionne.',
      html: '<p>Ce message confirme que l\'envoi de mails <strong>Campus Edu</strong> fonctionne.</p>',
    });
    if (r.echecs > 0) return error(res, 'Le serveur SMTP a refusé l\'envoi. Voir les logs du backend.', 502);
    return success(res, { envoye: true }, `Mail de test envoyé à ${email}.`);
  } catch (err) { next(err); }
};

// POST /notifications/renvoyer/:coursId — renvoie le mail d'un contenu publié
const renvoyer = async (req, res, next) => {
  try {
    const cours = await Cours.findByPk(req.params.coursId, { attributes: ['id', 'statut'] });
    if (!cours) return error(res, 'Cours introuvable.', 404);
    if (cours.statut !== 'publie') return error(res, 'Seul un contenu publié peut être notifié.', 409);
    const r = await notifierPublication([cours.id], { forcer: true });
    if (r.desactive) return error(res, 'Les notifications sont suspendues.', 409);
    return success(res, { envoyes: r.envoyes }, `${r.envoyes} mail(s) envoyé(s).`);
  } catch (err) { next(err); }
};

module.exports = { etat, reglage, historique, test, renvoyer };
