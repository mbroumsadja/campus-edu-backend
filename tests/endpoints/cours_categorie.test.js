const request = require('supertest');
const app = require('../../src/app');

describe('Supports de révision séparés des cours (categorie)', () => {
  const { Filiere, UE, Cours, Ecole } = require('../../src/models');
  let token; let ueId;
  const auth = () => ({ Authorization: `Bearer ${token}` });
  let n = 0;
  const fichier = () => ({
    url: `https://abc123.public.blob.vercel-storage.com/cours/cat-${++n}.pdf`,
    nomFichierOriginal: `cat-${n}.pdf`, tailleFichier: 1000,
  });
  const creer = (extra) => request(app).post('/api/cours').set(auth())
    .send({ titre: 'Titre', type: 'pdf', anneAcademique: '2026-2027', ue_id: ueId, fichiers: [fichier()], ...extra });

  beforeAll(async () => {
    const a = await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' });
    token = a.body.data.accessToken;
    const ecole = await Ecole.findOne();
    const f = await Filiere.create({ code: 'CAT', nom: 'Filière CAT', ecole_id: ecole.id, actif: true });
    ueId = (await UE.create({ code: 'CAT101', intitule: 'Cat', niveau: 'L1', semestre: 'S1', credits: 3, actif: true, filiere_id: f.id })).id;
  });

  it('crée un cours par défaut', async () => {
    const r = await creer({ titre: 'Algèbre' });
    expect(r.status).toBe(201);
    expect((await Cours.findOne({ where: { titre: 'Algèbre' } })).categorie).toBe('cours');
  });

  it('crée un support avec categorie=support', async () => {
    const r = await creer({ titre: 'Résumé cardio', categorie: 'support' });
    expect(r.status).toBe(201);
    expect((await Cours.findOne({ where: { titre: 'Résumé cardio' } })).categorie).toBe('support');
  });

  it('compatibilité : le préfixe « 100 » sans categorie crée un support sans préfixe', async () => {
    const r = await creer({ titre: '100 QCM anatomie' });
    expect(r.status).toBe(201);
    const c = await Cours.findOne({ where: { titre: 'QCM anatomie' } });
    expect(c.categorie).toBe('support');
  });

  it('refuse une catégorie invalide', async () => {
    expect((await creer({ categorie: 'autre' })).status).toBe(400);
  });

  it('GET /cours : cours par défaut, supports avec ?categorie=support, les deux avec tous', async () => {
    await Cours.update({ statut: 'publie' }, { where: {} });
    const titres = async (q) => (await request(app).get(`/api/cours?limit=100${q}`).set(auth())).body.data.map((c) => c.titre);
    const defaut = await titres('');
    expect(defaut).toContain('Algèbre');
    expect(defaut).not.toContain('Résumé cardio');
    expect(defaut).not.toContain('QCM anatomie');
    const supports = await titres('&categorie=support');
    expect(supports).toEqual(expect.arrayContaining(['Résumé cardio', 'QCM anatomie']));
    expect(supports).not.toContain('Algèbre');
    const tous = await titres('&categorie=tous');
    expect(tous).toEqual(expect.arrayContaining(['Algèbre', 'Résumé cardio']));
  });

  it('PUT /cours/:id : change la catégorie et retire un préfixe « 100 » sur un support', async () => {
    const c = await Cours.findOne({ where: { titre: 'Algèbre' } });
    const r = await request(app).put(`/api/cours/${c.id}`).set(auth()).send({ categorie: 'support', titre: '100 Algèbre' });
    expect(r.status).toBe(200);
    const maj = await Cours.findByPk(c.id);
    expect(maj.categorie).toBe('support');
    expect(maj.titre).toBe('Algèbre');
    const bad = await request(app).put(`/api/cours/${c.id}`).set(auth()).send({ categorie: 'x' });
    expect(bad.status).toBe(400);
  });

  it('GET /stats/a-traiter : sépare cours et supports en attente', async () => {
    await Cours.update({ statut: 'en_attente' }, { where: { titre: 'Résumé cardio' } });
    const r = await request(app).get('/api/stats/a-traiter').set(auth());
    expect(r.status).toBe(200);
    expect(r.body.data.supports_en_attente).toBeGreaterThanOrEqual(1);
    expect(typeof r.body.data.cours_en_attente).toBe('number');
  });

  describe('recherche de documents et téléchargement', () => {
    const path = require('path'); const fs = require('fs');
    const { CoursDocument } = require('../../src/models');
    let sup; let normal; let docSup; let docNorm;

    beforeAll(async () => {
      const dir = path.resolve(__dirname, '../../uploads/test-support-dl');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, 'doc.pdf'); fs.writeFileSync(file, 'dummy');
      const base = { type: 'pdf', ue_id: ueId, cheminFichier: file, nomFichierOriginal: 'doc.pdf', tailleFichier: 5, anneAcademique: '2026-2027', statut: 'publie' };
      sup = await Cours.create({ ...base, titre: 'Zorglub support secret', categorie: 'support' });
      normal = await Cours.create({ ...base, titre: 'Zorglub cours ouvert', categorie: 'cours' });
      docSup = await CoursDocument.create({ cours_id: sup.id, cheminFichier: file, nomFichierOriginal: 'doc.pdf', tailleFichier: 5 });
      docNorm = await CoursDocument.create({ cours_id: normal.id, cheminFichier: file, nomFichierOriginal: 'doc.pdf', tailleFichier: 5 });
    });

    it('la recherche de documents exclut les supports', async () => {
      const r = await request(app).get('/api/search/documents?q=Zorglub').set(global.enteteCompte);
      expect(r.status).toBe(200);
      const noms = JSON.stringify(r.body);
      expect(noms).toContain(`cours_id":${normal.id}`);
      expect(noms).not.toContain(`cours_id":${sup.id}`);
    });

    it('téléchargement d\'un support sans connexion : 401 (route cours et route recherche)', async () => {
      const a = await request(app).get(`/api/cours/${sup.id}/documents/${docSup.id}/telecharger`);
      expect(a.status).toBe(401);
      const b = await request(app).get(`/api/search/documents/telecharger?type=cours&id=${sup.id}&document_id=${docSup.id}`);
      expect(b.status).toBe(401);
    });

    it('téléchargement d\'un support avec connexion : 200', async () => {
      const a = await request(app).get(`/api/cours/${sup.id}/documents/${docSup.id}/telecharger`).set(auth());
      expect(a.status).toBe(200);
      const b = await request(app).get(`/api/search/documents/telecharger?type=cours&id=${sup.id}&document_id=${docSup.id}`).set(auth());
      expect(b.status).toBe(200);
    });

    it('un cours normal reste téléchargeable sans connexion', async () => {
      const a = await request(app).get(`/api/cours/${normal.id}/documents/${docNorm.id}/telecharger`);
      expect(a.status).toBe(200);
    });

    it('la liste des supports exige une connexion', async () => {
      expect((await request(app).get('/api/cours?categorie=support')).status).toBe(401);
    });
  });

  describe('étudiant : supports limités à sa filière et son niveau', () => {
    const path = require('path'); const fs = require('fs');
    const { CoursDocument, Utilisateur } = require('../../src/models');
    let sTok; let ok; let ko; let dOk; let dKo;

    beforeAll(async () => {
      const l = await request(app).post('/api/auth/login').send({ matricule: '22FS0001', password: 'Student@1234' });
      sTok = l.body.data.accessToken;
      const etu = await Utilisateur.findOne({ where: { matricule: '22FS0001' } });
      const ueEtu = await UE.findOne({ where: { filiere_id: etu.filiere_id, niveau: etu.niveau } });
      const file = path.resolve(__dirname, '../../uploads/test-support-dl/doc.pdf');
      fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, 'dummy');
      const base = { type: 'pdf', cheminFichier: file, nomFichierOriginal: 'doc.pdf', tailleFichier: 5, anneAcademique: '2026-2027', statut: 'publie', categorie: 'support' };
      ok = await Cours.create({ ...base, titre: 'Support de ma filiere', ue_id: ueEtu.id });
      ko = await Cours.create({ ...base, titre: 'Support autre filiere', ue_id: ueId });
      dOk = await CoursDocument.create({ cours_id: ok.id, cheminFichier: file, nomFichierOriginal: 'doc.pdf', tailleFichier: 5 });
      dKo = await CoursDocument.create({ cours_id: ko.id, cheminFichier: file, nomFichierOriginal: 'doc.pdf', tailleFichier: 5 });
    });
    const as = (t) => ({ Authorization: `Bearer ${t}` });

    it('la liste ne contient que les supports de sa filière et de son niveau', async () => {
      const r = await request(app).get('/api/cours?categorie=support&limit=100').set(as(sTok));
      const titres = r.body.data.map((c) => c.titre);
      expect(titres).toContain('Support de ma filiere');
      expect(titres).not.toContain('Support autre filiere');
    });

    it('téléchargement : 200 pour sa filière, 403 pour une autre (deux routes)', async () => {
      expect((await request(app).get(`/api/cours/${ok.id}/documents/${dOk.id}/telecharger`).set(as(sTok))).status).toBe(200);
      expect((await request(app).get(`/api/cours/${ko.id}/documents/${dKo.id}/telecharger`).set(as(sTok))).status).toBe(403);
      expect((await request(app).get(`/api/search/documents/telecharger?type=cours&id=${ko.id}&document_id=${dKo.id}`).set(as(sTok))).status).toBe(403);
    });

    it('détail : 403 pour un support d\'une autre filière', async () => {
      expect((await request(app).get(`/api/cours/${ko.id}`).set(as(sTok))).status).toBe(403);
      expect((await request(app).get(`/api/cours/${ok.id}`).set(as(sTok))).status).toBe(200);
    });

    it('un admin accède à tous les supports', async () => {
      expect((await request(app).get(`/api/cours/${ko.id}/documents/${dKo.id}/telecharger`).set(auth())).status).toBe(200);
    });
  });
});
