// Une visite de /t/<jeton> ou /s/<jeton> (réécrite par vercel.json vers /api/invitation?p=t&jeton=…).
// Le format du jeton est vérifié avant tout appel à la base : un jeton mal formé donne « Ce lien ne marche
// plus » sans rien demander à personne.

import { lireBases, lireApercu, lirePacks } from './base.mjs';
import { modele, rendre, langueDe } from './page.mjs';

export const JETON = /^[A-Za-z0-9_-]{22}$/;

function lireChemin(url) {
  let prefixe = url.searchParams.get('p');
  let jeton = url.searchParams.get('jeton');
  if (!prefixe || jeton === null) {
    const m = url.pathname.match(/^\/([ts])\/([^/]*)\/?$/);
    if (m) { prefixe = prefixe || m[1]; jeton = jeton ?? decodeURIComponent(m[2]); }
  }
  return { prefixe: prefixe === 's' ? 's' : 't', jeton: jeton || '' };
}

export function entetes(nonce) {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': [
      "default-src 'none'",
      "script-src 'self'",
      `style-src 'self' 'nonce-${nonce}'`,
      "img-src 'self' data: https://toolbox.marketingtools.apple.com",
      "font-src 'self'",
      'connect-src https://us.i.posthog.com',
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
    ].join('; '),
  };
}

export async function traiter(request, env, fetchImpl = fetch) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' } });
  }
  const url = new URL(request.url);
  const { prefixe, jeton } = lireChemin(url);
  const langue = langueDe(request.headers.get('accept-language'));
  const bases = lireBases(env);

  let lecture, lectureOg, packs;
  const bienForme = JETON.test(jeton);
  if (!bienForme) {
    // Aucun appel, pas même au catalogue : la page morte sans ses packs.
    lecture = { base: bases[0], apercu: { ok: true, etat: 'inconnu' } };
  } else if (!bases.length) {
    lecture = { panne: true };
  } else {
    lecture = await lireApercu(bases, jeton, langue, fetchImpl);
    const a = lecture.apercu;
    if (a && (a.etat === 'valide' || a.etat === 'commencee') && (a.langue === 'fr' || a.langue === 'en') && a.langue !== langue) {
      // L'aperçu des messageries parle la langue de l'invitant (NOTE § 3, point 3).
      lectureOg = await lireApercu([lecture.base], jeton, a.langue, fetchImpl);
    }
  }
  if (bienForme && lecture.apercu && lecture.apercu.etat !== 'valide' && lecture.apercu.etat !== 'commencee' && lecture.base) {
    packs = await lirePacks(lecture.base, langue, fetchImpl);
  }

  const m = modele({ prefixe, jeton: bienForme ? jeton : '', langue, lecture, lectureOg, packs, base: lecture.base });
  const nonce = crypto.randomUUID().replace(/-/g, '');
  const status = m.page === 'panne' ? 503 : m.page === 'morte' ? 404 : 200;
  const html = rendre(m, nonce);
  return new Response(request.method === 'HEAD' ? null : html, { status, headers: entetes(nonce) });
}
