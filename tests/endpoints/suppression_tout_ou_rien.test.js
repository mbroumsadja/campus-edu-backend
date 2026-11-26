const request = require('supertest');

// Le stockage Blob est simulé : on peut le faire échouer pour vérifier la règle du tout ou rien.
const mockDel = jest.fn();
jest.mock('@vercel/blob', () => ({ put: jest.fn(), del: (...a) => mockDel(...a) }));

const app = require('../../src/app');

describe('Suppression base + Blob : tout ou rien', () => {
  const { Filiere, UE, Cours, CoursDocument, Ecole } = require('../../src/models');
  let adminToken;
  let ueIds;
  const url = (n) => `https://abc123.public.blob.vercel-storage.com/cours/${n}.pdf`;
  const fichier = (n) => ({ url: url(n), nomFichierOriginal: `${n}.pdf`, tailleFichier: 1000 });

  const creer = (titre, ue_ids, fichiers) => request(app).post('/api/cours')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ titre, type: 'pdf', anneAcademique: '2026-2027', ue_ids, fichiers });
  const supprimer = (id) => request(app).delete(`/api/cours/${id}`).set('Authorization', `Bearer ${adminToken}`);

  beforeAll(async () => {
    process.env.BLOB_READ_WRITE_TOKEN = 'test-token';
    const a = await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' });
    adminToken = a.body.data.accessToken;
    const ecole = await Ecole.findOne();
    ueIds = [];
    for (const code of ['TOA', 'TOB']) {
      const f = await Filiere.create({ code, nom: `Filière ${code}`, ecole_id: ecole.id, actif: true });
      const ue = await UE.create({ code: `${code}101`, intitule: `UE ${code}`, niveau: 'L1', semestre: 'S1', credits: 4, actif: true, filiere_id: f.id });
      ueIds.push(ue.id);
    }
  });
  beforeEach(() => { mockDel.mockReset(); mockDel.mockResolvedValue(undefined); });

  it('supprime le cours en base ET le fichier du Blob', async () => {
    const r = await creer('Cours simple', [ueIds[0]], [fichier('simple')]);
    const id = (await Cours.findOne({ where: { titre: 'Cours simple' } })).id;
    expect(r.status).toBe(201);
    const res = await supprimer(id);
    expect(res.status).toBe(200);
    expect(mockDel).toHaveBeenCalledWith([url('simple')], expect.anything());
    expect(await Cours.findByPk(id)).toBeNull();
  });

  it('Blob en échec : rien n\'est supprimé en base (502)', async () => {
    await creer('Cours blob ko', [ueIds[0]], [fichier('ko')]);
    const id = (await Cours.findOne({ where: { titre: 'Cours blob ko' } })).id;
    mockDel.mockRejectedValue(new Error('réseau'));
    const res = await supprimer(id);
    expect(res.status).toBe(502);
    expect(await Cours.findByPk(id)).not.toBeNull();
    expect(await CoursDocument.count({ where: { cours_id: id } })).toBe(1);
  });

  it('tronc commun : le fichier partagé reste tant qu\'une copie l\'utilise, puis part avec la dernière', async () => {
    await creer('Tronc tout ou rien', ueIds, [fichier('partage')]);
    const copies = await Cours.findAll({ where: { titre: 'Tronc tout ou rien' } });
    expect(copies).toHaveLength(2);
    expect((await supprimer(copies[0].id)).status).toBe(200);
    expect(mockDel).not.toHaveBeenCalled();
    expect((await supprimer(copies[1].id)).status).toBe(200);
    expect(mockDel).toHaveBeenCalledWith([url('partage')], expect.anything());
  });

  it('retire un seul fichier : base + Blob, et le principal est repris sur un autre document', async () => {
    await creer('Deux fichiers', [ueIds[0]], [fichier('un'), fichier('deux')]);
    const cours = await Cours.findOne({ where: { titre: 'Deux fichiers' } });
    const docs = await CoursDocument.findAll({ where: { cours_id: cours.id }, order: [['id', 'ASC']] });
    expect(docs).toHaveLength(2);
    const res = await request(app).delete(`/api/cours/${cours.id}/documents/${docs[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(mockDel).toHaveBeenCalledWith([url('un')], expect.anything());
    expect(await CoursDocument.count({ where: { cours_id: cours.id } })).toBe(1);
    expect((await Cours.findByPk(cours.id)).cheminFichier).toBe(url('deux'));
  });

  it('retrait d\'un fichier avec Blob en échec : base inchangée (502)', async () => {
    await creer('Deux fichiers ko', [ueIds[0]], [fichier('a'), fichier('b')]);
    const cours = await Cours.findOne({ where: { titre: 'Deux fichiers ko' } });
    const docs = await CoursDocument.findAll({ where: { cours_id: cours.id }, order: [['id', 'ASC']] });
    mockDel.mockRejectedValue(new Error('réseau'));
    const res = await request(app).delete(`/api/cours/${cours.id}/documents/${docs[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(502);
    expect(await CoursDocument.count({ where: { cours_id: cours.id } })).toBe(2);
    expect((await Cours.findByPk(cours.id)).cheminFichier).toBe(url('a'));
  });

  it('refuse de retirer le dernier fichier (400)', async () => {
    await creer('Un fichier', [ueIds[0]], [fichier('seul')]);
    const cours = await Cours.findOne({ where: { titre: 'Un fichier' } });
    const doc = await CoursDocument.findOne({ where: { cours_id: cours.id } });
    const res = await request(app).delete(`/api/cours/${cours.id}/documents/${doc.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(400);
    expect(mockDel).not.toHaveBeenCalled();
  });
});
