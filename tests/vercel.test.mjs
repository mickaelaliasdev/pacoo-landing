// Les règles de vercel.json et le fichier d'Apple : node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { router, CONFIG, RACINE } from '../outils/vercel-local.mjs';

const J = 'AbCdEfGhIjKlMnOpQrStU_';

test('l’accueil, /cgu et /privacy ne changent pas', () => {
  assert.equal(router('/').fichier, '/index.html');
  assert.equal(router('/cgu').fichier, '/cgu.html');
  assert.equal(router('/privacy').fichier, '/privacy.html');
  assert.equal(router('/une/page/inconnue').fichier, '/index.html');
  assert.equal(router('/app-ads.txt').fichier, '/app-ads.txt');
  assert.equal(router('/og-image.png').fichier, '/og-image.png');
});

test('/t/<jeton> et /s/<jeton> vont à la fonction, avant la règle « tout vers / »', () => {
  assert.deepEqual(router(`/t/${J}`), { fonction: '/api/invitation', query: `p=t&jeton=${J}`, entetes: {} });
  assert.deepEqual(router(`/s/${J}`), { fonction: '/api/invitation', query: `p=s&jeton=${J}`, entetes: {} });
  assert.equal(router('/t/x').fonction, '/api/invitation', 'un jeton mal formé est jugé par la fonction');
  assert.equal(router('/t/x/y').fichier, '/index.html', 'un chemin plus long n’est pas une invitation');
  const ordre = CONFIG.rewrites.map((r) => r.source);
  assert.ok(ordre.indexOf('/t/:jeton') < ordre.indexOf('/(.*)'));
  assert.ok(ordre.indexOf('/s/:jeton') < ordre.indexOf('/(.*)'));
  assert.equal(ordre.at(-1), '/(.*)');
});

test('le fichier d’Apple : servi tel quel, en application/json', () => {
  const r = router('/.well-known/apple-app-site-association');
  assert.equal(r.fichier, '/.well-known/apple-app-site-association');
  assert.equal(r.entetes['Content-Type'], 'application/json');
  const aasa = JSON.parse(readFileSync(join(RACINE, '.well-known/apple-app-site-association'), 'utf8'));
  assert.deepEqual(aasa, {
    applinks: { details: [{
      appIDs: ['V6L8U758HZ.com.pacoo.app', 'V6L8U758HZ.com.pacoo.app.dev'],
      components: [{ '/': '/t/*' }, { '/': '/s/*' }],
    }] },
  });
});

test('les fichiers de la page existent et sont servis', () => {
  for (const f of ['/invitation/invitation.css', '/invitation/invitation.js', '/fonts/Unbounded-Variable.ttf', '/fonts/GeistMono-Variable.ttf']) {
    assert.equal(router(f).fichier, f, f);
  }
  assert.match(router('/fonts/Unbounded-Variable.ttf').entetes['Cache-Control'], /immutable/);
});

test('aucune clé dans le dépôt', () => {
  const textes = ['vercel.json', 'api/invitation.mjs', 'api/_invitation/base.mjs', 'api/_invitation/page.mjs', 'api/_invitation/traiter.mjs', 'invitation/invitation.js']
    .map((f) => readFileSync(join(RACINE, f), 'utf8')).join('\n');
  assert.doesNotMatch(textes, /sb_publishable_[A-Za-z0-9]/);
  assert.doesNotMatch(textes, /phc_[A-Za-z0-9]{20,}/);
  assert.doesNotMatch(textes, /eyJ[A-Za-z0-9_-]{20,}\./);
  assert.doesNotMatch(textes, /[a-z0-9]{20}\.supabase\.co/);
});
