// Les images d'aperçu par pack et par langue (1200 × 630), rangées dans /og/<pack>-<langue>.jpg
// (JPEG d'environ 100 ko : WhatsApp n'affiche pas une image d'aperçu trop lourde).
// Elles sont fabriquées par l'app (tranche 6c) et ajoutées par une seconde publication : ajouter ici
// chaque fichier posé (ex. « minuit-passe-fr »). Sans image pour ce pack, l'image générique du site.
const PACKS = ['minuit-passe', 'red-flags', 'rien-que-nous-deux', 'souvenirs-d-enfance', 'vieux-amis'];
export const IMAGES_OG = new Set(PACKS.flatMap((p) => [`${p}-fr`, `${p}-en`]));
export const IMAGE_GENERIQUE = '/og-image.png';
