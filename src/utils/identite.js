// Contrôles d'inscription : noms fantaisistes et adresses mail qui ne peuvent pas recevoir de courrier.
const dns = require('dns').promises;

const sansAccent = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const MOTS_FACTICES = new Set([
  'test', 'teste', 'tester', 'testeur', 'testing', 'tests', 'essai', 'essais', 'exemple', 'example', 'sample', 'demo', 'fake', 'faux',
  'nom', 'prenom', 'user', 'utilisateur', 'etudiant', 'student', 'admin', 'anonyme', 'inconnu', 'unknown',
  'azerty', 'qwerty', 'asdf', 'abc', 'abcd', 'toto', 'titi', 'tata', 'xxx', 'aaa', 'zzz', 'bla', 'blabla', 'lorem', 'ipsum',
]);

// Renvoie un message d'erreur si le nom ou le prénom a l'air fantaisiste, sinon null
const nomFactice = (valeur, libelle = 'nom') => {
  const brut = sansAccent(valeur).trim();
  const mots = brut.split(/[\s'’-]+/).filter(Boolean);
  const invalide = /\d/.test(brut)
    || mots.length === 0
    || mots.some((m) => MOTS_FACTICES.has(m))
    || /^(.)\1+$/.test(brut.replace(/\s/g, ''))      // « aaaa »
    || (brut.replace(/\s/g, '').length >= 4 && !/[aeiouy]/.test(brut)); // « qsdfgh »
  return invalide ? `Saisissez votre vrai ${libelle}.` : null;
};

// Domaines jetables ou réservés aux exemples
const DOMAINES_REFUSES = new Set([
  'example.com', 'example.org', 'example.net', 'test.com', 'test.fr', 'tests.com', 'exemple.com', 'exemple.fr', 'domain.com', 'email.com', 'mail.com.test',
  'mailinator.com', 'yopmail.com', 'yopmail.fr', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com', 'tempmail.com',
  'temp-mail.org', 'trashmail.com', 'throwawaymail.com', 'getnada.com', 'maildrop.cc', 'dispostable.com', 'fakeinbox.com', 'mohmal.com', 'emailondeck.com',
]);
const LOCAUX_FACTICES = /^(test|teste|tester|testeur|essai|fake|faux|demo|exemple|example|abc|abcd|azerty|qwerty|toto|aaa+|xxx+|user|nom)\d*$/;

const adresseFactice = (email) => {
  const [local, domaine] = sansAccent(email).split('@');
  if (!local || !domaine) return true;
  return LOCAUX_FACTICES.test(local) || DOMAINES_REFUSES.has(domaine) || domaine.endsWith('.test') || domaine.endsWith('.invalid') || domaine.endsWith('.example');
};

// Vrai si le domaine peut recevoir du courrier (enregistrement MX, à défaut A).
// Une panne DNS temporaire n'empêche pas l'inscription : seul « le domaine n'existe pas » refuse.
const domaineAccepteLeCourrier = async (domaine) => {
  const inexistant = (e) => ['ENOTFOUND', 'ENODATA', 'NXDOMAIN'].includes(e?.code);
  try {
    const mx = await dns.resolveMx(domaine);
    if (mx.some((m) => m.exchange && m.exchange !== '.')) return true;
    return false; // « null MX » : le domaine déclare ne pas recevoir de courrier
  } catch (e) {
    if (!inexistant(e)) return true;
  }
  try {
    await dns.resolve4(domaine);
    return true;
  } catch (e) {
    return !inexistant(e);
  }
};

const verificationDnsActive = () => (process.env.VERIFIER_MAIL_DNS ?? (process.env.NODE_ENV === 'test' ? 'false' : 'true')) !== 'false';

// Message d'erreur ou null
const erreurAdresse = async (email) => {
  if (adresseFactice(email)) return 'Utilisez votre vraie adresse e-mail.';
  if (verificationDnsActive() && !(await module.exports.domaineAccepteLeCourrier(email.split('@')[1]))) {
    return 'Cette adresse e-mail ne peut pas recevoir de messages. Vérifiez son écriture.';
  }
  return null;
};

module.exports = { nomFactice, adresseFactice, domaineAccepteLeCourrier, erreurAdresse };
