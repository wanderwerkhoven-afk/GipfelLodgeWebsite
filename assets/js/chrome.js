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
    document.getElementById('barArrivalLabel').textContent = arrival.value ? fmt(arrival.value) : (window.GipfelI18n?window.GipfelI18n.t('barArrival'):'Anreise');
    document.getElementById('barDepartureLabel').textContent = departure.value ? fmt(departure.value) : (window.GipfelI18n?window.GipfelI18n.t('barDeparture'):'Abreise');
    buchen.href = (arrival.value && departure.value)
      ? `boeken.html?arrival=${arrival.value}&departure=${departure.value}` : 'boeken.html';
    const q = new URLSearchParams();
    if (arrival.value) q.set('arrival', arrival.value);
    if (departure.value) q.set('departure', departure.value);
    anfragen.href = 'aanvraag.html' + (q.toString() ? `?${q}` : '');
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
    toggle.setAttribute('aria-label', open ? (window.GipfelI18n?window.GipfelI18n.t('navClose'):'Sluit navigatie') : (window.GipfelI18n?window.GipfelI18n.t('navOpen'):'Open navigatie'));
    nav.setAttribute('aria-hidden', String(!open));
    if (open) nav.removeAttribute('inert'); else nav.setAttribute('inert', '');
    document.body.style.overflow = open ? 'hidden' : '';
  }
  toggle.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
  backdrop?.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
})();

/* Menu-gedrag: 1e klik op hoofdpagina met submenu klapt uit,
   2e klik op hetzelfde item navigeert naar die pagina.
   Zonder pagina (Info / Service) klapt het alleen uit/in.
   Items zonder submenu navigeren direct. */
(() => {
  'use strict';
  document.querySelectorAll('.chrome-nav details.nav-group > summary').forEach((summary) => {
    summary.addEventListener('click', (e) => {
      const details = summary.parentElement;
      const link = summary.querySelector('a.nav-primary-link');
      if (!link) return; // alleen uit-/inklappen
      if (!details.open) {
        e.preventDefault();
        document.querySelectorAll('.chrome-nav details.nav-group[open]')
          .forEach((d) => { if (d !== details) d.open = false; });
        details.open = true;
      } else if (!e.target.closest('a')) {
        e.preventDefault();
        window.location.href = link.href;
      }
      // open + klik op de link zelf: normale navigatie
    });
  });
})();
