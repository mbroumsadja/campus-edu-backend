// Confirmation d'inscription par code à 6 chiffres envoyé par mail.
// Le compte n'existe pas avant la confirmation : on garde l'inscription en attente (mot de passe déjà haché,
// code haché), valable 15 minutes, 5 essais, un renvoi par minute et 5 envois au plus.
const crypto = require('crypto');
const { Op } = require('sequelize');
const { InscriptionEnAttente } = require('../models');
const mailer = require('./mailer');

const EXPIRATION_S = 15 * 60;
const DELAI_RENVOI_S = 60;
const MAX_TENTATIVES = 5;
const MAX_ENVOIS = 5;

const verificationActive = () => mailer.actif() && process.env.INSCRIPTION_CODE !== 'false';

const generer = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const hacher = (code, email) => crypto
  .createHmac('sha256', process.env.JWT_SECRET || 'campus-edu')
  .update(`${email}:${code}`).digest('hex');

// Page publique (jamais l'administration, voir PAGE_URL)
const pageUrl = () => (process.env.PAGE_URL || 'https://campus-edu-theta.vercel.app').split(',')[0].trim().replace(/\/$/, '');

const envoyerCode = (email, prenom, code) => {
  const lien = `${pageUrl()}/verification?email=${encodeURIComponent(email)}&code=${code}`;
  return mailer.envoyerUn(email, {
  sujet: `Votre code Campus Edu : ${code}`,
  texte: `Bonjour ${prenom},\n\nVotre code de confirmation est ${code}. Il est valable 15 minutes.\n\nPour revenir directement à la confirmation : ${lien}\n\nSi vous n'avez pas demandé ce code, ignorez ce message.\nL'équipe Campus Edu`,
  html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0a1b3d"><p>Bonjour ${String(prenom).replace(/[<>&"']/g, '')},</p><p>Votre code de confirmation Campus Edu :</p><p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:16px 0">${code}</p><p><a href="${lien}" style="display:inline-block;background:#1456d6;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600">Confirmer mon inscription</a></p><p>Il est valable 15 minutes. Si vous n'avez pas demandé ce code, ignorez ce message.</p></div>`,
  });
};

// Crée (ou remplace) l'inscription en attente de cette adresse et envoie le code. false si le mail n'est pas parti.
const demarrerVerification = async ({ email, matricule, nom, prenom, filiere_id, niveau, passwordHash }) => {
  purger().catch(() => {});
  const code = generer();
  const maintenant = new Date();
  const champs = {
    email, matricule, nom, prenom, filiere_id, niveau, password_hash: passwordHash,
    code_hash: hacher(code, email), expire_le: new Date(maintenant.getTime() + EXPIRATION_S * 1000),
    tentatives: 0, envois: 1, dernier_envoi: maintenant,
  };
  const existant = await InscriptionEnAttente.findOne({ where: { email } });
  // Réinscription pendant l'attente : on garde le compteur d'envois pour que le plafond reste valable
  if (existant) {
    if (existant.envois >= MAX_ENVOIS && Date.now() - new Date(existant.dernier_envoi).getTime() < 3600 * 1000) return false;
    champs.envois = existant.envois >= MAX_ENVOIS ? 1 : existant.envois + 1;
    await existant.update(champs);
  } else {
    await InscriptionEnAttente.create(champs);
  }
  const ok = await envoyerCode(email, prenom, code);
  if (!ok) await InscriptionEnAttente.destroy({ where: { email } });
  return ok;
};

// { en_attente } si le code est bon, sinon { erreur, status }
const controler = async (email, code) => {
  const p = await InscriptionEnAttente.findOne({ where: { email } });
  if (!p) return { erreur: 'Aucune inscription en attente pour cette adresse. Recommencez l\'inscription.', status: 404 };
  if (new Date(p.expire_le) < new Date()) {
    await p.destroy();
    return { erreur: 'Ce code a expiré. Recommencez l\'inscription.', status: 410 };
  }
  if (p.tentatives >= MAX_TENTATIVES) {
    await p.destroy();
    return { erreur: 'Trop d\'essais. Recommencez l\'inscription.', status: 429 };
  }
  const attendu = Buffer.from(p.code_hash, 'hex');
  const recu = Buffer.from(hacher(code, email), 'hex');
  if (attendu.length !== recu.length || !crypto.timingSafeEqual(attendu, recu)) {
    await p.update({ tentatives: p.tentatives + 1 });
    const restants = MAX_TENTATIVES - p.tentatives;
    return { erreur: restants > 0 ? `Code incorrect. ${restants} essai(s) restant(s).` : 'Code incorrect. Recommencez l\'inscription.', status: 400 };
  }
  return { en_attente: p };
};

const renvoyer = async (email) => {
  const p = await InscriptionEnAttente.findOne({ where: { email } });
  if (!p) return { erreur: 'Aucune inscription en attente pour cette adresse. Recommencez l\'inscription.', status: 404 };
  const ecoule = (Date.now() - new Date(p.dernier_envoi).getTime()) / 1000;
  if (ecoule < DELAI_RENVOI_S) return { erreur: `Patientez ${Math.ceil(DELAI_RENVOI_S - ecoule)} secondes avant de redemander un code.`, status: 429 };
  if (p.envois >= MAX_ENVOIS) return { erreur: 'Trop de codes demandés. Recommencez l\'inscription plus tard.', status: 429 };
  const code = generer();
  await p.update({
    code_hash: hacher(code, email), expire_le: new Date(Date.now() + EXPIRATION_S * 1000),
    tentatives: 0, envois: p.envois + 1, dernier_envoi: new Date(),
  });
  if (!(await envoyerCode(email, p.prenom, code))) return { erreur: 'Le code n\'a pas pu être envoyé. Réessayez.', status: 502 };
  return {};
};

// Nettoyage des inscriptions abandonnées
const purger = () => InscriptionEnAttente.destroy({ where: { expire_le: { [Op.lt]: new Date(Date.now() - 24 * 3600 * 1000) } } });

module.exports = { verificationActive, demarrerVerification, controler, renvoyer, purger, EXPIRATION_S, DELAI_RENVOI_S };
