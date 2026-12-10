// Tests sans réseau de la page d'invitation : node --test tests/
// Une fausse base répond à la place de Supabase ; aucun appel ne sort de la machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { traiter } from '../api/_invitation/traiter.mjs';
import { TEXTES, texte } from '../api/_invitation/textes.mjs';
import { langueDe, esc } from '../api/_invitation/page.mjs';
import { qrSvg, matriceQR } from '../api/_invitation/qr.mjs';

const JETON = 'AbCdEfGhIjKlMnOpQrStU_';
const ENV = {
  PACOO_BASES: 'dev',
  PACOO_DEV_URL: 'https://dev.exemple.test',
  PACOO_DEV_CLE: 'cle-publiable-factice',
  POSTHOG_DEV_CLE: 'phc_factice_dev',
};
const PACK = { slug: 'minuit-passe', titre: 'Minuit passé', promesse: '…', teintes: { g1: '#3B1EFF', g2: '#FF3EA5', g3: '#FF9A3D' } };
const PACK_EN = { ...PACK, titre: 'After Midnight' };
const QUESTIONS = {
  fr: [
    { niveau: 1, question: 'Quelle chanson te ramène direct en 2016 ?' },
    { niveau: 2, question: 'Quel moment de ta vie referais-tu autrement ?' },
    { niveau: 3, question: 'Qu’est-ce que tu n’as jamais osé me dire ?' },
  ],
  en: [
    { niveau: 1, question: 'What song takes you straight back to 2016?' },
    { niveau: 2, question: 'What moment in your life would you do differently?' },
    { niveau: 3, question: 'What have you never dared to tell me?' },
  ],
};
function valide(langue, extra = {}) {
  return { ok: true, etat: 'valide', type: 'lien', invitant: { prenom: 'Léa' }, langue: 'fr', mot: null,
    pack: langue === 'fr' ? PACK : PACK_EN, questions: QUESTIONS[langue], ...extra };
}
const CATALOGUE = { ok: true, packs: [
  { slug: 'minuit-passe', titre: 'Minuit passé', teintes: PACK.teintes },
  { slug: 'vieux-amis', titre: 'Vieux amis', teintes: { g1: '#00A37A', g2: '#B6FF3B', g3: '#00B3FF' } },
  { slug: 'red-flags', titre: 'Red flags', teintes: { g1: '#FF6A1F', g2: '#FFD23F', g3: '#FF2E63' } },
  { slug: 'souvenirs-d-enfance', titre: 'Souvenirs d’enfance', teintes: { g1: '#6B3BFF', g2: '#2DE2FF', g3: '#FF5FD2' } },
] };

// Une fausse base : `reponse(fonction, args, url)` rend un objet JSON, ou lève (panne).
function fausseBase(reponse) {
  const appels = [];
  const f = async (url, init) => {
    const fonction = url.split('/rpc/')[1];
    const args = JSON.parse(init.body);
    appels.push({ url, fonction, args, apikey: init.headers.apikey });
    const r = await reponse(fonction, args, url);
    if (r instanceof Response) return r;
    return new Response(JSON.stringify(r), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  f.appels = appels;
  return f;
}
async function visite(chemin, reponse, { langue = 'fr-FR,fr;q=0.9', env = ENV, methode = 'GET' } = {}) {
  const fetchImpl = fausseBase(reponse);
  const [p, jeton] = chemin.split('/').filter(Boolean);
  const req = new Request(`https://www.pacoo.co/api/invitation?p=${p}&jeton=${encodeURIComponent(jeton ?? '')}`, {
    method: methode, headers: langue ? { 'Accept-Language': langue } : {},
  });
  const res = await traiter(req, env, fetchImpl);
  return { res, html: await res.text(), appels: fetchImpl.appels };
}
const meta = (html, prop) => {
  const m = html.match(new RegExp(`<meta property="${prop}" content="([^"]*)">`));
  return m && m[1];
};

test('lien valide en français : la page entière, ses textes et ses en-têtes', async () => {
  const { res, html, appels } = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue));
  assert.equal(res.status, 200);
  assert.equal(appels.length, 1);
  assert.deepEqual(appels[0].args, { p_jeton: JETON, p_langue: 'fr' });
  assert.equal(appels[0].apikey, 'cle-publiable-factice');
  assert.match(html, /<html lang="fr">/);
  assert.match(html, /<title>Léa t’invite à jouer · Pacoo<\/title>/);
  assert.match(html, /Léa t’invite à jouer<\/span>/);
  assert.match(html, /« J’ai trois questions pour toi\. Vraiment\. »/); // le message par défaut
  assert.match(html, /Télécharger dans l’App Store/);
  assert.match(html, /Gratuit · Tu arrives directement à la table de Léa\./);
  assert.match(html, /Trois questions du pack/);
  for (const q of QUESTIONS.fr) assert.ok(html.includes(q.question), q.question);
  assert.match(html, /En douceur/); assert.match(html, /Plus près/); assert.match(html, /Sans filtre/);
  assert.match(html, /Ce qui se passe ensuite/);
  assert.match(html, /Tu arrives à la table de Léa/);
  assert.match(html, /Pas encore sur Android\./);
  assert.match(html, /data-state="valid"/);
  assert.match(html, /data-channel="link"/);
  assert.match(html, new RegExp(`data-adresse="https://www.pacoo.co/t/${JETON}"`));
  assert.match(html, /data-posthog="phc_factice_dev"/);
  assert.match(html, new RegExp(`<meta name="apple-itunes-app" content="app-id=6756827303, app-argument=https://www.pacoo.co/t/${JETON}">`));
  assert.match(html, /href="https:\/\/apps\.apple\.com\/app\/id6756827303" data-store/);
  // en-têtes
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.headers.get('x-robots-tag'), /noindex/);
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.match(res.headers.get('content-type'), /^text\/html; charset=utf-8$/);
  const csp = res.headers.get('content-security-policy');
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.match(csp, /connect-src https:\/\/us\.i\.posthog\.com/);
  const nonce = csp.match(/'nonce-([a-f0-9]+)'/)[1];
  assert.match(html, new RegExp(`<style nonce="${nonce}">`));
  assert.doesNotMatch(html, /\sstyle="/, 'aucun attribut style (la CSP le refuserait)');
  assert.doesNotMatch(html, /<script>/, 'aucun script en ligne');
  assert.doesNotMatch(html, /\son[a-z]+=/i, 'aucun gestionnaire en ligne');
});

test('Open Graph : présent dans le HTML brut, dans la langue de l’invitant', async () => {
  const { html } = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue));
  assert.equal(meta(html, 'og:title'), 'Léa t’invite à jouer · Minuit passé');
  assert.equal(meta(html, 'og:description'), 'Minuit passé · 15 cartes, 3 niveaux. Tu joues gratuitement au pack de Léa.');
  assert.equal(meta(html, 'og:type'), 'website');
  assert.equal(meta(html, 'og:url'), `https://www.pacoo.co/t/${JETON}`);
  assert.equal(meta(html, 'og:image'), 'https://www.pacoo.co/og/minuit-passe-fr.jpg');
  assert.equal(meta(html, 'og:locale'), 'fr_FR');
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
});

test('navigateur anglais, invitante française : le corps en anglais, l’aperçu en français', async () => {
  const { html, appels } = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue), { langue: 'en-US,en;q=0.9' });
  assert.deepEqual(appels.map((a) => a.args.p_langue), ['en', 'fr']);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /Léa invited you to play<\/span>/);
  assert.match(html, /“I’ve got three questions for you\. For real\.”/);
  assert.match(html, /Download on the App Store/);
  assert.match(html, /Warm-up/); assert.match(html, /Unfiltered/);
  assert.match(html, /Not on Android yet\./);
  assert.equal(meta(html, 'og:title'), 'Léa t’invite à jouer · Minuit passé');
  assert.equal(meta(html, 'og:locale'), 'fr_FR');
});

test('sans langue (robot d’une messagerie) : corps en anglais, aperçu dans la langue de l’invitant', async () => {
  const { html } = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue, { langue: 'en' }), { langue: '' });
  assert.match(html, /<html lang="en">/);
  assert.equal(meta(html, 'og:title'), 'Léa invited you to play · After Midnight');
  assert.equal(meta(html, 'og:locale'), 'en_US');
});

test('le message de Tom, le prénom absent et le titre trop long', async () => {
  const long = { ...PACK, titre: 'Un nom de pack de trente lettr' };
  const { html } = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue, { mot: 'Viens jouer', invitant: { prenom: '  ' } }));
  assert.match(html, /« Viens jouer »/);
  assert.match(html, /On t’invite à jouer/);
  assert.equal(meta(html, 'og:title'), 'On t’invite à jouer · Minuit passé');
  const r2 = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue, { invitant: { prenom: 'Marie-Hélène' }, pack: long }));
  assert.equal(meta(r2.html, 'og:title'), 'Marie-Hélène t’invite à jouer', 'au-delà de 60 caractères, le titre perd le pack');
  const r3 = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue, { pack: long }));
  assert.equal(meta(r3.html, 'og:title'), 'Léa t’invite à jouer · Un nom de pack de trente lettr');
});

test('code QR (type qr) : même page que le lien, mesuré « qr »', async () => {
  const { html } = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue, { type: 'qr' }));
  assert.match(html, /data-channel="qr"/);
  assert.match(html, /Trois questions du pack/);
});

test('story valide : « Joue avec Léa », « Demander à jouer », deux questions', async () => {
  const { res, html } = await visite(`/s/${JETON}`, (f, a) => valide(a.p_langue, { type: 'story' }));
  assert.equal(res.status, 200);
  assert.match(html, /<title>Joue avec Léa · Pacoo<\/title>/);
  assert.match(html, /Dans la story de Léa/);
  assert.match(html, /<h1>Joue avec Léa<\/h1>/);
  assert.match(html, /Demander à jouer/);
  assert.match(html, /Léa accepte ou refuse chaque demande\./);
  assert.match(html, /Deux questions du pack/);
  assert.ok(html.includes(QUESTIONS.fr[0].question) && html.includes(QUESTIONS.fr[1].question));
  assert.match(html, /Ta demande part chez Léa/);
  assert.match(html, /Si Léa accepte, vous jouez\./);
  assert.match(html, /data-channel="story"/);
  assert.equal(meta(html, 'og:url'), `https://www.pacoo.co/s/${JETON}`);
});

test('table déjà commencée', async () => {
  const { res, html } = await visite(`/t/${JETON}`, (f, a) => ({ ok: true, etat: 'commencee', type: 'lien', invitant: { prenom: 'Léa' }, langue: 'fr', mot: null, pack: PACK }));
  assert.equal(res.status, 200);
  assert.match(html, /La table de Léa a déjà commencé/);
  assert.match(html, /Installe Pacoo : tu pourras demander à Léa de jouer à deux\./);
  assert.match(html, /class="scene eteint"/);
  assert.match(html, /data-state="started"/);
  assert.ok(meta(html, 'og:title'));
});

for (const etat of ['expire', 'desactive', 'pleine', 'inconnu']) {
  test(`lien qui ne marche plus (${etat}) : le même écran, aucun nom, trois packs`, async () => {
    const { res, html, appels } = await visite(`/t/${JETON}`, (f) => (f === 'catalogue' ? CATALOGUE : { ok: true, etat }));
    assert.equal(res.status, 404);
    assert.match(html, /Ce lien ne marche plus/);
    assert.match(html, /Il n’est plus valable, ou la table est complète\./);
    assert.match(html, /Des packs à jouer avec tes amis/);
    assert.match(html, /Vieux amis/); assert.match(html, /Red flags/);
    assert.doesNotMatch(html, /Souvenirs/, 'trois packs, pas quatre');
    assert.doesNotMatch(html, /Léa/);
    assert.match(html, /data-state="dead"/);
    assert.match(html, /data-adresse=""/, 'un lien mort n’est pas copié');
    assert.deepEqual(appels.map((a) => a.fonction), ['apercu_invitation', 'catalogue']);
  });
}

test('la base ne répond pas : « La page ne s’affiche pas »', async () => {
  for (const reponse of [() => { throw new Error('réseau'); }, () => new Response('oups', { status: 500 }), () => ({ ok: false, erreur: 'x' })]) {
    const { res, html } = await visite(`/t/${JETON}`, reponse);
    assert.equal(res.status, 503);
    assert.match(html, /La page ne s’affiche pas/);
    assert.match(html, /Vérifie ta connexion, puis recharge la page\./);
    assert.match(html, new RegExp(`href="/t/${JETON}" data-recharger`));
    assert.match(html, /data-state="error"/);
  }
});

test('aucune base réglée : la page en panne, sans appel', async () => {
  const { res, appels } = await visite(`/t/${JETON}`, () => valide('fr'), { env: {} });
  assert.equal(res.status, 503);
  assert.equal(appels.length, 0);
});

test('un jeton mal formé n’appelle pas la base', async () => {
  for (const mauvais of ['x', 'AbCdEfGhIjKlMnOpQrStU', 'AbCdEfGhIjKlMnOpQrStU_X', 'AbCdEfGhIjKlMnOpQr%3Cs%3E', '%22%3E%3Cscript%3E']) {
    const { res, html, appels } = await visite(`/t/${mauvais}`, () => { throw new Error('ne doit pas être appelé'); });
    assert.equal(appels.length, 0, mauvais);
    assert.equal(res.status, 404);
    assert.match(html, /Ce lien ne marche plus/);
    assert.doesNotMatch(html, /<script>/);
  }
});

test('un message piégé est rendu inoffensif (texte et attributs)', async () => {
  const piege = '"><script>alert(1)</script>';
  const { html } = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue, {
    mot: piege,
    invitant: { prenom: `<img src=x onerror=alert(1)>'"` },
    pack: { slug: '"><x', titre: '</title><script>alert(2)</script>', teintes: { g1: '#fff;}body{display:none', g2: 'red', g3: '#FF9A3D' } },
    questions: [{ niveau: 1, question: '</p><script>alert(3)</script>' }],
  }));
  assert.doesNotMatch(html, /<script>alert/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html.replace(/&lt;img src=x onerror=alert\(1\)&gt;/g, ''), /onerror/, 'onerror seulement en texte échappé');
  assert.match(html, /&quot;&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /&lt;\/title&gt;&lt;script&gt;alert\(2\)&lt;\/script&gt;/);
  assert.match(html, /content="&lt;img src=x onerror=alert\(1\)&gt;&#x27;&quot; t’invite à jouer/);
  assert.doesNotMatch(html, /display:none/, 'une teinte invalide est remplacée');
  assert.match(html, /--g1:#3B1EFF/);
  // le HTML reste bien formé : un seul <title>, une seule </head>
  assert.equal(html.match(/<title>/g).length, 1);
  assert.equal(html.match(/<\/head>/g).length, 1);
});

test('deux bases : la première qui connaît le jeton gagne, avec sa clé PostHog', async () => {
  const env = { ...ENV, PACOO_BASES: 'prod,dev', PACOO_PROD_URL: 'https://prod.exemple.test', PACOO_PROD_CLE: 'cle-prod', POSTHOG_PROD_CLE: 'phc_prod' };
  const { html, appels } = await visite(`/t/${JETON}`, (f, a, url) => (url.startsWith('https://prod') ? { ok: true, etat: 'inconnu' } : valide(a.p_langue)), { env });
  assert.deepEqual(appels.map((a) => a.url.split('/rest')[0]), ['https://prod.exemple.test', 'https://dev.exemple.test']);
  assert.match(html, /data-posthog="phc_factice_dev"/);
  assert.match(html, /data-state="valid"/);
});

test('HEAD : les en-têtes sans le corps ; POST refusé', async () => {
  const { res, html } = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue), { methode: 'HEAD' });
  assert.equal(res.status, 200);
  assert.equal(html, '');
  const { res: r2 } = await visite(`/t/${JETON}`, () => valide('fr'), { methode: 'POST' });
  assert.equal(r2.status, 405);
  assert.equal(r2.headers.get('cache-control'), 'no-store');
  assert.equal(r2.headers.get('referrer-policy'), 'no-referrer');
});

test('la langue du navigateur', () => {
  assert.equal(langueDe('fr-FR,fr;q=0.9,en;q=0.8'), 'fr');
  assert.equal(langueDe('fr-CA'), 'fr');
  assert.equal(langueDe('en-US,fr;q=0.9'), 'en');
  assert.equal(langueDe('de-DE,fr;q=0.9'), 'en');
  assert.equal(langueDe('en;q=0.5,fr;q=0.8'), 'fr');
  assert.equal(langueDe(''), 'en');
  assert.equal(langueDe(null), 'en');
});

test('échappement', () => {
  assert.equal(esc(`<a href="x" title='y'>&</a>`), '&lt;a href=&quot;x&quot; title=&#x27;y&#x27;&gt;&amp;&lt;/a&gt;');
});

test('le code QR de l’ordinateur : version 4 pour une adresse d’invitation, dans le HTML', async () => {
  assert.equal(matriceQR(`https://www.pacoo.co/t/${JETON}`).length, 33);
  assert.match(qrSvg('https://www.pacoo.co/t/x', 'Code'), /^<svg class="qr" viewBox="0 0 29 29"/);
  const { html } = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue));
  assert.match(html, /<svg class="qr" viewBox="0 0 37 37" role="img" aria-label="Code QR qui ouvre l’invitation sur ton téléphone"/);
});

test('le badge officiel d\'Apple : un seul par page, dans la langue de la page', async () => {
  const compter = (html) => (html.match(/class="badge-apple"/g) || []).length;
  const fr = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue));
  assert.equal(compter(fr.html), 1);
  assert.match(fr.html, /download-on-the-app-store\/black\/fr-fr" width="171" height="54" alt="Télécharger dans l’App Store"/);
  const en = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue), { langue: 'en-US,en;q=0.9' });
  assert.equal(compter(en.html), 1);
  assert.match(en.html, /black\/en-us"/);
  const story = await visite(`/s/${JETON}`, (f, a) => valide(a.p_langue, { type: 'story' }));
  assert.equal(compter(story.html), 1);
  assert.match(fr.res.headers.get('content-security-policy'), /img-src 'self' data: https:\/\/toolbox\.marketingtools\.apple\.com;/);
});

test('le crédit d\'Apple : une fois sous chaque page qui montre le badge, jamais sur la panne', async () => {
  const compter = (html) => (html.match(/class="credit/g) || []).length;
  const fr = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue));
  assert.equal(compter(fr.html), 1);
  assert.match(fr.html, /Apple et le logo Apple sont des marques d’Apple Inc\., déposées aux États-Unis et dans d’autres pays\./);
  const en = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue), { langue: 'en-US,en;q=0.9' });
  assert.match(en.html, /Apple and the Apple logo are trademarks of Apple Inc\., registered in the U\.S\. and other countries\./);
  const panne = await visite(`/t/${JETON}`, () => { throw new Error('réseau'); });
  assert.equal(panne.res.status, 503);
  assert.equal(compter(panne.html), 0);
});

test('la typographie française du message : espace fine insécable, en français seulement', async () => {
  const { typoFr } = await import('../api/_invitation/page.mjs');
  const F = ' ';
  assert.equal(typoFr('Trois questions, une soirée. Tu viens ?'), `Trois questions, une soirée. Tu viens${F}?`);
  assert.equal(typoFr('Prêt?! Allez; vite: maintenant'), `Prêt${F}?! Allez${F}; vite${F}: maintenant`);
  assert.equal(typoFr('On dit «ok» ?'), `On dit «${F}ok${F}»${F}?`);
  assert.equal(typoFr('À 20:30, pacoo.co/?x'), 'À 20:30, pacoo.co/?x');
  const fr = await visite(`/s/${JETON}`, (f, a) => valide(a.p_langue, { type: 'story', mot: 'Tu viens ?' }));
  assert.match(fr.html, new RegExp(`Tu viens${F}\\?`));
  const en = await visite(`/s/${JETON}`, (f, a) => valide(a.p_langue, { type: 'story', langue: 'en', mot: 'You in ?' }), { langue: 'en-US,en;q=0.9' });
  assert.match(en.html, /You in \?/);
});

test('image d’aperçu : celle du pack dans la langue de l’invitant, sinon l’image du site', async () => {
  const en = await visite(`/t/${JETON}`, (f, a) => ({ ...valide(a.p_langue), langue: 'en' }));
  assert.equal(meta(en.html, 'og:image'), 'https://www.pacoo.co/og/minuit-passe-en.jpg');
  const inconnu = await visite(`/t/${JETON}`, (f, a) => ({ ...valide(a.p_langue), pack: { ...PACK, slug: 'pack-futur' } }));
  assert.equal(meta(inconnu.html, 'og:image'), 'https://www.pacoo.co/og-image.png');
});

test('chaque image d’aperçu déclarée existe, en 1200 × 630, et pèse moins de 300 ko', async () => {
  const { IMAGES_OG } = await import('../api/_invitation/og.mjs');
  const { readFileSync } = await import('node:fs');
  assert.ok(IMAGES_OG.size >= 10);
  for (const nom of IMAGES_OG) {
    const octets = readFileSync(new URL(`../og/${nom}.jpg`, import.meta.url));
    assert.ok(octets.length < 300_000, `${nom} : ${octets.length} octets`);
    assert.equal(octets[0], 0xff); assert.equal(octets[1], 0xd8, `${nom} est un JPEG`);
    let i = 2; let taille = null;
    while (i < octets.length) {
      const marque = octets[i + 1]; const long = octets.readUInt16BE(i + 2);
      if (marque >= 0xc0 && marque <= 0xc2) { taille = [octets.readUInt16BE(i + 7), octets.readUInt16BE(i + 5)]; break; }
      i += 2 + long;
    }
    assert.deepEqual(taille, [1200, 630], nom);
  }
});

// ——— Sans prénom (SPEC E17, TEXTES.md « Sans prénom », décision de Mickael du 10 déc. 2026) :
// hors de l'app, aucun nom et jamais le pseudo.
const titre = (html) => html.match(/<title>([^<]*)<\/title>/)[1];
const SANS_NOM = [undefined, null, '', '   ', 42];
const anonyme = (prenom) => (prenom === undefined ? { pseudo: 'micka6' } : { prenom, pseudo: 'micka6' });

test('sans prénom : chaque texte qui nomme a sa variante sans nom, dans les deux langues', () => {
  for (const L of ['fr', 'en']) {
    for (const [cle, modele] of Object.entries(TEXTES[L])) {
      if (cle.endsWith('.sansNom')) {
        assert.doesNotMatch(modele, /\{n\}/, `${L} ${cle} ne nomme personne`);
        assert.ok(TEXTES[L][cle.slice(0, -'.sansNom'.length)] !== undefined, `${L} ${cle} a sa clé d'origine`);
      } else if (modele.includes('{n}')) {
        assert.ok(TEXTES[L][`${cle}.sansNom`], `${L} ${cle} a une variante sans nom`);
      }
    }
  }
  assert.equal(texte('fr', 'web.qui', { n: '' }), 'On t’invite à jouer');
  assert.equal(texte('en', 'web.qui', { n: '' }), 'You’re invited to play');
  assert.equal(texte('fr', 'web.qui', { n: 'Léa' }), 'Léa t’invite à jouer', 'un prénom présent ne change rien');
  assert.throws(() => texte('fr', 'web.etape1', { n: '' }), /sans variante/);
});

test('sans prénom, lien en français : aucun nom, aucun pseudo, aucun visage, partout', async () => {
  for (const prenom of SANS_NOM) {
    const { html } = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue, { invitant: anonyme(prenom) }));
    assert.equal(titre(html), 'On t’invite à jouer · Pacoo', String(prenom));
    assert.match(html, /<span>On t’invite à jouer<\/span>/);
    assert.match(html, /<span class="qui">On t’invite<\/span>/, 'la face du carton');
    assert.match(html, /aria-label="Invitation à jouer\u00a0: Minuit passé"/);
    assert.match(html, /Gratuit · Tu arrives directement à la table\./);
    assert.match(html, /Tu arrives à la table<small>Tu joues gratuitement à ce pack\.<\/small>/);
    assert.match(html, /Tu joues gratuitement à ce pack, chacun sur son téléphone\./, 'la version ordinateur');
    assert.equal(meta(html, 'og:title'), 'On t’invite à jouer · Minuit passé');
    assert.equal(meta(html, 'og:description'), 'Minuit passé · 15 cartes, 3 niveaux. Tu joues gratuitement à ce pack.');
    assert.equal(meta(html, 'og:image:alt'), 'Invitation à jouer\u00a0: Minuit passé');
    assert.doesNotMatch(html, /micka6|Quelqu|Someone|undefined|null|class="av"/i);
  }
});

test('sans prénom, lien en anglais (corps et aperçu)', async () => {
  const { html } = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue, { langue: 'en', invitant: anonyme('') }), { langue: 'en-US,en;q=0.9' });
  assert.equal(titre(html), 'You’re invited to play · Pacoo');
  assert.match(html, /<span>You’re invited to play<\/span>/);
  assert.match(html, /<span class="qui">You’re invited<\/span>/);
  assert.match(html, /aria-label="Invitation to play: After Midnight"/);
  assert.match(html, /Free · You land right at the table\./);
  assert.match(html, /You land at the table<small>You play this pack for free\.<\/small>/);
  assert.match(html, /You’re playing this pack for free, each on your own phone\./);
  assert.equal(meta(html, 'og:title'), 'You’re invited to play · After Midnight');
  assert.equal(meta(html, 'og:description'), 'After Midnight · 15 cards, 3 levels. You’re playing this pack for free.');
  assert.doesNotMatch(html, /micka6|Quelqu|Someone|class="av"/i);
});

test('sans prénom : la story et la table commencée, dans les deux langues', async () => {
  const fr = await visite(`/s/${JETON}`, (f, a) => valide(a.p_langue, { type: 'story', invitant: anonyme('') }));
  assert.equal(titre(fr.html), 'Viens jouer · Pacoo');
  assert.match(fr.html, /<span>Depuis une story<\/span>/);
  assert.match(fr.html, /<h1>Viens jouer<\/h1>/);
  assert.match(fr.html, /La personne qui t’invite accepte ou refuse chaque demande\./);
  assert.match(fr.html, /Ta demande part<small>Si la réponse est oui, vous jouez\.<\/small>/);
  assert.doesNotMatch(fr.html, /micka6|Quelqu|class="av"/i);
  const en = await visite(`/s/${JETON}`, (f, a) => valide(a.p_langue, { type: 'story', langue: 'en', invitant: anonyme(null) }), { langue: 'en-US,en;q=0.9' });
  assert.equal(titre(en.html), 'Come and play · Pacoo');
  assert.match(en.html, /<span>From a story<\/span>/);
  assert.match(en.html, /<h1>Come and play<\/h1>/);
  assert.match(en.html, /The person inviting you accepts or declines each request\./);
  assert.match(en.html, /Your request is sent<small>If the answer is yes, you play together\.<\/small>/);
  assert.doesNotMatch(en.html, /micka6|Someone|class="av"/i);
  const commencee = (L) => (f, a) => ({ ok: true, etat: 'commencee', type: 'lien', invitant: anonyme(' '), langue: L, mot: null, pack: a.p_langue === 'fr' ? PACK : PACK_EN });
  const cf = await visite(`/t/${JETON}`, commencee('fr'));
  assert.match(cf.html, /<h1>La table a déjà commencé<\/h1><p class="sous">Installe Pacoo\u00a0: tu pourras demander à jouer à deux\.<\/p>/);
  assert.equal(titre(cf.html), 'On t’invite à jouer · Pacoo');
  const ce = await visite(`/t/${JETON}`, commencee('en'), { langue: 'en-US,en;q=0.9' });
  assert.match(ce.html, /<h1>The table has already started<\/h1><p class="sous">Install Pacoo, and you can ask to play one-on-one\.<\/p>/);
  for (const h of [cf.html, ce.html]) assert.doesNotMatch(h, /micka6|Quelqu|Someone|class="av"/i);
});

test('un prénom présent ne change rien, même si le pseudo est là', async () => {
  const { html } = await visite(`/t/${JETON}`, (f, a) => valide(a.p_langue, { invitant: { prenom: ' Léa ', pseudo: 'lea_92' } }));
  assert.equal(titre(html), 'Léa t’invite à jouer · Pacoo');
  assert.match(html, /<span class="av" aria-hidden="true">L<\/span>/);
  assert.equal(meta(html, 'og:title'), 'Léa t’invite à jouer · Minuit passé');
  assert.doesNotMatch(html, /lea_92/);
});
