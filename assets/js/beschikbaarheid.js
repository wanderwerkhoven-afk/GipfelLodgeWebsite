/* Beschikbaarheid proof (2026-12-29).
   Mock data in the exact shape of the MyTourist REST API:
   - `availability` mirrors GET /api/v1/availability (array of roomtypes
     with rates: id, name, rate_available, total_price, reasons).
   - `price_lines` mirrors the invoice product lines MyTourist calculates
     for a booking (logies, fixed products, discount).
   In production this object is replaced by a fetch to our own backend
   (e.g. a Cloudflare Worker holding the MyTourist API token as a secret);
   the token must never appear in front-end code. Rendering below reads
   only from this object, so swapping mock for live data changes nothing
   in the markup. Layout follows the MyTourist availability page, in
   Gipfel Lodge style. */
const MOCK_BOOKING_FLOW = {
  stay: {
    arrival: "2027-05-01",
    departure: "2027-05-22",
    persons: 2,
    max_persons: 10
  },
  availability: [
    {
      id: "73702611231",
      booking_type: "stay",
      rooms_available: 1,
      name: "Gipfel Lodge Eben - Flachau",
      description: "",
      rates: [
        {
          id: 1,
          name: "",
          rate_available: true,
          total_price: 6594.50,
          reasons: [],
          price_lines: [
            { description: "Verblijfskosten", amount: 5460.00 },
            { description: "Eindschoonmaak", amount: 260.00 },
            { description: "Linnengoed", amount: 150.00 },
            { description: "Administratiekosten", amount: 25.00 },
            { description: "Verblijfskorting 10%", amount: -300.50 }
          ]
        }
      ]
    }
  ]
};

const euro = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" });
const dateLong = new Intl.DateTimeFormat("nl-NL", { weekday: "short", day: "numeric", month: "long", year: "numeric" });

function parseDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/* Persons state for the single date-card stepper. */
const personsState = {
  value: MOCK_BOOKING_FLOW.stay.persons,
  max: MOCK_BOOKING_FLOW.stay.max_persons,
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

function renderStay(flow) {
  document.getElementById("stayArrival").textContent = dateLong.format(parseDate(flow.stay.arrival));
  document.getElementById("stayDeparture").textContent = dateLong.format(parseDate(flow.stay.departure));
}

function renderAvailableRate(rate, container) {
  const choose = document.createElement("div");
  choose.className = "rate-choose";

  const status = document.createElement("span");
  status.className = "rate-status";
  status.innerHTML = "&#10003; beschikbaar";

  choose.append(status);
  container.append(choose);

  const divider = document.createElement("hr");
  divider.className = "rate-divider";
  container.append(divider);

  const priceRow = document.createElement("div");
  priceRow.className = "rate-row";
  const priceLabel = document.createElement("span");
  priceLabel.textContent = "Prijs";
  const priceAmount = document.createElement("span");
  priceAmount.className = "rate-amount";
  priceAmount.textContent = euro.format(rate.total_price);
  priceRow.append(priceLabel, priceAmount);
  container.append(priceRow);

  const totalRow = document.createElement("div");
  totalRow.className = "rate-row";
  const totalLabel = document.createElement("span");
  totalLabel.textContent = "Totaal";
  totalRow.append(totalLabel);

  let linesWrap = null;
  if (Array.isArray(rate.price_lines) && rate.price_lines.length) {
    const info = document.createElement("button");
    info.type = "button";
    info.className = "price-info-button";
    info.textContent = "i";
    info.setAttribute("aria-label", "Prijsopbouw bekijken");
    info.setAttribute("aria-expanded", "false");
    totalRow.append(info);

    linesWrap = document.createElement("div");
    linesWrap.className = "price-lines";
    linesWrap.hidden = true;
    const list = document.createElement("ul");
    rate.price_lines.forEach((line) => {
      const li = document.createElement("li");
      if (line.amount < 0) li.className = "is-discount";
      const desc = document.createElement("span");
      desc.textContent = line.description;
      const amt = document.createElement("span");
      amt.textContent = euro.format(line.amount);
      li.append(desc, amt);
      list.append(li);
    });
    const totalLi = document.createElement("li");
    totalLi.className = "is-total";
    const totalDesc = document.createElement("span");
    totalDesc.textContent = "Totaal";
    const totalAmt = document.createElement("span");
    totalAmt.textContent = euro.format(rate.total_price);
    totalLi.append(totalDesc, totalAmt);
    list.append(totalLi);
    linesWrap.append(list);

    info.addEventListener("click", () => {
      const open = linesWrap.hidden;
      linesWrap.hidden = !open;
      info.setAttribute("aria-expanded", String(open));
      info.setAttribute("aria-label", open ? "Prijsopbouw verbergen" : "Prijsopbouw bekijken");
    });
  }
  container.append(totalRow);
  if (linesWrap) container.append(linesWrap);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "rate-book-button";
  button.textContent = "Direct boeken";
  const statusMsg = document.createElement("p");
  statusMsg.className = "rate-book-status";
  statusMsg.setAttribute("role", "status");
  button.addEventListener("click", () => {
    statusMsg.textContent = "Stap 3 — uw gegevens en betalen — volgt in de volgende versie. Er is nog geen boeking gemaakt.";
  });
  container.append(button, statusMsg);
}

function renderRates(flow) {
  const roomtype = flow.availability[0];
  const container = document.getElementById("rates");
  container.innerHTML = "";
  const rate = roomtype.rates.find((r) => r.rate_available);
  if (rate) renderAvailableRate(rate, container);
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

renderStay(MOCK_BOOKING_FLOW);
renderRates(MOCK_BOOKING_FLOW);
bindStepper(
  document.getElementById("personsMinus"),
  document.getElementById("personsPlus"),
  document.getElementById("personsCount")
);
initInfoModal();
