// MyTourist widget: klik op nieuwe datum na
// volledige selectie (of op niet-vertrekdatum na alleen aankomst) =
// reset + nieuwe datum als aankomst selecteren zodra die weer
// aankomst-geschikt is. Faalt open als core.js-selectors veranderen.
(function () {
  var root = document.querySelector('#bookingWidget [widget]');
  if (!root) return;
  var busy = false;

  root.addEventListener('click', function (e) {
    if (busy) return;
    if (!e.target.closest) return;
    var day = e.target.closest('.mt-day[data-date]');
    if (!day || day.classList.contains('empty') || day.classList.contains('disabled')) return;

    var arrival = root.getAttribute('arrival-date');
    var departure = root.getAttribute('departure-date');
    if (!arrival) return;                                   // normale eerste klik
    if (!departure && day.classList.contains('departure')) return; // normale vertrekklik

    // Hier: volledige selectie + nieuwe klik, OF alleen aankomst +
    // klik op datum die geen vertrekdatum is. Widget doet nu niets.
    var wanted = day.getAttribute('data-date');
    var resetBtn = root.querySelector('.mt-resetbtn');
    if (!resetBtn) return;                                  // fail open
    e.preventDefault();
    e.stopPropagation();
    busy = true;
    resetBtn.click();                                       // eigen reset van widget

    // Reset haalt beschikbaarheid opnieuw op (async). Wacht tot de
    // gewenste dag weer .arrival heeft, klik hem dan als nieuwe aankomst.
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      var again = root.querySelector('.mt-day[data-date="' + wanted + '"]');
      if (again && again.classList.contains('arrival')) {
        clearInterval(timer);
        busy = false;
        again.click();
      } else if (tries > 40) {                              // ~4s: bezet/geen aankomst
        clearInterval(timer);
        busy = false;                                       // selectie blijft gereset
      }
    }, 100);
  }, true); // capture: vóór de eigen click-handlers van de widget
})();
