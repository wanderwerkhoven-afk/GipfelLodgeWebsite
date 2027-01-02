<?php
declare(strict_types=1);

/*
 * Gipfel Lodge — aanvraagformulier backend
 *
 * Vervangt de mailto-route: de gast verstuurt het formulier op de site en
 * de aanvraag komt direct binnen op info@gipfellodge.at, ook als de gast
 * geen e-mailprogramma heeft ingesteld (mobiel).
 *
 * Geen sleutels, geen config, geen database. Draait op SiteGround PHP.
 * Op GitHub Pages bestaat dit bestand niet; aanvraag.js valt daar
 * automatisch terug op mailto.
 *
 * Beveiliging:
 * - ontvanger staat vast in dit bestand, nooit uit de aanvraag
 * - alle velden gevalideerd en begrensd, geen header-injectie mogelijk
 * - honeypot-veld + minimale invultijd tegen bots
 * - max. 5 aanvragen per uur per IP (hash, geen IP-opslag)
 * - automatische bevestigingsmail naar de gast (NL/DE/EN) met de
 *   aanvraaggegevens; vast sjabloon + honeypot + rate limit beperken
 *   misbruik als spam-relay; Reply-To bij de aanvraag is de gast
 */

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

const RECIPIENT = 'info@gipfellodge.at';
const FROM = 'info@gipfellodge.at';
const MAX_PER_HOUR = 5;

function fail(int $code, string $error): void
{
    http_response_code($code);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    fail(405, 'method');
}

$raw = file_get_contents('php://input');
$data = json_decode($raw ?: '', true);
if (!is_array($data)) {
    fail(400, 'json');
}

// Honeypot: onzichtbaar veld dat alleen bots invullen.
if (!empty($data['website'])) {
    // Doe alsof het gelukt is, verstuur niets.
    echo json_encode(['ok' => true]);
    exit;
}

// Minimale invultijd: formulier dat in <3 seconden wordt verstuurd is een bot.
$started = (int)($data['started'] ?? 0);
if ($started > 0 && (time() - $started) < 3) {
    echo json_encode(['ok' => true]);
    exit;
}

// Rate limit per IP-hash.
$ipHash = hash('sha256', (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown'));
$rateFile = sys_get_temp_dir() . '/gipfel-aanvraag-' . $ipHash . '.json';
$now = time();
$hits = [];
if (is_readable($rateFile)) {
    $decoded = json_decode((string)file_get_contents($rateFile), true);
    if (is_array($decoded)) {
        $hits = array_values(array_filter($decoded, static fn($t) => is_int($t) && $t > $now - 3600));
    }
}
if (count($hits) >= MAX_PER_HOUR) {
    fail(429, 'rate');
}

$clean = static function ($value, int $max): string {
    $value = is_string($value) ? trim($value) : '';
    $value = str_replace(["\r", "\n"], ' ', $value);
    return mb_substr($value, 0, $max);
};

$arrival = $clean($data['arrival'] ?? '', 10);
$departure = $clean($data['departure'] ?? '', 10);
$persons = (int)($data['persons'] ?? 0);
$flexible = !empty($data['flexible']);
$name = $clean($data['name'] ?? '', 120);
$email = $clean($data['email'] ?? '', 254);
$phone = $clean($data['phone'] ?? '', 40);
$callback = $clean($data['callback'] ?? '', 120);
$message = is_string($data['message'] ?? null) ? mb_substr(trim($data['message']), 0, 4000) : '';
$lang = in_array(($data['lang'] ?? ''), ['nl', 'de', 'en'], true) ? $data['lang'] : 'nl';

$validDate = static function (string $value): bool {
    $dt = DateTimeImmutable::createFromFormat('Y-m-d', $value);
    return $dt !== false && $dt->format('Y-m-d') === $value;
};

if (!$validDate($arrival) || !$validDate($departure) || $departure <= $arrival) {
    fail(422, 'dates');
}
if ($arrival < date('Y-m-d')) {
    fail(422, 'dates');
}
if ($persons < 1 || $persons > 10) {
    fail(422, 'persons');
}
if (mb_strlen($name) < 2) {
    fail(422, 'name');
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    fail(422, 'email');
}

$nights = (int)(new DateTimeImmutable($arrival))->diff(new DateTimeImmutable($departure))->days;
$fmt = static fn(string $d): string => (new DateTimeImmutable($d))->format('d-m-Y');

$subject = 'Aanvraag Gipfel Lodge ' . $fmt($arrival) . ' t/m ' . $fmt($departure)
    . ' (' . $nights . ' nachten, ' . $persons . ' pers.)';

$lines = [
    'Nieuwe aanvraag via gipfellodge.at (' . strtoupper($lang) . ')',
    '',
    'Aankomst: ' . $fmt($arrival),
    'Vertrek: ' . $fmt($departure) . ' (' . $nights . ' nachten)',
    'Flexibel: ' . ($flexible ? 'ja' : 'nee'),
    'Personen: ' . $persons,
    '',
    'Naam: ' . $name,
    'E-mail: ' . $email,
];
if ($phone !== '') {
    $lines[] = 'Telefoon: ' . $phone;
}
if ($callback !== '') {
    $lines[] = 'Terugbelmoment: ' . $callback;
}
if ($message !== '') {
    $lines[] = '';
    $lines[] = 'Wensen:';
    $lines[] = $message;
}

$headers = [
    'From: Gipfel Lodge <' . FROM . '>',
    'Reply-To: ' . $email,
    'Content-Type: text/plain; charset=utf-8',
    'X-Mailer: Gipfel Lodge aanvraagformulier',
];

$sent = mail(RECIPIENT, $subject, implode("\n", $lines), implode("\r\n", $headers));
if (!$sent) {
    fail(502, 'mail');
}

// Automatische bevestiging naar de gast, in de taal van het formulier.
$confirm = [
    'nl' => [
        'subject' => 'Uw aanvraag bij Gipfel Lodge is ontvangen',
        'hello' => 'Beste ' . $name . ',',
        'intro' => 'Bedankt voor uw aanvraag bij Gipfel Lodge. Wij hebben uw aanvraag ontvangen en reageren zo snel mogelijk.',
        'arrival' => 'Aankomst: ' . $fmt($arrival),
        'departure' => 'Vertrek: ' . $fmt($departure) . ' (' . $nights . ($nights === 1 ? ' nacht' : ' nachten') . ')',
        'flexible' => 'Flexibel: ' . ($flexible ? 'ja' : 'nee'),
        'persons' => 'Personen: ' . $persons,
        'wishes' => 'Uw wensen:',
        'closing' => 'Met vriendelijke groet,',
    ],
    'de' => [
        'subject' => 'Ihre Anfrage bei Gipfel Lodge ist eingegangen',
        'hello' => 'Guten Tag ' . $name . ',',
        'intro' => 'Vielen Dank für Ihre Anfrage bei Gipfel Lodge. Wir haben Ihre Anfrage erhalten und antworten so schnell wie möglich.',
        'arrival' => 'Anreise: ' . $fmt($arrival),
        'departure' => 'Abreise: ' . $fmt($departure) . ' (' . $nights . ($nights === 1 ? ' Nacht' : ' Nächte') . ')',
        'flexible' => 'Flexibel: ' . ($flexible ? 'ja' : 'nein'),
        'persons' => 'Personen: ' . $persons,
        'wishes' => 'Ihre Wünsche:',
        'closing' => 'Mit freundlichen Grüßen,',
    ],
    'en' => [
        'subject' => 'Your enquiry at Gipfel Lodge has been received',
        'hello' => 'Dear ' . $name . ',',
        'intro' => 'Thank you for your enquiry at Gipfel Lodge. We have received your enquiry and will reply as soon as possible.',
        'arrival' => 'Arrival: ' . $fmt($arrival),
        'departure' => 'Departure: ' . $fmt($departure) . ' (' . $nights . ($nights === 1 ? ' night' : ' nights') . ')',
        'flexible' => 'Flexible: ' . ($flexible ? 'yes' : 'no'),
        'persons' => 'Guests: ' . $persons,
        'wishes' => 'Your wishes:',
        'closing' => 'Kind regards,',
    ],
][$lang];

$confirmLines = [
    $confirm['hello'],
    '',
    $confirm['intro'],
    '',
    $confirm['arrival'],
    $confirm['departure'],
    $confirm['flexible'],
    $confirm['persons'],
];
if ($message !== '') {
    $confirmLines[] = '';
    $confirmLines[] = $confirm['wishes'];
    $confirmLines[] = $message;
}
$confirmLines[] = '';
$confirmLines[] = $confirm['closing'];
$confirmLines[] = 'Gipfel Lodge';
$confirmLines[] = 'Niedernfritzerstraße 24d, 5531 Eben im Pongau';
$confirmLines[] = FROM . ' · +31 6 2464 2393';

$confirmHeaders = [
    'From: Gipfel Lodge <' . FROM . '>',
    'Reply-To: ' . FROM,
    'Content-Type: text/plain; charset=utf-8',
    'X-Mailer: Gipfel Lodge aanvraagformulier',
];

// Bevestiging is extra: als deze mail faalt is de aanvraag zelf al binnen.
$confirmed = mail($email, $confirm['subject'], implode("\n", $confirmLines), implode("\r\n", $confirmHeaders));

$hits[] = $now;
@file_put_contents($rateFile, json_encode($hits), LOCK_EX);

echo json_encode(['ok' => true, 'confirmation' => $confirmed]);
