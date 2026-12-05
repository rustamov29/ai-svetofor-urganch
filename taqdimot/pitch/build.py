"""Pitch taqdimotini yig'adi: src.html + app.js + ikonkalar + skrinshotlar -> bitta HTML.

    python build.py                 -> ../aqlli-svetofor-pitch.html (brauzerda ochiladigan to'liq fayl)
    python build.py fragment.html   -> qo'shimcha ravishda claude.ai Artifact uchun skeletsiz variant
"""
import base64
import sys
from pathlib import Path

HERE = Path(__file__).parent
STANDALONE = HERE.parent / "aqlli-svetofor-pitch.html"
FRAGMENT = Path(sys.argv[1]) if len(sys.argv) > 1 else None

SVG = ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
       'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{}</svg>')
ICONS = {
    "CLOCK": '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    "AMB": '<path d="M10 10H6M8 8v4M3 17V7a2 2 0 0 1 2-2h9v12M14 9h4l3 4v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
    "WALK": '<circle cx="13" cy="4" r="2"/><path d="M9 21l2-6 3 3v5M7 12l3-4 4 1 3 3M11 8l-1 6"/>',
    "EYE": '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    "CHIP": '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
    "LIGHT": '<rect x="8" y="2" width="8" height="20" rx="4"/><circle cx="12" cy="7" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="17" r="1.6"/>',
    "SCREEN": '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    "LOCK": '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    "WIFI": '<path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1.5"/>',
    "BULB": '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V17h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2z"/>',
    "CARS": '<path d="M5 17h14M6 17l1.5-5h9L18 17"/><circle cx="8" cy="17" r="2"/><circle cx="16" cy="17" r="2"/>',
    "STOP": '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
    "PLAY": '<path d="M7 4l13 8-13 8z"/>',
    "USERS": '<circle cx="9" cy="8" r="3.5"/><path d="M2 21a7 7 0 0 1 14 0"/><circle cx="17" cy="9" r="2.5"/><path d="M17 15a5 5 0 0 1 5 5"/>',
    "RAIN": '<path d="M17.5 15H7a4 4 0 1 1 .9-7.9A6 6 0 0 1 19 9a3 3 0 0 1-1.5 6z"/><path d="M8 19l-1 2M12 19l-1 2M16 19l-1 2"/>',
    "NOTE": '<path d="M4 6h16M4 11h16M4 16h10"/>',
    "MAP": '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
    "CHART": '<path d="M4 20V11M10 20V5M16 20v-6M2 20h20"/>',
    "FULL": '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    "LEFT": '<path d="M15 5l-7 7 7 7"/>',
    "RIGHT": '<path d="M9 5l7 7-7 7"/>',
}

html = (HERE / "src.html").read_text(encoding="utf-8")
html = html.replace("%%SCRIPT%%", (HERE / "app.js").read_text(encoding="utf-8"))
for k, v in ICONS.items():
    html = html.replace(f"%%I_{k}%%", SVG.format(v))
for name in ("monitoring", "simulyatsiya", "tahlil"):
    b64 = base64.b64encode((HERE / f"{name}.jpg").read_bytes()).decode()
    html = html.replace(f"%%IMG_{name}%%", "data:image/jpeg;base64," + b64)
left = [p for p in ("%%I_", "%%IMG_", "%%SCRIPT") if p in html]
if FRAGMENT:
    FRAGMENT.write_text(html, encoding="utf-8")

# To'liq HTML hujjat: title, shriftlar va uslublar <head> ga, slaydlar <body> ga
cut = html.index('<div class="viewport">')
head = html[:cut].replace('<meta name="claude:viewport-fit-sides" content="cover">\n', "")
page = ('<!doctype html>\n<html lang="uz">\n<head>\n<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
        '<style>[hidden]{display:none!important}</style>\n' + head + '</head>\n<body>\n' + html[cut:] + '</body>\n</html>\n')
STANDALONE.write_text(page, encoding="utf-8")
print("ok", len(page) // 1024, "KB ->", STANDALONE.name, "| qolgan belgilar:" if left else "", *left)
