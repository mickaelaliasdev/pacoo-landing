// La lecture de l'aperçu d'une invitation dans les bases de Pacoo, sans compte (clé publiable).
// Les bases se lisent dans l'ordre de PACOO_BASES (« dev » aujourd'hui, « prod,dev » à la sortie) ;
// la première qui connaît le jeton gagne. Les réglages viennent de Vercel, jamais du dépôt (public) :
//   PACOO_<BASE>_URL, PACOO_<BASE>_CLE (clé publiable), POSTHOG_<BASE>_CLE (clé de projet PostHog).

export const DELAI_MS = 4000;

export function lireBases(env) {
  const noms = String(env.PACOO_BASES || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const bases = [];
  for (const nom of noms) {
    if (!/^[a-z]+$/.test(nom)) continue;
    const N = nom.toUpperCase();
    const url = String(env[`PACOO_${N}_URL`] || '').replace(/\/+$/, '');
    const cle = String(env[`PACOO_${N}_CLE`] || '');
    if (!/^https?:\/\/[^\s/]+$/.test(url) || !cle) continue;
    bases.push({ nom, url, cle, posthog: String(env[`POSTHOG_${N}_CLE`] || '') });
  }
  return bases;
}

// Un appel à une fonction du serveur. Lève une erreur si le réseau, le délai ou la réponse ne vont pas.
export async function appeler(base, fonction, args, fetchImpl = fetch) {
  const r = await fetchImpl(`${base.url}/rest/v1/rpc/${fonction}`, {
    method: 'POST',
    headers: { apikey: base.cle, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(DELAI_MS),
  });
  if (!r.ok) throw new Error(`${fonction} : HTTP ${r.status}`);
  const json = await r.json();
  if (!json || typeof json !== 'object') throw new Error(`${fonction} : réponse illisible`);
  return json;
}

// Rend { base, apercu } (la base qui connaît le jeton), ou { base, apercu: { etat: 'inconnu' } } quand aucune
// ne le connaît, ou { base, panne: true } quand une base n'a pas répondu et qu'aucune autre ne le connaît
// (on ne peut pas dire « ce lien ne marche plus » sans en être sûr).
export async function lireApercu(bases, jeton, langue, fetchImpl = fetch) {
  let panne = false;
  for (const base of bases) {
    try {
      const apercu = await appeler(base, 'apercu_invitation', { p_jeton: jeton, p_langue: langue }, fetchImpl);
      if (apercu.ok !== true || typeof apercu.etat !== 'string') { panne = true; continue; }
      // Une ancienne base peut encore répondre « commencee » : la table est ouverte, c'est un lien valide.
      if (apercu.etat === 'commencee') apercu.etat = 'valide';
      if (apercu.etat !== 'inconnu') return { base, apercu };
    } catch {
      panne = true;
    }
  }
  return panne ? { base: bases[0], panne: true } : { base: bases[0], apercu: { ok: true, etat: 'inconnu' } };
}

// Trois packs du catalogue (ouvert sans compte), pour la page « Ce lien ne marche plus ». Jamais bloquant.
export async function lirePacks(base, langue, fetchImpl = fetch) {
  try {
    const c = await appeler(base, 'catalogue', { p_langue: langue }, fetchImpl);
    return Array.isArray(c.packs) ? c.packs.slice(0, 3) : [];
  } catch {
    return [];
  }
}
