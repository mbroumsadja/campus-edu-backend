const request = require('supertest');
const app = require('../../src/app');

describe('GET /api/search/documents : derniers documents', () => {
  it('refuse toute recherche sans compte (401)', async () => {
    expect((await request(app).get('/api/search/documents?recents=1')).status).toBe(401);
    expect((await request(app).get('/api/search/documents/telecharger?type=cours&id=1')).status).toBe(401);
  });
  it('refuse une recherche sans critère', async () => {
    expect((await request(app).get('/api/search/documents').set(global.enteteCompte)).status).toBe(400);
  });
  it('renvoie les derniers documents avec recents=1, avec un compte', async () => {
    const res = await request(app).get('/api/search/documents?recents=1&limit=5').set(global.enteteCompte);
    expect(res.status).toBe(200);
    expect(res.body.data.pagination.limit).toBe(5);
    expect(Array.isArray(res.body.data.documents)).toBe(true);
  });
});
