const router = require('express').Router();
const { param } = require('express-validator');
const controller = require('./notifications.controller');
const { verifyToken, authorize } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');

router.use(verifyToken, authorize('admin'));

router.get('/etat', controller.etat);
router.get('/historique', controller.historique);
router.patch('/reglage', controller.reglage);
router.post('/test', controller.test);
router.post('/renvoyer/:coursId', param('coursId').isInt({ min: 1 }).withMessage('Identifiant invalide'), validate, controller.renvoyer);

module.exports = router;
