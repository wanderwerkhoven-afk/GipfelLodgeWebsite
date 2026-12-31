/* Step 2: real availability + full price breakdown from our backend
   (read-only). GET api/quote.php?arrival=&departure=&persons= returns
   the same rekensom as the MyTourist widget: Verblijf (logies) +
   Toeristenbelasting + required products (bedlinnen, mobiliteits-
   bijdrage, eindschoonmaak) = totaal incl. btw, aanbetaling, restant.
   Same-origin relative path; no token in front-end code. When the
   backend reports priceComplete=false (a component could not be
   derived from the latest invoice nor found in config),
   the page says so instead of presenting an incomplete total as final.
   Dates/persons arrive via the query string from boeken.html; the
   persons stepper refetches the quote so per-person lines recalculate. */
const I18N = window.GipfelI18n || { t: (k, f) => f || k, format: (k, v, f) => f || k };
const nightWord = (n) => I18N.t(n === 1 ? "nightOne" : "nightMany");
const personWord = (n) => I18N.t(n === 1 ? "personOne" : "personMany");
const euro = new Intl.NumberFormat((window.GipfelI18n?window.GipfelI18n.locale:"nl-NL"), { style: "currency", currency: "EUR" });
const dateLong = new Intl.DateTimeFormat((window.GipfelI18n?window.GipfelI18n.locale:"nl-NL"), { weekday: "short", day: "numeric", month: "long", year: "numeric" });

function parseDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

const params = new URLSearchParams(window.location.search);
const stay = {
  arrival: params.get("arrival"),
  departure: params.get("departure"),
  persons: Math.min(10, Math.max(1, parseInt(params.get("persons"), 10) || 2)),
  maxPersons: 10
};
const arrivalDate = parseDate(stay.arrival);
const departureDate = parseDate(stay.departure);
const stayValid = arrivalDate && departureDate && departureDate > arrivalDate;
const nights = stayValid ? Math.round((departureDate - arrivalDate) / 86400000) : 0;

/* Persons state for the single date-card stepper. Changing it refetches
   the quote: per-person lines (linnen, mobiliteit, toeristenbelasting)
   recalculate live, like in the MyTourist widget. */
const personsState = {
  value: stay.persons,
  max: stay.maxPersons,
  listeners: [],
  set(next) {
    this.value = Math.min(this.max, Math.max(1, next));
    this.listeners.forEach((fn) => fn(this.value));
  },
  onChange(fn) { this.listeners.push(fn); fn(this.value); }
};

function bindStepper(minus, plus, output) {
  minus.addEventListener("click", () => personsState.set(personsState.value - 1));
  plus.addEventListener("click", () => personsState.set(personsState.value + 1));
  personsState.onChange((persons) => {
    output.textContent = persons;
    output.setAttribute("aria-label", `${persons} ${persons === 1 ? "persoon" : "personen"}`);
    minus.disabled = persons <= 1;
    plus.disabled = persons >= personsState.max;
  });
}

function renderStay() {
  document.getElementById("stayArrival").textContent =
    arrivalDate ? dateLong.format(arrivalDate) : "—";
  document.getElementById("stayDeparture").textContent =
    departureDate ? dateLong.format(departureDate) : "—";
}

const REASON_TEXT = {
  minstay: I18N.t("reasonMinStay"),
  maxstay: I18N.t("reasonMaxStay"),
  closedonarrival: I18N.t("reasonClosedOnArrival"),
  closedondeparture: I18N.t("reasonClosedOnDeparture"),
  no_roomtype: I18N.t("reasonNoRoom")
};

function rateMessage(container, statusText, bodyText, showBackLink) {
  container.innerHTML = "";
  const status = document.createElement("p");
  status.className = "rate-status is-unavailable";
  status.textContent = statusText;
  container.append(status);
  if (bodyText) {
    const body = document.createElement("p");
    body.className = "rate-note";
    body.textContent = bodyText;
    container.append(body);
  }
  if (showBackLink) {
    const back = document.createElement("a");
    back.className = "rate-book-button is-secondary";
    back.href = "boeken.html" + (stayValid
      ? `?arrival=${stay.arrival}&departure=${stay.departure}&persons=${personsState.value}`
      : "");
    back.textContent = I18N.t("chooseOtherDates");
    container.append(back);
  }
}

function priceRow(label, amount, className, detail) {
  const row = document.createElement("div");
  row.className = "rate-row" + (className ? " " + className : "");
  const labelEl = document.createElement("span");
  labelEl.textContent = label;
  if (detail) {
    const detailEl = document.createElement("small");
    detailEl.className = "rate-detail";
    detailEl.textContent = detail;
    labelEl.append(detailEl);
  }
  const amountEl = document.createElement("span");
  amountEl.className = className && className.includes("is-total") ? "rate-amount" : "";
  amountEl.textContent = euro.format(Number(amount));
  row.append(labelEl, amountEl);
  return row;
}

function renderAvailable(data, container) {
  container.innerHTML = "";
  const choose = document.createElement("div");
  choose.className = "rate-choose";
  const status = document.createElement("span");
  status.className = "rate-status";
  status.textContent = I18N.t("availableStatus");
  const nightsLabel = document.createElement("span");
  nightsLabel.className = "rate-nights";
  nightsLabel.textContent = I18N.format("nightsPersons", { nights: nights,
    nightWord: nightWord(nights), persons: personsState.value,
    personWord: personWord(personsState.value) });
  choose.append(status, nightsLabel);
  container.append(choose);

  const divider = document.createElement("hr");
  divider.className = "rate-divider";
  container.append(divider);

  (data.lines || []).forEach((line) => {
    container.append(priceRow(line.label, line.amount, "", line.detail));
  });
  if (data.total != null) {
    container.append(priceRow(I18N.t("totalInclVat"), data.total, "is-total"));
  }
  if (data.deposit != null) {
    container.append(priceRow(
      data.depositPercent != null
        ? I18N.format("depositDuePercent", { percent: data.depositPercent })
        : I18N.t("depositDue"),
      data.deposit, "is-due"));
  }
  if (data.remainder != null) {
    container.append(priceRow(I18N.t("remainderLater"), data.remainder, "is-sub"));
  }

  const note = document.createElement("p");
  note.className = "rate-note";
  note.textContent = data.priceComplete
    ? I18N.t("quoteNoteComplete") : I18N.t("quoteNoteIncomplete");
  container.append(note);

  const button = document.createElement("a");
  button.className = "rate-book-button";
  button.href = `boeking.html?arrival=${stay.arrival}&departure=${stay.departure}` +
    `&persons=${personsState.value}`;
  button.textContent = I18N.t("bookDirect");
  container.append(button);
}

let quoteRequest = 0;
function loadAvailability() {
  const container = document.getElementById("rates");
  if (!stayValid) {
    rateMessage(container, I18N.t("chooseDatesFirst"),
      I18N.t("noValidDates"), true);
    return;
  }
  const request = ++quoteRequest;
  if (!container.querySelector(".rate-book-button")) {
    rateMessage(container, I18N.t("checkingAvailability"), "", false);
  }
  fetch(`${window.GipfelI18n?window.GipfelI18n.apiBase:"api/"}quote.php?arrival=${stay.arrival}&departure=${stay.departure}` +
        `&persons=${personsState.value}&lang=${window.GipfelI18n?window.GipfelI18n.lang:"nl"}`, {
    headers: { Accept: "application/json" }
  }).then((response) =>
    response.json().catch(() => ({})).then((data) => {
      if (!response.ok) throw new Error(data.error || "quote_unavailable");
      return data;
    })
  ).then((data) => {
    if (request !== quoteRequest) return;
    if (data.available && data.total != null) {
      renderAvailable(data, container);
    } else {
      const reasons = (data.reasons || [])
        .map((reason) => REASON_TEXT[reason])
        .filter(Boolean);
      rateMessage(container, I18N.t("notAvailable"),
        reasons.length ? reasons.join(" ") : I18N.t("notAvailablePeriod"), true);
    }
  }).catch(() => {
    if (request !== quoteRequest) return;
    rateMessage(container, I18N.t("availabilityLoadFailed"),
      I18N.format("availabilityCheckError", { email: "info@gipfellodge.at" }), true);
  });
}

let quoteTimer = null;
personsState.onChange(() => {
  if (!stayValid) return;
  clearTimeout(quoteTimer);
  quoteTimer = setTimeout(loadAvailability, 350);
});

/* Meer informatie modal with photo carousel */
const INFO_PHOTOS = [
  { src: (window.GipfelI18n?window.GipfelI18n.assetBase:"") + "assets/images/pictures/winter-outside.webp", alt: I18N.t("photoAltSnow") },
  { src: (window.GipfelI18n?window.GipfelI18n.assetBase:"") + "assets/images/pictures/readingcorner.webp", alt: I18N.t("photoAltReadingCorner") },
  { src: (window.GipfelI18n?window.GipfelI18n.assetBase:"") + "assets/images/pictures/livingroom.webp", alt: I18N.t("photoAltLivingRoom") },
  { src: (window.GipfelI18n?window.GipfelI18n.assetBase:"") + "assets/images/pictures/bedroom-1.webp", alt: I18N.t("photoAltBedroom") },
  { src: (window.GipfelI18n?window.GipfelI18n.assetBase:"") + "assets/images/pictures/bathroom-1.webp", alt: I18N.t("photoAltBathroom") }
];

function initInfoModal() {
  const modal = document.getElementById("infoModal");
  const photo = document.getElementById("infoPhoto");
  const dots = document.getElementById("carouselDots");
  let index = 0;
  let lastFocus = null;

  INFO_PHOTOS.forEach(() => dots.append(document.createElement("span")));

  function show(next) {
    index = (next + INFO_PHOTOS.length) % INFO_PHOTOS.length;
    photo.src = INFO_PHOTOS[index].src;
    photo.alt = INFO_PHOTOS[index].alt;
    [...dots.children].forEach((dot, i) => dot.classList.toggle("is-active", i === index));
  }
  function open() {
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    show(index);
    document.getElementById("infoClose").focus();
  }
  function close() {
    modal.hidden = true;
    document.body.style.overflow = "";
    if (lastFocus) lastFocus.focus();
  }

  document.querySelectorAll("[data-open-info]").forEach((el) => el.addEventListener("click", open));
  document.getElementById("infoClose").addEventListener("click", close);
  document.getElementById("carouselPrev").addEventListener("click", () => show(index - 1));
  document.getElementById("carouselNext").addEventListener("click", () => show(index + 1));
  modal.addEventListener("click", (event) => { if (event.target === modal) close(); });
  document.addEventListener("keydown", (event) => {
    if (modal.hidden) return;
    if (event.key === "Escape") close();
    if (event.key === "ArrowLeft") show(index - 1);
    if (event.key === "ArrowRight") show(index + 1);
  });
  show(0);
}

renderStay();
bindStepper(
  document.getElementById("personsMinus"),
  document.getElementById("personsPlus"),
  document.getElementById("personsCount")
);
initInfoModal();
