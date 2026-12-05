// src/modules/sujets/sujets.controller.js

const { sequelize, Sujet, SujetFichier, UE, Utilisateur, Filiere } = require('../../models');
const { lireFichiersDuCorps, synchroniserMiroir, ajouterFichiers } = require('../../utils/sujetFichiers');
const { estAdmin } = require('../../utils/roles');
const { bump } = require('../../utils/audit');
const { compterTelechargement } = require('../../utils/stats');
const { Op }      = require('sequelize');
const { success, created, error, paginated } = require('../../utils/apiResponse');
const { refuserSansForfait, repondreRefus, accesLimite, MESSAGE_ACCES_LIMITE } = require('../../utils/acces');
const { downloadStoredFile } = require('../../middlewares/upload');
const { supprimerFichiersOrphelins, repondreErreurStockage } = require('../../utils/fichiersPartages');
const { isTrustedFileUrl } = require('../../utils/fileUrl');
const { containsText } = require('../../utils/searchText');

// ──────────────────────────────────────────────────────────────────
//  GET /sujets
//  Filtrés automatiquement pour les étudiants (filière + niveau)
//  Query: ue_id, type, session, annee, page, limit, search
// ──────────────────────────────────────────────────────────────────
const listerSujets = async (req, res, next) => {
  try {
    const { ue_id, type, session, annee, search, statut, tri, page = 1, limit = 20 } = req.query;
    const offset = (page - 1) * limit;

    // Compte limité aux supports de révision : aucun sujet d'examen
    if (accesLimite(req.user)) return paginated(res, [], 0, page, limit);

    // Seul un admin peut lister les sujets non publiés (file de validation)
    // Admin : ?statut=tous renvoie tous les statuts (le statut reste visible sur chaque document)
    const where = {};
    if (estAdmin(req.user) && statut === 'tous') { /* aucun filtre de statut */ }
    else where.statut = estAdmin(req.user) && ['en_attente', 'publie', 'archive'].includes(statut) ? statut : 'publie';
    if (ue_id)   where.ue_id   = ue_id;
    if (type)    where.type    = type;
    if (session) where.session = session;
    if (annee)   where.annee   = parseInt(annee);
    if (search)  where[Op.and] = [...(where[Op.and] || []), containsText('Sujet.titre', search)];

    const includeUE = {
      model:      UE,
      as:         'ue',
      attributes: ['id', 'code', 'intitule', 'niveau', 'semestre'],
      include: [{ model: Filiere, as: 'filiere', attributes: ['id', 'nom', 'code'] }],
    };

    // Étudiant : seulement ses sujets (filière + niveau)
    if (req.user.role === 'etudiant') {
      includeUE.where = {
        filiere_id: req.user.filiere_id,
        niveau:     req.user.niveau,
      };
    }

    const { count, rows } = await Sujet.findAndCountAll({
      where,
      include: [
        includeUE,
        { model: Utilisateur, as: 'enseignant', attributes: ['id', 'nom', 'prenom'] },
        { model: SujetFichier, as: 'fichiers', attributes: ['id', 'role', 'nomOrigine', 'tailleOctets', 'mime', 'ordre'] },
      ],
      attributes: { exclude: ['cheminFichier', 'cheminCorrige'] },
      // tri=recent : du plus récemment déposé au plus ancien (page admin)
      order: tri === 'recent' ? [['createdAt', 'DESC'], ['id', 'DESC']] : [['annee', 'DESC'], ['createdAt', 'DESC']],
      limit:  parseInt(limit),
      offset: parseInt(offset),
      distinct: true,
    });

    return paginated(res, rows, count, page, limit);
  } catch (err) {
    next(err);
  }
};

// ──────────────────────────────────────────────────────────────────
//  GET /sujets/:id
// ──────────────────────────────────────────────────────────────────
const getSujet = async (req, res, next) => {
  try {
    if (accesLimite(req.user)) return error(res, MESSAGE_ACCES_LIMITE, 403);
    const sujet = await Sujet.findByPk(req.params.id, {
      include: [
        { model: UE, as: 'ue', include: [{ model: Filiere, as: 'filiere' }] },
        { model: Utilisateur, as: 'enseignant', attributes: ['id', 'nom', 'prenom'] },
        { model: SujetFichier, as: 'fichiers', attributes: ['id', 'role', 'nomOrigine', 'tailleOctets', 'mime', 'ordre'] },
      ],
      attributes: { exclude: ['cheminFichier', 'cheminCorrige'] },
    });

    if (!sujet) return error(res, 'Sujet introuvable.', 404);
    return success(res, sujet);
  } catch (err) {
    next(err);
  }
};

// Choisit le fichier à servir : ?fichier_id=… (un fichier précis), sinon le premier sujet
// ou, avec ?corrige=true, le premier corrigé.
const choisirFichierSujet = async (sujet, query = {}) => {
  const corrige = query.corrige === 'true';
  const base = corrige ? 'corrige' : 'sujet';
  const nom = (f, i) => {
    const propre = (sujet.titre || 'sujet').replace(/\s+/g, '_');
    return f.nomOrigine || `${base}_${propre}${i > 0 ? `_${i + 1}` : ''}.pdf`;
  };
  const fichiers = await SujetFichier.findAll({ where: { sujet_id: sujet.id }, order: [['ordre', 'ASC'], ['id', 'ASC']] });

  if (query.fichier_id) {
    const idx = fichiers.findIndex((f) => String(f.id) === String(query.fichier_id));
    if (idx < 0) return { erreur: 'Fichier introuvable.' };
    const f = fichiers[idx];
    return { storagePath: f.cheminFichier, fileName: nom(f, fichiers.filter((x) => x.role === f.role).indexOf(f)) };
  }
  const memeRole = fichiers.filter((f) => f.role === base);
  if (memeRole.length) return { storagePath: memeRole[0].cheminFichier, fileName: nom(memeRole[0], 0) };
  // Sujets sans ligne dans sujet_fichiers (avant la migration) : colonnes historiques
  if (corrige) {
    if (!sujet.avecCorrige || !sujet.cheminCorrige) return { erreur: 'Aucun corrigé disponible pour ce sujet.' };
    return { storagePath: sujet.cheminCorrige, fileName: `corrige_${sujet.titre.replace(/\s+/g, '_')}.pdf` };
  }
  return { storagePath: sujet.cheminFichier, fileName: `sujet_${sujet.titre.replace(/\s+/g, '_')}.pdf` };
};

// ──────────────────────────────────────────────────────────────────
//  GET /sujets/:id/telecharger?corrige=true
// ──────────────────────────────────────────────────────────────────
const telechargerSujet = async (req, res, next) => {
  try {
    const sujet = await Sujet.findByPk(req.params.id);
    if (!sujet || (sujet.statut !== 'publie' && !estAdmin(req.user))) return error(res, 'Sujet non disponible.', 404);

    const sansForfait = await refuserSansForfait(req.user, { type: 'sujet', creeLe: sujet.createdAt });
    if (sansForfait) return repondreRefus(res, sansForfait);

    const choix = await choisirFichierSujet(sujet, req.query);
    if (choix.erreur) return error(res, choix.erreur, 404);
    const { storagePath, fileName } = choix;

    await bump(sujet, ['telechargemements', 'nb_telechargements']);
    await compterTelechargement('sujet', sujet.id);
    return downloadStoredFile(res, storagePath, fileName);
  } catch (err) {
    next(err);
  }
};

// ──────────────────────────────────────────────────────────────────
//  POST /sujets — Enseignant ou Admin
// ──────────────────────────────────────────────────────────────────
// Liste d'identifiants d'UE sans doublon (tronc commun)
const lireUeIds = (valeur) => {
  if (!Array.isArray(valeur)) return [];
  return [...new Set(valeur.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
};

const creerSujet = async (req, res, next) => {
  try {
    const { sujets, corriges, erreur } = lireFichiersDuCorps(req.body, req.files);
    if (erreur) return error(res, erreur, 400);
    if (!sujets.length) return error(res, 'Au moins un fichier sujet est obligatoire.', 400);

    const { titre, type, type_epreuve, session, annee, annee_academique, ue_id } = req.body;

    // Tronc commun : le même sujet est copié dans plusieurs UE (une par filière), toutes les copies
    // pointent vers les mêmes fichiers. Réservé à l'admin.
    const ueIdsDemandes = lireUeIds(req.body.ue_ids);
    const troncCommun = ueIdsDemandes.length > 0;
    if (troncCommun && !estAdmin(req.user)) {
      return error(res, 'Seul un administrateur peut enregistrer un sujet en tronc commun.', 403);
    }
    const idsVoulus = troncCommun ? ueIdsDemandes : [Number(ue_id)];
    const uesTrouvees = await UE.findAll({ where: { id: idsVoulus } });
    const uesParId = new Map(uesTrouvees.map((u) => [u.id, u]));
    const introuvables = idsVoulus.filter((id) => !uesParId.has(id));
    if (introuvables.length) {
      return error(res, troncCommun ? `Unité(s) d'enseignement introuvable(s) : ${introuvables.join(', ')}.` : 'UE introuvable.', 404);
    }
    const ues = idsVoulus.map((id) => uesParId.get(id));

    // Contrôle des doublons : un même fichier ne peut être publié qu'une fois
    const shas = [...sujets, ...corriges].map((f) => f.sha256).filter(Boolean);
    if (shas.length) {
      const [dSujet, dFichier] = await Promise.all([
        Sujet.findOne({ where: { [Op.or]: [{ sha256: shas }, { corrige_sha256: shas }] }, attributes: ['id', 'titre'] }),
        SujetFichier.findOne({ where: { sha256: shas }, attributes: ['sujet_id'], include: [{ model: Sujet, as: 'sujet', attributes: ['id', 'titre'] }] }),
      ]);
      const doublon = dSujet || dFichier?.sujet;
      if (doublon) return error(res, `Ce fichier existe déjà (sujet #${doublon.id} : ${doublon.titre}).`, 409);
    }

    const premier = sujets[0];
    const t = await sequelize.transaction();
    const copies = [];
    try {
      for (const [i, ueCible] of ues.entries()) {
        // L'empreinte n'est gardée que sur la première copie (elle est unique en base)
        const sansEmpreinte = (liste) => (i === 0 ? liste : liste.map((f) => ({ ...f, sha256: null })));
        const copie = await Sujet.create({
          titre,
          type,                                   // ancien contrat (dérivé de type_epreuve si absent)
          type_epreuve,
          session,
          annee:         annee ? parseInt(annee, 10) : undefined,
          annee_academique,
          ue_id:         ueCible.id,
          enseignant_id: req.user.id,
          depose_par:    req.user.id,
          cheminFichier: premier.cheminFichier,
          avecCorrige:   corriges.length > 0,
          cheminCorrige: corriges[0]?.cheminFichier || null,
          taille_octets: premier.tailleOctets,
          nom_origine:   premier.nomOrigine,
          mime:          premier.mime,
          sha256:        i === 0 ? premier.sha256 : null,
          corrige_sha256: i === 0 ? (corriges[0]?.sha256 || null) : null,
          statut:        estAdmin(req.user) ? 'publie' : 'en_attente',
        }, { transaction: t });
        await ajouterFichiers(copie, 'sujet', sansEmpreinte(sujets), { transaction: t });
        await ajouterFichiers(copie, 'corrige', sansEmpreinte(corriges), { transaction: t });
        copies.push(copie);
      }
      await t.commit();
    } catch (err) {
      await t.rollback();
      throw err;
    }

    const include = [{ model: SujetFichier, as: 'fichiers', attributes: ['id', 'role', 'nomOrigine', 'tailleOctets', 'mime', 'ordre'] }];
    if (troncCommun) {
      const liste = await Sujet.findAll({ where: { id: copies.map((c) => c.id) }, include, order: [['id', 'ASC']] });
      return created(res, { sujets: liste, total: liste.length }, `Sujet déposé dans ${liste.length} filière(s) (tronc commun).`);
    }
    const sujet = await Sujet.findByPk(copies[0].id, { include });
    return created(res, sujet, 'Sujet déposé avec succès.');
  } catch (err) {
    next(err);
  }
};

// ──────────────────────────────────────────────────────────────────
//  PUT /sujets/:id — Son créateur ou un admin
// ──────────────────────────────────────────────────────────────────
const modifierSujet = async (req, res, next) => {
  try {
    const sujet = await Sujet.findByPk(req.params.id);
    if (!sujet) return error(res, 'Sujet introuvable.', 404);

    const { titre, type, type_epreuve, session, annee, annee_academique, ue_id } = req.body;
    const updates = {};

    if (typeof titre !== 'undefined') {
      const cleanedTitre = String(titre).trim();
      if (!cleanedTitre) return error(res, 'Titre obligatoire.', 400);
      updates.titre = cleanedTitre;
    }
    if (typeof type !== 'undefined') {
      updates.type = type;
      if (typeof type_epreuve === 'undefined') updates.type_epreuve = type === 'rattrapage' ? 'terminal' : type;
    }
    if (typeof type_epreuve !== 'undefined') {
      updates.type_epreuve = type_epreuve;
      if (typeof type === 'undefined') updates.type = type_epreuve;
    }
    if (typeof session !== 'undefined') updates.session = session;
    if (typeof annee !== 'undefined') {
      updates.annee = parseInt(annee, 10);
      if (typeof annee_academique === 'undefined') updates.annee_academique = `${updates.annee - 1}-${updates.annee}`;
    }
    if (typeof annee_academique !== 'undefined') {
      updates.annee_academique = annee_academique;
      if (typeof annee === 'undefined') updates.annee = parseInt(annee_academique.slice(5), 10);
    }
    if (typeof ue_id !== 'undefined') {
      const ue = await UE.findByPk(ue_id);
      if (!ue) return error(res, 'UE introuvable.', 404);
      updates.ue_id = ue_id;
    }

    // Fichiers : listes `sujets` / `corriges` = ajouts ; `sujet` / `corrige` (ancien contrat) = remplacement
    const { sujets, corriges, legacy, erreur } = lireFichiersDuCorps(req.body, req.files);
    if (erreur) return error(res, erreur, 400);
    const aDesFichiers = sujets.length > 0 || corriges.length > 0;

    const shas = [...sujets, ...corriges].map((f) => f.sha256).filter(Boolean);
    if (shas.length) {
      const deja = await SujetFichier.findOne({ where: { sha256: shas }, attributes: ['id'] });
      if (deja) return error(res, 'Un de ces fichiers existe déjà.', 409);
    }

    const remplaces = [];
    if (aDesFichiers) {
      for (const [role, liste, ancien] of [['sujet', sujets, legacy.sujet], ['corrige', corriges, legacy.corrige]]) {
        if (ancien && liste.length) {
          const vieux = await SujetFichier.findAll({ where: { sujet_id: sujet.id, role } });
          remplaces.push(...vieux.map((f) => f.cheminFichier));
        }
      }
    }

    if (Object.keys(updates).length === 0 && !aDesFichiers) {
      return error(res, 'Aucune modification fournie.', 400);
    }

    // Tout ou rien : mise à jour SQL et suppression des anciens fichiers du stockage ensemble
    const t = await sequelize.transaction();
    try {
      if (Object.keys(updates).length) await sujet.update(updates, { transaction: t });
      if (aDesFichiers) {
        for (const [role, liste, ancien] of [['sujet', sujets, legacy.sujet], ['corrige', corriges, legacy.corrige]]) {
          if (ancien && liste.length) await SujetFichier.destroy({ where: { sujet_id: sujet.id, role }, transaction: t });
          await ajouterFichiers(sujet, role, liste, { transaction: t });
        }
        await synchroniserMiroir(sujet, { transaction: t });
      }
      if (req.user.role === 'enseignant') await sujet.update({ statut: 'en_attente' }, { transaction: t });
      await supprimerFichiersOrphelins(remplaces, { transaction: t });
      await t.commit();
    } catch (err) {
      await t.rollback();
      if (repondreErreurStockage(res, err)) return;
      throw err;
    }

    const refreshed = await Sujet.findByPk(sujet.id, { include: [{ model: SujetFichier, as: 'fichiers', attributes: ['id', 'role', 'nomOrigine', 'tailleOctets', 'mime', 'ordre'] }] });
    return success(res, refreshed, 'Sujet modifié avec succès.');
  } catch (err) {
    next(err);
  }
};

// ──────────────────────────────────────────────────────────────────
//  PATCH /sujets/:id/statut — Admin
// ──────────────────────────────────────────────────────────────────
const changerStatut = async (req, res, next) => {
  try {
    const sujet = await Sujet.findByPk(req.params.id);
    if (!sujet) return error(res, 'Sujet introuvable.', 404);
    await sujet.update({ statut: req.body.statut });
    return success(res, sujet, 'Statut mis à jour.');
  } catch (err) {
    next(err);
  }
};

// ──────────────────────────────────────────────────────────────────
//  DELETE /sujets/:id — Son créateur ou un admin
// ──────────────────────────────────────────────────────────────────
const supprimerSujet = async (req, res, next) => {
  try {
    const sujet = await Sujet.findByPk(req.params.id);
    if (!sujet) return error(res, 'Sujet introuvable.', 404);

    // Tout ou rien : ligne SQL et fichiers du stockage supprimés ensemble ou pas du tout
    const lies = await SujetFichier.findAll({ where: { sujet_id: sujet.id }, attributes: ['cheminFichier'] });
    const t = await sequelize.transaction();
    try {
      await sujet.destroy({ transaction: t });
      await supprimerFichiersOrphelins([sujet.cheminFichier, sujet.cheminCorrige, ...lies.map((f) => f.cheminFichier)], { transaction: t });
      await t.commit();
    } catch (err) {
      await t.rollback();
      if (repondreErreurStockage(res, err)) return;
      throw err;
    }
    return success(res, {}, 'Sujet supprimé.');
  } catch (err) {
    next(err);
  }
};

// ──────────────────────────────────────────────────────────────────
//  DELETE /sujets/:id/fichiers/:fichierId — Son créateur ou un admin
//  Retire un fichier (sujet ou corrigé) ; le dernier fichier sujet ne peut pas être retiré.
// ──────────────────────────────────────────────────────────────────
const supprimerFichierSujet = async (req, res, next) => {
  try {
    const sujet = await Sujet.findByPk(req.params.id);
    if (!sujet) return error(res, 'Sujet introuvable.', 404);
    const fichier = await SujetFichier.findOne({ where: { id: req.params.fichierId, sujet_id: sujet.id } });
    if (!fichier) return error(res, 'Fichier introuvable.', 404);
    if (fichier.role === 'sujet') {
      const restants = await SujetFichier.count({ where: { sujet_id: sujet.id, role: 'sujet' } });
      if (restants <= 1) return error(res, 'Un sujet doit garder au moins un fichier. Remplacez-le ou supprimez le sujet.', 409);
    }
    const t = await sequelize.transaction();
    try {
      await fichier.destroy({ transaction: t });
      await synchroniserMiroir(sujet, { transaction: t });
      await supprimerFichiersOrphelins([fichier.cheminFichier], { transaction: t });
      await t.commit();
    } catch (err) {
      await t.rollback();
      if (repondreErreurStockage(res, err)) return;
      throw err;
    }
    const refreshed = await Sujet.findByPk(sujet.id, { include: [{ model: SujetFichier, as: 'fichiers', attributes: ['id', 'role', 'nomOrigine', 'tailleOctets', 'mime', 'ordre'] }] });
    return success(res, refreshed, 'Fichier retiré.');
  } catch (err) { next(err); }
};

module.exports = { listerSujets, getSujet, telechargerSujet, creerSujet, modifierSujet, changerStatut, supprimerSujet, supprimerFichierSujet, choisirFichierSujet };
