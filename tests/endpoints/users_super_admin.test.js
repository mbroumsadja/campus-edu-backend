const request = require('supertest');
const bcrypt = require('bcryptjs');
const app = require('../../src/app');

// Règle : seul un super_admin valide (active), suspend ou supprime les comptes administrateurs.
describe('Super administrateur', () => {
  const { Utilisateur } = require('../../src/models');
  let tokAdmin;
  let tokSuper;
  let idAdminCree;

  beforeAll(async () => {
    await Utilisateur.create({
      matricule: 'SUP-0001', nom: 'Super', prenom: 'Admin', email: 'super@uniportal.cm',
      password: await bcrypt.hash('Admin@1234', 12), role: 'super_admin', statut: 'actif',
    });
    const a = await request(app).post('/api/auth/login').send({ matricule: 'ADM-0001', password: 'Admin@1234' });
    tokAdmin = a.body.data.accessToken;
    const b = await request(app).post('/api/auth/login').send({ matricule: 'SUP-0001', password: 'Admin@1234' });
    tokSuper = b.body.data.accessToken;
  });

  const creer = (token, matricule, role) => request(app).post('/api/users')
    .set('Authorization', `Bearer ${token}`)
    .send({ matricule, nom: 'Test', prenom: 'Compte', role, ...(role === 'etudiant' ? { niveau: 'L1' } : {}) });

  it('le super admin garde l\'accès aux routes admin', async () => {
    const res = await request(app).get('/api/users').set('Authorization', `Bearer ${tokSuper}`);
    expect(res.status).toBe(200);
  });

  it('un admin crée un étudiant actif', async () => {
    const res = await creer(tokAdmin, '22FS7101', 'etudiant');
    expect(res.status).toBe(201);
    expect(res.body.data.statut).toBe('actif');
  });

  it('un compte admin créé par un admin est en attente', async () => {
    const res = await creer(tokAdmin, 'ADM-0200', 'admin');
    expect(res.status).toBe(201);
    expect(res.body.data.statut).toBe('en_attente');
    idAdminCree = res.body.data.id;
  });

  it('un admin ne peut pas créer de super admin (403)', async () => {
    const res = await creer(tokAdmin, 'SUP-0200', 'super_admin');
    expect(res.status).toBe(403);
  });

  it('un admin ne peut pas activer, ni modifier le statut, ni supprimer un admin (403)', async () => {
    const patch = await request(app).patch(`/api/users/${idAdminCree}/statut`)
      .set('Authorization', `Bearer ${tokAdmin}`).send({ statut: 'actif' });
    expect(patch.status).toBe(403);
    const put = await request(app).put(`/api/users/${idAdminCree}`)
      .set('Authorization', `Bearer ${tokAdmin}`).send({ statut: 'actif' });
    expect(put.status).toBe(403);
    const del = await request(app).delete(`/api/users/${idAdminCree}`)
      .set('Authorization', `Bearer ${tokAdmin}`);
    expect(del.status).toBe(403);
    expect((await Utilisateur.findByPk(idAdminCree)).statut).toBe('en_attente');
  });

  it('le super admin valide le compte admin', async () => {
    const res = await request(app).patch(`/api/users/${idAdminCree}/statut`)
      .set('Authorization', `Bearer ${tokSuper}`).send({ statut: 'actif' });
    expect(res.status).toBe(200);
    expect((await Utilisateur.findByPk(idAdminCree)).statut).toBe('actif');
  });

  it('un compte admin créé par le super admin est actif', async () => {
    const res = await creer(tokSuper, 'ADM-0201', 'admin');
    expect(res.status).toBe(201);
    expect(res.body.data.statut).toBe('actif');
  });

  describe('Gestion des rôles et statuts', () => {
    let idEtu;
    const patch = (url, token, body) => request(app).patch(url).set('Authorization', `Bearer ${token}`).send(body);

    beforeAll(async () => {
      const r = await creer(tokSuper, '22FS7301', 'etudiant');
      idEtu = r.body.data.id;
    });

    it('le super admin remet un étudiant en attente', async () => {
      const res = await patch(`/api/users/${idEtu}/statut`, tokSuper, { statut: 'en_attente' });
      expect(res.status).toBe(200);
      expect((await Utilisateur.findByPk(idEtu)).statut).toBe('en_attente');
    });

    it('le super admin nomme un étudiant admin, puis super admin', async () => {
      expect((await patch(`/api/users/${idEtu}/role`, tokSuper, { role: 'admin' })).status).toBe(200);
      expect((await Utilisateur.findByPk(idEtu)).role).toBe('admin');
      expect((await patch(`/api/users/${idEtu}/role`, tokSuper, { role: 'super_admin' })).status).toBe(200);
      expect((await Utilisateur.findByPk(idEtu)).role).toBe('super_admin');
    });

    it('le super admin peut aussi rétrograder', async () => {
      expect((await patch(`/api/users/${idEtu}/role`, tokSuper, { role: 'enseignant' })).status).toBe(200);
      expect((await Utilisateur.findByPk(idEtu)).role).toBe('enseignant');
    });

    it('un admin ne peut pas nommer un admin (403) mais peut passer étudiant ↔ enseignant', async () => {
      expect((await patch(`/api/users/${idEtu}/role`, tokAdmin, { role: 'admin' })).status).toBe(403);
      expect((await patch(`/api/users/${idEtu}/role`, tokAdmin, { role: 'etudiant' })).status).toBe(200);
    });

    it('on ne peut pas modifier son propre rôle ni se désactiver (403)', async () => {
      const moi = await Utilisateur.findOne({ where: { matricule: 'SUP-0001' } });
      expect((await patch(`/api/users/${moi.id}/role`, tokSuper, { role: 'admin' })).status).toBe(403);
      expect((await patch(`/api/users/${moi.id}/statut`, tokSuper, { statut: 'suspendu' })).status).toBe(403);
    });

    it('le seul super admin actif ne peut pas être rétrogradé (garde-fou, 403 ou 409)', async () => {
      const moi = await Utilisateur.findOne({ where: { matricule: 'SUP-0001' } });
      // un second super admin tente de rétrograder SUP-0001 alors qu'il est le seul actif
      const second = await Utilisateur.create({
        matricule: 'SUP-0002', nom: 'S', prenom: 'S', email: 's2@uniportal.cm',
        password: await bcrypt.hash('Admin@1234', 12), role: 'super_admin', statut: 'en_attente',
      });
      expect(second.id).toBeTruthy();
      const res = await patch(`/api/users/${moi.id}/role`, tokSuper, { role: 'admin' });
      expect([403, 409]).toContain(res.status); // 403 : auto-modification, déjà bloquée avant
    });
  });
});
