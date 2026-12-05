// src/modules/classement/classement.controller.js
// Classement des étudiants d'une même filière et d'un même niveau, sessions de révision et badges.

const { QueryTypes, UniqueConstraintError } = require('sequelize');
const { sequelize, Utilisateur, SessionRevision } = require('../../models');
const { success, created, error } = require('../../utils/apiResponse');
const { pointsDeSession, series, evaluer, codesObtenus, CATALOGUE } = require('./badges');

const FUSEAU = 'Africa/Douala';
const PERIODES = { semaine: 7, mois: 30 };
const MAX_LOT = 50;
const MAX_RETARD_JOURS = 30; // une session terminée hors connexion peut être envoyée jusqu'à 30 jours après

const jourDouala = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSEAU }).format(date);

const depuisPeriode = (periode) => (PERIODES[periode] ? new Date(Date.now() - PERIODES[periode] * 86400000) : new Date(0));

// Étudiants visibles d'un groupe, triés par points. Les ex æquo gardent le même rang.
const classementDuGroupe = async (filiereId, niveau, depuis) => {
  const lignes = await sequelize.query(
    `SELECT u.id, u.nom, u.prenom,
            COALESCE(SUM(s.points), 0)::int AS points,
            COUNT(s.id)::int AS sessions,
            ROUND(AVG(s.score))::int AS moyenne
       FROM utilisateurs u
       JOIN sessions_revision s ON s.utilisateur_id = u.id AND s.termine_le >= :depuis
      WHERE u.role = 'etudiant' AND u.statut = 'actif' AND u.classement_visible = true
        AND u.filiere_id = :filiereId AND u.niveau = :niveau
      GROUP BY u.id, u.nom, u.prenom
      ORDER BY points DESC, moyenne DESC, sessions DESC, u.id ASC`,
    { replacements: { depuis, filiereId, niveau }, type: QueryTypes.SELECT }
  );
  let rangPrecedent = 0;
  return lignes.map((l, i) => {
    const rang = i > 0 && l.points === lignes[i - 1].points ? rangPrecedent : i + 1;
    rangPrecedent = rang;
    return { ...l, rang };
  });
};

const statsDe = async (utilisateurId) => {
  const [agg] = await sequelize.query(
    `SELECT COUNT(*)::int AS sessions,
            COALESCE(SUM(nb_justes), 0)::int AS bonnes_reponses,
            COUNT(DISTINCT support_ref)::int AS supports,
            COALESCE(ROUND(AVG(score)), 0)::int AS moyenne,
            COALESCE(SUM(points), 0)::int AS points,
            BOOL_OR(nb_questions >= 10 AND nb_fausses = 0 AND nb_sans_reponse = 0) AS sans_faute
       FROM sessions_revision WHERE utilisateur_id = :id`,
    { replacements: { id: utilisateurId }, type: QueryTypes.SELECT }
  );
  const jours = await sequelize.query(
    `SELECT DISTINCT to_char(termine_le AT TIME ZONE :fuseau, 'YYYY-MM-DD') AS jour
       FROM sessions_revision WHERE utilisateur_id = :id`,
    { replacements: { id: utilisateurId, fuseau: FUSEAU }, type: QueryTypes.SELECT }
  );
  const { meilleure, enCours } = series(jours.map((j) => j.jour), jourDouala());
  return { ...agg, sans_faute: !!agg.sans_faute, meilleure_serie: meilleure, serie_en_cours: enCours };
};

// Statistiques + rang (tout le temps) : base de l'évaluation des badges
const statsAvecRang = async (utilisateur) => {
  const stats = await statsDe(utilisateur.id);
  let rang = null;
  let totalClasses = 0;
  if (utilisateur.role === 'etudiant' && utilisateur.classementVisible && utilisateur.filiere_id && utilisateur.niveau) {
    const liste = await classementDuGroupe(utilisateur.filiere_id, utilisateur.niveau, new Date(0));
    totalClasses = liste.length;
    rang = liste.find((l) => l.id === utilisateur.id)?.rang ?? null;
  }
  return { ...stats, rang, total_classes: totalClasses };
};

const chargerUtilisateur = (id) => Utilisateur.findByPk(id, {
  attributes: ['id', 'nom', 'prenom', 'role', 'statut', 'filiere_id', 'niveau', 'classementVisible'],
  include: [{ association: 'filiere', attributes: ['id', 'nom', 'code', 'ecole_id'], include: [{ association: 'ecole', attributes: ['id', 'ecole'], required: false }], required: false }],
});

// ──────────────────────────────────────────────────────────────────
//  GET /classement?periode=semaine|mois|tout&page=1&limit=50
// ──────────────────────────────────────────────────────────────────
const lister = async (req, res, next) => {
  try {
    const utilisateur = await chargerUtilisateur(req.user.id);
    if (!utilisateur.filiere_id || !utilisateur.niveau) {
      return error(res, 'Renseignez votre filière et votre niveau pour voir le classement.', 400);
    }
    const periode = PERIODES[req.query.periode] ? req.query.periode : 'tout';
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);

    const liste = await classementDuGroupe(utilisateur.filiere_id, utilisateur.niveau, depuisPeriode(periode));
    const [{ total }] = await sequelize.query(
      `SELECT COUNT(*)::int AS total FROM utilisateurs
        WHERE role = 'etudiant' AND statut = 'actif' AND filiere_id = :f AND niveau = :n`,
      { replacements: { f: utilisateur.filiere_id, n: utilisateur.niveau }, type: QueryTypes.SELECT }
    );

    const moiLigne = liste.find((l) => l.id === utilisateur.id);
    const peutEtreClasse = utilisateur.role === 'etudiant';
    const morceau = liste.slice((page - 1) * limit, page * limit);

    return success(res, {
      groupe: {
        filiere: utilisateur.filiere ? { id: utilisateur.filiere.id, nom: utilisateur.filiere.nom, code: utilisateur.filiere.code } : null,
        ecole: utilisateur.filiere?.ecole?.ecole ?? null,
        niveau: utilisateur.niveau,
        total_etudiants: total,
        total_classes: liste.length,
      },
      periode,
      moi: {
        classe: peutEtreClasse && utilisateur.classementVisible,
        visible: utilisateur.classementVisible,
        rang: moiLigne?.rang ?? null,
        points: moiLigne?.points ?? 0,
        sessions: moiLigne?.sessions ?? 0,
        moyenne: moiLigne?.moyenne ?? null,
      },
      classement: morceau.map((l) => ({
        rang: l.rang, id: l.id, nom: l.nom, prenom: l.prenom,
        points: l.points, sessions: l.sessions, moyenne: l.moyenne, est_moi: l.id === utilisateur.id,
      })),
      pagination: { page, limit, total: liste.length, totalPages: Math.ceil(liste.length / limit), hasNext: page * limit < liste.length, hasPrev: page > 1 },
    }, 'Classement');
  } catch (err) { next(err); }
};

// ──────────────────────────────────────────────────────────────────
//  PATCH /classement/visibilite  { visible: boolean }
// ──────────────────────────────────────────────────────────────────
const visibilite = async (req, res, next) => {
  try {
    await Utilisateur.update({ classementVisible: req.body.visible }, { where: { id: req.user.id } });
    return success(res, { classement_visible: req.body.visible }, req.body.visible ? 'Vous apparaissez dans le classement' : 'Vous n\'apparaissez plus dans le classement');
  } catch (err) { next(err); }
};

// ──────────────────────────────────────────────────────────────────
//  Enregistrement d'une session (rejouable grâce à client_id)
// ──────────────────────────────────────────────────────────────────
const enregistrer = async (utilisateurId, d) => {
  const existante = await SessionRevision.findOne({ where: { utilisateur_id: utilisateurId, client_id: d.client_id } });
  if (existante) return { session: existante, deja_enregistree: true };

  const termine = d.termine_le ? new Date(d.termine_le) : new Date();
  const [{ n }] = await sequelize.query(
    `SELECT COUNT(*)::int AS n FROM sessions_revision
      WHERE utilisateur_id = :id AND support_ref = :ref AND points > 0
        AND (termine_le AT TIME ZONE :fuseau)::date = (CAST(:termine AS timestamptz) AT TIME ZONE :fuseau)::date`,
    { replacements: { id: utilisateurId, ref: d.support_ref, fuseau: FUSEAU, termine: termine.toISOString() }, type: QueryTypes.SELECT }
  );
  const score = Math.round((100 * d.nb_justes) / d.nb_questions);
  try {
    const session = await SessionRevision.create({
      utilisateur_id: utilisateurId, client_id: d.client_id, support_ref: d.support_ref, titre: d.titre, mode: d.mode,
      nb_questions: d.nb_questions, nb_justes: d.nb_justes, nb_fausses: d.nb_fausses, nb_sans_reponse: d.nb_sans_reponse,
      score, points: pointsDeSession(d, n), duree_secondes: d.duree_secondes ?? null, termine_le: termine,
    });
    return { session, deja_enregistree: false };
  } catch (err) {
    if (err instanceof UniqueConstraintError) {
      return { session: await SessionRevision.findOne({ where: { utilisateur_id: utilisateurId, client_id: d.client_id } }), deja_enregistree: true };
    }
    throw err;
  }
};

const fmtSession = ({ session, deja_enregistree }) => ({
  id: session.id, client_id: session.client_id, score: session.score, points: session.points, deja_enregistree,
});

// Contrôles communs à une session ; renvoie un message d'erreur ou null
const verifierSession = (s) => {
  if (!s || typeof s !== 'object') return 'Session invalide';
  if (!s.client_id || typeof s.client_id !== 'string' || s.client_id.length < 8 || s.client_id.length > 64) return 'client_id invalide (8 à 64 caractères)';
  if (!s.support_ref || typeof s.support_ref !== 'string' || s.support_ref.length > 120) return 'support_ref invalide';
  if (!s.titre || typeof s.titre !== 'string') return 'titre invalide';
  if (!['apprentissage', 'examen', 'rythme'].includes(s.mode)) return 'mode invalide (apprentissage, examen ou rythme)';
  const entiers = ['nb_questions', 'nb_justes', 'nb_fausses', 'nb_sans_reponse'];
  for (const c of entiers) if (!Number.isInteger(s[c]) || s[c] < 0) return `${c} doit être un entier positif`;
  if (s.nb_questions < 1 || s.nb_questions > 500) return 'nb_questions doit être entre 1 et 500';
  if (s.nb_justes + s.nb_fausses + s.nb_sans_reponse !== s.nb_questions) return 'justes + fausses + sans réponse doivent égaler nb_questions';
  if (s.duree_secondes != null && (!Number.isInteger(s.duree_secondes) || s.duree_secondes < 0 || s.duree_secondes > 86400)) return 'duree_secondes invalide';
  if (s.termine_le != null) {
    const t = new Date(s.termine_le);
    if (Number.isNaN(t.getTime())) return 'termine_le invalide';
    if (t.getTime() > Date.now() + 5 * 60000) return 'termine_le ne peut pas être dans le futur';
    if (t.getTime() < Date.now() - MAX_RETARD_JOURS * 86400000) return `termine_le trop ancien (${MAX_RETARD_JOURS} jours maximum)`;
  }
  return null;
};

const nouveauxBadges = async (utilisateurId, avant) => {
  const utilisateur = await chargerUtilisateur(utilisateurId);
  const apres = await statsAvecRang(utilisateur);
  const dejaObtenus = codesObtenus(avant);
  return evaluer(apres).filter((b) => b.obtenu && !dejaObtenus.has(b.code)).map(({ code, nom, description }) => ({ code, nom, description }));
};

// POST /classement/sessions
const sessionUnique = async (req, res, next) => {
  try {
    const message = verifierSession(req.body);
    if (message) return error(res, message, 400);
    const utilisateur = await chargerUtilisateur(req.user.id);
    const avant = await statsAvecRang(utilisateur);
    const resultat = await enregistrer(req.user.id, req.body);
    const badges = resultat.deja_enregistree ? [] : await nouveauxBadges(req.user.id, avant);
    return created(res, { session: fmtSession(resultat), nouveaux_badges: badges }, resultat.deja_enregistree ? 'Session déjà enregistrée' : 'Session enregistrée');
  } catch (err) { next(err); }
};

// POST /classement/sessions/lot  { sessions: [...] } : synchronisation après une période hors connexion
const sessionsEnLot = async (req, res, next) => {
  try {
    const { sessions } = req.body;
    if (!Array.isArray(sessions) || sessions.length < 1 || sessions.length > MAX_LOT) {
      return error(res, `sessions doit contenir de 1 à ${MAX_LOT} éléments`, 400);
    }
    const utilisateur = await chargerUtilisateur(req.user.id);
    const avant = await statsAvecRang(utilisateur);
    const resultats = [];
    let nouvelles = 0;
    for (const s of sessions) {
      const message = verifierSession(s);
      if (message) { resultats.push({ client_id: s?.client_id ?? null, erreur: message }); continue; }
      const r = await enregistrer(req.user.id, s);
      if (!r.deja_enregistree) nouvelles += 1;
      resultats.push(fmtSession(r));
    }
    const badges = nouvelles ? await nouveauxBadges(req.user.id, avant) : [];
    return created(res, { resultats, enregistrees: nouvelles, nouveaux_badges: badges }, 'Synchronisation terminée');
  } catch (err) { next(err); }
};

// ──────────────────────────────────────────────────────────────────
//  GET /classement/badges : mes statistiques et mes badges
// ──────────────────────────────────────────────────────────────────
const badges = async (req, res, next) => {
  try {
    const utilisateur = await chargerUtilisateur(req.user.id);
    const stats = await statsAvecRang(utilisateur);
    const liste = evaluer(stats);
    return success(res, {
      statistiques: {
        sessions: stats.sessions, bonnes_reponses: stats.bonnes_reponses, supports: stats.supports, moyenne: stats.moyenne,
        points: stats.points, serie_en_cours: stats.serie_en_cours, meilleure_serie: stats.meilleure_serie, rang: stats.rang,
      },
      obtenus: liste.filter((b) => b.obtenu).length,
      total: CATALOGUE.length,
      badges: liste,
    }, 'Badges');
  } catch (err) { next(err); }
};

module.exports = { lister, visibilite, sessionUnique, sessionsEnLot, badges };
