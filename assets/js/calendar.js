/* Step 1: own calendar in Gipfel Lodge style, replacing the MyTourist
   widget. Read-only: GET api/calendar.php?month=YYYY-MM (same-origin
   relative path, so this works as-is on SiteGround where the PHP backend
   lives next to the pages; no token or key ever appears in front-end code).
   Selection respects availability, closedOnArrival/closedOnDeparture and
   minStay from the API. Continues to beschikbaarheid.html with
   arrival/departure/persons in the query string. */
(function () {
  "use strict";

  var MAX_MONTHS_AHEAD = 18;
  var euro0 = new Intl.NumberFormat("nl-NL", {
    style: "currency", currency: "EUR", maximumFractionDigits: 0
  });
  var monthLong = new Intl.DateTimeFormat("nl-NL", { month: "long", year: "numeric" });
  var dateLong = new Intl.DateTimeFormat("nl-NL", {
    weekday: "short", day: "numeric", month: "long", year: "numeric"
  });

  function pad(n) { return String(n).padStart(2, "0"); }
  function iso(date) {
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
  }
  function parseIso(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return null;
    var parts = value.split("-").map(Number);
    var date = new Date(parts[0], parts[1] - 1, parts[2]);
    return iso(date) === value ? date : null;
  }
  function addDays(date, days) {
    var next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    next.setDate(next.getDate() + days);
    return next;
  }
  function nightsBetween(a, b) { return Math.round((b - a) / 86400000); }

  var today = new Date();
  today = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  var firstMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  var lastMonth = new Date(today.getFullYear(), today.getMonth() + MAX_MONTHS_AHEAD, 1);

  var params = new URLSearchParams(window.location.search);
  var state = {
    month: firstMonth,
    arrival: parseIso(params.get("arrival")),
    departure: parseIso(params.get("departure")),
    persons: Math.min(10, Math.max(1, parseInt(params.get("persons"), 10) || 2)),
    cache: {}
  };
  if (state.arrival && state.arrival >= today) {
    state.month = new Date(state.arrival.getFullYear(), state.arrival.getMonth(), 1);
  }
  if (state.departure && (!state.arrival || state.departure <= state.arrival)) {
    state.departure = null;
  }

  var els = {
    month: document.getElementById("calMonth"),
    prev: document.getElementById("calPrev"),
    next: document.getElementById("calNext"),
    hint: document.getElementById("calHint"),
    grid: document.getElementById("calGrid"),
    personsMinus: document.getElementById("calPersonsMinus"),
    personsPlus: document.getElementById("calPersonsPlus"),
    personsCount: document.getElementById("calPersonsCount"),
    summary: document.getElementById("calSummary"),
    continueLink: document.getElementById("calContinue")
  };

  function monthKey(date) { return date.getFullYear() + "-" + pad(date.getMonth() + 1); }

  function fetchMonth(date) {
    var key = monthKey(date);
    if (!state.cache[key]) {
      state.cache[key] = fetch("api/calendar.php?month=" + key, {
        headers: { Accept: "application/json" }
      }).then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          if (!response.ok || !data.days) {
            var error = new Error(data.error || "calendar_unavailable");
            error.retryable = data.retry === true;
            throw error;
          }
          return data.days;
        });
      }).catch(function (error) {
        delete state.cache[key];
        if (error.retryable) {
          /* MyTourist is still building its calendar cache; one retry. */
          return new Promise(function (resolve) { setTimeout(resolve, 2500); })
            .then(function () { return fetchMonth(date); });
        }
        throw error;
      });
    }
    return state.cache[key];
  }

  var resolvedDays = {};
  function info(date) {
    var days = resolvedDays[monthKey(date)];
    if (!days) return null;
    return days[iso(date).replace(/-/g, "")] || null;
  }

  function canArrive(date) {
    var day = info(date);
    return !!day && day.available && !day.closedOnArrival && date >= today;
  }
  function rangeProblem(arrival, departure) {
    var arrivalInfo = info(arrival);
    var minStay = Math.max(1, (arrivalInfo && arrivalInfo.minStay) || 1);
    var nights = nightsBetween(arrival, departure);
    if (nights < minStay) {
      return "Voor deze aankomstdatum geldt een minimumverblijf van " +
        minStay + (minStay === 1 ? " nacht." : " nachten.");
    }
    for (var i = 0; i < nights; i += 1) {
      var night = info(addDays(arrival, i));
      if (!night) return "Deze periode kunnen wij nog niet volledig controleren. Kies een kortere periode of neem contact met ons op.";
      if (!night.available) return "In deze periode is Gipfel Lodge niet alle nachten beschikbaar. Kies een andere vertrekdatum.";
    }
    var departureInfo = info(departure);
    if (departureInfo && departureInfo.closedOnDeparture) {
      return "Op deze datum kunt u niet vertrekken. Kies een andere vertrekdatum.";
    }
    return null;
  }

  function setHint(text, isError) {
    els.hint.textContent = text;
    els.hint.classList.toggle("is-error", !!isError);
  }

  function renderSummary() {
    els.personsCount.textContent = state.persons;
    els.personsCount.setAttribute("aria-label",
      state.persons + (state.persons === 1 ? " persoon" : " personen"));
    els.personsMinus.disabled = state.persons <= 1;
    els.personsPlus.disabled = state.persons >= 10;

    var complete = state.arrival && state.departure &&
      !rangeProblem(state.arrival, state.departure);
    if (state.arrival && state.departure) {
      var nights = nightsBetween(state.arrival, state.departure);
      els.summary.innerHTML = "";
      var strong = document.createElement("strong");
      strong.textContent = dateLong.format(state.arrival) + " → " +
        dateLong.format(state.departure);
      els.summary.append(strong, document.createTextNode(
        nights + (nights === 1 ? " nacht" : " nachten") + " · " +
        state.persons + (state.persons === 1 ? " persoon" : " personen")));
    } else if (state.arrival) {
      els.summary.innerHTML = "";
      var strong2 = document.createElement("strong");
      strong2.textContent = "Aankomst: " + dateLong.format(state.arrival);
      els.summary.append(strong2, document.createTextNode("Kies nu uw vertrekdatum."));
    } else {
      els.summary.textContent = "Kies uw aankomstdatum in de kalender.";
    }
    if (complete) {
      els.continueLink.href = "beschikbaarheid.html?arrival=" + iso(state.arrival) +
        "&departure=" + iso(state.departure) + "&persons=" + state.persons;
      els.continueLink.classList.remove("is-disabled");
      els.continueLink.removeAttribute("aria-disabled");
    } else {
      els.continueLink.href = "#";
      els.continueLink.classList.add("is-disabled");
      els.continueLink.setAttribute("aria-disabled", "true");
    }
  }

  function renderGrid() {
    var year = state.month.getFullYear();
    var month = state.month.getMonth();
    els.month.textContent = monthLong.format(state.month);
    els.prev.disabled = state.month <= firstMonth;
    els.next.disabled = state.month >= lastMonth;
    els.grid.innerHTML = "";

    var first = new Date(year, month, 1);
    var lead = (first.getDay() + 6) % 7; /* Monday-first */
    var daysInMonth = new Date(year, month + 1, 0).getDate();
    var i;
    for (i = 0; i < lead; i += 1) {
      var empty = document.createElement("span");
      empty.className = "cal-day is-empty";
      empty.setAttribute("aria-hidden", "true");
      els.grid.append(empty);
    }
    for (i = 1; i <= daysInMonth; i += 1) {
      (function (dayNumber) {
        var date = new Date(year, month, dayNumber);
        var day = info(date);
        var button = document.createElement("button");
        button.type = "button";
        button.className = "cal-day";
        var num = document.createElement("span");
        num.className = "cal-num";
        num.textContent = dayNumber;
        button.append(num);

        var isPast = date < today;
        var selectableArrival = canArrive(date);
        var selectableDeparture = state.arrival && !state.departure &&
          date > state.arrival && !rangeProblem(state.arrival, date);
        if (isPast) {
          button.classList.add("is-past");
          button.disabled = true;
        } else if (day && (day.available || selectableDeparture)) {
          button.classList.add("is-available");
          if (day.pricePerNight != null) {
            var price = document.createElement("span");
            price.className = "cal-price";
            price.textContent = euro0.format(Number(day.pricePerNight));
            button.append(price);
          }
        } else {
          button.classList.add("is-unavailable");
          if (day && day.pricePerNight != null) {
            var price2 = document.createElement("span");
            price2.className = "cal-price";
            price2.textContent = euro0.format(Number(day.pricePerNight));
            button.append(price2);
          }
        }
        if (state.arrival && state.departure &&
            date > state.arrival && date < state.departure) {
          button.classList.add("is-in-range");
        }
        if ((state.arrival && iso(date) === iso(state.arrival)) ||
            (state.departure && iso(date) === iso(state.departure))) {
          button.classList.add("is-endpoint");
          button.classList.remove("is-unavailable");
        }
        button.setAttribute("aria-label", dateLong.format(date) +
          (isPast ? ", in het verleden"
            : selectableArrival ? ", beschikbaar als aankomstdag"
            : day && day.available ? ", geen aankomst mogelijk"
            : ", niet beschikbaar"));
        button.disabled = isPast || (!selectableArrival && !selectableDeparture &&
          !(state.arrival && !state.departure && date > state.arrival));
        button.addEventListener("click", function () { pick(date); });
        els.grid.append(button);
      })(i);
    }
    renderSummary();
  }

  function pick(date) {
    if (!state.arrival || state.departure || date <= state.arrival) {
      if (!canArrive(date)) {
        var day = info(date);
        setHint(day && day.available
          ? "Op deze datum is aankomst niet mogelijk. Kies een andere aankomstdatum."
          : "Deze datum is niet beschikbaar. Kies een andere aankomstdatum.", true);
        return;
      }
      state.arrival = date;
      state.departure = null;
      var minStay = Math.max(1, (info(date) || {}).minStay || 1);
      setHint("Aankomst " + dateLong.format(date) + ". Kies uw vertrekdatum" +
        (minStay > 1 ? " (minimumverblijf " + minStay + " nachten)." : "."));
    } else {
      var problem = rangeProblem(state.arrival, date);
      if (problem) {
        setHint(problem, true);
        return;
      }
      state.departure = date;
      setHint("Uw periode staat klaar. Ga verder om uw verblijf te bekijken.");
    }
    renderGrid();
  }

  function loadMonth() {
    els.month.textContent = monthLong.format(state.month);
    els.grid.innerHTML = '<p class="cal-loading">Beschikbaarheid laden…</p>';
    var current = state.month;
    /* Also load the next month so a departure just past month-end can be
       validated (closedOnDeparture / nights) without a second wait. */
    var next = new Date(current.getFullYear(), current.getMonth() + 1, 1);
    return Promise.all([
      fetchMonth(current),
      next <= lastMonth ? fetchMonth(next).catch(function () { return null; }) : null
    ]).then(function (results) {
      resolvedDays[monthKey(current)] = results[0];
      if (results[1]) resolvedDays[monthKey(next)] = results[1];
      if (state.month !== current) return;
      /* Drop a preselected range the real data does not allow. */
      if (state.arrival && info(state.arrival) && !canArrive(state.arrival)) {
        state.arrival = null;
        state.departure = null;
      } else if (state.arrival && state.departure &&
                 rangeProblem(state.arrival, state.departure)) {
        state.departure = null;
      }
      if (!state.arrival) {
        setHint("Kies uw aankomstdatum. De prijs per nacht staat onder elke beschikbare dag.");
      }
      renderGrid();
    }).catch(function () {
      if (state.month !== current) return;
      els.grid.innerHTML = '<p class="cal-error">De beschikbaarheid kan nu niet ' +
        'worden geladen. Probeer het zo opnieuw of mail naar ' +
        '<a href="mailto:info@gipfellodge.at">info@gipfellodge.at</a>.</p>';
      setHint("", false);
    });
  }

  els.prev.addEventListener("click", function () {
    state.month = new Date(state.month.getFullYear(), state.month.getMonth() - 1, 1);
    loadMonth();
  });
  els.next.addEventListener("click", function () {
    state.month = new Date(state.month.getFullYear(), state.month.getMonth() + 1, 1);
    loadMonth();
  });
  els.personsMinus.addEventListener("click", function () {
    state.persons = Math.max(1, state.persons - 1);
    renderSummary();
  });
  els.personsPlus.addEventListener("click", function () {
    state.persons = Math.min(10, state.persons + 1);
    renderSummary();
  });
  els.continueLink.addEventListener("click", function (event) {
    if (els.continueLink.classList.contains("is-disabled")) event.preventDefault();
  });

  renderSummary();
  loadMonth();
})();
