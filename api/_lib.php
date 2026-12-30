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
//   POST api/bookings.php        -> debtor + optional booking, invoice,
//                                   Mollie payment for the deposit
//   POST api/mollie-webhook.php  -> registers payment, confirms booking
//   GET  api/health.php
//
// NOTE: MyTourist /availability total_price is LOGIES ONLY (no extras or
// tourist tax). The real total incl. fixed products + tourist tax is on the
// invoice MyTourist creates with the booking, incl. financial.deposit_amount.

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
