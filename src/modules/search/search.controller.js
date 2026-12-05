// src/modules/search/search.controller.js
const path = require('path');
const { bump } = require('../../utils/audit');
const { compterTelechargement, memoriserTelechargement, journaliserRechercheVide, compterRecherche } = require('../../utils/stats');
const { refuserAccesSupport } = require('../../utils/supports');
const { refuserSansForfait, repondreRefus, contexteAcces, evaluer, forfaitPour, accesLimite } = require('../../utils/acces');
const { Cours, Sujet, SujetFichier, UE, Filiere, Ecole, Telechargement, CoursDocument } = require('../../models');
const { Op, fn, col, where: whereFn } = require('sequelize');
const { success, error } = require('../../utils/apiResponse');
const { downloadStoredFile } = require('../../middlewares/upload');
const { containsText } = require('../../utils/searchText');
const { choisirFichierSujet } = require('../sujets/sujets.controller');

const toSnakeCase = (str) => str.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

const ilike = (columnPath, term) => {
  if (!columnPath.includes('.')) {
    throw new Error(
      `ilike(): columnPath "${columnPath}" doit être qualifié avec un alias de modèle ` +
      `(ex: "Cours.titre", "ue.code") afin d'éviter les erreurs de colonne ambiguë ` +
      `lorsque des jointures sont présentes.`
    );
  }
  const parts = columnPath.split('.');
  const attribute = toSnakeCase(parts.pop());
  const dbColumnPath = [...parts, attribute].join('.');
  return containsText(dbColumnPath, term);
};
// ──────────────────────────────────────────────────────────────────
//  GET /api/search/documents
//  Public — recherche de documents (Cours + Sujets d'examen)
//  Query:
//    - nom ou q (requis) : texte à rechercher
//    - niveau (optionnel) : L1, L2, L3, M1, M2
//    - filiere (optionnel) : code de la filière (ex: INFO, MATH)
//    - filiere_id (optionnel) : identifiant de la filière
//    - ecole (optionnel) : nom de l'école
//    - ecole_id (optionnel) : identifiant de l'école
//    - annee (optionnel) : année académique ou année de sujet
//    - type (optionnel) : cours, sujet, pdf, video, slide, autre, partiel, rattrapage, terminal, tp, td
//    - recents=1 (optionnel) : sans terme ni filtre, renvoie les derniers documents publiés
//  Retourne : liste de documents avec lien de téléchargement, type, niveau, filière, école, code UE
// ──────────────────────────────────────────────────────────────────
const rechercherDocuments = async (req, res, next) => {
  try {
    const {
      nom, q,
      niveau, semestre,
      ue, ue_id,
      filiere, filiere_id,
      ecole, ecole_id,
      type, annee,
    } = req.query;

    // Pagination (CE-16) : 20 par défaut, 50 au plus
    const page  = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));

    const searchTerm = (nom || q || '').trim();
    const hasFilters = Boolean(
      niveau || semestre || ue || ue_id ||
      filiere || filiere_id || ecole || ecole_id ||
      type || annee
    );

    const recents = ['1', 'true'].includes(String(req.query.recents));
    if (!searchTerm && !hasFilters && !recents) {
      return error(res, 'Fournissez un terme de recherche ou au moins un filtre.', 400);
    }
    // Sans critère, on borne la lecture aux derniers documents publiés
    // (cours : sans sous-requête, car la jointure des fichiers fausse le nom de colonne trié)
    const bornes = !searchTerm && !hasFilters;
    const bornesCours = bornes ? { limit: 150, subQuery: false } : {};
    const bornesSujets = bornes ? { limit: 60 } : {};

    const ueWhere = {};
    const filiereWhere = {};
    const ecoleWhere = {};

    if (niveau) ueWhere.niveau = niveau;
    if (semestre) ueWhere.semestre = semestre;
    if (ue) {
      const normalizedUE = String(ue).trim();
    
      ueWhere[Op.or] = [
        ilike('ue.code', normalizedUE),
        ilike('ue.intitule', normalizedUE),
      ];
    }
    if (ue_id) ueWhere.id = Number(ue_id);

    if (filiere) {
      const normalizedFiliere = String(filiere).trim();
      filiereWhere[Op.or] = [
        ilike('ue.filiere.code', normalizedFiliere),
        ilike('ue.filiere.nom', normalizedFiliere),
      ];
    }
    if (filiere_id) filiereWhere.id = Number(filiere_id);
    if (ecole) ecoleWhere.ecole = ecole;
    if (ecole_id) ecoleWhere.id = Number(ecole_id);

    const includeEcole = {
      model: Ecole,
      as: 'ecole',
      where: Object.keys(ecoleWhere).length > 0 ? ecoleWhere : undefined,
      required: Boolean(ecole || ecole_id),
      attributes: ['id', 'ecole'],
    };

    const includeFiliere = {
      model: Filiere,
      as: 'filiere',
      where: Object.keys(filiereWhere).length > 0 ? filiereWhere : undefined,
      required: Boolean(filiere || filiere_id || ecole || ecole_id),
      attributes: ['id', 'code', 'nom'],
      include: [includeEcole],
    };

    const includeUE = {
      model: UE,
      as: 'ue',
      where: Object.keys(ueWhere).length > 0 ? ueWhere : undefined,
      required: Boolean(
        niveau || semestre || ue || ue_id ||
        filiere || filiere_id || ecole || ecole_id
      ),
      attributes: ['id', 'code', 'intitule', 'niveau', 'semestre'],
      include: [includeFiliere],
    };

    // Les supports de révision n'apparaissent jamais dans la recherche de documents
    const coursWhere = {
      statut: 'publie',
      categorie: 'cours',
    };

    const sujetWhere = {
      statut: 'publie',
    };

    if (searchTerm) {
      coursWhere[Op.or] = [
        ilike('Cours.titre', searchTerm),
        ilike('Cours.nomFichierOriginal', searchTerm),
        ilike('ue.intitule', searchTerm),
        ilike('ue.code', searchTerm),
        ilike('ue.filiere.code', searchTerm),
        ilike('ue.filiere.nom', searchTerm),
        ilike('ue.filiere.ecole.ecole', searchTerm),
      ];

      sujetWhere[Op.or] = [
        ilike('Sujet.titre', searchTerm),
        ilike('ue.intitule', searchTerm),
        ilike('ue.code', searchTerm),
        ilike('ue.filiere.code', searchTerm),
        ilike('ue.filiere.nom', searchTerm),
        ilike('ue.filiere.ecole.ecole', searchTerm),
      ];
    }


    const COURS_TYPES = ['pdf', 'video', 'slide', 'autre'];
    const SUJET_TYPES = ['partiel', 'rattrapage', 'terminal', 'tp', 'td'];

    let onlyCours = false;
    let onlySujets = false;

    if (type) {
      const normalizedType = String(type).trim().toLowerCase();

      if (normalizedType === 'cours') {
        onlyCours = true;
      } else if (normalizedType === 'sujet' || normalizedType === 'sujets') {
        onlySujets = true;
      } else if (COURS_TYPES.includes(normalizedType)) {
        coursWhere.type = normalizedType;
        onlyCours = true; 
      } else if (SUJET_TYPES.includes(normalizedType)) {
        sujetWhere.type = normalizedType;
        onlySujets = true; 
      } else {
        coursWhere.type = 'autre';
        onlyCours = true;
      }
    }

    if (annee) {
      coursWhere.anneAcademique = annee;
      const parsedYear = parseInt(annee, 10);
      if (!Number.isNaN(parsedYear)) {
        sujetWhere.annee = parsedYear;
      }
    }

    const cours = onlySujets ? [] : await Cours.findAll({
      where: coursWhere,
      include: [
        includeUE,
        { model: CoursDocument, as: 'fichiers' }
      ],
      attributes: ['id', 'titre', 'type', 'categorie', 'anneAcademique', 'telechargemements', 'createdAt'],
      order: [['createdAt', 'DESC']],
      ...bornesCours,
    });

    const sujets = onlyCours ? [] : await Sujet.findAll({
      where: sujetWhere,
      include: [includeUE],
      attributes: ['id', 'titre', 'type', 'type_epreuve', 'session', 'annee', 'annee_academique',
        'avecCorrige', 'taille_octets', 'nb_telechargements', 'telechargemements', 'createdAt'],
      order: [['annee', 'DESC'], ['id', 'DESC']],
      ...bornesSujets,
    });

    // Fichiers de chaque sujet (plusieurs sujets et corrigés possibles)
    const fichiersParSujet = new Map();
    if (sujets.length) {
      const lignes = await SujetFichier.findAll({
        where: { sujet_id: sujets.map((x) => x.id) },
        attributes: ['id', 'sujet_id', 'role', 'nomOrigine', 'tailleOctets'],
        order: [['ordre', 'ASC'], ['id', 'ASC']],
      });
      for (const l of lignes) fichiersParSujet.set(l.sujet_id, [...(fichiersParSujet.get(l.sujet_id) || []), l]);
    }

    const documents = [];
    const ctxAcces = await contexteAcces(req.user);
    const accesDe = (type, categorie, creeLe) => {
      const forfait = forfaitPour({ type, categorie });
      return { forfait, acces: evaluer(ctxAcces, { code: forfait, creeLe }) };
    };
    const downloadedCourseIds = new Set();
    if (req.user) {
      const downloadedRows = await Telechargement.findAll({
        where: { utilisateur_id: req.user.id },
        attributes: ['cours_id'],
      });
      downloadedRows.forEach(row => downloadedCourseIds.add(row.cours_id));
    }

    cours.forEach(c => {
      if (!c.ue || !c.ue.filiere) return;
      const fichiers = c.fichiers && c.fichiers.length > 0 ? c.fichiers : [];
      const total = fichiers.length;

      fichiers.forEach((doc, i) => {
        documents.push({
          ...accesDe('cours', c.categorie, c.createdAt),
          id: doc.id,
          cours_id: c.id,
          type_contenu: 'cours',
          nom: doc.nomFichierOriginal || c.titre,
          tag_ordre: total > 1 ? `${i + 1}/${total}` : null,
          type: c.type,
          disponible: true,
          deja_telecharge: downloadedCourseIds.has(c.id),
          telechargements: c.telechargemements,
          lien_telechargement: `/api/v1/search/documents/telecharger?type=cours&id=${c.id}&document_id=${doc.id}`,
          taille_octets: doc.tailleFichier,
          taille_lisible: formatTaille(doc.tailleFichier),
          niveau: c.ue.niveau,
          semestre: c.ue.semestre,
          filiere_code: c.ue.filiere.code,
          filiere_nom: c.ue.filiere.nom,
          ecole_nom: c.ue.filiere.ecole ? c.ue.filiere.ecole.ecole : null,
          code_ue: c.ue.code,
          intitule_ue: c.ue.intitule,
          annee_academique: c.anneAcademique || null,
        });
      });
    });

    sujets.forEach(s => {
      if (s.ue && s.ue.filiere) {
        const anneeAcademique = s.annee_academique || (s.annee ? `${s.annee - 1}-${s.annee}` : null);
        documents.push({
          ...accesDe('sujet', null, s.createdAt),
          id: s.id,
          type_contenu: 'sujet_examen',
          nom: s.titre,
          type: s.type,
          type_epreuve: s.type_epreuve || s.type,
          session: s.session,
          disponible: true,
          deja_telecharge: false,
          avec_corrige: !!s.avecCorrige,
          fichiers: (fichiersParSujet.get(s.id) || []).map((f) => ({
            id: f.id,
            role: f.role,
            nom: f.nomOrigine,
            taille_octets: f.tailleOctets != null ? Number(f.tailleOctets) : null,
            lien_telechargement: `/api/v1/search/documents/telecharger?type=sujet&id=${s.id}&fichier_id=${f.id}`,
          })),
          telechargements: s.nb_telechargements ?? s.telechargemements,
          lien_telechargement: `/api/v1/search/documents/telecharger?type=sujet&id=${s.id}`,
          lien_corrige: s.avecCorrige
            ? `/api/v1/search/documents/telecharger?type=sujet&id=${s.id}&corrige=true`
            : null,
          taille_octets: s.taille_octets != null ? Number(s.taille_octets) : null,
          taille_lisible: s.taille_octets != null ? formatTaille(Number(s.taille_octets)) : 'Non disponible',
          niveau: s.ue.niveau,
          semestre: s.ue.semestre,
          filiere_code: s.ue.filiere.code,
          filiere_nom: s.ue.filiere.nom,
          ecole_nom: s.ue.filiere.ecole ? s.ue.filiere.ecole.ecole : null,
          code_ue: s.ue.code,
          intitule_ue: s.ue.intitule,
          annee: s.annee,
          annee_academique: anneeAcademique,
        });
      }
    });

    // Compte limité aux supports de révision : la recherche ne renvoie ni cours ni sujets
    if (accesLimite(req.user)) documents.length = 0;

    // Sujets d'examen avant les cours ; année académique décroissante (sans année en dernier) ; plus récent d'abord
    documents.sort((a, b) => {
      if (a.type_contenu !== b.type_contenu) return a.type_contenu === 'sujet_examen' ? -1 : 1;
      const ya = a.annee_academique || '';
      const yb = b.annee_academique || '';
      if (ya !== yb) return !ya ? 1 : !yb ? -1 : (ya < yb ? 1 : -1);
      return (b.id || 0) - (a.id || 0);
    });

    const total = documents.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const pagination = {
      total, page, limit, totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    };

    if (page === 1 && searchTerm) await compterRecherche(total > 0);

    if (total === 0) {
      if (page === 1 && searchTerm) await journaliserRechercheVide(searchTerm); // CE-21 : alimente la liste des recherches sans résultat
      return success(res, {
        nombre_resultats: 0,
        documents: [],
        pagination,
      }, `Aucun document trouvé pour "${nom || q}"`);
    }

    return success(res, {
      nombre_resultats: total,
      documents: documents.slice((page - 1) * limit, page * limit),
      pagination,
    });
  } catch (err) {
    next(err);
  }
};

// ──────────────────────────────────────────────────────────────────
//  GET /api/search/documents/telecharger
//  Public — téléchargement de documents sans JWT
// ──────────────────────────────────────────────────────────────────
const telechargerDocument = async (req, res, next) => {
  try {
    const { type, id, corrige } = req.query;
    // Aperçu : renvoie seulement l'adresse du fichier (format=json), sans forfait ni compteur de téléchargement
    const apercu = req.query.apercu === '1' && req.query.format === 'json';
    if (!type || !id) {
      return error(res, 'Les paramètres "type" et "id" sont requis pour le téléchargement.', 400);
    }

    const documentId = parseInt(id, 10);
    if (Number.isNaN(documentId)) {
      return error(res, 'ID invalide.', 400);
    }

    if (type === 'cours') {
      const { document_id } = req.query;

      const cours = await Cours.findByPk(documentId, {
        attributes: ['id', 'titre', 'statut', 'categorie', 'ue_id', 'createdAt'],
      });
      if (!cours || cours.statut !== 'publie') return error(res, 'Cours non disponible.', 404);
      // Support de révision : connexion obligatoire, étudiant limité à sa filière et son niveau
      const refus = await refuserAccesSupport(req.user, cours);
      if (refus) return error(res, refus.message, refus.status);
      const sansForfait = apercu ? null : await refuserSansForfait(req.user, { type: 'cours', categorie: cours.categorie, creeLe: cours.createdAt });
      if (sansForfait) return repondreRefus(res, sansForfait);

      let doc;
      if (document_id) {
        doc = await CoursDocument.findOne({ where: { id: document_id, cours_id: cours.id } });
        if (!doc) return error(res, 'Document introuvable.', 404);
      } else {
        doc = await CoursDocument.findOne({ where: { cours_id: cours.id }, order: [['id', 'ASC']] });
        if (!doc) return error(res, 'Aucun document disponible.', 404);
      }

      if (!apercu) {
        await bump(cours, 'telechargemements');
        await compterTelechargement('cours', cours.id);
      }

      if (req.user && !apercu) {
        await memoriserTelechargement(Telechargement, {
          utilisateur_id: req.user.id,
          cours_id: cours.id,
          ipAddress: req.ip || req.connection?.remoteAddress || null,
          userAgent: req.get('User-Agent'),
        });
      }

      const fallback = `${cours.titre.replace(/\s+/g, '_')}${path.extname(doc.nomFichierOriginal || '') || '.pdf'}`;
      return downloadStoredFile(res, doc.cheminFichier, doc.nomFichierOriginal || fallback);
    }

    if (type === 'sujet') {
      const sujet = await Sujet.findByPk(documentId, {
        attributes: ['id', 'titre', 'cheminFichier', 'cheminCorrige', 'statut', 'avecCorrige', 'createdAt'],
      });

      if (!sujet || sujet.statut !== 'publie') {
        return error(res, 'Sujet non disponible.', 404);
      }
      const sansForfait = apercu ? null : await refuserSansForfait(req.user, { type: 'sujet', creeLe: sujet.createdAt });
      if (sansForfait) return repondreRefus(res, sansForfait);

      const choix = await choisirFichierSujet(sujet, { corrige, fichier_id: req.query.fichier_id });
      if (choix.erreur) return error(res, choix.erreur, 404);
      const { storagePath, fileName } = choix;

      if (!apercu) {
        await bump(sujet, ['telechargemements', 'nb_telechargements']);
        await compterTelechargement('sujet', sujet.id);
      }
      return downloadStoredFile(res, storagePath, fileName);
    }

    return error(res, 'Type invalide. Utilisez "cours" ou "sujet".', 400);
  } catch (err) {
    next(err);
  }
};

// ──────────────────────────────────────────────────────────────────
//  Utilitaire : formatter la taille du fichier en lisible (Ko, Mo, Go)
// ──────────────────────────────────────────────────────────────────
const formatTaille = (bytes) => {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'Ko', 'Mo', 'Go', 'To'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

module.exports = { rechercherDocuments, telechargerDocument };
