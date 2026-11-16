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
      incident: { destinataires: await Utilisateur.count({ where: ACTIFS_AVEC_MAIL }) },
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

const echapper = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ACTIFS_AVEC_MAIL = { statut: 'actif', email: { [Op.ne]: null } };

// POST /notifications/incident — { sujet?, message } : prévient tous les comptes actifs d'un problème du système.
// Ignore la préférence « mails de publication » : c'est un avis de service.
const incident = async (req, res, next) => {
  try {
    const message = String(req.body.message ?? '').trim();
    const sujet = String(req.body.sujet ?? '').trim().slice(0, 120) || 'Incident sur Campus Edu';
    if (message.length < 10 || message.length > 2000) return error(res, 'Le message doit contenir entre 10 et 2000 caractères.', 400);
    if (!mailer.actif()) return error(res, 'SMTP non configuré : renseignez SMTP_HOST et MAIL_FROM dans Vercel.', 409);

    const recent = await NotificationEnvoi.findOne({
      where: { categorie: 'incident', created_at: { [Op.gt]: new Date(Date.now() - 5 * 60 * 1000) } },
    });
    if (recent) return error(res, 'Un avis vient d\'être envoyé. Patientez 5 minutes avant d\'en envoyer un autre.', 429);

    const utilisateurs = await Utilisateur.findAll({ where: ACTIFS_AVEC_MAIL, attributes: ['email'] });
    const adresses = [...new Set(utilisateurs.map((u) => u.email.trim().toLowerCase()))];
    if (adresses.length === 0) return error(res, 'Aucun destinataire.', 409);

    const paragraphes = message.split(/\n{2,}/).map((p) => `<p>${echapper(p).replace(/\n/g, '<br>')}</p>`).join('');
    const r = await mailer.envoyerEnLots(adresses, {
      sujet,
      texte: `${message}\n\nNous nous excusons pour la gêne occasionnée.\nL'équipe Campus Edu`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0a1b3d"><h2 style="font-size:18px">${echapper(sujet)}</h2>${paragraphes}<p>Nous nous excusons pour la gêne occasionnée.<br>L'équipe Campus Edu</p></div>`,
    });
    await NotificationEnvoi.create({
      titre: sujet, categorie: 'incident', destinataires: adresses.length, envoyes: r.envoyes, echecs: r.echecs,
      statut: r.echecs === 0 ? 'envoye' : r.envoyes === 0 ? 'echec' : 'partiel',
    });
    if (r.envoyes === 0) return error(res, 'Le serveur SMTP a refusé l\'envoi. Voir les logs du backend.', 502);
    return success(res, { destinataires: adresses.length, envoyes: r.envoyes, echecs: r.echecs }, `Avis envoyé à ${r.envoyes} personne(s).`);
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

module.exports = { etat, reglage, historique, incident, renvoyer };
