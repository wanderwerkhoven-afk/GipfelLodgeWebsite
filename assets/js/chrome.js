/* Fase-1 proof: sticky bodembar (Anfragen/Buchen) + nieuwsbrief-proof. */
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

  document.getElementById('newsletterForm')?.addEventListener('submit', (event) => {
    event.preventDefault();
    document.getElementById('newsletterNote').textContent =
      'Proof: de nieuwsbrief-aanmelding is nog niet aangesloten. Er is niets verzonden.';
  });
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
