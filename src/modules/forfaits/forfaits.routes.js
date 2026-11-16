const router = require('express').Router();
const { param } = require('express-validator');
const controller = require('./forfaits.controller');
const optionalAuth = require('../../middlewares/optionalAuth');
const { verifyToken, authorize } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');

router.get('/', optionalAuth, controller.lister);
router.get('/moi', verifyToken, controller.moi);

router.use(verifyToken, authorize('admin'));
router.get('/admin', controller.etat);
router.patch('/reglage', controller.reglage);
router.get('/abonnements', controller.abonnements);
router.post('/abonnements', controller.accorder);
router.patch('/abonnements/:id/annuler', param('id').isInt({ min: 1 }).withMessage('Identifiant invalide'), validate, controller.annuler);
router.patch('/:code', param('code').isIn(['cours', 'sujets', 'supports']).withMessage('Code de forfait invalide'), validate, controller.modifier);

module.exports = router;
