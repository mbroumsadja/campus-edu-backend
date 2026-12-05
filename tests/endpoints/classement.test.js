const request = require('supertest');
const bcrypt = require('bcryptjs');
const app = require('../../src/app');
const { Utilisateur, Filiere, Ecole, SessionRevision } = require('../../src/models');
const { pointsDeSession, series, evaluer } = require('../../src/modules/classement/badges');

let tok1; let tok2; let tokAdmin; let tokAutre; let etu1; let etu2;
const login = async (matricule, password) => (await request(app).post('/api/auth/login').send({ matricule, password })).body.data.accessToken;
const api = (m, url, tok) => request(app)[m](url).set('Authorization', `Bearer ${tok}`);
let n = 0;
const session = (o = {}) => ({
  client_id: `client-${Date.now()}-${n++}`, support_ref: 'support-1', titre: 'QCM Chap. 3', mode: 'apprentissage',
  nb_questions: 20, nb_justes: 15, nb_fausses: 3, nb_sans_reponse: 2, duree_secondes: 600, ...o,
});

beforeAll(async () => {
  tok1 = await login('22FS0001', 'Student@1234');
  tok2 = await login('22FS0002', 'Student2@1234');
  tokAdmin = await login('ADM-0001', 'Admin@1234');
  etu1 = await Utilisateur.findOne({ where: { matricule: '22FS0001' } });
  etu2 = await Utilisateur.findOne({ where: { matricule: '22FS0002' } });
  // Un étudiant d'une autre filière et du même niveau : il ne doit jamais apparaître
  const ecole = await Ecole.findOne();
  const autreFiliere = await Filiere.create({ code: 'MAT', nom: 'Mathématiques', departement: 'Mathématiques', actif: true, ecole_id: ecole.id });
  await Utilisateur.create({ matricule: '22FS0099', nom: 'Autre', prenom: 'Filiere', email: 'autre@uniportal.cm', password: await bcrypt.hash('Autre@1234', 12), role: 'etudiant', statut: 'actif', niveau: 'L1', filiere_id: autreFiliere.id });
  tokAutre = await login('22FS0099', 'Autre@1234');
  await SessionRevision.destroy({ where: {} });
});

describe('Règles de points et de badges (sans base)', () => {
  test('1 point par bonne réponse, ×1,5 en examen, rien sous 5 questions ni après 3 sessions du jour', () => {
    expect(pointsDeSession({ mode: 'apprentissage', nb_questions: 20, nb_justes: 15 })).toBe(15);
    expect(pointsDeSession({ mode: 'examen', nb_questions: 20, nb_justes: 15 })).toBe(23);
    expect(pointsDeSession({ mode: 'rythme', nb_questions: 4, nb_justes: 4 })).toBe(0);
    expect(pointsDeSession({ mode: 'apprentissage', nb_questions: 20, nb_justes: 15 }, 3)).toBe(0);
  });

  test('séries de jours consécutifs : meilleure série et série en cours', () => {
    const r = series(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-10', '2026-12-11'], '2026-12-11');
    expect(r).toEqual({ meilleure: 3, enCours: 2 });
    expect(series(['2026-12-01'], '2026-12-05').enCours).toBe(0);
    expect(series(['2026-12-04'], '2026-12-05').enCours).toBe(1);
  });

  test('un badge est obtenu quand son objectif est atteint', () => {
    const stats = { sessions: 10, bonnes_reponses: 120, supports: 2, moyenne: 85, sans_faute: false, meilleure_serie: 3, rang: 2, total_classes: 5 };
    const obtenus = evaluer(stats).filter((b) => b.obtenu).map((b) => b.code);
    expect(obtenus).toEqual(expect.arrayContaining(['premiere_revision', 'regulier', 'serie_3', 'cent_bonnes', 'expert', 'podium']));
    expect(obtenus).not.toEqual(expect.arrayContaining(['premier', 'sans_faute', 'explorateur']));
  });
});

describe('POST /classement/sessions', () => {
  test('exige un compte connecté', async () => {
    const res = await request(app).post('/api/v1/classement/sessions').send(session());
    expect(res.status).toBe(401);
  });

  test('enregistre une session, calcule le score et les points, donne le premier badge', async () => {
    const res = await api('post', '/api/v1/classement/sessions', tok1).send(session({ client_id: 'etu1-session-a' }));
    expect(res.status).toBe(201);
    expect(res.body.data.session).toMatchObject({ score: 75, points: 15, deja_enregistree: false });
    expect(res.body.data.nouveaux_badges.map((b) => b.code)).toContain('premiere_revision');
  });

  test('rejouer le même client_id ne crée pas de doublon et ne rapporte rien de plus', async () => {
    const res = await api('post', '/api/v1/classement/sessions', tok1).send(session({ client_id: 'etu1-session-a' }));
    expect(res.status).toBe(201);
    expect(res.body.data.session.deja_enregistree).toBe(true);
    expect(res.body.data.nouveaux_badges).toEqual([]);
    expect(await SessionRevision.count({ where: { utilisateur_id: etu1.id } })).toBe(1);
  });

  test.each([
    ['totaux incohérents', { nb_justes: 19 }],
    ['mode inconnu', { mode: 'turbo' }],
    ['aucune question', { nb_questions: 0, nb_justes: 0, nb_fausses: 0, nb_sans_reponse: 0 }],
    ['date dans le futur', { termine_le: new Date(Date.now() + 3600000).toISOString() }],
    ['date trop ancienne', { termine_le: new Date(Date.now() - 40 * 86400000).toISOString() }],
    ['client_id trop court', { client_id: 'abc' }],
  ])('refuse : %s', async (_nom, surcharge) => {
    const res = await api('post', '/api/v1/classement/sessions', tok1).send(session(surcharge));
    expect(res.status).toBe(400);
  });

  test('la 4e session du jour sur le même support ne rapporte plus de points', async () => {
    const points = [];
    for (let i = 0; i < 4; i++) {
      const res = await api('post', '/api/v1/classement/sessions', tok2).send(session({ support_ref: 'support-plafond', nb_questions: 10, nb_justes: 10, nb_fausses: 0, nb_sans_reponse: 0 }));
      points.push(res.body.data.session.points);
    }
    expect(points).toEqual([10, 10, 10, 0]);
  });
});

describe('POST /classement/sessions/lot', () => {
  test('enregistre les sessions valides, signale les autres, et reste rejouable', async () => {
    const lot = [session({ client_id: 'lot-session-1', support_ref: 'support-lot' }), session({ client_id: 'lot-session-2', mode: 'inconnu' })];
    const res = await api('post', '/api/v1/classement/sessions/lot', tok1).send({ sessions: lot });
    expect(res.status).toBe(201);
    expect(res.body.data.enregistrees).toBe(1);
    expect(res.body.data.resultats[0]).toMatchObject({ client_id: 'lot-session-1', deja_enregistree: false });
    expect(res.body.data.resultats[1].erreur).toMatch(/mode/);
    const encore = await api('post', '/api/v1/classement/sessions/lot', tok1).send({ sessions: [lot[0]] });
    expect(encore.body.data.enregistrees).toBe(0);
  });

  test('refuse un lot vide ou de plus de 50 sessions', async () => {
    expect((await api('post', '/api/v1/classement/sessions/lot', tok1).send({ sessions: [] })).status).toBe(400);
    const trop = Array.from({ length: 51 }, () => session());
    expect((await api('post', '/api/v1/classement/sessions/lot', tok1).send({ sessions: trop })).status).toBe(400);
  });
});

describe('GET /classement', () => {
  test('exige un compte connecté', async () => {
    expect((await request(app).get('/api/v1/classement')).status).toBe(401);
  });

  test('classe les étudiants de la même filière et du même niveau, sans ceux des autres filières', async () => {
    await api('post', '/api/v1/classement/sessions', tokAutre).send(session({ support_ref: 'autre', nb_questions: 10, nb_justes: 10, nb_fausses: 0, nb_sans_reponse: 0 }));
    const res = await api('get', '/api/v1/classement', tok1);
    expect(res.status).toBe(200);
    const { classement, moi, groupe } = res.body.data;
    expect(groupe).toMatchObject({ niveau: 'L1', total_etudiants: 2, total_classes: 2 });
    expect(groupe.filiere.code).toBe('INF');
    expect(classement.map((l) => l.id)).not.toContain(undefined);
    expect(classement.map((l) => l.prenom)).not.toContain('Filiere');
    expect(classement.every((l, i) => i === 0 || classement[i - 1].points >= l.points)).toBe(true);
    expect(moi.classe).toBe(true);
    expect(classement.find((l) => l.est_moi).id).toBe(etu1.id);
    expect(JSON.stringify(res.body)).not.toMatch(/22FS00|matricule|email|password/i);
  });

  test('les points cumulés décident du rang, les ex æquo partagent le même rang', async () => {
    const res = await api('get', '/api/v1/classement', tok2);
    const { classement, moi } = res.body.data;
    // etu2 : 30 points (3 sessions de 10) ; etu1 : 15 + 15 = 30 points (session a + lot-1)
    expect(classement.map((l) => l.points)).toEqual([30, 30]);
    expect(classement.map((l) => l.rang)).toEqual([1, 1]);
    expect(moi).toMatchObject({ classe: true, rang: 1, points: 30 });
  });

  test('la période semaine ignore les sessions plus anciennes', async () => {
    await SessionRevision.update({ termine_le: new Date(Date.now() - 20 * 86400000) }, { where: { utilisateur_id: etu1.id } });
    const semaine = await api('get', '/api/v1/classement?periode=semaine', tok2);
    expect(semaine.body.data.classement.map((l) => l.id)).toEqual([etu2.id]);
    const mois = await api('get', '/api/v1/classement?periode=mois', tok2);
    expect(mois.body.data.classement).toHaveLength(2);
    const tout = await api('get', '/api/v1/classement', tok2);
    expect(tout.body.data.classement).toHaveLength(2);
  });

  test('la pagination découpe la liste', async () => {
    const res = await api('get', '/api/v1/classement?limit=1&page=2', tok2);
    expect(res.body.data.classement).toHaveLength(1);
    expect(res.body.data.pagination).toMatchObject({ page: 2, limit: 1, total: 2, hasNext: false, hasPrev: true });
  });

  test('un compte admin voit le classement de sa filière sans y être classé', async () => {
    await Utilisateur.update({ filiere_id: etu1.filiere_id, niveau: 'L1' }, { where: { matricule: 'ADM-0001' } });
    const res = await api('get', '/api/v1/classement', tokAdmin);
    expect(res.status).toBe(200);
    expect(res.body.data.moi.classe).toBe(false);
    expect(res.body.data.classement.some((l) => l.est_moi)).toBe(false);
  });

  test('sans filière ni niveau : 400 explicite', async () => {
    await Utilisateur.update({ filiere_id: null, niveau: null }, { where: { matricule: 'ADM-0001' } });
    const res = await api('get', '/api/v1/classement', tokAdmin);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/filière/);
  });
});

describe('PATCH /classement/visibilite', () => {
  test('se retirer du classement : plus listé, plus de rang, puis retour possible', async () => {
    const off = await api('patch', '/api/v1/classement/visibilite', tok1).send({ visible: false });
    expect(off.status).toBe(200);
    const vu = await api('get', '/api/v1/classement', tok2);
    expect(vu.body.data.classement.map((l) => l.id)).toEqual([etu2.id]);
    const moi = await api('get', '/api/v1/classement', tok1);
    expect(moi.body.data.moi).toMatchObject({ classe: false, visible: false, rang: null });
    await api('patch', '/api/v1/classement/visibilite', tok1).send({ visible: true });
    const retour = await api('get', '/api/v1/classement', tok2);
    expect(retour.body.data.classement).toHaveLength(2);
  });

  test('refuse une valeur qui n\'est pas un booléen', async () => {
    const res = await api('patch', '/api/v1/classement/visibilite', tok1).send({ visible: 'oui' });
    expect(res.status).toBe(400);
  });
});

describe('GET /classement/badges', () => {
  test('renvoie les statistiques, la progression et les badges obtenus', async () => {
    const res = await api('get', '/api/v1/classement/badges', tok2);
    expect(res.status).toBe(200);
    const { statistiques, badges, obtenus, total } = res.body.data;
    expect(statistiques).toMatchObject({ sessions: 4, bonnes_reponses: 40, supports: 1, points: 30 });
    expect(total).toBe(badges.length);
    expect(obtenus).toBe(badges.filter((b) => b.obtenu).length);
    const sansFaute = badges.find((b) => b.code === 'sans_faute');
    expect(sansFaute.obtenu).toBe(true);
    const explorateur = badges.find((b) => b.code === 'explorateur');
    expect(explorateur).toMatchObject({ obtenu: false, progression: { actuel: 1, objectif: 5 } });
  });

  test('exige un compte connecté', async () => {
    expect((await request(app).get('/api/v1/classement/badges')).status).toBe(401);
  });
});
