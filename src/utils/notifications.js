// Notification par mail des étudiants concernés quand un cours ou un support est publié.
const { Op } = require('sequelize');
const { Cours, UE, Utilisateur, NotificationEnvoi, Parametre } = require('../models');
const { envoyerEnLots } = require('./mailer');
const logger = require('./logger');

const CLE_ACTIVES = 'notifications_actives';

// Interrupteur général (écran d'administration). Actif par défaut.
const notificationsActives = async () => (await Parametre.findByPk(CLE_ACTIVES))?.valeur !== 'false';
const definirNotificationsActives = (actives) =>
  Parametre.upsert({ cle: CLE_ACTIVES, valeur: actives ? 'true' : 'false' });

const echapper = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const libelle = (cours) => (cours.categorie === 'support' ? 'support de révision' : 'cours');

// Construit le message pour un ensemble de contenus publiés ensemble (ex. tronc commun : une copie par UE)
const composerMessage = (contenus) => {
  const premier = contenus[0];
  const type = libelle(premier);
  const ues = [...new Set(contenus.map((c) => `${c.ue.code} · ${c.ue.intitule}`))];
  const sujet = `Nouveau ${type} : ${premier.titre}`;
  const texte = [
    `Un nouveau ${type} vient d'être publié sur Campus Edu.`,
    '',
    `Titre : ${premier.titre}`,
    `Unité d'enseignement : ${ues.join(' ; ')}`,
    '',
    "Ouvrez l'application Campus Edu pour le consulter.",
    '',
    "Vous recevez ce message car il concerne votre filière et votre niveau. Vous pouvez désactiver ces mails dans les paramètres de l'application.",
  ].join('\n');
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0a1b3d">
<p>Un nouveau ${type} vient d'être publié sur <strong>Campus Edu</strong>.</p>
<p style="background:#f4f7fd;border-radius:12px;padding:14px 16px;margin:16px 0">
<strong>${echapper(premier.titre)}</strong><br>
<span style="color:#4b5b7a">${ues.map(echapper).join('<br>')}</span></p>
<p>Ouvrez l'application Campus Edu pour le consulter.</p>
<p style="font-size:12px;color:#7a8499">Vous recevez ce message car il concerne votre filière et votre niveau. Vous pouvez désactiver ces mails dans les paramètres de l'application.</p></div>`;
  return { sujet, texte, html };
};

const journaliser = (groupe, champs) => NotificationEnvoi.create({
  cours_id: groupe[0].id,
  titre: groupe[0].titre,
  categorie: groupe[0].categorie,
  ...champs,
}).catch((err) => logger.error(`Historique de notification non enregistré : ${err.message}`));

/**
 * `coursIds` : contenus qui viennent de passer à « publie » en une seule action.
 * Ne notifie jamais deux fois un même contenu (cours.notifie_le), sauf avec { forcer: true }
 * (bouton « Renvoyer » de l'administration). Un étudiant reçoit un seul mail même si le contenu
 * est copié dans plusieurs UE. Chaque envoi est consigné dans notification_envois.
 * Ne lève jamais d'erreur : une panne de mail ne doit pas faire échouer la publication.
 */
const notifierPublication = async (coursIds, { forcer = false } = {}) => {
  try {
    const contenus = await Cours.findAll({
      where: { id: coursIds, statut: 'publie', ...(forcer ? {} : { notifieLe: null }) },
      include: [{ model: UE, as: 'ue', attributes: ['id', 'code', 'intitule', 'filiere_id', 'niveau'] }],
    });
    if (contenus.length === 0) return { envoyes: 0 };

    // Interrupteur général coupé : on ne marque rien, le contenu reste à notifier
    if (!(await notificationsActives())) {
      await journaliser([contenus[0]], { statut: 'desactive', erreur: 'Notifications désactivées dans l\'administration' });
      return { envoyes: 0, desactive: true };
    }

    // Réserve les contenus avant l'envoi : deux validations simultanées ne les envoient pas deux fois.
    const [reserves] = await Cours.update(
      { notifieLe: new Date() },
      { where: { id: contenus.map((c) => c.id), ...(forcer ? {} : { notifieLe: null }) } }
    );
    if (reserves === 0) return { envoyes: 0 };

    // Regroupe par (titre, catégorie) : les copies d'un tronc commun donnent un seul mail
    const groupes = new Map();
    for (const c of contenus) {
      if (!c.ue?.filiere_id || !c.ue?.niveau) continue;
      const cle = `${c.categorie}|${c.titre}|${c.enseignant_id}`;
      groupes.set(cle, [...(groupes.get(cle) || []), c]);
    }

    let envoyes = 0;
    for (const groupe of groupes.values()) {
      const cibles = groupe.map((c) => ({ filiere_id: c.ue.filiere_id, niveau: c.ue.niveau }));
      const etudiants = await Utilisateur.findAll({
        attributes: ['email'],
        where: {
          role: 'etudiant', statut: 'actif', notificationsEmail: true, email: { [Op.ne]: null },
          [Op.or]: cibles.map((c) => ({ filiere_id: c.filiere_id, niveau: c.niveau })),
        },
        raw: true,
      });
      const adresses = [...new Set(etudiants.map((e) => e.email.trim().toLowerCase()).filter(Boolean))];
      if (adresses.length === 0) {
        await journaliser(groupe, { statut: 'aucun_destinataire' });
        continue;
      }
      const res = await envoyerEnLots(adresses, composerMessage(groupe));
      envoyes += res.envoyes;
      await journaliser(groupe, {
        destinataires: adresses.length, envoyes: res.envoyes, echecs: res.echecs,
        statut: res.desactive ? 'desactive' : res.echecs === 0 ? 'envoye' : res.envoyes === 0 ? 'echec' : 'partiel',
        erreur: res.desactive ? 'SMTP non configuré' : res.echecs ? `${res.echecs} destinataire(s) en échec, voir les logs` : null,
      });
    }
    return { envoyes };
  } catch (err) {
    logger.error(`Notification de publication impossible : ${err.message}`);
    return { envoyes: 0, erreur: true };
  }
};

/**
 * Lance la notification sans retarder la réponse HTTP. Sur Vercel, waitUntil laisse la fonction
 * vivre jusqu'à la fin de l'envoi ; ailleurs, la promesse continue en arrière-plan.
 */
const notifierEnArrierePlan = (coursIds) => {
  const travail = notifierPublication(coursIds);
  if (process.env.NODE_ENV === 'test') return travail;
  try {
    const { waitUntil } = require('@vercel/functions');
    waitUntil(travail);
  } catch { /* hors Vercel */ }
  return travail;
};

module.exports = {
  notifierPublication, notifierEnArrierePlan, composerMessage, notificationsActives, definirNotificationsActives,
};
