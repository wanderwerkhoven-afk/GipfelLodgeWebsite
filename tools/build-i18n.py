#!/usr/bin/env python3
"""Genereer statische taalversies (NL/DE/EN) van alle pagina's uit één bron.

Bron: root-pagina's (NL) + i18n/<pagina>.<taal>.json (vertaalparen NL -> taal).
home.<taal>.json bevat de gedeelde chrome (menu/footer/bodembar) en wordt
bij elke pagina meegenomen; paginaspecifieke paren winnen bij dubbele sleutel.
Output: nl/<pagina>, de/<pagina>, en/<pagina> + sitemap.xml (hreflang).
Root blijft NL/x-default; /nl/ is canoniek. Juridische pagina's blijven
één Duitse versie in de root. Gegenereerde bestanden nooit handmatig bewerken.
"""
import json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
import os
BASE = os.environ.get("SITE_BASE", "https://wanderwerkhoven-afk.github.io/GipfelLodgeWebsite").rstrip("/")  # go-live: SITE_BASE=https://gipfellodge.at
LANGS = {"nl": ("nl", "nl_NL"), "de": ("de", "de_AT"), "en": ("en", "en_GB")}
LEGAL = ["allgemeine-bedingungen.html", "datenschutz-cookies.html",
         "impressum.html", "hausordnung.html"]
# pagina -> woordenboeknaam
PAGES = {
    "index.html": "home",
    "der-gipfel-lodge.html": "der",
    "activiteiten.html": "activiteiten",
    "gastronomie.html": "gastronomie",
    "aanvraag.html": "aanvraag",
    "boeken.html": "boeken",
    "beschikbaarheid.html": "beschikbaarheid",
    "boeking.html": "boeking",
    "bedankt.html": "bedankt",
    "faq.html": "faq",
    "info-service.html": "info",
    "chalet-met-sauna-flachau.html": "landing-sauna",
    "chalet-10-personen-ski-amade.html": "landing-10personen",
    "familievakantie-eben-zomer.html": "landing-familie",
    "wintersport-chalet-flachau.html": "landing-wintersport",
    "groepsvakantie-alpen.html": "landing-groep",
    "zomervakantie-salzburgerland.html": "landing-zomer",
    "beste-restaurants-berghutten-eben-flachau.html": "gids-restaurants",
    "skien-flachau-snow-space-salzburg.html": "gids-skien",
}
# landingspagina's: slug per taal (bron = NL-bestandsnaam)
SLUGS = {
    "chalet-met-sauna-flachau.html": {"nl": "chalet-met-sauna-flachau.html", "de": "chalet-mit-sauna-flachau.html", "en": "chalet-with-sauna-flachau.html"},
    "chalet-10-personen-ski-amade.html": {"nl": "chalet-10-personen-ski-amade.html", "de": "chalet-10-personen-ski-amade.html", "en": "chalet-for-10-guests-ski-amade.html"},
    "familievakantie-eben-zomer.html": {"nl": "familievakantie-eben-zomer.html", "de": "familienurlaub-eben-sommer.html", "en": "family-holiday-eben-summer.html"},
    "wintersport-chalet-flachau.html": {"nl": "wintersport-chalet-flachau.html", "de": "skiurlaub-chalet-flachau.html", "en": "ski-chalet-flachau.html"},
    "groepsvakantie-alpen.html": {"nl": "groepsvakantie-alpen.html", "de": "gruppenurlaub-alpen.html", "en": "group-holiday-alps.html"},
    "zomervakantie-salzburgerland.html": {"nl": "zomervakantie-salzburgerland.html", "de": "sommerurlaub-salzburgerland.html", "en": "summer-holiday-salzburgerland.html"},
    "beste-restaurants-berghutten-eben-flachau.html": {"nl": "beste-restaurants-berghutten-eben-flachau.html", "de": "beste-restaurants-berghuetten-eben-flachau.html", "en": "best-restaurants-mountain-huts-eben-flachau.html"},
    "skien-flachau-snow-space-salzburg.html": {"nl": "skien-flachau-snow-space-salzburg.html", "de": "skifahren-flachau-snow-space-salzburg.html", "en": "skiing-flachau-snow-space-salzburg.html"},
}
def slug(page, lang):
    return SLUGS.get(page, {}).get(lang, page)
NAMES = {"nl": "Taal kiezen: Nederlands", "de": "Sprache wählen: Deutsch",
         "en": "Choose language: English"}

def pairs_for(dictname, lang):
    merged = {}
    for name in ("home", dictname):  # pagina wint van home
        f = ROOT / "i18n" / f"{name}.{lang}.json"
        if f.exists():
            for nl, tr in json.loads(f.read_text()):
                merged[nl] = tr
    return sorted(merged.items(), key=lambda p: -len(p[0]))

def build(page, dictname, lang):
    html_lang, og_locale = LANGS[lang]
    s = (ROOT / page).read_text()
    if lang != "nl":
        missing = []
        for nl, tr in pairs_for(dictname, lang):
            if nl not in s:
                missing.append(nl)
            s = s.replace(nl, tr)
        # alleen melden wat ook niet in een andere pagina voorkomt is ruis;
        # home-paren die hier niet staan zijn normaal.
        own = ROOT / "i18n" / f"{dictname}.{lang}.json"
        if own.exists():
            own_nl = {p[0] for p in json.loads(own.read_text())}
            real = [m for m in missing if m in own_nl]
            if real:
                print(f"WAARSCHUWING {lang}/{page}: niet in bron: {real}", file=sys.stderr)
    s = s.replace('<html lang="nl">', f'<html lang="{html_lang}">')
    s = s.replace('content="nl_NL"', f'content="{og_locale}"')
    suffix = "" if page == "index.html" else slug(page, lang)
    s = re.sub(r'<link rel="canonical" href="[^"]*">',
               f'<link rel="canonical" href="{BASE}/{lang}/{suffix}">', s)
    s = s.replace(f'content="{BASE}/"', f'content="{BASE}/{lang}/"')
    # assets + manifest één niveau omhoog
    s = s.replace('href="assets/', 'href="../assets/').replace('src="assets/', 'src="../assets/')
    # JSON-datablokken (o.a. lodgeGalleryData): "src":"assets/..." ook omhoog
    s = s.replace('"src":"assets/', '"src":"../assets/').replace('"src": "assets/', '"src": "../assets/')
    s = s.replace('href="site_manifest/', 'href="../site_manifest/')
    s = s.replace('url(assets/', 'url(../assets/')
    # juridische pagina's: één Duitse versie in de root
    for legal in LEGAL:
        s = s.replace(f'href="{legal}"', f'href="../{legal}"')
        s = s.replace(f'href="{legal}#', f'href="../{legal}#')
    # switcher-links naar zustermappen + actieve taal markeren
    s = re.sub(r'href="(nl|de|en)/', r'href="../\1/', s)
    s = s.replace(' class="is-active" aria-current="true"', '')
    s = s.replace(f'data-lang="{lang}">', f'data-lang="{lang}" class="is-active" aria-current="true">')
    s = s.replace('<span class="lang-globe-code">NL</span>',
                  f'<span class="lang-globe-code">{lang.upper()}</span>')
    s = s.replace('aria-label="Taal kiezen: Nederlands"',
                  f'aria-label="{NAMES[lang]}"')
    # interne links naar landingspagina's: slug van deze taal
    for src_page in SLUGS:
        s = s.replace(f'href="{src_page}"', f'href="{slug(src_page, lang)}"')
        s = s.replace(f'{BASE}/nl/{src_page}', f'{BASE}/{lang}/{slug(src_page, lang)}')
    out = ROOT / lang / slug(page, lang)
    out.parent.mkdir(exist_ok=True)
    out.write_text(s)
    return len(s)

def sitemap():
    urls = []
    for page in PAGES:
        if page in ("beschikbaarheid.html", "boeking.html", "bedankt.html"):
            continue  # noindex boekingsflow
        suffix = "" if page == "index.html" else page
        alts = "".join(
            f'    <xhtml:link rel="alternate" hreflang="{l}" href="{BASE}/{l}/{slug(page, l) if page != "index.html" else ""}"/>\n'
            for l in LANGS)
        alts += f'    <xhtml:link rel="alternate" hreflang="x-default" href="{BASE}/{suffix}"/>\n'
        for lang in LANGS:
            loc = "" if page == "index.html" else slug(page, lang)
            urls.append(f"  <url>\n    <loc>{BASE}/{lang}/{loc}</loc>\n{alts}  </url>")
    for legal in LEGAL:
        urls.append(f"  <url>\n    <loc>{BASE}/{legal}</loc>\n  </url>")
    xml = ('<?xml version="1.0" encoding="UTF-8"?>\n'
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
           'xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
           + "\n".join(urls) + "\n</urlset>\n")
    (ROOT / "sitemap.xml").write_text(xml)
    print(f"sitemap.xml geschreven ({len(urls)} urls)")

if __name__ == "__main__":
    for page, dictname in PAGES.items():
        for lang in LANGS:
            print(f"{lang}/{page}: {build(page, dictname, lang)} bytes")
    sitemap()
