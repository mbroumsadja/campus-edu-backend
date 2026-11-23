// src/utils/sujetFichiers.js
// Fichiers d'un sujet d'examen : plusieurs sujets (épreuves) et plusieurs corrigés.
const { isTrustedFileUrl } = require('./fileUrl');

const MAX_PAR_ROLE = 10;
const SHA_RE = /^[0-9a-f]{64}$/;

// Normalise un élément reçu du client ({ url, nomOrigine, tailleFichier, sha256, mime })
const normaliserFichier = (f) => {
  if (!f || typeof f !== 'object') return null;
  const chemin = f.path || f.url;
  if (!chemin) return null;
  const sha = f.sha256 ? String(f.sha256).trim().toLowerCase() : null;
  return {
    url: f.url || null,
    cheminFichier: chemin,
    nomOrigine: f.nomOrigine || f.nomFichierOriginal || f.originalname || null,
    tailleOctets: f.tailleFichier || f.size || null,
    mime: f.mime || f.mimetype || null,
    sha256: sha && SHA_RE.test(sha) ? sha : null,
  };
};

// Lit `sujets` / `corriges` (listes) et, pour les anciens clients, `sujet` / `corrige` (un seul fichier).
// Retourne { sujets, corriges, erreur }.
const lireFichiersDuCorps = (body = {}, files = {}) => {
  const lire = (liste, unique, upload) => {
    const out = [];
    if (Array.isArray(liste)) out.push(...liste.map(normaliserFichier).filter(Boolean));
    if (!out.length && unique?.url) out.push(normaliserFichier(unique));
    if (!out.length && upload) out.push(normaliserFichier(upload));
    return out;
  };
  const sujets = lire(body.sujets, body.sujet, files.sujet?.[0]);
  const corriges = lire(body.corriges, body.corrige, files.corrige?.[0]);
  const legacy = {
    sujet: !Array.isArray(body.sujets) && Boolean(body.sujet?.url || files.sujet?.[0]),
    corrige: !Array.isArray(body.corriges) && Boolean(body.corrige?.url || files.corrige?.[0]),
  };
  let erreur = null;
  if (sujets.length > MAX_PAR_ROLE || corriges.length > MAX_PAR_ROLE) erreur = `${MAX_PAR_ROLE} fichiers au maximum par catégorie (sujets, corrigés).`;
  for (const f of [...sujets, ...corriges]) {
    if (f.url && !isTrustedFileUrl(f.url)) erreur = 'URL de fichier non autorisée.';
  }
  const shas = [...sujets, ...corriges].map((f) => f.sha256).filter(Boolean);
  if (new Set(shas).size !== shas.length) erreur = 'Le même fichier est joint plusieurs fois.';
  return { sujets, corriges, legacy, erreur };
};

// Aligne les colonnes historiques du sujet (premier fichier de chaque rôle) sur sujet_fichiers.
const synchroniserMiroir = async (sujet, { transaction } = {}) => {
  const { SujetFichier } = require('../models');
  const fichiers = await SujetFichier.findAll({ where: { sujet_id: sujet.id }, order: [['ordre', 'ASC'], ['id', 'ASC']], transaction });
  const premierSujet = fichiers.find((f) => f.role === 'sujet');
  const premierCorrige = fichiers.find((f) => f.role === 'corrige');
  await sujet.update({
    cheminFichier: premierSujet?.cheminFichier ?? sujet.cheminFichier,
    taille_octets: premierSujet?.tailleOctets ?? sujet.taille_octets,
    nom_origine: premierSujet?.nomOrigine ?? sujet.nom_origine,
    mime: premierSujet?.mime ?? sujet.mime,
    sha256: premierSujet?.sha256 ?? null,
    avecCorrige: Boolean(premierCorrige),
    cheminCorrige: premierCorrige?.cheminFichier ?? null,
    corrige_sha256: premierCorrige?.sha256 ?? null,
  }, { transaction });
};

const ajouterFichiers = async (sujet, role, fichiers, { transaction } = {}) => {
  const { SujetFichier } = require('../models');
  if (!fichiers.length) return [];
  const existants = await SujetFichier.count({ where: { sujet_id: sujet.id, role }, transaction });
  if (existants + fichiers.length > MAX_PAR_ROLE) {
    const e = new Error(`${MAX_PAR_ROLE} fichiers au maximum par catégorie (sujets, corrigés).`);
    e.status = 400;
    throw e;
  }
  return SujetFichier.bulkCreate(fichiers.map((f, i) => ({
    sujet_id: sujet.id, role, cheminFichier: f.cheminFichier, nomOrigine: f.nomOrigine,
    tailleOctets: f.tailleOctets, mime: f.mime, sha256: f.sha256, ordre: existants + i,
  })), { transaction });
};

module.exports = { MAX_PAR_ROLE, lireFichiersDuCorps, synchroniserMiroir, ajouterFichiers };
