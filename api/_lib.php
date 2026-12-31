<?php
// Gipfel Lodge booking backend — shared helper (SiteGround/PHP).
// MyTourist = booking system, Mollie = checkout, website = shopfront.
//
// Secrets live OUTSIDE public_html in gipfel-config.php, one level above the
// site root (SiteGround: ~/www/<domain>/gipfel-config.php). They are never in
// this repo, never in front-end code and never in responses or logs.
//
// Logic mirrors the tested Cloudflare Worker version 1-on-1:
//   GET  api/calendar.php?month=YYYY-MM
//   GET  api/availability.php?arrival=YYYY-MM-DD&departure=YYYY-MM-DD
//   GET  api/quote.php?arrival=YYYY-MM-DD&departure=YYYY-MM-DD&persons=N
//   POST api/bookings.php        -> debtor + optional booking, invoice,
//                                   Mollie payment for the deposit
//   POST api/mollie-webhook.php  -> registers payment, confirms booking
//   GET  api/health.php
//
// NOTE: MyTourist /availability total_price is LOGIES ONLY (no extras or
// tourist tax). api/quote.php rebuilds the full MyTourist-widget breakdown
// (logies + required products + tourist tax = total, deposit, remainder)
// read-only. Two inputs are NOT exposed as settings by the MyTourist API:
// the tourist-tax rate and the deposit percent. They are derived
// automatically from the most recent suitable invoice (see
// gipfel_invoice_derived_values); owner-filled config values
// (TOURIST_TAX_PER_PERSON_PER_NIGHT, DEPOSIT_PERCENT) override the
// derivation when set. The quote response carries a safe `derivation`
// diagnosis (counts only, no guest/invoice data) so a failed derivation
// is visible live. The amount actually charged still comes from the
// invoice MyTourist creates with the booking (financial.deposit_amount);
// the quote deposit is display-only.

// This file is a library, not an endpoint.
if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === basename(__FILE__)) {
    http_response_code(404);
    exit;
}

const GIPFEL_MT_DEFAULT = 'https://app.mytourist.cloud/api/v1';
const GIPFEL_MOLLIE_DEFAULT = 'https://api.mollie.com/v2';

function gipfel_config(): array
{
    static $config = null;
    if ($config !== null) {
        return $config;
    }
    // api/ sits in public_html; two levels up from api/ is the domain folder,
    // one level above public_html and therefore not web-accessible.
    $path = dirname(__DIR__, 2) . '/gipfel-config.php';
    if (!is_file($path)) {
        throw new RuntimeException('config_missing');
    }
    $loaded = require $path;
    if (!is_array($loaded)
        || empty($loaded['MYTOURIST_TOKEN'])
        || empty($loaded['MOLLIE_API_KEY'])
        || empty($loaded['SITE_URL'])) {
        throw new RuntimeException('config_incomplete');
    }
    $config = $loaded;
    return $config;
}

function gipfel_cors(array $config): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $allowed = $config['SITE_ORIGINS'] ?? ($config['SITE_ORIGIN'] ?? '');
    if (is_string($allowed)) {
        $allowed = array_filter(array_map('trim', explode(',', $allowed)));
    }
    header('Vary: Origin');
    if ($origin !== '' && in_array($origin, $allowed, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type');
    }
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function gipfel_json(array $body, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($body);
    exit;
}

// Runs an endpoint body with config + CORS + leak-free error handling.
function gipfel_endpoint(callable $handler): void
{
    try {
        $config = gipfel_config();
    } catch (Throwable $e) {
        // Deliberately generic: no paths, no config details.
        gipfel_json(['error' => 'backend_not_configured'], 503);
    }
    gipfel_cors($config);
    try {
        $handler($config);
    } catch (Throwable $e) {
        // Log only a generic marker + upstream status, never bodies or keys.
        error_log('gipfel-backend error: ' . $e->getMessage());
        gipfel_json(['error' => 'server_error'], 502);
    }
}

// Minimal JSON HTTP client. Throws with status only (no response body, which
// could echo request data back into logs).
function gipfel_http_json(string $method, string $url, string $bearer, ?array $body = null): array
{
    $ch = curl_init($url);
    $headers = [
        'Authorization: Bearer ' . $bearer,
        'Content-Type: application/json',
        'Accept: application/json',
    ];
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_TIMEOUT => 20,
    ]);
    if ($body !== null) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
    }
    $raw = curl_exec($ch);
    if ($raw === false) {
        curl_close($ch);
        throw new RuntimeException('upstream_unreachable');
    }
    $status = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if ($status === 204) {
        return ['_cacheBuilding' => true]; // MyTourist calendar cache
    }
    $data = json_decode($raw, true);
    if ($status < 200 || $status >= 300) {
        throw new RuntimeException('upstream_status_' . $status);
    }
    return is_array($data) ? $data : [];
}

function gipfel_mt(array $config, string $method, string $path, ?array $body = null): array
{
    $base = $config['MYTOURIST_BASE_URL'] ?? GIPFEL_MT_DEFAULT;
    return gipfel_http_json($method, $base . $path, $config['MYTOURIST_TOKEN'], $body);
}

function gipfel_mollie(array $config, string $method, string $path, ?array $body = null): array
{
    $base = $config['MOLLIE_BASE_URL'] ?? GIPFEL_MOLLIE_DEFAULT;
    return gipfel_http_json($method, $base . $path, $config['MOLLIE_API_KEY'], $body);
}

function gipfel_valid_date(string $value): bool
{
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $m)) {
        return false;
    }
    return checkdate((int) $m[2], (int) $m[3], (int) $m[1]);
}

// Month view for the calendar page. One MyTourist call per month (their rate
// limit is 10 requests / 10 seconds), flattened to per-day availability for
// the single Gipfel Lodge roomtype, cheapest bookable rate per day.

// Site language (nl/de/en) from request; default nl. Passed to MyTourist
// (calendar/availability language param) and Mollie (locale).
function gipfel_lang($value = null): string
{
    $v = strtolower((string) ($value ?? ($_GET['lang'] ?? 'nl')));
    return in_array($v, ['nl', 'de', 'en'], true) ? $v : 'nl';
}

function gipfel_calendar(array $config, string $month, string $lang = 'nl'): array
{
    $body = ['date' => $month . '-01', 'language' => gipfel_lang($lang)];
    if (!empty($config['ROOMTYPE_ID'])) {
        $body['roomtype_id'] = $config['ROOMTYPE_ID'];
    }
    $data = gipfel_mt($config, 'POST', '/calendar', $body);
    if (!empty($data['_cacheBuilding'])) {
        return ['error' => 'cache_building', 'retry' => true, '_status' => 503];
    }
    $roomtypeId = !empty($config['ROOMTYPE_ID'])
        ? $config['ROOMTYPE_ID']
        : array_key_first($data);
    $days = [];
    foreach (($data[$roomtypeId] ?? []) as $yyyymmdd => $day) {
        $rates = array_values($day['prices'] ?? []);
        $bookable = array_values(array_filter($rates, fn ($r) => empty($r['stop_sell'])));
        $all = fn (string $key) => $bookable !== []
            && array_reduce($bookable, fn ($carry, $r) => $carry && !empty($r[$key]), true);
        $days[$yyyymmdd] = [
            'available' => (($day['availability']['value'] ?? 0) > 0)
                && empty($day['availability']['stop_sell']),
            'closedOnArrival' => $all('closed_on_arrival'),
            'closedOnDeparture' => $all('closed_on_departure'),
            'minStay' => $bookable !== []
                ? min(array_map(fn ($r) => $r['min_stay'] ?? 1, $bookable))
                : null,
            'pricePerNight' => $bookable !== []
                ? min(array_map(fn ($r) => $r['current_price'], $bookable))
                : null,
        ];
    }
    return ['roomtypeId' => $roomtypeId, 'month' => $month, 'days' => $days];
}

// Price check for a chosen stay. logiesTotal excludes extras + tourist tax;
// the invoice after booking carries the real total. Labelled as such.
function gipfel_availability(array $config, string $arrival, string $departure, string $lang = 'nl'): array
{
    $query = ['arrival' => $arrival, 'departure' => $departure, 'language' => gipfel_lang($lang)];
    if (!empty($config['ROOMTYPE_ID'])) {
        $query['roomtype_id'] = $config['ROOMTYPE_ID'];
    }
    $data = gipfel_mt($config, 'GET', '/availability?' . http_build_query($query));
    $room = null;
    foreach ((array_is_list($data) ? $data : []) as $candidate) {
        if (empty($config['ROOMTYPE_ID'])
            || (string) ($candidate['id'] ?? '') === (string) $config['ROOMTYPE_ID']) {
            $room = $candidate;
            break;
        }
    }
    if ($room === null) {
        return ['available' => false, 'reasons' => ['no_roomtype']];
    }
    $rate = null;
    foreach (($room['rates'] ?? []) as $candidate) {
        if (!empty($candidate['rate_available'])) {
            $rate = $candidate;
            break;
        }
    }
    $reasons = [];
    if ($rate === null) {
        foreach (($room['rates'] ?? []) as $r) {
            foreach (($r['reasons'] ?? []) as $reason) {
                $reasons[$reason] = true;
            }
        }
        $reasons = array_keys($reasons);
    }
    return [
        'available' => (($room['rooms_available'] ?? 0) > 0) && $rate !== null,
        'roomtypeId' => $room['id'] ?? null,
        'rateId' => $rate['id'] ?? null,
        // Logies only: excl. cleaning, linen, mobility fee and tourist tax.
        'logiesTotal' => $rate['total_price'] ?? null,
        'logiesOnly' => true,
        'priceNote' => [
            'nl' => 'Logiesprijs, exclusief vaste kosten en toeristenbelasting. Het echte totaal staat op de factuur in stap 3, vóór het betalen.',
            'de' => 'Übernachtungspreis, ohne Fixkosten und Kurtaxe. Der tatsächliche Gesamtbetrag steht in Schritt 3 auf der Rechnung, vor der Zahlung.',
            'en' => 'Accommodation price, excluding fixed costs and tourist tax. The actual total is shown on the invoice in step 3, before payment.',
        ][gipfel_lang($lang)],
        'reasons' => $reasons,
    ];
}

// Dutch euro formatting for line details, e.g. "€ 2,50".
function gipfel_eur(float $amount): string
{
    return '€ ' . number_format($amount, 2, ',', '.');
}

// Product label: Dutch translation when the API provides one, else name.
// translations.nl may be a string or an object with a name field.
function gipfel_product_label(array $product, string $lang = 'nl'): string
{
    $nl = $product['translations'][gipfel_lang($lang)] ?? null;
    if (is_string($nl) && $nl !== '') {
        return $nl;
    }
    if (is_array($nl) && !empty($nl['name'])) {
        return (string) $nl['name'];
    }
    return (string) ($product['name'] ?? 'Product');
}

// Pure quote calculation (no API calls), so it is unit-testable with mocked
// data. $requiredProducts are /products entries in API order; only required
// products belong here (included = already in the logies price, optional =
// guest choice, neither is added). Amounts are floats in euros, rounded to
// cents per line — same convention as logiesTotal; the front-end formats.
//
// Line order mirrors the MyTourist widget: Verblijf, Toeristenbelasting,
// then per-person/per-night products in API order, fixed products (no
// calculation methods, e.g. eindschoonmaak) last.
//
// $touristTaxRate / $depositPercent are null when neither config nor the
// invoice derivation provides them: the line/deposit is then omitted,
// never invented, and priceComplete=false with the gap named in missing[].
function gipfel_quote_calculate(
    float $logies,
    array $requiredProducts,
    int $nights,
    int $persons,
    $touristTaxRate,
    $depositPercent,
    string $lang = 'nl'
): array {
    $lang = gipfel_lang($lang);
    $words = [
        'nl' => ['Verblijf', 'Toeristenbelasting', 'persoon', 'personen', 'nacht', 'nachten'],
        'de' => ['Aufenthalt', 'Kurtaxe', 'Person', 'Personen', 'Nacht', 'Nächte'],
        'en' => ['Stay', 'Tourist tax', 'guest', 'guests', 'night', 'nights'],
    ][$lang];
    $lines = [[
        'label' => $words[0],
        'amount' => round($logies, 2),
        'detail' => null,
        'kind' => 'logies',
        'productId' => null,
    ]];
    $missing = [];

    if (is_numeric($touristTaxRate) && (float) $touristTaxRate > 0) {
        $rate = (float) $touristTaxRate;
        $lines[] = [
            'label' => $words[1],
            'amount' => round($rate * $persons * $nights, 2),
            'detail' => gipfel_eur($rate) . ' × ' . $persons
                . ($persons === 1 ? ' ' . $words[2] : ' ' . $words[3]) . ' × ' . $nights
                . ($nights === 1 ? ' ' . $words[4] : ' ' . $words[5]),
            'kind' => 'tourist_tax',
            'productId' => null,
        ];
    } else {
        $missing[] = 'tourist_tax';
    }

    $perUnit = [];
    $fixed = [];
    foreach ($requiredProducts as $product) {
        $methods = $product['calculation_methods'] ?? [];
        if (is_array($methods) && $methods !== []) {
            $perUnit[] = $product;
        } else {
            $fixed[] = $product;
        }
    }
    foreach (array_merge($perUnit, $fixed) as $product) {
        $methods = is_array($product['calculation_methods'] ?? null)
            ? $product['calculation_methods'] : [];
        $price = (float) ($product['price'] ?? 0);
        $amount = $price;
        $detail = null;
        $factors = [];
        if (in_array('person', $methods, true)) {
            $amount *= $persons;
            $factors[] = $persons . ($persons === 1 ? ' ' . $words[2] : ' ' . $words[3]);
        }
        if (in_array('night', $methods, true)) {
            $amount *= $nights;
            $factors[] = $nights . ($nights === 1 ? ' ' . $words[4] : ' ' . $words[5]);
        }
        if ($factors !== []) {
            $detail = gipfel_eur($price) . ' × ' . implode(' × ', $factors);
        }
        $lines[] = [
            'label' => gipfel_product_label($product, $lang),
            'amount' => round($amount, 2),
            'detail' => $detail,
            'kind' => 'product',
            'productId' => $product['id'] ?? null,
        ];
    }

    $total = round(array_sum(array_column($lines, 'amount')), 2);
    $deposit = null;
    $remainder = null;
    $percent = null;
    if (is_numeric($depositPercent)
        && (float) $depositPercent >= 0 && (float) $depositPercent <= 100) {
        $percent = (float) $depositPercent;
        $deposit = round($total * $percent / 100, 2);
        $remainder = round($total - $deposit, 2);
        // Whole percentages read cleaner as int (30, not 30.0) in JSON.
        $percent = floor($percent) === $percent ? (int) $percent : $percent;
    } else {
        $missing[] = 'deposit_percent';
    }

    return [
        'lines' => $lines,
        'total' => $total,
        'deposit' => $deposit,
        'depositPercent' => $percent,
        'remainder' => $remainder,
        'priceComplete' => $missing === [],
        'missing' => $missing,
    ];
}

// Normalises a MyTourist list response: bare list or wrapped in data[].
function gipfel_mt_list(array $data): array
{
    if (array_is_list($data)) {
        return $data;
    }
    return is_array($data['data'] ?? null) ? $data['data'] : [];
}

// --- Tourist-tax rate + deposit percent, derived from recent invoices ---
//
// MyTourist does not expose these two settings, but every booking invoice
// carries their result: tourist_tax.amount and financial.deposit_amount /
// financial.total_amount_incl_vat (GET /invoices, max. 36-day windows,
// from/until as YYYY-MM-DD; invoiced_at is YYYYMMDD, reservation is the
// booking id). Combined with the booking (GET /bookings/{id}: arrival,
// departure, number_of_guests) both values can be derived — but only when
// the arithmetic comes out clean. A capped/exempt tourist tax or a fixed
// deposit amount does not divide cleanly and is skipped, never guessed.
// Config values, when set, always win over the derivation (see
// gipfel_quote). Derived values are cached for 6 hours (30 minutes when
// nothing clean was found, 5 minutes after upstream errors) in a JSON
// file next to the config, outside public_html; it holds only the two
// derived numbers, diagnosis counts and an expiry, no secrets and no
// guest/invoice data.

const GIPFEL_DERIVE_CACHE_TTL = 21600;       // 6 hours, clean derivation
const GIPFEL_DERIVE_CACHE_TTL_EMPTY = 1800;  // 30 minutes, nothing clean
const GIPFEL_DERIVE_CACHE_TTL_ERROR = 300;   // 5 minutes after upstream errors
const GIPFEL_DERIVE_MAX_WINDOWS = 11;        // 11 x 36 days: ~13 months back
const GIPFEL_DERIVE_MAX_BOOKINGS = 12;       // booking fetches per refresh
const GIPFEL_DERIVE_MAX_CALLS = 24;          // total derivation calls/refresh

// Clean tourist-tax rate in euros p.p.p.n., or null. Clean = the invoice
// amount is an exact whole-cent rate x persons x nights (e.g. €525 /
// 10 / 21 = €2.50). Anything else (cap, exemption, manual edit) is null.
function gipfel_derive_tax_rate($taxAmount, int $persons, int $nights)
{
    if (!is_numeric($taxAmount) || $persons < 1 || $nights < 1) {
        return null;
    }
    $cents = (int) round((float) $taxAmount * 100);
    if ($cents <= 0 || abs((float) $taxAmount * 100 - $cents) > 0.001) {
        return null;
    }
    $units = $persons * $nights;
    if ($cents % $units !== 0) {
        return null;
    }
    $rateCents = intdiv($cents, $units);
    if ($rateCents < 1 || $rateCents > 5000) { // €0.01-€50 sanity bound
        return null;
    }
    return $rateCents / 100;
}

// Clean deposit percent, or null. Clean = a multiple of 0.5% (30, 25,
// 12.5, …) that reconstructs the invoice deposit to the cent. 100% is
// rejected: MyTourist asks full payment for last-minute bookings, so a
// 100% invoice does not prove the configured percent. A fixed deposit
// amount practically never reconstructs cleanly and is skipped.
function gipfel_derive_deposit_percent($deposit, $total)
{
    if (!is_numeric($deposit) || !is_numeric($total)) {
        return null;
    }
    $deposit = (float) $deposit;
    $total = (float) $total;
    if ($deposit <= 0 || $total <= 0 || $deposit >= $total) {
        return null;
    }
    $percent = round($deposit / $total * 100 * 2) / 2;
    if ($percent <= 0 || $percent >= 100) {
        return null;
    }
    if (abs(round($total * $percent / 100, 2) - round($deposit, 2)) > 0.001) {
        return null;
    }
    return floor($percent) === $percent ? (int) $percent : $percent;
}

function gipfel_derive_cache_path(array $config): string
{
    return $config['QUOTE_CACHE_PATH']
        ?? dirname(__DIR__, 2) . '/gipfel-quote-cache.json';
}

// First numeric value among candidate keys (field-name variants), or null.
function gipfel_first_numeric(array $data, array $keys)
{
    foreach ($keys as $key) {
        if (isset($data[$key]) && is_numeric($data[$key])) {
            return $data[$key] + 0;
        }
    }
    return null;
}

// Booking id an invoice belongs to. Docs: `reservation`; tolerate the
// obvious variants so a renamed field cannot silently kill derivation.
function gipfel_invoice_reservation_id(array $invoice): ?string
{
    foreach (['reservation', 'reservation_id', 'booking_id', 'bookingId'] as $key) {
        if (!empty($invoice[$key]) && is_scalar($invoice[$key])) {
            return (string) $invoice[$key];
        }
    }
    if (!empty($invoice['booking']['id']) && is_scalar($invoice['booking']['id'])) {
        return (string) $invoice['booking']['id'];
    }
    return null;
}

// Normalised tourist-tax block: docs tourist_tax.{amount,based_on_guests,
// outdated}; tolerate a bare numeric amount and key variants.
function gipfel_invoice_tax(array $invoice): array
{
    $tax = $invoice['tourist_tax'] ?? $invoice['touristTax'] ?? null;
    if (is_numeric($tax)) {
        return ['amount' => $tax + 0, 'basedOn' => null, 'outdated' => false];
    }
    if (!is_array($tax)) {
        return ['amount' => null, 'basedOn' => null, 'outdated' => false];
    }
    $basedOn = gipfel_first_numeric(
        $tax,
        ['based_on_guests', 'basedOnGuests', 'guests', 'persons']
    );
    return [
        'amount' => gipfel_first_numeric($tax, ['amount', 'total', 'value']),
        'basedOn' => $basedOn === null ? null : (int) $basedOn,
        'outdated' => !empty($tax['outdated']) || !empty($tax['is_outdated']),
    ];
}

// Normalised deposit + total from financial{} (docs: deposit_amount,
// total_amount_incl_vat), with variants.
function gipfel_invoice_financial(array $invoice): array
{
    $financial = is_array($invoice['financial'] ?? null) ? $invoice['financial'] : [];
    return [
        'deposit' => gipfel_first_numeric(
            $financial,
            ['deposit_amount', 'depositAmount', 'deposit']
        ) ?? gipfel_first_numeric($invoice, ['deposit_amount', 'depositAmount']),
        'total' => gipfel_first_numeric(
            $financial,
            ['total_amount_incl_vat', 'totalAmountInclVat', 'total_incl_vat', 'total']
        ) ?? gipfel_first_numeric($invoice, ['total_amount_incl_vat', 'total_incl_vat']),
    ];
}

function gipfel_booking_persons(array $booking): int
{
    $persons = gipfel_first_numeric(
        $booking,
        ['number_of_guests', 'numberOfGuests', 'guests_count', 'persons', 'guests']
    );
    if ($persons !== null && $persons > 0) {
        return (int) $persons;
    }
    return is_array($booking['guests'] ?? null) ? count($booking['guests']) : 0;
}

// Arrival/departure as YYYY-MM-DD, tolerating datetime strings.
function gipfel_booking_date(array $booking, string $key): string
{
    $value = $booking[$key] ?? '';
    return is_string($value) ? substr($value, 0, 10) : '';
}

// Derives ['touristTaxRate' => ?float, 'depositPercent' => int|float|null,
// 'derivation' => diagnosis] from recent invoices, newest first. The
// diagnosis holds counts only (invoices seen, bookings checked, rejection
// reasons) — never guest or invoice data — so the quote response can show
// live why a derivation did or did not succeed.
//
// Robustness notes (live failure 2026-12-30: products fine, both values
// missing): channel invoices (Booking.com/Airbnb) often carry no tourist
// tax and a 0%/100% deposit. The old code spent its 5 booking fetches on
// those and never reached a clean direct invoice. Now invoices are
// pre-filtered on their own fields first — deposit derives without any
// booking fetch, tax only fetches a booking for plausible candidates —
// the search reaches ~13 months back, and if the invoice list yields
// nothing at all, recent bookings -> their invoice is tried as a second
// route. Sanity checks stay exact; nothing is guessed. $fetch/$sleep are
// injectable for tests. Never throws.
function gipfel_invoice_derived_values(
    array $config,
    ?callable $fetch = null,
    ?string $cachePath = null,
    ?int $now = null,
    ?callable $sleep = null
): array {
    $now = $now ?? time();
    $cachePath = $cachePath ?? gipfel_derive_cache_path($config);
    $diagnosis = [
        'cacheHit' => false,
        'invoiceWindows' => 0,
        'invoicesSeen' => 0,
        'bookingsChecked' => 0,
        'bookingsListed' => 0,
        'invoiceDetailsFetched' => 0,
        'upstreamErrors' => 0,
        'searchedDays' => 0,
        'rejected' => [],
    ];
    $reject = function (string $reason) use (&$diagnosis): void {
        $diagnosis['rejected'][$reason] = ($diagnosis['rejected'][$reason] ?? 0) + 1;
    };

    $cached = @file_get_contents($cachePath);
    if (is_string($cached)) {
        $data = json_decode($cached, true);
        if (is_array($data) && ($data['expiresAt'] ?? 0) > $now
            && array_key_exists('touristTaxRate', $data)
            && array_key_exists('depositPercent', $data)) {
            $hasValues = $data['touristTaxRate'] !== null
                || $data['depositPercent'] !== null;
            // A legacy negative cache (no diagnosis) is ignored so the
            // first quote after deploy re-derives with diagnosis instead
            // of hiding the failure for another 30 minutes.
            if ($hasValues || isset($data['derivation'])) {
                $cachedDiagnosis = is_array($data['derivation'] ?? null)
                    ? $data['derivation'] : $diagnosis;
                $cachedDiagnosis['cacheHit'] = true;
                return [
                    'touristTaxRate' => $data['touristTaxRate'],
                    'depositPercent' => $data['depositPercent'],
                    'derivation' => $cachedDiagnosis,
                ];
            }
        }
    }

    $fetch = $fetch ?? fn (string $path): array => gipfel_mt($config, 'GET', $path);
    $sleep = $sleep ?? function (float $seconds): void {
        usleep((int) ($seconds * 1000000));
    };
    $derived = ['touristTaxRate' => null, 'depositPercent' => null];
    $calls = 0;
    $bookingsFetched = 0;
    $seenInvoiceIds = [];
    // Rate-limit aware: quote itself already used ~3 calls, MyTourist
    // allows 10/10s. Pace derivation calls beyond the first few; this
    // only happens on a cache miss (6h / 30min / 5min TTLs).
    $call = function (string $path) use ($fetch, $sleep, &$calls): array {
        if ($calls >= 4) {
            $sleep(1.05);
        }
        $calls++;
        return $fetch($path);
    };
    $done = function () use (&$derived): bool {
        return $derived['touristTaxRate'] !== null
            && $derived['depositPercent'] !== null;
    };

    // Processes one invoice; $booking is set on the bookings route.
    $process = function (array $invoice, ?array $booking = null) use (
        &$derived, &$diagnosis, &$bookingsFetched, $reject, $call, $config
    ): void {
        $diagnosis['invoicesSeen']++;
        $type = strtolower((string) ($invoice['type'] ?? ''));
        $state = strtolower((string) ($invoice['financial_state']
            ?? $invoice['financialState'] ?? ''));
        if (str_contains($type, 'credit')) {
            $reject('credit_invoice');
            return;
        }
        if ($state === 'credited') {
            $reject('credited');
            return;
        }
        $reservationId = gipfel_invoice_reservation_id($invoice)
            ?? (isset($booking['id']) ? (string) $booking['id'] : null);
        if ($reservationId === null) {
            $reject('no_reservation');
            return;
        }

        // Deposit first: it needs no booking, so channel invoices with a
        // 0%/100% deposit are rejected here without spending a fetch.
        if ($derived['depositPercent'] === null) {
            $financial = gipfel_invoice_financial($invoice);
            if ($financial['deposit'] === null || $financial['total'] === null
                || $financial['deposit'] <= 0 || $financial['total'] <= 0) {
                $reject('deposit_missing_or_zero');
            } elseif ($financial['deposit'] >= $financial['total']) {
                $reject('deposit_full');
            } else {
                $percent = gipfel_derive_deposit_percent(
                    $financial['deposit'],
                    $financial['total']
                );
                if ($percent === null) {
                    $reject('deposit_not_clean');
                } else {
                    $derived['depositPercent'] = $percent;
                }
            }
        }

        if ($derived['touristTaxRate'] !== null) {
            return;
        }
        $tax = gipfel_invoice_tax($invoice);
        if ($tax['amount'] === null || $tax['amount'] <= 0) {
            $reject('tax_missing_or_zero');
            return;
        }
        if ($tax['outdated']) {
            $reject('tax_outdated');
            return;
        }
        if ($tax['basedOn'] !== null && $tax['basedOn'] < 1) {
            $reject('tax_based_on_zero');
            return;
        }
        if ($booking === null) {
            if ($bookingsFetched >= GIPFEL_DERIVE_MAX_BOOKINGS) {
                $reject('booking_fetch_cap');
                return;
            }
            $bookingsFetched++;
            $diagnosis['bookingsChecked']++;
            try {
                $booking = $call('/bookings/' . urlencode($reservationId));
            } catch (Throwable $e) {
                $diagnosis['upstreamErrors']++;
                $reject('booking_fetch_failed');
                return;
            }
        }
        if (!is_array($booking) || $booking === []) {
            $reject('booking_empty');
            return;
        }
        if (strtolower((string) ($booking['state'] ?? '')) === 'cancelled') {
            $reject('booking_cancelled');
            return;
        }
        if (strtolower((string) ($booking['type'] ?? 'stay')) !== 'stay') {
            $reject('booking_not_stay');
            return;
        }
        $arrival = gipfel_booking_date($booking, 'arrival');
        $departure = gipfel_booking_date($booking, 'departure');
        if (!gipfel_valid_date($arrival) || !gipfel_valid_date($departure)
            || $departure <= $arrival) {
            $reject('booking_dates_invalid');
            return;
        }
        $roomtypeId = $booking['roomtype']['id'] ?? $booking['roomtype_id'] ?? null;
        if (!empty($config['ROOMTYPE_ID']) && $roomtypeId !== null
            && (string) $roomtypeId !== (string) $config['ROOMTYPE_ID']) {
            $reject('roomtype_mismatch');
            return;
        }
        $nights = (int) (new DateTimeImmutable($arrival))
            ->diff(new DateTimeImmutable($departure))->days;
        $persons = gipfel_booking_persons($booking);
        // based_on_guests is the taxable-guest count: with exempt guests
        // (e.g. children) it is lower than number_of_guests, and the rate
        // still follows exactly from amount / based_on / nights. Only a
        // based_on above the guest count is inconsistent.
        if ($tax['basedOn'] !== null && $persons > 0 && $tax['basedOn'] > $persons) {
            $reject('tax_based_on_exceeds_guests');
            return;
        }
        $divisor = ($tax['basedOn'] !== null && $tax['basedOn'] > 0)
            ? $tax['basedOn'] : $persons;
        $rate = gipfel_derive_tax_rate($tax['amount'], $divisor, $nights);
        if ($rate === null) {
            $reject('tax_not_clean');
            return;
        }
        $derived['touristTaxRate'] = $rate;
    };

    $today = (new DateTimeImmutable('@' . $now))->setTimezone(
        new DateTimeZone('Europe/Amsterdam')
    );

    // Second route: recent bookings (arrival windows around today, past
    // and near future) -> booking.invoice.id -> invoice detail. Used when
    // the invoice list yields nothing usable at all.
    $bookingsRoute = function () use (
        &$diagnosis, &$seenInvoiceIds, $call, $process, $done, $reject,
        $today, $config, &$calls
    ): void {
        $offsets = [[-35, 0], [1, 36], [-71, -36], [37, 72], [-107, -72], [73, 108]];
        foreach ($offsets as [$fromOffset, $untilOffset]) {
            if ($done() || $calls >= GIPFEL_DERIVE_MAX_CALLS) {
                return;
            }
            $from = $today->modify($fromOffset . ' days')->format('Y-m-d');
            $until = $today->modify($untilOffset . ' days')->format('Y-m-d');
            $path = '/bookings?from=' . $from . '&until=' . $until;
            if (!empty($config['ROOMTYPE_ID'])) {
                $path .= '&roomtype_id=' . urlencode((string) $config['ROOMTYPE_ID']);
            }
            try {
                $bookings = gipfel_mt_list($call($path));
            } catch (Throwable $e) {
                $diagnosis['upstreamErrors']++;
                continue;
            }
            // Newest arrival first.
            usort($bookings, fn ($a, $b) => strcmp(
                (string) ($b['arrival'] ?? ''),
                (string) ($a['arrival'] ?? '')
            ));
            foreach ($bookings as $booking) {
                if ($done() || $calls >= GIPFEL_DERIVE_MAX_CALLS) {
                    return;
                }
                if (!is_array($booking)) {
                    continue;
                }
                $diagnosis['bookingsListed']++;
                $invoiceId = $booking['invoice']['id'] ?? $booking['invoice_id'] ?? null;
                if ($invoiceId === null || $invoiceId === '') {
                    $reject('booking_no_invoice');
                    continue;
                }
                if (isset($seenInvoiceIds[(string) $invoiceId])) {
                    $reject('duplicate_invoice');
                    continue;
                }
                $seenInvoiceIds[(string) $invoiceId] = true;
                $diagnosis['invoiceDetailsFetched']++;
                try {
                    $invoice = $call('/invoices/' . urlencode((string) $invoiceId));
                } catch (Throwable $e) {
                    $diagnosis['upstreamErrors']++;
                    $reject('invoice_fetch_failed');
                    continue;
                }
                if (is_array($invoice) && $invoice !== []) {
                    $process($invoice, $booking);
                }
            }
        }
    };

    $until = $today;
    $triedBookingsRoute = false;
    for ($window = 0; $window < GIPFEL_DERIVE_MAX_WINDOWS; $window++) {
        if ($done() || $calls >= GIPFEL_DERIVE_MAX_CALLS) {
            break;
        }
        // Invoice list empty for 3 windows straight: try bookings route
        // before spending more windows on an empty list.
        if (!$triedBookingsRoute && $window === 3
            && $diagnosis['invoicesSeen'] === 0) {
            $triedBookingsRoute = true;
            $bookingsRoute();
            if ($done()) {
                break;
            }
        }
        $from = $until->modify('-35 days');
        $diagnosis['invoiceWindows']++;
        $diagnosis['searchedDays'] += 36;
        try {
            $invoices = gipfel_mt_list($call(
                '/invoices?from=' . $from->format('Y-m-d')
                . '&until=' . $until->format('Y-m-d')
            ));
        } catch (Throwable $e) {
            $diagnosis['upstreamErrors']++;
            // One failed window must not end the search; older windows
            // may still answer. Pacing above limits 429 cascades.
            $until = $from->modify('-1 day');
            continue;
        }
        $until = $from->modify('-1 day');

        // Newest first: invoiced_at (YYYYMMDD), then id as tiebreak.
        usort($invoices, function ($a, $b) {
            $date = fn ($inv) => preg_replace(
                '/\D/',
                '',
                (string) ($inv['invoiced_at'] ?? $inv['invoice_date']
                    ?? $inv['created_at'] ?? '')
            );
            return [$date($b), (string) ($b['id'] ?? '')]
                <=> [$date($a), (string) ($a['id'] ?? '')];
        });

        foreach ($invoices as $invoice) {
            if ($done() || $calls >= GIPFEL_DERIVE_MAX_CALLS) {
                break;
            }
            if (!is_array($invoice)) {
                continue;
            }
            if (isset($invoice['id'])) {
                if (isset($seenInvoiceIds[(string) $invoice['id']])) {
                    $reject('duplicate_invoice');
                    continue;
                }
                $seenInvoiceIds[(string) $invoice['id']] = true;
            }
            $process($invoice);
        }
    }
    if (!$done() && !$triedBookingsRoute
        && $diagnosis['invoicesSeen'] === 0
        && $calls < GIPFEL_DERIVE_MAX_CALLS) {
        $bookingsRoute();
    }

    $ttl = $done()
        ? GIPFEL_DERIVE_CACHE_TTL
        : ($diagnosis['upstreamErrors'] > 0
            ? GIPFEL_DERIVE_CACHE_TTL_ERROR
            : GIPFEL_DERIVE_CACHE_TTL_EMPTY);
    $payload = json_encode($derived + [
        'derivation' => $diagnosis,
        'expiresAt' => $now + $ttl,
    ]);
    if ($payload !== false) {
        // Atomic-ish replace; failure to cache is not an error. Holds
        // only the two numbers + diagnosis counts, no secrets/guest data.
        $tmp = $cachePath . '.tmp';
        if (@file_put_contents($tmp, $payload, LOCK_EX) !== false) {
            @rename($tmp, $cachePath);
        }
    }
    return $derived + ['derivation' => $diagnosis];
}

// Full read-only price breakdown for a stay, like the MyTourist widget:
// logies + required products + tourist tax = total, deposit, remainder.
// Three MyTourist calls per quote (availability, price-rates, products);
// their rate limit is 10 requests / 10 seconds, so caching products and
// price-rates (they change rarely) is the obvious later optimisation —
// deliberately not built yet, correctness first. Tourist-tax rate and
// deposit percent come from config when set (override), else from the
// cached invoice derivation; touristTaxSource/depositSource in the
// response say which ("config" | "invoice" | null).
function gipfel_quote(array $config, string $arrival, string $departure, int $persons, string $lang = 'nl'): array
{
    $nights = (int) (new DateTimeImmutable($arrival))
        ->diff(new DateTimeImmutable($departure))->days;
    $base = [
        'available' => false,
        'reasons' => [],
        'roomtypeId' => null,
        'rateId' => null,
        'nights' => $nights,
        'persons' => $persons,
        'lines' => [],
        'total' => null,
        'deposit' => null,
        'depositPercent' => null,
        'remainder' => null,
        'priceComplete' => false,
        'missing' => [],
        'touristTaxSource' => null,
        'depositSource' => null,
        'derivation' => null,
    ];

    $availability = gipfel_availability($config, $arrival, $departure, $lang);
    $base['roomtypeId'] = $availability['roomtypeId'] ?? null;
    $base['rateId'] = $availability['rateId'] ?? null;
    if (empty($availability['available'])
        || !is_numeric($availability['logiesTotal'] ?? null)) {
        $base['reasons'] = !empty($availability['reasons'])
            ? $availability['reasons'] : ['unavailable'];
        return $base;
    }

    // Which products are required on this rate? price-rates carries
    // products.{included,optional,required}; only required is added.
    $rates = gipfel_mt_list(gipfel_mt(
        $config,
        'GET',
        '/price-rates?roomtype_id=' . urlencode((string) $base['roomtypeId'])
    ));
    $requiredIds = null;
    foreach ($rates as $rate) {
        if ((string) ($rate['id'] ?? '') === (string) $base['rateId']) {
            $requiredIds = [];
            foreach (($rate['products']['required'] ?? []) as $entry) {
                // Entries are product ids; tolerate {id: ...} objects too.
                $requiredIds[] = is_array($entry) ? ($entry['id'] ?? null) : $entry;
            }
            break;
        }
    }

    $missing = [];
    $requiredProducts = [];
    if ($requiredIds === null) {
        // Rate not found in price-rates: required extras are unknown, so
        // the total would understate. Say so instead of guessing.
        $missing[] = 'required_products';
    } elseif ($requiredIds !== []) {
        $byId = [];
        foreach (gipfel_mt_list(gipfel_mt($config, 'GET', '/products')) as $product) {
            if (isset($product['id'])) {
                $byId[(string) $product['id']] = $product;
            }
        }
        foreach ($requiredIds as $id) {
            if ($id !== null && isset($byId[(string) $id])) {
                $requiredProducts[] = $byId[(string) $id];
            } else {
                $missing[] = 'product:' . $id;
            }
        }
    }

    // Config wins when explicitly (and validly) set; otherwise derive
    // both values from the most recent suitable invoice. Derivation is
    // cached and never throws — worst case both stay null and the quote
    // reports priceComplete=false, exactly as before.
    $taxRate = $config['TOURIST_TAX_PER_PERSON_PER_NIGHT'] ?? null;
    $taxSource = (is_numeric($taxRate) && (float) $taxRate > 0)
        ? 'config' : null;
    $depositPercent = $config['DEPOSIT_PERCENT'] ?? null;
    $depositSource = (is_numeric($depositPercent)
        && (float) $depositPercent >= 0 && (float) $depositPercent <= 100)
        ? 'config' : null;
    $derivation = null;
    if ($taxSource === null || $depositSource === null) {
        $derived = gipfel_invoice_derived_values($config);
        $derivation = $derived['derivation'] ?? null;
        if ($taxSource === null && $derived['touristTaxRate'] !== null) {
            $taxRate = $derived['touristTaxRate'];
            $taxSource = 'invoice';
        }
        if ($depositSource === null && $derived['depositPercent'] !== null) {
            $depositPercent = $derived['depositPercent'];
            $depositSource = 'invoice';
        }
    }

    $calc = gipfel_quote_calculate(
        (float) $availability['logiesTotal'],
        $requiredProducts,
        $nights,
        $persons,
        $taxRate,
        $depositPercent,
        $lang
    );
    $calc['missing'] = array_merge($missing, $calc['missing']);
    $calc['priceComplete'] = $calc['missing'] === [];
    $calc['touristTaxSource'] = $taxSource;
    $calc['depositSource'] = $depositSource;
    // Safe diagnosis (counts only) so a missing value is explainable
    // live; null when both values came from config.
    $calc['derivation'] = $derivation;

    return array_merge($base, ['available' => true], $calc);
}


// MyTourist create-booking expects expected_arrival_time as "15.00"
// (per quarter hour, 10.00-23.45 or 23.59), while the website form
// sends "15:00". Convert and validate; null when absent/invalid.
function gipfel_expected_arrival_time_mt($value): ?string
{
    if (!is_string($value) || $value === '') {
        return null;
    }
    if (!preg_match('/^([01]\d|2[0-3])[:.]([0-5]\d)$/', $value, $m)) {
        return null;
    }
    $minutes = (int) $m[1] * 60 + (int) $m[2];
    if ($value === '23:59' || $value === '23.59') {
        return '23.59';
    }
    if ($minutes < 600 || $minutes > 1425 || $minutes % 15 !== 0) {
        return null;
    }
    return $m[1] . '.' . $m[2];
}

// Only ever hand the guest a MyTourist URL: https on mytourist.cloud
// (or a subdomain). Anything else is dropped, never redirected to.
function gipfel_safe_mybooking_url($value): ?string
{
    if (!is_string($value) || $value === '') {
        return null;
    }
    $parts = parse_url($value);
    if (($parts['scheme'] ?? '') !== 'https') {
        return null;
    }
    $host = strtolower($parts['host'] ?? '');
    if ($host !== 'mytourist.cloud' && !str_ends_with($host, '.mytourist.cloud')) {
        return null;
    }
    return $value;
}

// Forward guest birthdates via POST /bookings/{id}/guests/{guest_id}
// (birthday format YYYYMMDD per MyTourist docs). Best effort: a failure
// here must not fail the booking/payment, so problems are returned as
// warning codes only — never guest data.
function gipfel_forward_birthdates(array $config, $bookingId, $birthdates): array
{
    if (!is_array($birthdates) || $birthdates === []) {
        return [];
    }
    try {
        $guests = gipfel_mt($config, 'GET', '/bookings/' . $bookingId . '/guests');
    } catch (Throwable $e) {
        return ['birthdates_not_forwarded'];
    }
    $list = gipfel_mt_list($guests);
    $warnings = [];
    foreach (array_values($birthdates) as $i => $birthdate) {
        if (!is_string($birthdate) || !gipfel_valid_date($birthdate)) {
            $warnings[] = 'birthdate_invalid';
            continue;
        }
        $guestId = $list[$i]['guest_id'] ?? $list[$i]['id'] ?? null;
        if ($guestId === null) {
            $warnings[] = 'birthdates_not_forwarded';
            break;
        }
        try {
            gipfel_mt($config, 'POST',
                '/bookings/' . $bookingId . '/guests/' . $guestId,
                ['birthday' => str_replace('-', '', $birthdate)]);
        } catch (Throwable $e) {
            $warnings[] = 'birthdates_not_forwarded';
        }
    }
    return array_values(array_unique($warnings));
}

function gipfel_validate_booking($b): array
{
    $errors = [];
    if (!is_array($b)) {
        return ['body'];
    }
    if (!gipfel_valid_date($b['arrival'] ?? '')) {
        $errors[] = 'arrival';
    }
    if (!gipfel_valid_date($b['departure'] ?? '')
        || ($b['departure'] ?? '') <= ($b['arrival'] ?? '')) {
        $errors[] = 'departure';
    }
    $guests = $b['guests'] ?? null;
    if (!is_int($guests) || $guests < 1 || $guests > 10) {
        $errors[] = 'guests';
    }
    $g = is_array($b['guest'] ?? null) ? $b['guest'] : [];
    if (empty($g['firstName']) || !is_string($g['firstName'])) {
        $errors[] = 'guest.firstName';
    }
    if (empty($g['lastName']) || !is_string($g['lastName'])) {
        $errors[] = 'guest.lastName';
    }
    if (empty($g['email']) || filter_var($g['email'], FILTER_VALIDATE_EMAIL) === false) {
        $errors[] = 'guest.email';
    }
    if (($b['termsAccepted'] ?? null) !== true) {
        $errors[] = 'termsAccepted';
    }
    if (!empty($b['expectedArrivalTime'])
        && gipfel_expected_arrival_time_mt($b['expectedArrivalTime']) === null) {
        $errors[] = 'expectedArrivalTime';
    }
    if (isset($b['guestsBirthdates'])) {
        if (!is_array($b['guestsBirthdates'])
            || count($b['guestsBirthdates']) > 10
            || array_filter($b['guestsBirthdates'],
                fn ($d) => !is_string($d) || !gipfel_valid_date($d)) !== []) {
            $errors[] = 'guestsBirthdates';
        }
    }
    return $errors;
}
