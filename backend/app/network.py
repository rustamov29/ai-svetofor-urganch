"""Urganch markazidagi 3x3 chorrahalar tarmog'i (sxematik geometriya).

Chorrahalar va ko'cha nomlari OpenStreetMap ma'lumotlaridan olingan
(© OpenStreetMap contributors, ODbL). Simulyatsiyada masofalar
soddalashtirilgan: chorrahalar orasi SPACING metr.
"""
from __future__ import annotations

import heapq
import math
from dataclasses import dataclass, field

SPACING = 150.0   # chorrahalar orasidagi masofa (m)
MARGIN = 100.0    # chekka kirish yo'llari uzunligi (m)
WORLD = 2 * MARGIN + 2 * SPACING

LANE = 1.75       # bo'lak markazining yo'l o'qidan siljishi (o'ng tomonlama harakat)
BOX = 5.0         # chorraha maydonining yarim o'lchami
CW = 6.5          # piyoda o'tish joyining markazdan masofasi
STOP = 9.0        # to'xtash chizig'i
EXIT = 8.0        # chorrahadan chiqish nuqtasi

SIDES = ("N", "E", "S", "W")
OPP = {"N": "S", "S": "N", "E": "W", "W": "E"}
HEAD_VEC = {"N": (0.0, -1.0), "E": (1.0, 0.0), "S": (0.0, 1.0), "W": (-1.0, 0.0)}
SIDE_UZ = {"N": "shimol", "E": "sharq", "S": "janub", "W": "g'arb"}
PHASE_OF_APPROACH = {"N": "NS", "S": "NS", "E": "EW", "W": "EW"}
PHASE_UZ = {"NS": "shimol–janub", "EW": "sharq–g'arb", "PED": "hammaga piyoda yo'li"}

# id, qator, ustun, nomi, lat, lon  (OSM: haqiqiy kesishmalar)
INTERSECTION_DATA = [
    ("A1", 0, 0, "Babajanov — Sheroziy", 41.55727, 60.62940),
    ("A2", 0, 1, "Babajanov — Al-Xorazmiy", 41.55728, 60.63128),
    ("A3", 0, 2, "Babajanov — O'zbekiston ovozi", 41.55900, 60.63630),
    ("B1", 1, 0, "Pahlavon Mahmud — Sheroziy", 41.55536, 60.62802),
    ("B2", 1, 1, "Pahlavon Mahmud — Al-Xorazmiy", 41.55433, 60.63140),
    ("B3", 1, 2, "P.Mahmud — O'zbekiston ovozi", 41.55720, 60.63804),
    ("C1", 2, 0, "Islom Karimov — Istiqlol", 41.55155, 60.62613),
    ("C2", 2, 1, "Islom Karimov — Al-Xorazmiy", 41.55170, 60.63140),
    ("C3", 2, 2, "Al-Beruniy — O'zbekiston ovozi", 41.55206, 60.63998),
]

# Ustunlar bo'yicha (shimoldan janubga) ko'cha nomlari: [shimoliy kirish, r0-r1, r1-r2, janubiy kirish]
COL_STREETS = [
    ["Sheroziy ko'chasi", "Sheroziy ko'chasi", "Istiqlol ko'chasi", "Istiqlol ko'chasi"],
    ["Al-Xorazmiy ko'chasi"] * 4,
    ["O'zbekiston ovozi ko'chasi"] * 4,
]
# Qatorlar bo'yicha (g'arbdan sharqqa): [g'arbiy kirish, c0-c1, c1-c2, sharqiy kirish]
ROW_STREETS = [
    ["Babajanov ko'chasi"] * 4,
    ["Pahlavon Mahmud ko'chasi", "Pahlavon Mahmud ko'chasi", "P.Mahmud ko'chasi", "P.Mahmud ko'chasi"],
    ["Islom Karimov ko'chasi", "Islom Karimov ko'chasi", "Al-Beruniy ko'chasi", "Al-Beruniy ko'chasi"],
]
# Asosiy ko'chalar: kirish oqimi ko'proq
MAIN_COLS = {1}
MAIN_ROWS = {2}


@dataclass
class Node:
    idx: int
    kind: str              # "inter" | "term"
    x: float
    y: float
    name: str
    code: str = ""         # A1..C3 yoki T-N0 ...
    row: int = -1
    col: int = -1
    lat: float = 0.0
    lon: float = 0.0
    side: str = ""         # terminal uchun: qaysi chekka
    main: bool = False


@dataclass
class Link:
    idx: int
    frm: int
    to: int
    heading: str
    name: str
    x0: float
    y0: float
    x1: float
    y1: float
    length: float
    ux: float
    uy: float
    approach: str | None   # manzil chorrahaga qaysi tomondan keladi
    is_entry: bool
    is_exit: bool
    nexts: list[int] = field(default_factory=list)


@dataclass
class Turn:
    x0: float
    y0: float
    cx: float
    cy: float
    x1: float
    y1: float
    length: float
    kind: str  # "to'g'ri" | "chap" | "o'ng"


class Network:
    def __init__(self) -> None:
        self.nodes: list[Node] = []
        self.links: list[Link] = []
        self.turns: dict[tuple[int, int], Turn] = {}
        self.inter_ids: list[int] = []
        self.term_ids: list[int] = []
        self.code_to_node: dict[str, int] = {}
        self.entry_of: dict[int, int] = {}   # terminal -> kirish linki
        self.exit_of: dict[int, int] = {}    # terminal -> chiqish linki
        self.approach_link: dict[tuple[int, str], int] = {}  # (chorraha, tomon) -> kiruvchi link
        self.out_link: dict[tuple[int, str], int] = {}       # (chorraha, tomon) -> chiquvchi link
        self._build()

    # ------------------------------------------------------------------ build
    def _build(self) -> None:
        grid: dict[tuple[int, int], int] = {}
        for code, r, c, name, lat, lon in INTERSECTION_DATA:
            idx = len(self.nodes)
            self.nodes.append(Node(idx, "inter", MARGIN + c * SPACING, MARGIN + r * SPACING,
                                   name, code, r, c, lat, lon))
            grid[(r, c)] = idx
            self.inter_ids.append(idx)
            self.code_to_node[code] = idx

        def add_term(x, y, name, code, side, main):
            idx = len(self.nodes)
            self.nodes.append(Node(idx, "term", x, y, name, code, side=side, main=main))
            self.term_ids.append(idx)
            self.code_to_node[code] = idx
            return idx

        terms: dict[tuple[str, int], int] = {}
        for c in range(3):
            x = MARGIN + c * SPACING
            terms[("N", c)] = add_term(x, 0.0, f"{COL_STREETS[c][0]} (shimol)", f"TN{c}", "N", c in MAIN_COLS)
            terms[("S", c)] = add_term(x, WORLD, f"{COL_STREETS[c][3]} (janub)", f"TS{c}", "S", c in MAIN_COLS)
        for r in range(3):
            y = MARGIN + r * SPACING
            terms[("W", r)] = add_term(0.0, y, f"{ROW_STREETS[r][0]} (g'arb)", f"TW{r}", "W", r in MAIN_ROWS)
            terms[("E", r)] = add_term(WORLD, y, f"{ROW_STREETS[r][3]} (sharq)", f"TE{r}", "E", r in MAIN_ROWS)

        def connect(a: int, b: int, name: str) -> None:
            self._add_link(a, b, name)
            self._add_link(b, a, name)

        for r in range(3):
            for c in range(3):
                me = grid[(r, c)]
                if c < 2:
                    connect(me, grid[(r, c + 1)], ROW_STREETS[r][c + 1])
                if r < 2:
                    connect(me, grid[(r + 1, c)], COL_STREETS[c][r + 1])
        for c in range(3):
            connect(terms[("N", c)], grid[(0, c)], COL_STREETS[c][0])
            connect(terms[("S", c)], grid[(2, c)], COL_STREETS[c][3])
        for r in range(3):
            connect(terms[("W", r)], grid[(r, 0)], ROW_STREETS[r][0])
            connect(terms[("E", r)], grid[(r, 2)], ROW_STREETS[r][3])

        self.upstream: list[list[int]] = [[] for _ in self.links]
        for link in self.links:
            dest = self.nodes[link.to]
            if dest.kind == "inter":
                for nxt in self.links:
                    if nxt.frm == link.to and nxt.to != link.frm:
                        link.nexts.append(nxt.idx)
                        self.upstream[nxt.idx].append(link.idx)
                        self.turns[(link.idx, nxt.idx)] = self._make_turn(link, nxt)

    def _add_link(self, a: int, b: int, name: str) -> None:
        na, nb = self.nodes[a], self.nodes[b]
        dx, dy = nb.x - na.x, nb.y - na.y
        if abs(dx) > abs(dy):
            heading = "E" if dx > 0 else "W"
        else:
            heading = "S" if dy > 0 else "N"
        ux, uy = HEAD_VEC[heading]
        nx, ny = -uy, ux  # o'ng tomon normali
        off0 = EXIT if na.kind == "inter" else 0.0
        off1 = STOP if nb.kind == "inter" else 0.0
        x0 = na.x + ux * off0 + nx * LANE
        y0 = na.y + uy * off0 + ny * LANE
        x1 = nb.x - ux * off1 + nx * LANE
        y1 = nb.y - uy * off1 + ny * LANE
        length = math.hypot(x1 - x0, y1 - y0)
        approach = OPP[heading] if nb.kind == "inter" else None
        link = Link(len(self.links), a, b, heading, name, x0, y0, x1, y1, length, ux, uy,
                    approach, na.kind == "term", nb.kind == "term")
        self.links.append(link)
        if link.is_entry:
            self.entry_of[a] = link.idx
        if link.is_exit:
            self.exit_of[b] = link.idx
        if approach:
            self.approach_link[(b, approach)] = link.idx
        if na.kind == "inter":
            self.out_link[(a, heading)] = link.idx

    def _make_turn(self, a: Link, b: Link) -> Turn:
        x0, y0, x1, y1 = a.x1, a.y1, b.x0, b.y0
        if a.heading == b.heading:
            cx, cy, kind = (x0 + x1) / 2, (y0 + y1) / 2, "to'g'ri"
        else:
            if a.heading in ("E", "W"):
                cx, cy = x1, y0
            else:
                cx, cy = x0, y1
            cross = a.ux * b.uy - a.uy * b.ux
            kind = "o'ng" if cross > 0 else "chap"
        length = 0.0
        px, py = x0, y0
        for i in range(1, 9):
            t = i / 8
            qx = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1
            qy = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1
            length += math.hypot(qx - px, qy - py)
            px, py = qx, qy
        return Turn(x0, y0, cx, cy, x1, y1, max(length, 1.0), kind)

    # ---------------------------------------------------------------- queries
    def phase_of_link(self, link_idx: int) -> str | None:
        ap = self.links[link_idx].approach
        return PHASE_OF_APPROACH[ap] if ap else None

    def route(self, start_link: int, dest_term: int, blocked: set[int] | None = None,
              extra_cost: dict[int, float] | None = None) -> list[int] | None:
        """Dijkstra: start_link dan dest_term ga olib boruvchi linklar ro'yxati."""
        blocked = blocked or set()
        target = self.exit_of[dest_term]
        dist = {start_link: 0.0}
        prev: dict[int, int] = {}
        heap = [(0.0, start_link)]
        while heap:
            d, li = heapq.heappop(heap)
            if li == target:
                path = [li]
                while path[-1] in prev:
                    path.append(prev[path[-1]])
                return path[::-1]
            if d > dist.get(li, math.inf):
                continue
            for nx in self.links[li].nexts:
                if nx in blocked:
                    continue
                cost = self.links[nx].length + self.turns[(li, nx)].length
                if extra_cost:
                    cost += extra_cost.get(nx, 0.0)
                nd = d + cost
                if nd < dist.get(nx, math.inf):
                    dist[nx] = nd
                    prev[nx] = li
                    heapq.heappush(heap, (nd, nx))
        return None

    def crosswalk(self, inter: int, side: str) -> tuple[float, float, float, float]:
        n = self.nodes[inter]
        cx, cy, h = n.x, n.y, BOX + 0.5
        if side == "N":
            return (cx - h, cy - CW, cx + h, cy - CW)
        if side == "S":
            return (cx + h, cy + CW, cx - h, cy + CW)
        if side == "E":
            return (cx + CW, cy - h, cx + CW, cy + h)
        if side == "W":
            return (cx - CW, cy + h, cx - CW, cy - h)
        if side == "D1":  # NW -> SE
            return (cx - CW, cy - CW, cx + CW, cy + CW)
        return (cx + CW, cy - CW, cx - CW, cy + CW)  # D2: NE -> SW

    def meta(self) -> dict:
        """Frontend uchun statik geometriya."""
        return {
            "world": WORLD,
            "lane": LANE,
            "box": BOX,
            "cw": CW,
            "stop": STOP,
            "nodes": [
                {"idx": n.idx, "kind": n.kind, "x": n.x, "y": n.y, "name": n.name, "code": n.code,
                 "lat": n.lat, "lon": n.lon, "side": n.side, "main": n.main}
                for n in self.nodes
            ],
            "links": [
                {"idx": l.idx, "frm": l.frm, "to": l.to, "heading": l.heading, "name": l.name,
                 "x0": l.x0, "y0": l.y0, "x1": l.x1, "y1": l.y1, "length": l.length,
                 "approach": l.approach, "entry": l.is_entry, "exit": l.is_exit}
                for l in self.links
            ],
        }


NET = Network()
