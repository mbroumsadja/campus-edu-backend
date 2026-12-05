// src/middlewares/auth.js
// Middlewares d'authentification et d'autorisation par rôle

const jwt              = require('jsonwebtoken');
const { Utilisateur, Session } = require('../models');
const { error }        = require('../utils/apiResponse');
const { sequelize }    = require('../models');

// Activité réelle d'un appareil : on rafraîchit last_used_at au plus une fois par minute et par appareil
const battementMs = () => Number(process.env.BATTEMENT_MS ?? 60000);
const dernierBattement = new Map();
const battement = (sid) => {
  const maintenant = Date.now();
  if (maintenant - (dernierBattement.get(sid) || 0) < battementMs()) return;
  dernierBattement.set(sid, maintenant);
  if (dernierBattement.size > 5000) dernierBattement.clear();
  sequelize.query(
    `UPDATE sessions SET last_used_at = now()
      WHERE famille_id = :sid AND revoked_at IS NULL
        AND (last_used_at IS NULL OR last_used_at < now() - make_interval(secs => :min))`,
    { replacements: { sid, min: Math.floor(battementMs() / 1000) } }
  ).catch(() => {});
};

// ──────────────────────────────────────────────────────────────────
//  verifyToken : vérifie le JWT dans l'en-tête Authorization
// ──────────────────────────────────────────────────────────────────
const verifyToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return error(res, 'Token d\'accès manquant', 401);
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Vérifier que l'utilisateur existe encore et est actif
    const utilisateur = await Utilisateur.findByPk(decoded.id, {
      attributes: ['id', 'matricule', 'nom', 'prenom', 'role', 'statut', 'filiere_id', 'niveau', 'accesRevisionSeule'],
    });

    if (!utilisateur) {
      return error(res, 'Utilisateur introuvable', 401);
    }

    if (utilisateur.statut === 'suspendu') {
      return error(res, 'Compte suspendu. Contactez l\'administration.', 403);
    }

    if (utilisateur.statut === 'en_attente') {
      return error(res, 'Compte en attente de validation.', 403);
    }

    // CE-12 : l'appareil a-t-il été déconnecté ? (jetons sans sid = anciens jetons, acceptés jusqu'à expiration)
    if (decoded.sid) {
      const session = await Session.findOne({ where: { famille_id: decoded.sid, revoked_at: null }, attributes: ['id'] });
      if (!session) return error(res, 'Session terminée. Veuillez vous reconnecter.', 401);
      req.sessionId = decoded.sid;
      battement(decoded.sid);
    }

    req.user = utilisateur;
    next();

  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return error(res, 'Session expirée. Veuillez vous reconnecter.', 401);
    }
    if (err.name === 'JsonWebTokenError') {
      return error(res, 'Token invalide.', 401);
    }
    return error(res, 'Erreur d\'authentification.', 500);
  }
};


// ──────────────────────────────────────────────────────────────────
//  authorize : vérifie que l'utilisateur a le(s) rôle(s) requis
// ──────────────────────────────────────────────────────────────────
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return error(res, 'Non authentifié.', 401);
    }

    // Le super_admin cumule tous les droits de l'admin
    const autorises = roles.includes('admin') ? [...roles, 'super_admin'] : roles;
    if (!autorises.includes(req.user.role)) {
      return error(res, `Accès refusé. Rôle requis : ${roles.join(' ou ')}.`, 403);
    }

    next();
  };
};


// ──────────────────────────────────────────────────────────────────
//  ownerOrAdmin : l'utilisateur peut accéder à sa propre ressource
//  OU à n'importe quelle ressource s'il est admin
// ──────────────────────────────────────────────────────────────────
const ownerOrAdmin = (paramIdField = 'id') => {
  return (req, res, next) => {
    const resourceId = parseInt(req.params[paramIdField]);
    const isOwner    = req.user.id === resourceId;
    const isAdmin    = ['admin', 'super_admin'].includes(req.user.role);

    if (!isOwner && !isAdmin) {
      return error(res, 'Accès refusé à cette ressource.', 403);
    }

    next();
  };
};

const canManageOwnedResource = (Model, ownerField = 'enseignant_id', paramName = 'id') => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return error(res, 'Non authentifié.', 401);
      }

      const resource = await Model.findByPk(req.params[paramName], {
        attributes: ['id', ownerField],
      });

      if (!resource) {
        return error(res, 'Ressource introuvable.', 404);
      }

      const isOwner = Number(resource[ownerField]) === Number(req.user.id);
      const isAdmin = ['admin', 'super_admin'].includes(req.user.role);

      if (!isOwner && !isAdmin) {
        return error(res, 'Accès refusé à cette ressource.', 403);
      }

      req.resource = resource;
      next();
    } catch (err) {
      next(err);
    }
  };
};

module.exports = { verifyToken, authorize, ownerOrAdmin, canManageOwnedResource };
