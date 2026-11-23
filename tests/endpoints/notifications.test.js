jest.mock('../../src/utils/mailer', () => ({
  envoyerEnLots: jest.fn().mockResolvedValue({ envoyes: 0, echecs: 0, desactive: false }),
  actif: () => true,
  configuration: () => ({ configure: true, hote: 'smtp.exemple.com', port: 587, expediteur: 'Campus <a@b.c>', taille_lot: 40 }),
  TAILLE_LOT: 40,
}));

const request = require('supertest');
const bcrypt = require('bcryptjs');
const app = require('../../src/app');
const mailer = require('../../src/utils/mailer');

describe('Notifications par mail à la publication', () => {
  const { Filiere, UE, Cours, Ecole, Utilisateur } = require('../../src/models');
  const { notifierPublication } = require('../../src/utils/notifications');
  let admin; let ueL1; let ueL2; let ueAutre; let n = 0;
  const auth = () => ({ Authorization: `Bearer ${admin}` });
  const attendre = () => new Promise((r) => setTimeout(r, 300));
  const fichier = () => ({ url: `https://abc123.public.blob.vercel-storage.com/cours/n-${++n}.pdf`, nomFichierOriginal: `n-${n}.pdf`, tailleFichier: 1000 });
  const creer = (extra) => request(app).post('/api/cours').set(auth())
    .send({ titre: 'Titre', type: 'pdf', anneAcademique: '2026-2027', ue_id: ueL1, fichiers: [fichier()], ...extra });
  const dernierEnvoi = () => mailer.envoyerEnLots.mock.calls.at(-1);

  beforeAll(async () => {
    admin = (await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' })).body.data.accessToken;
    const ecole = await Ecole.findOne();
    const f1 = await Filiere.create({ code: 'NO1', nom: 'Filière N1', ecole_id: ecole.id, actif: true });
    const f2 = await Filiere.create({ code: 'NO2', nom: 'Filière N2', ecole_id: ecole.id, actif: true });
    const mkUe = (code, f, niveau) => UE.create({ code, intitule: `Intitulé ${code}`, niveau, semestre: 'S1', credits: 3, actif: true, filiere_id: f.id });
    ueL1 = (await mkUe('NOT101', f1, 'L1')).id;
    ueL2 = (await mkUe('NOT201', f1, 'L2')).id;
    ueAutre = (await mkUe('NOT301', f2, 'L1')).id;
    const password = await bcrypt.hash('Passw0rd!', 4);
    const etu = (matricule, f, niveau, extra = {}) => Utilisateur.create({
      matricule, nom: 'Nom', prenom: 'Prénom', email: `${matricule.toLowerCase()}@exemple.com`, password,
      role: 'etudiant', statut: 'actif', filiere_id: f.id, niveau, ...extra });
    await etu('22FS9001', f1, 'L1');
    await etu('22FS9002', f1, 'L1', { notificationsEmail: false });
    await etu('22FS9003', f1, 'L1', { statut: 'suspendu' });
    await etu('22FS9004', f1, 'L2');
    await etu('22FS9005', f2, 'L1');
    await etu('22FS9006', f1, 'L1', { email: null });
  });
  beforeEach(() => mailer.envoyerEnLots.mockClear());

  const idDe = async (titre) => (await Cours.findOne({ where: { titre } })).id;

  it('publier un cours n\'envoie aucun mail automatiquement', async () => {
    expect((await creer({ titre: 'Algèbre silencieuse' })).status).toBe(201);
    await attendre();
    expect(mailer.envoyerEnLots).not.toHaveBeenCalled();
  });

  it('l\'envoi à la demande prévient seulement les étudiants actifs, abonnés, de la bonne filière et du bon niveau', async () => {
    await creer({ titre: 'Algèbre notifiée' });
    await notifierPublication([await idDe('Algèbre notifiée')]);
    expect(mailer.envoyerEnLots).toHaveBeenCalledTimes(1);
    const [adresses, msg] = dernierEnvoi();
    expect(adresses).toEqual(['22fs9001@exemple.com']);
    expect(msg.sujet).toBe('Nouveau cours : Algèbre notifiée');
    expect(msg.html).toContain('NOT101');
  });

  it('un support est annoncé comme support de révision', async () => {
    await creer({ titre: 'Fiche cardio', categorie: 'support' });
    await notifierPublication([await idDe('Fiche cardio')]);
    expect(dernierEnvoi()[1].sujet).toBe('Nouveau support de révision : Fiche cardio');
  });

  it('un cours en attente ne notifie pas, la validation non plus', async () => {
    const c = await Cours.create({ titre: 'Dépôt enseignant', type: 'pdf', cheminFichier: 'x.pdf', ue_id: ueL1, enseignant_id: 1, statut: 'en_attente', anneAcademique: '2026-2027' });
    await notifierPublication([c.id]);
    expect(mailer.envoyerEnLots).not.toHaveBeenCalled();
    const r1 = await request(app).patch(`/api/cours/${c.id}/statut`).set(auth()).send({ statut: 'publie' });
    expect(r1.status).toBe(200);
    await attendre();
    expect(mailer.envoyerEnLots).not.toHaveBeenCalled();
  });

  it('un tronc commun (plusieurs UE) donne un seul mail par étudiant', async () => {
    const a = await Cours.create({ titre: 'Tronc', type: 'pdf', cheminFichier: 'x.pdf', ue_id: ueL1, enseignant_id: 1, statut: 'publie', anneAcademique: '2026-2027' });
    const b = await Cours.create({ titre: 'Tronc', type: 'pdf', cheminFichier: 'x.pdf', ue_id: ueAutre, enseignant_id: 1, statut: 'publie', anneAcademique: '2026-2027' });
    await notifierPublication([a.id, b.id]);
    expect(mailer.envoyerEnLots).toHaveBeenCalledTimes(1);
    expect(dernierEnvoi()[0].sort()).toEqual(['22fs9001@exemple.com', '22fs9005@exemple.com']);
  });

  it('une panne du service de mail ne fait pas échouer la publication', async () => {
    mailer.envoyerEnLots.mockRejectedValueOnce(new Error('SMTP en panne'));
    const r = await creer({ titre: 'Malgré la panne' });
    expect(r.status).toBe(201);
    const id = await idDe('Malgré la panne');
    expect((await notifierPublication([id]))).toEqual(expect.objectContaining({ erreur: true }));
    expect((await Cours.findByPk(id)).statut).toBe('publie');
  });

  it('PATCH /auth/me/notifications active ou coupe les mails', async () => {
    const login = await request(app).post('/api/auth/login').send({ matricule: '22FS9001', password: 'Passw0rd!' });
    const h = { Authorization: `Bearer ${login.body.data.accessToken}` };
    expect((await request(app).patch('/api/auth/me/notifications').set(h).send({ notificationsEmail: 'oui' })).status).toBe(400);
    const off = await request(app).patch('/api/auth/me/notifications').set(h).send({ notificationsEmail: false });
    expect(off.status).toBe(200);
    expect((await request(app).get('/api/auth/me').set(h)).body.data.notificationsEmail).toBe(false);
    await creer({ titre: 'Plus personne' });
    await notifierPublication([await idDe('Plus personne')]);
    expect(mailer.envoyerEnLots).not.toHaveBeenCalled();
  });
});

describe('Administration des notifications', () => {
  const { Cours, UE, NotificationEnvoi } = require('../../src/models');
  let h; let hEtu; let ueId;
  const attendre = () => new Promise((r) => setTimeout(r, 300));

  beforeAll(async () => {
    const a = await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' });
    h = { Authorization: `Bearer ${a.body.data.accessToken}` };
    const e = await request(app).post('/api/auth/login').send({ matricule: '22FS9004', password: 'Passw0rd!' });
    hEtu = { Authorization: `Bearer ${e.body.data.accessToken}` };
    ueId = (await UE.findOne({ where: { code: 'NOT101' } })).id;
  });
  beforeEach(() => mailer.envoyerEnLots.mockClear());

  it('réservé aux administrateurs', async () => {
    expect((await request(app).get('/api/notifications/etat')).status).toBe(401);
    expect((await request(app).get('/api/notifications/etat').set(hEtu)).status).toBe(403);
  });

  it('GET /notifications/etat : SMTP, interrupteur, abonnés', async () => {
    const r = await request(app).get('/api/notifications/etat').set(h);
    expect(r.status).toBe(200);
    expect(r.body.data.actives).toBe(true);
    expect(r.body.data.abonnes.abonnes).toBeGreaterThan(0);
    expect(r.body.data.abonnes.sansEmail).toBeGreaterThan(0);
    expect(JSON.stringify(r.body.data.smtp)).not.toMatch(/pass/i);
  });

  it('l\'historique garde la trace des envois', async () => {
    const r = await request(app).get('/api/notifications/historique').set(h);
    expect(r.status).toBe(200);
    expect(r.body.data.length).toBeGreaterThan(0);
    expect(r.body.data[0]).toEqual(expect.objectContaining({ titre: expect.any(String), statut: expect.any(String) }));
  });

  it('PATCH /reglage suspend les mails sans marquer le contenu, la réactivation puis « renvoyer » les envoie', async () => {
    expect((await request(app).patch('/api/notifications/reglage').set(h).send({ actives: 'non' })).status).toBe(400);
    expect((await request(app).patch('/api/notifications/reglage').set(h).send({ actives: false })).status).toBe(200);

    const c = await Cours.create({ titre: 'Pendant la pause', type: 'pdf', cheminFichier: 'x.pdf', ue_id: ueId, enseignant_id: 1, statut: 'en_attente', anneAcademique: '2026-2027' });
    await request(app).patch(`/api/cours/${c.id}/statut`).set(h).send({ statut: 'publie' });
    await require('../../src/utils/notifications').notifierPublication([c.id]);
    expect(mailer.envoyerEnLots).not.toHaveBeenCalled();
    expect((await NotificationEnvoi.findOne({ where: { cours_id: c.id } })).statut).toBe('desactive');
    expect((await Cours.findByPk(c.id)).notifieLe).toBeNull();

    await request(app).patch('/api/notifications/reglage').set(h).send({ actives: true });
    // 22FS9001 s'est désabonné dans un test précédent
    await require('../../src/models').Utilisateur.update({ notificationsEmail: true }, { where: { matricule: '22FS9001' } });
    const r = await request(app).post(`/api/notifications/renvoyer/${c.id}`).set(h);
    expect(r.status).toBe(200);
    expect(mailer.envoyerEnLots).toHaveBeenCalledTimes(1);
    expect((await NotificationEnvoi.findAll({ where: { cours_id: c.id }, order: [['id', 'DESC']] }))[0].statut).toBe('envoye');
  });

  it('POST /renvoyer refuse un contenu inconnu ou non publié', async () => {
    expect((await request(app).post('/api/notifications/renvoyer/999999').set(h)).status).toBe(404);
    const c = await Cours.create({ titre: 'Brouillon', type: 'pdf', cheminFichier: 'x.pdf', ue_id: ueId, enseignant_id: 1, statut: 'en_attente', anneAcademique: '2026-2027' });
    expect((await request(app).post(`/api/notifications/renvoyer/${c.id}`).set(h)).status).toBe(409);
  });

  it('POST /incident prévient tous les comptes actifs avec une adresse, sans les désabonnés exclus ni les suspendus', async () => {
    expect((await request(app).post('/api/notifications/incident').set(h).send({ message: 'court' })).status).toBe(400);
    mailer.envoyerEnLots.mockResolvedValueOnce({ envoyes: 5, echecs: 0, desactive: false });
    const r = await request(app).post('/api/notifications/incident').set(h).send({ sujet: 'Panne', message: 'Le service est interrompu. Nous travaillons à le rétablir.' });
    expect(r.status).toBe(200);
    const [adresses, msg] = mailer.envoyerEnLots.mock.calls.at(-1);
    expect(msg.sujet).toBe('Panne');
    expect(adresses).toEqual(expect.arrayContaining(['22fs9001@exemple.com', '22fs9002@exemple.com', '22fs9005@exemple.com']));
    expect(adresses).not.toContain('22fs9003@exemple.com'); // compte suspendu
    expect(r.body.data.destinataires).toBe(adresses.length);
    const { NotificationEnvoi } = require('../../src/models');
    expect((await NotificationEnvoi.findOne({ where: { categorie: 'incident' } })).statut).toBe('envoye');
  });

  it('POST /incident limite à un envoi toutes les 5 minutes et refuse les non-admins', async () => {
    expect((await request(app).post('/api/notifications/incident').set(h).send({ message: 'Un second avis immédiat.' })).status).toBe(429);
    expect((await request(app).post('/api/notifications/incident').send({ message: 'Un avis sans droit.' })).status).toBe(401);
  });
});
