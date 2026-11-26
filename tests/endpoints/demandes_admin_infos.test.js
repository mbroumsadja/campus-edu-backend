const request = require('supertest');
const app = require('../../src/app');

describe('Demandes (admin) : informations complètes et compteurs', () => {
  let tok; let tokEtu;
  const A = (t) => ({ Authorization: `Bearer ${t}` });
  beforeAll(async () => {
    tok = (await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' })).body.data.accessToken;
    tokEtu = (await request(app).post('/api/auth/login').send({ matricule: '22FS0001', password: 'Student@1234' })).body.data.accessToken;
  });

  it('une demande de cours faite par un étudiant connecté expose auteur (filière, niveau), nom_cours, nom_etudiant', async () => {
    const c = await request(app).post('/api/demandes').set(A(tokEtu))
      .send({ type: 'cours_demande', nom_cours: 'Embryologie générale', nom_etudiant: 'Awa Test', contact: '690000000' });
    expect(c.status).toBe(201);
    const r = await request(app).get('/api/demandes?type=cours_demande').set(A(tok));
    const d = r.body.data.find((x) => x.nom_cours === 'Embryologie générale');
    expect(d).toBeTruthy();
    expect(d.nom_etudiant).toBe('Awa Test');
    expect(d.auteur.matricule).toBe('22FS0001');
    expect(d.auteur).toHaveProperty('niveau');
    expect(d.auteur.filiere).toHaveProperty('nom');
    expect(d.traitePar).toBeNull();
  });

  it('après changement de statut, traitePar est renseigné', async () => {
    const list = await request(app).get('/api/demandes?type=cours_demande').set(A(tok));
    const id = list.body.data[0].id;
    await request(app).patch(`/api/demandes/${id}/statut`).set(A(tok)).send({ statut: 'en_cours' });
    const r = await request(app).get('/api/demandes?type=cours_demande').set(A(tok));
    expect(r.body.data.find((x) => x.id === id).traitePar.matricule).toBe('ADM-0001');
  });

  it('GET /demandes/compteurs : par statut, filtre par type, réservé aux admins', async () => {
    const r = await request(app).get('/api/demandes/compteurs').set(A(tok));
    expect(r.status).toBe(200);
    expect(r.body.data.total).toBe(r.body.data.nouvelle + r.body.data.en_cours + r.body.data.traitee + r.body.data.rejetee);
    const c = await request(app).get('/api/demandes/compteurs?type=cours_demande').set(A(tok));
    expect(c.body.data.total).toBeGreaterThanOrEqual(1);
    expect((await request(app).get('/api/demandes/compteurs').set(A(tokEtu))).status).toBe(403);
    expect((await request(app).get('/api/demandes/compteurs?type=x').set(A(tok))).status).toBe(400);
  });
});
