process.env.REGISTER_RATE_LIMIT_MAX = '100';

const request = require('supertest');
const app = require('../../src/app');

describe('POST /api/auth/register', () => {
  const { Filiere, Ecole } = require('../../src/models');
  let filiere;
  const corps = (extra = {}) => ({
    matricule: '24FS7001', nom: 'Doe', prenom: 'Jane', email: 'jane.doe@gmail.com',
    filiere_id: filiere.id, niveau: 'L2', password: 'MotDePasse1', ...extra,
  });
  const envoyer = (extra) => request(app).post('/api/auth/register').send(corps(extra));

  beforeAll(async () => {
    const ecole = await Ecole.findOne();
    filiere = await Filiere.create({ code: 'REG1', nom: 'Filière Reg', ecole_id: ecole.id, actif: true });
  });
  afterEach(() => { delete process.env.INSCRIPTION_VALIDATION; delete process.env.INSCRIPTION_OUVERTE; });

  it('crée un compte étudiant actif et ouvre une session', async () => {
    const res = await envoyer();
    expect(res.status).toBe(201);
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.utilisateur).toMatchObject({ matricule: '24FS7001', role: 'etudiant', niveau: 'L2' });
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${res.body.data.accessToken}`);
    expect(me.status).toBe(200);
    const login = await request(app).post('/api/auth/login').send({ matricule: '24FS7001', password: 'MotDePasse1' });
    expect(login.status).toBe(200);
  });

  it('refuse un doublon de matricule ou d\'e-mail', async () => {
    expect((await envoyer()).status).toBe(409);
    expect((await envoyer({ matricule: '24FS7002' })).status).toBe(409);
  });

  it('ignore tout rôle fourni et refuse les matricules du personnel', async () => {
    const res = await envoyer({ matricule: '24FS7003', email: 'a3@gmail.com', role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.data.utilisateur.role).toBe('etudiant');
    expect((await envoyer({ matricule: 'ADM9999', email: 'a4@gmail.com' })).status).toBe(400);
  });

  it('valide les champs', async () => {
    expect((await envoyer({ password: 'court', matricule: '24FS7005', email: 'a5@gmail.com' })).status).toBe(400);
    expect((await envoyer({ niveau: 'L9', matricule: '24FS7005', email: 'a5@gmail.com' })).status).toBe(400);
    expect((await envoyer({ filiere_id: 999999, matricule: '24FS7005', email: 'a5@gmail.com' })).status).toBe(400);
  });

  it('met le compte en attente si la validation est exigée', async () => {
    process.env.INSCRIPTION_VALIDATION = 'true';
    const res = await envoyer({ matricule: '24FS7006', email: 'a6@gmail.com' });
    expect(res.status).toBe(201);
    expect(res.body.data.accessToken).toBeUndefined();
    const login = await request(app).post('/api/auth/login').send({ matricule: '24FS7006', password: 'MotDePasse1' });
    expect(login.status).toBe(403);
  });

  it('refuse quand les inscriptions sont fermées', async () => {
    process.env.INSCRIPTION_OUVERTE = 'false';
    expect((await envoyer({ matricule: '24FS7007', email: 'a7@gmail.com' })).status).toBe(403);
  });
});

describe('POST /api/auth/register : noms et adresses fantaisistes', () => {
  const { Filiere } = require('../../src/models');
  const identite = require('../../src/utils/identite');
  let f;
  const go = async (extra) => {
    f = f || (await Filiere.findOne({ where: { code: 'REG1' } }));
    return request(app).post('/api/auth/register').send({
      matricule: `24FS${Math.floor(1000 + Math.random() * 8999)}`, nom: 'Mbouda', prenom: 'Aïcha', email: `aicha${Date.now()}${Math.random().toString(36).slice(2, 5)}@gmail.com`,
      filiere_id: f.id, niveau: 'L2', password: 'MotDePasse1', ...extra,
    });
  };

  it.each([['Teste', 'nom'], ['test', 'prenom'], ['aaaa', 'nom'], ['Jean2', 'prenom'], ['qsdfgh', 'nom'], ['Nom', 'nom']])('refuse « %s » comme %s', async (valeur, champ) => {
    const res = await go({ [champ]: valeur });
    expect(res.status).toBe(400);
    expect(res.body.errors[0].field).toBe(champ);
  });

  it('accepte de vrais noms composés ou accentués', async () => {
    expect((await go({ nom: 'Ngo Bidias', prenom: 'Marie-Thérèse' })).status).toBe(201);
    expect((await go({ nom: 'Ibrahim', prenom: 'Yaya' })).status).toBe(201);
  });

  it.each(['test@gmail.com', 'jean@mailinator.com', 'jean@exemple.com', 'x@yopmail.com'])('refuse l\'adresse %s', async (email) => {
    const res = await go({ email });
    expect(res.status).toBe(400);
    expect(res.body.errors[0].field).toBe('email');
  });

  it('refuse un domaine qui ne reçoit pas de courrier (vérification DNS)', async () => {
    process.env.VERIFIER_MAIL_DNS = 'true';
    const spy = jest.spyOn(identite, 'domaineAccepteLeCourrier').mockResolvedValue(false);
    const res = await go({ email: 'marie@domaine-inexistant-xyz.cm' });
    process.env.VERIFIER_MAIL_DNS = 'false';
    spy.mockRestore();
    expect(res.status).toBe(400);
    expect(res.body.errors[0].message).toMatch(/ne peut pas recevoir/);
  });
});

describe('Inscription avec code de confirmation par mail', () => {
  const { Filiere, Utilisateur, InscriptionEnAttente } = require('../../src/models');
  const mailer = require('../../src/utils/mailer');
  let f; let codes; let liens = []; let spyActif; let spyUn;
  const base = (extra = {}) => ({ matricule: '24FS8001', nom: 'Mbouda', prenom: 'Aïcha', email: 'aichambouda@gmail.com', filiere_id: f.id, niveau: 'L2', password: 'MotDePasse1', ...extra });
  const inscrire = (extra) => request(app).post('/api/auth/register').send(base(extra));
  const verifier = (code, email = 'aichambouda@gmail.com') => request(app).post('/api/auth/register/verifier').send({ email, code });
  const dernierCode = () => codes.at(-1);

  beforeAll(async () => {
    f = await Filiere.findOne({ where: { code: 'REG1' } });
    spyActif = jest.spyOn(mailer, 'actif').mockReturnValue(true);
    codes = [];
    spyUn = jest.spyOn(mailer, 'envoyerUn').mockImplementation(async (to, { sujet, texte }) => { codes.push(sujet.match(/\d{6}/)[0]); liens.push(texte.match(/https:\/\/\S+/)[0]); return true; });
  });
  afterAll(() => { spyActif.mockRestore(); spyUn.mockRestore(); });

  it('envoie un code et ne crée pas encore le compte', async () => {
    const res = await inscrire();
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ verification: true, email: 'aichambouda@gmail.com', expire_dans: 900, renvoi_dans: 60 });
    expect(res.body.data.accessToken).toBeUndefined();
    expect(await Utilisateur.count({ where: { matricule: '24FS8001' } })).toBe(0);
    expect(spyUn.mock.calls.at(-1)[0]).toBe('aichambouda@gmail.com');
  });

  it('le mail contient un lien direct vers la page de confirmation, avec l\'adresse et le code', () => {
    expect(liens.at(-1)).toBe(`https://campus-edu-theta.vercel.app/verification?email=aichambouda%40gmail.com&code=${dernierCode()}`);
  });

  it('refuse un mauvais code puis accepte le bon et ouvre la session', async () => {
    const mauvais = dernierCode() === '000000' ? '111111' : '000000';
    const r1 = await verifier(mauvais);
    expect(r1.status).toBe(400);
    expect(r1.body.message).toMatch(/4 essai/);
    expect((await request(app).post('/api/auth/register/verifier').send({ email: 'aichambouda@gmail.com', code: 'abc' })).status).toBe(400);
    const ok = await verifier(dernierCode());
    expect(ok.status).toBe(201);
    expect(ok.body.data.accessToken).toBeTruthy();
    expect(ok.body.data.utilisateur).toMatchObject({ matricule: '24FS8001', role: 'etudiant' });
    expect(await InscriptionEnAttente.count({ where: { email: 'aichambouda@gmail.com' } })).toBe(0);
    const login = await request(app).post('/api/auth/login').send({ matricule: '24FS8001', password: 'MotDePasse1' });
    expect(login.status).toBe(200);
  });

  it('le code ne sert qu\'une fois', async () => {
    expect((await verifier(dernierCode())).status).toBe(404);
  });

  it('bloque après 5 essais erronés', async () => {
    await inscrire({ matricule: '24FS8002', email: 'paulessomba@gmail.com' });
    const bon = dernierCode();
    const faux = bon === '123456' ? '654321' : '123456';
    for (let i = 0; i < 5; i++) expect((await verifier(faux, 'paulessomba@gmail.com')).status).toBe(400);
    expect((await verifier(bon, 'paulessomba@gmail.com')).status).toBe(429);
    expect(await Utilisateur.count({ where: { matricule: '24FS8002' } })).toBe(0);
  });

  it('expire au bout de 15 minutes', async () => {
    await inscrire({ matricule: '24FS8003', email: 'rosendam@gmail.com' });
    const bon = dernierCode();
    await InscriptionEnAttente.update({ expire_le: new Date(Date.now() - 1000) }, { where: { email: 'rosendam@gmail.com' } });
    expect((await verifier(bon, 'rosendam@gmail.com')).status).toBe(410);
  });

  it('renvoi : un par minute, nouveau code, ancien invalidé', async () => {
    await inscrire({ matricule: '24FS8004', email: 'yvestchinda@gmail.com' });
    const ancien = dernierCode();
    const trop = await request(app).post('/api/auth/register/renvoyer').send({ email: 'yvestchinda@gmail.com' });
    expect(trop.status).toBe(429);
    await InscriptionEnAttente.update({ dernier_envoi: new Date(Date.now() - 61000) }, { where: { email: 'yvestchinda@gmail.com' } });
    const ok = await request(app).post('/api/auth/register/renvoyer').send({ email: 'yvestchinda@gmail.com' });
    expect(ok.status).toBe(200);
    const nouveau = dernierCode();
    if (nouveau !== ancien) expect((await verifier(ancien, 'yvestchinda@gmail.com')).status).toBe(400);
    expect((await verifier(nouveau, 'yvestchinda@gmail.com')).status).toBe(201);
  });

  it('un échec d\'envoi du mail n\'enregistre rien', async () => {
    spyUn.mockResolvedValueOnce(false);
    const res = await inscrire({ matricule: '24FS8005', email: 'leafotso@gmail.com' });
    expect(res.status).toBe(502);
    expect(await InscriptionEnAttente.count({ where: { email: 'leafotso@gmail.com' } })).toBe(0);
  });

  it('INSCRIPTION_CODE=false crée le compte directement', async () => {
    process.env.INSCRIPTION_CODE = 'false';
    const res = await inscrire({ matricule: '24FS8006', email: 'marcbiya@gmail.com' });
    delete process.env.INSCRIPTION_CODE;
    expect(res.status).toBe(201);
    expect(res.body.data.accessToken).toBeTruthy();
  });
});
