/* Aanvraagformulier: validatie + backend-mail via /aanvraag-mail.php.
   Waar geen PHP draait (GitHub Pages) valt versturen terug op mailto. */
(() => {
  'use strict';
  const I18N = window.GipfelI18n || { t: (k, f) => f || k, format: (k, v, f) => f || k };
  const nightWord = (n) => I18N.t(n === 1 ? 'nightOne' : 'nightMany');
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
    o.textContent = i === 1 ? I18N.t('personsOptionOne') : I18N.format('personsOptionMany', { count: i });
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
      ? I18N.format('enquiryNightsInfo', { arrival: fmt(arrival.value), departure: fmt(departure.value), count: n, nightWord: nightWord(n) })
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
    check(arrival, !arrival.value ? I18N.t('errArrivalRequired')
      : new Date(arrival.value) < today ? I18N.t('errArrivalPast') : '');
    check(departure, !departure.value ? I18N.t('errDepartureRequired')
      : arrival.value && departure.value <= arrival.value ? I18N.t('errDepartureAfterArrival') : '');
    check(persons, !persons.value ? I18N.t('errPersonsRequired') : '');
    check(name, name.value.trim().length < 2 ? I18N.t('errNameRequired') : '');
    check(email, !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())
      ? I18N.t('errEmailInvalid') : '');
    if (first) first.focus();
    return ok;
  }
  [arrival, departure, persons, name, email].forEach((el) =>
    el.addEventListener('input', () => setError(el, '')));

  // Honeypot (onzichtbaar, alleen bots vullen hem) + starttijd.
  const startedAt = Math.floor(Date.now() / 1000);
  const honeypot = document.createElement('input');
  honeypot.type = 'text';
  honeypot.name = 'website';
  honeypot.tabIndex = -1;
  honeypot.autocomplete = 'off';
  honeypot.setAttribute('aria-hidden', 'true');
  honeypot.style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;opacity:0';
  form.appendChild(honeypot);

  const lang = (document.documentElement.lang || 'nl').slice(0, 2);
  const TXT = {
    nl: { sending: 'Versturen…', sent: 'Bedankt! Uw aanvraag is verstuurd. U ontvangt een bevestiging per e-mail; wij reageren zo snel mogelijk.', failed: 'Versturen lukte niet. Uw e-mailprogramma wordt geopend als alternatief.' },
    de: { sending: 'Wird gesendet…', sent: 'Vielen Dank! Ihre Anfrage wurde gesendet. Sie erhalten eine Bestätigung per E-Mail; wir antworten so schnell wie möglich.', failed: 'Senden fehlgeschlagen. Ihr E-Mail-Programm wird als Alternative geöffnet.' },
    en: { sending: 'Sending…', sent: 'Thank you! Your enquiry has been sent. You will receive a confirmation by email; we will reply as soon as possible.', failed: 'Sending failed. Your email app will open as an alternative.' },
  }[lang] || { sending: 'Sending…', sent: 'Thank you!', failed: 'Sending failed.' };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    status.textContent = '';
    if (!validate()) {
      status.textContent = I18N.t('errCheckFields');
      return;
    }
    const lines = [
      I18N.t('mailTitle'),
      '',
      I18N.format('mailArrival', { date: fmt(arrival.value) }),
      I18N.format('mailDeparture', { date: fmt(departure.value), count: nights(), nightWord: nightWord(nights()) }),
      I18N.format('mailFlexible', { yesNo: I18N.t(flexible.checked ? 'yes' : 'no') }),
      I18N.format('mailPersons', { count: persons.value }),
      '',
      I18N.format('mailName', { name: name.value.trim() }),
      I18N.format('mailEmail', { email: email.value.trim() }),
    ];
    if (phone.value.trim()) lines.push(I18N.format('mailPhone', { phone: phone.value.trim() }));
    if (callback.value.trim()) lines.push(I18N.format('mailCallback', { callback: callback.value.trim() }));
    if (message.value.trim()) lines.push('', I18N.t('mailWishes'), message.value.trim());
    const subject = I18N.format('mailSubject', { arrival: fmt(arrival.value), departure: fmt(departure.value) });
    const href = `mailto:info@gipfellodge.at?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`;

    status.textContent = TXT.sending;
    try {
      const res = await fetch('/aanvraag-mail.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          arrival: arrival.value,
          departure: departure.value,
          persons: Number(persons.value),
          flexible: flexible.checked,
          name: name.value.trim(),
          email: email.value.trim(),
          phone: phone.value.trim(),
          callback: callback.value.trim(),
          message: message.value.trim(),
          lang,
          website: honeypot.value,
          started: startedAt,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data && data.ok) {
        status.textContent = TXT.sent;
        form.reset();
        syncDates();
        return;
      }
      throw new Error('backend');
    } catch (err) {
      // Geen PHP (GitHub Pages) of serverfout: mailto als vangnet,
      // zodat een aanvraag nooit verloren gaat.
      status.textContent = TXT.failed;
      window.location.href = href;
    }
  });
})();
