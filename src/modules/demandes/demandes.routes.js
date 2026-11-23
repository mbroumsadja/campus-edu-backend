// src/modules/demandes/demandes.routes.js
const router = require('express').Router();
const { body, param, query } = require('express-validator');
const controller = require('./demandes.controller');
const optionalAuth = require('../../middlewares/optionalAuth');
const { verifyToken, authorize } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');
const { demandeLimiter } = require('../../middlewares/rateLimiters');

// Public : 5 demandes / heure / IP, champ piège `site_web`, message 10–1000 caractères
router.post('/',
  demandeLimiter,
  optionalAuth,
  [
    body('type').isIn(['sujet_manquant', 'signalement', 'cours_demande', 'probleme', 'amelioration', 'recuperation_compte']).withMessage('Type invalide'),
    // Demande de cours et récupération de compte : le message est facultatif (généré)
    body('message')
      .if((_v, { req }) => !['cours_demande', 'recuperation_compte'].includes(req.body.type))
      .isString().trim().isLength({ min: 10, max: 1000 }).withMessage('Message : 10 à 1000 caractères'),
    body('message').if((_v, { req }) => ['cours_demande', 'recuperation_compte'].includes(req.body.type))
      .optional({ nullable: true }).isString().trim().isLength({ max: 1000 }).withMessage('Message : 1000 caractères maximum'),
    body('nom_cours')
      .if((_v, { req }) => req.body.type === 'cours_demande')
      .isString().trim().isLength({ min: 2, max: 200 }).withMessage('Nom du cours : 2 à 200 caractères'),
    body('matricule')
      .if((_v, { req }) => req.body.type === 'recuperation_compte')
      .isString().trim().isLength({ min: 3, max: 30 }).withMessage('Matricule : 3 à 30 caractères'),
    body('nom_etudiant').optional({ nullable: true }).isString().trim().isLength({ max: 150 }).withMessage('Nom : 150 caractères maximum'),
    body('contact').optional({ nullable: true }).isString().trim().isLength({ max: 150 }).withMessage('Contact : 150 caractères maximum'),
    body('ue_id').optional({ nullable: true }).isInt({ min: 1 }),
    body('sujet_id').optional({ nullable: true }).isInt({ min: 1 }),
    body('site_web').optional(),
  ],
  validate,
  controller.creerDemande
);

// Admin : consultation et traitement
router.get('/', verifyToken, authorize('admin'), [
  query('statut').optional().isIn(['nouvelle', 'en_cours', 'traitee', 'rejetee']),
  query('type').optional().isIn(['sujet_manquant', 'signalement', 'cours_demande', 'probleme', 'amelioration', 'recuperation_compte']),
], validate, controller.listerDemandes);

router.get('/compteurs', verifyToken, authorize('admin'), [
  query('type').optional().isIn(['sujet_manquant', 'signalement', 'cours_demande', 'probleme', 'amelioration', 'recuperation_compte']),
], validate, controller.compteurs);

router.patch('/:id/statut', verifyToken, authorize('admin'), [
  param('id').isInt({ min: 1 }),
  body('statut').isIn(['nouvelle', 'en_cours', 'traitee', 'rejetee']),
], validate, controller.changerStatut);

module.exports = router;
