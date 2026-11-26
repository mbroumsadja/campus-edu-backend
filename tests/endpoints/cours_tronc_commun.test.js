const request = require('supertest');
const app = require('../../src/app');

// Reproduit exactement la requête envoyée par le formulaire admin (UploadCoursModal) :
// JSON avec ue_ids (nombres) et fichiers déjà envoyés sur Vercel Blob.
describe('Cours en tronc commun (POST /api/cours avec ue_ids)', () => {
  const { Filiere, UE, Cours, CoursDocument, Ecole } = require('../../src/models');
  let adminToken;
  let enseignantToken;
  let ueIds;

  const fichier = {
    url: 'https://abc123.public.blob.vercel-storage.com/cours/algo-chapitre-1.pdf',
    nomFichierOriginal: 'algo-chapitre-1.pdf',
    tailleFichier: 43 * 1024 * 1024,
  };

  const payload = (extra = {}) => ({
    titre: 'Mathématiques générales',
    description: '',
    type: 'pdf',
    anneAcademique: '2026-2027',
    fichiers: [fichier],
    ...extra,
  });

  beforeAll(async () => {
    const a = await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' });
    adminToken = a.body.data.accessToken;
    const e = await request(app).post('/api/auth/login').send({ matricule: 'ENS-0001', password: 'Ens@1234' });
    enseignantToken = e.body.data.accessToken;

    // Trois filières, une UE L1/S1 dans chacune
    const ecole = await Ecole.findOne();
    ueIds = [];
    for (const code of ['MAT', 'PHY', 'CHI']) {
      const filiere = await Filiere.create({ code, nom: `Filière ${code}`, ecole_id: ecole.id, actif: true });
      const ue = await UE.create({
        code: `${code}101`, intitule: `Maths ${code}`, niveau: 'L1', semestre: 'S1',
        credits: 4, actif: true, filiere_id: filiere.id,
      });
      ueIds.push(ue.id);
    }
  });

  it('crée une copie par UE avec les mêmes fichiers (admin)', async () => {
    const res = await request(app).post('/api/cours')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload({ ue_ids: ueIds }));

    expect(res.status).toBe(201);
    expect(res.body.data.total).toBe(3);

    const copies = await Cours.findAll({ where: { titre: 'Mathématiques générales' } });
    expect(copies).toHaveLength(3);
    const docs = await CoursDocument.findAll({ where: { cours_id: copies.map((c) => c.id) } });
    expect(docs).toHaveLength(3);
    expect(new Set(docs.map((d) => d.cheminFichier)).size).toBe(1);
  });

  it('ignore les doublons dans ue_ids', async () => {
    const res = await request(app).post('/api/cours')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload({ titre: 'Doublons ue_ids', ue_ids: [ueIds[0], ueIds[0], ueIds[1]] }));

    expect(res.status).toBe(201);
    expect(res.body.data.total).toBe(2);
  });

  it('refuse un enseignant (403)', async () => {
    const res = await request(app).post('/api/cours')
      .set('Authorization', `Bearer ${enseignantToken}`)
      .send(payload({ titre: 'Tronc enseignant', ue_ids: ueIds }));

    expect(res.status).toBe(403);
  });

  it('refuse une UE inconnue sans rien enregistrer (404)', async () => {
    const res = await request(app).post('/api/cours')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload({ titre: 'UE inconnue', ue_ids: [ueIds[0], 999999] }));

    expect(res.status).toBe(404);
    expect(await Cours.count({ where: { titre: 'UE inconnue' } })).toBe(0);
  });

  it('refuse une liste d\'UE vide (400)', async () => {
    const res = await request(app).post('/api/cours')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload({ titre: 'Liste vide', ue_ids: [] }));

    expect(res.status).toBe(400);
  });
});
