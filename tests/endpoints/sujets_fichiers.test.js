const request = require('supertest');

jest.mock('@vercel/blob', () => ({ put: jest.fn(), del: jest.fn().mockResolvedValue(undefined) }));
const app = require('../../src/app');

describe('Sujets d\'examen : plusieurs sujets et plusieurs corrigés', () => {
  const { Sujet, SujetFichier, UE, Filiere, Ecole } = require('../../src/models');
  let h; let ueId; let sujetId; let n = 0;
  const sha = () => (++n).toString(16).padStart(64, 'a');
  const f = (nom) => ({ url: `https://abc123.public.blob.vercel-storage.com/sujets/${nom}`, nomOrigine: nom, tailleFichier: 1234, sha256: sha() });

  beforeAll(async () => {
    process.env.BLOB_READ_WRITE_TOKEN = 'test-token';
    h = { Authorization: `Bearer ${(await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' })).body.data.accessToken}` };
    const ecole = await Ecole.findOne();
    const fil = await Filiere.create({ code: 'SF1', nom: 'Filière SF', ecole_id: ecole.id, actif: true });
    ueId = (await UE.create({ code: 'SFX101', intitule: 'UE sujets', niveau: 'L1', semestre: 'S1', credits: 3, actif: true, filiere_id: fil.id })).id;
  });

  const base = () => ({ titre: 'Examen multiple', type_epreuve: 'partiel', session: 'normale', annee: 2025, ue_id: ueId });

  it('dépose plusieurs sujets et plusieurs corrigés', async () => {
    const r = await request(app).post('/api/sujets').set(h).send({
      ...base(), sujets: [f('s1.pdf'), f('s2.pdf'), f('s3.pdf')], corriges: [f('c1.pdf'), f('c2.pdf')],
    });
    expect(r.status).toBe(201);
    sujetId = r.body.data.id;
    expect(r.body.data.fichiers.filter((x) => x.role === 'sujet')).toHaveLength(3);
    expect(r.body.data.fichiers.filter((x) => x.role === 'corrige')).toHaveLength(2);
    expect(r.body.data.avecCorrige).toBe(true);
  });

  it('refuse plus de 10 fichiers par catégorie et un sujet sans fichier', async () => {
    const trop = Array.from({ length: 11 }, (_, i) => f(`t${i}.pdf`));
    expect((await request(app).post('/api/sujets').set(h).send({ ...base(), sujets: trop })).status).toBe(400);
    expect((await request(app).post('/api/sujets').set(h).send({ ...base() })).status).toBe(400);
  });

  it('refuse un fichier déjà déposé', async () => {
    const exist = (await SujetFichier.findOne({ where: { sujet_id: sujetId, role: 'sujet' } })).sha256;
    const r = await request(app).post('/api/sujets').set(h).send({ ...base(), sujets: [{ ...f('dup.pdf'), sha256: exist }] });
    expect(r.status).toBe(409);
  });

  it('ajoute des fichiers à un sujet existant', async () => {
    const r = await request(app).put(`/api/sujets/${sujetId}`).set(h).send({ sujets: [f('s4.pdf')], corriges: [f('c3.pdf')] });
    expect(r.status).toBe(200);
    expect(r.body.data.fichiers.filter((x) => x.role === 'sujet')).toHaveLength(4);
    expect(r.body.data.fichiers.filter((x) => x.role === 'corrige')).toHaveLength(3);
  });

  it('la recherche expose tous les fichiers et chacun se télécharge par son id', async () => {
    const r = await request(app).get('/api/search/documents').set(global.enteteCompte).query({ type: 'sujet', ue_id: ueId });
    const doc = r.body.data.documents.find((d) => d.id === sujetId && d.type_contenu === 'sujet_examen');
    expect(doc.fichiers).toHaveLength(7);
    expect(doc.fichiers[0].lien_telechargement).toContain('fichier_id=');
    const un = await request(app).get('/api/search/documents/telecharger').set(global.enteteCompte).query({ type: 'sujet', id: sujetId, fichier_id: 999999, apercu: '1', format: 'json' });
    expect(un.status).toBe(404);
  });

  it('retire un fichier, mais jamais le dernier sujet', async () => {
    const fichiers = await SujetFichier.findAll({ where: { sujet_id: sujetId }, order: [['id', 'ASC']] });
    const corrige = fichiers.find((x) => x.role === 'corrige');
    expect((await request(app).delete(`/api/sujets/${sujetId}/fichiers/${corrige.id}`).set(h)).status).toBe(200);
    const sujets = fichiers.filter((x) => x.role === 'sujet');
    for (const s of sujets.slice(0, 3)) {
      expect((await request(app).delete(`/api/sujets/${sujetId}/fichiers/${s.id}`).set(h)).status).toBe(200);
    }
    expect((await request(app).delete(`/api/sujets/${sujetId}/fichiers/${sujets[3].id}`).set(h)).status).toBe(409);
    const s = await Sujet.findByPk(sujetId);
    expect(s.cheminFichier).toBe(sujets[3].cheminFichier);
  });

  it('un étudiant ne peut pas retirer de fichier', async () => {
    expect((await request(app).delete(`/api/sujets/${sujetId}/fichiers/1`)).status).toBe(401);
  });
});

describe('Sujets d\'examen en tronc commun', () => {
  const { Sujet, SujetFichier, UE, Filiere, Ecole } = require('../../src/models');
  const { del } = require('@vercel/blob');
  let h; let ues = []; let m = 0;
  const sha = () => (++m).toString(16).padStart(64, 'b');
  const f = (nom) => ({ url: `https://abc123.public.blob.vercel-storage.com/tc/${nom}`, nomOrigine: nom, tailleFichier: 10, sha256: sha() });

  beforeAll(async () => {
    process.env.BLOB_READ_WRITE_TOKEN = 'test-token';
    h = { Authorization: `Bearer ${(await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' })).body.data.accessToken}` };
    const ecole = await Ecole.findOne();
    for (const code of ['TC1', 'TC2', 'TC3']) {
      const fil = await Filiere.create({ code, nom: `Filière ${code}`, ecole_id: ecole.id, actif: true });
      ues.push((await UE.create({ code: `${code}X101`, intitule: `UE ${code}`, niveau: 'L1', semestre: 'S1', credits: 3, actif: true, filiere_id: fil.id })).id);
    }
  });

  const corps = (extra) => ({ titre: 'Sujet commun', type_epreuve: 'partiel', session: 'normale', annee: 2025, ...extra });

  it('crée une copie par UE avec les mêmes fichiers', async () => {
    const r = await request(app).post('/api/sujets').set(h).send(corps({ ue_ids: ues, sujets: [f('a.pdf'), f('b.pdf')], corriges: [f('c.pdf')] }));
    expect(r.status).toBe(201);
    expect(r.body.data.total).toBe(3);
    const ids = r.body.data.sujets.map((s) => s.id);
    expect(new Set(r.body.data.sujets.map((s) => s.ue_id))).toEqual(new Set(ues));
    for (const s of r.body.data.sujets) expect(s.fichiers).toHaveLength(3);
    expect(await SujetFichier.count({ where: { sujet_id: ids } })).toBe(9);
    globalThis.__ids = ids;
  });

  it('supprimer une copie garde les fichiers tant qu\'une autre en a besoin', async () => {
    del.mockClear();
    const [a, b, c] = globalThis.__ids;
    expect((await request(app).delete(`/api/sujets/${a}`).set(h)).status).toBe(200);
    expect((await request(app).delete(`/api/sujets/${b}`).set(h)).status).toBe(200);
    expect(del).not.toHaveBeenCalled();
    expect((await request(app).delete(`/api/sujets/${c}`).set(h)).status).toBe(200);
    expect(del).toHaveBeenCalled();
  });

  it('un enseignant ne peut pas déposer en tronc commun', async () => {
    const bcrypt = require('bcryptjs');
    const { Utilisateur } = require('../../src/models');
    await Utilisateur.create({ matricule: 'ENS-0777', nom: 'E', prenom: 'N', role: 'enseignant', statut: 'actif', password: await bcrypt.hash('Ens@12345', 12) });
    const tok = (await request(app).post('/api/auth/login').send({ matricule: 'ENS-0777', password: 'Ens@12345' })).body.data.accessToken;
    const r = await request(app).post('/api/sujets').set({ Authorization: `Bearer ${tok}` }).send(corps({ ue_ids: ues, sujets: [f('z.pdf')] }));
    expect(r.status).toBe(403);
  });
});
