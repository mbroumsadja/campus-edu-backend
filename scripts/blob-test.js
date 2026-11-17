#!/usr/bin/env node
// Test de l'état du Blob : taille utilisée, écriture, lecture, suppression.
//
//   node scripts/blob-test.js              -> rapport complet
//   node scripts/blob-test.js --sans-ecriture   -> ne fait que lire (aucun fichier de test créé)
//
// Variable requise : BLOB_READ_WRITE_TOKEN (celle du backend). BLOB_ACCESS_MODE (public par défaut).
// Le fichier de test (quelques octets) est supprimé aussitôt après l'écriture.
// Code de sortie : 0 = Blob utilisable, 1 = Blob bloqué ou en erreur.

require('dotenv').config();
const { list, put, del } = require('@vercel/blob');

const LIMITE_GRATUITE = 1024 ** 3; // 1 Go (offre Hobby)
const SANS_ECRITURE = process.argv.includes('--sans-ecriture');
const token = process.env.BLOB_READ_WRITE_TOKEN;
const mo = (o) => `${(o / (1024 * 1024)).toFixed(1)} Mo`;
const ok = (m) => console.log(`  OK      ${m}`);
const ko = (m) => console.log(`  ERREUR  ${m}`);

const explique = (e) => {
  const m = String(e && e.message || e);
  if (/suspend|blocked|exceed|limit|quota|usage/i.test(m)) return `${m}\n          -> quota dépassé : le store est bloqué (Hobby : environ 30 jours, ou passage en Pro)`;
  if (/token|unauthor|forbidden|401|403/i.test(m)) return `${m}\n          -> jeton invalide ou d'un autre store : vérifie BLOB_READ_WRITE_TOKEN`;
  return m;
};

(async () => {
  console.log('Test du Blob\n');
  if (!token) { ko('BLOB_READ_WRITE_TOKEN absent (.env ou variable d\'environnement)'); process.exit(1); }
  let bloque = false;

  // 1. Lecture : liste et taille totale
  console.log('1. Lecture (list)');
  try {
    let curseur, total = 0, nb = 0;
    const gros = [];
    do {
      const page = await list({ token, cursor: curseur, limit: 1000 });
      for (const b of page.blobs) { total += b.size; nb += 1; gros.push(b); }
      curseur = page.hasMore ? page.cursor : undefined;
    } while (curseur);
    const pct = (total / LIMITE_GRATUITE) * 100;
    ok(`${nb} fichiers, ${mo(total)} utilisés (${pct.toFixed(1)} % de 1 Go)`);
    if (pct >= 100) ko('stockage au-dessus de la limite gratuite');
    else if (pct >= 80) console.log('  ATTENTION plus de 80 % du stockage gratuit');
    gros.sort((a, b) => b.size - a.size);
    console.log('  Les 5 plus gros fichiers :');
    gros.slice(0, 5).forEach((b) => console.log(`    ${mo(b.size).padStart(9)}  ${b.pathname}`));
  } catch (e) { bloque = true; ko(explique(e)); }

  // 2. Écriture, relecture, suppression
  if (SANS_ECRITURE) console.log('\n2. Écriture ignorée (--sans-ecriture)');
  else {
    console.log('\n2. Écriture (put), relecture (fetch), suppression (del)');
    let url;
    try {
      const r = await put(`test/blob-test-${Date.now()}.txt`, 'test campusedu', {
        access: process.env.BLOB_ACCESS_MODE || 'public', token, addRandomSuffix: true, contentType: 'text/plain',
      });
      url = r.url; ok(`écriture : ${url}`);
    } catch (e) { bloque = true; ko(`écriture : ${explique(e)}`); }
    if (url) {
      try {
        const rep = await fetch(url);
        const txt = await rep.text();
        if (rep.ok && txt === 'test campusedu') ok('relecture HTTP');
        else { bloque = true; ko(`relecture HTTP ${rep.status} (le transfert peut être bloqué)`); }
      } catch (e) { bloque = true; ko(`relecture : ${explique(e)}`); }
      try { await del(url, { token }); ok('suppression du fichier de test'); }
      catch (e) { ko(`suppression : ${explique(e)}`); }
    }
  }

  console.log(bloque ? '\nRésultat : Blob BLOQUÉ ou en erreur.' : '\nRésultat : Blob utilisable.');
  process.exit(bloque ? 1 : 0);
})();
