<?php
// VOORBEELD — dit bestand bevat GEEN echte sleutels.
//
// Zo gebruik je het:
// 1. Kopieer dit bestand in SiteGround Site Tools > File Manager naar
//    ~/www/<jouwdomein>/gipfel-config.php
//    Dat is EEN niveau BOVEN public_html, dus niet bereikbaar via het web.
//    Noem het daar gipfel-config.php (zonder .example).
// 2. Vul hieronder je eigen waarden in. Alleen jij doet dit; deel de
//    sleutels nooit via chat, e-mail of GitHub.
// 3. Zet de bestandsrechten op 600 (alleen jij kunt lezen/schrijven).
// 4. Commit de echte gipfel-config.php NOOIT. Hij staat in .gitignore,
//    maar controleer het toch altijd voor je pusht.

return [
    // MyTourist API-token van je bedrijfsprofiel (Connections -> API).
    // Test eerst met het token van een dummy-bedrijfsprofiel.
    'MYTOURIST_TOKEN' => 'PLAK_HIER_ZELF_JE_MYTOURIST_TOKEN',

    // Mollie API-key van het Gipfel Lodge-websiteprofiel.
    // Test eerst met de test-key (test_...), live pas na een geslaagde test.
    'MOLLIE_API_KEY' => 'PLAK_HIER_ZELF_JE_MOLLIE_KEY',

    // Waar de gast na betalen terugkomt (zonder trailing slash).
    'SITE_URL' => 'https://gipfellodge.nl',

    // Welke origins de backend mogen aanroepen (CORS). Komma-gescheiden.
    'SITE_ORIGIN' => 'https://gipfellodge.nl,https://www.gipfellodge.nl',

    // Optioneel: alleen nodig als er meerdere roomtypes zijn.
    // Leeg laten = de backend pakt het enige roomtype.
    'ROOMTYPE_ID' => '',

    // Voor de volledige prijsopbouw (api/quote.php). Deze twee waarden
    // staan NIET als instelling in de MyTourist API. De backend leidt ze
    // daarom automatisch af uit je meest recente geschikte factuur
    // (toeristenbelasting / personen / nachten en aanbetaling / totaal,
    // alleen als dat schoon uitkomt; resultaat wordt 6 uur gecachet in
    // gipfel-quote-cache.json naast dit bestand). Normaal hoef je hier
    // dus niets in te vullen: laat ze op null staan.
    //
    // Vul je een waarde wél in, dan wint die altijd van de afleiding
    // (override). Doe dat alleen als de afleiding bij jou niet schoon
    // uitkomt (bijv. vrijstelling/maximum op toeristenbelasting of een
    // vast aanbetalingsbedrag) en houd de waarde dan gelijk aan je
    // MyTourist-instellingen. Lukt afleiden niet én staat hier null, dan
    // verzint de backend niets: de quote meldt priceComplete=false en
    // noemt wat er ontbreekt (missing).

    // Toeristenbelasting in euro per persoon per nacht,
    // bijv. 2.50. Null = automatisch afleiden uit de laatste factuur.
    'TOURIST_TAX_PER_PERSON_PER_NIGHT' => null,

    // Aanbetalingspercentage van het totaal, bijv. 30 voor 30%.
    // Alleen voor de weergave in de quote; het bedrag dat echt wordt
    // afgerekend komt uit de MyTourist-factuur zelf.
    // Null = automatisch afleiden uit de laatste factuur.
    'DEPOSIT_PERCENT' => null,
];
