// Un code QR en SVG, sans bibliothèque : mode octets, versions 1 à 10, correction M.
// Reprend l'algorithme de référence de la norme ISO/IEC 18004 tel que l'écrit Project Nayuki
// (https://www.nayuki.io/page/qr-code-generator-library, licence MIT), réduit à ce dont la page a besoin :
// une adresse https://www.pacoo.co/t/<22 caractères> (45 octets, version 4).

const ECC_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const FORMAT_M = 0; // les deux bits du niveau M

function modulesBruts(v) {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const a = Math.floor(v / 7) + 2;
    n -= (25 * a - 10) * a - 55;
    if (v >= 7) n -= 36;
  }
  return n;
}
const octetsDeDonnees = (v) => Math.floor(modulesBruts(v) / 8) - ECC_M[v] * BLOCS_M[v];

function mul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}
function diviseur(degre) {
  const r = new Array(degre).fill(0);
  r[degre - 1] = 1;
  let racine = 1;
  for (let i = 0; i < degre; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = mul(r[j], racine);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    racine = mul(racine, 0x02);
  }
  return r;
}
function reste(donnees, div) {
  const r = div.map(() => 0);
  for (const b of donnees) {
    const f = b ^ r.shift();
    r.push(0);
    div.forEach((c, i) => { r[i] ^= mul(c, f); });
  }
  return r;
}

const bit = (x, i) => ((x >>> i) & 1) !== 0;

export function matriceQR(texte) {
  const octets = [...new TextEncoder().encode(texte)];
  let v = 1;
  for (; v <= 10; v++) if (4 + (v <= 9 ? 8 : 16) + 8 * octets.length <= octetsDeDonnees(v) * 8) break;
  if (v > 10) throw new Error('texte trop long pour le code QR');
  const capacite = octetsDeDonnees(v) * 8;

  // Les bits : mode octets (0100), longueur, données, terminaison, remplissage.
  const bits = [];
  const ajoute = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  ajoute(4, 4);
  ajoute(octets.length, v <= 9 ? 8 : 16);
  for (const o of octets) ajoute(o, 8);
  ajoute(0, Math.min(4, capacite - bits.length));
  ajoute(0, (8 - (bits.length % 8)) % 8);
  for (let p = 0xec; bits.length < capacite; p ^= 0xec ^ 0x11) ajoute(p, 8);
  const donnees = [];
  for (let i = 0; i < bits.length; i += 8) donnees.push(parseInt(bits.slice(i, i + 8).join(''), 2));

  // Correction d'erreurs par blocs, puis entrelacement.
  const nbBlocs = BLOCS_M[v], lgEcc = ECC_M[v];
  const bruts = Math.floor(modulesBruts(v) / 8);
  const courts = nbBlocs - (bruts % nbBlocs);
  const lgCourt = Math.floor(bruts / nbBlocs);
  const div = diviseur(lgEcc);
  const blocs = [];
  for (let i = 0, k = 0; i < nbBlocs; i++) {
    const d = donnees.slice(k, k + lgCourt - lgEcc + (i < courts ? 0 : 1));
    k += d.length;
    const e = reste(d, div);
    if (i < courts) d.push(0);
    blocs.push(d.concat(e));
  }
  const final = [];
  for (let i = 0; i < blocs[0].length; i++) {
    blocs.forEach((b, j) => { if (i !== lgCourt - lgEcc || j >= courts) final.push(b[i]); });
  }

  // La grille.
  const n = v * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const f = Array.from({ length: n }, () => new Array(n).fill(false));
  const pose = (x, y, noir) => { m[y][x] = noir; f[y][x] = true; };
  for (let i = 0; i < n; i++) { pose(6, i, i % 2 === 0); pose(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
      if (x >= 0 && x < n && y >= 0 && y < n) pose(x, y, d !== 2 && d !== 4);
    }
  }
  if (v > 1) {
    const na = Math.floor(v / 7) + 2;
    const pas = Math.ceil((v * 4 + 4) / (na * 2 - 2)) * 2;
    const pos = [6];
    for (let p = n - 7; pos.length < na; p -= pas) pos.splice(1, 0, p);
    pos.forEach((px, i) => pos.forEach((py, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) pose(px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
  }
  const format = (masque) => {
    const d = (FORMAT_M << 3) | masque;
    let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412;
    for (let i = 0; i <= 5; i++) pose(8, i, bit(b, i));
    pose(8, 7, bit(b, 6)); pose(8, 8, bit(b, 7)); pose(7, 8, bit(b, 8));
    for (let i = 9; i < 15; i++) pose(14 - i, 8, bit(b, i));
    for (let i = 0; i < 8; i++) pose(n - 1 - i, 8, bit(b, i));
    for (let i = 8; i < 15; i++) pose(8, n - 15 + i, bit(b, i));
    pose(8, n - 8, true);
  };
  format(0);
  if (v >= 7) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) {
      const a = n - 11 + (i % 3), c = Math.floor(i / 3);
      pose(a, c, bit(b, i)); pose(c, a, bit(b, i));
    }
  }
  for (let droite = n - 1, i = 0; droite >= 1; droite -= 2) {
    if (droite === 6) droite = 5;
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const x = droite - j, monte = ((droite + 1) & 2) === 0, y = monte ? n - 1 - vert : vert;
      if (!f[y][x] && i < final.length * 8) { m[y][x] = bit(final[i >>> 3], 7 - (i & 7)); i++; }
    }
  }

  // Le masque : les huit sont valides ; on garde celui qui pénalise le moins (règles 1, 2 et 4).
  const inverse = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];
  const appliquer = (k) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!f[y][x] && inverse[k](x, y)) m[y][x] = !m[y][x]; };
  const penalite = () => {
    let p = 0, noirs = 0;
    for (let a = 0; a < n; a++) {
      let lx = 1, ly = 1;
      for (let b = 1; b < n; b++) {
        if (m[a][b] === m[a][b - 1]) { lx++; if (lx === 5) p += 3; else if (lx > 5) p++; } else lx = 1;
        if (m[b][a] === m[b - 1][a]) { ly++; if (ly === 5) p += 3; else if (ly > 5) p++; } else ly = 1;
      }
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (m[y][x]) noirs++;
      if (x < n - 1 && y < n - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
    }
    return p + Math.floor(Math.abs(noirs * 20 - n * n * 10) / (n * n)) * 10;
  };
  let meilleur = 0, min = Infinity;
  for (let k = 0; k < 8; k++) {
    appliquer(k); format(k);
    const p = penalite();
    if (p < min) { min = p; meilleur = k; }
    appliquer(k);
  }
  appliquer(meilleur); format(meilleur);
  return m;
}

// Le SVG : un seul chemin pour les modules noirs, une marge de 2 modules (l'encadré blanc fait le reste).
// « etiquette » doit déjà être échappée pour un attribut.
export function qrSvg(texte, etiquette) {
  const m = matriceQR(texte);
  const n = m.length, marge = 2, t = n + marge * 2;
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) d += `M${x + marge} ${y + marge}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${t} ${t}" role="img" aria-label="${etiquette}" shape-rendering="crispEdges"><rect width="${t}" height="${t}" fill="#fff"/><path fill="#0B0A12" d="${d}"/></svg>`;
}
