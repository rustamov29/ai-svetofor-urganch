"""FastAPI server: simulyatsiya sikli, WebSocket oqimi, API va sayt."""
from __future__ import annotations

import asyncio
import csv
import io
import json
import os
import re
import secrets
import socket
import time
from concurrent.futures import ProcessPoolExecutor
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta

from fastapi import Body, FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from . import analytics, history
from .config import BENCHMARK_PATH, DEFAULT_ADMIN_PIN, FRONTEND_DIST, WEIGHTS_PATH, uz_now
from .db import DB, TABLES
from .network import NET
from .shadow import run_shadow
from .sim import WEATHER, Sim
from .vehicles import NORMAL_TYPES, PED_KINDS, VTYPE_INDEX, VTYPES, vtypes_meta

ADMIN_PIN = os.environ.get("ADMIN_PIN", DEFAULT_ADMIN_PIN)


class State:
    db: DB
    sim: Sim
    pool: ProcessPoolExecutor | None = None
    clients: dict[bool, set] = {False: set(), True: set()}
    speed = 1.0
    fast_day = False
    fast_target = 0
    life: dict[int, dict] = {}
    players: dict[str, dict] = {}
    cooldown: dict[str, float] = {}
    shadow_jobs = 0
    imp = (0.35, 0.17)


S = State()


# =============================================================== helpers
def now_str() -> str:
    return datetime.now().isoformat(timespec="seconds")


def code(node_idx: int) -> str:
    return NET.nodes[node_idx].code


def lan_urls(port: int = 8000) -> list[str]:
    ips = set()
    try:
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            if ip.startswith(("192.168.", "10.", "172.")):
                ips.add(ip)
    except OSError:
        pass
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ips.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    return [f"http://{ip}:{port}" for ip in sorted(ips)]


def load_imp() -> tuple[float, float]:
    imp_n, imp_r, _, _ = history.improvements()
    return imp_n, imp_r


def check_pin(pin: str | None) -> None:
    if pin != ADMIN_PIN:
        raise HTTPException(401, "Boshqaruv paneli PIN kodi noto'g'ri")


def model_info() -> dict:
    out = {}
    if WEIGHTS_PATH.exists():
        out["model"] = json.loads(WEIGHTS_PATH.read_text(encoding="utf-8"))
    if BENCHMARK_PATH.exists():
        out["benchmark"] = json.loads(BENCHMARK_PATH.read_text(encoding="utf-8"))
    return out


# ============================================================ sim setup
def apply_settings(sim: Sim) -> None:
    st = S.db.settings()
    sim.rush_target = int(float(st.get("rush_target", 120)))
    sim.demand_mult = float(st.get("demand_mult", 1.0))
    school = st.get("school_inter", "B1")
    if school in NET.code_to_node:
        sim.school_inter = NET.code_to_node[school]
    for row in S.db.intersections():
        sim.apply_params(NET.code_to_node[row["id"]], row)


def load_forecast(sim: Sim) -> None:
    d = sim.date_str
    if not S.db.one("SELECT 1 AS x FROM forecasts WHERE date=? LIMIT 1", (d,)):
        fc = analytics.forecast(S.db, d, sim.weather)
        if fc["inter"]:
            analytics.store_forecast(S.db, fc)
    ratios = analytics.forecast_ratios(S.db, d)
    sim.forecast = {(NET.code_to_node[c], h): r for (c, h), r in ratios.items()}


def new_sim() -> Sim:
    day, tod = uz_now()
    sim = Sim(seed=int(time.time()) % 100000, mode="ai", day=day, tod=tod)
    apply_settings(sim)
    load_forecast(sim)
    sim.hooks = {"trip": on_trip, "hour": on_hour, "day_end": on_day_end, "decision": on_decision}
    return sim


# ================================================================= hooks
def on_trip(sim: Sim, v, travel: float, delay: float) -> None:
    vt = VTYPES[v.vt]
    S.db.x("INSERT INTO trips (date, time, kind, vtype, origin, dest, travel, delay, stops, player) "
           "VALUES (?,?,?,?,?,?,?,?,?,?)",
           (sim.date_str, sim.clock(), "maxsus" if v.special else v.kind, vt.key, code(v.origin),
            code(v.dest), round(travel, 1), round(delay, 1), v.stops, v.name))
    if v.token and v.token in S.players:
        p = S.players[v.token]
        p.update(status="yetib keldi", travel=round(travel, 1), wait=round(v.wait, 1), stops=v.stops)
        S.db.x("UPDATE players SET status=?, travel=?, wait=?, stops=? WHERE token=?",
               ("yetib keldi", round(travel, 1), round(v.wait, 1), v.stops, v.token))
    if v.special and v.id in S.life:
        lf = S.life[v.id]
        lf["actual"] = round(travel, 1)
        lf["done_t"] = sim.t
        maybe_store_emergency(v.id)


def maybe_store_emergency(vid: int) -> None:
    lf = S.life.get(vid)
    if not lf or lf.get("stored") or lf.get("actual") is None:
        return
    if lf.get("fixed") is None and lf.get("fixed_pending"):
        return  # soya hisob tugashini kutamiz
    S.db.x("INSERT INTO emergencies (date, time, type, origin, dest, ai_time, fixed_time, source, caller) "
           "VALUES (?,?,?,?,?,?,?,?,?)",
           (lf["date"], lf["time"], lf["special"], lf["from"], lf["to"], lf["actual"], lf.get("fixed"),
            "simulyatsiya", lf.get("caller", "")))
    lf["stored"] = True


def on_hour(sim: Sim, d: str, hour: int, st) -> None:
    imp = S.imp[1] if sim.rush else S.imp[0]
    rows = []
    for ii in NET.inter_ids:
        veh = st.veh[ii]
        avg_d = st.delay[ii] / veh if veh else 0.0
        base = avg_d / max(0.4, 1 - imp) if sim.mode == "ai" else avg_d
        rows.append((d, hour, code(ii), "simulyatsiya", veh, st.ns[ii], st.ew[ii], round(avg_d, 1),
                     round(base, 1), st.maxq[ii], st.peds[ii],
                     round(st.pedwait[ii] / st.peds[ii], 1) if st.peds[ii] else 0.0, st.scr[ii], sim.weather))
    S.db.many("INSERT OR REPLACE INTO hourly_stats VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
    trips = st.trips
    avg_t = st.travel / trips if trips else 0.0
    avg_dl = st.tdelay / trips if trips else 0.0
    base = avg_dl / max(0.4, 1 - imp) if sim.mode == "ai" else avg_dl
    S.db.x("INSERT OR REPLACE INTO network_hourly VALUES (?,?,?,?,?,?,?,?,?,?,?)",
           (d, hour, "simulyatsiya", trips, round(avg_t, 1), round(avg_dl, 1), round(base, 1),
            st.players, st.bots, st.emerg, sim.weather))
    S.db.commit()


def on_day_end(sim: Sim, day_ord: int) -> None:
    d = date.fromordinal(day_ord).isoformat()
    load_forecast(sim)  # avval ertangi prognoz — hisobotdagi tavsiyalar unga tayanadi
    rep = analytics.daily(S.db, d)
    if not rep.get("empty"):
        analytics.save_report(S.db, "daily", d, rep)
    if S.fast_day:
        finish_fast_day(sim)


def on_decision(sim: Sim, rec: dict) -> None:
    S.db.x("INSERT INTO decisions (date, time, inter_id, phase, kind, reason) VALUES (?,?,?,?,?,?)",
           (rec["date"], rec["clock"], rec["inter"], rec["phase"], rec["kind"], rec["reason"]))


# ============================================================ fast day
def start_fast_day(sim: Sim) -> str:
    sim._flush_hour()
    target = sim.day + 1 if sim.tod > 3600 else sim.day
    clear_network(sim)
    sim.day = target
    sim.tod = 0.0
    sim.cur_hour = 0
    load_forecast(sim)
    S.fast_day = True
    S.fast_target = target
    return date.fromordinal(target).isoformat()


def finish_fast_day(sim: Sim) -> None:
    S.fast_day = False
    clear_network(sim)
    sim.day, sim.tod = uz_now()  # kun almashganda soat statistikasi allaqachon yozilgan
    sim.cur_hour = int(sim.tod // 3600)
    load_forecast(sim)


def clear_network(sim: Sim) -> None:
    for p in S.players.values():
        if p["vid"] in sim.vehicles:
            p["status"] = "bekor qilindi"
    sim.vehicles.clear()
    sim.link_q = [[] for _ in NET.links]
    sim.link_e = [[] for _ in NET.links]
    for dq in sim.pending.values():
        dq.clear()
    sim.peds = [[] for _ in NET.inter_ids]
    sim.emergencies.clear()
    S.life.clear()


# ============================================================== shadows
def schedule_shadow(vid: int, mode: str, on_done) -> bool:
    if S.pool is None or S.shadow_jobs >= 4 or S.fast_day:
        return False
    blob = S.sim.dumps()
    loop = asyncio.get_running_loop()
    S.shadow_jobs += 1
    fut = loop.run_in_executor(S.pool, run_shadow, blob, vid, mode)

    def done(f):
        S.shadow_jobs -= 1
        try:
            on_done(f.result())
        except Exception:  # noqa: BLE001 — soya hisob ixtiyoriy
            on_done(None)

    fut.add_done_callback(done)
    return True


def dispatch_special(vt_key: str, origin: int | None, dest: int | None, caller: str = "",
                     kind: str = "fon", name: str = "", token: str = "") -> dict:
    sim = S.sim
    if len(sim.emergencies) >= int(S.db.settings().get("max_emergencies", 3)):
        raise HTTPException(429, "Hozir yo'lda maxsus mashinalar yetarli, biroz kuting.")
    if origin is None:
        origin = sim.rng.choice(NET.term_ids)
    if dest is None or dest == origin:
        opp = {"N": "S", "S": "N", "E": "W", "W": "E"}[NET.nodes[origin].side]
        cands = [t for t in NET.term_ids if NET.nodes[t].side == opp]
        dest = sim.rng.choice(cands)
    vid = sim.spawn_vehicle(origin, dest, VTYPE_INDEX[vt_key], kind, name=name, token=token)
    if vid is None:
        raise HTTPException(409, "Marshrut topilmadi (yo'l yopiq bo'lishi mumkin).")
    vt = VTYPES[VTYPE_INDEX[vt_key]]
    lf = {"vid": vid, "vt": VTYPE_INDEX[vt_key], "name": vt.name, "icon": vt.icon, "special": vt.special,
          "from": code(origin), "to": code(dest), "from_name": NET.nodes[origin].name,
          "to_name": NET.nodes[dest].name, "start_t": sim.t, "date": sim.date_str, "time": sim.clock(),
          "fixed": None, "ai_pred": None, "actual": None, "caller": caller, "fixed_pending": False}
    S.life[vid] = lf

    def got_fixed(val):
        lf["fixed"] = round(val, 1) if val else None
        lf["fixed_pending"] = False
        maybe_store_emergency(vid)

    def got_ai(val):
        lf["ai_pred"] = round(val, 1) if val else None

    if sim.mode == "ai":
        lf["fixed_pending"] = schedule_shadow(vid, "fixed", got_fixed)
        schedule_shadow(vid, "ai", got_ai)
    return lf


# ============================================================== payload
def life_list() -> list[dict]:
    sim = S.sim
    out = []
    for vid, lf in list(S.life.items()):
        if lf.get("done_t") is not None and sim.t - lf["done_t"] > 45:
            S.life.pop(vid, None)
            continue
        el = (lf["actual"] if lf["actual"] is not None else sim.t - lf["start_t"])
        out.append({k: lf[k] for k in ("vid", "vt", "name", "icon", "special", "from", "to", "from_name",
                                         "to_name", "fixed", "ai_pred", "actual")} | {"elapsed": round(el, 1)})
    return out


def payload(lite: bool) -> str:
    sim = S.sim
    snap = sim.snapshot(lite=lite)
    snap["life"] = life_list()
    snap["speed"] = S.speed
    snap["fast"] = S.fast_day
    if not lite:
        snap["feed"] = list(sim.decisions)[-6:][::-1]
    return json.dumps(snap, ensure_ascii=False, separators=(",", ":"))


async def broadcast(lite: bool) -> None:
    clients = S.clients[lite]
    if not clients:
        return
    data = payload(lite)
    dead = []

    async def send(ws):
        try:
            await asyncio.wait_for(ws.send_text(data), timeout=1.0)
        except Exception:  # noqa: BLE001
            dead.append(ws)

    await asyncio.gather(*(send(ws) for ws in list(clients)))
    for ws in dead:
        clients.discard(ws)


async def sim_loop() -> None:
    loop_t = time.perf_counter()
    acc = 0.0
    acc_fast = 0.0
    last_full = last_lite = last_commit = 0.0
    while True:
        now = time.perf_counter()
        real = now - loop_t
        loop_t = now
        sim = S.sim
        try:
            if not sim.paused:
                if S.fast_day:
                    # 24 soat = 86400 s  →  120 s real vaqt (soniyasiga 720 simulyatsiya soniyasi)
                    acc_fast = min(acc_fast + min(real, 0.25) * 720.0, 400.0)
                    end = now + 0.08
                    while S.fast_day and acc_fast >= 1.0 and time.perf_counter() < end:
                        sim.tick(1.0)
                        acc_fast -= 1.0
                else:
                    acc_fast = 0.0
                    if S.speed == 1.0:
                        # ×1 tezlikda soat O'zbekiston vaqtiga bog'langan (pauza yoki tezlatishdan keyin qaytadi)
                        day, tod = uz_now()
                        if abs((day - sim.day) * 86400.0 + tod - sim.tod) > 5.0:
                            sim.set_clock(day, tod)
                            acc = 0.0
                    acc += min(real, 0.25) * S.speed
                    n = 0
                    while acc >= 0.5 and n < 60:
                        sim.tick(0.5)
                        acc -= 0.5
                        n += 1
            if now - last_full >= (0.25 if S.fast_day else 0.1):
                last_full = now
                await broadcast(False)
            if now - last_lite >= 0.5:
                last_lite = now
                await broadcast(True)
            if now - last_commit >= 2.0:
                last_commit = now
                S.db.commit()
        except Exception as exc:  # noqa: BLE001 — sikl to'xtamasligi kerak
            print("sim_loop xato:", repr(exc))
        await asyncio.sleep(0.012)


# ================================================================ lifespan
@asynccontextmanager
async def lifespan(app: FastAPI):
    S.db = DB()
    # Tezkor Cloudflare tunnel manzili har safar yangilanadi — eskisi QR'da qolib ketmasin
    if "trycloudflare.com" in S.db.settings().get("public_url", ""):
        S.db.set_setting("public_url", "")
    if not S.db.one("SELECT 1 AS x FROM hourly_stats WHERE source='sintetik' LIMIT 1"):
        print("Sintetik tarix yaratilmoqda (90 kun)...")
        history.generate(S.db)
    S.imp = load_imp()
    S.sim = new_sim()
    try:
        S.pool = ProcessPoolExecutor(max_workers=2)
    except (OSError, NotImplementedError):
        S.pool = None
    task = asyncio.create_task(sim_loop())
    print("Aqlli svetofor tayyor. Sayt: http://localhost:8000  |  Telefonlar uchun:", ", ".join(lan_urls()))
    yield
    task.cancel()
    S.db.commit()
    if S.pool:
        S.pool.shutdown(wait=False, cancel_futures=True)


app = FastAPI(title="Aqlli svetofor — Urganch", lifespan=lifespan)
# Sayt boshqa domenda bo'lsa (masalan Vercel), brauzer API'ga murojaat qila olsin.
# ALLOWED_ORIGINS="https://ai-svetofor.vercel.app" kabi vergul bilan; bo'sh bo'lsa — hammaga ruxsat.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "*").split(",") if o.strip()] or ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ===================================================================== API
@app.get("/api/meta")
def api_meta():
    st = S.db.settings()
    meta = NET.meta()
    meta.update({
        "vtypes": vtypes_meta(),
        "normal_types": NORMAL_TYPES,
        "ped_kinds": [{"key": k, "name": v[2]} for k, v in PED_KINDS.items()],
        "terminals": [{"idx": t, "code": code(t), "name": NET.nodes[t].name, "side": NET.nodes[t].side}
                      for t in NET.term_ids],
        "intersections": S.db.intersections(),
        "public_url": st.get("public_url", ""),
        "lan_urls": lan_urls(),
        "special_cooldown": float(st.get("special_cooldown", 60)),
        "school_inter": st.get("school_inter", "B1"),
        "weathers": {k: v["uz"] for k, v in WEATHER.items()},
        "model": model_info(),
    })
    return meta


@app.get("/api/explain/{inter}")
async def api_explain(inter: str):
    if inter not in NET.code_to_node or NET.nodes[NET.code_to_node[inter]].kind != "inter":
        raise HTTPException(404, "Chorraha topilmadi")
    return S.sim.explain(NET.code_to_node[inter])


@app.get("/api/decisions")
async def api_decisions(limit: int = 30, inter: str | None = None):
    items = list(S.sim.decisions)
    if inter:
        items = [d for d in items if d["inter"] == inter]
    return items[-limit:][::-1]


@app.post("/api/control/{action}")
async def api_control(action: str, body: dict = Body(default={})):
    sim = S.sim
    if S.fast_day and action not in ("speed",):
        raise HTTPException(409, "Tezlashtirilgan kun rejimi ishlayapti, tugashini kuting.")
    if action == "weather":
        w = body.get("w", "quruq")
        if w not in WEATHER:
            raise HTTPException(400, "Noma'lum ob-havo")
        sim.set_weather(w)
        sim.log_decision(sim.school_inter, sim.signals[sim.school_inter].phase,
                         f"Ob-havo: {WEATHER[w]['uz']}. AI tezlik, sariq va umumiy qizil oraliqni moslashtirdi.",
                         "stsenariy")
    elif action == "rush":
        sim.rush = bool(body.get("on"))
        sim.log_decision(NET.code_to_node["B2"], sim.signals[NET.code_to_node["B2"]].phase,
                         "🚗 Tirbandlik rejimi " + ("yoqildi: oqim 30% oshdi, mashinalar kam bo'lsa botlar "
                                                     "qo'shiladi." if sim.rush else "o'chirildi."), "stsenariy")
    elif action == "school":
        sim.school_out()
    elif action == "accident":
        li = body.get("link")
        res = sim.add_accident(int(li) if li is not None else None, float(body.get("duration", 300)))
        if res is None:
            raise HTTPException(409, "Avariya qo'shib bo'lmadi")
        return {"ok": True, "link": res}
    elif action == "clear_accidents":
        sim.clear_accidents()
    elif action == "speed":
        S.speed = float(min(10.0, max(0.5, float(body.get("x", 1)))))
    elif action == "fastday":
        d = start_fast_day(sim)
        return {"ok": True, "date": d}
    elif action == "emergency":
        o = body.get("from")
        de = body.get("to")
        lf = dispatch_special(body.get("type", "tez"),
                              NET.code_to_node.get(o) if o else None,
                              NET.code_to_node.get(de) if de else None, caller="Ekran")
        return {"ok": True, "life": lf}
    else:
        raise HTTPException(404, "Noma'lum buyruq")
    return {"ok": True}


# ---------------------------------------------------------------- players
NAME_RE = re.compile(r"[^\w\s'\-.ʻʼ’]", re.UNICODE)


@app.post("/api/join")
async def api_join(body: dict = Body(...)):
    sim = S.sim
    if S.fast_day:
        raise HTTPException(409, "Hozir \"bir kun 2 daqiqada\" rejimi ishlayapti. 2 daqiqadan so'ng qayta urinib ko'ring.")
    st = S.db.settings()
    active = sum(1 for v in sim.vehicles.values() if v.kind == "player")
    if active >= int(st.get("max_players", 80)):
        raise HTTPException(429, "Hozir yo'lda o'yinchilar juda ko'p, birozdan so'ng urinib ko'ring.")
    name = NAME_RE.sub("", str(body.get("name", "")).strip())[:18] or "Mehmon"
    vt_key = body.get("vtype", "cobalt")
    if vt_key not in VTYPE_INDEX:
        raise HTTPException(400, "Noma'lum transport turi")
    o = NET.code_to_node.get(body.get("from") or "")
    de = NET.code_to_node.get(body.get("to") or "")
    if o is None or NET.nodes[o].kind != "term":
        o = sim.rng.choice(NET.term_ids)
    if de is None or de == o or NET.nodes[de].kind != "term":
        de = sim._pick_dest(o)
    token = secrets.token_urlsafe(9)
    vt = VTYPES[VTYPE_INDEX[vt_key]]
    if vt.special:
        S.cooldown[token] = time.time()
        lf = dispatch_special(vt_key, o, de, caller=name, kind="player", name=name, token=token)
        vid = lf["vid"]
    else:
        vid = sim.spawn_vehicle(o, de, VTYPE_INDEX[vt_key], "player", name=name, token=token)
        if vid is None:
            raise HTTPException(409, "Marshrut topilmadi, boshqa yo'nalishni tanlang.")
    p = {"token": token, "name": name, "vtype": vt_key, "vid": vid, "from": code(o), "to": code(de),
         "from_name": NET.nodes[o].name, "to_name": NET.nodes[de].name, "status": "yo'lda",
         "created": now_str(), "fixed": None, "fixed_pending": False, "travel": None}
    S.players[token] = p
    S.db.x("INSERT INTO players (token, name, vtype, created_at, vehicle_id, origin, dest, status) "
           "VALUES (?,?,?,?,?,?,?,?)", (token, name, vt_key, p["created"], vid, p["from"], p["to"], "yo'lda"))
    if not vt.special and sim.mode == "ai":
        def got_fixed(val):
            p["fixed"] = round(val, 1) if val else None
            p["fixed_pending"] = False
            S.db.x("UPDATE players SET fixed_travel=? WHERE token=?", (p["fixed"], token))
        p["fixed_pending"] = schedule_shadow(vid, "fixed", got_fixed)
    elif vt.special:
        p["special"] = True
    return {"token": token, "vid": vid, "player": p}


@app.get("/api/player/{token}")
async def api_player(token: str):
    p = S.players.get(token)
    if not p:
        raise HTTPException(404, "O'yinchi topilmadi (server qayta ishga tushgan bo'lishi mumkin)")
    sim = S.sim
    v = sim.vehicles.get(p["vid"])
    out = dict(p)
    if p["status"] == "bekor qilindi":
        return out
    if v is not None:
        link = NET.links[v.link]
        nxt = link.to if link.approach else None
        out.update({
            "status": "kirishda kutmoqda" if v.ri < 0 else "yo'lda",
            "elapsed": round(sim.t - v.t0, 1),
            "street": link.name,
            "speed": round(v.v * 3.6),
            "wait": round(v.wait, 1),
            "stops": v.stops,
            "progress": round(max(0, v.ri) / max(1, len(v.route) - 1), 2),
            "next_inter": code(nxt) if nxt is not None else None,
            "light": sim.signals[nxt].approach_state(link.approach) if nxt is not None else None,
        })
    else:
        fin = sim.finished.get(p["vid"])
        if fin:
            out.update({"status": "yetib keldi", "travel": fin["travel"], "wait": fin["wait"],
                        "stops": fin["stops"]})
            lf = S.life.get(p["vid"])
            if lf:
                out["fixed"] = lf.get("fixed")
            if out.get("fixed") and out["travel"]:
                out["saved"] = round(out["fixed"] - out["travel"], 1)
    cd = float(S.db.settings().get("special_cooldown", 60))
    out["special_wait"] = max(0.0, round(cd - (time.time() - S.cooldown.get(token, 0)), 1))
    return out


@app.post("/api/player/{token}/special")
async def api_player_special(token: str, body: dict = Body(...)):
    p = S.players.get(token)
    if not p:
        raise HTTPException(404, "O'yinchi topilmadi")
    vt_key = body.get("type", "tez")
    if vt_key not in VTYPE_INDEX or not VTYPES[VTYPE_INDEX[vt_key]].special:
        raise HTTPException(400, "Bu maxsus xizmat emas")
    cd = float(S.db.settings().get("special_cooldown", 60))
    left = cd - (time.time() - S.cooldown.get(token, 0))
    if left > 0:
        raise HTTPException(429, f"Keyingi chaqiruvgacha {left:.0f} s kuting.")
    S.cooldown[token] = time.time()
    lf = dispatch_special(vt_key, None, None, caller=p["name"])
    return {"ok": True, "life": lf}


# -------------------------------------------------------------- analytics
@app.get("/api/analytics/available")
async def api_available():
    out = analytics.available(S.db)
    out["today"] = S.sim.date_str
    return out


@app.get("/api/analytics/daily")
def api_daily(d: str | None = None):
    d = d or S.sim.date_str
    cached = S.db.one("SELECT data FROM reports WHERE kind='daily' AND period=?", (d,))
    if cached:
        return json.loads(cached["data"])
    rep = analytics.daily(S.db, d)
    if rep.get("complete") and rep.get("source") == "sintetik":
        analytics.save_report(S.db, "daily", d, rep)
    return rep


@app.get("/api/analytics/monthly")
def api_monthly(m: str | None = None):
    return analytics.monthly(S.db, m or S.sim.date_str[:7])


@app.get("/api/analytics/forecast")
def api_forecast(d: str | None = None):
    d = d or S.sim.date_str
    if not S.db.one("SELECT 1 AS x FROM forecasts WHERE date=? LIMIT 1", (d,)):
        fc = analytics.forecast(S.db, d, S.sim.weather)
        if fc["inter"]:
            analytics.store_forecast(S.db, fc)
    rows = S.db.q("SELECT hour, inter_id, ns, ew FROM forecasts WHERE date=? ORDER BY hour", (d,))
    totals = {}
    by_inter = {}
    for r in rows:
        totals[r["hour"]] = totals.get(r["hour"], 0) + r["ns"] + r["ew"]
        by_inter.setdefault(r["inter_id"], []).append({"hour": r["hour"], "ns": r["ns"], "ew": r["ew"]})
    actual = {r["hour"]: r["v"] for r in S.db.q(
        "SELECT hour, SUM(vehicles) AS v FROM hourly_stats WHERE date=? GROUP BY hour", (d,))}
    acc = S.db.settings().get(f"fc_accuracy_{d}")
    return {"date": d, "accuracy": float(acc) if acc else None,
            "series": [{"hour": h, "label": f"{h:02d}:00", "forecast": round(totals.get(h, 0)),
                        "actual": actual.get(h)} for h in range(24)],
            "inters": by_inter, "plan": analytics.plan(S.db, d)}


@app.get("/api/model")
def api_model():
    return model_info()


# ------------------------------------------------------------------ admin
@app.get("/api/admin/overview")
async def admin_overview(x_admin_pin: str | None = Header(default=None)):
    check_pin(x_admin_pin)
    sim = S.sim
    return {"counts": S.db.table_counts(), "settings": S.db.settings(), "paused": sim.paused,
            "mode": sim.mode, "speed": S.speed, "date": sim.date_str, "clock": sim.clock(),
            "players_online": sum(1 for v in sim.vehicles.values() if v.kind == "player"),
            "shadow_jobs": S.shadow_jobs, "lan_urls": lan_urls(), "model": model_info()}


@app.put("/api/admin/settings")
async def admin_settings(body: dict = Body(...), x_admin_pin: str | None = Header(default=None)):
    check_pin(x_admin_pin)
    for k, v in body.items():
        if k.startswith("fc_"):
            continue
        S.db.set_setting(k, v)
    apply_settings(S.sim)
    return S.db.settings()


@app.get("/api/admin/intersections")
def admin_inters(x_admin_pin: str | None = Header(default=None)):
    check_pin(x_admin_pin)
    return S.db.intersections()


@app.put("/api/admin/intersections/{inter}")
async def admin_inter_update(inter: str, body: dict = Body(...), x_admin_pin: str | None = Header(default=None)):
    check_pin(x_admin_pin)
    allowed = ["min_green", "max_green", "yellow", "all_red", "max_red", "scramble_threshold", "ped_ext_max",
               "school", "note"]
    sets = {k: body[k] for k in allowed if k in body}
    if not sets:
        raise HTTPException(400, "O'zgartirish yo'q")
    if sets.get("min_green") is not None and float(sets["min_green"]) < 5:
        raise HTTPException(400, "Eng qisqa yashil 5 s dan kam bo'lmasligi kerak (xavfsizlik).")
    if sets.get("yellow") is not None and float(sets["yellow"]) < 3:
        raise HTTPException(400, "Sariq 3 s dan kam bo'lmasligi kerak (xavfsizlik).")
    cols = ", ".join(f"{k}=?" for k in sets)
    S.db.x(f"UPDATE intersections SET {cols} WHERE id=?", (*sets.values(), inter))
    if sets.get("school"):
        S.db.x("UPDATE intersections SET school=0 WHERE id<>?", (inter,))
        S.db.set_setting("school_inter", inter)
    S.db.commit()
    apply_settings(S.sim)
    return S.db.one("SELECT * FROM intersections WHERE id=?", (inter,))


@app.get("/api/admin/table/{name}")
def admin_table(name: str, limit: int = 100, offset: int = 0, x_admin_pin: str | None = Header(default=None)):
    check_pin(x_admin_pin)
    if name not in TABLES:
        raise HTTPException(404, "Jadval topilmadi")
    order = {"hourly_stats": "date DESC, hour DESC", "network_hourly": "date DESC, hour DESC",
             "forecasts": "date DESC, hour", "reports": "period DESC", "settings": "key",
             "intersections": "id", "players": "created_at DESC"}.get(name, "id DESC")
    rows = S.db.q(f"SELECT * FROM {name} ORDER BY {order} LIMIT ? OFFSET ?", (min(limit, 500), offset))
    if name == "reports":
        for r in rows:
            r["data"] = (r["data"] or "")[:200] + "…"
    total = S.db.one(f"SELECT COUNT(*) AS n FROM {name}")["n"]
    return {"rows": rows, "total": total}


@app.get("/api/admin/export/{name}.csv")
def admin_export(name: str, pin: str | None = None):
    check_pin(pin)
    if name not in TABLES:
        raise HTTPException(404, "Jadval topilmadi")
    rows = S.db.q(f"SELECT * FROM {name}")
    buf = io.StringIO()
    if rows:
        w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f"attachment; filename={name}.csv"})


@app.post("/api/admin/{action}")
async def admin_action(action: str, body: dict = Body(default={}), x_admin_pin: str | None = Header(default=None)):
    check_pin(x_admin_pin)
    sim = S.sim
    if action == "pause":
        sim.paused = True
    elif action == "resume":
        sim.paused = False
    elif action == "reset":
        S.fast_day = False
        clear_network(sim)
        S.sim = new_sim()
    elif action == "clear_players":
        for vid in [v.id for v in sim.vehicles.values() if v.kind == "player"]:
            v = sim.vehicles.pop(vid)
            for lst in (sim.link_q[v.link], sim.link_e[v.link]):
                if vid in lst:
                    lst.remove(vid)
            for dq in sim.pending.values():
                if vid in dq:
                    dq.remove(vid)
            sim.emergencies.pop(vid, None)
        S.players.clear()
    elif action == "mode":
        mode = body.get("mode", "ai")
        if mode not in ("ai", "fixed"):
            raise HTTPException(400, "Rejim: ai yoki fixed")
        sim.set_mode(mode)
    elif action == "regen_history":
        history.clear_synthetic(S.db)
        # sintetik tarix simulyatsiya yozgan kunlarni bosib ketmasin
        first_sim = S.db.one("SELECT MIN(date) AS d FROM hourly_stats WHERE source='simulyatsiya'")["d"]
        end = date.fromisoformat(first_sim) if first_sim else date.today()
        history.generate(S.db, end=end - timedelta(days=1))
        load_forecast(sim)
    elif action == "recompute":
        S.db.x("DELETE FROM reports")
        S.db.x("DELETE FROM forecasts")
        S.db.commit()
        load_forecast(sim)
    else:
        raise HTTPException(404, "Noma'lum amal")
    return {"ok": True}


# -------------------------------------------------------------- websocket
@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    await ws.accept()
    lite = ws.query_params.get("lite") == "1"
    S.clients[lite].add(ws)
    try:
        while True:
            await ws.receive_text()  # mijozdan faqat "ping"
    except WebSocketDisconnect:
        pass
    finally:
        S.clients[lite].discard(ws)


# ------------------------------------------------------------------- site
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        f = FRONTEND_DIST / path
        if path and f.is_file():
            return FileResponse(f)
        return FileResponse(FRONTEND_DIST / "index.html")
else:
    @app.get("/", include_in_schema=False)
    def no_front():
        return JSONResponse({"xabar": "Frontend hali yig'ilmagan: frontend papkasida `npm run build` bajaring."})
