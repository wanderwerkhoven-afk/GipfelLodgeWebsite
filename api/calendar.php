<?php
require __DIR__ . '/_lib.php';

gipfel_endpoint(function (array $config): void {
    $month = $_GET['month'] ?? '';
    if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month)) {
        gipfel_json(['error' => 'month=YYYY-MM required'], 400);
    }
    $result = gipfel_calendar($config, $month, gipfel_lang());
    $status = $result['_status'] ?? 200;
    unset($result['_status']);
    gipfel_json($result, $status);
});
