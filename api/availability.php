<?php
require __DIR__ . '/_lib.php';

gipfel_endpoint(function (array $config): void {
    $arrival = $_GET['arrival'] ?? '';
    $departure = $_GET['departure'] ?? '';
    if (!gipfel_valid_date($arrival) || !gipfel_valid_date($departure)
        || $departure <= $arrival) {
        gipfel_json(['error' => 'valid arrival/departure required'], 400);
    }
    gipfel_json(gipfel_availability($config, $arrival, $departure, gipfel_lang()));
});
