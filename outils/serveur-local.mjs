// Essai local des pages d'invitation : sert les fichiers du site comme Vercel (vercel.json imité) et appelle
// la fonction /api/invitation. Les réglages viennent de l'environnement de la commande (jamais du dépôt) :
//   PACOO_BASES=dev PACOO_DEV_URL=… PACOO_DEV_CLE=… POSTHOG_DEV_CLE=… node outils/serveur-local.mjs [port]
// Pas pour la production. Exclu du déploiement par .vercelignore.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { router, RACINE } from './vercel-local.mjs';
import fonction from '../api/invitation.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json',
};
const port = Number(process.argv[2] || 8787);

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const r = router(url.pathname);
  try {
    if (r.fonction) {
      const requete = new Request(`http://localhost:${port}${r.fonction}?${r.query}`, { method: req.method, headers: req.headers });
      const reponse = await fonction.fetch(requete);
      res.writeHead(reponse.status, Object.fromEntries(reponse.headers));
      res.end(Buffer.from(await reponse.arrayBuffer()));
      return;
    }
    if (!r.fichier) { res.writeHead(404); res.end(); return; }
    const corps = await readFile(join(RACINE, r.fichier));
    res.writeHead(200, { 'Content-Type': TYPES[extname(r.fichier)] || 'application/octet-stream', ...r.entetes });
    res.end(corps);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(String(e));
  }
}).listen(port, () => console.log(`Pages d'invitation : http://localhost:${port}/t/<jeton>`));
