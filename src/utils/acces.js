// Forfaits annuels : qui peut télécharger quoi.
// Tant que les forfaits ne sont pas activés (réglage admin), tout reste gratuit.
// Une fois activés, le contenu publié avant l'activation reste gratuit jusqu'à « libre_jusqu_au ».
const { Op } = require('sequelize');
const { Forfait, Abonnement, Parametre } = require('../models');

const DEFAUTS = [
  { code: 'cours', nom: 'Accès aux cours', description: 'Tous les cours de votre parcours pendant un an.', prix: 500 },
  { code: 'sujets', nom: "Accès aux sujets d'examen", description: "Sujets d'examen et corrigés pendant un an.", prix: 1000 },
  { code: 'supports', nom: 'Accès aux supports de révision', description: 'Supports de révision pendant un an.', prix: 2000 },
];

const CLES = {
  actifs: 'forfaits_actifs',
  active_le: 'forfaits_active_le',
  libre_jusqu_au: 'forfaits_libre_jusqu_au',
  instructions: 'forfaits_instructions_paiement',
  contact: 'forfaits_contact_whatsapp',
};
const LIBRE_PAR_DEFAUT = '2027-09-30';
const INSTRUCTIONS_PAR_DEFAUT = "Payez par Orange Money ou MTN MoMo, puis envoyez votre matricule et la référence du paiement à l'administration. Votre forfait est activé après vérification.";

// Crée les forfaits par défaut si la table est vide (base sans le seed de la migration)
const assurerForfaits = async () => {
  if ((await Forfait.count()) > 0) return;
  await Forfait.bulkCreate(DEFAUTS.map((f) => ({ ...f, duree_jours: 365, actif: true })), { ignoreDuplicates: true });
};

const lireReglages = async () => {
  const lignes = await Parametre.findAll({ where: { cle: Object.values(CLES) } });
  const v = Object.fromEntries(lignes.map((l) => [l.cle, l.valeur]));
  return {
    actifs: v[CLES.actifs] === 'true',
    active_le: v[CLES.active_le] || null,
    libre_jusqu_au: v[CLES.libre_jusqu_au] || LIBRE_PAR_DEFAUT,
    instructions_paiement: v[CLES.instructions] || INSTRUCTIONS_PAR_DEFAUT,
    contact_whatsapp: v[CLES.contact] || null,
  };
};

const ecrireReglages = async ({ actifs, active_le, libre_jusqu_au, instructions_paiement, contact_whatsapp }) => {
  const actuels = await lireReglages();
  const ecritures = [];
  const poser = (cle, valeur) => ecritures.push(Parametre.upsert({ cle, valeur: String(valeur) }));
  if (typeof actifs === 'boolean') {
    poser(CLES.actifs, actifs);
    // Première activation : tout ce qui existe à cet instant reste gratuit jusqu'à libre_jusqu_au
    if (actifs && !actuels.active_le && !active_le) poser(CLES.active_le, new Date().toISOString());
  }
  if (active_le) poser(CLES.active_le, new Date(active_le).toISOString());
  if (libre_jusqu_au) poser(CLES.libre_jusqu_au, libre_jusqu_au);
  if (typeof instructions_paiement === 'string') poser(CLES.instructions, instructions_paiement.trim() || INSTRUCTIONS_PAR_DEFAUT);
  if (typeof contact_whatsapp === 'string') poser(CLES.contact, contact_whatsapp.replace(/[^\d]/g, ''));
  await Promise.all(ecritures);
  return lireReglages();
};

// Forfait demandé par un contenu
const forfaitPour = ({ type, categorie }) => {
  if (type === 'sujet') return 'sujets';
  return categorie === 'support' ? 'supports' : 'cours';
};

const exempte = (user) => Boolean(user && user.role !== 'etudiant');

// Compte étudiant limité aux supports de révision : ni cours ni sujets d'examen
const MESSAGE_ACCES_LIMITE = "Votre accès est limité aux supports de révision. Contactez l'administration.";
const accesLimite = (user) => Boolean(user && user.role === 'etudiant' && user.accesRevisionSeule);

// Codes de forfait actuellement valides pour un utilisateur
const forfaitsActifsDe = async (user) => {
  if (!user) return new Set();
  const lignes = await Abonnement.findAll({
    where: { utilisateur_id: user.id, statut: 'actif', debut: { [Op.lte]: new Date() }, fin: { [Op.gte]: new Date() } },
    attributes: ['forfait_code'],
  });
  return new Set(lignes.map((l) => l.forfait_code));
};

// Contexte calculé une fois par requête (réglages + forfaits de l'utilisateur)
const contexteAcces = async (user) => {
  const [reglages, possedes] = await Promise.all([lireReglages(), forfaitsActifsDe(user)]);
  return { reglages, possedes, user };
};

// 'libre' (gratuit ou dispensé) | 'autorise' (abonné) | 'forfait_requis'
const evaluer = (ctx, { code, creeLe }) => {
  const { reglages, possedes, user } = ctx;
  if (!reglages.actifs || exempte(user)) return 'libre';
  const maintenant = Date.now();
  const activeLe = reglages.active_le ? new Date(reglages.active_le).getTime() : null;
  const libreJusqua = new Date(`${reglages.libre_jusqu_au}T23:59:59`).getTime();
  const ancien = activeLe && creeLe && new Date(creeLe).getTime() <= activeLe;
  if (ancien && maintenant <= libreJusqua) return 'libre';
  return possedes.has(code) ? 'autorise' : 'forfait_requis';
};

// Réponse 401/402 à renvoyer quand l'accès est refusé, sinon null
const refuserSansForfait = async (user, { type, categorie, creeLe }) => {
  const code = forfaitPour({ type, categorie });
  if (accesLimite(user) && code !== 'supports') return { status: 403, code: 'ACCES_LIMITE', message: MESSAGE_ACCES_LIMITE };
  const ctx = await contexteAcces(user);
  if (evaluer(ctx, { code, creeLe }) !== 'forfait_requis') return null;
  await assurerForfaits();
  const forfait = await Forfait.findByPk(code);
  const info = forfait && {
    code: forfait.code, nom: forfait.nom, prix: forfait.prix, duree_jours: forfait.duree_jours,
    instructions_paiement: ctx.reglages.instructions_paiement,
  };
  if (!user) return { status: 401, code: 'CONNEXION_REQUISE', message: 'Connectez-vous pour accéder à ce document.', forfait: info };
  return { status: 402, code: 'FORFAIT_REQUIS', message: `Ce document demande le forfait « ${forfait ? forfait.nom : code} ».`, forfait: info };
};

const repondreRefus = (res, refus) => res.status(refus.status).json({
  success: false, message: refus.message, code: refus.code, data: { forfait: refus.forfait },
});

module.exports = {
  assurerForfaits, lireReglages, ecrireReglages, forfaitPour, contexteAcces, evaluer, refuserSansForfait, repondreRefus, exempte, forfaitsActifsDe,
  accesLimite, MESSAGE_ACCES_LIMITE,
};
