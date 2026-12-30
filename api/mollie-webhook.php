<?php
require __DIR__ . '/_lib.php';

// Mollie sends only the payment id; we fetch the payment from Mollie (never
// trust the POST body) and, if paid, register it on the MyTourist invoice
// and confirm the booking. Idempotent: a duplicate webhook does not book
// the payment twice, because we check the invoice for this payment id first.
gipfel_endpoint(function (array $config): void {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        gipfel_json(['error' => 'method_not_allowed'], 405);
    }
    $id = $_POST['id'] ?? '';
    if (!is_string($id) || $id === '' || !preg_match('/^[A-Za-z0-9_]+$/', $id)) {
        gipfel_json(['error' => 'no id'], 400);
    }
    $payment = gipfel_mollie($config, 'GET', '/payments/' . $id);
    if (($payment['status'] ?? '') !== 'paid') {
        gipfel_json(['ok' => true, 'status' => $payment['status'] ?? 'unknown']);
    }

    $bookingId = $payment['metadata']['bookingId'] ?? null;
    $invoiceId = $payment['metadata']['invoiceId'] ?? null;
    if ($bookingId === null || $invoiceId === null) {
        // Not one of ours; acknowledge so Mollie stops retrying.
        gipfel_json(['ok' => true, 'ignored' => true]);
    }
    $amount = (float) ($payment['amount']['value'] ?? 0);

    $invoice = gipfel_mt($config, 'GET', '/invoices/' . $invoiceId);
    $already = false;
    foreach (($invoice['payments'] ?? []) as $existing) {
        if (str_contains((string) ($existing['description'] ?? ''), $id)) {
            $already = true;
            break;
        }
    }
    if (!$already) {
        gipfel_mt($config, 'POST', '/invoices/' . $invoiceId . '/payments', [
            'payment_type' => 'provider',
            'amount' => $amount,
            'description' => 'Mollie ' . $id . ' (' . ($payment['method'] ?? 'online') . ')',
        ]);
    }
    gipfel_mt($config, 'POST', '/bookings/' . $bookingId, ['state' => 'confirmed']);
    gipfel_json(['ok' => true]);
});
