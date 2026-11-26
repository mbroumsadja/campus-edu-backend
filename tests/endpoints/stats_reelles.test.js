process.env.BATTEMENT_MS = '0';
// Statistiques réelles : pas de doublons, appareils réellement en ligne, volume de recherches
process.env.LOGIN_RATE_LIMIT_MAX = '1000';
process.env.DOWNLOAD_RATE_LIMIT_MAX = '1000';
const request = require('supertest');
const app = require('../../src/app');
const { sequelize, Sujet, UE, StatQuotidienne, RechercheVide, RechercheQuotidienne, Session } = require('../../src/models');

describe('Statistiques réelles', () => {
  let admin; let ue;
  beforeAll(async () => {
    ue = await UE.findOne({ where: { code: 'INF101' } });
    admin = (await request(app).post('/api/v1/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' })).body.data.accessToken;
  });
  beforeEach(async () => { await StatQuotidienne.destroy({ where: {} }); await RechercheVide.destroy({ where: {} }); await RechercheQuotidienne.destroy({ where: {} }); });
  const get = (url) => request(app).get(url).set('Authorization', `Bearer ${admin}`);

  it('un même document présent en deux lignes n\'apparaît qu\'une fois, avec le cumul', async () => {
    const mk = () => Sujet.create({ titre: 'Anatomie générale', type_epreuve: 'td', session: 'normale', annee_academique: '2024-2025', ue_id: ue.id, cheminFichier: `https://abc.public.blob.vercel-storage.com/${Math.random()}.pdf`, statut: 'publie' });
    const [a, b] = [await mk(), await mk()];
    await StatQuotidienne.bulkCreate([{ jour: '2026-11-20', type: 'sujet', cible_id: a.id, telechargements: 3 }, { jour: '2026-11-21', type: 'sujet', cible_id: b.id, telechargements: 4 }]);
    const res = await get('/api/v1/stats?depuis=2026-11-01&jusqua=2026-11-30');
    const lignes = res.body.data.top_documents.filter((d) => d.titre === 'Anatomie générale');
    expect(lignes).toHaveLength(1);
    expect(lignes[0].telechargements).toBe(7);
    expect(lignes[0].dernier_jour).toBe('2026-11-21');
  });

  it('les termes qui ne diffèrent que par les accents ou la casse sont regroupés', async () => {
    await RechercheVide.bulkCreate([{ jour: '2026-11-20', terme: 'embryologie', nb: 2 }, { jour: '2026-11-21', terme: 'Embryologie', nb: 3 }]);
    const res = await get('/api/v1/stats?depuis=2026-11-01&jusqua=2026-11-30');
    expect(res.body.data.recherches_sans_resultat).toHaveLength(1);
    expect(res.body.data.recherches_sans_resultat[0].nb).toBe(5);
  });

  it('volume réel de recherches : total, sans résultat, taux de réussite', async () => {
    await request(app).get('/api/v1/search/documents?q=zzzintrouvable').set(global.enteteCompte);
    await request(app).get('/api/v1/search/documents?q=zzzintrouvable').set(global.enteteCompte);
    const r = await get('/api/v1/stats');
    expect(r.body.data.recherches.total).toBe(2);
    expect(r.body.data.recherches.sans_resultat).toBe(2);
    expect(r.body.data.recherches.taux_reussite).toBe(0);
  });

  it('appareils : « en ligne » = activité récente, pas seulement une session valide', async () => {
    await Session.update({ last_used_at: new Date(Date.now() - 3 * 3600000) }, { where: {} });
    const avant = (await get('/api/v1/stats/appareils')).body.data;
    expect(avant.en_ligne).toBe(0);
    expect(avant.sessions_valides).toBeGreaterThan(0);
    await get('/api/v1/auth/me'); // requête authentifiée : battement d'activité
    await new Promise((r) => setTimeout(r, 300));
    const apres = (await get('/api/v1/stats/appareils')).body.data;
    expect(apres.en_ligne).toBeGreaterThanOrEqual(1);
    expect(apres.actifs).toBe(apres.en_ligne);
  });
});
