// src/modules/stats/stats.controller.js
// CE-21 : tableau de bord admin alimenté par les compteurs quotidiens (aucune lecture de lignes brutes).
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../models');
const { success, error } = require('../../utils/apiResponse');

const JOUR_RE = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d) => d.toISOString().slice(0, 10);

// GET /stats?depuis=AAAA-MM-JJ&jusqua=AAAA-MM-JJ  (30 derniers jours par défaut, 366 jours maximum)
const tableauDeBord = async (req, res, next) => {
  try {
    const jusqua = req.query.jusqua || iso(new Date());
    const depuis = req.query.depuis || iso(new Date(Date.now() - 29 * 86400000));
    if (!JOUR_RE.test(depuis) || !JOUR_RE.test(jusqua) || Number.isNaN(Date.parse(depuis)) || Number.isNaN(Date.parse(jusqua))) {
      return error(res, 'Dates invalides : format AAAA-MM-JJ.', 400);
    }
    if (depuis > jusqua) return error(res, '"depuis" doit précéder "jusqua".', 400);
    if ((Date.parse(jusqua) - Date.parse(depuis)) / 86400000 > 365) return error(res, 'Période limitée à 366 jours.', 400);

    const r = { replacements: { depuis, jusqua }, type: QueryTypes.SELECT };
    const [parJour, top, vides, [rech]] = await Promise.all([
      sequelize.query(`SELECT jour::text AS jour, sum(telechargements)::int AS telechargements
                         FROM stats_quotidiennes WHERE jour BETWEEN :depuis AND :jusqua GROUP BY jour ORDER BY jour`, r),
      // Un même document peut exister en plusieurs lignes (tronc commun : un cours par filière) :
      // on regroupe par type et par titre pour ne l'afficher qu'une fois, avec le cumul.
      sequelize.query(`SELECT type, min(id) AS id, sum(telechargements)::int AS telechargements,
                              titre, max(dernier_jour)::text AS dernier_jour
                         FROM (
                           SELECT s.type, s.cible_id AS id, sum(s.telechargements) AS telechargements,
                                  COALESCE(su.titre, c.titre) AS titre, max(s.jour) AS dernier_jour,
                                  lower(f_unaccent(trim(COALESCE(su.titre, c.titre, '#' || s.cible_id::text)))) AS cle
                             FROM stats_quotidiennes s
                             LEFT JOIN sujets su ON s.type = 'sujet' AND su.id = s.cible_id
                             LEFT JOIN cours c   ON s.type = 'cours'  AND c.id  = s.cible_id
                            WHERE s.jour BETWEEN :depuis AND :jusqua
                            GROUP BY s.type, s.cible_id, su.titre, c.titre
                         ) d
                        GROUP BY type, cle, titre
                        ORDER BY telechargements DESC, min(id) LIMIT 10`, r),
      // Termes regroupés sans tenir compte des accents ni de la casse
      sequelize.query(`SELECT min(terme) AS terme, sum(nb)::int AS nb, max(jour)::text AS dernier_jour FROM recherches_vides
                        WHERE jour BETWEEN :depuis AND :jusqua
                        GROUP BY lower(f_unaccent(terme)) ORDER BY nb DESC, min(terme) LIMIT 20`, r),
      sequelize.query(`SELECT COALESCE(sum(total), 0)::int AS total, COALESCE(sum(sans_resultat), 0)::int AS sans_resultat
                         FROM recherches_quotidiennes WHERE jour BETWEEN :depuis AND :jusqua`, r),
    ]);

    return success(res, {
      periode: { depuis, jusqua },
      total_telechargements: parJour.reduce((n, j) => n + j.telechargements, 0),
      par_jour: parJour,
      top_documents: top,
      recherches_sans_resultat: vides,
      recherches: {
        total: rech.total,
        sans_resultat: rech.sans_resultat,
        avec_resultat: rech.total - rech.sans_resultat,
        taux_reussite: rech.total ? Math.round(((rech.total - rech.sans_resultat) / rech.total) * 100) : null,
      },
    });
  } catch (err) { next(err); }
};

// GET /stats/a-traiter — compteurs des badges de l'admin (contenus à valider, demandes nouvelles)
const aTraiter = async (_req, res, next) => {
  try {
    const { Cours, Sujet, Demande } = require('../../models');
    const [cours, supports, sujets, demandes] = await Promise.all([
      Cours.count({ where: { statut: 'en_attente', categorie: 'cours' } }),
      Cours.count({ where: { statut: 'en_attente', categorie: 'support' } }),
      Sujet.count({ where: { statut: 'en_attente' } }),
      Demande.count({ where: { statut: 'nouvelle' } }),
    ]);
    return success(res, { cours_en_attente: cours, supports_en_attente: supports, sujets_en_attente: sujets, demandes_nouvelles: demandes });
  } catch (err) { next(err); }
};

// GET /stats/appareils — appareils qui utilisent l'application.
// Un appareil = une famille de sessions (connexion + rotations de son refresh token).
// « Connecté » = session valide ET activité réelle récente (last_used_at, rafraîchi à chaque requête authentifiée).
//   en_ligne : activité dans les 5 dernières minutes
//   actifs   : activité dans les 24 dernières heures (valeur historique du champ, utilisée par l'administration)
//   total    : tous les appareils connectés depuis le début
const appareils = async (_req, res, next) => {
  try {
    const valide = 'revoked_at IS NULL AND expires_at > now()';
    const [r] = await sequelize.query(
      `SELECT count(DISTINCT famille_id)::int AS total,
              (count(DISTINCT famille_id) FILTER (WHERE ${valide} AND last_used_at > now() - interval '5 minutes'))::int AS en_ligne,
              (count(DISTINCT famille_id) FILTER (WHERE ${valide} AND last_used_at > now() - interval '24 hours'))::int AS actifs_24h,
              (count(DISTINCT famille_id) FILTER (WHERE ${valide}))::int AS sessions_valides
         FROM sessions`,
      { type: QueryTypes.SELECT }
    );
    return success(res, { total: r.total, actifs: r.en_ligne, en_ligne: r.en_ligne, actifs_24h: r.actifs_24h, sessions_valides: r.sessions_valides });
  } catch (err) { next(err); }
};

module.exports = { tableauDeBord, aTraiter, appareils };
