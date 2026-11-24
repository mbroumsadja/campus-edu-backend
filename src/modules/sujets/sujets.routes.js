// src/modules/sujets/sujets.routes.js
const { deprecated } = require('../../middlewares/deprecated');
const router     = require('express').Router();
const { body }   = require('express-validator');
const { Sujet } = require('../../models');
const controller = require('./sujets.controller');
const { verifyToken, authorize, canManageOwnedResource } = require('../../middlewares/auth');
const optionalAuth = require('../../middlewares/optionalAuth');
const { upload, handleUploadError } = require('../../middlewares/upload');
const { validate } = require('../../middlewares/validate');
const downloadLimiter = require('../../middlewares/downloadLimiter');

const setFolder = (folder) => (req, _res, next) => { req.uploadFolder = folder; next(); };

// Champs communs (ancien contrat : type, annee ; nouveau : type_epreuve, annee_academique)
const sujetV2Rules = [
  body('type').optional().isIn(['partiel','rattrapage','terminal','tp','td']),
  body('type_epreuve').optional().isIn(['partiel','terminal','tp','td']).withMessage('type_epreuve invalide'),
  body('annee').optional().isInt({ min: 2000, max: 2100 }).withMessage('Année invalide'),
  body('annee_academique').optional().matches(/^\d{4}-\d{4}$/).withMessage('annee_academique invalide (ex: 2024-2025)'),
  body('sujet.sha256').optional().matches(/^[0-9a-fA-F]{64}$/).withMessage('SHA-256 invalide'),
  body('corrige.sha256').optional().matches(/^[0-9a-fA-F]{64}$/).withMessage('SHA-256 du corrigé invalide'),
  body('sujets').optional().isArray({ max: 10 }).withMessage('sujets : 10 fichiers au maximum'),
  body('corriges').optional().isArray({ max: 10 }).withMessage('corriges : 10 fichiers au maximum'),
  body('sujets.*.sha256').optional().matches(/^[0-9a-fA-F]{64}$/).withMessage('SHA-256 invalide'),
  body('corriges.*.sha256').optional().matches(/^[0-9a-fA-F]{64}$/).withMessage('SHA-256 du corrigé invalide'),
];

router.use(verifyToken);

router.get('/',           controller.listerSujets);
router.get('/:id',        controller.getSujet);
// DÉPRÉCIÉ (CE-19) : utiliser GET /search/documents/telecharger?type=sujet&id=… (publique, documentée).
// Conservé pour les anciennes versions de l'application.
router.get('/:id/telecharger',
  deprecated((req) => `/api/v1/search/documents/telecharger?type=sujet&id=${encodeURIComponent(req.params.id)}`),
  optionalAuth, downloadLimiter, controller.telechargerSujet);

router.post('/',
  authorize('enseignant', 'admin'),
  setFolder('sujets'),
  handleUploadError(upload.fields([
    { name: 'sujet',   maxCount: 1 },
    { name: 'corrige', maxCount: 1 },
  ])),
  [
    body('titre').trim().notEmpty().withMessage('Titre obligatoire'),
    ...sujetV2Rules,
    body('session').isIn(['normale','rattrapage']),
    body().custom((b) => {
      if (!b.type && !b.type_epreuve) throw new Error('type_epreuve (ou type) obligatoire');
      if (!b.annee && !b.annee_academique) throw new Error('annee_academique (ou annee) obligatoire');
      return true;
    }),
    body('ue_id').if((_v, { req }) => !Array.isArray(req.body.ue_ids) || req.body.ue_ids.length === 0).isInt().withMessage('UE invalide'),
    body('ue_ids').optional().isArray({ max: 30 }).withMessage('ue_ids : 30 UE au maximum'),
  ],
  validate,
  controller.creerSujet
);

router.put('/:id',
  authorize('enseignant', 'admin'),
  canManageOwnedResource(Sujet, 'enseignant_id'),
  setFolder('sujets'),
  handleUploadError(upload.fields([
    { name: 'sujet', maxCount: 1 },
    { name: 'corrige', maxCount: 1 },
  ])),
  [
    body('titre').optional().trim().notEmpty().withMessage('Titre obligatoire'),
    ...sujetV2Rules,
    body('session').optional().isIn(['normale','rattrapage']),
    body('ue_id').optional().isInt().withMessage('UE invalide'),
  ],
  validate,
  controller.modifierSujet
);

router.patch('/:id/statut',
  authorize('admin'),
  [body('statut').isIn(['publie','archive','en_attente'])],
  validate,
  controller.changerStatut
);

router.delete('/:id/fichiers/:fichierId',
  authorize('enseignant', 'admin'),
  canManageOwnedResource(Sujet, 'enseignant_id'),
  controller.supprimerFichierSujet
);

router.delete('/:id',
  authorize('enseignant', 'admin'),
  canManageOwnedResource(Sujet, 'enseignant_id'),
  controller.supprimerSujet
);

module.exports = router;
