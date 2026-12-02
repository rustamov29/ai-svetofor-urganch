"""Saytni internet orqali ochish: server + Cloudflare tunnel.

    python internet.py   (backend papkasidan)

Tunnel bergan https://....trycloudflare.com manzil boshqaruv panelidagi
"Ommaviy manzil" sozlamasiga yoziladi, shuning uchun QR istalgan tarmoqdan
(mobil internet ham) ishlaydigan manzilni ko'rsatadi. To'xtatish: Ctrl+C.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

from app.config import DEFAULT_ADMIN_PIN

PORT = int(os.environ.get("PORT", "8000"))
LOCAL = f"http://127.0.0.1:{PORT}"
PIN = os.environ.get("ADMIN_PIN", DEFAULT_ADMIN_PIN)
URL_RE = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")
CLOUDFLARED_PATHS = (r"C:\Program Files (x86)\cloudflared\cloudflared.exe",
                     r"C:\Program Files\cloudflared\cloudflared.exe")


def find_cloudflared() -> str | None:
    exe = shutil.which("cloudflared")
    if exe:
        return exe
    return next((p for p in CLOUDFLARED_PATHS if Path(p).exists()), None)


def wait_server(timeout: float = 90) -> bool:
    end = time.time() + timeout
    while time.time() < end:
        try:
            urllib.request.urlopen(LOCAL + "/api/meta", timeout=2)
            return True
        except OSError:
            time.sleep(0.5)
    return False


def set_public_url(url: str) -> None:
    req = urllib.request.Request(
        LOCAL + "/api/admin/settings", method="PUT",
        data=json.dumps({"public_url": url}).encode(),
        headers={"Content-Type": "application/json", "X-Admin-Pin": PIN})
    urllib.request.urlopen(req, timeout=5)


def main() -> None:
    exe = find_cloudflared()
    if not exe:
        print("cloudflared topilmadi. O'rnatish: winget install Cloudflare.cloudflared")
        sys.exit(1)
    here = Path(__file__).parent
    server = None
    if not wait_server(timeout=1):  # server allaqachon ishlayotgan bo'lsa, unga faqat tunnel ulanadi
        server = subprocess.Popen([sys.executable, str(here / "run.py")], cwd=here)
    tunnel = None
    opened = False
    try:
        if not wait_server():
            print("Server ishga tushmadi.")
            return
        # Tunnel uzilsa (internet uzilishi va h.k.) qayta ulanadi; QR yangi manzilni o'zi oladi
        while server is None or server.poll() is None:
            print("Internet tunnel ochilmoqda...")
            tunnel = subprocess.Popen(
                [exe, "tunnel", "--no-autoupdate", "--url", f"http://localhost:{PORT}"],
                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
            url = None
            for line in tunnel.stderr:
                url = url or (m.group(0) if (m := URL_RE.search(line)) else None)
                if url and "Registered tunnel connection" in line:
                    break
            if url and tunnel.poll() is None:
                set_public_url(url)
                print("\n" + "=" * 64)
                print(f"  Internet manzil: {url}")
                print(f"  Telefonlar QR orqali istalgan tarmoqdan kiradi: {url}/join")
                print("  Katta ekran: http://localhost:%d/simulyatsiya" % PORT)
                print("  To'xtatish: Ctrl+C")
                print("=" * 64 + "\n")
                if not opened and not os.environ.get("NO_BROWSER"):
                    webbrowser.open(f"http://localhost:{PORT}/simulyatsiya")
                opened = True
                for _ in tunnel.stderr:  # loglarni o'qib turamiz, aks holda bufer to'lib tunnel qotadi
                    pass
            tunnel.wait()
            print("Tunnel uzildi. 5 soniyadan keyin qayta ulanadi...")
            time.sleep(5)
    except KeyboardInterrupt:
        pass
    finally:
        try:
            set_public_url("")
        except OSError:
            pass
        for p in (tunnel, server):
            if p and p.poll() is None:
                p.terminate()


if __name__ == "__main__":
    main()
