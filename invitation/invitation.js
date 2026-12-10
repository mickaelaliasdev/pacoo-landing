// Les pages d'invitation de Pacoo : la mesure (PostHog, sans cookie ni stockage), le badge qui copie le
// lien puis ouvre l'App Store, la lumière du carton qui suit le doigt ou la souris. Sans bibliothèque.
(() => {
  'use strict';
  const d = document.body.dataset;
  const ordi = window.matchMedia('(min-width: 1024px)').matches;
  const calme = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ——— La mesure : un identifiant tiré au hasard à chaque vue, aucun profil, jamais le jeton ni un prénom.
  const id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now();
  function envoyer(evenement, proprietes) {
    if (!d.posthog) return;
    const corps = JSON.stringify({
      api_key: d.posthog,
      event: evenement,
      distinct_id: id,
      properties: Object.assign({}, proprietes, { $process_person_profile: false }),
    });
    try {
      fetch('https://us.i.posthog.com/i/v0/e/', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps,
        keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
      }).catch(() => {});
    } catch (e) { /* la mesure ne bloque jamais la page */ }
  }
  const device = ordi ? 'desktop' : 'phone';
  envoyer('invite_page_view', { channel: d.channel, state: d.state, device, lang: d.lang, surface: 'web' });

  // ——— Le badge : copier le lien (l'app le retrouve par « Coller »), puis l'App Store.
  let compte = false; // un seul invite_store_click par vue, même après un double toucher
  document.querySelectorAll('[data-store]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      if (!compte) { compte = true; envoyer('invite_store_click', { channel: d.channel, device, surface: 'web' }); }
      let parti = false;
      const aller = () => { if (!parti) { parti = true; window.location.href = a.href; } };
      if (d.adresse && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(d.adresse).then(aller, aller);
        setTimeout(aller, 700);
      } else {
        aller();
      }
    });
  });

  // ——— Recharger (la page qui ne s'affiche pas)
  document.querySelectorAll('[data-recharger]').forEach((a) => {
    a.addEventListener('click', (e) => { e.preventDefault(); window.location.reload(); });
  });

  // ——— La lumière suit le doigt ou la souris (inclinaison 8° au plus, teinte du spectre ±80°).
  if (calme) return;
  const scene = document.querySelector('.scene:not(.eteint)');
  if (!scene) return;
  const carton = scene.querySelector('.carton');
  const cible = ordi ? document.documentElement : scene;
  let image = 0;
  function suivre(e) {
    const r = scene.getBoundingClientRect();
    const tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
    const ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
    cancelAnimationFrame(image);
    image = requestAnimationFrame(() => {
      scene.classList.add('suit');
      carton.style.setProperty('--tx', tx.toFixed(3));
      carton.style.setProperty('--ty', ty.toFixed(3));
      scene.querySelector('.face').style.setProperty('--tx', tx.toFixed(3));
      scene.querySelector('.face').style.setProperty('--ty', ty.toFixed(3));
    });
  }
  function repos() {
    cancelAnimationFrame(image);
    scene.classList.remove('suit');
    for (const el of [carton, scene.querySelector('.face')]) { el.style.setProperty('--tx', '0'); el.style.setProperty('--ty', '0'); }
  }
  cible.addEventListener('pointermove', suivre, { passive: true });
  cible.addEventListener('pointerleave', repos);
  scene.addEventListener('pointercancel', repos);
  scene.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') repos(); });
})();
