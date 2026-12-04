const router = require('express').Router();
const { body } = require('express-validator');
const controller = require('./classement.controller');
const { verifyToken } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');

router.use(verifyToken);

router.get('/', controller.lister);
router.get('/badges', controller.badges);
router.patch('/visibilite',
  body('visible').isBoolean({ strict: true }).withMessage('visible doit être vrai ou faux'),
  validate, controller.visibilite);
router.post('/sessions', controller.sessionUnique);
router.post('/sessions/lot', controller.sessionsEnLot);

module.exports = router;
