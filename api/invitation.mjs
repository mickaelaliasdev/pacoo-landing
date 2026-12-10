// La fonction Vercel des pages d'invitation (/t/<jeton>, /s/<jeton>), au format Web (Request → Response).
// Extension .mjs : la doc de Vercel demande `"type": "module"` ou `.mjs` pour un site sans framework ;
// .mjs évite d'ajouter un package.json au site. Aucune dépendance.
import { traiter } from './_invitation/traiter.mjs';

export default {
  fetch(request) {
    return traiter(request, process.env);
  },
};
