const router = require('express').Router();
const { param } = require('express-validator');
const controller = require('./paiements.controller');
const { verifyToken } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');

router.post('/webhook', controller.webhook);
router.post('/', verifyToken, controller.demarrer);
router.get('/:id', verifyToken, param('id').isInt({ min: 1 }).withMessage('Identifiant invalide'), validate, controller.etat);

module.exports = router;
