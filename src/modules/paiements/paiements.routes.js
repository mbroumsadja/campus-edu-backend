const router = require('express').Router();
const { param } = require('express-validator');
const controller = require('./paiements.controller');
const { verifyToken, authorize } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');

router.post('/webhook', controller.webhook);
router.post('/', verifyToken, controller.demarrer);
router.get('/admin', verifyToken, authorize('admin'), controller.lister);
router.post('/:id/verifier', verifyToken, authorize('admin'), param('id').isInt({ min: 1 }).withMessage('Identifiant invalide'), validate, controller.verifier);
router.get('/:id', verifyToken, param('id').isInt({ min: 1 }).withMessage('Identifiant invalide'), validate, controller.etat);

module.exports = router;
