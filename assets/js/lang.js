/* Taalkeuze wereldbol NL/DE/EN: paneel openen/sluiten + keuze
   onthouden (functionele localStorage, geen cookie/tracking).
   Alleen de root-homepage stuurt door naar de gekozen taal;
   taalpagina's zelf redirecten nooit. */
(function () {
  var KEY = 'gipfel-lang';
  var LANGS = ['nl', 'de', 'en'];
  function stored() {
    try { var v = localStorage.getItem(KEY); return LANGS.indexOf(v) >= 0 ? v : null; }
    catch (e) { return null; }
  }
  document.querySelectorAll('.lang-globe-panel a[data-lang]').forEach(function (a) {
    a.addEventListener('click', function () {
      try { localStorage.setItem(KEY, a.getAttribute('data-lang')); } catch (e) {}
    });
  });

  var wrap = document.querySelector('.lang-globe');
  if (wrap) {
    var button = wrap.querySelector('.lang-globe-button');
    var panel = wrap.querySelector('.lang-globe-panel');
    var links = Array.prototype.slice.call(panel.querySelectorAll('a'));
    function isOpen() { return !panel.hidden; }
    function open(focusFirst) {
      panel.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      if (focusFirst) (panel.querySelector('a.is-active') || links[0]).focus();
    }
    function close(refocus) {
      panel.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      if (refocus) button.focus();
    }
    button.addEventListener('click', function () { isOpen() ? close(false) : open(false); });
    button.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(true); }
    });
    panel.addEventListener('keydown', function (e) {
      var i = links.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); links[(i + 1) % links.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); links[(i - 1 + links.length) % links.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); links[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); links[links.length - 1].focus(); }
      else if (e.key === 'Tab') { close(false); }
    });
    document.addEventListener('click', function (e) {
      if (isOpen() && !wrap.contains(e.target)) close(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen()) close(true);
    });
  }

  var path = window.location.pathname;
  var isRootHome = /(^|\/)(index\.html)?$/.test(path) && !/\/(nl|de|en)\//.test(path);
  var pref = stored();
  if (isRootHome && pref && pref !== 'nl') {
    window.location.replace(pref + '/');
  }
})();
