/* Step 3 proof (2026-12-29): mock only. Builds the date-of-birth rows
   for the mock party size, fills the arrival-time options, opens the
   price breakdown on desktop, and validates the form. A valid demo
   submit sends and stores nothing — it only navigates to the
   bedankt.html proof. In production this posts to our own backend,
   which creates the MyTourist booking and starts the Mollie payment;
   no token or payment data ever touches this file. */
const MOCK_PERSONS = 2;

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
  error.textContent = "Vul de geboortedatum in.";
  wrap.append(labelEl, select, error);
  return wrap;
}

function buildDobRows() {
  const container = document.getElementById("dobRows");
  const days = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0"));
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: thisYear - 1929 }, (_, i) => String(thisYear - i));
  for (let guest = 1; guest <= MOCK_PERSONS; guest += 1) {
    const row = document.createElement("div");
    row.className = "dob-row";
    const who = document.createElement("span");
    who.className = "dob-guest";
    who.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
    who.append(`Gast ${guest}`);
    row.append(
      who,
      dobField(guest, "Day", "Dag", days),
      dobField(guest, "Month", "Maand", months),
      dobField(guest, "Year", "Jaar", years)
    );
    container.append(row);
  }
}

function buildArrivalTimes() {
  const select = document.getElementById("arrivalTime");
  for (let minutes = 15 * 60; minutes <= 20 * 60; minutes += 15) {
    const option = document.createElement("option");
    const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
    const mm = String(minutes % 60).padStart(2, "0");
    option.value = `${hh}.${mm}`;
    option.textContent = `${hh}.${mm}`;
    select.append(option);
  }
}

function initSummaryDetails() {
  const details = document.getElementById("summaryDetails");
  const desktop = window.matchMedia("(min-width: 901px)");
  const sync = () => { details.open = desktop.matches; };
  sync();
  desktop.addEventListener("change", sync);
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
        ? "Er ontbreekt nog één gegeven. Controleer het gemarkeerde veld."
        : `Er ontbreken nog ${invalidCount} gegevens. Controleer de gemarkeerde velden.`;
      summary.classList.add("is-visible");
      firstInvalid.focus({ preventScroll: false });
      firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    summary.classList.remove("is-visible");
    /* Demo only: no data is sent or stored. */
    window.location.href = "bedankt.html";
  });
}

buildDobRows();
buildArrivalTimes();
initSummaryDetails();
initForm();
