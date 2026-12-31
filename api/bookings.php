<?php
require __DIR__ . '/_lib.php';

gipfel_endpoint(function (array $config): void {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        gipfel_json(['error' => 'method_not_allowed'], 405);
    }
    $b = json_decode(file_get_contents('php://input') ?: '', true);
    $errors = gipfel_validate_booking($b);
    if ($errors !== []) {
        gipfel_json(['error' => 'validation', 'fields' => $errors], 400);
    }

    // Re-check availability server-side; never trust the browser's price.
    $check = gipfel_availability($config, $b['arrival'], $b['departure'], gipfel_lang($b['language'] ?? null));
    if (empty($check['available'])) {
        gipfel_json(['error' => 'not_available', 'reasons' => $check['reasons'] ?? []], 409);
    }

    $lang = gipfel_lang($b['language'] ?? null);
    $g = $b['guest'];
    $debtor = gipfel_mt($config, 'POST', '/debtors', array_filter([
        'first_name' => $g['firstName'],
        'last_name' => $g['lastName'],
        'email' => $g['email'],
        'phone' => $g['phone'] ?? null,
        'address' => $g['address'] ?? null,
        'zipcode' => $g['zipcode'] ?? null,
        'city' => $g['city'] ?? null,
        'country' => $g['country'] ?? null,
    ], fn ($v) => $v !== null && $v !== ''));

    // state=optional until the deposit is paid, so an abandoned checkout does
    // not look like a confirmed booking. channel=mytourist (not "api") keeps
    // the booking editable in the MyTourist interface.
    $booking = gipfel_mt($config, 'POST', '/bookings', array_filter([
        'channel' => 'mytourist',
        'state' => 'optional',
        'arrival' => $b['arrival'],
        'departure' => $b['departure'],
        'roomtype_id' => (string) $check['roomtypeId'],
        'rate_id' => (string) $check['rateId'],
        'debtor_id' => (string) $debtor['id'],
        'number_of_guests' => $b['guests'],
        // Docs format is 15.00, form sends 15:00.
        'expected_arrival_time' => gipfel_expected_arrival_time_mt($b['expectedArrivalTime'] ?? null),
        'note' => !empty($b['remark'])
            ? substr('Website: ' . $b['remark'], 0, 500)
            : 'Website boeking',
        'channel_reference' => 'WEB-' . (int) round(microtime(true) * 1000),
    ], fn ($v) => $v !== null && $v !== ''));

    // Birthdates to MyTourist guests (best effort, warnings only).
    $warnings = gipfel_forward_birthdates(
        $config, $booking['id'], $b['guestsBirthdates'] ?? null);

    $invoiceId = $booking['invoice']['id'] ?? null;
    if ($invoiceId === null) {
        throw new RuntimeException('invoice_missing');
    }
    $invoice = gipfel_mt($config, 'GET', '/invoices/' . $invoiceId);
    $total = $invoice['financial']['total_amount_incl_vat'] ?? null;
    // Deposit comes from MyTourist itself; no own percentage calculation that
    // could drift from the settings in MyTourist.
    $deposit = $invoice['financial']['deposit_amount'] ?? null;
    if ($total === null || $deposit === null || (float) $deposit <= 0) {
        throw new RuntimeException('invoice_amounts_missing');
    }
    $total = (float) $total;
    $deposit = (float) $deposit;

    // Webhook URL is derived from this request, so it always points back to
    // this backend on the same domain; nothing to configure in Mollie.
    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $origin = $scheme . '://' . ($_SERVER['HTTP_HOST'] ?? '');
    // Mollie checkout in the guest's language; return to that language's
    // thank-you page. MyTourist booking itself has no documented language
    // field, so GuestID/e-mail language follows the MyTourist profile.
    $mollieLocales = ['nl' => 'nl_NL', 'de' => 'de_DE', 'en' => 'en_US'];
    $descriptions = [
        'nl' => 'Aanbetaling Gipfel Lodge ',
        'de' => 'Anzahlung Gipfel Lodge ',
        'en' => 'Deposit Gipfel Lodge ',
    ];
    $payment = gipfel_mollie($config, 'POST', '/payments', [
        'amount' => ['currency' => 'EUR', 'value' => number_format($deposit, 2, '.', '')],
        'description' => $descriptions[$lang] . $b['arrival'] . ' - ' . $b['departure'],
        'locale' => $mollieLocales[$lang],
        'redirectUrl' => rtrim($config['SITE_URL'], '/') . '/' . $lang . '/bedankt.html?boeking=' . $booking['id'],
        'webhookUrl' => $origin . '/api/mollie-webhook.php',
        'metadata' => [
            'bookingId' => (string) $booking['id'],
            'invoiceId' => (string) $invoiceId,
        ],
    ]);

    gipfel_json([
        'bookingId' => $booking['id'],
        'invoiceId' => $invoiceId,
        'total' => $total,
        'deposit' => $deposit,
        'remainder' => round($total - $deposit, 2),
        'lines' => array_map(fn ($l) => [
            'description' => $l['description'] ?? '',
            'amount' => (float) ($l['price_incl_vat'] ?? 0),
        ], $invoice['product_lines'] ?? []),
        'touristTax' => (float) ($invoice['tourist_tax']['amount'] ?? 0),
        'checkoutUrl' => $payment['_links']['checkout']['href'] ?? null,
        // GuestID personal booking page (validated MyTourist https URL).
        // Frontend keeps it in sessionStorage, never in a query string.
        'guestIdUrl' => gipfel_safe_mybooking_url($booking['mybooking_url'] ?? null),
        'arrival' => $b['arrival'],
        'departure' => $b['departure'],
        'persons' => $b['guests'],
        'warnings' => $warnings,
        'language' => $lang,
    ]);
});
