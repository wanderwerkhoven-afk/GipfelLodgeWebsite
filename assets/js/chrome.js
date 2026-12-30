/* Topbar/hamburger kleurgedrag overal consistent (zoals homepage):
   over hero taupe cirkel + charcoal lijnen; zodra hero onder topbar
   verdwijnt is-scrolled -> charcoal cirkel + ivory lijnen (chrome.css).
   Flow-pagina's zonder hero: schakelen na 80px scrollen. */
(() => {
  'use strict';
  const topbar = document.querySelector('.topbar');
  if (!topbar) return;
  const hero = document.querySelector('.hero, .der-hero, .act-hero, .lodge-page-hero, .lodge-cover');
  function updateTopbar() {
    const pastHero = hero
      ? hero.getBoundingClientRect().bottom <= topbar.getBoundingClientRect().bottom
      : window.scrollY > 80;
    topbar.classList.toggle('is-scrolled', pastHero);
  }
  window.addEventListener('scroll', updateTopbar, { passive: true });
  window.addEventListener('resize', updateTopbar, { passive: true });
  updateTopbar();
})();

/* Fase-1 proof: sticky bodembar (Anfragen/Buchen). */
(() => {
  'use strict';
  const bar = document.getElementById('bookingBar');
  const hero = document.querySelector('.hero, .lodge-cover');
  const nav = document.getElementById('navigation');

  function updateBar() {
    if (!bar) return;
    const pastHero = hero
      ? hero.getBoundingClientRect().bottom < window.innerHeight * 0.45
      : window.scrollY > 240;
    const menuOpen = nav && nav.classList.contains('open');
    bar.classList.toggle('is-visible', pastHero && !menuOpen);
  }
  window.addEventListener('scroll', updateBar, { passive: true });
  window.addEventListener('resize', updateBar, { passive: true });
  document.getElementById('menuToggle')?.addEventListener('click', () => setTimeout(updateBar, 60));
  updateBar();

})();

/* Bodembar-datums (desktop): labels + links bijwerken. */
(() => {
  'use strict';
  const arrival = document.getElementById('barArrival');
  const departure = document.getElementById('barDeparture');
  const anfragen = document.getElementById('barAnfragen');
  const buchen = document.getElementById('barBuchen');
  if (!arrival || !departure || !anfragen || !buchen) return;
  const fmt = (v) => { const [y,m,d] = v.split('-'); return `${d}.${m}.${y}`; };
  function update() {
    if (arrival.value) {
      const min = new Date(arrival.value + 'T12:00:00'); min.setDate(min.getDate() + 1);
      departure.min = min.toISOString().slice(0,10);
      if (departure.value && departure.value <= arrival.value) departure.value = '';
    }
    document.getElementById('barArrivalLabel').textContent = arrival.value ? fmt(arrival.value) : 'Anreise';
    document.getElementById('barDepartureLabel').textContent = departure.value ? fmt(departure.value) : 'Abreise';
    buchen.href = (arrival.value && departure.value)
      ? `boeken.html?arrival=${arrival.value}&departure=${departure.value}` : 'boeken.html';
    const body = (arrival.value || departure.value)
      ? `&body=${encodeURIComponent(`Anreise: ${arrival.value ? fmt(arrival.value) : '-'}\nAbreise: ${departure.value ? fmt(departure.value) : '-'}\n`)}` : '';
    anfragen.href = `mailto:info@gipfellodge.at?subject=Aanvraag%20verblijf%20Gipfel%20Lodge${body}`;
  }
  [arrival, departure].forEach((el) => {
    el.addEventListener('change', update);
    el.addEventListener('click', () => { try { el.showPicker?.(); } catch(e) {} });
  });
  update();
})();

/* Standalone menu-toggle voor flow-pagina's zonder home.js. */
(() => {
  'use strict';
  if (!document.body.classList.contains('chrome-menu-standalone')) return;
  const toggle = document.getElementById('menuToggle');
  const nav = document.getElementById('navigation');
  const backdrop = document.getElementById('menuBackdrop');
  if (!toggle || !nav) return;
  function setOpen(open) {
    nav.classList.toggle('open', open);
    backdrop?.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Sluit navigatie' : 'Open navigatie');
    nav.setAttribute('aria-hidden', String(!open));
    if (open) nav.removeAttribute('inert'); else nav.setAttribute('inert', '');
    document.body.style.overflow = open ? 'hidden' : '';
  }
  toggle.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
  backdrop?.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
})();

/* PROOF 2026-12-30: 7 topbar-varianten, wisselknoppen in menu-overlay.
   Keuze in localStorage; ?topbar=v3 forceert een variant (screenshot-hulp). */
(() => {
  'use strict';
  const variants = [
    ['v1', 'V1 · Oak-bruin (huidig)'],
    ['v2', 'V2 · Ivory/wit'],
    ['v3', 'V3 · Altijd transparant'],
    ['v4', 'V4 · Hout'],
    ['v5', 'V5 · Charcoal'],
    ['v6', 'V6 · Taupe zacht'],
    ['v7', 'V7 · Glas'],
  ];
  const KEY = 'gipfel-topbar-variant-proof';
  const fromUrl = new URLSearchParams(location.search).get('topbar');
  let current = variants.some(([v]) => v === fromUrl) ? fromUrl
    : (localStorage.getItem(KEY) || 'v7');
  if (!variants.some(([v]) => v === current)) current = 'v1';

  const nav = document.querySelector('.chrome-nav');
  let buttons = [];
  function apply(v) {
    current = v;
    document.body.dataset.topbarVariant = v;
    try { localStorage.setItem(KEY, v); } catch (e) {}
    buttons.forEach((b) => b.classList.toggle('is-active', b.dataset.variant === v));
  }
  if (nav) {
    const section = document.createElement('div');
    section.className = 'topbar-variant-proof';
    section.innerHTML = '<span class="tvp-label">Topbar-variant (proof)</span>';
    const row = document.createElement('div');
    row.className = 'tvp-buttons';
    buttons = variants.map(([v, label]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.variant = v;
      b.textContent = label;
      b.addEventListener('click', () => apply(v));
      row.appendChild(b);
      return b;
    });
    section.appendChild(row);
    const footnote = nav.querySelector('.nav-footnote');
    if (footnote) nav.insertBefore(section, footnote); else nav.appendChild(section);
  }
  apply(current);
})();
