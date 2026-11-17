const router     = require('express').Router();
const { body, param } = require('express-validator');
const controller = require('./auth.controller');
const { validate }     = require('../../middlewares/validate');
const { verifyToken }  = require('../../middlewares/auth');

// Validation login
const loginRules = [
  body('matricule')
    .trim().notEmpty().withMessage('Le matricule est obligatoire')
    .isLength({ min: 4, max: 20 }).withMessage('Matricule invalide'),
  body('password')
    .notEmpty().withMessage('Le mot de passe est obligatoire')
    .isLength({ min: 4 }).withMessage('Mot de passe trop court'),
];

// Validation inscription publique (étudiants uniquement)
const registerRules = [
  body('matricule')
    .trim().toUpperCase()
    .matches(/^[A-Z0-9]{4,20}$/).withMessage('Matricule invalide (lettres et chiffres, 4 à 20 caractères)'),
  body('nom').trim().isLength({ min: 2, max: 80 }).withMessage('Le nom est obligatoire'),
  body('prenom').trim().isLength({ min: 2, max: 80 }).withMessage('Le prénom est obligatoire'),
  body('email').trim().isEmail().withMessage('Adresse e-mail invalide').normalizeEmail(),
  body('filiere_id').isInt({ min: 1 }).withMessage('Choisissez votre filière').toInt(),
  body('niveau').isIn(['L1', 'L2', 'L3', 'M1', 'M2']).withMessage('Choisissez votre niveau'),
  body('password')
    .isLength({ min: 8, max: 72 }).withMessage('Le mot de passe doit contenir 8 caractères minimum'),
];

// ── Routes publiques ──────────────────────────────────────────────
router.post('/login',   loginRules, validate, controller.login);
router.post('/register', registerRules, validate, controller.register);
router.post('/register/verifier',
  body('email').trim().isEmail().withMessage('Adresse e-mail invalide').normalizeEmail(),
  body('code').trim().matches(/^\d{6}$/).withMessage('Le code contient 6 chiffres'),
  validate, controller.verifierInscription);
router.post('/register/renvoyer',
  body('email').trim().isEmail().withMessage('Adresse e-mail invalide').normalizeEmail(),
  validate, controller.renvoyerCode);
router.post('/refresh', controller.refresh);

// ── Routes protégées ──────────────────────────────────────────────
router.post('/logout',           verifyToken, controller.logout);
router.get('/sessions',           verifyToken, controller.listerSessions);
router.delete('/sessions/:id',    verifyToken, param('id').isUUID().withMessage('Identifiant de session invalide'), validate, controller.revoquerSession);
router.get('/me',                verifyToken, controller.me);
router.patch('/me/notifications', verifyToken, controller.changerNotifications);
router.put('/change-password',   verifyToken, controller.changePassword);

module.exports = router;
