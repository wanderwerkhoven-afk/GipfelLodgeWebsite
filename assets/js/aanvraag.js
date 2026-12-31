/* Aanvraagformulier (proof): validatie + mailto met ingevulde tekst.
   Nog geen backend-mail; versturen opent het eigen e-mailprogramma. */
(() => {
  'use strict';
  const form = document.getElementById('aanvraagForm');
  if (!form) return;
  const $ = (id) => document.getElementById(id);
  const arrival = $('arrival'), departure = $('departure'), persons = $('persons');
  const name = $('name'), email = $('email'), phone = $('phone');
  const callback = $('callback'), message = $('message'), flexible = $('flexible');
  const nightsInfo = $('nightsInfo'), status = $('formStatus');

  for (let i = 1; i <= 10; i++) {
    const o = document.createElement('option');
    o.value = String(i);
    o.textContent = i === 1 ? '1 persoon' : `${i} personen`;
    persons.appendChild(o);
  }

  const params = new URLSearchParams(location.search);
  const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  if (isDate(params.get('arrival'))) arrival.value = params.get('arrival');
  if (isDate(params.get('departure'))) departure.value = params.get('departure');
  const p = parseInt(params.get('persons'), 10);
  if (p >= 1 && p <= 10) persons.value = String(p);

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const iso = (d) => d.toISOString().slice(0, 10);
  arrival.min = iso(today);
  const fmt = (v) => { const [y, m, d] = v.split('-'); return `${d}-${m}-${y}`; };

  function nights() {
    if (!arrival.value || !departure.value) return 0;
    return Math.round((new Date(departure.value) - new Date(arrival.value)) / 86400000);
  }
  function syncDates() {
    if (arrival.value) {
      const min = new Date(arrival.value + 'T12:00:00'); min.setDate(min.getDate() + 1);
      departure.min = iso(min);
    }
    const n = nights();
    nightsInfo.textContent = n > 0
      ? `${fmt(arrival.value)} → ${fmt(departure.value)} · ${n} ${n === 1 ? 'nacht' : 'nachten'}`
      : '';
  }
  [arrival, departure].forEach((el) => el.addEventListener('change', syncDates));
  syncDates();

  function setError(el, msg) {
    const field = el.closest('.aanvraag-field');
    field.classList.toggle('is-invalid', Boolean(msg));
    const err = field.querySelector('.aanvraag-error');
    if (err) err.textContent = msg || '';
    return !msg;
  }
  function validate() {
    let ok = true, first = null;
    const check = (el, msg) => { if (!setError(el, msg)) { ok = false; first = first || el; } };
    check(arrival, !arrival.value ? 'Kies een aankomstdatum.'
      : new Date(arrival.value) < today ? 'Aankomst kan niet in het verleden liggen.' : '');
    check(departure, !departure.value ? 'Kies een vertrekdatum.'
      : arrival.value && departure.value <= arrival.value ? 'Vertrek moet na aankomst liggen.' : '');
    check(persons, !persons.value ? 'Kies het aantal personen.' : '');
    check(name, name.value.trim().length < 2 ? 'Vul uw naam in.' : '');
    check(email, !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())
      ? 'Vul een geldig e-mailadres in.' : '');
    if (first) first.focus();
    return ok;
  }
  [arrival, departure, persons, name, email].forEach((el) =>
    el.addEventListener('input', () => setError(el, '')));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    status.textContent = '';
    if (!validate()) {
      status.textContent = 'Controleer de gemarkeerde velden en probeer het opnieuw.';
      return;
    }
    const lines = [
      'Aanvraag verblijf Gipfel Lodge',
      '',
      `Aankomst: ${fmt(arrival.value)}`,
      `Vertrek: ${fmt(departure.value)} (${nights()} ${nights() === 1 ? 'nacht' : 'nachten'})`,
      `Flexibel met datums: ${flexible.checked ? 'ja' : 'nee'}`,
      `Personen: ${persons.value}`,
      '',
      `Naam: ${name.value.trim()}`,
      `E-mail: ${email.value.trim()}`,
    ];
    if (phone.value.trim()) lines.push(`Telefoon: ${phone.value.trim()}`);
    if (callback.value.trim()) lines.push(`Terugbellen: ${callback.value.trim()}`);
    if (message.value.trim()) lines.push('', 'Bijzondere wensen:', message.value.trim());
    const subject = `Aanvraag verblijf Gipfel Lodge ${fmt(arrival.value)} – ${fmt(departure.value)}`;
    const href = `mailto:info@gipfellodge.at?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`;
    status.textContent = 'Uw e-mailprogramma wordt geopend met de aanvraag al ingevuld. Verstuur de e-mail om de aanvraag af te ronden.';
    window.location.href = href;
  });
})();
