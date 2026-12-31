// Gastronomie — locatie-filter per sectie (berghutten en restaurants onafhankelijk)
(function () {
  var I18N = window.GipfelI18n || { t: function (k, f) { return f || k; },
    format: function (k, v, f) { return f || k; } };
  var names = { alle: '', flachau: 'Flachau', altenmarkt: 'Altenmarkt', wagrain: 'Wagrain', eben: 'Eben' };
  document.querySelectorAll('[data-filter-for]').forEach(function (wrap) {
    var section = document.getElementById(wrap.getAttribute('data-filter-for'));
    if (!section) return;
    var label = I18N.t(section.id === 'berghutten' ? 'gastLabelHuts' : 'gastLabelRestaurants');
    var buttons = wrap.querySelectorAll('[data-location-filter]');
    var status = wrap.querySelector('.gast-filter-status');
    function apply(filter) {
      var visible = 0;
      section.querySelectorAll('.act-card[data-location]').forEach(function (card) {
        var show = filter === 'alle' || card.getAttribute('data-location') === filter;
        card.classList.toggle('is-hidden', !show);
        if (show) visible++;
      });
      var grid = section.querySelector('.act-grid');
      var empty = section.querySelector('.gast-empty');
      if (grid) grid.hidden = visible === 0;
      if (empty) {
        empty.hidden = visible !== 0;
        if (visible === 0) empty.textContent = I18N.format('gastEmpty', { label: label, place: names[filter] });
      }
      if (status) status.textContent = filter === 'alle'
        ? I18N.format('gastStatusAll', { count: visible, label: label })
        : I18N.format('gastStatusPlace', { count: visible, label: label, place: names[filter] });
    }
    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        buttons.forEach(function (b) {
          var active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        apply(btn.getAttribute('data-location-filter'));
      });
    });
  });
})();
