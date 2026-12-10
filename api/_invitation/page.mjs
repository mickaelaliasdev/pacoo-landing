// La page d'une invitation, fabriquée par le serveur : les balises Open Graph doivent être dans le HTML
// renvoyé (les messageries ne lancent pas le JavaScript). Tout ce qui vient de la base (prénom, message,
// pack, questions) passe par esc() avant d'entrer dans le texte ou dans un attribut.
// Spécification : pacoo-app, specs/2026-12-09-invitations/SPEC.md « Les pages web » et prototype.html.

import { TEXTES, NIVEAUX, texte } from './textes.mjs';
import { IMAGES_OG, IMAGE_GENERIQUE } from './og.mjs';
import { qrSvg } from './qr.mjs';

export const SITE = 'https://www.pacoo.co';
export const APP_ID = '6756827303';
export const STORE = `https://apps.apple.com/app/id${APP_ID}`;
const VERSION = '1'; // à changer quand invitation.css ou invitation.js changent (cache des navigateurs)
const TEINTES_DEFAUT = { g1: '#3B1EFF', g2: '#FF3EA5', g3: '#FF9A3D' };

// Échappement HTML (OWASP : & < > " ') : sûr dans le texte et dans un attribut entre guillemets.
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;' }[c]));
}

// La langue du corps : celle que le navigateur préfère (fr… → FR, sinon EN).
export function langueDe(acceptLanguage) {
  const prefs = String(acceptLanguage || '')
    .split(',')
    .map((p, i) => {
      const [tag, ...params] = p.trim().split(';');
      const q = params.map((x) => x.trim()).find((x) => x.startsWith('q='));
      return { tag: tag.toLowerCase(), q: q ? Number(q.slice(2)) || 0 : 1, i };
    })
    .filter((p) => p.tag && p.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  return prefs[0]?.tag.startsWith('fr') ? 'fr' : 'en';
}

const hex = (c) => (typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c) ? c : null);
function teintes(pack) {
  const t = pack?.teintes || {};
  return { g1: hex(t.g1) || TEINTES_DEFAUT.g1, g2: hex(t.g2) || TEINTES_DEFAUT.g2, g3: hex(t.g3) || TEINTES_DEFAUT.g3 };
}
// Le prénom de l'invitant, ou '' s'il est vide, absent ou fait d'espaces : les textes prennent alors leur
// variante sans nom (textes.mjs). Seul `invitant.prenom` est lu : jamais le pseudo (SPEC E17).
const prenomDe = (apercu) => (typeof apercu?.invitant?.prenom === 'string' ? apercu.invitant.prenom.trim() : '');
const guillemets = (langue, s) => (langue === 'fr' ? `« ${s} »` : `“${s}”`);
// La typographie française dans le message de l'invitant : une espace fine insécable (U+202F) avant ? ! ; : »
// et après «, pour que « Tu viens ? » ne laisse jamais le « ? » seul sur une ligne. Les espaces présentes
// deviennent fines ; il en manque une, on l'ajoute (pas après une barre ni un chiffre : adresses, heures).
const FINE = '\u202F';
export function typoFr(s) {
  return s
    .replace(/[ \u00A0\u202F]+([?!;:»])/g, `${FINE}$1`)
    .replace(/([^\s\u00A0\u202F?!;:«»\/])([?!;]+|»)/g, `$1${FINE}$2`)
    .replace(/([^\s\u00A0\u202F?!;:«»\/\d])(:)(?=\s|$)/g, `$1${FINE}$2`)
    .replace(/«[ \u00A0\u202F]*/g, `«${FINE}`);
}
const motDe = (apercu, langue) => {
  const m = typeof apercu?.mot === 'string' ? apercu.mot.trim() : '';
  if (!m) return TEXTES[langue]['carton.mot'];
  const langueMot = apercu.langue === 'fr' || apercu.langue === 'en' ? apercu.langue : langue;
  return langueMot === 'fr' ? typoFr(m) : m;
};
const titrePack = (pack) => (typeof pack?.titre === 'string' ? pack.titre.trim() : '');
const slugPack = (pack) => (typeof pack?.slug === 'string' && /^[a-z0-9-]{1,60}$/.test(pack.slug) ? pack.slug : '');

// Le nom du pack sur la face : une taille qui garde le mot le plus long dans la largeur (≈ 200 px).
function tailleNom(titre) {
  const plusLong = Math.max(1, ...titre.split(/\s+/).map((m) => [...m].length));
  return Math.max(18, Math.min(31, Math.floor(200 / (plusLong * 0.8))));
}

// ——— Le modèle : ce que la page montre, d'après l'aperçu. ———
// page : lien | story | commencee | morte | panne ; state (mesure) : valid | started | dead | error.
export function modele({ prefixe, jeton, langue, lecture, lectureOg, packs, base }) {
  const channelDuChemin = prefixe === 's' ? 'story' : 'link';
  const commun = { langue, jeton, posthog: base?.posthog || '' };
  if (!lecture || lecture.panne) return { ...commun, page: 'panne', state: 'error', channel: channelDuChemin, chemin: `/${prefixe}/${jeton}` };
  const a = lecture.apercu;
  if (a.etat !== 'valide' && a.etat !== 'commencee') {
    return { ...commun, page: 'morte', state: 'dead', channel: channelDuChemin, packs: (packs || []).slice(0, 3) };
  }
  const type = a.type === 'story' ? 'story' : a.type === 'qr' ? 'qr' : 'lien';
  const adresse = `${SITE}/${type === 'story' ? 's' : 't'}/${jeton}`;
  const og = lectureOg?.apercu && (lectureOg.apercu.etat === 'valide' || lectureOg.apercu.etat === 'commencee') ? lectureOg.apercu : a;
  const ogLangue = a.langue === 'fr' || a.langue === 'en' ? a.langue : langue;
  return {
    ...commun,
    page: a.etat === 'commencee' ? 'commencee' : type === 'story' ? 'story' : 'lien',
    state: a.etat === 'commencee' ? 'started' : 'valid',
    channel: type === 'story' ? 'story' : type === 'qr' ? 'qr' : 'link',
    adresse,
    prenom: prenomDe(a),
    mot: motDe(a, langue),
    pack: titrePack(a.pack),
    slug: slugPack(a.pack),
    teintes: teintes(a.pack),
    questions: (Array.isArray(a.questions) ? a.questions : [])
      .filter((q) => [1, 2, 3].includes(q?.niveau) && typeof q.question === 'string')
      .slice(0, 3),
    og: { langue: ogLangue, prenom: prenomDe(og), pack: titrePack(og.pack) || titrePack(a.pack) },
  };
}

// ——— Les morceaux ———
const T = (m, cle, vars) => esc(texte(m.langue, cle, vars));
const PILE = '<svg viewBox="0 0 30 26" aria-hidden="true"><g fill="#fff"><rect x="12" y="2" width="12" height="17" rx="1.5" transform="rotate(21 18 10)" opacity=".34"/><rect x="8" y="3" width="12" height="17" rx="1.5" transform="rotate(10 14 11)" opacity=".62"/><rect x="3" y="5" width="12" height="17" rx="1.5" transform="rotate(-14 9 13)"/></g></svg>';
const QR_PETIT = '<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="#fff" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/></g><g fill="#fff"><rect x="14" y="14" width="2.6" height="2.6" rx=".5"/><rect x="18.4" y="14" width="2.6" height="2.6" rx=".5"/><rect x="16.2" y="16.2" width="2.6" height="2.6" rx=".5"/><rect x="14" y="18.4" width="2.6" height="2.6" rx=".5"/><rect x="18.4" y="18.4" width="2.6" height="2.6" rx=".5"/></g></svg>';
const RECHARGE = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#0B0A12" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9"/><path d="M19.5 4v5h-5"/></svg>';

const logo = () => `<header class="logo"><span class="pile">${PILE}</span>pacoo</header>`;
// Le visage : l'initiale du prénom ; sans prénom, aucun visage (pas d'initiale tirée du pseudo).
const avatar = (prenom) => (prenom ? `<span class="av" aria-hidden="true">${esc([...prenom][0].toUpperCase())}</span>` : '');
const points = (n) => `<span class="pts" aria-hidden="true">${[1, 2, 3].map((i) => `<i${i <= n ? ' class="on"' : ''}></i>`).join('')}</span>`;
const niveau = (m, n) => {
  const nom = esc(NIVEAUX[m.langue][n - 1]);
  return `<div class="ct">${points(n)}${n === 3 ? `<b>${nom}</b>` : nom}</div>`;
};
const carteQuestion = (m, q, classe) => `<div class="${classe} n${q.niveau}">${niveau(m, q.niveau)}<p class="q">${esc(q.question)}</p></div>`;

// Le badge officiel d'Apple, servi par Apple, non modifié, dans la langue de la page (règles d'Apple :
// « Use only the badge artwork provided », « Use the preferred black badge », un seul badge par page).
const BADGE = {
  fr: { src: 'https://toolbox.marketingtools.apple.com/api/badges/download-on-the-app-store/black/fr-fr', l: 171 },
  en: { src: 'https://toolbox.marketingtools.apple.com/api/badges/download-on-the-app-store/black/en-us', l: 162 },
};
function badge(m) {
  const b = BADGE[m.langue] || BADGE.en;
  return `<a class="badge-apple" href="${STORE}" data-store><img src="${b.src}" width="${b.l}" height="54" alt="${T(m, 'web.store')}"></a>`;
}
// Nos boutons blancs (« Demander à jouer » de la story) : ils mènent aussi à l'App Store.
function bouton(m, cle) {
  return `<a class="badge" href="${STORE}" data-store><span>${T(m, cle)}</span></a>`;
}
const android = (m) => `<p class="note">${T(m, 'web.android.pas')}</p>`;
// Le crédit qu'Apple demande quand le badge paraît : tout en bas, une seule fois (seulement là où le badge se voit).
const credit = (m, tel = true) => `<footer class="credit${tel ? ' tel' : ''}">${T(m, 'web.credit.apple')}</footer>`;

function face(m) {
  const court = `pacoo.co/${m.channel === 'story' ? 's' : 't'}/${m.jeton.slice(0, 5)}`;
  return `<div class="face"><i class="holo"></i><i class="rayures"></i><i class="spec"></i><i class="reflet"></i><i class="voile"></i>
<div class="haut">${avatar(m.prenom)}<span class="qui">${T(m, 'carton.qui', { n: m.prenom })}</span><span class="pile">${PILE}</span></div>
<p class="mot">${esc(guillemets(m.langue, m.mot))}</p>
${m.pack ? `<p class="nom">${esc(m.pack)}</p>` : ''}
<p class="mentions">${T(m, 'carton.mentions')}</p>
<i class="couture"></i><i class="liseg"></i><i class="lised"></i>
<div class="talon"><span>${esc(court)}</span>${QR_PETIT}</div></div>`;
}

// Le carton vivant : les questions derrière lui (lien), la lueur, la matière, la lumière qui suit le doigt.
function scene(m, { questions = true, eteint = false } = {}) {
  const alt = texte(m.langue, 'web.alt.carton', { n: m.prenom, pack: m.pack || 'Pacoo' });
  const qs = questions && !eteint ? m.questions.map((q) => carteQuestion(m, q, 'qc')).join('') : '';
  return `<div class="scene${qs ? ' avec-questions' : ''}${eteint ? ' eteint' : ''}" role="img" aria-label="${esc(alt)}">
<div class="lueur"></div>${qs ? `<div class="qcs" aria-hidden="true">${qs}</div>` : ''}
<div class="tenu" aria-hidden="true"><div class="carton">${face(m)}</div></div></div>`;
}

const etapes = (m, story) => `<ol class="etapes">
<li><span>${T(m, 'web.etape1')}<small>${T(m, 'web.etape1.ligne')}</small></span></li>
<li><span>${T(m, 'web.etape2')}<small>${T(m, 'web.etape2.ligne')}</small></span></li>
<li><span>${story ? T(m, 'webS.etape3', { n: m.prenom }) : T(m, 'web.etape3', { n: m.prenom })}<small>${story ? T(m, 'webS.etape3.ligne', { n: m.prenom }) : T(m, 'web.etape3.ligne', { n: m.prenom })}</small></span></li></ol>`;

const encadreQR = (m) => `<div class="encadre-qr">${qrSvg(m.adresse, T(m, 'web.alt.code'))}<div><b>${T(m, 'web.ordi.scanne')}</b><p>${T(m, 'web.ordi.scanne.ligne')}</p></div></div>`;

// ——— Les pages ———
function corpsLien(m) {
  return `${logo()}<main class="grille lien">
<section class="intro"><p class="qui">${avatar(m.prenom)}<span>${T(m, 'web.qui', { n: m.prenom })}</span></p>
<h1 class="titre-mot">${esc(guillemets(m.langue, m.mot))}</h1></section>
${scene(m)}
<section class="tel action">${badge(m)}<p class="verite">${T(m, 'web.verite', { n: m.prenom })}</p></section>
<section class="ordi">${m.pack ? `<p class="texte-ordi">${T(m, 'web.ordi.texte', { pack: m.pack, n: m.prenom })}</p>` : ''}${encadreQR(m)}</section>
${m.questions.length ? `<section class="tel"><h2>${T(m, 'web.questions')}</h2><div class="liste-q">${m.questions.map((q) => carteQuestion(m, q, 'mq')).join('')}</div></section>` : ''}
<section class="suite"><h2>${T(m, 'web.ensuite')}</h2>${etapes(m, false)}</section>
<section class="tel bas">${android(m)}</section></main>${credit(m)}`;
}

function corpsStory(m) {
  const deux = m.questions.slice(0, 2);
  return `${logo()}<main class="grille story">
<section class="intro"><p class="qui">${avatar(m.prenom)}<span>${T(m, 'webS.qui', { n: m.prenom })}</span></p>
<h1>${T(m, 'webS.titre', { n: m.prenom })}</h1><p class="mot">${esc(guillemets(m.langue, m.mot))}</p></section>
${scene(m, { questions: false })}
<section class="tel action">${bouton(m, 'webS.demander')}<p class="verite">${T(m, 'webS.verite', { n: m.prenom })}</p></section>
<section class="ordi"><p class="texte-ordi">${T(m, 'webS.verite', { n: m.prenom })}</p>${encadreQR(m)}</section>
${deux.length ? `<section class="tel"><h2>${T(m, 'webS.questions')}</h2><div class="liste-q">${deux.map((q) => carteQuestion(m, q, 'mq')).join('')}</div></section>` : ''}
<section class="suite"><h2>${T(m, 'web.ensuite')}</h2>${etapes(m, true)}</section>
<section class="tel bas">${badge(m)}${android(m)}</section></main>${credit(m)}`;
}

function corpsCommencee(m) {
  return `${logo()}<main class="grille commencee">
<section class="intro"><h1>${T(m, 'web.commencee.titre', { n: m.prenom })}</h1><p class="sous">${T(m, 'web.commencee.texte', { n: m.prenom })}</p></section>
${scene(m, { eteint: true })}
<section class="tel bas">${badge(m)}${android(m)}</section>
<section class="ordi">${encadreQR(m)}</section></main>${credit(m)}`;
}

function corpsMorte(m) {
  const packs = m.packs.map((p, i) => `<div class="pk pk${i + 1}"><span>${esc(titrePack(p))}</span></div>`).join('');
  return `${logo()}<main class="simple morte">
<h1>${T(m, 'mort.titre')}</h1><p class="sous">${T(m, 'mort.texte')}</p>
${packs ? `<h2>${T(m, 'web.packs')}</h2><div class="packs">${packs}</div>` : ''}
<section class="bas">${badge(m)}${android(m)}</section></main>${credit(m, false)}`;
}

function corpsPanne(m) {
  return `${logo()}<main class="simple panne">
<h1>${T(m, 'web.panne.titre')}</h1><p class="sous">${T(m, 'web.panne.texte')}</p>
<section class="bas"><a class="badge" href="${esc(m.chemin)}" data-recharger>${RECHARGE}<span>${T(m, 'web.panne.recharger')}</span></a></section></main>`;
}

// Les couleurs du pack (validées en #RRGGBB), dans un <style> autorisé par la politique de contenu.
function styleDynamique(m) {
  const regles = [];
  const t = m.teintes || TEINTES_DEFAUT;
  regles.push(`:root{--g1:${t.g1};--g2:${t.g2};--g3:${t.g3}}`);
  if (m.pack) regles.push(`.face .nom{font-size:${tailleNom(m.pack)}px}`);
  (m.packs || []).forEach((p, i) => {
    const c = teintes(p);
    regles.push(`.pk${i + 1}{--g1:${c.g1};--g2:${c.g2};--g3:${c.g3}}`);
  });
  return regles.join('');
}

function balisesOg(m) {
  const lignes = [];
  const meta = (prop, val) => lignes.push(`<meta property="${prop}" content="${esc(val)}">`);
  if (m.page === 'lien' || m.page === 'story' || m.page === 'commencee') {
    const L = m.og.langue;
    let titre = texte(L, 'partage.apercu.titre', { n: m.og.prenom, pack: m.og.pack });
    if (!m.og.pack || [...titre].length > 60) titre = texte(L, 'web.qui', { n: m.og.prenom });
    const description = texte(L, 'partage.apercu.description', { n: m.og.prenom, pack: m.og.pack }).replace(/^ · /, '');
    const image = m.slug && IMAGES_OG.has(`${m.slug}-${L}`) ? `/og/${m.slug}-${L}.jpg` : IMAGE_GENERIQUE;
    meta('og:title', titre);
    meta('og:description', description);
    meta('og:type', 'website');
    meta('og:url', m.adresse);
    meta('og:image', SITE + image);
    meta('og:image:width', '1200');
    meta('og:image:height', '630');
    meta('og:image:alt', texte(L, 'web.alt.carton', { n: m.og.prenom, pack: m.og.pack || 'Pacoo' }));
    meta('og:locale', L === 'fr' ? 'fr_FR' : 'en_US');
    meta('og:site_name', 'Pacoo');
    lignes.push(`<meta name="twitter:card" content="summary_large_image">`);
  } else {
    meta('og:title', m.page === 'morte' ? texte(m.langue, 'mort.titre') : 'Pacoo');
    meta('og:type', 'website');
    meta('og:image', SITE + IMAGE_GENERIQUE);
    meta('og:site_name', 'Pacoo');
    lignes.push(`<meta name="twitter:card" content="summary_large_image">`);
  }
  return lignes.join('\n');
}

function titreOnglet(m) {
  if (m.page === 'story') return texte(m.langue, 'webS.onglet', { n: m.prenom });
  if (m.page === 'lien' || m.page === 'commencee') return texte(m.langue, 'web.t.onglet', { n: m.prenom });
  return `${texte(m.langue, m.page === 'morte' ? 'mort.titre' : 'web.panne.titre')} · Pacoo`;
}

export function rendre(m, nonce) {
  const corps = { lien: corpsLien, story: corpsStory, commencee: corpsCommencee, morte: corpsMorte, panne: corpsPanne }[m.page](m);
  const banniere = m.adresse ? `app-id=${APP_ID}, app-argument=${m.adresse}` : `app-id=${APP_ID}`;
  const donnees = [
    ['page', m.page], ['channel', m.channel], ['state', m.state], ['lang', m.langue],
    ['adresse', m.adresse || ''], ['posthog', m.posthog || ''],
  ].map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
  return `<!doctype html>
<html lang="${m.langue}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(titreOnglet(m))}</title>
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#06050B">
<meta name="apple-itunes-app" content="${esc(banniere)}">
${balisesOg(m)}
<link rel="icon" type="image/png" href="/logo.png">
<link rel="preload" href="/fonts/Unbounded-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/invitation/invitation.css?v=${VERSION}">
<style nonce="${esc(nonce)}">${styleDynamique(m)}</style>
<script src="/invitation/invitation.js?v=${VERSION}" defer></script>
</head>
<body class="page-${m.page}" ${donnees}>
<div class="page">
${corps}
</div>
</body>
</html>
`;
}
