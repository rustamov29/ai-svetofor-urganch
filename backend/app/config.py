"""Paths and global constants."""
from datetime import datetime, timedelta, timezone
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent
DATA_DIR = BACKEND_DIR / "data"
MODELS_DIR = BACKEND_DIR / "models"
DB_PATH = DATA_DIR / "svetofor.db"
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"

WEIGHTS_PATH = MODELS_DIR / "controller_weights.json"
BENCHMARK_PATH = MODELS_DIR / "benchmark.json"

HISTORY_DAYS = 90          # sintetik tarix uzunligi (kun)
UZ_TZ = timezone(timedelta(hours=5))   # O'zbekiston vaqti (UTC+5, yozgi vaqt yo'q)
DEFAULT_ADMIN_PIN = "2026"


def uz_now() -> tuple[int, float]:
    """Hozirgi O'zbekiston sanasi (ordinal) va kun boshidan o'tgan soniyalar."""
    n = datetime.now(UZ_TZ)
    return n.date().toordinal(), n.hour * 3600 + n.minute * 60 + n.second + n.microsecond / 1e6

DATA_DIR.mkdir(parents=True, exist_ok=True)
MODELS_DIR.mkdir(parents=True, exist_ok=True)
