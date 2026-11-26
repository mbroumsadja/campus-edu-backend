const request = require('supertest');
const app = require('../../src/app');

// File de validation : l'admin voit et télécharge les contenus en attente, les compteurs alimentent les badges.
describe('File de validation des contenus', () => {
  const { UE, Cours, CoursDocument, Sujet } = require('../../src/models');
  let adminToken;
  let ensToken;
  let ue;
  let cours;
  let sujet;

  beforeAll(async () => {
    const a = await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' });
    adminToken = a.body.data.accessToken;
    const e = await request(app).post('/api/auth/login').send({ matricule: 'ENS-0001', password: 'Ens@1234' });
    ensToken = e.body.data.accessToken;
    ue = await UE.findOne();
    cours = await Cours.create({
      titre: 'Cours à valider', type: 'pdf', statut: 'en_attente', anneAcademique: '2026-2027', ue_id: ue.id,
      cheminFichier: 'https://abc123.public.blob.vercel-storage.com/cours/a-valider.pdf', nomFichierOriginal: 'a-valider.pdf',
    });
    await CoursDocument.create({ cours_id: cours.id, cheminFichier: cours.cheminFichier, nomFichierOriginal: 'a-valider.pdf' });
    sujet = await Sujet.create({
      titre: 'Sujet à valider', type: 'partiel', session: 'normale', annee: 2026, statut: 'en_attente', ue_id: ue.id,
      cheminFichier: 'https://abc123.public.blob.vercel-storage.com/sujets/a-valider.pdf',
    });
  });

  it('l\'admin liste les cours et sujets en attente', async () => {
    const c = await request(app).get('/api/cours?statut=en_attente').set('Authorization', `Bearer ${adminToken}`);
    expect(c.body.data.some((x) => x.id === cours.id)).toBe(true);
    const s = await request(app).get('/api/sujets?statut=en_attente').set('Authorization', `Bearer ${adminToken}`);
    expect(s.body.data.some((x) => x.id === sujet.id)).toBe(true);
  });

  it('un enseignant ne peut pas lister les contenus en attente (filtre ignoré)', async () => {
    const c = await request(app).get('/api/cours?statut=en_attente').set('Authorization', `Bearer ${ensToken}`);
    expect(c.body.data.some((x) => x.id === cours.id)).toBe(false);
  });

  it('les compteurs des badges sont réservés à l\'admin', async () => {
    const ok = await request(app).get('/api/stats/a-traiter').set('Authorization', `Bearer ${adminToken}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.cours_en_attente).toBeGreaterThanOrEqual(1);
    expect(ok.body.data.sujets_en_attente).toBeGreaterThanOrEqual(1);
    expect(typeof ok.body.data.demandes_nouvelles).toBe('number');
    const ko = await request(app).get('/api/stats/a-traiter').set('Authorization', `Bearer ${ensToken}`);
    expect(ko.status).toBe(403);
  });

  it('valider ou rejeter : PATCH statut', async () => {
    const r = await request(app).patch(`/api/sujets/${sujet.id}/statut`).set('Authorization', `Bearer ${adminToken}`).send({ statut: 'publie' });
    expect(r.status).toBe(200);
    const k = await request(app).patch(`/api/cours/${cours.id}/statut`).set('Authorization', `Bearer ${adminToken}`).send({ statut: 'archive' });
    expect(k.status).toBe(200);
  });

  it('compte les appareils (admin seulement)', async () => {
    const ok = await request(app).get('/api/stats/appareils').set('Authorization', `Bearer ${adminToken}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.total).toBeGreaterThanOrEqual(2);
    expect(ok.body.data.actifs).toBeGreaterThanOrEqual(1);
    expect(ok.body.data.actifs).toBeLessThanOrEqual(ok.body.data.total);
    const ko = await request(app).get('/api/stats/appareils').set('Authorization', `Bearer ${ensToken}`);
    expect(ko.status).toBe(403);
  });
});
