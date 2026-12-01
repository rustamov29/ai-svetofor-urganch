"""Sintetik tarix: haqiqiy ma'lumot hali yo'qligi sababli Urganchga xos qonuniyatlar
(cho'qqi soatlar, dam olish kunlari, yomg'irli/qorli kunlar) asosida 90 kunlik namuna
ma'lumot yaratiladi. Bazada source='sintetik' deb belgilanadi va saytda ham shunday ko'rsatiladi.
Keyinchalik o'rniga CODD/kameralarning haqiqiy ma'lumoti ulanadi."""
from __future__ import annotations

import json
import math
import random
from datetime import date, timedelta

from .config import BENCHMARK_PATH, HISTORY_DAYS
from .network import INTERSECTION_DATA
from .sim import PED_PROFILE, PROFILE

PEAK_VOL = {"A1": 520, "A2": 760, "A3": 520, "B1": 560, "B2": 880, "B3": 560,
            "C1": 780, "C2": 1000, "C3": 780}
CAPACITY = {"A1": 1300, "A2": 1450, "A3": 1300, "B1": 1350, "B2": 1550, "B3": 1350,
            "C1": 1450, "C2": 1650, "C3": 1450}
PEAK_PEDS = {"A1": 150, "A2": 190, "A3": 150, "B1": 200, "B2": 260, "B3": 180,
             "C1": 190, "C2": 260, "C3": 190}
RAIN_P = {9: 0.05, 10: 0.12, 11: 0.18, 12: 0.2, 1: 0.2, 2: 0.18, 3: 0.15}
SNOW_P = {12: 0.07, 1: 0.1, 2: 0.06}
EM_TYPES = [("103", 0.6), ("101", 0.15), ("102", 0.18), ("104", 0.07)]
TERMS = [f"T{s}{i}" for s in "NSWE" for i in range(3)]


def improvements() -> tuple[float, float, float, float]:
    """Benchmarkdan: oddiy va tirbandlik vaqtidagi yaxshilanish, tez yordam vaqtlari."""
    imp_n, imp_r, em_fixed, em_ai = 0.35, 0.17, 110.0, 72.0
    if BENCHMARK_PATH.exists():
        try:
            b = json.loads(BENCHMARK_PATH.read_text(encoding="utf-8"))
            normal = [s["improvement"] for s in b["scenarios"] if "tirbandlik" not in s["scenario"]]
            rush = [s["improvement"] for s in b["scenarios"] if "tirbandlik" in s["scenario"]]
            if normal:
                imp_n = max(0.0, sum(normal) / len(normal) / 100)
            if rush:
                imp_r = max(0.0, sum(rush) / len(rush) / 100)
            if b.get("emergency"):
                em_fixed = sum(e["fixed"] for e in b["emergency"]) / len(b["emergency"])
                em_ai = sum(e["ai"] for e in b["emergency"]) / len(b["emergency"])
        except (ValueError, KeyError, OSError):
            pass
    return imp_n, imp_r, em_fixed, em_ai


def day_weather(d: date, rng: random.Random) -> str:
    r = rng.random()
    if r < SNOW_P.get(d.month, 0.0):
        return "qor"
    if r < SNOW_P.get(d.month, 0.0) + RAIN_P.get(d.month, 0.03):
        return "yomgir"
    return "quruq"


def ns_share(code: str, hour: int) -> float:
    morning, evening = 7 <= hour <= 9, 17 <= hour <= 19
    if code in ("A2", "B2"):
        return 0.64 if morning else (0.6 if evening else 0.56)
    if code in ("C1", "C3"):
        return 0.4 if (morning or evening) else 0.44
    if code == "C2":
        return 0.55 if morning else 0.5
    return 0.5


def delay_model(x: float, weather: str, imp_n: float, imp_r: float, rng: random.Random) -> tuple[float, float]:
    # simulyatsiyadagi o'lchov bilan bir xil masshtab: chorrahada to'xtab turgan vaqt (s / mashina)
    d = 3.2 + 12.0 * x ** 3
    if weather == "yomgir":
        d *= 1.25
    elif weather == "qor":
        d *= 1.5
    d *= math.exp(rng.gauss(0, 0.1))
    blend = min(1.0, max(0.0, (x - 0.6) / 0.3))
    imp = imp_n * (1 - blend) + imp_r * blend
    return d, d / max(0.4, 1.0 - imp)


def generate(db, end: date | None = None, days: int = HISTORY_DAYS, seed: int = 2026) -> int:
    end = end or (date.today() - timedelta(days=1))
    rng = random.Random(seed)
    imp_n, imp_r, em_fixed, em_ai = improvements()
    hs_rows, net_rows, em_rows = [], [], []
    for k in range(days, 0, -1):
        d = end - timedelta(days=k - 1)
        ds = d.isoformat()
        wd = d.weekday()
        dayf = 1.0 if wd < 5 else (0.85 if wd == 5 else 0.7)
        weather = day_weather(d, rng)
        wvol = {"quruq": 1.0, "yomgir": 0.95, "qor": 0.85}[weather]
        wped = {"quruq": 1.0, "yomgir": 0.7, "qor": 0.6}[weather]
        em_hours: dict[int, int] = {}
        for _ in range(max(0, int(rng.gauss(6, 2)))):
            h = min(23, max(0, int(rng.gauss(14, 5))))
            em_hours[h] = em_hours.get(h, 0) + 1
            typ = rng.choices([t for t, _ in EM_TYPES], [w for _, w in EM_TYPES])[0]
            o, de = rng.sample(TERMS, 2)
            f = em_fixed * math.exp(rng.gauss(0, 0.18))
            a = min(f * 0.95, em_ai * math.exp(rng.gauss(0, 0.15)))
            em_rows.append((ds, f"{h:02d}:{rng.randint(0, 59):02d}", typ, o, de, round(a, 1), round(f, 1), "sintetik"))
        for h in range(24):
            tot_pass = 0
            dsum = bsum = 0.0
            for code, *_ in INTERSECTION_DATA:
                vol = PEAK_VOL[code] * PROFILE[h] * dayf * wvol * math.exp(rng.gauss(0, 0.07))
                x = vol / CAPACITY[code]
                share = ns_share(code, h) + rng.gauss(0, 0.02)
                ns = int(vol * share)
                ew = int(vol) - ns
                d_ai, d_base = delay_model(x, weather, imp_n, imp_r, rng)
                peds = int(PEAK_PEDS[code] * PED_PROFILE[h] * dayf * wped * math.exp(rng.gauss(0, 0.12)))
                pw = max(3.0, 6.0 + 6.0 * x + rng.gauss(0, 1.0))
                scr = int(peds / 120) if peds > 150 else 0
                maxq = int(2 + 20 * x * x * rng.uniform(0.7, 1.3))
                hs_rows.append((ds, h, code, "sintetik", int(vol), ns, ew, round(d_ai, 1), round(d_base, 1),
                                maxq, peds, round(max(5.0, pw), 1), scr, weather))
                tot_pass += int(vol)
                dsum += d_ai * vol
                bsum += d_base * vol
            # safar boshiga kechikish (sekinlashish ham kiradi) simulyatsiyada chorrahadagi to'xtashdan ~7.5 barobar katta
            trips = int(tot_pass / 3.1)
            avg_d = dsum / max(1, tot_pass) * 7.5
            avg_b = bsum / max(1, tot_pass) * 7.5
            net_rows.append((ds, h, "sintetik", trips, round(55 + avg_d, 1), round(avg_d, 1), round(avg_b, 1),
                             0, 0, em_hours.get(h, 0), weather))
    db.many("INSERT OR REPLACE INTO hourly_stats VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", hs_rows)
    db.many("INSERT OR REPLACE INTO network_hourly VALUES (?,?,?,?,?,?,?,?,?,?,?)", net_rows)
    db.many("INSERT INTO emergencies (date, time, type, origin, dest, ai_time, fixed_time, source) "
            "VALUES (?,?,?,?,?,?,?,?)", em_rows)
    db.commit()
    return len(hs_rows)


def clear_synthetic(db) -> None:
    db.x("DELETE FROM hourly_stats WHERE source='sintetik'")
    db.x("DELETE FROM network_hourly WHERE source='sintetik'")
    db.x("DELETE FROM emergencies WHERE source='sintetik'")
    db.x("DELETE FROM reports")
    db.x("DELETE FROM forecasts")
    db.commit()
