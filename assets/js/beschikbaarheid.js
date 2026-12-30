/* Step 2: real availability from our own backend (read-only).
   GET api/availability.php?arrival=YYYY-MM-DD&departure=YYYY-MM-DD
   (same-origin relative path; works as-is on SiteGround, no token in
   front-end code). The API price is LOGIES ONLY (logiesOnly/priceNote):
   fixed costs and tourist tax are added by MyTourist on the invoice, so
   this page labels the price as logies and never invents a total or
   deposit. Dates/persons arrive via the query string from boeken.html. */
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

/* Persons state for the single date-card stepper. The logies price from
   MyTourist does not depend on the guest count in this endpoint, so the
   stepper only carries the count through to step 3. */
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

function renderAvailable(data, container) {
  container.innerHTML = "";
  const choose = document.createElement("div");
  choose.className = "rate-choose";
  const status = document.createElement("span");
  status.className = "rate-status";
  status.innerHTML = "&#10003; beschikbaar";
  const nightsLabel = document.createElement("span");
  nightsLabel.className = "rate-nights";
  nightsLabel.textContent = `${nights} ${nights === 1 ? "nacht" : "nachten"}`;
  choose.append(status, nightsLabel);
  container.append(choose);

  const divider = document.createElement("hr");
  divider.className = "rate-divider";
  container.append(divider);

  const priceRow = document.createElement("div");
  priceRow.className = "rate-row";
  const priceLabel = document.createElement("span");
  priceLabel.textContent = "Logiesprijs";
  const priceAmount = document.createElement("span");
  priceAmount.className = "rate-amount";
  priceAmount.textContent = euro.format(Number(data.logiesTotal));
  priceRow.append(priceLabel, priceAmount);
  container.append(priceRow);

  if (nights > 0 && data.logiesTotal != null) {
    const perNightRow = document.createElement("div");
    perNightRow.className = "rate-row is-sub";
    const perNightLabel = document.createElement("span");
    perNightLabel.textContent = "Gemiddeld per nacht";
    const perNightAmount = document.createElement("span");
    perNightAmount.textContent = euro.format(Number(data.logiesTotal) / nights);
    perNightRow.append(perNightLabel, perNightAmount);
    container.append(perNightRow);
  }

  const note = document.createElement("p");
  note.className = "rate-note";
  /* Own wording: the API priceNote promises the total "in stap 3", but the
     invoice total only exists once the booking is created at submit. */
  note.textContent = "Logiesprijs, exclusief vaste kosten (zoals eindschoonmaak " +
    "en linnengoed) en toeristenbelasting. Het totaal en de aanbetaling " +
    "berekent ons boekingssysteem bij het bevestigen in de volgende stap.";
  container.append(note);

  const button = document.createElement("a");
  button.className = "rate-book-button";
  const updateHref = () => {
    button.href = `boeking.html?arrival=${stay.arrival}&departure=${stay.departure}` +
      `&persons=${personsState.value}`;
  };
  updateHref();
  personsState.onChange(updateHref);
  button.textContent = "Direct boeken";
  container.append(button);
}

function loadAvailability() {
  const container = document.getElementById("rates");
  if (!stayValid) {
    rateMessage(container, "Kies eerst uw datums",
      "Er zijn geen geldige aankomst- en vertrekdatums gekozen.", true);
    return;
  }
  rateMessage(container, "Beschikbaarheid controleren…", "", false);
  fetch(`api/availability.php?arrival=${stay.arrival}&departure=${stay.departure}`, {
    headers: { Accept: "application/json" }
  }).then((response) =>
    response.json().catch(() => ({})).then((data) => {
      if (!response.ok) throw new Error(data.error || "availability_unavailable");
      return data;
    })
  ).then((data) => {
    if (data.available && data.logiesTotal != null) {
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
    rateMessage(container, "Beschikbaarheid niet geladen",
      "De beschikbaarheid kan nu niet worden gecontroleerd. Probeer het zo opnieuw " +
      "of mail naar info@gipfellodge.at.", true);
  });
}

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
loadAvailability();
bindStepper(
  document.getElementById("personsMinus"),
  document.getElementById("personsPlus"),
  document.getElementById("personsCount")
);
initInfoModal();
