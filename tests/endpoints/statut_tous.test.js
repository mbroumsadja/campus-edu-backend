const request = require('supertest');
const app = require('../../src/app');

describe('Admin : ?statut=tous', () => {
  const { Cours, Sujet, UE, Filiere, Ecole } = require('../../src/models');
  let h; let ueId;
  beforeAll(async () => {
    h = { Authorization: `Bearer ${(await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' })).body.data.accessToken}` };
    const ecole = await Ecole.findOne();
    const f = await Filiere.create({ code: 'ST1', nom: 'Filière ST', ecole_id: ecole.id, actif: true });
    ueId = (await UE.create({ code: 'STT101', intitule: 'UE statut', niveau: 'L1', semestre: 'S1', credits: 3, actif: true, filiere_id: f.id })).id;
    await Cours.create({ titre: 'Cours attente', type: 'pdf', cheminFichier: 'x.pdf', ue_id: ueId, enseignant_id: 1, statut: 'en_attente', anneAcademique: '2026-2027' });
    await Cours.create({ titre: 'Cours publié', type: 'pdf', cheminFichier: 'x.pdf', ue_id: ueId, enseignant_id: 1, statut: 'publie', anneAcademique: '2026-2027' });
  });
  const titres = (r) => r.body.data.map((c) => c.titre);

  it('par défaut, seuls les publiés', async () => {
    const r = await request(app).get('/api/cours').query({ ue_id: ueId }).set(h);
    expect(titres(r)).toEqual(['Cours publié']);
  });
  it('statut=tous garde les documents en attente visibles pour l\'admin', async () => {
    const r = await request(app).get('/api/cours').query({ ue_id: ueId, statut: 'tous' }).set(h);
    expect(titres(r).sort()).toEqual(['Cours attente', 'Cours publié']);
    expect(r.body.data.find((c) => c.titre === 'Cours attente').statut).toBe('en_attente');
  });
});
