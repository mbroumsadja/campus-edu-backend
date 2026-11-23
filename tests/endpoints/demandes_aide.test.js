process.env.DEMANDE_RATE_LIMIT_MAX = process.env.DEMANDE_RATE_LIMIT_MAX || '50';
const request = require('supertest');
const app = require('../../src/app');

describe('Demandes d\'aide : problème, amélioration, récupération de compte', () => {
  let adminToken;
  beforeAll(async () => {
    adminToken = (await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' })).body.data.accessToken;
  });
  const envoyer = (b) => request(app).post('/api/demandes').send(b);

  it('enregistre un problème et une amélioration (visiteur)', async () => {
    expect((await envoyer({ type: 'probleme', message: 'Le téléchargement échoue sur mon téléphone.' })).status).toBe(201);
    expect((await envoyer({ type: 'amelioration', message: 'Ajouter un mode sombre sur la page de recherche.', contact: 'aline@exemple.com' })).status).toBe(201);
  });

  it('deux messages différents le même jour ne sont pas pris pour un doublon', async () => {
    const a = await envoyer({ type: 'probleme', message: 'Première panne rencontrée ce matin.' });
    const b = await envoyer({ type: 'probleme', message: 'Deuxième panne rencontrée ce soir.' });
    expect(a.body.data.id).not.toBe(b.body.data.id);
  });

  it('récupération de compte : matricule, nom et contact obligatoires', async () => {
    expect((await envoyer({ type: 'recuperation_compte', nom_etudiant: 'Awa Mbarga', contact: '690000000' })).status).toBe(400);
    expect((await envoyer({ type: 'recuperation_compte', matricule: '22fs0001', contact: '690000000' })).status).toBe(400);
    expect((await envoyer({ type: 'recuperation_compte', matricule: '22fs0001', nom_etudiant: 'Awa Mbarga' })).status).toBe(400);
    const ok = await envoyer({ type: 'recuperation_compte', matricule: '22fs0001', nom_etudiant: 'Awa Mbarga', contact: '690000000' });
    expect(ok.status).toBe(201);
  });

  it('l\'admin voit la demande de récupération avec le matricule', async () => {
    const r = await request(app).get('/api/demandes').query({ type: 'recuperation_compte' }).set('Authorization', `Bearer ${adminToken}`);
    expect(r.status).toBe(200);
    expect(r.body.data[0].message).toContain('Matricule : 22FS0001');
    expect(r.body.data[0].contact).toBe('690000000');
  });
});
