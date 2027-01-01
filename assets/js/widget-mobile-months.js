// MyTourist widget mobiel: twee maanden onder elkaar (2027-01-02).
// Widget toont <700px één maand in een horizontale carousel.
// Hier stapelen we de maanden verticaal (CSS in home.css) en
// vervangen we moveSlide door een verticale variant die per klik
// één maand opschuift, zodat er altijd twee maanden zichtbaar zijn.
// Desktop (>=700px) blijft ongewijzigd: twee maanden naast elkaar.
// Faalt open als core.js-selectors/eigenschappen veranderen.
(function () {
  var root = document.querySelector('#bookingWidget [widget]');
  if (!root) return;
  var mq = window.matchMedia('(max-width: 699px)');
  var container = null;
  var origMove = null;
  var applied = false;

  function position() {
    if (!container || !container.carouselItem) return;
    var items = container.carouselItem;
    var max = Math.max(0, items.length - 2);
    container.index = Math.min(Math.max(container.index || 0, 0), max);
    var first = items[container.index];
    var second = items[container.index + 1];
    if (!first) return;
    container.carousel.style.transition = 'transform 0.25s';
    container.carousel.style.transform =
      'translate3d(0,' + (-first.offsetTop) + 'px,0)';
    var outer = container.querySelector('.mytourist-carousel-outer');
    if (outer) {
      var h = first.offsetHeight + (second ? second.offsetHeight : 0);
      if (second) h += second.offsetTop - first.offsetTop - first.offsetHeight;
      outer.style.height = h + 'px';
    }
    root.setAttribute('currentmonth', first.getAttribute('data-month'));
    var prev = root.querySelector('[id^="mt-previous"]');
    var next = root.querySelector('[id^="mt-next"]');
    if (prev) prev.classList.toggle('mt-d-none', container.index <= 0);
    if (next) next.classList.toggle('mt-d-none', container.index >= max);
  }

  function apply() {
    if (!container || applied) { if (applied) position(); return; }
    origMove = container.moveSlide;
    container.moveSlide = function (t) {
      container.index = (container.index || 0) + t;
      position();
    };
    applied = true;
    position();
  }

  function restore() {
    if (!container || !applied) return;
    container.moveSlide = origMove;
    applied = false;
    container.carousel.style.transform = '';
    var outer = container.querySelector('.mytourist-carousel-outer');
    if (outer) outer.style.height = '';
    if (origMove) origMove(0);
  }

  function sync() {
    if (!container) return;
    if (mq.matches) apply(); else restore();
  }

  var tries = 0;
  var timer = setInterval(function () {
    tries++;
    container = root.querySelector('.mytourist-carousel-container');
    if (container && typeof container.moveSlide === 'function' &&
        container.carouselItem && container.carouselItem.length > 1) {
      clearInterval(timer);
      sync();
    } else if (tries > 100) {
      clearInterval(timer); // fail open: widget blijft zoals hij was
    }
  }, 100);

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    // Na de eigen resize-handler van de widget (500ms debounce).
    resizeTimer = setTimeout(sync, 600);
  });
})();
