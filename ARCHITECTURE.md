# ARCHITECTURE — GipfelLodgeWebsite
Version 1.0 | Updated 2026-11-15

## 1. System boundary and verified current state
New repo: `wanderwerkhoven-afk/GipfelLodgeWebsite`, branch `main`.
Reference only: `wanderwerkhoven-afk/Gipfel-Lodge` (do not modify).
Current executable implementation is **three static files**: `index.html`, `assets/css/home.css` and `assets/js/home.js`. HTML markup and externally linked CSS and JavaScript run entirely in the browser. GitHub Pages publishing has **not** been independently verified. No backend, admin, PMS, payment, authentication, database, email delivery or guest-data storage exists in this repo.

## 2. Current dependency graph
```text
Browser
 └─ index.html
     ├─ assets/css/home.css (CSS tokens, layout, responsive rules)
     ├─ DOM: header, hero, lodge, gallery, contact, footer
     ├─ assets/js/home.js (hero navigation, mobile menu, year)
     ├─ Google Fonts (Inter, Cormorant Garamond)
     └─ https://gipfellodge.at/assets/images/... (logo/photos)
```
Interactions are local DOM state changes; no external data is written. The contact link is `mailto:`, not an application form. Remote image hosting creates an availability and privacy dependency on the legacy website.

## 3. Planned modular directory map (NOT YET IMPLEMENTED)
```text
/
  index.html                  # Home entry
  README.md
  ROADMAP.md
  VARIABLES.md
  ARCHITECTURE.md
  assets/
    css/
      tokens.css              # Single source of truth for theme variables
      base.css                # Reset, typography, global layout
      components.css          # Header, nav, buttons, footer
      home.css                # EXISTS: current tokens, base, components and home layout
    js/
      home.js                 # EXISTS: current carousel, mobile menu, footer year
      main.js                 # PLANNED: bootstrap and shared interactions
      carousel.js             # Hero gallery controller
      navigation.js           # Mobile navigation controller
      i18n.js                 # Language switching (when designed)
      booking.js              # PMS widget adapter (after vendor decision)
    images/
      ...                     # Optimized, owned/authorized media
  pages/                      # Additional pages after routing decision
  docs/                       # Optional deeper specifications
```
Avoid introducing a build tool/framework until justified. For GitHub Pages, use relative paths compatible with the repository subpath `/GipfelLodgeWebsite/`. Do not put absolute `/assets/...` paths in preview builds unless a base path is configured.

## 4. Ownership and interfaces
- **Design tokens:** currently defined in `assets/css/home.css`; planned `tokens.css` will own colors, fonts, spacing and breakpoints. Components consume tokens; avoid duplicating values.
- **Navigation:** currently handled in `assets/js/home.js`; planned `navigation.js` will own open/closed state and accessibility attributes. Header markup owns menu links.
- **Carousel:** currently handled in `assets/js/home.js`; planned `carousel.js` will own active slide index and button interactions. CSS owns transition appearance.
- **Content:** page templates own user-facing copy; later translation dictionaries own locale-specific text.
- **Booking:** future adapter owns vendor-facing availability/booking calls. Never let presentation components fabricate availability or final prices.
- **Sensitive operations:** future server/provider owns validation, payments, tokens and authorization; never put secrets in static assets.

## 5. Proposed future guest booking flow (NOT IMPLEMENTED)
```text
Guest → website → vendor availability UI/API
                       ↓
                 verified pricing
                       ↓
                 provider checkout
                       ↓
                 confirmed reservation
                       ├─ guest notification (provider)
                       ├─ housekeeping trigger (provider/integration)
                       └─ accounting/tax export (approved integration)
```
A public static page cannot safely hold private PMS API keys or payment secrets. If the selected vendor requires private credentials, use a server-side proxy with scoped credentials, rate limiting, origin controls, logging redaction and validation. Avoid exposing guest PII in analytics or URLs.

## 6. Security and privacy requirements
1. Never commit secrets, credentials, private keys or customer data. Client-visible keys must be explicitly public and scope-restricted.
2. Use HTTPS; apply CSP and other security headers where the chosen host supports them. GitHub Pages header controls are limited; do not promise server headers on a purely static host.
3. For any future forms/endpoints: server-side validation, rate limits, anti-abuse, CSRF protection where session-based, strict authorization, output encoding, error handling and retention limits.
4. For bookings: provider-confirmed availability and price, payment via certified processor, idempotency/duplicate-booking protections, cancellation/terms disclosure.
5. For admin: separate authenticated authorization boundary; frontend hiding is not access control.
6. For third parties: inventory of fonts, analytics, embedded PMS, maps and cookies; obtain required consent before nonessential tracking.
7. Accessibility: semantic HTML, visible focus, keyboard navigation, text alternatives, reduced motion and contrast.
8. Operations: dependency review, versioned deployments, rollback, monitoring and backup ownership.

## 7. Publishing model
**Preview proposal:** GitHub Pages from `main`, root `index.html`. The user must enable this in repository Settings → Pages; verify deployment before treating URL as live.
**Production:** undecided. Select hosting/domain after PMS requirements and required security headers/server capabilities are known. Use separate preview/production environments if booking integrations collect real guest data.

## 8. Test strategy
- Static checks: HTML validity, broken relative paths, accessible IDs/labels.
- Behavior: prev/next wrap-around, mobile toggle and link close, anchors, footer year.
- Responsive: narrow mobile, tablet, wide desktop, landscape, reduced-motion.
- Performance: hero LCP, image loading, CLS, font fallback.
- Security: no embedded secrets, review external URLs, future form/API threat tests.
- Booking integration (future): sandbox success/failure, cancellations, duplicate clicks, provider outages and time-zone handling.
Test results and deployment status must be recorded in ROADMAP.md or PR description.

## 9. Change protocol
1. Read the current source and all three documentation files before editing.
2. Identify owning module/selector/function from VARIABLES.md.
3. Make smallest scoped change; preserve existing behavior unless change is intentional.
4. Update dependency map, registry, roadmap statuses and open decisions in the same PR.
5. Verify tests and deployment; document any unverified assumptions.
6. Never edit `Gipfel-Lodge` as part of the new site's work without explicit separate authorization.

## 10. Decisions still needed
PMS/channel manager; production host; custom domain; language set; exact content and capacity; contact email; local image migration; analytics/cookie platform; legal/privacy copy. Track final choices in ROADMAP.md D-001 onward.

## 11. Refactor record (2026-11-15)
Extracted the single inline stylesheet to `assets/css/home.css` and the final inline script to `assets/js/home.js`; updated `index.html` to load both via relative URLs and `defer` for JS. No intended visual or functional changes. Browser/GitHub Pages deployment verification is still pending.

## Navigation implementation — 2026-11-15
Current implementation is an anchored, animated popup: `index.html` defines `#menuToggle`, `#navigation`, `#menuClose` and `#menuBackdrop`; `assets/css/home.css` owns transitions, sizing, colors and mobile behavior; `assets/js/home.js` owns `setMenuOpen`, keyboard focus cycling, Escape and backdrop dismissal. Closed navigation is `inert` and `aria-hidden`; the trigger uses `aria-expanded`. Existing design tokens retained. Visual/browser verification pending.

## Original topbar adaptation — 2026-11-15
Header markup in `index.html` now mirrors the original repository's left nine-dot icon, center logo and right language/BOOK actions. Styling in `assets/css/home.css` is based on the legacy `css/site_css/components/global.css`, scoped to the new project and integrated with the custom floating navigation. `assets/js/home.js` owns menu and language popup state. Flag icons depend on external flag-icons CSS; logo remains hosted on `gipfellodge.at`. Language menu currently displays six choices but only Dutch is active; other languages are not interactive until translated. BOOK targets the contact section, not a real booking engine. GitHub Pages visual verification pending.

## Header rearrangement — 2026-11-15
Header now orders language on the left, centered logo, and BOOK plus classic animated hamburger on the right. HTML is in `index.html`; layout and line-to-X animation in `assets/css/home.css`; existing `setMenuOpen` and language toggle behavior in `assets/js/home.js` are reused without changes. Visual QA pending.

## Menu close control cleanup — 2026-11-15
Removed `#menuClose` from the floating panel and its JS/CSS wiring. The topbar `#menuToggle` is the only visible toggle; `setMenuOpen` focuses the first nav link on opening, traps Tab among nav links, and restores focus to trigger when dismissed with Escape/backdrop. Legacy documentation mentioning `#menuClose` describes a prior version only. Browser QA pending.

## Responsive / touch interaction contract — 2026-11-15
The existing hero in `index.html` is an arrow-driven image carousel. `assets/js/home.js` now routes pointer swipe gestures and arrow clicks through the same `show(n)` function. A gesture is accepted only for horizontal movement >=55px and at least 1.35 times vertical movement; link/button gestures are ignored. `assets/css/home.css` applies `touch-action: pan-y pinch-zoom`, mobile breakpoints, safe-area positioning and responsive overflow constraints. Slide state updates `aria-hidden` and `#slideStatus`. The current four-image gallery is a static grid and is not converted into a carousel. Future navigable galleries should reuse this contract and keep visible arrow controls. Physical-device and browser QA remains pending.

## KPI section presentation — 2026-11-15
The intro section `#lodge` contains an editorial intro followed by a full-width `.kpi-band` and `.kpi-grid`. Each `.kpi-item` holds static value/label text; presentation lives in `assets/css/home.css` with responsive 3/2/1-column grid breakpoints. No JavaScript. Existing KPI facts preserved; the user-supplied image is a styling reference, not a source for new property facts. Visual QA pending.

## KPI reference match — 2026-11-15
`index.html` now renders five KPI entries from the supplied visual reference in a 3-column × 2-row `.kpi-grid`; the final cell is intentionally empty. `assets/css/home.css` contains responsive typography adjustments while preserving the 3-column geometry on mobile. Source values and the 'from €620' price are unverified and must be confirmed before publication; this is static presentation, not live pricing.

## KPI sixth item — 2026-11-15
Sixth KPI added in `index.html`: private sauna, completing the fixed 3-column × 2-row grid. Existing CSS unchanged. Prior documentation describing five entries is historical.

## KPI responsive layout correction — 2026-11-15
Current KPI presentation is 3 columns × 2 rows on desktop, 2 columns × 3 rows on screens <=800px. The sixth item remains private sauna. Earlier fixed-three-column-on-mobile notes are historical. Device QA pending.

## KPI content revision — 2026-11-15
Static KPI content in `index.html` updated to 135 m² living area, 2–10 persons, and Sauna / privé; no change to CSS responsive layout or JS.

## Theme architecture — 2026-11-15
`assets/css/home.css` `:root` is the source of truth for five Modern Alpine Luxury palette tokens (`--color-stone-charcoal`, `--color-limestone`, `--color-natural-oak`, `--color-travertine`, `--color-warm-graphite`). Backward-compatible aliases `--ink`, `--gold`, `--sand`, and `--wood` reference these tokens. Core topbar, navigation, KPI, background and footer surfaces reference the centralized palette. A separate `tokens.css` is not yet used.

## Light-first section design — 2026-11-15
Section surfaces are configured through `--color-section-ivory`, `--color-section-taupe`, and `--color-section-text` in `assets/css/home.css`. Intro and closing use ivory; KPI band and gallery use taupe; topbar and footer retain charcoal. The hero stays photo-led with dark overlay. These rules override historical dark KPI/closing declarations.

## Adaptive topbar behavior — 2026-11-15
Header is fixed and transparent over the hero, switching to a solid white surface when the hero's bottom moves above the header's bottom edge. JS `updateTopbar()` in `assets/js/home.js` manages `.is-scrolled`; CSS controls transitions, text/icon contrast and reduced motion. Popup nav and language menu remain dark independently. Desktop and mobile QA pending.

## Hero overlay header hotfix — 2026-11-15
The fixed transparent topbar must overlap the hero rather than take layout space. Rules explicitly zero main/hero top offset, ensure transparency outside `.is-scrolled`, and retain a white surface once scrolled. `index.html` references versioned CSS/JS to mitigate Safari cached assets; iOS visual QA is still outstanding.

## White hero header controls — 2026-11-15
Hero state now forces white header lettering, navigation icon strokes, monochrome flag, and white BOOK surface via CSS variable `--color-topbar-hero-foreground`; scrolled white-header state is unchanged. CSS asset version in `index.html` is now header3.

## Language indicator — 2026-11-15
The header's language trigger now contains a globe plus `NL` abbreviation. Flag icons remain inside the language selection dropdown; non-NL translations are not yet implemented. CSS asset version updated to `20261115-language-code` to invalidate mobile cache.

## Adaptive logo emblem — 2026-11-15
Logo asset is unchanged, with CSS filters switching mountain icon from white while overlaying hero to charcoal when the fixed header is solid white. The existing `.is-scrolled` class from `home.js` drives the visual mode; no JavaScript changes required.

## Hero overlay palette — 2026-11-15
`assets/css/home.css` `.hero:after` now uses centralized RGB + opacity design tokens for a charcoal horizontal gradient and a subtle bottom gradient. Tokens are declared alongside the primary palette in `:root`. Overlay remains pointer-transparent; carousel and adaptive topbar behavior are unchanged. Mobile visual QA remains pending.

## Footer composition — 2026-11-15
`index.html` footer now uses a top masthead (logo, location, email), four semantic column groups with links to existing same-page anchors, and a bottom copyright/brand line. CSS breakpoints: 4-column desktop, 2-column up to 900px, 1-column below 350px. Footer has dedicated color tokens in `assets/css/home.css`; JavaScript's existing `#year` updater remains functional. No new pages/booking/social functionality claimed.

## Footer grouping — 2026-11-15
Footer navigation hierarchy follows the reference: contact/location plus four categories (Gipfel Lodge, De lodge, Eben im Pongau, Service). Desktop displays five columns; mobile displays contact full width then a 2×2 category layout. Functional links target existing anchors or email. Destination-category entries remain non-interactive until corresponding content exists. Previous four-column footer notes are historical.

## Footer mobile layout refinement — 2026-11-15
Woodridge reference mobile masthead replicated in structure: solo Gipfel Lodge emblem left, location and contact email stacked at right, followed by location/contact block then 2×2 grouped navigation. Desktop layout unchanged. Changes are CSS-only plus stylesheet URL version increment; no new contact data invented.

## Gallery modal architecture — 2026-11-15
Image grid remains in `index.html` and is now interactive through semantic button tiles. A single native HTML `<dialog>` serves all four gallery photos; the JS controller fills image `src`/`alt` and visible figcaption from each tile, invokes `showModal()`, supports close/backdrop/Escape and restores focus. CSS ensures object-fit contain in a fullscreen charcoal overlay. No external lightbox dependencies.

## Animated gallery lightbox — 2026-11-15
Single native dialog now stays transparent over a blurred website `::backdrop`. The clicked thumbnail's DOM rectangle is measured before `showModal()`, the fullscreen image target rectangle after opening; Web Animations API transforms the image from source rectangle into the centered viewer over 560ms. Closing reverses the measured transform over 400ms before `dialog.close()`, then restores focus. Caption and close control fade in. Reduced-motion users skip animation. Device QA pending.

## Review section architecture — 2026-11-15
Static, responsive review section follows gallery and precedes the contact CTA. It is intentionally editorial placeholder content pending genuine, permission-cleared guest reviews. No star schema, fabricated quotes, external integrations, or dynamic storage. User CTA links to email. Design tokens kept in `assets/css/home.css`.

## Source-attributed testimonial data — 2026-11-15
Reviews are static HTML summaries of real guest feedback from the exact Villa for You listing `a6756`; no synthetic direct quotes. Expose attribution if provided by listing (Airbnb / Trade Tracker Nederland), and 'Platform niet vermeld' otherwise. `5.0/5` and `13` reflect the Dutch Villa for You listing as observed 2026-11-15; the English page indexes only 12, so the Dutch listing governs. Five named reviews have been inspected, remaining entries are linked on the source rather than inferred. Accessible horizontal carousel uses CSS scroll snap and two JS scroll buttons. Source score may become outdated without live integration. Listing caps occupancy at 8 while current website KPI advertises 2–10; resolve before launch.

## Confirmed review platform metadata — 2026-11-15
Source labels are asserted only for explicitly attributed channels. Luisa and Christian => Airbnb per Villa for You. John => origin unconfirmed (Trade Tracker Nederland referral is not a verified review-hosting platform). Peter/Timo => unknown. All five reviews link collectively to Villa for You as the publication source. No dynamic attribution pipeline is implemented.

## Full review corpus from provided screenshots — 2026-11-15
Static carousel now holds all 13 original review texts (in original language, not paraphrases), transcribed from the screenshots directly supplied by the owner. Each uses article/block quote metadata, author, month/year and channel as explicitly shown by Villa for You, with affiliate/partner channel distinctions. No API or dynamic sync. CSS provides unrestricted text height so negative as well as positive content is shown without clipping; the carousel remains horizontally swipeable. Timo text is a publisher placeholder, not a guest quote.

## Reviews: progressive disclosure — 2026-11-15
Guest cards now display 5-line clamped original reviews with a conditional `…meer tonen` positioned at the bottom-right of line five. Native modal contains full (not summarized or translated) text, name, date, 5/5 rating and stated platform. JS measures overflow per card and binds modal actions. Cards without overflow don't show a button. User preference for reduced animation respected by modal CSS. Verify mobile rendering where exact inline alignment can vary across fonts.

## Review action redesign — 2026-11-15
Every review card now has a persistent `Bekijk review` button positioned between a maximum-five-line excerpt and the author/date/platform footer; short cards also support opening the full review. Accessible dialog logic remains unchanged except selector updated. The prior overlay-at-end-of-fifth-line interaction and overflow checks were removed.

## Layered introductory image collage — 2026-11-15
Static semantic 4-photo collage positioned between introductory lodge copy and the KPI band. Photo elements are ordinary figures with descriptive alt text, visual overlap controlled in CSS absolute layout and z-index; mobile repositioning uses breakpoint overrides. Uses existing remotely hosted image assets and no JS dependencies.

## Interactive photo collage — 2026-11-15
Existing four overlapping intro images are now movable within their container. A lightweight JS pointer controller translates mouse/touch gestures into bounded photo positions (percent coordinates), raises dragged photos via z-index, retains relative positioning through layout changes, and supports keyboard Arrow nudging. CSS confines collage to its stage and prevents scroll gestures only on the draggable photos. No storage/persistence or external dependency; reload restores default composition.

## Collage pickup feedback — 2026-11-15
Drag state `.is-dragging` already toggled by JS now triggers a short CSS keyframe wobble and subtle 1.055 scale of the whole printed photo; per-photo tilt custom property preserves its angle before/after drag. No JS changes. Reduced-motion users keep static photo positioning.

## Collage help by input mode — 2026-11-15
Device-specific instruction spans are controlled by CSS pointer capability and viewport queries; no JavaScript needed, and the existing `aria-describedby` on draggable photos still refers to the shared paragraph containing only the visible hint.

## Footer transition skyline — 2026-11-15
Responsive full-width inline SVG mountain silhouette sits directly before the shared footer. It uses the footer background CSS token as `currentColor` to create a continuous visual transition and is marked decorative for assistive technology. No JS or external image dependency.

## Original mountain footer divider asset — 2026-11-15
The footer transition now uses the original SVG asset imported from the historical `Gipfel-Lodge` repo (`assets/icons/devider-mountain.svg`), not a hand-constructed path. A local copy lives in the editable website repository to avoid cross-repository serving. Rendered by the existing decorative wrapper, with intrinsic 750:90 ratio and no JS.

## Full-width colour-matched mountain edge — 2026-11-15
The original source SVG remains unchanged and is applied as an alpha mask to an absolutely positioned pseudo-element filled with the footer CSS colour token. This prevents the original black pigment appearing above the dark-taupe footer. The containing decorative block extends to viewport width and uses the preceding closing section's ivory background. Includes WebKit mask property for Safari; mobile Safari visual verification remains outstanding.

## Footer silhouette full-width seam fix — 2026-11-15
The original source SVG can show narrow transparent edge strips after CSS masking. The mask pseudo-element overscans 8px left/right and is clipped by the full-width wrapper; the wrapper no longer uses a calculated negative viewport margin. Footer colour remains sourced from `--footer-background`.

## Mountain zoom refinement — 2026-11-16
Original SVG remains unchanged. Full width is achieved by centering its CSS mask at 104% scaling in both axes; the previous fixed horizontal pixel overscan is removed.

## Mountain/footer anti-seam patch — 2026-11-16
A footer-coloured 4px foreground strip and 1px footer overlap cover SVG transparency/subpixel lines at the divider-footer boundary without replacing the underlying original SVG or changing its scale.

## Decorative SVG icon policy — 2026-11-16
For future site UI, use SVG icons or plain text labels rather than emoji. The reviews section now uses inline SVG for external links, an SVG background pattern for five-star ratings, and country text labels. The original written review content remains unedited, including author-supplied symbols.

## Image assets repository migration — 2026-11-16
All 591 old image/icon assets have been copied into the new website repository without modifying source or existing destination assets. Their original case-sensitive paths and formats were retained, including deployment duplicates in `siteground_upload` and administrative copies in `beheer`. Local asset references now power the current page images and logo instead of the legacy hosted domain. GitHub Actions `.github/workflows/import-gipfel-images.yml` remains available as a manually triggered missing-assets import and does not overwrite files. Current image library is 321.5 MB and may affect future clone/deployment weight; defer pruning until explicitly approved.

## Simplified repository structure — 2026-11-16
The new website repository now stores a single source of truth for public images/icons at `assets/`, plus `site_manifest/favicon_website/`. Legacy admin/backend-generated exports and SiteGround mirror trees are not included. The old `Gipfel-Lodge` repository likewise had admin HTML/CSS/JS, CRM tests, obsolete export scripts, and mirrored directories removed; its public pages, core assets, and remaining shared dependencies persist. Before cleanup there were 591 duplicate-containing assets; after cleanup exactly 195 remain per repository. The interim image-import workflow has been removed.

## Favicons and web app manifest — 2026-11-16
The public `site_manifest/favicon_website/` assets are linked via relative paths from the document head; added `site.webmanifest` uses relative document scope/start URL so GitHub Pages subdirectory hosting is supported. iOS receives `apple-touch-icon` and optional home-screen app labels, compatible browsers receive web app icon declarations and standalone presentation. This is install metadata only: no offline service worker or notification pipeline was added.

## Social preview metadata — 2026-11-16
The static site delivers Open Graph + Twitter/X metadata from `index.html` `<head>` (not client-side injected), enabling web scrapers to read title, description and absolute JPEG image. URLs are currently tied to the active GitHub Pages project path and must be updated on a future custom-domain cutover. The image is served from the local image library. Social platforms may cache previews; live visual appearance needs external validation.

## Consistent alpine CTA language — 2026-11-16
The design system unifies principal calls-to-action using CSS clip-path faceted hexagonal shapes matching the established topbar BOOK design: hero actions, reviews, mobile navigation CTA, and closing contact CTA. These remain standard semantic anchors/buttons with working actions and reduced-motion support; no JS changes. Focus-visible style disables clipping to allow a readable outline. Footer/text links and carousel arrow controls intentionally retain their separate styling.

## Reusable rounded hexagonal CTA shape — 2026-11-16
All principal buttons share a reusable inline SVG objectBoundingBox clipPath (`#gipfelRoundedHex`) with tiny quadratic transitions at polygon vertices. This supports responsive widths/heights while retaining the established BOOK button silhouette; no JS or external assets. Existing polygon clips remain fallback styles if URL clipping is not supported. Focus-visible removes clipping so focus rings are not cut off.

## Desktop-only 80% presentation scale — 2026-11-16
For the new website a root-level CSS zoom is activated only for desktop viewports >= 1024px with a fine pointer. This reduces every component and vertical spacing proportionally while preserving the browser's layout flow; the mobile layout is unaffected. Exact viewport behavior should be visually tested in current desktop browsers; no JavaScript changes.

## Fixed desktop design measurements — 2026-11-16
Instead of runtime CSS zoom, desktop-specific selectors now directly specify smaller dimensions in the stylesheet. This respects normal browser layout and viewport width, and leaves mobile declarations unchanged. The earlier root zoom mechanism and associated custom property were removed. Final-value desktop overrides preserve 1px borders and necessary touch targets. Visual regression testing remains open.

## Desktop layout composition referencing current Gipfel Lodge website — 2026-11-16
The homepage's content keeps the same semantic sections and all existing interactions. A new `.intro-visual-row` contains `.intro` and `.lodge-collage`, laid out as a two-column editorial text/photo feature only on fine-pointer desktop (>=1024px). KPI band remains a normal full-width sibling, and gallery/reviews preserve their existing JS and DOM. Explicit CSS desktop rules set section widths, grid columns and spacing, and replace the previously generated 80%-sizing override CSS (which contained corrupt comment fragments). No changes to review content, image libraries, click/drag controls, manifest, SEO or social metadata.

## Introductory KPI and photo collage section order — 2026-11-16
The homepage introduction now precedes six KPI tiles in the shared desktop grid (`.intro-visual-row`), followed by the separate draggable `.lodge-collage` block. This replaces the earlier text + collage desktop split. KPI content and original collage DOM IDs/classes were retained; existing pointer/touch movement and accessibility references remain intact. Styling applies layout-only overrides, with no JS changes.

## Homepage calm-luxury proof — 2026-12-29 (local, not yet published)
Splash shortened from 5.8s + fade to ~2.1s total (`assets/js/splash.js` fade at
1.65s, 0.45s fade in `assets/css/splash.css`, stripe/logo timings in
`index.html`/`splash.css` overlap); click/tap/key skips it, once-per-day and
reduced-motion behaviour unchanged. Hero carousel no longer advances behind
the splash (`carouselReady` in `assets/js/home.js`); hero slides and gallery
use the existing local WebP files instead of multi-MB PNGs, the hero has a
photographic CSS fallback and a lighter overlay, one primary CTA plus a text
link (`.hero-secondary-link`). Homepage navigation (`.nav-calm`) contains only
real links; the language control is a static NL indicator
(`.language-current`, no `#languageToggle`/`#languageMenu` on the homepage)
until translations exist. Dutch labels throughout the homepage (Aanvraag,
Voorzieningen, "Rust & luxe in de Alpen"). No booking system, prices or contact
data changed; `der-gipfel-lodge.html` untouched in this proof.

## MyTourist booking widget — 2026-12-29 (local proof, not published)
Booking uses the existing MyTourist booking-engine widget
("Kalender", stay, all room types) on its own page, `boeken.html`
(owner request 2026-12-29; local proof, not published), in a quiet
`.booking-section`/`.booking-card`/`.booking-widget` layout
(`assets/css/home.css`, cache key `20261229-booking-page`). The homepage
no longer loads the widget: after the reviews it keeps only a compact
`.booking-cta-section` linking to `boeken.html`, so the homepage stays
calmer and lighter. `boeken.html` reuses the homepage topbar/footer (solid
`is-scrolled` topbar, Boeken marked `aria-current="page"`, no splash) and
links back to `index.html` anchors. The widget
markup is a single `<div widget="07370-78937-24081" language="nl">` plus one
third-party script,
`https://cdn.mytourist.cloud/theme/libs/widgets/vanilla/core.js` (end of
body, `boeken.html` only; **not** `async` — with `async` the script can miss
`DOMContentLoaded` and never initialise, verified locally 2026-12-29) plus
its companion stylesheet
`https://cdn.mytourist.cloud/theme/libs/widgets/vanilla/core.css` in the
head (without it the widget renders completely unstyled). Note: the embed
code shown in the MyTourist account still points to the older host
`https://assets.mytourist.cloud/widget.js`, which returned HTTP 521 (host
down) on 2026-12-29; the CDN script above is the embed MyTourist's own
public booking-engine page currently shows and was reachable (HTTP 200)
that day, and the Dutch calendar rendered locally with it. This is an external dependency: MyTourist serves the
calendar/availability/prices and the booking flow; no API token or secret is
in the static site, and no availability or price is fabricated locally.
Hero/topbar/menu/footer booking CTAs link to `boeken.html` (no `#boeken`
anchor remains); e-mail remains as fallback (`.booking-fallback` on
`boeken.html`, `#contact` retained on both pages, plus a `<noscript>`
message). Widget-internal colours are configured in MyTourist,
not overridden with fragile site CSS. Open: payment provider (Mollie/Stripe)
appears not yet activated in MyTourist while direct payment is required —
confirm before guests can complete a paid booking.

## Booking backend (PHP on SiteGround)
`api/` holds a small PHP backend for the own booking flow
(`beschikbaarheid.html` → `boeking.html` → `bedankt.html`), replacing the
MyTourist widget once proven: `calendar.php` (month view),
`availability.php` (logies-only price check, labelled as such),
`quote.php` (read-only full price breakdown like the MyTourist widget:
logies + required products from `/price-rates` + `/products`
`calculation_methods` + tourist tax = total/deposit/remainder; tourist-tax
rate and deposit percent are not exposed as settings by the MyTourist API,
so they are derived automatically from the most recent suitable invoice
(`tourist_tax.amount` / guests / nights and `financial.deposit_amount` /
`financial.total_amount_incl_vat`, only when the arithmetic is clean,
cached 6h next to the config; channel invoices are pre-filtered on their
own fields, the search reaches ~13 months back with a bookings→invoice
fallback route, and the response carries `touristTaxSource`/
`depositSource` plus a counts-only `derivation` diagnosis), with
owner-filled config values as
override/fallback — neither available means `priceComplete:false` +
`missing[]`, never invented; the charged deposit still comes from the
invoice),
`bookings.php` (debtor + optional booking in MyTourist, invoice deposit via
`financial.deposit_amount`, Mollie checkout), `mollie-webhook.php`
(idempotent payment registration + confirmation), `health.php`, shared
`_lib.php`. Bookings use `channel=mytourist` and start as `optional` until
the deposit is paid. Secrets live outside `public_html` in
`gipfel-config.php` (one level above the site root, gitignored, owner-filled;
see `gipfel-config.example.php` and `BACKEND-SITEGROUND.md`). No keys in
repo, front-end, responses or logs. Status 2026-12-30: backend merged
(PR #10) and deployed by the owner to the test subdomain
test.gipfellodge.at with the real-profile MyTourist token and a Mollie test
key in the config; `api/health.php` and the read-only calendar/availability
endpoints verified live. The three flow pages are wired to that read-only
data in a local proof (own calendar on `boeken.html` replacing the widget,
`assets/js/calendar.js` + `assets/css/calendar.css`; logies-only price
labelled as such on steps 2–3, no invented total/deposit). Submitting is ON
(`BOOKING_SUBMIT_ENABLED = true`, owner approved 2026-12-30) for the test
subdomain: real MyTourist token + Mollie test key in the backend config,
Mollie also activated inside MyTourist with a test key so the remainder
can be paid via GuestID. Guest birthdates are forwarded via
`POST /bookings/{id}/guests/{guest_id}` (best effort); the booking
response carries the validated `mybooking_url` as `guestIdUrl`, which
step 3 stores in sessionStorage (never a query string) for the GuestID
button + dynamic summary on `bedankt.html`. Expected arrival time is
converted to the MyTourist docs format (`15.00`). Flow pages keep
`noindex` until go-live; live Mollie keys (backend + MyTourist) only
after the go-live checklist.

## Chrome fase 1 (2026-12-30)

Eén gedeelde chrome op alle pagina's (`assets/css/chrome.css` +
`assets/js/chrome.js`, geladen na de pagina-CSS): topbar met logo links
als "Gipfel – logo – Lodge" en menu rechts (transparant over de hero,
wit gescrold), menu-overlay in de structuur van der-gipfel-lodge zonder
Reviews, footer in Onkl Xonna-structuur (nieuwsbriefblok + Contact /
Rechtliches / Folge uns) in het lichte huisstijlpalet, en een sticky
bodembar (desktop Anreise | Abreise | Anfragen | Buchen, mobiel alleen
Anfragen | Buchen; charcoal van Anfragen loopt door achter de afgeronde
Buchen-hoek). Bodembar alleen op index/der-gipfel-lodge/boeken, niet
tijdens checkout-stappen 2–3 en bedankt; daar staat de
stappenindicator in de topbar. Reviews-sectie is van de homepage
verwijderd. Adres/telefoon zijn zichtbare placeholders, legal-links
wijzen naar `#` tot de pagina's/PDF's er zijn, Instagram is gelinkt,
Facebook bewust niet. Nieuwsbriefformulier is nog niet aangesloten.

## Der Gipfel Lodge fase 2 + tekst centreren (2026-12-30)

`der-gipfel-lodge.html` herbouwd in Prechtlgut-structuur met
`assets/css/der-lodge.css`: hero "DER / Gipfel Lodge" zonder knop,
niet-sticky in-pagina menu (01. DE LODGE – 02. UITRUSTING –
03. GALERIE), premium-chalet
infoblok, 6 KPI-kaarten met oak iconen (135 m², 2–10 personen,
115 m² tuin, sauna privé, open living, 4 slaapkamers; 3×2 desktop,
2×3 mobiel), indeling-cards per verdieping (Begane grond / 1e / 2e
verdieping) met disabled "Plattegrond volgt"-knoppen tot de
plattegronden er zijn, uitrusting in 6 blokken, galerij als verticale
fotostapel links met sticky tekstkolom rechts (mobiel gestapeld), en
FAQ uit bekende feiten met placeholder-link naar de toekomstige
FAQ-pagina. Duitse mengeling eruit. Homepage-sectieteksten (Welkom,
Voorzieningen-intro, Direct boeken) gecentreerd via override onderaan
`assets/css/home.css`; KPI-blok, voorzieningen-grid, galerij-labels en
footer-kolommen blijven links.

## Chrome: bruine topbar, houten footer, logo midden (2026-12-30)

Gescrolde topbar in natural oak `#A88B6B` (Buchen-kleur uit de
bodembar) in plaats van wit; logo-woorden/logo/NL/MENU in charcoal,
hamburger charcoal cirkel met ivory strepen. Over de hero blijft de
topbar transparant met wit logo. Logo ("Gipfel – logo – Lodge")
absoluut gecentreerd in de topbar, menu blijft rechts; mobiel
verkleind zonder overlap, op flow-pagina's stappenindicator links.
Footer weer volledig de oude houten footer: `.footer-wood-region`
met `.footer-mountain-edge` divider (exacte oude assets
`footer-barnwood-vertical.png` + `footer-mountain-silhouette.png`),
zelfstandig in `assets/css/chrome.css`; inhoud blijft nieuw
(nieuwsbrief, Contact, Rechtliches, Folge uns) in ivory/oak op
donker hout. Op `boeken.html` loopt de leeshoek-foto desktop weer
in de divider, mobiel crème fade. Cache-bust
`20261230-footer-midden` op alle zes pagina's.
Footer-inhoud gecentreerd zoals Onkl Xonna: kolommen als blok in het
midden, tekst/logo/social-iconen per kolom gecentreerd, onderbalk
gecentreerd (desktop en mobiel).

## Topbar V7 glas vastgezet (2026-12-30)

V7 Glas (zwevende pill met backdrop-blur, charcoal logo/tekst, taupe
hamburgercirkel over hero en charcoal cirkel met ivory lijnen gescrold)
is gekozen uit 7 proof-varianten en staat nu onvoorwaardelijk in
`assets/css/chrome.css`. De proof-mechaniek (variant-knoppen in het
menu, `body[data-topbar-variant]`, localStorage-keuze en
`?topbar=`-parameter in `assets/js/chrome.js`) is verwijderd; een oude
opgeslagen variantkeuze heeft geen effect meer. Logo gecentreerd,
hamburger rechts.

Pill-knoppen (2026-12-30): alle knoppen pill-vormig (ronde zijkanten,
geen hexagon-clip). Bodembar terug naar Onkl-vorm: flush onderaan,
rechte onderkant, alleen bovenhoeken rond, Buchen met grote ronde
linkerbovenhoek over Anfragen heen. Logo originele dunne lijnen
(`assets/images/logo-Topbar.png`), iets groter weergegeven, in topbar
charcoal/zwart in plaats van goud, footer ivory op hout. De
verdikte logo-varianten (logo-Topbar-dik/half) zijn verwijderd.

## Juridische pagina's (2026-12-31)

Vier rustige tekstpagina's in huisstijl (`assets/css/legal.css`,
cache-bust `20261231-legal-paginas`), tekst exact uit
`GL_AGB_v1.2_12-2026.docx`: `allgemeine-bedingungen.html`,
`datenschutz-cookies.html`, `impressum.html`, `hausordnung.html`.
Elke pagina: gecentreerde titel met divider, PDF-downloadknop
(`assets/docs/GL_AGB_v1.2_12-2026.pdf`, gegenereerd uit dezelfde
tekst), inhoudsopgave met ankers bij lange pagina's. Footer-links
Allgemeine Bedingungen / Datenschutz & Cookies / Impressum /
Hausordnung en de voorwaarden-links in stap 3 (`boeking.html`)
wijzen naar deze pagina's. FAQ-link blijft placeholder.

## Taalkeuze NL/DE/EN (proof 2026-12-31, volledige uitrol)

Statische taalversies, geen JS-vertaling in de browser (SEO/hreflang):
root `index.html` blijft NL en is `x-default`; canonieke NL-URL is
`/nl/`, daarnaast `/de/` en `/en/`. Eén bron: NL-`index.html` +
vertaalwoordenboeken `i18n/home.de.json` / `i18n/home.en.json`
(paren NL -> vertaling), gegenereerd met `tools/build-i18n.py` naar
`nl/index.html`, `de/index.html`, `en/index.html`. Gegenereerde
bestanden nooit met de hand bewerken; bron of woordenboek wijzigen en
opnieuw genereren. Elke versie: eigen `lang`, canonical, og:locale en
complete hreflang-set (nl/de/en/x-default).

Wereldbol-icoon + actieve taalcode (NL/DE/EN) links in de
topbar-pill, desktop én mobiel; klik opent een klein keuzepaneel
(Nederlands/Deutsch/English, actieve taal gemarkeerd, sluit bij klik
buiten/ESC, pijltjestoetsen werken). Geen switcher meer in het menu:
de bol is altijd zichtbaar.
Keuze wordt onthouden in functionele `localStorage` (`gipfel-lang`,
geen cookie/tracking) via `assets/js/lang.js`; alleen de
root-homepage stuurt door naar de gekozen taal. Relatieve
paginalinks blijven relatief en wijzen vanuit `/de/` dus automatisch
naar `/de/boeken.html` zodra die pagina vertaald is; assets krijgen
`../`-prefix. Juridische pagina's blijven één Duitse versie in de
root (originele documenten), links daarnaartoe krijgen `../`.

Volledige uitrol (proof): alle 9 pagina's (home, der, activiteiten,
gastronomie, aanvraag, boeken, beschikbaarheid, boeking, bedankt)
met woordenboeken i18n/<pagina>.de/en.json; home.* levert gedeelde
chrome. JS-teksten via i18n/js-strings.json -> tools/build-js-i18n.py
-> assets/js/i18n.js (lang uit <html lang>, locale nl-NL/de-AT/en-GB
voor datum/prijs, apiBase ../api/ vanuit taalmap). Backend: lang-
parameter naar MyTourist calendar/availability, quote-labels per
taal, Mollie locale + beschrijving + redirect /<lang>/bedankt.html;
MyTourist-boeking heeft geen gedocumenteerd taalveld (GuestID/mail
volgt profieltaal). sitemap.xml met hreflang-alternates (flow
noindex uitgesloten). Legal blijft Duits in root, wereldbol daar
actief DE met links naar taal-homepages.
