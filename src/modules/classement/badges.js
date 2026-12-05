// src/modules/classement/badges.js
// Catalogue des badges et règles de points. Les badges ne sont pas stockés :
// ils se déduisent des sessions de révision, donc une règle modifiée s'applique à tous.

const MIN_QUESTIONS_POINTS = 5;      // en dessous, la session est enregistrée mais ne rapporte rien
const MAX_SESSIONS_POINTS_JOUR = 3;  // par support et par jour, au-delà la session ne rapporte plus
const COEF_MODE = { apprentissage: 1, rythme: 1, examen: 1.5 };

// Points d'une session : 1 point par bonne réponse, ×1,5 en mode examen (arrondi).
const pointsDeSession = ({ mode, nb_questions, nb_justes }, sessionsDuJour = 0) => {
  if (nb_questions < MIN_QUESTIONS_POINTS) return 0;
  if (sessionsDuJour >= MAX_SESSIONS_POINTS_JOUR) return 0;
  return Math.round(nb_justes * (COEF_MODE[mode] ?? 1));
};

// Série en jours consécutifs : meilleure série jamais atteinte et série en cours.
// `jours` : dates distinctes 'YYYY-MM-DD' (fuseau du Cameroun), `aujourdhui` au même format.
const series = (jours, aujourdhui) => {
  const tri = [...new Set(jours)].sort();
  const jourPrecedent = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  let meilleure = 0;
  let courante = 0;
  for (const d of tri) {
    courante = tri.includes(jourPrecedent(d)) ? courante + 1 : 1;
    if (courante > meilleure) meilleure = courante;
  }
  // La série en cours compte tant qu'elle va jusqu'à aujourd'hui ou hier
  let enCours = 0;
  let d = tri.includes(aujourdhui) ? aujourdhui : jourPrecedent(aujourdhui);
  while (tri.includes(d)) { enCours += 1; d = jourPrecedent(d); }
  return { meilleure, enCours };
};

// stats : { sessions, bonnes_reponses, supports, moyenne, sans_faute, meilleure_serie, rang, total_classes }
const CATALOGUE = [
  { code: 'premiere_revision', nom: 'Première révision', description: 'Terminer une première session de QCM.',
    mesure: (s) => s.sessions, objectif: 1 },
  { code: 'regulier', nom: 'Régulier', description: 'Terminer 10 sessions de QCM.',
    mesure: (s) => s.sessions, objectif: 10 },
  { code: 'serie_3', nom: 'Assidu', description: 'Réviser 3 jours de suite.',
    mesure: (s) => s.meilleure_serie, objectif: 3 },
  { code: 'serie_7', nom: 'Une semaine de suite', description: 'Réviser 7 jours de suite.',
    mesure: (s) => s.meilleure_serie, objectif: 7 },
  { code: 'cent_bonnes', nom: '100 bonnes réponses', description: 'Cumuler 100 bonnes réponses.',
    mesure: (s) => s.bonnes_reponses, objectif: 100 },
  { code: 'cinq_cents_bonnes', nom: '500 bonnes réponses', description: 'Cumuler 500 bonnes réponses.',
    mesure: (s) => s.bonnes_reponses, objectif: 500 },
  { code: 'sans_faute', nom: 'Sans faute', description: 'Réussir une session d\'au moins 10 questions sans aucune erreur.',
    mesure: (s) => (s.sans_faute ? 1 : 0), objectif: 1 },
  { code: 'explorateur', nom: 'Explorateur', description: 'Réviser 5 supports différents.',
    mesure: (s) => s.supports, objectif: 5 },
  { code: 'expert', nom: 'Expert', description: 'Garder au moins 80 % de moyenne après 10 sessions.',
    mesure: (s) => (s.sessions >= 10 && s.moyenne >= 80 ? 1 : 0), objectif: 1 },
  { code: 'podium', nom: 'Sur le podium', description: 'Être dans les 3 premiers de sa filière et de son niveau.',
    mesure: (s) => (s.rang && s.rang <= 3 && s.total_classes >= 3 ? 1 : 0), objectif: 1 },
  { code: 'premier', nom: 'Premier de la classe', description: 'Être premier de sa filière et de son niveau.',
    mesure: (s) => (s.rang === 1 && s.total_classes >= 3 ? 1 : 0), objectif: 1 },
];

const evaluer = (stats) => CATALOGUE.map((b) => {
  const actuel = Math.min(b.mesure(stats), b.objectif);
  return { code: b.code, nom: b.nom, description: b.description, obtenu: actuel >= b.objectif, progression: { actuel, objectif: b.objectif } };
});

const codesObtenus = (stats) => new Set(evaluer(stats).filter((b) => b.obtenu).map((b) => b.code));

module.exports = { MIN_QUESTIONS_POINTS, MAX_SESSIONS_POINTS_JOUR, COEF_MODE, pointsDeSession, series, CATALOGUE, evaluer, codesObtenus };
