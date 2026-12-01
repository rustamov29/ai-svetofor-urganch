"""Soya simulyatsiya: "oddiy svetofor bilan qancha vaqt ketardi?" savoliga javob.

Joriy holat nusxalanadi va boshqa rejimda (fixed yoki ai) tezlashtirib o'ynaladi,
kerakli mashina manzilga yetguncha.
"""
from __future__ import annotations

import pickle


def run_shadow(blob: bytes, vid: int, mode: str, max_time: float = 1500.0, dt: float = 0.5) -> float | None:
    sim = pickle.loads(blob)
    sim.hooks = {}
    if sim.mode != mode:
        sim.set_mode(mode)
    t_end = sim.t + max_time
    while sim.t < t_end:
        sim.tick(dt)
        if vid not in sim.vehicles:
            res = sim.finished.get(vid)
            return res["travel"] if res else None
    return None
