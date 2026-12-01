"""O'zbekiston yo'llarida uchraydigan transport turlari va maxsus xizmatlar."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class VType:
    key: str
    name: str
    length: float
    width: float
    vmax: float      # m/s
    accel: float     # m/s^2
    color: str
    share: float     # oddiy oqimdagi ulush
    special: str = ""   # "103", "101", "102", "104"
    priority: int = 0   # 3 = to'liq yashil koridor, 2 = yuqori, 1 = o'rta
    icon: str = "🚗"


VTYPES: list[VType] = [
    VType("cobalt", "Cobalt", 4.5, 1.8, 13.9, 1.6, "#e8e8ea", 0.24, icon="🚗"),
    VType("nexia", "Nexia", 4.5, 1.8, 13.9, 1.5, "#9aa4b5", 0.14, icon="🚗"),
    VType("gentra", "Gentra", 4.5, 1.8, 13.9, 1.6, "#3b4a63", 0.10, icon="🚗"),
    VType("spark", "Spark", 3.6, 1.6, 13.0, 1.4, "#8fd14f", 0.11, icon="🚙"),
    VType("damas", "Damas", 3.5, 1.5, 12.0, 1.2, "#f4f4f4", 0.13, icon="🚐"),
    VType("taksi", "Taksi", 4.5, 1.8, 13.9, 1.7, "#ffcc00", 0.09, icon="🚕"),
    VType("labo", "Labo (yuk)", 3.9, 1.6, 11.5, 1.0, "#5b8def", 0.05, icon="🛻"),
    VType("elektro", "Elektromobil", 4.6, 1.9, 13.9, 2.2, "#22c55e", 0.08, icon="🔋"),
    VType("avtobus", "Isuzu avtobus", 9.5, 2.4, 11.5, 0.9, "#1e6fd9", 0.06, icon="🚌"),
    VType("tez", "103 Tez yordam", 5.5, 2.0, 16.7, 2.2, "#ffffff", 0.0, "103", 3, "🚑"),
    VType("ot", "101 O't o'chirish", 8.0, 2.4, 15.3, 1.6, "#e11d2e", 0.0, "101", 3, "🚒"),
    VType("militsiya", "102 Politsiya", 4.7, 1.9, 16.7, 2.4, "#2563eb", 0.0, "102", 2, "🚓"),
    VType("gaz", "104 Gaz xizmati", 5.0, 2.0, 15.3, 1.8, "#f59e0b", 0.0, "104", 1, "🚨"),
]

VTYPE_INDEX = {vt.key: i for i, vt in enumerate(VTYPES)}
NORMAL_TYPES = [i for i, vt in enumerate(VTYPES) if not vt.special]
NORMAL_WEIGHTS = [VTYPES[i].share for i in NORMAL_TYPES]
SPECIAL_TYPES = [i for i, vt in enumerate(VTYPES) if vt.special]

PED_KINDS = {
    # tur: (tezlik m/s, ulush, nomi)
    "oddiy": (1.4, 0.70, "Piyoda"),
    "bola": (1.2, 0.12, "Bola"),
    "keksa": (0.9, 0.13, "Keksa"),
    "aravacha": (0.8, 0.05, "Nogironlik aravachasi"),
}
PED_KIND_LIST = list(PED_KINDS)


def vtypes_meta() -> list[dict]:
    return [
        {"idx": i, "key": vt.key, "name": vt.name, "length": vt.length, "width": vt.width,
         "color": vt.color, "special": vt.special, "priority": vt.priority, "icon": vt.icon}
        for i, vt in enumerate(VTYPES)
    ]
