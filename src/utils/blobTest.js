// Diagnostic du Blob : stockage utilisé, écriture, relecture, suppression.
const { list, put, del } = require('@vercel/blob');

const LIMITE_GRATUITE = 1024 ** 3; // 1 Go (offre Hobby)

const lire = (e) => {
  const m = String((e && e.message) || e);
  const quota = /suspend|blocked|exceed|limit|quota|usage/i.test(m);
  const jeton = !quota && /token|unauthor|forbidden|401|403/i.test(m);
  return { message: m, cause: quota ? 'quota_depasse' : jeton ? 'jeton_invalide' : 'autre' };
};

const diagnostiquerBlob = async ({ ecrire = true } = {}) => {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  const rapport = { jeton_present: !!token, utilisable: false, lecture: null, ecriture: null, relecture: null, suppression: null };
  if (!token) return rapport;
  let bloque = false;

  try {
    let curseur; let total = 0; let nb = 0; const fichiers = [];
    do {
      const page = await list({ token, cursor: curseur, limit: 1000 });
      for (const b of page.blobs) { total += b.size; nb += 1; fichiers.push({ nom: b.pathname, octets: b.size }); }
      curseur = page.hasMore ? page.cursor : undefined;
    } while (curseur);
    fichiers.sort((a, b) => b.octets - a.octets);
    rapport.lecture = {
      ok: true, fichiers: nb, octets: total, mo: +(total / 1048576).toFixed(1),
      pourcentage_limite_gratuite: +((total / LIMITE_GRATUITE) * 100).toFixed(1),
      plus_gros: fichiers.slice(0, 5),
    };
  } catch (e) { bloque = true; rapport.lecture = { ok: false, ...lire(e) }; }

  if (ecrire) {
    let url;
    try {
      const r = await put(`test/blob-test-${Date.now()}.txt`, 'test campusedu', {
        access: process.env.BLOB_ACCESS_MODE || 'public', token, addRandomSuffix: true, contentType: 'text/plain',
      });
      url = r.url; rapport.ecriture = { ok: true };
    } catch (e) { bloque = true; rapport.ecriture = { ok: false, ...lire(e) }; }
    if (url) {
      try {
        const rep = await fetch(url);
        const ok = rep.ok && (await rep.text()) === 'test campusedu';
        if (!ok) bloque = true;
        rapport.relecture = ok ? { ok } : { ok, message: `HTTP ${rep.status} (le transfert peut être bloqué)` };
      } catch (e) { bloque = true; rapport.relecture = { ok: false, ...lire(e) }; }
      try { await del(url, { token }); rapport.suppression = { ok: true }; }
      catch (e) { rapport.suppression = { ok: false, ...lire(e) }; }
    }
  }
  rapport.utilisable = !bloque;
  return rapport;
};

module.exports = { diagnostiquerBlob };
