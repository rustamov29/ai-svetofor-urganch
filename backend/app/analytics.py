"""AI tahlil: kunlik va oylik hisobotlar, ertangi kun uchun oqim prognozi va AI rejasi."""
from __future__ import annotations

import json
from datetime import date, datetime, timedelta

import numpy as np

from .network import INTERSECTION_DATA, PHASE_UZ

INTER_CODES = [c for c, *_ in INTERSECTION_DATA]
INTER_NAMES = {c: n for c, _r, _c, n, *_ in INTERSECTION_DATA}
WEATHER_UZ = {"quruq": "quruq", "yomgir": "yomg'irli", "qor": "qorli"}
WEEKDAYS_UZ = ["dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba", "yakshanba"]
MONTHS_UZ = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr",
             "oktabr", "noyabr", "dekabr"]


def _d(s: str) -> date:
    return date.fromisoformat(s)


def fmt_int(n) -> str:
    return f"{int(n or 0):,}".replace(",", " ")


def fmt_date(s: str) -> str:
    d = _d(s)
    return f"{d.day}-{MONTHS_UZ[d.month - 1]}, {WEEKDAYS_UZ[d.weekday()]}"


# ================================================================ forecast
def _features(d: date, h: int, lag24: float, lag168: float, rain: float, scale: float) -> list[float]:
    f = [0.0] * 24
    f[h] = 1.0
    wd = d.weekday()
    dt = [1.0 if wd < 5 else 0.0, 1.0 if wd == 5 else 0.0, 1.0 if wd == 6 else 0.0]
    wk = [0.0] * 24
    if wd >= 5:
        wk[h] = 1.0
    return f + dt + wk + [rain, lag24 / scale, lag168 / scale, 1.0]


def _ridge(X: np.ndarray, y: np.ndarray, alpha: float = 1.0) -> np.ndarray:
    A = X.T @ X + alpha * np.eye(X.shape[1])
    return np.linalg.solve(A, X.T @ y)


def forecast(db, target: str, weather: str = "quruq") -> dict:
    """Ertangi (target) kun uchun har bir chorraha va soat bo'yicha oqim prognozi."""
    tgt = _d(target)
    rows = db.q("SELECT date, hour, inter_id, ns_flow, ew_flow, weather FROM hourly_stats WHERE date < ?",
                (target,))
    data: dict[str, dict] = {c: {} for c in INTER_CODES}
    for r in rows:
        if r["inter_id"] in data:
            data[r["inter_id"]][(r["date"], r["hour"])] = (r["ns_flow"], r["ew_flow"], r["weather"])
    out: dict = {"date": target, "inter": {}, "accuracy": None}
    errs = []
    rain_t = 1.0 if weather != "quruq" else 0.0
    for code in INTER_CODES:
        series = data[code]
        if len(series) < 24 * 14:
            continue
        dates = sorted({_d(k[0]) for k in series})
        scale = max(1.0, max(v[0] + v[1] for v in series.values()))
        preds = {}
        for di, name in ((0, "ns"), (1, "ew")):
            def val(dd: date, h: int):
                v = series.get((dd.isoformat(), h))
                return None if v is None else v[di]
            X, y, is_test = [], [], []
            last7 = dates[-7]
            for dd in dates[7:]:
                for h in range(24):
                    cur = val(dd, h)
                    l168 = val(dd - timedelta(days=7), h)
                    if cur is None or l168 is None:
                        continue
                    l24 = val(dd - timedelta(days=1), h)
                    l24 = l168 if l24 is None else l24
                    rain = 1.0 if series[(dd.isoformat(), h)][2] != "quruq" else 0.0
                    X.append(_features(dd, h, l24, l168, rain, scale))
                    y.append(cur)
                    is_test.append(dd >= last7)
            if len(X) < 100:
                continue
            X, y, mask = np.array(X), np.array(y, dtype=float), np.array(is_test)
            w_tr = _ridge(X[~mask], y[~mask])
            pt = X[mask] @ w_tr
            ok = y[mask] > 20
            if ok.any():
                errs.append(float(np.mean(np.abs(pt[ok] - y[mask][ok]) / y[mask][ok])))
            w = _ridge(X, y)
            p = []
            for h in range(24):
                l168 = val(tgt - timedelta(days=7), h) or 0.0
                l24 = val(tgt - timedelta(days=1), h)
                l24 = l168 if l24 is None else l24
                p.append(max(0.0, float(np.array(_features(tgt, h, l24, l168, rain_t, scale)) @ w)))
            preds[name] = p
        if "ns" in preds and "ew" in preds:
            out["inter"][code] = preds
    if errs:
        out["accuracy"] = round(max(0.0, 100.0 * (1 - float(np.mean(errs)))), 1)
    return out


def store_forecast(db, fc: dict) -> None:
    rows = []
    for code, p in fc["inter"].items():
        for h in range(24):
            rows.append((fc["date"], h, code, round(p["ns"][h], 1), round(p["ew"][h], 1)))
    db.many("INSERT OR REPLACE INTO forecasts VALUES (?,?,?,?,?)", rows)
    db.set_setting(f"fc_accuracy_{fc['date']}", fc.get("accuracy") or "")
    db.commit()


def forecast_ratios(db, target: str) -> dict[tuple[str, int], float]:
    out = {}
    for r in db.q("SELECT hour, inter_id, ns, ew FROM forecasts WHERE date=?", (target,)):
        tot = r["ns"] + r["ew"]
        if tot > 0:
            out[(r["inter_id"], r["hour"])] = r["ns"] / tot
    return out


def plan(db, target: str, base_max: float = 60.0) -> list[dict]:
    """Prognoz asosida AI rejasi: har bir chorraha uchun cho'qqi soatlardagi maksimal yashil."""
    rows = db.q("SELECT hour, inter_id, ns, ew FROM forecasts WHERE date=? ORDER BY inter_id, hour", (target,))
    by = {}
    for r in rows:
        by.setdefault(r["inter_id"], []).append(r)
    out = []
    for code in INTER_CODES:
        rs = by.get(code)
        if not rs:
            continue
        peak = max(rs, key=lambda r: r["ns"] + r["ew"])
        tot = peak["ns"] + peak["ew"]
        ratio = peak["ns"] / tot if tot else 0.5
        out.append({
            "inter": code, "name": INTER_NAMES.get(code, code), "peak_hour": peak["hour"],
            "peak_flow": round(tot), "ns_share": round(ratio * 100),
            "max_green_ns": round(base_max * (0.75 + 0.5 * ratio)),
            "max_green_ew": round(base_max * (0.75 + 0.5 * (1 - ratio))),
            "heavy": "NS" if ratio >= 0.5 else "EW",
        })
    return out


# ================================================================== daily
def daily(db, d: str) -> dict:
    rows = db.q("SELECT * FROM hourly_stats WHERE date=? ORDER BY hour", (d,))
    if not rows:
        return {"date": d, "empty": True}
    net = db.q("SELECT * FROM network_hourly WHERE date=? ORDER BY hour", (d,))
    ems = db.q("SELECT * FROM emergencies WHERE date=? ORDER BY time", (d,))
    fc = db.q("SELECT hour, SUM(ns + ew) AS f FROM forecasts WHERE date=? GROUP BY hour", (d,))
    fc_by = {r["hour"]: r["f"] for r in fc}
    sources = {r["source"] for r in rows}
    hours: dict[int, dict] = {}
    inters: dict[str, dict] = {}
    for r in rows:
        h = hours.setdefault(r["hour"], {"hour": r["hour"], "vehicles": 0, "dw": 0.0, "bw": 0.0,
                                         "peds": 0, "pw": 0.0})
        h["vehicles"] += r["vehicles"]
        h["dw"] += r["avg_delay"] * r["vehicles"]
        h["bw"] += r["base_delay"] * r["vehicles"]
        h["peds"] += r["peds"]
        h["pw"] += r["avg_ped_wait"] * r["peds"]
        it = inters.setdefault(r["inter_id"], {"inter": r["inter_id"], "name": INTER_NAMES.get(r["inter_id"], ""),
                                               "vehicles": 0, "dw": 0.0, "bw": 0.0, "max_queue": 0,
                                               "peds": 0, "scrambles": 0, "peak": (0, 0)})
        it["vehicles"] += r["vehicles"]
        it["dw"] += r["avg_delay"] * r["vehicles"]
        it["bw"] += r["base_delay"] * r["vehicles"]
        it["max_queue"] = max(it["max_queue"], r["max_queue"])
        it["peds"] += r["peds"]
        it["scrambles"] += r["scrambles"]
        if r["avg_delay"] > it["peak"][1] and r["vehicles"] > 50:
            it["peak"] = (r["hour"], r["avg_delay"])
    series = []
    for h in sorted(hours):
        x = hours[h]
        v = max(1, x["vehicles"])
        series.append({"hour": h, "label": f"{h:02d}:00", "vehicles": x["vehicles"],
                       "avg_delay": round(x["dw"] / v, 1), "base_delay": round(x["bw"] / v, 1),
                       "peds": x["peds"], "ped_wait": round(x["pw"] / max(1, x["peds"]), 1),
                       "forecast": round(fc_by[h]) if h in fc_by else None})
    inter_rows = []
    for code in INTER_CODES:
        it = inters.get(code)
        if not it:
            continue
        v = max(1, it["vehicles"])
        inter_rows.append({"inter": code, "name": it["name"], "vehicles": it["vehicles"],
                           "avg_delay": round(it["dw"] / v, 1), "base_delay": round(it["bw"] / v, 1),
                           "max_queue": it["max_queue"], "peds": it["peds"], "scrambles": it["scrambles"],
                           "peak_hour": it["peak"][0]})
    tot_v = sum(s["vehicles"] for s in series)
    avg_d = sum(s["avg_delay"] * s["vehicles"] for s in series) / max(1, tot_v)
    avg_b = sum(s["base_delay"] * s["vehicles"] for s in series) / max(1, tot_v)
    trips = sum(n["trips"] for n in net)
    saved_h = sum(n["trips"] * max(0.0, n["base_delay"] - n["avg_delay"]) for n in net) / 3600.0
    peds = sum(s["peds"] for s in series)
    pw = sum(s["ped_wait"] * s["peds"] for s in series) / max(1, peds)
    peak = max(series, key=lambda s: s["vehicles"])
    worst = max(inter_rows, key=lambda r: r["avg_delay"]) if inter_rows else None
    weather = rows[0]["weather"]
    em_ai = [e["ai_time"] for e in ems if e["ai_time"]]
    em_fx = [e["fixed_time"] for e in ems if e["fixed_time"]]
    em = {"count": len(ems),
          "avg_ai": round(sum(em_ai) / len(em_ai), 1) if em_ai else None,
          "avg_fixed": round(sum(em_fx) / len(em_fx), 1) if em_fx else None,
          "list": ems[-12:]}
    imp = 100 * (1 - avg_d / avg_b) if avg_b else 0.0
    kpi = {"vehicles": tot_v, "trips": trips, "avg_delay": round(avg_d, 1), "base_delay": round(avg_b, 1),
           "improvement": round(imp, 1), "saved_hours": round(saved_h, 1), "peds": peds,
           "ped_wait": round(pw, 1), "scrambles": sum(r["scrambles"] for r in inter_rows),
           "peak_hour": peak["hour"], "worst": worst["inter"] if worst else None, "weather": weather,
           "players": sum(n["players"] for n in net), "bots": sum(n["bots"] for n in net)}
    tomorrow = (_d(d) + timedelta(days=1)).isoformat()
    recs = recommendations(db, kpi, inter_rows, em, tomorrow)
    source = "sintetik" if sources == {"sintetik"} else ("simulyatsiya" if sources == {"simulyatsiya"} else "aralash")
    return {"date": d, "date_uz": fmt_date(d), "source": source, "complete": len(series) == 24,
            "kpi": kpi, "series": series, "inters": inter_rows, "emergencies": em,
            "recommendations": recs, "summary": daily_summary(d, kpi, em, worst)}


def daily_summary(d: str, k: dict, em: dict, worst: dict | None) -> str:
    parts = [f"{fmt_date(d).capitalize()} ({WEATHER_UZ.get(k['weather'], k['weather'])} kun): "
             f"9 ta chorrahadan {fmt_int(k['vehicles'])} marta mashina o'tdi, taxminan {fmt_int(k['trips'])} ta safar."]
    parts.append(f"Eng gavjum soat — {k['peak_hour']:02d}:00.")
    if k["base_delay"]:
        parts.append(f"AI boshqaruvida chorrahadagi o'rtacha kechikish {k['avg_delay']} s, oddiy svetofor bilan "
                     f"taxminan {k['base_delay']} s bo'lardi ({k['improvement']:.0f}% kam). Haydovchilar jami "
                     f"~{k['saved_hours']:.0f} soat vaqt tejadi.")
    if worst:
        parts.append(f"Eng qiyin chorraha — {worst['inter']} ({worst['name']}), o'rtacha {worst['avg_delay']} s.")
    if em["count"]:
        line = f"Maxsus xizmatlar {em['count']} marta chaqirildi"
        if em["avg_ai"] and em["avg_fixed"]:
            line += (f": AI yashil koridori bilan o'rtacha {em['avg_ai']:.0f} s da yetib bordi "
                     f"(oddiy svetoforda ~{em['avg_fixed']:.0f} s)")
        parts.append(line + ".")
    parts.append(f"{fmt_int(k['peds'])} piyoda o'tdi, o'rtacha kutish {k['ped_wait']} s; hammaga piyoda yo'li "
                 f"{k['scrambles']} marta yoqildi.")
    return " ".join(parts)


def recommendations(db, k: dict, inters: list[dict], em: dict, tomorrow: str) -> list[str]:
    recs = []
    pl = {p["inter"]: p for p in plan(db, tomorrow)}
    for r in sorted(inters, key=lambda r: -r["avg_delay"])[:2]:
        p = pl.get(r["inter"])
        if p:
            heavy = PHASE_UZ[p["heavy"]]
            mg = p["max_green_ns"] if p["heavy"] == "NS" else p["max_green_ew"]
            recs.append(f"{r['inter']} ({r['name']}): bugun o'rtacha {r['avg_delay']} s kechikish. Ertaga "
                        f"{p['peak_hour']:02d}:00 da cho'qqi kutilmoqda ({p['peak_flow']} mashina/soat, "
                        f"{heavy} {p['ns_share'] if p['heavy'] == 'NS' else 100 - p['ns_share']}%) — AI shu "
                        f"yo'nalishga maksimal yashilni {mg} s qilib oldindan sozlaydi.")
        else:
            recs.append(f"{r['inter']} ({r['name']}): o'rtacha {r['avg_delay']} s kechikish, eng uzun navbat "
                        f"{r['max_queue']} ta mashina — kuzatuvda.")
    busy_peds = [r for r in inters if r["scrambles"] >= 5]
    if busy_peds:
        r = max(busy_peds, key=lambda r: r["scrambles"])
        recs.append(f"{r['inter']} chorrahada piyodalar ko'p ({r['peds']} ta): hammaga piyoda yo'li "
                    f"{r['scrambles']} marta ishladi — bu yerga diagonal o'tish chizig'ini chizish tavsiya etiladi.")
    if em["avg_ai"] and em["avg_fixed"] and em["avg_fixed"] > em["avg_ai"]:
        recs.append(f"Maxsus xizmatlar uchun yashil koridor o'rtacha {em['avg_fixed'] - em['avg_ai']:.0f} s "
                    f"tejadi — 103 bilan integratsiya qilish tavsiya etiladi.")
    if k["weather"] != "quruq":
        recs.append("Yomon ob-havo: sariq va umumiy qizil oraliq avtomatik uzaytirildi, piyodalarga ko'proq vaqt berildi.")
    return recs


# ================================================================ monthly
def monthly(db, month: str) -> dict:
    rows = db.q("""SELECT date, SUM(vehicles) AS vehicles,
                          SUM(avg_delay * vehicles) / MAX(1, SUM(vehicles)) AS avg_delay,
                          SUM(base_delay * vehicles) / MAX(1, SUM(vehicles)) AS base_delay,
                          SUM(peds) AS peds, SUM(scrambles) AS scrambles, MAX(weather) AS weather,
                          COUNT(DISTINCT hour) AS hours, MIN(source) AS source
                   FROM hourly_stats WHERE substr(date, 1, 7) = ? GROUP BY date ORDER BY date""", (month,))
    if not rows:
        return {"month": month, "empty": True}
    net = {r["date"]: r for r in db.q(
        """SELECT date, SUM(trips) AS trips, SUM(trips * MAX(0, base_delay - avg_delay)) / 3600.0 AS saved
           FROM network_hourly WHERE substr(date, 1, 7) = ? GROUP BY date""", (month,))}
    ems = {r["date"]: r for r in db.q(
        """SELECT date, COUNT(*) AS n, AVG(ai_time) AS ai, AVG(fixed_time) AS fx
           FROM emergencies WHERE substr(date, 1, 7) = ? GROUP BY date""", (month,))}
    days = []
    for r in rows:
        n = net.get(r["date"], {})
        e = ems.get(r["date"], {})
        days.append({"date": r["date"], "day": int(r["date"][8:]), "weekday": _d(r["date"]).weekday(),
                     "vehicles": r["vehicles"], "avg_delay": round(r["avg_delay"], 1),
                     "base_delay": round(r["base_delay"], 1), "peds": r["peds"], "weather": r["weather"],
                     "trips": n.get("trips", 0), "saved_hours": round(n.get("saved") or 0, 1),
                     "emergencies": e.get("n", 0), "em_ai": round(e["ai"], 1) if e.get("ai") else None,
                     "em_fixed": round(e["fx"], 1) if e.get("fx") else None, "complete": r["hours"] == 24,
                     "source": r["source"]})

    def avg(lst, key):
        lst = [x[key] for x in lst if x[key] is not None]
        return round(sum(lst) / len(lst), 1) if lst else None

    full = [x for x in days if x["complete"]] or days
    wk = [x for x in full if x["weekday"] < 5]
    we = [x for x in full if x["weekday"] >= 5]
    dry = [x for x in full if x["weather"] == "quruq"]
    wet = [x for x in full if x["weather"] != "quruq"]
    inter_rows = db.q("""SELECT inter_id, SUM(vehicles) AS vehicles,
                                SUM(avg_delay * vehicles) / MAX(1, SUM(vehicles)) AS avg_delay
                         FROM hourly_stats WHERE substr(date, 1, 7) = ? GROUP BY inter_id
                         ORDER BY avg_delay DESC""", (month,))
    tops = [{"inter": r["inter_id"], "name": INTER_NAMES.get(r["inter_id"], ""), "vehicles": r["vehicles"],
             "avg_delay": round(r["avg_delay"], 1)} for r in inter_rows]
    total_saved = sum(x["saved_hours"] for x in days)
    em_n = sum(x["emergencies"] for x in days)
    kpi = {"days": len(days), "vehicles": sum(x["vehicles"] for x in days),
           "trips": sum(x["trips"] for x in days), "avg_delay": avg(full, "avg_delay"),
           "base_delay": avg(full, "base_delay"), "saved_hours": round(total_saved),
           "emergencies": em_n, "em_ai": avg([x for x in days if x["em_ai"]], "em_ai"),
           "em_fixed": avg([x for x in days if x["em_fixed"]], "em_fixed"),
           "weekday_delay": avg(wk, "avg_delay"), "weekend_delay": avg(we, "avg_delay"),
           "dry_delay": avg(dry, "avg_delay"), "wet_delay": avg(wet, "avg_delay"),
           "wet_days": len(wet), "weekday_vehicles": avg(wk, "vehicles"), "weekend_vehicles": avg(we, "vehicles")}
    y, m = month.split("-")
    summary = [f"{y}-yil {MONTHS_UZ[int(m) - 1]}: {len(days)} kunlik ma'lumot."]
    if kpi["avg_delay"] and kpi["base_delay"]:
        summary.append(f"O'rtacha kechikish {kpi['avg_delay']} s (oddiy svetofor bilan ~{kpi['base_delay']} s). "
                       f"AI boshqaruvi oy davomida haydovchilarga ~{fmt_int(kpi['saved_hours'])} soat tejadi.")
    if kpi["weekday_delay"] and kpi["weekend_delay"]:
        summary.append(f"Ish kunlari kechikish {kpi['weekday_delay']} s, dam olish kunlari {kpi['weekend_delay']} s.")
    if kpi["wet_delay"] and kpi["dry_delay"]:
        diff = 100 * (kpi["wet_delay"] / kpi["dry_delay"] - 1)
        summary.append(f"{kpi['wet_days']} ta yomg'irli/qorli kunda kechikish {diff:.0f}% yuqori bo'ldi.")
    if tops:
        summary.append(f"Eng qiyin chorraha — {tops[0]['inter']} ({tops[0]['name']}).")
    if em_n and kpi["em_ai"] and kpi["em_fixed"]:
        summary.append(f"Maxsus xizmatlar {em_n} marta chaqirildi, o'rtacha {kpi['em_ai']:.0f} s da yetib bordi "
                       f"(oddiy svetoforda ~{kpi['em_fixed']:.0f} s).")
    return {"month": month, "days": days, "kpi": kpi, "inters": tops, "summary": " ".join(summary)}


def available(db) -> dict:
    r = db.one("SELECT MIN(date) AS a, MAX(date) AS b FROM hourly_stats")
    months = [x["m"] for x in db.q("SELECT DISTINCT substr(date, 1, 7) AS m FROM hourly_stats ORDER BY m")]
    return {"min": r["a"], "max": r["b"], "months": months}


def save_report(db, kind: str, period: str, data: dict) -> None:
    db.x("INSERT OR REPLACE INTO reports VALUES (?,?,?,?)",
         (kind, period, datetime.now().isoformat(timespec="seconds"), json.dumps(data, ensure_ascii=False)))
    db.commit()
