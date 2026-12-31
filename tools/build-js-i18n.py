#!/usr/bin/env python3
"""Injecteer i18n/js-strings.json in assets/js/i18n.js (STRINGS-blok)."""
import json, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parent.parent
strings = json.loads((ROOT / "i18n" / "js-strings.json").read_text())
p = ROOT / "assets" / "js" / "i18n.js"
s = p.read_text()
blob = json.dumps(strings, ensure_ascii=False, separators=(",", ":"))
s = re.sub(r"/\*__STRINGS__\*/\{.*?\};", "/*__STRINGS__*/" + blob + ";", s, flags=re.S)
p.write_text(s)
print(f"i18n.js: {len(strings)} sleutels geïnjecteerd")
