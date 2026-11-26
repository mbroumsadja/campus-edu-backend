const request = require('supertest');
const app = require('../../src/app');
const { Parametre, Abonnement, Paiement, Utilisateur } = require('../../src/models');

let tok; let admin;
const login = async (m, p) => (await request(app).post('/api/auth/login').send({ matricule: m, password: p })).body.data.accessToken;
const post = (url, body, t) => request(app).post(url).set('Authorization', `Bearer ${t}`).send(body);
let fetchSpy; let statut = 'PENDING';

beforeAll(async () => {
  process.env.FAPSHI_API_USER = 'u'; process.env.FAPSHI_API_KEY = 'FAK_TEST_x';
  tok = await login('22FS0001', 'Student@1234');
  admin = await login('ADM-0001', 'Admin@1234');
  await Parametre.upsert({ cle: 'forfaits_actifs', valeur: 'true' });
  const reel = global.fetch;
  fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (url, opt) => {
    if (!String(url).includes('fapshi.com')) return reel(url, opt);
    const ok = (o) => ({ ok: true, status: 200, json: async () => o });
    if (String(url).endsWith('/initiate-pay')) return ok({ link: 'https://checkout.fapshi.com/pay/abc', transId: `T${Date.now()}` });
    return ok({ status: statut, amount: 500 });
  });
});
afterAll(() => fetchSpy.mockRestore());

describe('Paiement Fapshi', () => {
  test('refuse sans forfait valide ou sans connexion', async () => {
    expect((await request(app).post('/api/v1/paiements').send({ forfait_code: 'cours' })).status).toBe(401);
    expect((await post('/api/v1/paiements', { forfait_code: 'x' }, tok)).status).toBe(404);
    expect((await post('/api/v1/paiements', { forfait_code: 'cours' }, admin)).status).toBe(403);
  });

  let id;
  test('crée le paiement, renvoie le lien, et le reprend si on réessaie', async () => {
    const r = await post('/api/v1/paiements', { forfait_code: 'cours' }, tok);
    expect(r.status).toBe(201);
    expect(r.body.data.lien).toBe('https://checkout.fapshi.com/pay/abc');
    id = r.body.data.paiement_id;
    const encore = await post('/api/v1/paiements', { forfait_code: 'cours' }, tok);
    expect(encore.body.data.paiement_id).toBe(id);
    const corps = JSON.parse(fetchSpy.mock.calls.find((c) => String(c[0]).endsWith('/initiate-pay'))[1].body);
    expect(corps).toMatchObject({ amount: 500, externalId: `CE-${id}`, redirectUrl: `https://campus-edu-theta.vercel.app/compte?paiement=${id}` });
    expect(fetchSpy.mock.calls[0][0]).toContain('sandbox.fapshi.com');
  });

  test('tant que Fapshi dit PENDING, aucun abonnement', async () => {
    statut = 'PENDING';
    const r = await request(app).get(`/api/v1/paiements/${id}`).set('Authorization', `Bearer ${tok}`);
    expect(r.body.data.statut).toBe('en_attente');
    expect(await Abonnement.count({ where: { source: 'paiement' } })).toBe(0);
  });

  test('un autre utilisateur ne voit pas ce paiement', async () => {
    expect((await request(app).get(`/api/v1/paiements/${id}`).set('Authorization', `Bearer ${admin}`)).status).toBe(404);
  });

  test('le webhook relit l\'état chez Fapshi et active le forfait une seule fois', async () => {
    statut = 'SUCCESSFUL';
    const p = await Paiement.findByPk(id);
    await request(app).post('/api/v1/paiements/webhook').send({ transId: p.trans_id, status: 'SUCCESSFUL' }).expect(200);
    await request(app).post('/api/v1/paiements/webhook').send({ transId: p.trans_id }).expect(200);
    await request(app).get(`/api/v1/paiements/${id}`).set('Authorization', `Bearer ${tok}`);
    expect(await Abonnement.count({ where: { source: 'paiement' } })).toBe(1);
    expect((await Paiement.findByPk(id)).statut).toBe('reussi');
    const moi = await request(app).get('/api/v1/forfaits/moi').set('Authorization', `Bearer ${tok}`);
    expect(moi.body.data[0]).toMatchObject({ forfait_code: 'cours', source: 'paiement' });
  });

  test('un webhook falsifié sans paiement réussi chez Fapshi n\'active rien', async () => {
    statut = 'FAILED';
    const r = await post('/api/v1/paiements', { forfait_code: 'sujets' }, tok);
    const p = await Paiement.findByPk(r.body.data.paiement_id);
    await request(app).post('/api/v1/paiements/webhook').send({ transId: p.trans_id, status: 'SUCCESSFUL' }).expect(200);
    expect((await Paiement.findByPk(p.id)).statut).toBe('echoue');
    expect(await Abonnement.count({ where: { forfait_code: 'sujets' } })).toBe(0);
  });

  test('admin : liste les paiements et revérifie un paiement resté en attente', async () => {
    statut = 'PENDING';
    const r = await post('/api/v1/paiements', { forfait_code: 'supports' }, tok);
    const pid = r.body.data.paiement_id;
    const liste = await request(app).get('/api/v1/paiements/admin?statut=en_attente').set('Authorization', `Bearer ${admin}`);
    expect(liste.body.data.some((x) => x.id === pid && x.utilisateur.matricule === '22FS0001')).toBe(true);
    expect((await request(app).get('/api/v1/paiements/admin').set('Authorization', `Bearer ${tok}`)).status).toBe(403);
    statut = 'SUCCESSFUL';
    const v = await post(`/api/v1/paiements/${pid}/verifier`, {}, admin);
    expect(v.body.data.statut).toBe('reussi');
    expect(await Abonnement.count({ where: { forfait_code: 'supports', source: 'paiement' } })).toBe(1);
    expect((await post('/api/v1/paiements/99999/verifier', {}, admin)).status).toBe(404);
  });

  test('GET /forfaits annonce le paiement en ligne', async () => {
    expect((await request(app).get('/api/v1/forfaits')).body.data.paiement_en_ligne).toBe(true);
  });
});
