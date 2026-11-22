// Diagnostic du Blob : stockage utilisé, écriture, relecture, suppression.
const { list, put, del } = require('@vercel/blob');

const LIMITE_GRATUITE = 1024 ** 3; // 1 Go (offre Hobby)

const lire = (e) => {
  const m = String((e && e.message) || e);
  const quota = /suspend|blocked|exceed|limit|quota|usage/i.test(m);
  // Store créé en privé alors que le code dépose en public (ou l'inverse)
  const prive = /private|public access|access.*(not|cannot|can't)/i.test(m);
  const jeton = !quota && !prive && /token|unauthor|forbidden|401|403/i.test(m);
  return {
    message: m,
    cause: prive ? 'store_prive' : quota ? 'quota_depasse' : jeton ? 'jeton_invalide' : 'autre',
    ...(prive ? { conseil: 'Le store semble privé : créez un store Public (Vercel > Storage > Blob), ou définissez BLOB_ACCESS_MODE.' } : {}),
  };
};

const diagnostiquerBlob = async ({ ecrire = true } = {}) => {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  // Identifiant du store déduit du jeton (vercel_blob_rw_<STORE>_<secret>) : il n'est pas secret, le reste du jeton l'est
  const store = token && /^vercel_blob_rw_([A-Za-z0-9]+)_/.exec(token)?.[1]?.toLowerCase();
  const rapport = { jeton_present: !!token, store_jeton: store || null, utilisable: false, lecture: null, ecriture: null, relecture: null, suppression: null };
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
  // Où pointent réellement les documents enregistrés : un jeton changé ne déplace pas les anciens fichiers
  try {
    const { sequelize } = require('../models');
    const [lignes] = await sequelize.query(`
      SELECT substring(u FROM '^https://([^/]+)/') AS hote, count(*)::int AS fichiers
        FROM (
          SELECT chemin_fichier AS u FROM cours_documents
          UNION ALL SELECT chemin_fichier FROM sujets
          UNION ALL SELECT chemin_corrige FROM sujets WHERE chemin_corrige IS NOT NULL
        ) t WHERE u IS NOT NULL GROUP BY 1 ORDER BY 2 DESC`);
    rapport.fichiers_par_hote = lignes.map((l) => ({
      ...l, store: (l.hote || '').split('.')[0].toLowerCase(), meme_store_que_le_jeton: !!store && (l.hote || '').toLowerCase().startsWith(`${store}.`),
    }));
  } catch (_e) { rapport.fichiers_par_hote = null; }
  return rapport;
};

module.exports = { diagnostiquerBlob };
