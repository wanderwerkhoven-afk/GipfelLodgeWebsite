/* Step 3 (wired to real data 2026-12-30).
   Dates/persons come from the query string (boeken.html -> beschikbaarheid.html
   -> here); the full price breakdown is fetched read-only from
   api/quote.php — same rekensom as the MyTourist widget (Verblijf +
   Toeristenbelasting + bedlinnen/mobiliteit/eindschoonmaak = totaal,
   aanbetaling, restant). The invoice MyTourist creates at booking
   remains the definitive amount.

   SUBMIT IS ON for the test subdomain (owner approved 2026-12-30):
   backend config there holds the real MyTourist token + a Mollie TEST
   key, so a submit creates a real (optional) booking but pays with
   test money. Before go-live on the real domain: swap in the Mollie
   live key (backend config AND inside MyTourist for GuestID remainder
   payments), remove noindex, and run the go-live checklist. Do not
   point this flag at a live Mollie key before that. */
const BOOKING_SUBMIT_ENABLED = true;

const I18N = window.GipfelI18n || { t: (k, f) => f || k, format: (k, v, f) => f || k };
const nightWord = (n) => I18N.t(n === 1 ? "nightOne" : "nightMany");
const personWord = (n) => I18N.t(n === 1 ? "personOne" : "personMany");
const euro = new Intl.NumberFormat((window.GipfelI18n?window.GipfelI18n.locale:"nl-NL"), { style: "currency", currency: "EUR" });
const dateShort = new Intl.DateTimeFormat((window.GipfelI18n?window.GipfelI18n.locale:"nl-NL"), { weekday: "short", day: "numeric", month: "short", year: "numeric" });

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
  persons: Math.min(10, Math.max(1, parseInt(params.get("persons"), 10) || 2))
};
const arrivalDate = parseDate(stay.arrival);
const departureDate = parseDate(stay.departure);
const stayValid = arrivalDate && departureDate && departureDate > arrivalDate;
const nights = stayValid ? Math.round((departureDate - arrivalDate) / 86400000) : 0;

function renderStay() {
  const meta = stayValid
    ? I18N.format("nightsPersons", { nights: nights, nightWord: nightWord(nights),
        persons: stay.persons, personWord: personWord(stay.persons) })
    : "";
  const dates = stayValid
    ? `${dateShort.format(arrivalDate)} → ${dateShort.format(departureDate)}`
    : I18N.t("chooseDatesFirst");
  document.getElementById("dateBarDates").textContent = dates;
  document.getElementById("dateBarMeta").textContent = meta;
  document.getElementById("summaryDates").innerHTML = "";
  document.getElementById("summaryDates").append(
    document.createTextNode(dates),
    document.createElement("br"),
    document.createTextNode(meta)
  );
}

function summaryLine(label, amount, className, detail) {
  const li = document.createElement("li");
  if (className) li.className = className;
  const labelEl = document.createElement("span");
  labelEl.textContent = label;
  if (detail) {
    const detailEl = document.createElement("small");
    detailEl.className = "summary-detail";
    detailEl.textContent = detail;
    labelEl.append(detailEl);
  }
  const amountEl = document.createElement("span");
  amountEl.textContent = euro.format(Number(amount));
  li.append(labelEl, amountEl);
  return li;
}

function loadQuote() {
  const linesEl = document.getElementById("summaryLines");
  const mobileEl = document.getElementById("mobileLogies");
  const mobileLabel = document.getElementById("mobileTotalLabel");
  const noteEl = document.getElementById("summaryNote");
  if (!stayValid) {
    mobileEl.textContent = "—";
    noteEl.textContent = I18N.t("noValidDatesBackToCalendar");
    return;
  }
  fetch(`${window.GipfelI18n?window.GipfelI18n.apiBase:"api/"}quote.php?arrival=${stay.arrival}&departure=${stay.departure}` +
        `&persons=${stay.persons}&lang=${window.GipfelI18n?window.GipfelI18n.lang:"nl"}`, {
    headers: { Accept: "application/json" }
  }).then((response) =>
    response.json().catch(() => ({})).then((data) => {
      if (!response.ok) throw new Error(data.error || "quote_unavailable");
      return data;
    })
  ).then((data) => {
    if (data.available && data.total != null) {
      linesEl.innerHTML = "";
      (data.lines || []).forEach((line) => {
        linesEl.append(summaryLine(line.label, line.amount, "", line.detail));
      });
      linesEl.append(summaryLine(I18N.t("totalInclVat"), data.total, "is-total"));
      if (data.deposit != null) {
        linesEl.append(summaryLine(
          data.depositPercent != null
            ? I18N.format("depositDuePercent", { percent: data.depositPercent })
            : I18N.t("depositDue"),
          data.deposit, "is-due"));
        mobileLabel.textContent = I18N.t("depositDueNow");
        mobileEl.textContent = euro.format(Number(data.deposit));
      } else {
        mobileLabel.textContent = I18N.t("totalInclVat");
        mobileEl.textContent = euro.format(Number(data.total));
      }
      if (data.remainder != null) {
        linesEl.append(summaryLine(I18N.t("remainderLater"), data.remainder, ""));
      }
      if (!data.priceComplete) {
        noteEl.textContent = I18N.t("quoteNoteIncompleteInvoice");
      }
    } else {
      mobileEl.textContent = I18N.t("notAvailable");
      noteEl.textContent = I18N.t("periodNoLongerAvailable");
    }
  }).catch(() => {
    mobileEl.textContent = "—";
  });
}

function fillSelect(select, values, placeholder) {
  const first = document.createElement("option");
  first.value = "";
  first.textContent = placeholder;
  select.append(first);
  values.forEach((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.append(option);
  });
}

function dobField(guest, part, label, values) {
  const wrap = document.createElement("div");
  wrap.className = "field";
  const id = `dob${guest}${part}`;
  const labelEl = document.createElement("label");
  labelEl.htmlFor = id;
  labelEl.textContent = label;
  const select = document.createElement("select");
  select.id = id;
  select.name = id;
  select.required = true;
  fillSelect(select, values, "–");
  const error = document.createElement("span");
  error.className = "field-error";
  error.textContent = I18N.t("dobError");
  wrap.append(labelEl, select, error);
  return wrap;
}

function buildDobRows() {
  const container = document.getElementById("dobRows");
  const days = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0"));
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: thisYear - 1929 }, (_, i) => String(thisYear - i));
  for (let guest = 1; guest <= stay.persons; guest += 1) {
    const row = document.createElement("div");
    row.className = "dob-row";
    const who = document.createElement("span");
    who.className = "dob-guest";
    who.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
    who.append(I18N.format("guestLabel", { number: guest }));
    row.append(
      who,
      dobField(guest, "Day", I18N.t("dobDay"), days),
      dobField(guest, "Month", I18N.t("dobMonth"), months),
      dobField(guest, "Year", I18N.t("dobYear"), years)
    );
    container.append(row);
  }
}

function buildArrivalTimes() {
  const select = document.getElementById("arrivalTime");
  for (let minutes = 16 * 60; minutes <= 20 * 60; minutes += 15) {
    const option = document.createElement("option");
    const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
    const mm = String(minutes % 60).padStart(2, "0");
    option.value = `${hh}.${mm}`;
    option.textContent = `${hh}.${mm}`;
    select.append(option);
  }
}

function fieldWrap(input) {
  return input.closest(".field");
}

function validate(form) {
  let firstInvalid = null;
  let invalidCount = 0;
  form.querySelectorAll("[required]").forEach((input) => {
    const isCheckbox = input.type === "checkbox";
    const valid = isCheckbox ? input.checked : input.checkValidity() && input.value.trim() !== "";
    const wrap = isCheckbox ? document.getElementById("termsWrap") : fieldWrap(input);
    if (wrap) wrap.classList.toggle("is-invalid", !valid);
    input.setAttribute("aria-invalid", String(!valid));
    if (!valid) {
      invalidCount += 1;
      if (!firstInvalid) firstInvalid = input;
    }
  });
  return { firstInvalid, invalidCount };
}

function initForm() {
  const form = document.getElementById("bookingForm");
  const summary = document.getElementById("errorSummary");
  form.addEventListener("input", (event) => {
    const wrap = event.target.type === "checkbox"
      ? document.getElementById("termsWrap")
      : fieldWrap(event.target);
    if (wrap) wrap.classList.remove("is-invalid");
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const { firstInvalid, invalidCount } = validate(form);
    if (firstInvalid) {
      summary.textContent = invalidCount === 1
        ? I18N.t("missingOneField")
        : I18N.format("missingFields", { count: invalidCount });
      summary.classList.add("is-visible");
      firstInvalid.focus({ preventScroll: false });
      firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    summary.classList.remove("is-visible");
    if (!stayValid) {
      summary.textContent = I18N.t("noValidDatesBackShort");
      summary.classList.add("is-visible");
      return;
    }
    if (!BOOKING_SUBMIT_ENABLED) {
      /* Safeguard if the flag is ever flipped back off. */
      summary.textContent = I18N.t("submitNotOpen");
      summary.classList.add("is-visible");
      summary.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    submitBooking(form, summary);
  });
}

/* Real submit path, only reachable when BOOKING_SUBMIT_ENABLED is true.
   Payload matches api/bookings.php; the backend re-checks availability,
   creates the (optional) MyTourist booking + invoice and starts the
   Mollie payment for the deposit from that invoice. */
function submitBooking(form, summary) {
  const value = (id) => document.getElementById(id).value.trim();
  const birthdates = [];
  for (let guest = 1; guest <= stay.persons; guest += 1) {
    birthdates.push(
      `${value(`dob${guest}Year`)}-${value(`dob${guest}Month`)}-${value(`dob${guest}Day`)}`
    );
  }
  const payload = {
    arrival: stay.arrival,
    departure: stay.departure,
    guests: stay.persons,
    /* Backend forwards these via the MyTourist guests endpoint. */
    guestsBirthdates: birthdates,
    guest: {
      firstName: value("firstName"),
      lastName: value("lastName"),
      email: value("email"),
      phone: value("phone"),
      address: value("address"),
      zipcode: value("postcode"),
      city: value("city"),
      country: value("country")
    },
    remark: value("remark"),
    /* Select shows 15.00 style; backend validation expects HH:MM. */
    expectedArrivalTime: value("arrivalTime").replace(".", ":"),
    paymentMethod: (form.querySelector('input[name="payment"]:checked') || {}).value || "ideal",
    termsAccepted: document.getElementById("terms").checked,
    language: window.GipfelI18n ? window.GipfelI18n.lang : "nl"
  };
  const button = form.querySelector(".submit-button");
  button.disabled = true;
  fetch((window.GipfelI18n?window.GipfelI18n.apiBase:"api/") + "bookings.php", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload)
  }).then((response) =>
    response.json().catch(() => ({})).then((data) => {
      if (!response.ok || !data.checkoutUrl) {
        throw new Error(data.error || "booking_failed");
      }
      /* Keep the GuestID link + summary for bedankt.html in
         sessionStorage (same tab, survives the Mollie redirect);
         never put the personal GuestID URL in a query string. */
      try {
        sessionStorage.setItem("gipfelBookingSummary", JSON.stringify({
          bookingId: data.bookingId,
          guestIdUrl: data.guestIdUrl || null,
          arrival: data.arrival, departure: data.departure,
          persons: data.persons, total: data.total,
          deposit: data.deposit, remainder: data.remainder
        }));
      } catch (e) { /* bedankt falls back to e-mail confirmation */ }
      window.location.href = data.checkoutUrl;
    })
  ).catch(() => {
    button.disabled = false;
    summary.textContent = I18N.t("submitFailed");
    summary.classList.add("is-visible");
  });
}

renderStay();
loadQuote();
buildDobRows();
buildArrivalTimes();
initForm();
