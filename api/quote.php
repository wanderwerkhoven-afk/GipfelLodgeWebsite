<?php
require __DIR__ . '/_lib.php';

gipfel_endpoint(function (array $config): void {
    $arrival = $_GET['arrival'] ?? '';
    $departure = $_GET['departure'] ?? '';
    if (!gipfel_valid_date($arrival) || !gipfel_valid_date($departure)
        || $departure <= $arrival) {
        gipfel_json(['error' => 'valid arrival/departure required'], 400);
    }
    $persons = 2;
    if (isset($_GET['persons'])) {
        $persons = filter_var($_GET['persons'], FILTER_VALIDATE_INT);
        if ($persons === false || $persons < 1 || $persons > 10) {
            gipfel_json(['error' => 'persons must be 1-10'], 400);
        }
    }
    gipfel_json(gipfel_quote($config, $arrival, $departure, $persons, gipfel_lang()));
});
