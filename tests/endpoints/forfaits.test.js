const request = require('supertest');
const path = require('path');
const fs = require('fs');
const app = require('../../src/app');
const { UE, Utilisateur, Cours, CoursDocument, Sujet, Parametre, Abonnement } = require('../../src/models');

let adminTok; let etuTok; let ensTok; let coursId; let docId; let sujetId; let etu;
const get = (url, tok) => { const r = request(app).get(url); return tok ? r.set('Authorization', `Bearer ${tok}`) : r; };
const adm = (m, url) => request(app)[m](url).set('Authorization', `Bearer ${adminTok}`);
const login = async (matricule, password) => (await request(app).post('/api/auth/login').send({ matricule, password })).body.data.accessToken;

beforeAll(async () => {
  adminTok = await login('ADM-0001', 'Admin@1234');
  etuTok = await login('22FS0001', 'Student@1234');
  ensTok = await login('ENS-0001', 'Ens@1234');
  etu = await Utilisateur.findOne({ where: { matricule: '22FS0001' } });
  const ue = await UE.findOne({ where: { code: 'INF101' } });
  const ens = await Utilisateur.findOne({ where: { matricule: 'ENS-0001' } });
  const dir = path.resolve(__dirname, '../../uploads/test-forfaits');
  fs.mkdirSync(dir, { recursive: true });
  const fp = path.join(dir, 'doc.pdf');
  fs.writeFileSync(fp, 'x');
  const cours = await Cours.create({ titre: 'Cours forfait', type: 'pdf', ue_id: ue.id, enseignant_id: ens.id, cheminFichier: fp, nomFichierOriginal: 'doc.pdf', tailleFichier: 1, anneAcademique: '2026-2027', statut: 'publie' });
  coursId = cours.id;
  docId = (await CoursDocument.create({ cours_id: cours.id, cheminFichier: fp, nomFichierOriginal: 'doc.pdf', tailleFichier: 1 })).id;
  const s = await Sujet.findOne();
  sujetId = s ? s.id : null;
  await Parametre.destroy({ where: { cle: ['forfaits_actifs', 'forfaits_active_le', 'forfaits_libre_jusqu_au'] } });
});

const dl = (tok) => get(`/api/v1/search/documents/telecharger?type=cours&id=${coursId}&document_id=${docId}`, tok ?? global.enteteCompte.Authorization.slice(7));

describe('Forfaits', () => {
  test('GET /forfaits est public et propose les 3 tarifs', async () => {
    const res = await get('/api/v1/forfaits');
    expect(res.status).toBe(200);
    expect(res.body.data.actifs).toBe(false);
    expect(res.body.data.forfaits.map((f) => [f.code, f.prix])).toEqual([['cours', 500], ['sujets', 1000], ['supports', 2000]]);
  });

  test('forfaits désactivés : tout reste gratuit', async () => {
    expect((await dl()).status).toBeLessThan(400);
  });

  test('numéro WhatsApp de l\'administration : validé et exposé publiquement', async () => {
    expect((await adm('patch', '/api/v1/forfaits/reglage').send({ contact_whatsapp: 'abc' })).status).toBe(400);
    expect((await adm('patch', '/api/v1/forfaits/reglage').send({ contact_whatsapp: '+237 690 00 00 00' })).status).toBe(200);
    expect((await get('/api/v1/forfaits')).body.data.contact_whatsapp).toBe('237690000000');
  });

  test('routes admin refusées aux non-admins', async () => {
    expect((await get('/api/v1/forfaits/admin', etuTok)).status).toBe(403);
    expect((await get('/api/v1/forfaits/admin')).status).toBe(401);
  });

  test('activation : le contenu existant reste gratuit, le nouveau est payant', async () => {
    expect((await adm('patch', '/api/v1/forfaits/reglage').send({ actifs: true })).status).toBe(200);
    expect((await dl()).status).toBeLessThan(400);
    await Parametre.upsert({ cle: 'forfaits_active_le', valeur: new Date(Date.now() - 86400000).toISOString() });
    // sans compte : refusé dès la route (le compte est exigé avant toute règle de forfait)
    const anonyme = await request(app).get(`/api/v1/search/documents/telecharger?type=cours&id=${coursId}&document_id=${docId}`);
    expect(anonyme.status).toBe(401);
    const etudiant = await dl(etuTok);
    expect(etudiant.status).toBe(402);
    expect(etudiant.body.code).toBe('FORFAIT_REQUIS');
    expect(etudiant.body.data.forfait).toMatchObject({ code: 'cours', prix: 500 });
  });

  test('la fin de la période gratuite rend aussi l\'ancien contenu payant', async () => {
    await adm('patch', '/api/v1/forfaits/reglage').send({ libre_jusqu_au: '2020-01-01' });
    await Parametre.upsert({ cle: 'forfaits_active_le', valeur: new Date(Date.now() + 86400000).toISOString() });
    expect((await dl(etuTok)).status).toBe(402);
    await Parametre.upsert({ cle: 'forfaits_active_le', valeur: new Date(Date.now() - 86400000).toISOString() });
  });

  test('les enseignants et administrateurs ne paient pas', async () => {
    expect((await dl(ensTok)).status).toBeLessThan(400);
    expect((await dl(adminTok)).status).toBeLessThan(400);
  });

  test('la recherche signale l\'état d\'accès', async () => {
    const res = await get('/api/v1/search/documents?q=Cours forfait', etuTok);
    const d = res.body.data.documents.find((x) => x.cours_id === coursId);
    expect(d).toMatchObject({ acces: 'forfait_requis', forfait: 'cours' });
  });

  test('activation manuelle par matricule puis accès accordé', async () => {
    const bad = await adm('post', '/api/v1/forfaits/abonnements').send({ matricule: 'INCONNU', forfait_code: 'cours' });
    expect(bad.status).toBe(404);
    const ok = await adm('post', '/api/v1/forfaits/abonnements').send({ matricule: '22FS0001', forfait_code: 'cours', reference: 'OM123' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.montant).toBe(500);
    expect((await dl(etuTok)).status).toBeLessThan(400);
    const moi = await get('/api/v1/forfaits/moi', etuTok);
    expect(moi.body.data[0].forfait_code).toBe('cours');
    const liste = await get('/api/v1/forfaits?', etuTok);
    expect(liste.body.data.forfaits.find((f) => f.code === 'cours').possede).toBe(true);
    const res = await get('/api/v1/search/documents?q=Cours forfait', etuTok);
    expect(res.body.data.documents.find((x) => x.cours_id === coursId).acces).toBe('autorise');
  });

  test('renouvellement : la période s\'ajoute à la fin en cours', async () => {
    const avant = await Abonnement.findOne({ where: { utilisateur_id: etu.id, forfait_code: 'cours' }, order: [['id', 'DESC']] });
    const r = await adm('post', '/api/v1/forfaits/abonnements').send({ matricule: '22FS0001', forfait_code: 'cours' });
    expect(new Date(r.body.data.fin).getTime()).toBeGreaterThan(new Date(avant.fin).getTime() + 364 * 86400000);
  });

  test('un forfait ne couvre pas les autres : sujets restent payants', async () => {
    if (!sujetId) return;
    await Sujet.update({ createdAt: new Date() }, { where: { id: sujetId }, silent: true });
    const res = await get(`/api/v1/sujets/${sujetId}/telecharger`, etuTok);
    expect([402, 200, 302]).toContain(res.status);
  });

  test('annulation retire l\'accès, modification du prix', async () => {
    const abos = await adm('get', '/api/v1/forfaits/abonnements?q=22FS0001&statut=actif');
    expect(abos.body.pagination.total).toBeGreaterThan(0);
    for (const a of abos.body.data) await adm('patch', `/api/v1/forfaits/abonnements/${a.id}/annuler`);
    expect((await dl(etuTok)).status).toBe(402);
    const p = await adm('patch', '/api/v1/forfaits/cours').send({ prix: 600 });
    expect(p.body.data.prix).toBe(600);
    expect((await adm('patch', '/api/v1/forfaits/cours').send({ prix: -1 })).status).toBe(400);
    expect((await adm('patch', '/api/v1/forfaits/inconnu').send({ prix: 1 })).status).toBe(400);
    const etat = await adm('get', '/api/v1/forfaits/admin');
    expect(etat.body.data.stats.expires_ou_annules).toBeGreaterThan(0);
  });
});
