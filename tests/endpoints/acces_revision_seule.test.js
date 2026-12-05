const request = require('supertest');
const app = require('../../src/app');
const { UE, Utilisateur, Cours, CoursDocument, Sujet } = require('../../src/models');

let adminTok; let etuTok; let etu; let coursId; let docId; let supportId; let sujetId;
const login = async (matricule, password) => (await request(app).post('/api/auth/login').send({ matricule, password })).body.data.accessToken;
const as = (m, url, tok) => request(app)[m](url).set('Authorization', `Bearer ${tok}`);

beforeAll(async () => {
  adminTok = await login('ADM-0001', 'Admin@1234');
  etuTok = await login('22FS0001', 'Student@1234');
  etu = await Utilisateur.findOne({ where: { matricule: '22FS0001' } });
  const ue = await UE.findOne({ where: { code: 'INF101' } });
  const ens = await Utilisateur.findOne({ where: { matricule: 'ENS-0001' } });
  const base = { type: 'pdf', ue_id: ue.id, enseignant_id: ens.id, cheminFichier: '/tmp/x.pdf', nomFichierOriginal: 'x.pdf', tailleFichier: 1, anneAcademique: '2026-2027', statut: 'publie' };
  const cours = await Cours.create({ ...base, titre: 'Cours limite', categorie: 'cours' });
  coursId = cours.id;
  docId = (await CoursDocument.create({ cours_id: cours.id, cheminFichier: '/tmp/x.pdf', nomFichierOriginal: 'x.pdf', tailleFichier: 1 })).id;
  supportId = (await Cours.create({ ...base, titre: 'Support limite', categorie: 'support' })).id;
  sujetId = (await Sujet.findOne()).id;
});

describe("Accès limité aux supports de révision", () => {
  test('un étudiant sans limite voit cours et sujets', async () => {
    expect((await as('get', '/api/v1/cours', etuTok)).body.data.some((c) => c.id === coursId)).toBe(true);
    expect((await as('get', `/api/v1/sujets/${sujetId}`, etuTok)).status).toBe(200);
  });

  test("l'admin limite l'étudiant, et le compte reste actif", async () => {
    const res = await as('patch', `/api/v1/users/${etu.id}/acces`, adminTok).send({ revision_seule: true });
    expect(res.status).toBe(200);
    expect(res.body.data.acces_revision_seule).toBe(true);
    expect((await as('get', '/api/v1/auth/me', etuTok)).status).toBe(200);
  });

  test('la liste des cours ne contient que des supports', async () => {
    const res = await as('get', '/api/v1/cours?categorie=tous', etuTok);
    expect(res.status).toBe(200);
    expect(res.body.data.every((c) => c.categorie === 'support')).toBe(true);
    expect(res.body.data.some((c) => c.id === supportId)).toBe(true);
  });

  test("les sujets sont vides, le détail d'un sujet et d'un cours est refusé", async () => {
    const liste = await as('get', '/api/v1/sujets', etuTok);
    expect(liste.body.data).toEqual([]);
    expect((await as('get', `/api/v1/sujets/${sujetId}`, etuTok)).status).toBe(403);
    expect((await as('get', `/api/v1/cours/${coursId}`, etuTok)).status).toBe(403);
    expect((await as('get', `/api/v1/cours/${supportId}`, etuTok)).status).not.toBe(403);
  });

  test('la recherche ne renvoie ni cours ni sujets', async () => {
    const res = await as('get', '/api/v1/search/documents?niveau=L1', etuTok);
    expect(res.status).toBe(200);
    expect(res.body.data.documents).toEqual([]);
  });

  test("le téléchargement d'un cours ou d'un sujet répond ACCES_LIMITE", async () => {
    const cours = await as('get', `/api/v1/search/documents/telecharger?type=cours&id=${coursId}&document_id=${docId}`, etuTok);
    expect(cours.status).toBe(403);
    expect(cours.body.code).toBe('ACCES_LIMITE');
    const sujet = await as('get', `/api/v1/search/documents/telecharger?type=sujet&id=${sujetId}`, etuTok);
    expect(sujet.status).toBe(403);
    expect(sujet.body.code).toBe('ACCES_LIMITE');
    expect((await as('get', `/api/v1/sujets/${sujetId}/telecharger`, etuTok)).body.code).toBe('ACCES_LIMITE');
  });

  test('un non-admin ne peut pas régler cet accès', async () => {
    expect((await as('patch', `/api/v1/users/${etu.id}/acces`, etuTok).send({ revision_seule: false })).status).toBe(403);
  });

  test('refuse un compte non étudiant et une valeur invalide', async () => {
    const ens = await Utilisateur.findOne({ where: { matricule: 'ENS-0001' } });
    expect((await as('patch', `/api/v1/users/${ens.id}/acces`, adminTok).send({ revision_seule: true })).status).toBe(400);
    expect((await as('patch', `/api/v1/users/${etu.id}/acces`, adminTok).send({ revision_seule: 'oui' })).status).toBe(400);
    expect((await as('patch', '/api/v1/users/999999/acces', adminTok).send({ revision_seule: true })).status).toBe(404);
  });

  test('la liste admin des utilisateurs expose le réglage', async () => {
    const res = await as('get', '/api/v1/users?search=22FS0001', adminTok);
    expect(res.body.data[0].accesRevisionSeule).toBe(true);
  });

  test("l'admin rétablit l'accès complet", async () => {
    expect((await as('patch', `/api/v1/users/${etu.id}/acces`, adminTok).send({ revision_seule: false })).status).toBe(200);
    expect((await as('get', '/api/v1/cours', etuTok)).body.data.some((c) => c.id === coursId)).toBe(true);
    expect((await as('get', `/api/v1/sujets/${sujetId}`, etuTok)).status).toBe(200);
  });
});
