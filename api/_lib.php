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
// derivation when set. The amount actually charged still comes from the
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
function gipfel_calendar(array $config, string $month): array
{
    $body = ['date' => $month . '-01', 'language' => 'nl'];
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
function gipfel_availability(array $config, string $arrival, string $departure): array
{
    $query = ['arrival' => $arrival, 'departure' => $departure, 'language' => 'nl'];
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
        'priceNote' => 'Logiesprijs, exclusief vaste kosten en toeristenbelasting. '
            . 'Het echte totaal staat op de factuur in stap 3, vóór het betalen.',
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
function gipfel_product_label(array $product): string
{
    $nl = $product['translations']['nl'] ?? null;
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
    $depositPercent
): array {
    $lines = [[
        'label' => 'Verblijf',
        'amount' => round($logies, 2),
        'detail' => null,
        'kind' => 'logies',
        'productId' => null,
    ]];
    $missing = [];

    if (is_numeric($touristTaxRate) && (float) $touristTaxRate > 0) {
        $rate = (float) $touristTaxRate;
        $lines[] = [
            'label' => 'Toeristenbelasting',
            'amount' => round($rate * $persons * $nights, 2),
            'detail' => gipfel_eur($rate) . ' × ' . $persons
                . ($persons === 1 ? ' persoon' : ' personen') . ' × ' . $nights
                . ($nights === 1 ? ' nacht' : ' nachten'),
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
            $factors[] = $persons . ($persons === 1 ? ' persoon' : ' personen');
        }
        if (in_array('night', $methods, true)) {
            $amount *= $nights;
            $factors[] = $nights . ($nights === 1 ? ' nacht' : ' nachten');
        }
        if ($factors !== []) {
            $detail = gipfel_eur($price) . ' × ' . implode(' × ', $factors);
        }
        $lines[] = [
            'label' => gipfel_product_label($product),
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
// nothing clean was found) in a JSON file next to the config, outside
// public_html; it holds only the two derived numbers and an expiry, no
// secrets and no guest/invoice data.

const GIPFEL_DERIVE_CACHE_TTL = 21600;       // 6 hours, clean derivation
const GIPFEL_DERIVE_CACHE_TTL_EMPTY = 1800;  // 30 minutes, nothing clean
const GIPFEL_DERIVE_MAX_WINDOWS = 4;         // 4 × 36 days back
const GIPFEL_DERIVE_MAX_BOOKINGS = 5;        // booking fetches per refresh

// Clean tourist-tax rate in euros p.p.p.n., or null. Clean = the invoice
// amount is an exact whole-cent rate × persons × nights (e.g. €525 /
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
    if ($rateCents < 1 || $rateCents > 5000) { // €0.01–€50 sanity bound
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

// Derives ['touristTaxRate' => ?float, 'depositPercent' => int|float|null]
// from the most recent suitable invoices, newest first. Tax and deposit
// are taken from the first invoice each that yields a clean value, so one
// capped invoice does not block the other value. $fetch is injectable for
// tests: fn(string $path): array, GET-only. Never throws: any upstream
// failure returns whatever was derived so far (possibly both null), and
// the caller falls back to config / priceComplete=false.
function gipfel_invoice_derived_values(
    array $config,
    ?callable $fetch = null,
    ?string $cachePath = null,
    ?int $now = null
): array {
    $empty = ['touristTaxRate' => null, 'depositPercent' => null];
    $now = $now ?? time();
    $cachePath = $cachePath ?? gipfel_derive_cache_path($config);

    $cached = @file_get_contents($cachePath);
    if (is_string($cached)) {
        $data = json_decode($cached, true);
        if (is_array($data) && ($data['expiresAt'] ?? 0) > $now
            && array_key_exists('touristTaxRate', $data)
            && array_key_exists('depositPercent', $data)) {
            return [
                'touristTaxRate' => $data['touristTaxRate'],
                'depositPercent' => $data['depositPercent'],
            ];
        }
    }

    $fetch = $fetch ?? fn (string $path): array => gipfel_mt($config, 'GET', $path);
    $derived = $empty;
    $bookingsFetched = 0;
    $until = (new DateTimeImmutable('@' . $now))->setTimezone(
        new DateTimeZone('Europe/Amsterdam')
    );

    for ($window = 0; $window < GIPFEL_DERIVE_MAX_WINDOWS; $window++) {
        if ($derived['touristTaxRate'] !== null
            && $derived['depositPercent'] !== null) {
            break;
        }
        if ($bookingsFetched >= GIPFEL_DERIVE_MAX_BOOKINGS) {
            break;
        }
        $from = $until->modify('-35 days');
        try {
            $invoices = gipfel_mt_list($fetch(
                '/invoices?from=' . $from->format('Y-m-d')
                . '&until=' . $until->format('Y-m-d')
            ));
        } catch (Throwable $e) {
            break; // upstream trouble: fall back, never break the quote
        }
        $until = $from->modify('-1 day');

        // Newest first: invoiced_at (YYYYMMDD), then id as tiebreak.
        usort($invoices, function ($a, $b) {
            return [(string) ($b['invoiced_at'] ?? ''), (string) ($b['id'] ?? '')]
                <=> [(string) ($a['invoiced_at'] ?? ''), (string) ($a['id'] ?? '')];
        });

        foreach ($invoices as $invoice) {
            if ($derived['touristTaxRate'] !== null
                && $derived['depositPercent'] !== null) {
                break;
            }
            if ($bookingsFetched >= GIPFEL_DERIVE_MAX_BOOKINGS) {
                break;
            }
            if (!is_array($invoice)
                || empty($invoice['reservation'])
                || ($invoice['type'] ?? '') === 'creditinvoice'
                || ($invoice['financial_state'] ?? '') === 'credited') {
                continue;
            }
            $bookingsFetched++;
            try {
                $booking = $fetch(
                    '/bookings/' . urlencode((string) $invoice['reservation'])
                );
            } catch (Throwable $e) {
                continue;
            }
            if (!is_array($booking)
                || ($booking['state'] ?? '') === 'cancelled'
                || (($booking['type'] ?? 'stay') !== 'stay')
                || !gipfel_valid_date((string) ($booking['arrival'] ?? ''))
                || !gipfel_valid_date((string) ($booking['departure'] ?? ''))
                || $booking['departure'] <= $booking['arrival']) {
                continue;
            }
            if (!empty($config['ROOMTYPE_ID'])
                && isset($booking['roomtype']['id'])
                && (string) $booking['roomtype']['id']
                    !== (string) $config['ROOMTYPE_ID']) {
                continue;
            }
            $nights = (int) (new DateTimeImmutable($booking['arrival']))
                ->diff(new DateTimeImmutable($booking['departure']))->days;
            $persons = (int) ($booking['number_of_guests']
                ?? (is_array($booking['guests'] ?? null)
                    ? count($booking['guests']) : 0));

            if ($derived['touristTaxRate'] === null) {
                $tax = is_array($invoice['tourist_tax'] ?? null)
                    ? $invoice['tourist_tax'] : [];
                // outdated = tax not recalculated for this booking;
                // based_on_guests != guests = exemption/cap in play, so
                // a flat per-person rate cannot be proven from it.
                $basedOn = $tax['based_on_guests'] ?? null;
                if (empty($tax['outdated'])
                    && ($basedOn === null || (int) $basedOn === $persons)) {
                    $derived['touristTaxRate'] = gipfel_derive_tax_rate(
                        $tax['amount'] ?? null,
                        $persons,
                        $nights
                    );
                }
            }
            if ($derived['depositPercent'] === null) {
                $financial = is_array($invoice['financial'] ?? null)
                    ? $invoice['financial'] : [];
                $derived['depositPercent'] = gipfel_derive_deposit_percent(
                    $financial['deposit_amount'] ?? null,
                    $financial['total_amount_incl_vat'] ?? null
                );
            }
        }
    }

    $ttl = ($derived['touristTaxRate'] !== null
        && $derived['depositPercent'] !== null)
        ? GIPFEL_DERIVE_CACHE_TTL : GIPFEL_DERIVE_CACHE_TTL_EMPTY;
    $payload = json_encode($derived + ['expiresAt' => $now + $ttl]);
    if ($payload !== false) {
        // Atomic-ish replace; failure to cache is not an error.
        $tmp = $cachePath . '.tmp';
        if (@file_put_contents($tmp, $payload, LOCK_EX) !== false) {
            @rename($tmp, $cachePath);
        }
    }
    return $derived;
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
function gipfel_quote(array $config, string $arrival, string $departure, int $persons): array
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
    ];

    $availability = gipfel_availability($config, $arrival, $departure);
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
    if ($taxSource === null || $depositSource === null) {
        $derived = gipfel_invoice_derived_values($config);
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
        $depositPercent
    );
    $calc['missing'] = array_merge($missing, $calc['missing']);
    $calc['priceComplete'] = $calc['missing'] === [];
    $calc['touristTaxSource'] = $taxSource;
    $calc['depositSource'] = $depositSource;

    return array_merge($base, ['available' => true], $calc);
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
        && !preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', (string) $b['expectedArrivalTime'])) {
        $errors[] = 'expectedArrivalTime';
    }
    return $errors;
}
