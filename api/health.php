<?php
require __DIR__ . '/_lib.php';

// Reports only whether the backend is configured; never any config values.
try {
    gipfel_config();
    gipfel_json(['ok' => true, 'configLoaded' => true]);
} catch (Throwable $e) {
    gipfel_json(['ok' => false, 'configLoaded' => false], 503);
}
