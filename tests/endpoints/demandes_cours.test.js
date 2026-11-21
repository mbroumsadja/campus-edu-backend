process.env.DEMANDE_RATE_LIMIT_MAX = process.env.DEMANDE_RATE_LIMIT_MAX || '50';
const request = require('supertest');
const app = require('../../src/app');

describe('Demandes de cours (type cours_demande)', () => {
  let adminToken;
  let etuToken;

  beforeAll(async () => {
    const a = await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' });
    adminToken = a.body.data.accessToken;
  });

  it('enregistre le nom de l\'étudiant et du cours (visiteur)', async () => {
    const res = await request(app).post('/api/demandes')
      .send({ type: 'cours_demande', nom_etudiant: 'Awa Mbarga', nom_cours: 'Anatomie générale', contact: '690000000' });
    expect(res.status).toBe(201);
  });

  it('refuse sans nom de cours (400)', async () => {
    const res = await request(app).post('/api/demandes')
      .send({ type: 'cours_demande', nom_etudiant: 'Awa Mbarga' });
    expect(res.status).toBe(400);
  });

  it('refuse sans nom d\'étudiant pour un visiteur (400)', async () => {
    const res = await request(app).post('/api/demandes')
      .send({ type: 'cours_demande', nom_cours: 'Histologie' });
    expect(res.status).toBe(400);
  });

  it('refuse sans moyen de contact (400)', async () => {
    const res = await request(app).post('/api/demandes')
      .send({ type: 'cours_demande', nom_etudiant: 'Awa Mbarga', nom_cours: 'Physiologie' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/recontact/i);
  });

  it('refuse un contact qui n\'est ni un téléphone ni un e-mail (400)', async () => {
    const res = await request(app).post('/api/demandes')
      .send({ type: 'cours_demande', nom_etudiant: 'Awa', nom_cours: 'Physiologie', contact: 'abc' });
    expect(res.status).toBe(400);
  });

  it('accepte un e-mail et un numéro international', async () => {
    const a = await request(app).post('/api/demandes')
      .send({ type: 'cours_demande', nom_etudiant: 'Awa', nom_cours: 'Biochimie', contact: 'awa@example.com' });
    const b = await request(app).post('/api/demandes')
      .send({ type: 'cours_demande', nom_etudiant: 'Awa', nom_cours: 'Biophysique', contact: '+237 690 00 00 00' });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
  });

  it('l\'admin voit étudiant et cours dans la liste', async () => {
    const res = await request(app).get('/api/demandes?type=cours_demande')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    const d = res.body.data.find((x) => x.nom_cours === 'Anatomie générale');
    expect(d).toBeTruthy();
    expect(d.nom_etudiant).toBe('Awa Mbarga');
    expect(d.statut).toBe('nouvelle');
  });
});
