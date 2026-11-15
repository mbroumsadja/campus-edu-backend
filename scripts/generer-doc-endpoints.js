#!/usr/bin/env node
// Régénère le tableau « Référence complète des endpoints » du README à partir du contrat OpenAPI
// (src/docs/openapi.js), pour que le README ne diverge plus de la documentation en ligne.
//   node scripts/generer-doc-endpoints.js          met à jour README.md
//   node scripts/generer-doc-endpoints.js --check  échoue si le README n'est pas à jour
const fs = require('fs');
const path = require('path');
const spec = require('../src/docs/openapi');

const DEBUT = '<!-- ENDPOINTS:DEBUT -->';
const FIN = '<!-- ENDPOINTS:FIN -->';
const METHODES = ['get', 'post', 'put', 'patch', 'delete'];
const prefixe = spec.servers?.[0]?.url ?? '';

const lignes = [];
for (const tag of spec.tags.map((t) => t.name)) {
  const ops = [];
  for (const [chemin, item] of Object.entries(spec.paths)) {
    for (const m of METHODES) {
      const op = item[m];
      if (op?.tags?.includes(tag)) ops.push({ m, chemin, op });
    }
  }
  if (ops.length === 0) continue;
  lignes.push(`#### ${tag}`, '', '| Méthode | Chemin | Connexion | Description |', '|---|---|---|---|');
  for (const { m, chemin, op } of ops) {
    const auth = op.security?.length ? 'oui' : 'non';
    const resume = (op.summary ?? '').replace(/\|/g, '\\|');
    lignes.push(`| ${m.toUpperCase()} | \`${prefixe}${chemin}\` | ${auth} | ${resume} |`);
  }
  lignes.push('');
}

const bloc = [
  DEBUT,
  `Généré depuis \`src/docs/openapi.js\` (${Object.values(spec.paths).reduce((a, p) => a + METHODES.filter((m) => p[m]).length, 0)} opérations). `
  + 'Les paramètres, corps et réponses détaillés sont dans `/api/v1/docs`. '
  + 'Les routes sont aussi servies sous `/api` (alias de `/api/v1`).',
  '',
  ...lignes,
  FIN,
].join('\n');

const fichier = path.join(__dirname, '..', 'README.md');
const readme = fs.readFileSync(fichier, 'utf8');
const debut = readme.indexOf(DEBUT);
const fin = readme.indexOf(FIN);
if (debut === -1 || fin === -1) {
  console.error(`Marqueurs ${DEBUT} / ${FIN} introuvables dans README.md`);
  process.exit(1);
}
const suivant = readme.slice(0, debut) + bloc + readme.slice(fin + FIN.length);
if (process.argv.includes('--check')) {
  if (suivant !== readme) { console.error('README.md est en retard sur openapi.js : lancez npm run doc:endpoints'); process.exit(1); }
  console.log('README à jour');
} else {
  fs.writeFileSync(fichier, suivant);
  console.log('README.md mis à jour');
}
