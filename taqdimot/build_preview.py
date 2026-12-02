"""Slaydlarni bitta preview.html sahifasiga yig'adi (faqat ko'rib chiqish uchun)."""
import json
from pathlib import Path

ROOT = Path(__file__).parent
deck = json.loads((ROOT / "project" / "deck.json").read_text(encoding="utf-8"))
css = """
* { margin: 0 }
body { font: 32px/1.2 sans-serif; background:#555; zoom: 0.4; }
body > section { width: 1920px !important; height: 1080px !important; overflow: hidden !important; box-sizing: border-box !important; position: relative; isolation: isolate; margin-bottom: 40px; }
section[hidden], aside, noscript { display: none !important }
h1 { font-size: 96px; font-weight: 600 }
h2 { font-size: 64px; font-weight: 600 }
h3 { font-size: 44px; font-weight: 600 }
p, li, h1, h2, h3, td, th { overflow-wrap: break-word; text-wrap: pretty }
table { width: 100%; border-collapse: separate; border-spacing: 0; border: solid #0003; border-width: 2px 0 0 2px }
th, td { padding: .35em .6em; text-align: left; border: solid #0003; border-width: 0 2px 2px 0 }
x-shape, x-icon, x-embed { display: block }
x-icon { background: currentColor; border-radius: 12px; opacity: .35; }
x-shape { min-height: 8px; }
*, *::before, *::after { animation: none !important; transition: none !important; }
"""
fonts = "".join(f'<link rel="stylesheet" href="{f["href"]}">' for f in deck["faces"].values() if "href" in f)
slides = "\n".join((ROOT / "project" / "slides" / f"{sid}.html").read_text(encoding="utf-8") for sid in deck["order"])
html = f"""<!doctype html><html><head><meta charset="utf-8"><title>preview</title>{fonts}
<style>{css}</style><link rel="stylesheet" href="project/deck.css"></head><body>{slides}
<script>
document.querySelectorAll('.fragment').forEach(e => e.classList.add('visible'));
document.querySelectorAll('*').forEach(el => {{
  const p = el.parentElement; if (!p) return;
  const cs = getComputedStyle(p);
  if (cs.display === 'flex' && cs.flexDirection === 'column' && parseFloat(getComputedStyle(el).flexGrow) > 0) el.style.minHeight = '0';
}});
</script></body></html>"""
(ROOT / "preview.html").write_text(html, encoding="utf-8")
print("ok", len(deck["order"]), "slides")
