// src/modules/search/search.routes.js
const router = require('express').Router();
const { verifyToken } = require('../../middlewares/auth');
const { rechercherDocuments, telechargerDocument } = require('./search.controller');

// Recherche et téléchargement réservés aux comptes connectés
router.get('/documents', verifyToken, rechercherDocuments);

router.get('/documents/telecharger', verifyToken, telechargerDocument); 

module.exports = router;