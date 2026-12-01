"""Paths and global constants."""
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
START_HOUR = 7.5           # simulyatsiya 07:30 dan boshlanadi
DEFAULT_ADMIN_PIN = "2026"

DATA_DIR.mkdir(parents=True, exist_ok=True)
MODELS_DIR.mkdir(parents=True, exist_ok=True)
