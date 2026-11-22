const request = require('supertest');
const app = require('../../src/app');

jest.mock('@vercel/blob', () => ({ list: jest.fn(), put: jest.fn(), del: jest.fn(), handleUpload: jest.fn() }));
jest.mock('@vercel/blob/client', () => ({ handleUpload: jest.fn() }));
const blob = require('@vercel/blob');

let adminTok; let etuTok;
const login = async (matricule, password) => (await request(app).post('/api/auth/login').send({ matricule, password })).body.data.accessToken;
beforeAll(async () => { adminTok = await login('ADM-0001', 'Admin@1234'); etuTok = await login('22FS0001', 'Student@1234'); process.env.BLOB_READ_WRITE_TOKEN = 'tok'; });
const appel = (tok, q = '') => request(app).get(`/api/v1/upload/blob-test${q}`).set('Authorization', `Bearer ${tok}`);

describe('GET /upload/blob-test', () => {
  beforeEach(() => jest.clearAllMocks());
  it('refuse un non-admin', async () => { expect((await appel(etuTok)).status).toBe(403); });

  it('Blob sain : 200 avec taille et écriture/relecture/suppression', async () => {
    blob.list.mockResolvedValue({ blobs: [{ pathname: 'a.pdf', size: 5 * 1048576 }, { pathname: 'b.pdf', size: 1048576 }], hasMore: false });
    blob.put.mockResolvedValue({ url: 'https://x.public.blob.vercel-storage.com/test/t.txt' });
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, status: 200, text: async () => 'test campusedu' });
    blob.del.mockResolvedValue();
    const res = await appel(adminTok);
    expect(res.status).toBe(200);
    expect(res.body.data.lecture).toMatchObject({ ok: true, fichiers: 2, mo: 6 });
    expect(res.body.data.ecriture.ok && res.body.data.relecture.ok && res.body.data.suppression.ok).toBe(true);
    global.fetch.mockRestore();
  });

  it('Blob bloqué : 503 avec cause quota_depasse', async () => {
    blob.list.mockResolvedValue({ blobs: [], hasMore: false });
    blob.put.mockRejectedValue(new Error('Vercel Blob: This store has been blocked, usage limit exceeded'));
    const res = await appel(adminTok);
    expect(res.status).toBe(503);
    expect(res.body.data.ecriture).toMatchObject({ ok: false, cause: 'quota_depasse' });
  });

  it('?ecrire=false ne crée aucun fichier', async () => {
    blob.list.mockResolvedValue({ blobs: [], hasMore: false });
    const res = await appel(adminTok, '?ecrire=false');
    expect(res.status).toBe(200);
    expect(blob.put).not.toHaveBeenCalled();
  });
});
