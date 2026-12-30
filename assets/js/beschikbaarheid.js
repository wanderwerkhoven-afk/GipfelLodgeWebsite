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
const euro = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" });
const dateLong = new Intl.DateTimeFormat("nl-NL", { weekday: "short", day: "numeric", month: "long", year: "numeric" });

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
  minstay: "Voor deze periode geldt een langer minimumverblijf.",
  maxstay: "Voor deze periode geldt een maximale verblijfsduur.",
  closedonarrival: "Op de gekozen aankomstdatum is aankomst niet mogelijk.",
  closedondeparture: "Op de gekozen vertrekdatum is vertrek niet mogelijk.",
  no_roomtype: "Gipfel Lodge is in deze periode niet beschikbaar."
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
    back.textContent = "Kies andere datums";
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
  status.innerHTML = "&#10003; beschikbaar";
  const nightsLabel = document.createElement("span");
  nightsLabel.className = "rate-nights";
  nightsLabel.textContent = `${nights} ${nights === 1 ? "nacht" : "nachten"} · ` +
    `${personsState.value} ${personsState.value === 1 ? "persoon" : "personen"}`;
  choose.append(status, nightsLabel);
  container.append(choose);

  const divider = document.createElement("hr");
  divider.className = "rate-divider";
  container.append(divider);

  (data.lines || []).forEach((line) => {
    container.append(priceRow(line.label, line.amount, "", line.detail));
  });
  if (data.total != null) {
    container.append(priceRow("Totaalbedrag incl. btw", data.total, "is-total"));
  }
  if (data.deposit != null) {
    container.append(priceRow(
      `Aanbetaling${data.depositPercent != null ? ` (${data.depositPercent}%)` : ""} — nu te betalen`,
      data.deposit, "is-due"));
  }
  if (data.remainder != null) {
    container.append(priceRow("Restant — later via betaallink", data.remainder, "is-sub"));
  }

  const note = document.createElement("p");
  note.className = "rate-note";
  note.textContent = data.priceComplete
    ? "Inclusief alle vaste kosten en toeristenbelasting. U betaalt nu alleen " +
      "de aanbetaling; voor het restant ontvangt u tijdig een betaallink per e-mail."
    : "Let op: deze prijsopbouw is nog niet compleet. Het definitieve totaal " +
      "en de aanbetaling ziet u bij het bevestigen in de volgende stap.";
  container.append(note);

  const button = document.createElement("a");
  button.className = "rate-book-button";
  button.href = `boeking.html?arrival=${stay.arrival}&departure=${stay.departure}` +
    `&persons=${personsState.value}`;
  button.textContent = "Direct boeken";
  container.append(button);
}

let quoteRequest = 0;
function loadAvailability() {
  const container = document.getElementById("rates");
  if (!stayValid) {
    rateMessage(container, "Kies eerst uw datums",
      "Er zijn geen geldige aankomst- en vertrekdatums gekozen.", true);
    return;
  }
  const request = ++quoteRequest;
  if (!container.querySelector(".rate-book-button")) {
    rateMessage(container, "Beschikbaarheid controleren…", "", false);
  }
  fetch(`api/quote.php?arrival=${stay.arrival}&departure=${stay.departure}` +
        `&persons=${personsState.value}`, {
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
      rateMessage(container, "Niet beschikbaar",
        reasons.length ? reasons.join(" ")
          : "Gipfel Lodge is in de gekozen periode niet beschikbaar.", true);
    }
  }).catch(() => {
    if (request !== quoteRequest) return;
    rateMessage(container, "Beschikbaarheid niet geladen",
      "De beschikbaarheid kan nu niet worden gecontroleerd. Probeer het zo opnieuw " +
      "of mail naar info@gipfellodge.at.", true);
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
  { src: "assets/images/pictures/winter-outside.webp", alt: "Gipfel Lodge in de sneeuw" },
  { src: "assets/images/pictures/readingcorner.webp", alt: "Leeshoek met twee fauteuils en bergzicht" },
  { src: "assets/images/pictures/livingroom.webp", alt: "Woonkamer met open haard" },
  { src: "assets/images/pictures/bedroom-1.webp", alt: "Slaapkamer" },
  { src: "assets/images/pictures/bathroom-1.webp", alt: "Badkamer" }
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
