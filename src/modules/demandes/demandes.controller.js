// src/modules/demandes/demandes.controller.js
// CE-20 : demandes publiques (sujet manquant, signalement) — anti-spam : limite par IP, champ piège,
// tailles maximales, détection de doublon (même auteur, même cible, 24 h), IP jamais stockée.
const crypto = require('crypto');
const { Op } = require('sequelize');
const { sequelize, Demande, UE, Sujet, Utilisateur, Filiere } = require('../../models');
const { success, created, error, paginated } = require('../../utils/apiResponse');
const { audit } = require('../../utils/audit');

const empreinte = (ip) => crypto.createHmac('sha256', process.env.JWT_SECRET || 'dev').update(String(ip || '')).digest('hex');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Téléphone : 8 à 15 chiffres, avec +, espaces, points ou tirets tolérés
const telephoneValide = (c) => /^\+?[\d\s.()-]{8,20}$/.test(c) && (c.match(/\d/g) || []).length >= 8 && (c.match(/\d/g) || []).length <= 15;
const nbLiens = (t) => (String(t).match(/https?:\/\/|www\./gi) || []).length;

// POST /demandes — public (connexion facultative)
const creerDemande = async (req, res, next) => {
  try {
    // Champ piège : invisible pour un humain, rempli par les robots. On répond comme un succès sans rien stocker.
    if (req.body.site_web) return created(res, { id: null }, 'Demande reçue. Merci !');

    const { type, ue_id, sujet_id } = req.body;
    const nomCours = req.body.nom_cours ? String(req.body.nom_cours).trim() : null;
    const nomEtudiant = (req.body.nom_etudiant && String(req.body.nom_etudiant).trim())
      || (req.user ? `${req.user.prenom} ${req.user.nom}`.trim() : null);
    if (type === 'cours_demande' && !nomEtudiant) return error(res, 'Le nom de l\'étudiant est obligatoire.', 400);
    const matricule = req.body.matricule ? String(req.body.matricule).trim().toUpperCase() : null;
    const texte = req.body.message && String(req.body.message).trim() ? String(req.body.message).trim() : null;
    let message;
    if (type === 'recuperation_compte') {
      message = `Matricule : ${matricule}${texte ? `\n${texte}` : '\nAccès au compte perdu (mot de passe oublié ou compte inaccessible).'}`;
    } else {
      message = texte || `Demande du cours « ${nomCours} » par ${nomEtudiant}.`;
    }
    let contact = req.body.contact ? String(req.body.contact).trim() : null;
    // Une demande de cours doit pouvoir être suivie : à défaut de contact saisi, on reprend l'e-mail du compte connecté
    const contactObligatoire = type === 'cours_demande' || type === 'recuperation_compte';
    if (contactObligatoire && !contact && req.user?.email) contact = req.user.email;
    if (type === 'recuperation_compte' && !nomEtudiant) return error(res, 'Indiquez votre nom complet.', 400);
    if (contactObligatoire && !contact) return error(res, 'Indiquez un numéro de téléphone, un numéro WhatsApp ou une adresse e-mail pour être recontacté.', 400);
    if (contact && !EMAIL.test(contact) && !telephoneValide(contact)) {
      return error(res, 'Contact invalide : saisissez un numéro de téléphone (8 chiffres ou plus) ou une adresse e-mail.', 400);
    }

    if (nbLiens(message) > 1) return error(res, 'Les messages contenant plusieurs liens sont refusés.', 400);

    if (ue_id && !(await UE.findByPk(ue_id, { attributes: ['id'] }))) return error(res, 'UE introuvable.', 404);
    if (sujet_id && !(await Sujet.findByPk(sujet_id, { attributes: ['id'] }))) return error(res, 'Sujet introuvable.', 404);
    if (type === 'signalement' && !sujet_id) return error(res, 'Un signalement doit préciser le sujet concerné.', 400);
    if (type === 'sujet_manquant' && !ue_id) return error(res, 'Une demande de sujet doit préciser l\'UE concernée.', 400);

    const auteur = empreinte(req.ip);
    const doublon = await Demande.findOne({
      where: {
        empreinte_auteur: auteur, type,
        ue_id: ue_id || null, sujet_id: sujet_id || null,
        ...(type === 'cours_demande' && { nom_cours: nomCours }),
        ...(['probleme', 'amelioration', 'recuperation_compte'].includes(type) && { message }),
        created_at: { [Op.gt]: new Date(Date.now() - 24 * 3600 * 1000) },
      },
      attributes: ['id'],
    });
    if (doublon) return success(res, { id: doublon.id }, 'Demande déjà reçue. Merci !');

    const demande = await Demande.create({
      type, message, contact, nom_etudiant: nomEtudiant, nom_cours: nomCours, ue_id: ue_id || null, sujet_id: sujet_id || null,
      auteur_id: req.user?.id || null, empreinte_auteur: auteur,
    });
    return created(res, { id: demande.id }, 'Demande reçue. Merci !');
  } catch (err) { next(err); }
};

// GET /demandes — admin
const listerDemandes = async (req, res, next) => {
  try {
    const { statut, type, page = 1, limit = 20 } = req.query;
    const where = {};
    if (statut) where.statut = statut;
    if (type) where.type = type;
    const lim = Math.min(parseInt(limit, 10) || 20, 100);
    const pg = Math.max(parseInt(page, 10) || 1, 1);
    const { count, rows } = await Demande.findAndCountAll({
      where,
      attributes: { exclude: ['empreinte_auteur'] },
      include: [
        { model: UE, as: 'ue', attributes: ['id', 'code', 'intitule'] },
        { model: Sujet, as: 'sujet', attributes: ['id', 'titre'] },
        { model: Utilisateur, as: 'auteur', attributes: ['id', 'matricule', 'nom', 'prenom', 'niveau'],
          include: [{ model: Filiere, as: 'filiere', attributes: ['id', 'code', 'nom'] }] },
        { model: Utilisateur, as: 'traitePar', attributes: ['id', 'matricule', 'nom', 'prenom'] },
      ],
      order: [['created_at', 'DESC'], ['id', 'DESC']],
      limit: lim, offset: (pg - 1) * lim,
    });
    return paginated(res, rows, count, pg, lim);
  } catch (err) { next(err); }
};

// GET /demandes/compteurs — admin : nombre de demandes par statut (filtre facultatif ?type=)
const compteurs = async (req, res, next) => {
  try {
    const where = req.query.type ? { type: req.query.type } : {};
    const rows = await Demande.findAll({
      where, attributes: ['statut', [sequelize.fn('COUNT', sequelize.col('id')), 'n']], group: ['statut'], raw: true,
    });
    const r = { nouvelle: 0, en_cours: 0, traitee: 0, rejetee: 0, total: 0 };
    rows.forEach((x) => { r[x.statut] = parseInt(x.n, 10); r.total += parseInt(x.n, 10); });
    return success(res, r);
  } catch (err) { next(err); }
};

// PATCH /demandes/:id/statut — admin
const changerStatut = async (req, res, next) => {
  try {
    const demande = await Demande.findByPk(req.params.id);
    if (!demande) return error(res, 'Demande introuvable.', 404);
    await demande.update({ statut: req.body.statut, traite_par: req.user.id });
    await audit({ action: 'UPDATE_DEMANDE', utilisateur_id: req.user.id, ipAddress: req.ip, details: { demande: demande.id, statut: req.body.statut } });
    return success(res, { id: demande.id, statut: demande.statut }, 'Statut mis à jour.');
  } catch (err) { next(err); }
};

module.exports = { creerDemande, listerDemandes, compteurs, changerStatut };
