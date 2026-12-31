/* Step 1: own calendar in Gipfel Lodge style, replacing the MyTourist
   widget. Read-only: GET api/calendar.php?month=YYYY-MM (same-origin
   relative path, so this works as-is on SiteGround where the PHP backend
   lives next to the pages; no token or key ever appears in front-end code).
   Selection respects availability, closedOnArrival/closedOnDeparture and
   minStay from the API. Continues to beschikbaarheid.html with
   arrival/departure/persons in the query string. */
(function () {
  "use strict";

  var I18N = window.GipfelI18n || { t: function (k, f) { return f || k; },
    format: function (k, v, f) { return f || k; } };
  function nightWord(n) { return I18N.t(n === 1 ? "nightOne" : "nightMany"); }
  function personWord(n) { return I18N.t(n === 1 ? "personOne" : "personMany"); }

  var MAX_MONTHS_AHEAD = 18;
  var euro0 = new Intl.NumberFormat((window.GipfelI18n?window.GipfelI18n.locale:"nl-NL"), {
    style: "currency", currency: "EUR", maximumFractionDigits: 0
  });
  var monthLong = new Intl.DateTimeFormat((window.GipfelI18n?window.GipfelI18n.locale:"nl-NL"), { month: "long", year: "numeric" });
  var dateLong = new Intl.DateTimeFormat((window.GipfelI18n?window.GipfelI18n.locale:"nl-NL"), {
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
  /* Keep both visible months inside [current month, current + 18], also
     when an arrival preselects a month near the end of the horizon. */
  var latestStartMonth = new Date(lastMonth.getFullYear(), lastMonth.getMonth() - 1, 1);
  if (state.month < firstMonth) state.month = firstMonth;
  if (state.month > latestStartMonth) state.month = latestStartMonth;

  var els = {
    prev: document.getElementById("calPrev"),
    next: document.getElementById("calNext"),
    hint: document.getElementById("calHint"),
    months: document.getElementById("calMonths"),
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
      state.cache[key] = fetch((window.GipfelI18n?window.GipfelI18n.apiBase:"api/") + "calendar.php?month=" + key + "&lang=" + (window.GipfelI18n?window.GipfelI18n.lang:"nl"), {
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
      return I18N.format("calMinStay", { count: minStay, nightWord: nightWord(minStay) });
    }
    for (var i = 0; i < nights; i += 1) {
      var night = info(addDays(arrival, i));
      if (!night) return I18N.t("calRangeUnchecked");
      if (!night.available) return I18N.t("calRangeUnavailable");
    }
    var departureInfo = info(departure);
    if (departureInfo && departureInfo.closedOnDeparture) {
      return I18N.t("calClosedDeparture");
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
      I18N.format("personsCount", { count: state.persons, personWord: personWord(state.persons) }));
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
        I18N.format("nightsPersons", { nights: nights, nightWord: nightWord(nights), persons: state.persons, personWord: personWord(state.persons) })));
    } else if (state.arrival) {
      els.summary.innerHTML = "";
      var strong2 = document.createElement("strong");
      strong2.textContent = I18N.format("calArrivalLabel", { date: dateLong.format(state.arrival) });
      els.summary.append(strong2, document.createTextNode(I18N.t("calChooseDeparture")));
    } else {
      els.summary.textContent = I18N.t("calChooseArrival");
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

  function visibleMonths() {
    /* Always two months: side by side on desktop, stacked on mobile
       (CSS switches the grid to one column at <=900px). Navigation
       therefore shifts both months at once on every viewport. */
    return 2;
  }
  function monthAt(offset) {
    return new Date(state.month.getFullYear(), state.month.getMonth() + offset, 1);
  }

  function renderMonthBlock(monthDate) {
    var year = monthDate.getFullYear();
    var month = monthDate.getMonth();
    var block = document.createElement("div");
    block.className = "cal-month-block";
    var title = document.createElement("h2");
    title.className = "cal-month";
    title.textContent = monthLong.format(monthDate);
    block.append(title);
    var weekdays = document.createElement("div");
    weekdays.className = "cal-weekdays";
    weekdays.setAttribute("aria-hidden", "true");
    I18N.t("calWeekdays").split(" ").forEach(function (label) {
      var span = document.createElement("span");
      span.textContent = label;
      weekdays.append(span);
    });
    block.append(weekdays);
    var grid = document.createElement("div");
    grid.className = "cal-grid";
    block.append(grid);

    var first = new Date(year, month, 1);
    var lead = (first.getDay() + 6) % 7; /* Monday-first */
    var daysInMonth = new Date(year, month + 1, 0).getDate();
    var i;
    for (i = 0; i < lead; i += 1) {
      var empty = document.createElement("span");
      empty.className = "cal-day is-empty";
      empty.setAttribute("aria-hidden", "true");
      grid.append(empty);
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
          if (day.closedOnArrival && !selectableDeparture) {
            button.classList.add("is-closed-arrival");
          }
          if (!day.available && selectableDeparture) {
            button.classList.add("is-departure-only");
          }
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
        button.setAttribute("aria-label", I18N.format(
          isPast ? "calDayPast"
            : selectableArrival ? "calDayArrivalAvailable"
            : day && day.available ? "calDayNoArrival"
            : "calDayUnavailable", { date: dateLong.format(date) }));
        button.disabled = isPast || (!selectableArrival && !selectableDeparture &&
          !(state.arrival && !state.departure && date > state.arrival));
        button.addEventListener("click", function () { pick(date); });
        grid.append(button);
      })(i);
    }
    return block;
  }

  function renderGrid() {
    var count = visibleMonths();
    els.prev.disabled = state.month <= firstMonth;
    els.next.disabled = monthAt(count - 1) >= lastMonth;
    els.months.innerHTML = "";
    for (var i = 0; i < count; i += 1) {
      els.months.append(renderMonthBlock(monthAt(i)));
    }
    renderSummary();
  }

  function pick(date) {
    if (!state.arrival || state.departure || date <= state.arrival) {
      if (!canArrive(date)) {
        var day = info(date);
        setHint(day && day.available
          ? I18N.t("calArrivalNotPossible")
          : I18N.t("calDateUnavailable"), true);
        return;
      }
      state.arrival = date;
      state.departure = null;
      var minStay = Math.max(1, (info(date) || {}).minStay || 1);
      setHint(minStay > 1
        ? I18N.format("calArrivalChosenMinStay", { date: dateLong.format(date), count: minStay })
        : I18N.format("calArrivalChosen", { date: dateLong.format(date) }));
    } else {
      var problem = rangeProblem(state.arrival, date);
      if (problem) {
        setHint(problem, true);
        return;
      }
      state.departure = date;
      setHint(I18N.t("calPeriodReady"));
    }
    renderGrid();
  }

  function loadMonth() {
    els.months.innerHTML = '<p class="cal-loading">' + I18N.t("calLoading") + '</p>';
    var current = state.month;
    /* Load both visible months plus the month after, so a departure just
       past the visible range can be validated without a second wait. */
    var wanted = [monthAt(0), monthAt(1), monthAt(2)].filter(function (date) {
      return date <= lastMonth;
    });
    return Promise.all(wanted.map(function (date, index) {
      var request = fetchMonth(date);
      return index === 0 ? request : request.catch(function () { return null; });
    })).then(function (results) {
      wanted.forEach(function (date, index) {
        if (results[index]) resolvedDays[monthKey(date)] = results[index];
      });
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
        setHint(I18N.t("calHintInitial"));
      }
      renderGrid();
    }).catch(function () {
      if (state.month !== current) return;
      els.months.innerHTML = '<p class="cal-error">' + I18N.format("calLoadError", { email: "info@gipfellodge.at" }) + '</p>';
      setHint("", false);
    });
  }

  els.prev.addEventListener("click", function () {
    var target = monthAt(-visibleMonths());
    state.month = target < firstMonth ? firstMonth : target;
    loadMonth();
  });
  els.next.addEventListener("click", function () {
    var target = monthAt(visibleMonths());
    var latest = new Date(lastMonth.getFullYear(),
      lastMonth.getMonth() - visibleMonths() + 1, 1);
    state.month = target > latest ? latest : target;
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
