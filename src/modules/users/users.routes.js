// src/modules/users/users.routes.js
const router     = require('express').Router();
const { body }   = require('express-validator');
const controller = require('./users.controller');
const { verifyToken, authorize, ownerOrAdmin } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');

router.use(verifyToken);

// Admin : gestion complète des utilisateurs
router.get('/',    authorize('admin'), controller.listerUtilisateurs);
router.get('/:id', authorize('admin'), controller.getUtilisateur);

router.post('/',
  authorize('admin'),
  [
    body('matricule').trim().notEmpty(),
    body('nom').trim().notEmpty(),
    body('prenom').trim().notEmpty(),
    body('role').isIn(['etudiant','enseignant','admin','super_admin']),
    body('filiere_id').optional().isInt(),
    body('niveau').optional().isIn(['L1','L2','L3','M1','M2']),
    body('email').optional().isEmail(),
  ],
  validate,
  controller.creerUtilisateur
);

router.put('/:id', authorize('admin'),
  [
    body('email').optional({ values: 'falsy' }).isEmail(),
    body('niveau').optional({ values: 'falsy' }).isIn(['L1','L2','L3','M1','M2']),
    body('filiere_id').optional({ values: 'falsy' }).isInt(),
    body('matricule').optional().trim().notEmpty(),
  ],
  validate,
  controller.modifierUtilisateur
);
router.patch('/:id/statut', authorize('admin'),
  [body('statut').isIn(['actif','en_attente','suspendu'])],
  validate,
  controller.changerStatut
);
router.patch('/:id/acces', authorize('admin'),
  [body('revision_seule').isBoolean({ strict: true }).withMessage('revision_seule doit être vrai ou faux')],
  validate,
  controller.changerAcces
);
router.patch('/:id/role', authorize('admin'),
  [body('role').isIn(['etudiant','enseignant','admin','super_admin'])],
  validate,
  controller.changerRole
);
router.delete('/:id',      authorize('admin'), controller.supprimerUtilisateur);

module.exports = router;
