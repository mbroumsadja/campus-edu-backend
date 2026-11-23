const request = require('supertest');
const bcrypt = require('bcryptjs');
const app = require('../../src/app');

describe('Modification d\'un compte', () => {
  const { Utilisateur } = require('../../src/models');
  let tokAdmin; let tokSuper; let idEtu; let idAdmin;
  const put = (tok, id, body) => request(app).put(`/api/users/${id}`).set('Authorization', `Bearer ${tok}`).send(body);

  beforeAll(async () => {
    await Utilisateur.create({ matricule: 'SUP-0900', nom: 'Super', prenom: 'Admin', email: 'sup900@uniportal.cm',
      password: await bcrypt.hash('Admin@1234', 12), role: 'super_admin', statut: 'actif' });
    tokAdmin = (await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' })).body.data.accessToken;
    tokSuper = (await request(app).post('/api/auth/login').send({ matricule: 'SUP-0900', password: 'Admin@1234' })).body.data.accessToken;
    idEtu = (await Utilisateur.create({ matricule: '22FS9901', nom: 'Etu', prenom: 'Un', role: 'etudiant', statut: 'actif', niveau: 'L1', password: await bcrypt.hash('x', 4) })).id;
    idAdmin = (await Utilisateur.create({ matricule: 'ADM-0900', nom: 'Adm', prenom: 'Deux', role: 'admin', statut: 'actif', password: await bcrypt.hash('x', 4) })).id;
  });

  it('le super admin modifie identité, matricule, niveau et mot de passe', async () => {
    const r = await put(tokSuper, idEtu, { nom: 'Nouveau', prenom: 'Nom', matricule: '22fs9902', niveau: 'L2', password: 'Nouveau@1234' });
    expect(r.status).toBe(200);
    expect(r.body.data.matricule).toBe('22FS9902');
    expect(r.body.data.niveau).toBe('L2');
    const login = await request(app).post('/api/auth/login').send({ matricule: '22FS9902', password: 'Nouveau@1234' });
    expect(login.status).toBe(200);
  });

  it('refuse un matricule déjà pris et un mot de passe trop court', async () => {
    expect((await put(tokSuper, idEtu, { matricule: 'ADM-0900' })).status).toBe(409);
    expect((await put(tokSuper, idEtu, { password: 'court' })).status).toBe(400);
  });

  it('le super admin modifie un compte administrateur', async () => {
    const r = await put(tokSuper, idAdmin, { nom: 'Renommé' });
    expect(r.status).toBe(200);
    expect(r.body.data.nom).toBe('Renommé');
  });

  it('un simple admin ne modifie pas un compte administrateur, mais bien un étudiant', async () => {
    expect((await put(tokAdmin, idAdmin, { nom: 'Pirate' })).status).toBe(403);
    expect((await put(tokAdmin, idEtu, { prenom: 'Admin OK' })).status).toBe(200);
  });
});
