// Une imitation des règles de vercel.json, pour les tests et le serveur local (pas pour la production).
// Ce que dit la doc de Vercel (vercel.com/docs/project-configuration/vercel-json, 14 août 2026) :
// un fichier qui existe passe avant les réécritures ; les réécritures s'appliquent dans l'ordre ;
// « :nom » vaut un segment de chemin, « (.*) » le reste.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CONFIG = JSON.parse(readFileSync(join(RACINE, 'vercel.json'), 'utf8'));

function motif(source) {
  // « (…) » est une expression régulière telle quelle ; « :nom » un segment ; le reste, du texte littéral.
  const noms = [];
  const re = source.split(/(\([^)]*\)|:[A-Za-z_]+)/).map((morceau) => {
    if (morceau.startsWith('(')) { noms.push(null); return morceau; }
    if (morceau.startsWith(':')) { noms.push(morceau.slice(1)); return '([^/]+)'; }
    return morceau.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).join('');
  return { re: new RegExp(`^${re}$`), noms };
}
function correspond(source, chemin) {
  const { re, noms } = motif(source);
  const m = chemin.match(re);
  if (!m) return null;
  return Object.fromEntries(noms.map((n, i) => [n, m[i + 1]]).filter(([n]) => n));
}
const fichierExiste = (chemin) => {
  const f = join(RACINE, decodeURIComponent(chemin));
  return f.startsWith(RACINE) && existsSync(f) && statSync(f).isFile();
};

// Rend { fichier } (chemin servi), ou { fonction, query } (la fonction et sa requête), et les en-têtes du fichier.
export function router(chemin) {
  const entetes = {};
  for (const h of CONFIG.headers || []) if (correspond(h.source, chemin)) for (const { key, value } of h.headers) entetes[key] = value;
  if (chemin === '/') return { fichier: '/index.html', entetes };
  if (fichierExiste(chemin)) return { fichier: chemin, entetes };
  for (const r of CONFIG.rewrites || []) {
    const p = correspond(r.source, chemin);
    if (!p) continue;
    const dest = r.destination.replace(/:([A-Za-z_]+)/g, (_, n) => encodeURIComponent(p[n] ?? ''));
    const [base, query = ''] = dest.split('?');
    if (base.startsWith('/api/')) return { fonction: base, query, entetes };
    return { fichier: base === '/' ? '/index.html' : base, entetes };
  }
  return { fichier: null, entetes };
}
