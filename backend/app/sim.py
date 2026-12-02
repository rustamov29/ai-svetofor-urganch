"""Mikro-simulyatsiya: mashinalar (IDM modeli), piyodalar, maxsus xizmatlar,
chorrahalar orasidagi ma'lumot almashinuvi va statistika."""
from __future__ import annotations

import math
import pickle
import random
from collections import deque
from datetime import date

from .controller import DEFAULT_PARAMS, AIController, FixedController, Signal, load_weights
from .network import BOX, CW, NET, OPP, PHASE_OF_APPROACH, PHASE_UZ, SIDE_UZ
from .vehicles import (NORMAL_TYPES, NORMAL_WEIGHTS, PED_KIND_LIST, PED_KINDS, VTYPE_INDEX,
                       VTYPES)

PROFILE = [0.15, 0.1, 0.08, 0.08, 0.1, 0.2, 0.45, 0.85, 1.0, 0.8, 0.6, 0.6,
           0.7, 0.75, 0.6, 0.6, 0.7, 0.95, 1.0, 0.8, 0.6, 0.45, 0.3, 0.2]
PED_PROFILE = [0.05, 0.03, 0.02, 0.02, 0.03, 0.1, 0.3, 0.8, 0.9, 0.6, 0.5, 0.6,
               0.9, 1.0, 0.7, 0.6, 0.7, 0.9, 1.0, 0.8, 0.6, 0.4, 0.2, 0.1]

WEATHER = {
    "quruq": dict(v=1.0, a=1.0, T=1.2, extra=0.0, ped=1.0, demand=1.0, peddemand=1.0, uz="Quruq"),
    "yomgir": dict(v=0.8, a=0.85, T=1.5, extra=1.0, ped=0.9, demand=0.95, peddemand=0.7, uz="Yomg'ir"),
    "qor": dict(v=0.6, a=0.7, T=1.8, extra=1.0, ped=0.8, demand=0.85, peddemand=0.6, uz="Qor"),
}

DET_RANGE = 150.0       # kamera ko'rish masofasi (m)
EMERG_RANGE = 300.0     # favqulodda mashinani oldindan sezish (m)
PED_SIDES = ("N", "E", "S", "W")
CW_LEN = {"N": 2 * (BOX + 0.5), "E": 2 * (BOX + 0.5), "S": 2 * (BOX + 0.5), "W": 2 * (BOX + 0.5),
          "D1": 2 * CW * math.sqrt(2), "D2": 2 * CW * math.sqrt(2)}
# diagonal piyodaning ikki bosqichli yo'li (hammaga yo'l fazasi bo'lmasa)
DIAG_LEGS = {
    ("D1", False): [("N", False), ("E", False)],
    ("D1", True): [("S", False), ("W", False)],
    ("D2", False): [("N", True), ("W", True)],
    ("D2", True): [("S", True), ("E", True)],
}
PED_SLOW_ORDER = {"aravacha": 3, "keksa": 2, "bola": 1, "oddiy": 0}


def _interp(profile: list[float], hour: float) -> float:
    h0 = int(hour) % 24
    f = hour - int(hour)
    return profile[h0] * (1 - f) + profile[(h0 + 1) % 24] * f


class Vehicle:
    __slots__ = ("id", "vt", "kind", "link", "s", "v", "route", "ri", "t0", "stops", "wait",
                 "app_wait", "stopped", "origin", "dest", "name", "red_wait", "free_time",
                 "special", "prio", "token")

    def __init__(self) -> None:
        self.stops = 0
        self.wait = 0.0
        self.app_wait = 0.0
        self.stopped = False
        self.red_wait = 0.0
        self.name = ""
        self.token = ""
        self.special = ""
        self.prio = 0


class Ped:
    __slots__ = ("id", "inter", "kind", "speed", "legs", "leg", "state", "prog", "wait", "diag")

    def __init__(self) -> None:
        self.leg = 0
        self.state = "wait"
        self.prog = 0.0
        self.wait = 0.0
        self.diag = None


class Stats:
    """Soatlik statistika (har bir chorraha va butun tarmoq)."""

    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        n = len(NET.inter_ids)
        self.veh = [0] * n
        self.ns = [0] * n
        self.ew = [0] * n
        self.delay = [0.0] * n
        self.maxq = [0] * n
        self.peds = [0] * n
        self.pedwait = [0.0] * n
        self.scr = [0] * n
        self.trips = 0
        self.travel = 0.0
        self.tdelay = 0.0
        self.players = 0
        self.bots = 0
        self.emerg = 0


class Sim:
    def __init__(self, seed: int = 7, mode: str = "ai", day: int | None = None,
                 tod: float = 7.5 * 3600, weights: dict | None = None) -> None:
        self.rng = random.Random(seed)
        self.mode = mode
        self.day = day or date.today().toordinal()
        self.tod = tod
        self.t = 0.0
        self.params = [dict(DEFAULT_PARAMS) for _ in NET.inter_ids]
        self.weights = weights or load_weights()
        self.signals = [Signal(i, self.params[i], "NS") for i in NET.inter_ids]
        self.ctrl: list = []
        self.set_mode(mode)
        self.vehicles: dict[int, Vehicle] = {}
        self.link_q: list[list[int]] = [[] for _ in NET.links]
        self.link_e: list[list[int]] = [[] for _ in NET.links]
        self.pending: dict[int, deque] = {li: deque() for li in NET.entry_of.values()}
        self.peds: list[list[Ped]] = [[] for _ in NET.inter_ids]
        self.next_vid = 1
        self.next_pid = 1
        self.weather = "quruq"
        self.rush = False
        self.rush_target = 100
        self.demand_mult = 1.0
        self.blocked: dict[int, tuple[float, float]] = {}
        self.forecast: dict[tuple[int, int], float] = {}
        self.messages: deque = deque(maxlen=120)
        self.decisions: deque = deque(maxlen=300)
        self.ap_pred: dict[tuple[int, str], int] = {}
        self.blocked_out: set[tuple[int, str]] = set()
        self.emergencies: dict[int, int] = {}       # vid -> prioritet
        self.em_req: dict[int, tuple] = {}
        self.finished: dict[int, dict] = {}          # o'yinchi / maxsus mashina natijalari
        self.recent_trips: deque = deque(maxlen=600)
        self.stats = Stats()
        self.cur_hour = int(self.tod // 3600)
        self.hooks: dict = {}
        self._msg_last: dict = {}
        self._next_comms = 0.0
        self._next_bots = 0.0
        self.school_inter = NET.code_to_node["B1"]
        self.school_left = 0
        self.school_until = 0.0
        self.paused = False
        self.msg_count = 0

    # ----------------------------------------------------------- settings
    def set_mode(self, mode: str) -> None:
        self.mode = mode
        if mode == "ai":
            self.ctrl = [AIController(i, self.weights) for i in NET.inter_ids]
        else:
            self.ctrl = [FixedController(i, NET.nodes[i].col == 1) for i in NET.inter_ids]

    def set_weather(self, w: str) -> None:
        self.weather = w
        for s in self.signals:
            s.weather_extra = WEATHER[w]["extra"]

    def apply_params(self, inter: int, params: dict) -> None:
        for k in DEFAULT_PARAMS:
            if k in params and params[k] is not None:
                self.params[inter][k] = type(DEFAULT_PARAMS[k])(params[k])

    @property
    def date_str(self) -> str:
        return date.fromordinal(self.day).isoformat()

    def clock(self) -> str:
        m = int(self.tod // 60)
        return f"{m // 60:02d}:{m % 60:02d}"

    def set_clock(self, day: int, tod: float) -> None:
        """Soatni boshqa vaqtga ko'chiradi (masalan, haqiqiy O'zbekiston vaqtiga)."""
        if day != self.day or int(tod // 3600) != self.cur_hour:
            self._flush_hour()
        if day > self.day and (hook := self.hooks.get("day_end")):
            hook(self, self.day)
        self.day, self.tod = day, tod
        self.cur_hour = int(tod // 3600)

    def forecast_ratio(self, inter: int) -> float:
        return self.forecast.get((inter, int(self.tod // 3600)), 0.5)

    # ----------------------------------------------------------- demand
    def _day_factor(self) -> float:
        wd = date.fromordinal(self.day).weekday()
        return 1.0 if wd < 5 else (0.85 if wd == 5 else 0.7)

    def entry_rate(self, term: int) -> float:
        n = NET.nodes[term]
        h = self.tod / 3600.0
        base = 290.0 if n.main else 165.0
        dirf = 1.0
        morning, evening = 6.5 <= h <= 10.0, 16.5 <= h <= 19.5
        if n.main and n.side in ("N", "S"):
            if morning:
                dirf = 1.3 if n.side == "N" else 0.85
            elif evening:
                dirf = 0.85 if n.side == "N" else 1.3
        if n.main and n.side in ("W", "E"):
            if morning:
                dirf = 1.2 if n.side == "W" else 0.9
            elif evening:
                dirf = 0.9 if n.side == "W" else 1.2
        rate = (base * _interp(PROFILE, h) * self._day_factor() * dirf *
                WEATHER[self.weather]["demand"] * self.demand_mult * (1.2 if self.rush else 1.0))
        return rate / 3600.0

    def _pick_dest(self, origin: int) -> int:
        on = NET.nodes[origin]
        cands, weights = [], []
        for t in NET.term_ids:
            if t == origin:
                continue
            n = NET.nodes[t]
            w = 1.25 if n.main else 1.0
            if n.side == OPP.get(on.side):
                w *= 1.2
            cands.append(t)
            weights.append(w)
        return self.rng.choices(cands, weights)[0]

    def spawn_vehicle(self, origin: int, dest: int, vt_idx: int, kind: str,
                      name: str = "", token: str = "") -> int | None:
        entry = NET.entry_of[origin]
        route = NET.route(entry, dest, set(self.blocked))
        if not route:
            return None
        vt = VTYPES[vt_idx]
        v = Vehicle()
        v.id = self.next_vid
        self.next_vid += 1
        v.vt = vt_idx
        v.kind = kind
        v.link = entry
        v.route = route
        v.ri = -1
        v.s = 0.0
        v.v = 0.0
        v.t0 = self.t
        v.origin = origin
        v.dest = dest
        v.name = name
        v.token = token
        v.special = vt.special
        v.prio = vt.priority
        turn_len = sum(NET.turns[(a, b)].length for a, b in zip(route, route[1:]))
        v.free_time = (sum(NET.links[l].length for l in route) + turn_len) / (vt.vmax * WEATHER[self.weather]["v"])
        self.vehicles[v.id] = v
        if v.special:
            v.ri = 0
            v.v = 10.0
            self.link_e[entry].append(v.id)
            self.emergencies[v.id] = v.prio
            self._announce_emergency(v)
        else:
            self.pending[entry].append(v.id)
        if kind == "player":
            self.stats.players += 1
        elif kind == "bot":
            self.stats.bots += 1
        return v.id

    def _spawn_demand(self, dt: float) -> None:
        for term in NET.term_ids:
            if self.rng.random() < self.entry_rate(term) * dt:
                vt = self.rng.choices(NORMAL_TYPES, NORMAL_WEIGHTS)[0]
                self.spawn_vehicle(term, self._pick_dest(term), vt, "fon")

    def _insert_pending(self) -> None:
        for li, dq in self.pending.items():
            if not dq:
                continue
            v = self.vehicles[dq[0]]
            q = self.link_q[li]
            if q:
                tail = self.vehicles[q[-1]]
                if tail.s - VTYPES[tail.vt].length < VTYPES[v.vt].length + 2.0:
                    continue
                v.v = min(tail.v, 10.0)
            else:
                v.v = 10.0
            dq.popleft()
            v.ri = 0
            v.s = 0.0
            q.append(v.id)

    def _bots(self) -> None:
        """Tirbandlik rejimida mashinalar kam bo'lsa botlar qo'shiladi."""
        if not self.rush:
            return
        if sum(len(d) for d in self.pending.values()) > 20:
            return  # kirishda navbat bor — oqim allaqachon yetarli
        active = sum(1 for v in self.vehicles.values() if v.ri >= 0)
        need = self.rush_target - active
        for _ in range(max(0, min(4, need))):
            term = self.rng.choice(NET.term_ids)
            vt = self.rng.choices(NORMAL_TYPES, NORMAL_WEIGHTS)[0]
            self.spawn_vehicle(term, self._pick_dest(term), vt, "bot")

    def _spawn_peds(self, dt: float) -> None:
        h = self.tod / 3600.0
        prof = _interp(PED_PROFILE, h) * self._day_factor() * WEATHER[self.weather]["peddemand"]
        for ii in NET.inter_ids:
            code = NET.nodes[ii].code
            base = 70.0 if code in ("B2", "C2") else 45.0
            rate = 4 * base * prof / 3600.0
            if self.school_left > 0 and ii == self.school_inter and self.t < self.school_until:
                rate += self.school_left / max(1.0, self.school_until - self.t)
            if self.rng.random() < rate * dt:
                school = self.school_left > 0 and ii == self.school_inter and self.t < self.school_until
                if school:
                    self.school_left -= 1
                kind = "bola" if school else self.rng.choices(
                    PED_KIND_LIST, [PED_KINDS[k][1] for k in PED_KIND_LIST])[0]
                self._add_ped(ii, kind, diag_p=0.25 if school else 0.15)

    def _add_ped(self, ii: int, kind: str, diag_p: float = 0.15) -> None:
        p = Ped()
        p.id = self.next_pid
        self.next_pid += 1
        p.inter = ii
        p.kind = kind
        p.speed = PED_KINDS[kind][0] * self.rng.uniform(0.9, 1.1)
        if self.rng.random() < diag_p:
            key = (self.rng.choice(("D1", "D2")), self.rng.random() < 0.5)
            p.diag = key
            p.legs = list(DIAG_LEGS[key])
        else:
            p.legs = [(self.rng.choice(PED_SIDES), self.rng.random() < 0.5)]
        self.peds[ii].append(p)

    # ----------------------------------------------------------- events
    def school_out(self) -> None:
        self.school_left = 36
        self.school_until = self.t + 150.0
        near = [t for t in NET.term_ids if NET.nodes[t].side in ("W", "N")]
        for _ in range(8):
            o = self.rng.choice(near)
            self.spawn_vehicle(o, self._pick_dest(o), self.rng.choices(NORMAL_TYPES, NORMAL_WEIGHTS)[0], "fon")
        self.log_decision(self.school_inter, self.signals[self.school_inter].phase,
                          "🏫 Maktab tugadi: chorrahaga 36 ta o'quvchi chiqmoqda. AI piyodalar sonini "
                          "kuzatib, hammaga piyoda yo'li fazasini ishga tushiradi.", "stsenariy")

    def add_accident(self, link_idx: int | None = None, duration: float = 300.0) -> int | None:
        internal = [l.idx for l in NET.links if not l.is_entry and not l.is_exit]
        if link_idx is None or link_idx not in internal:
            free = [l for l in internal if l not in self.blocked]
            if not free:
                return None
            link_idx = self.rng.choice(free)
        link = NET.links[link_idx]
        self.blocked[link_idx] = (link.length * 0.55, self.t + duration)
        self._reroute_all()
        a, b = link.frm, link.to
        for nb in self._neighbors(a) | self._neighbors(b):
            self._msg("accident", b if nb != b else a, nb, 0, force=True)
        self.log_decision(b, self.signals[b].phase,
                          f"💥 Avariya: {link.name} ({NET.nodes[a].code} → {NET.nodes[b].code}) yopildi. "
                          f"Qo'shni chorrahalarga xabar yuborildi, mashinalar aylanma yo'lga yo'naltirilmoqda.",
                          "stsenariy")
        return link_idx

    def clear_accidents(self) -> None:
        for li in list(self.blocked):
            self._end_accident(li)

    def _end_accident(self, li: int) -> None:
        self.blocked.pop(li, None)
        link = NET.links[li]
        self._reroute_all()
        self.log_decision(link.to, self.signals[link.to].phase,
                          f"✅ {link.name}dagi avariya bartaraf etildi, yo'l ochildi.", "stsenariy")

    def _reroute_all(self) -> None:
        blocked = set(self.blocked)
        for v in self.vehicles.values():
            if v.ri < 0:
                rest = v.route
                if blocked & set(rest):
                    nr = NET.route(v.link, v.dest, blocked)
                    if nr:
                        v.route = nr
                continue
            if blocked & set(v.route[v.ri + 1:]):
                nr = NET.route(v.link, v.dest, blocked)
                if nr:
                    v.route = v.route[:v.ri] + nr

    def _neighbors(self, node: int) -> set[int]:
        out = set()
        for l in NET.links:
            if l.frm == node and NET.nodes[l.to].kind == "inter":
                out.add(l.to)
        return out

    # ------------------------------------------------------- emergencies
    def _announce_emergency(self, v: Vehicle) -> None:
        inters = [NET.links[l].to for l in v.route if NET.links[l].approach]
        vt = VTYPES[v.vt]
        for a, b in zip(inters, inters[1:]):
            self._msg("emerg", a, b, 0, force=True)
        if self.mode == "ai":
            path = " → ".join(NET.nodes[i].code for i in inters)
            self.log_decision(inters[0] if inters else 0, self.signals[inters[0]].phase if inters else "NS",
                              f"{vt.icon} {vt.name} chaqirildi. Marshrut: {path}. Barcha chorrahalarga oldindan "
                              f"xabar yuborildi — yashil koridor tayyorlanmoqda.", "favqulodda")

    def _emergency_requests(self) -> None:
        self.em_req = {}
        for vid, prio in self.emergencies.items():
            v = self.vehicles.get(vid)
            if v is None:
                continue
            dist = NET.links[v.link].length - v.s
            for k in range(v.ri, min(v.ri + 3, len(v.route))):
                link = NET.links[v.route[k]]
                if k > v.ri:
                    dist += NET.turns[(v.route[k - 1], v.route[k])].length + link.length
                if dist > EMERG_RANGE:
                    break
                if not link.approach:
                    continue
                cur = self.em_req.get(link.to)
                if cur is None or (prio, -dist) > (cur[1], -cur[3]):
                    self.em_req[link.to] = (link.approach, prio, vid, dist)

    def emergency_request(self, inter: int):
        return self.em_req.get(inter)

    # ------------------------------------------------------------ inputs
    def inter_inputs(self, ii: int) -> dict:
        ap = {}
        gap_t = self.weights.get("gap", 3.0)
        for side in PED_SIDES:
            li = NET.approach_link.get((ii, side))
            q = n = close = 0
            wait = maxw = 0.0
            blocked = (ii, OPP[side]) in self.blocked_out
            if li is not None and not blocked and self.link_q[li]:
                # navbat boshidagi mashina keyingi ko'chaga sig'adimi? (sig'masa yashil behuda)
                head = self.vehicles[self.link_q[li][0]]
                if head.s >= 0 and NET.links[li].length - head.s < 15.0 and head.ri + 1 < len(head.route):
                    q2 = self.link_q[head.route[head.ri + 1]]
                    if q2:
                        tail = self.vehicles[q2[-1]]
                        if tail.s - VTYPES[tail.vt].length < VTYPES[head.vt].length + 1.0:
                            blocked = True
            if li is not None:
                L = NET.links[li].length
                for vid in self.link_q[li]:
                    v = self.vehicles[vid]
                    if v.s < 0 or L - v.s > DET_RANGE:
                        continue
                    n += 1
                    d = L - v.s
                    if v.v < 0.5:
                        q += 1
                        wait += v.app_wait
                        if v.app_wait > maxw:
                            maxw = v.app_wait
                        if d <= 12.0 and not blocked:
                            close += 1
                    elif d <= max(12.0, v.v * gap_t):
                        close += 1
            ap[side] = {"q": q, "n": n, "close": close, "wait": round(wait, 1), "maxw": round(maxw, 1),
                        "pred": self.ap_pred.get((ii, side), 0), "blocked": blocked}
        peds = {s: {"n": 0, "maxw": 0.0} for s in PED_SIDES}
        total = diag = 0
        pmax = 0.0
        for p in self.peds[ii]:
            if p.state != "wait":
                continue
            total += 1
            side = p.legs[p.leg][0]
            if p.diag and p.leg == 0:
                diag += 1
            d = peds[side]
            d["n"] += 1
            if p.wait > d["maxw"]:
                d["maxw"] = round(p.wait, 1)
            if p.wait > pmax:
                pmax = p.wait
        return {"ap": ap, "peds": peds, "ped_total": total, "diag_wait": diag, "ped_maxw": round(pmax, 1)}

    def peds_busy(self, ii: int, nxt: str):
        """Keyingi fazaga xalaqit beradigan o'tish joylarida piyoda bormi."""
        if nxt == "PED":
            return None
        conflict = ("N", "S", "D1", "D2") if nxt == "NS" else ("E", "W", "D1", "D2")
        worst = None
        for p in self.peds[ii]:
            if p.state == "cross" and p.legs[p.leg][0] in conflict:
                if worst is None or PED_SLOW_ORDER[p.kind] > PED_SLOW_ORDER[worst]:
                    worst = p.kind
        return worst

    # ------------------------------------------------------------ comms
    def _msg(self, kind: str, a: int, b: int, n: int, force: bool = False, every: float = 6.0) -> None:
        key = (kind, a, b)
        if not force and self.t - self._msg_last.get(key, -1e9) < every:
            return
        self._msg_last[key] = self.t
        self.messages.append((self.t, kind, a, b, n))
        self.msg_count += 1

    def _comms(self) -> None:
        """Kameralar orasidagi ma'lumot almashinuvi (har soniyada)."""
        self.ap_pred = {}
        self.blocked_out = set()
        for link in NET.links:
            if link.is_entry or link.is_exit:
                continue
            u, i = link.frm, link.to
            cnt = 0
            for up_idx in NET.upstream[link.idx]:
                up = NET.links[up_idx]
                turn = NET.turns[(up.idx, link.idx)].length
                for vid in self.link_q[up.idx]:
                    v = self.vehicles[vid]
                    if v.ri + 1 < len(v.route) and v.route[v.ri + 1] == link.idx:
                        eta = (up.length - v.s + turn + link.length) / max(v.v, 6.0)
                        if eta <= 25.0:
                            cnt += 1
            if cnt:
                self.ap_pred[(i, link.approach)] = cnt
                if cnt >= 3:
                    self._msg("platoon", u, i, cnt)
            occ = sum(VTYPES[self.vehicles[vid].vt].length + 2.0 for vid in self.link_q[link.idx])
            if occ > 0.8 * link.length:
                self.blocked_out.add((u, link.heading))
                self._msg("full", i, u, len(self.link_q[link.idx]), every=8.0)

    # ---------------------------------------------------------- movement
    def _can_pass(self, li: int, v: Vehicle, claimed: set) -> bool:
        link = NET.links[li]
        st = self.signals[link.to].approach_state(link.approach)
        if st == "R":
            return False
        if st == "Y" and link.length - v.s > v.v * v.v / 6.0 + 0.5:
            return False
        nxt = v.route[v.ri + 1]
        if nxt in claimed:
            return False
        q2 = self.link_q[nxt]
        if q2:
            tail = self.vehicles[q2[-1]]
            if tail.s - VTYPES[tail.vt].length < VTYPES[v.vt].length + 1.0:
                return False
        return True

    def _move_vehicles(self, dt: float) -> None:
        wf = WEATHER[self.weather]
        T = wf["T"]
        transfers: list[tuple[int, int]] = []
        claimed: set[int] = set()
        st = self.stats
        for li, q in enumerate(self.link_q):
            if not q:
                continue
            link = NET.links[li]
            L = link.length
            acc = self.blocked.get(li)
            acc_pos = acc[0] if acc else None
            inter = link.to if link.approach else -1
            lead = None
            i = 0
            while i < len(q):
                v = self.vehicles[q[i]]
                vt = VTYPES[v.vt]
                v0 = vt.vmax * wf["v"]
                a = vt.accel * wf["a"]
                go = False
                if lead is None:
                    if link.is_exit:
                        gap, dv, go = 1e9, 0.0, True
                    else:
                        go = self._can_pass(li, v, claimed)
                        if go:
                            gap, dv = 1e9, 0.0
                        else:
                            gap, dv = L - v.s, v.v
                else:
                    gap = lead.s - VTYPES[lead.vt].length - v.s
                    dv = v.v - lead.v
                if acc_pos is not None and v.s < acc_pos and acc_pos - v.s - 1.0 < gap:
                    gap, dv, go = acc_pos - v.s - 1.0, v.v, False
                s_star = 2.0 + max(0.0, v.v * T + v.v * dv / (2.0 * math.sqrt(a * 3.0)))
                accel = a * (1.0 - (v.v / v0) ** 4 - (s_star / max(gap, 0.1)) ** 2)
                if accel < -9.0:
                    accel = -9.0
                nv = v.v + accel * dt
                if nv < 0.0:
                    nv = 0.0
                ns = v.s + (v.v + nv) * 0.5 * dt
                if lead is not None:
                    lim = lead.s - VTYPES[lead.vt].length - 0.5
                    if ns > lim:
                        ns = max(v.s, lim)
                        nv = min(nv, lead.v)
                elif not go and ns > L:
                    ns, nv = L, 0.0
                if acc_pos is not None and v.s < acc_pos and ns > acc_pos - 1.0:
                    ns, nv = max(v.s, acc_pos - 1.0), 0.0
                if nv < 0.5:
                    if not v.stopped:
                        v.stops += 1
                        v.stopped = True
                    v.wait += dt
                    if inter >= 0 and ns >= 0:
                        v.app_wait += dt
                        st.delay[inter] += dt
                else:
                    v.stopped = False
                v.v, v.s = nv, ns
                if lead is None and go and ns >= L:
                    q.pop(i)
                    if link.is_exit:
                        self._finish(v)
                    else:
                        nxt = v.route[v.ri + 1]
                        v.s = (ns - L) - NET.turns[(li, nxt)].length
                        v.ri += 1
                        v.link = nxt
                        v.app_wait = 0.0
                        claimed.add(nxt)
                        transfers.append((v.id, nxt))
                        self._count_pass(inter, link.approach)
                    continue
                lead = v
                i += 1
        for vid, nxt in transfers:
            self.link_q[nxt].append(vid)

    def _queue_ahead(self, li: int, s: float) -> bool:
        for vid in self.link_q[li]:
            v = self.vehicles[vid]
            if s < v.s < s + 25.0 and v.v < 3.0:
                return True
        return False

    def _move_emergency(self, dt: float) -> None:
        wf = WEATHER[self.weather]
        transfers = []
        for li, q in enumerate(self.link_e):
            if not q:
                continue
            link = NET.links[li]
            L = link.length
            lead = None
            i = 0
            while i < len(q):
                v = self.vehicles[q[i]]
                vt = VTYPES[v.vt]
                vcap = vt.vmax * wf["v"]
                go, gap, dv = True, 1e9, 0.0
                creeping = False
                if lead is not None:
                    gap = lead.s - VTYPES[lead.vt].length - v.s
                    dv = v.v - lead.v
                elif not link.is_exit:
                    stt = self.signals[link.to].approach_state(link.approach)
                    if stt != "G":
                        if v.red_wait >= 6.0:
                            creeping = True
                        else:
                            go, gap, dv = False, L - v.s, v.v
                if self._queue_ahead(li, v.s):
                    vcap = min(vcap, 4.0)   # mashinalar yo'l berishi kerak
                if li in self.blocked:
                    vcap = min(vcap, 5.0)
                if creeping:
                    vcap = min(vcap, 3.0)
                a = vt.accel * wf["a"]
                s_star = 2.0 + max(0.0, v.v * 1.0 + v.v * dv / (2.0 * math.sqrt(a * 3.0)))
                accel = a * (1.0 - (v.v / vcap) ** 4 - (s_star / max(gap, 0.1)) ** 2)
                accel = max(accel, -9.0)
                nv = max(0.0, v.v + accel * dt)
                ns = v.s + (v.v + nv) * 0.5 * dt
                if not go and ns > L:
                    ns, nv = L, 0.0
                if lead is not None:
                    lim = lead.s - VTYPES[lead.vt].length - 0.5
                    if ns > lim:
                        ns, nv = max(v.s, lim), min(nv, lead.v)
                if nv < 0.5:
                    v.wait += dt
                    if not v.stopped:
                        v.stops += 1
                        v.stopped = True
                    if not go and L - ns < 1.5:
                        v.red_wait += dt
                else:
                    v.stopped = False
                v.v, v.s = nv, ns
                if lead is None and go and ns >= L:
                    q.pop(i)
                    v.red_wait = 0.0
                    if link.is_exit:
                        self._finish(v)
                    else:
                        nxt = v.route[v.ri + 1]
                        v.s = (ns - L) - NET.turns[(li, nxt)].length
                        v.ri += 1
                        v.link = nxt
                        transfers.append((v.id, nxt))
                    continue
                lead = v
                i += 1
        for vid, nxt in transfers:
            self.link_e[nxt].append(vid)

    def _count_pass(self, inter: int, approach: str) -> None:
        st = self.stats
        st.veh[inter] += 1
        if approach in ("N", "S"):
            st.ns[inter] += 1
        else:
            st.ew[inter] += 1

    def _finish(self, v: Vehicle) -> None:
        travel = self.t - v.t0
        delay = max(0.0, travel - v.free_time)
        st = self.stats
        st.trips += 1
        st.travel += travel
        st.tdelay += delay
        self.recent_trips.append((self.t, travel, delay, v.kind))
        if v.kind == "player" or v.special:
            self.finished[v.id] = {"travel": round(travel, 1), "delay": round(delay, 1),
                                   "wait": round(v.wait, 1), "stops": v.stops, "name": v.name,
                                   "vt": v.vt, "t_end": self.t}
        if v.special:
            self.emergencies.pop(v.id, None)
            st.emerg += 1
        hook = self.hooks.get("trip")
        if hook:
            hook(self, v, travel, delay)
        del self.vehicles[v.id]

    def _move_peds(self, dt: float) -> None:
        pf = WEATHER[self.weather]["ped"]
        st = self.stats
        for ii, plist in enumerate(self.peds):
            if not plist:
                continue
            sig = self.signals[ii]
            keep = []
            for p in plist:
                if p.state == "wait":
                    p.wait += dt
                    if p.diag and p.leg == 0 and sig.phase == "PED" and sig.walk_ok("D1"):
                        p.legs = [(p.diag[0], p.diag[1])]
                        p.state, p.prog = "cross", 0.0
                    elif sig.walk_ok(p.legs[p.leg][0]):
                        p.state, p.prog = "cross", 0.0
                if p.state == "cross":
                    p.prog += p.speed * pf * dt
                    if p.prog >= CW_LEN[p.legs[p.leg][0]]:
                        p.leg += 1
                        if p.leg >= len(p.legs):
                            st.peds[ii] += 1
                            st.pedwait[ii] += p.wait
                            continue
                        p.state = "wait"
                keep.append(p)
            self.peds[ii] = keep

    # ------------------------------------------------------------- tick
    def tick(self, dt: float = 0.5) -> None:
        self._spawn_demand(dt)
        self._spawn_peds(dt)
        self._insert_pending()
        if self.t >= self._next_comms:
            self._next_comms = self.t + 1.0
            self._comms()
            self._sample_queues()
            for li, (pos, until) in list(self.blocked.items()):
                if self.t >= until:
                    self._end_accident(li)
        if self.t >= self._next_bots:
            self._next_bots = self.t + 2.0
            self._bots()
        self._emergency_requests()
        log = self.log_decision
        for ii, sig in enumerate(self.signals):
            self.ctrl[ii].step(self, sig, self.t)
            sig.update(dt, self.t, self.peds_busy, log)
        self._move_vehicles(dt)
        self._move_emergency(dt)
        self._move_peds(dt)
        self.t += dt
        self.tod += dt
        hour = int(self.tod // 3600)
        if hour != self.cur_hour:
            self._flush_hour()
            if self.tod >= 86400.0:
                done_day = self.day
                self.day += 1
                self.tod -= 86400.0
                hook = self.hooks.get("day_end")
                if hook:
                    hook(self, done_day)
            self.cur_hour = int(self.tod // 3600)

    def _sample_queues(self) -> None:
        st = self.stats
        for ii in NET.inter_ids:
            for side in PED_SIDES:
                li = NET.approach_link.get((ii, side))
                if li is None:
                    continue
                q = sum(1 for vid in self.link_q[li] if self.vehicles[vid].v < 0.5)
                if q > st.maxq[ii]:
                    st.maxq[ii] = q

    def _flush_hour(self) -> None:
        hook = self.hooks.get("hour")
        if hook:
            day = self.day if self.tod < 86400.0 else self.day
            hook(self, date.fromordinal(day).isoformat(), self.cur_hour, self.stats)
        self.stats = Stats()

    # ---------------------------------------------------------- logging
    def log_decision(self, ii: int, phase: str, reason: str, kind: str) -> None:
        rec = {"t": round(self.t, 1), "clock": self.clock(), "date": self.date_str,
               "inter": NET.nodes[ii].code, "inter_name": NET.nodes[ii].name,
               "phase": phase, "phase_uz": PHASE_UZ.get(phase, phase), "reason": reason, "kind": kind}
        self.decisions.append(rec)
        if phase == "PED" and kind == "oqim":
            self.stats.scr[ii] += 1
        hook = self.hooks.get("decision")
        if hook:
            hook(self, rec)

    # --------------------------------------------------------- snapshot
    def vpos(self, v: Vehicle) -> tuple[float, float, float]:
        link = NET.links[v.link]
        if v.s >= 0 or v.ri <= 0:
            s = max(v.s, 0.0)
            x = link.x0 + link.ux * s
            y = link.y0 + link.uy * s
            if v.special:
                x += link.uy * 1.6
                y -= link.ux * 1.6
            return x, y, math.atan2(link.uy, link.ux)
        turn = NET.turns[(v.route[v.ri - 1], v.link)]
        t = min(1.0, max(0.0, (v.s + turn.length) / turn.length))
        mt = 1 - t
        x = mt * mt * turn.x0 + 2 * mt * t * turn.cx + t * t * turn.x1
        y = mt * mt * turn.y0 + 2 * mt * t * turn.cy + t * t * turn.y1
        dx = 2 * mt * (turn.cx - turn.x0) + 2 * t * (turn.x1 - turn.cx)
        dy = 2 * mt * (turn.cy - turn.y0) + 2 * t * (turn.y1 - turn.cy)
        return x, y, math.atan2(dy, dx)

    def ped_pos(self, p: Ped) -> tuple[float, float]:
        side, rev = p.legs[p.leg]
        x0, y0, x1, y1 = NET.crosswalk(p.inter, side)
        if rev:
            x0, y0, x1, y1 = x1, y1, x0, y0
        if p.state == "wait":
            # kutayotganlar yo'lak chetida biroz tarqalib turadi
            j = (p.id % 5) * 0.6 - 1.2
            dx, dy = x1 - x0, y1 - y0
            ln = math.hypot(dx, dy) or 1.0
            return x0 - dx / ln * 1.2 + (-dy / ln) * j, y0 - dy / ln * 1.2 + (dx / ln) * j
        f = min(1.0, p.prog / CW_LEN[side])
        return x0 + (x1 - x0) * f, y0 + (y1 - y0) * f

    def counts(self) -> dict:
        c = {"fon": 0, "bot": 0, "player": 0, "maxsus": 0}
        for v in self.vehicles.values():
            if v.special:
                c["maxsus"] += 1
            else:
                c[v.kind] = c.get(v.kind, 0) + 1
        return c

    def kpi(self) -> dict:
        now = self.t
        recent = [r for r in self.recent_trips if now - r[0] <= 900]
        stopped = sum(1 for v in self.vehicles.values() if v.ri >= 0 and v.v < 0.5)
        moving = [v.v for v in self.vehicles.values() if v.ri >= 0]
        peds_wait = sum(1 for pl in self.peds for p in pl if p.state == "wait")
        return {
            "vehicles": len(self.vehicles),
            "stopped": stopped,
            "avg_speed": round(sum(moving) / len(moving) * 3.6, 1) if moving else 0.0,
            "avg_delay": round(sum(r[2] for r in recent) / len(recent), 1) if recent else 0.0,
            "avg_travel": round(sum(r[1] for r in recent) / len(recent), 1) if recent else 0.0,
            "trips_15m": len(recent),
            "peds": sum(len(pl) for pl in self.peds),
            "peds_wait": peds_wait,
            "emergencies": len(self.emergencies),
            "messages": self.msg_count,
            "counts": self.counts(),
            "entry_queue": sum(len(d) for d in self.pending.values()),
        }

    def snapshot(self, lite: bool = False) -> dict:
        vs = []
        names = {}
        for v in self.vehicles.values():
            if v.ri < 0:
                continue
            x, y, ang = self.vpos(v)
            flags = (1 if v.kind == "player" else 0) | (2 if v.kind == "bot" else 0) | \
                    (4 if v.special else 0) | (8 if v.v < 0.5 else 0)
            vs.append([v.id, round(x, 1), round(y, 1), round(ang, 2), v.vt, flags])
            if v.kind == "player":
                names[v.id] = v.name
        sig = []
        for s in self.signals:
            walk = 0
            for k, side in enumerate(("N", "E", "S", "W", "D1")):
                if s.walk_ok(side):
                    walk |= 1 << k
            sig.append([s.phase, s.stage, round(s.green_t if s.stage == "G" else s.t, 1), walk,
                        1 if s.ext > 0 else 0])
        out = {
            "t": round(self.t, 1), "clock": self.clock(), "date": self.date_str, "mode": self.mode,
            "weather": self.weather, "rush": self.rush, "paused": self.paused,
            "v": vs, "names": names, "sig": sig,
            "acc": [[li, round(pos, 1)] for li, (pos, _) in self.blocked.items()],
            "msgs": [[round(self.t - m[0], 1), m[1], m[2], m[3], m[4]] for m in self.messages
                     if self.t - m[0] <= 3.0],
            "kpi": self.kpi(),
        }
        if not lite:
            peds = []
            for pl in self.peds:
                for p in pl:
                    x, y = self.ped_pos(p)
                    peds.append([round(x, 1), round(y, 1), PED_KIND_LIST.index(p.kind),
                                 1 if p.state == "cross" else 0])
            out["p"] = peds
        return out

    # ------------------------------------------------------------ shadow
    def dumps(self) -> bytes:
        hooks = self.hooks
        self.hooks = {}
        try:
            return pickle.dumps(self, protocol=pickle.HIGHEST_PROTOCOL)
        finally:
            self.hooks = hooks

    def explain(self, ii: int) -> dict:
        sig = self.signals[ii]
        c = self.ctrl[ii]
        node = NET.nodes[ii]
        base = {"inter": node.code, "name": node.name, "mode": self.mode}
        if isinstance(c, AIController):
            base.update(c.explain_now(self, sig, self.t))
        else:
            state = {"G": "yashil", "Y": "sariq", "R": "umumiy qizil"}[sig.stage]
            base.update({
                "phase": sig.phase, "phase_uz": PHASE_UZ[sig.phase], "stage": sig.stage,
                "summary": f"Hozir {PHASE_UZ[sig.phase]}: {state}.",
                "reason": f"Oddiy svetofor qat'iy jadval bo'yicha ishlaydi: shimol–janub "
                          f"{c.plan['NS']:.0f} s, sharq–g'arb {c.plan['EW']:.0f} s. Navbatlarga qaramaydi.",
                "scores": {}, "inputs": self.inter_inputs(ii), "forecast_ratio": 0.5,
            })
        base["recent"] = [d for d in self.decisions if d["inter"] == node.code][-6:][::-1]
        return base


def side_name(side: str) -> str:
    return SIDE_UZ.get(side, side)


def vtype_index(key: str) -> int:
    return VTYPE_INDEX[key]


def phase_of(ap: str) -> str:
    return PHASE_OF_APPROACH[ap]
