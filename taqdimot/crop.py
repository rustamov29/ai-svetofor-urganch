"""Taqdimot uchun skrinshotlarni kesib, taqdimot papkasiga PNG qilib saqlaydi."""
import sys
from pathlib import Path

from PIL import Image

SRC = Path(sys.argv[1])
OUT = Path(__file__).parent / "img"
OUT.mkdir(exist_ok=True)

JOBS = [
    # (manba fayl nomi, (chap, yuqori, o'ng, past), natija)
    ("mcp-Claude_Browser-blob-1796152135262-imqv3a.jpg", None, "sim-page.png"),
    ("mcp-Claude_Browser-blob-1796152153078-v5xto2.png", None, "sim-detail.png"),
    ("mcp-Claude_Browser-blob-1796152188386-8db7g6.jpg", (272, 50, 508, 460), "life-timer.png"),
    ("mcp-Claude_Browser-blob-1796152188386-8db7g6.jpg", (530, 70, 778, 460), "comms-feed.png"),
    ("mcp-Claude_Browser-blob-1796152207198-dgdbzc.jpg", (12, 78, 778, 460), "monitoring.png"),
    ("mcp-Claude_Browser-blob-1796152226857-uoygv0.jpg", (12, 16, 778, 460), "analytics.png"),
    ("mcp-Claude_Browser-blob-1796152281122-g7fd4c.jpg", (236, 8, 556, 460), "phone-drive.png"),
]
for name, box, out in JOBS:
    p = SRC / name
    if not p.exists():
        print("YO'Q:", name)
        continue
    im = Image.open(p).convert("RGB")
    if box:
        im = im.crop(box)
    im.save(OUT / out, optimize=True)
    print(out, im.size)
