"""Svetofor boshqaruvi: signal holatlari, oddiy (qat'iy vaqtli) va AI boshqaruvchi.

AI boshqaruvchi 3 qatlamdan iborat:
  1. Xavfsizlik qatlami (Signal): eng qisqa yashil, sariq, umumiy qizil,
     piyodalar o'tib bo'lguncha kutish, hech kim max_red dan ortiq kutmasligi.
  2. Adaptiv qatlam: har bir faza uchun ball (navbat, kutish, piyodalar,
     qo'shni chorrahalardan keladigan oqim, prognoz).
  3. O'rganilgan og'irliklar (train.py): ballar qanday tortilishini
     simulyatsiyada o'zi topadi.
"""
from __future__ import annotations

import json
import math

from .config import WEIGHTS_PATH
from .network import PHASE_OF_APPROACH, PHASE_UZ, SIDE_UZ
from .vehicles import VTYPES

DEFAULT_PARAMS = {
    "min_green": 7.0,
    "max_green": 60.0,
    "yellow": 3.0,
    "all_red": 2.0,
    "max_red": 90.0,
    "scramble_threshold": 10,
    "ped_ext_max": 12.0,
}

DEFAULT_WEIGHTS = {
    "w_queue": 1.0,      # navbatdagi mashina
    "w_wait": 0.3,       # kutish vaqti (har 30 s uchun)
    "w_approach": 0.4,   # yaqinlashayotgan mashina
    "w_pred": 0.5,       # qo'shni chorrahadan kelishi kutilayotgan
    "w_block": 0.8,      # oldingi ko'cha to'lgan bo'lsa jarima (navbat ulushi)
    "w_ped": 0.5,        # kutayotgan piyoda
    "w_pedwait": 1.0,    # piyodaning kutish vaqti (har 30 s uchun)
    "w_scramble": 0.8,   # hammaga piyoda yo'li
    "hyst": 0.3,         # tez-tez almashmaslik uchun
    "margin": 3.0,
    "min_press": 12.0,   # bosim bo'yicha almashtirishdan oldingi eng qisqa yashil
    "gap": 3.0,          # yashildan foydalanilmayotganini aniqlash (s)
    "w_forecast": 2.0,   # prognoz bo'yicha moyillik
}

VEHICLE_PHASES = ("NS", "EW")


def load_weights() -> dict:
    w = dict(DEFAULT_WEIGHTS)
    if WEIGHTS_PATH.exists():
        try:
            saved = json.loads(WEIGHTS_PATH.read_text(encoding="utf-8"))
            w.update({k: float(v) for k, v in saved.get("weights", {}).items() if k in w})
        except (ValueError, OSError):
            pass
    return w


class Signal:
    """Bitta chorrahaning signal holati (xavfsizlik qatlami)."""

    __slots__ = ("inter", "phase", "stage", "t", "green_t", "next", "ending", "ext",
                 "last_green_end", "params", "ext_logged", "emergency_hold", "weather_extra")

    def __init__(self, inter: int, params: dict, phase: str = "NS") -> None:
        self.inter = inter
        self.phase = phase
        self.stage = "G"
        self.t = 0.0
        self.green_t = 0.0
        self.next = phase
        self.ending = False
        self.ext = 0.0
        self.last_green_end = {"NS": 0.0, "EW": 0.0, "PED": 0.0}
        self.params = params
        self.ext_logged = False
        self.emergency_hold = False
        self.weather_extra = 0.0

    def approach_state(self, ap: str) -> str:
        if self.phase == "PED" or PHASE_OF_APPROACH[ap] != self.phase:
            return "R"
        return self.stage

    def walk_ok(self, side: str) -> bool:
        if self.stage != "G" or self.ending:
            return False
        if self.phase == "PED":
            return True
        if side in ("D1", "D2"):
            return False
        return (self.phase == "EW" and side in ("N", "S")) or (self.phase == "NS" and side in ("E", "W"))

    def begin_switch(self, nxt: str, now: float) -> None:
        if self.stage != "G" or nxt == self.phase:
            return
        self.next = nxt
        self.ending = True
        self.last_green_end[self.phase] = now
        self.stage = "R" if self.phase == "PED" else "Y"
        self.t = 0.0
        self.ext = 0.0
        self.ext_logged = False

    def update(self, dt: float, now: float, peds_busy, log) -> None:
        self.t += dt
        if self.stage == "G":
            self.green_t += dt
            return
        if self.stage == "Y":
            if self.t >= self.params["yellow"] + self.weather_extra:
                self.stage = "R"
                self.t = 0.0
            return
        # umumiy qizil: piyodalar o'tib bo'lishini kutish (sekin piyoda uzaytirish)
        if self.t < self.params["all_red"] + self.weather_extra:
            return
        busy_kind = peds_busy(self.inter, self.next)
        cap = 6.0 if self.emergency_hold else self.params["ped_ext_max"]
        if busy_kind and self.ext < cap:
            self.ext += dt
            if not self.ext_logged and busy_kind in ("keksa", "aravacha", "bola"):
                who = {"keksa": "Keksa piyoda", "aravacha": "Nogironlik aravachasidagi piyoda",
                       "bola": "Bola"}[busy_kind]
                log(self.inter, self.phase,
                    f"{who} hali o'tib ulgurmadi — mashinalarga yashil berish kechiktirildi "
                    f"(piyodani himoya qilish, {cap:.0f} s gacha).", "piyoda")
                self.ext_logged = True
            return
        self.phase = self.next
        self.stage = "G"
        self.t = 0.0
        self.green_t = 0.0
        self.ending = False
        self.ext = 0.0


class FixedController:
    """Oddiy svetofor: qat'iy vaqtli 2 fazali reja (taqqoslash uchun)."""

    mode = "fixed"

    def __init__(self, inter: int, main_ns: bool) -> None:
        self.inter = inter
        self.plan = {"NS": 35.0, "EW": 25.0} if main_ns else {"NS": 30.0, "EW": 30.0}

    def step(self, sim, sig: Signal, now: float) -> None:
        if sig.stage != "G":
            return
        if sig.phase == "PED":
            sig.begin_switch("NS", now)
            return
        g = self.plan[sig.phase]
        if sig.green_t >= g - 5.0:
            sig.ending = True  # piyodalar uchun "o'tmang" miltillaydi
        if sig.green_t >= g:
            sig.begin_switch("EW" if sig.phase == "NS" else "NS", now)


class AIController:
    """Adaptiv AI boshqaruvchi (o'rganilgan og'irliklar bilan)."""

    mode = "ai"

    def __init__(self, inter: int, weights: dict) -> None:
        self.inter = inter
        self.w = weights
        self.next_eval = 0.0
        self.last_scores: dict[str, float] = {}
        self.last_reason = "Simulyatsiya boshlandi."
        self.last_inputs: dict = {}

    # ------------------------------------------------------------- scoring
    def scores(self, sim, sig: Signal) -> tuple[dict, dict]:
        w = self.w
        inp = sim.inter_inputs(self.inter)
        fc_ratio = sim.forecast_ratio(self.inter)
        sc: dict[str, float] = {}
        for ph in VEHICLE_PHASES:
            aps = ("N", "S") if ph == "NS" else ("E", "W")
            peds_sides = ("E", "W") if ph == "NS" else ("N", "S")
            s = 0.0
            for ap in aps:
                a = inp["ap"][ap]
                block = w["w_block"] * a["q"] if a["blocked"] else 0.0
                s += (w["w_queue"] * a["q"] + w["w_wait"] * a["wait"] / 30.0 +
                      w["w_approach"] * (a["n"] - a["q"]) + w["w_pred"] * a["pred"] - block)
            for side in peds_sides:
                p = inp["peds"][side]
                s += w["w_ped"] * p["n"] + w["w_pedwait"] * p["maxw"] / 30.0
            bias = (fc_ratio - 0.5) * 2.0 * w["w_forecast"]
            s += bias if ph == "NS" else -bias
            sc[ph] = s
        total_peds = inp["ped_total"]
        thr = sig.params["scramble_threshold"]
        if total_peds >= thr or (inp["diag_wait"] > 0 and inp["ped_maxw"] > 60 and total_peds >= 3):
            sc["PED"] = w["w_scramble"] * total_peds * (1.0 + inp["ped_maxw"] / 60.0)
        else:
            sc["PED"] = -math.inf
        return sc, inp

    def max_green(self, sim, sig: Signal, phase: str) -> float:
        base = sig.params["max_green"]
        if phase == "PED":
            return 25.0
        r = sim.forecast_ratio(self.inter)
        r = r if phase == "NS" else 1.0 - r
        return base * (0.75 + 0.5 * r)

    # ------------------------------------------------------------ decision
    def step(self, sim, sig: Signal, now: float) -> None:
        if sig.stage != "G":
            return
        em = sim.emergency_request(self.inter)
        if em:
            ap, prio, vid, dist = em
            target = PHASE_OF_APPROACH[ap]
            if prio >= 2:
                sig.emergency_hold = True
                if target != sig.phase and sig.green_t >= 4.0:
                    vt = VTYPES[sim.vehicles[vid].vt]
                    self._switch(sim, sig, target, now,
                                 f"{vt.icon} {vt.name} {dist:.0f} m uzoqlikda, {SIDE_UZ[ap]} tomondan "
                                 f"kelmoqda — yashil koridor ochildi, navbat oldindan bo'shatilmoqda.",
                                 "favqulodda")
                return
        sig.emergency_hold = False
        if now < self.next_eval:
            return
        self.next_eval = now + 1.0
        sc, inp = self.scores(sim, sig)
        self.last_scores = sc
        self.last_inputs = inp
        cur = sig.phase
        min_g = 10.0 if cur == "PED" else sig.params["min_green"]
        if sig.green_t < min_g:
            return
        # adolat qoidasi: hech kim max_red dan ortiq kutmasin
        for ap, a in inp["ap"].items():
            ph = PHASE_OF_APPROACH[ap]
            if ph != cur and a["q"] > 0 and now - sig.last_green_end[ph] > sig.params["max_red"]:
                self._switch(sim, sig, ph, now,
                             f"Adolat qoidasi: {SIDE_UZ[ap]} tomoni {now - sig.last_green_end[ph]:.0f} s "
                             f"qizilda turdi ({a['q']} ta mashina) — navbat berildi.", "adolat")
                return
        if cur == "PED":
            if inp["ped_total"] == 0 or sig.green_t >= self.max_green(sim, sig, "PED"):
                best = max(VEHICLE_PHASES, key=lambda p: sc[p])
                self._switch(sim, sig, best, now, self._reason(best, sc, inp, sim), "oqim")
            return
        others = [p for p in sc if p != cur and sc[p] > 0.5]
        if not others:
            return  # boshqa tomonda hech kim kutmayapti — yashil davom etadi
        nxt = max(others, key=lambda p: sc[p])
        aps = ("N", "S") if cur == "NS" else ("E", "W")
        using = sum(inp["ap"][a]["close"] for a in aps)
        if using == 0:
            self._switch(sim, sig, nxt, now,
                         f"{PHASE_UZ[cur].capitalize()} yashilidan hech kim foydalanmayapti. "
                         + self._reason(nxt, sc, inp, sim), "oqim")
        elif sig.green_t >= self.w["min_press"] and \
                sc[nxt] > sc.get(cur, 0.0) * (1 + self.w["hyst"]) + self.w["margin"]:
            self._switch(sim, sig, nxt, now, self._reason(nxt, sc, inp, sim), "oqim")
        elif sig.green_t >= self.max_green(sim, sig, cur):
            self._switch(sim, sig, nxt, now,
                         f"{PHASE_UZ[cur].capitalize()} yashili eng uzoq chegaraga yetdi "
                         f"({sig.green_t:.0f} s). " + self._reason(nxt, sc, inp, sim), "chegara")

    def _switch(self, sim, sig: Signal, nxt: str, now: float, reason: str, kind: str) -> None:
        sig.begin_switch(nxt, now)
        self.last_reason = reason
        sim.log_decision(self.inter, nxt, reason, kind)

    def _reason(self, ph: str, sc: dict, inp: dict, sim) -> str:
        if ph == "PED":
            return (f"{inp['ped_total']} ta piyoda kutmoqda (shulardan {inp['diag_wait']} tasi "
                    f"diagonal o'tmoqchi, eng uzoq kutish {inp['ped_maxw']:.0f} s) — barcha "
                    f"yo'nalishda piyodalarga yo'l berildi.")
        aps = ("N", "S") if ph == "NS" else ("E", "W")
        other = "EW" if ph == "NS" else "NS"
        oaps = ("E", "W") if ph == "NS" else ("N", "S")
        q = sum(inp["ap"][a]["q"] for a in aps)
        n = sum(inp["ap"][a]["n"] for a in aps)
        maxw = max(inp["ap"][a]["maxw"] for a in aps)
        oq = sum(inp["ap"][a]["q"] for a in oaps)
        on = sum(inp["ap"][a]["n"] for a in oaps)
        parts = [f"{PHASE_UZ[ph].capitalize()} yo'nalishiga yashil: {q} ta mashina navbatda"
                 + (f", jami {n} ta yaqinlashmoqda" if n > q else "")
                 + (f" (eng uzoq kutish {maxw:.0f} s)" if maxw >= 5 else "") + "."]
        parts.append(f"{PHASE_UZ[other].capitalize()}da {oq} ta mashina navbatda"
                     + (f", {on - oq} tasi harakatda." if on > oq else "."))
        pred = sum(inp["ap"][a]["pred"] for a in aps)
        if pred >= 2:
            parts.append(f"Qo'shni chorrahalar kameralaridan: 20 s ichida yana {pred} ta mashina keladi.")
        peds = sum(inp["peds"][s]["n"] for s in (("E", "W") if ph == "NS" else ("N", "S")))
        if peds:
            parts.append(f"Shu bilan birga {peds} ta piyoda o'tadi.")
        blocked = [SIDE_UZ[a] for a in oaps if inp["ap"][a]["blocked"]]
        if blocked:
            parts.append(f"{', '.join(blocked).capitalize()} tomondan keyingi ko'cha to'lgan — u tomonga kamroq yuborildi.")
        r = sim.forecast_ratio(self.inter)
        if abs(r - 0.5) > 0.08:
            heavy = "NS" if r > 0.5 else "EW"
            parts.append(f"Prognoz: shu soatda {PHASE_UZ[heavy]} oqimi {max(r, 1 - r) * 100:.0f}% ulushda.")
        if sim.weather != "quruq":
            parts.append("Ob-havo sababli sariq va umumiy qizil oraliq uzaytirilgan.")
        return " ".join(parts)

    def explain_now(self, sim, sig: Signal, now: float) -> dict:
        sc, inp = self.scores(sim, sig)
        state = {"G": "yashil", "Y": "sariq", "R": "umumiy qizil"}[sig.stage]
        return {
            "phase": sig.phase,
            "phase_uz": PHASE_UZ[sig.phase],
            "stage": sig.stage,
            "summary": f"Hozir {PHASE_UZ[sig.phase]}: {state} ({sig.green_t if sig.stage == 'G' else sig.t:.0f} s).",
            "reason": self.last_reason,
            "scores": {k: (round(v, 1) if v != -math.inf else None) for k, v in sc.items()},
            "inputs": inp,
            "forecast_ratio": round(sim.forecast_ratio(self.inter), 2),
        }
