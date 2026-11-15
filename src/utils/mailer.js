// Envoi de mails par SMTP (nodemailer). Sans SMTP_HOST, l'envoi est désactivé : rien ne casse, on journalise.
//   SMTP_HOST, SMTP_PORT (587 par défaut), SMTP_SECURE ('true' pour 465), SMTP_USER, SMTP_PASS,
//   MAIL_FROM (ex. « Campus Edu <noreply@exemple.com> »)
const logger = require('./logger');

let transporter;
const actif = () => Boolean(process.env.SMTP_HOST && process.env.MAIL_FROM);

const getTransporter = () => {
  if (!transporter) {
    const nodemailer = require('nodemailer');
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      connectionTimeout: 10000,
      socketTimeout: 15000,
    });
  }
  return transporter;
};

const TAILLE_LOT = Number(process.env.MAIL_BATCH_SIZE || 40);

/**
 * Envoie le même message à une liste de destinataires, par lots en copie cachée :
 * les adresses ne sont jamais visibles entre destinataires, et un lot en échec n'arrête pas les suivants.
 * Retourne { envoyes, echecs, desactive }.
 */
const envoyerEnLots = async (destinataires, { sujet, texte, html }) => {
  if (!actif()) {
    logger.info(`Mail non envoyé (SMTP non configuré) : « ${sujet} » pour ${destinataires.length} destinataire(s)`);
    return { envoyes: 0, echecs: 0, desactive: true };
  }
  let envoyes = 0;
  let echecs = 0;
  for (let i = 0; i < destinataires.length; i += TAILLE_LOT) {
    const lot = destinataires.slice(i, i + TAILLE_LOT);
    try {
      await getTransporter().sendMail({
        from: process.env.MAIL_FROM,
        to: process.env.MAIL_FROM, // destinataire visible : l'expéditeur ; les étudiants sont en copie cachée
        bcc: lot,
        subject: sujet,
        text: texte,
        html,
      });
      envoyes += lot.length;
    } catch (err) {
      echecs += lot.length;
      logger.error(`Échec d'envoi d'un lot de ${lot.length} mails : ${err.message}`);
    }
  }
  return { envoyes, echecs, desactive: false };
};

module.exports = { envoyerEnLots, actif, TAILLE_LOT };
