# Boekingsbackend op SiteGround (PHP)

De backend praat met MyTourist (boekingen) en Mollie (betaling), zodat de
API-sleutels nooit in de website-code, in GitHub of in de browser van de gast
staan. De gast ziet alleen onze pagina's; de browser praat met deze backend,
de backend praat met MyTourist en Mollie. De sleutel verlaat de server nooit.

## Wat erin zit (`api/`)

- `api/calendar.php?month=YYYY-MM` — maandkalender uit MyTourist
  (beschikbaar / gesloten aankomst-vertrek / minimumverblijf / prijs per
  nacht). Eén call per maand, want de MyTourist rate limit is
  10 requests / 10 seconden.
- `api/availability.php?arrival=…&departure=…` — prijscheck voor een periode.
  Let op: dit is alleen de **logiesprijs**, zonder schoonmaak, linnen,
  mobiliteitsbijdrage en toeristenbelasting. De response labelt dat eerlijk
  (`logiesOnly` + `priceNote`); het echte totaal komt in stap 3 uit de
  factuur, vóórdat de gast betaalt.
- `api/quote.php?arrival=…&departure=…&persons=N` (personen 1–10, default 2)
  — volledige prijsopbouw zoals de MyTourist-widget, alleen-lezen: logies +
  verplichte producten (uit `/price-rates` `products.required` × prijs en
  `calculation_methods` uit `/products`) + toeristenbelasting = totaal,
  aanbetaling en restant, als `lines[]` met label/bedrag/detail. Drie
  MyTourist-calls per quote (availability, price-rates, products); caching
  van de laatste twee kan later. Toeristenbelastingtarief en
  aanbetalingspercentage geeft de MyTourist API **niet** als instelling
  terug, dus leidt de backend ze automatisch af uit je meest recente
  geschikte factuur (toeristenbelasting / personen / nachten en
  aanbetaling / totaal, alleen als dat schoon uitkomt; 6 uur gecachet in
  `gipfel-quote-cache.json` naast de config, buiten `public_html`).
  Kanaalfacturen (Booking.com/Airbnb, vaak zonder toeristenbelasting en
  met 0%/100% aanbetaling) worden eerst op hun eigen velden weggefilterd,
  de zoektocht gaat tot ~13 maanden terug en valt zo nodig terug op
  recente boekingen → hun factuur. Config-waarden
  (`TOURIST_TAX_PER_PERSON_PER_NIGHT`, `DEPOSIT_PERCENT`) winnen als
  override als je ze invult. Lukt afleiden niet en staat er niets in de
  config, dan verzint de quote niets: `priceComplete:false` en
  `missing[]` noemt wat er mist (`tourist_tax`, `deposit_percent`).
  `touristTaxSource`/`depositSource` in de response tonen de herkomst
  (`invoice`, `config` of `null`) en `derivation` geeft een veilige
  diagnose met alleen tellingen (facturen gezien, boekingen gecontroleerd,
  afwijsredenen) zodat live te zien is waarom afleiden eventueel faalt.
- `api/bookings.php` (POST) — maakt debiteur + boeking in MyTourist, haalt de
  echte factuur op en start een Mollie-betaling voor de aanbetaling.
- `api/mollie-webhook.php` (POST) — Mollie meldt "betaald", de backend
  verifieert de betaling bij Mollie, boekt het bedrag op de MyTourist-factuur
  en zet de boeking op bevestigd. Dubbele webhooks boeken niet dubbel.
- `api/health.php` — zegt alleen of de config gevonden wordt, nooit waarden.
- `api/_lib.php` — gedeelde helper, geen endpoint.

## Drie keuzes die er bewust in zitten

1. **Aanbetaling komt uit MyTourist zelf** (`financial.deposit_amount` op de
   factuur), niet uit een eigen percentage-berekening. Verander je het
   percentage in MyTourist, dan klopt de site automatisch mee. Ontbreekt het
   bedrag op de factuur, dan stopt de backend met een nette fout in plaats
   van zelf te rekenen.
2. **Boeking start als "optie"** en wordt pas bevestigd als de aanbetaling
   binnen is. Zo lijkt een afgebroken checkout geen echte boeking.
   `channel=mytourist` (niet `api`), zodat je de boeking gewoon in de
   MyTourist-interface kunt aanpassen — API-boekingen zijn daar vergrendeld.
3. **Eerlijke prijs in stap 2.** De beschikbaarheids-API geeft alleen logies.
   Stap 2 moet dat live dus labelen als "logies, plus vaste kosten en
   toeristenbelasting"; het echte totaal staat in stap 3 op de factuur.
   `api/quote.php` rekent die opbouw inmiddels zelf na (verplichte producten
   uit de API, toeristenbelasting + aanbetalingspercentage automatisch
   afgeleid uit de laatste factuur, config als override),
   maar alleen tonen als `priceComplete:true` — en het afgerekende bedrag
   blijft altijd de factuur (keuze 1), nooit de quote.

## Config met sleutels: buiten public_html (jij, ±10 min)

De sleutels staan in één bestand dat **niet** via het web bereikbaar is en
**niet** in GitHub staat. Alleen jij maakt het aan en vult het in.

1. SiteGround → Site Tools → File Manager. Ga naar `www/<jouwdomein>/`
   (de map waar ook `public_html` in staat).
2. Maak daar een bestand `gipfel-config.php` aan — dus **naast**
   `public_html`, niet erin.
3. Kopieer de inhoud van `gipfel-config.example.php` uit de repo erin en vul
   je eigen waarden in:
   - `MYTOURIST_TOKEN` — uit MyTourist: Connections → API
   - `MOLLIE_API_KEY` — key van het Gipfel Lodge-websiteprofiel in Mollie
     (iDEAL, creditcard en Apple Pay aan in dat profiel)
   - `SITE_URL` — waar de gast na betalen terugkomt, bijv.
     `https://gipfellodge.nl`
   - `SITE_ORIGIN` — welke domeinen de backend mogen aanroepen (CORS)
   - `ROOMTYPE_ID` — mag leeg; de backend pakt dan het enige roomtype
   - `TOURIST_TAX_PER_PERSON_PER_NIGHT` — toeristenbelasting in euro p.p.p.n.
     voor `api/quote.php`, bijv. `2.50`. Normaal leeg (`null`) laten: de
     backend leidt het tarief automatisch af uit je laatste factuur.
     Invullen alleen als override als afleiden niet schoon uitkomt.
   - `DEPOSIT_PERCENT` — aanbetalingspercentage voor de quote-weergave,
     bijv. `30`. Ook normaal leeg (`null`) laten (automatische afleiding
     uit de laatste factuur); invullen wint als override.
4. Zet de bestandsrechten op **600** (rechtermuisknop → Permissions; alleen
   de eigenaar mag lezen en schrijven).
5. Controleer via `https://<jouwdomein>/api/health.php` of de backend de
   config vindt: `{"ok":true,"configLoaded":true}`.

De echte `gipfel-config.php` commit je nooit. Hij staat in `.gitignore`,
maar controleer het toch altijd voor je pusht. Deel de sleutels ook nooit
via chat of e-mail.

## Testen: eerst dummy + test-key

- Er is geen MyTourist-sandbox. Test eerst in een **dummy-bedrijfsprofiel**
  in MyTourist (vraag support om daar de API open te zetten als dat nog niet
  kan) en met de **Mollie test-key** (`test_...`). Pas na een geslaagde
  testboeking van begin tot eind wissel je in de config naar het echte
  token en de live key.
- De Mollie-webhook hoef je nergens in te stellen: de backend geeft de
  webhook-URL (`/api/mollie-webhook.php` op hetzelfde domein) automatisch
  mee bij elke betaling.
- Daarna koppelen we de drie boekingspagina's aan deze backend (mock-data
  eruit), halen we `noindex` eraf en linken we de flow vanuit de site.

## Als de config ontbreekt of onvolledig is

De endpoints antwoorden dan met `503 {"error":"backend_not_configured"}`
(health: `configLoaded:false`). Er lekken geen paden, sleutels of
config-details in responses of logs. Fouten van MyTourist/Mollie worden
generiek gerapporteerd (`502 server_error`); in de serverlog staat alleen
een statuscode, nooit een sleutel of request-body.

## Sleutel gelekt of twijfel?

Reset hem meteen: in MyTourist (Connections → API) en in Mollie kun je de
key met één klik vervangen; de oude werkt dan direct niet meer. Plak de
nieuwe waarde zelf in `gipfel-config.php` buiten `public_html`. Er hoeft
niets in de code of in GitHub te veranderen.

## Testboeking op het test-subdomein (2026-12-30)

- Submit staat aan (`BOOKING_SUBMIT_ENABLED = true`) met het echte
  MyTourist-token en een Mollie **test**-key in de config; Mollie is ook
  in MyTourist zelf geactiveerd met een test-key (voor restantbetaling
  via GuestID). Een testboeking landt dus echt in de administratie en
  blokkeert datums tot hij geannuleerd wordt — annuleer hem na de test.
- Geboortedatums gaan mee via `POST /bookings/{id}/guests/{guest_id}`
  (`birthday` als `YYYYMMDD`, best effort met waarschuwing in de response
  als het mislukt). Aankomsttijd wordt omgezet naar het docs-formaat
  `15.00`. De GuestID-link (`mybooking_url`, alleen https op
  mytourist.cloud) gaat via sessionStorage naar de bedankt-pagina,
  nooit in een querystring.
- Vóór livegang: live Mollie-keys in config én in MyTourist, `noindex`
  eraf, flow publiek linken.

## Nog te controleren

- Of een optie-boeking de datums blokkeert voor andere kanalen
  (Booking.com/Airbnb) zolang de betaling openstaat, en na hoeveel tijd we
  een onbetaalde optie automatisch annuleren.
