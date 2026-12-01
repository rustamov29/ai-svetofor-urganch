"""AI svetofor modelini o'qitish (Cross-Entropy Method) va natijani o'lchash.

Ishga tushirish:  python -m app.train      (backend papkasidan)

Model og'irliklari simulyatsiyada sinab ko'riladi: har bir nomzod bir nechta
stsenariyda (ertalabki cho'qqi, tushlik, kechki tirbandlik) o'ynaladi va
o'rtacha kechikish + piyodalar kutishi eng kam bo'lganlari tanlanadi.
"""
from __future__ import annotations

import json
import random
import statistics
import time
from datetime import datetime

from .config import BENCHMARK_PATH, WEIGHTS_PATH
from .controller import DEFAULT_WEIGHTS
from .network import NET
from .shadow import run_shadow
from .sim import Sim
from .vehicles import VTYPE_INDEX

TUNE = {  # nom: (min, max)
    "w_wait": (0.0, 1.5),
    "w_approach": (0.0, 1.2),
    "w_pred": (0.0, 1.5),
    "w_block": (0.0, 1.5),
    "w_ped": (0.1, 1.5),
    "w_pedwait": (0.2, 3.0),
    "hyst": (0.0, 0.8),
    "margin": (0.0, 6.0),
    "min_press": (6.0, 25.0),
    "gap": (1.5, 5.0),
}

TRAIN_SCENARIOS = [  # (soat, tirbandlik, ob-havo, davomiylik s)
    (7.5, False, "quruq", 1200),
    (13.0, False, "quruq", 900),
    (17.6, True, "quruq", 1200),
]
TEST_SCENARIOS = [
    ("Ertalabki cho'qqi (08:00)", 7.75, False, "quruq", 1800),
    ("Tushlik (13:00)", 13.0, False, "quruq", 1800),
    ("Kechki tirbandlik (18:00)", 17.75, True, "quruq", 1800),
    ("Yomg'irli ertalab", 7.75, False, "yomgir", 1800),
]


def evaluate(mode: str, weights: dict | None, tod: float, rush: bool, weather: str,
             dur: float, seed: int) -> dict:
    sim = Sim(seed=seed, mode=mode, tod=tod * 3600, weights=weights)
    sim.rush = rush
    sim.set_weather(weather)
    acc = {"n": 0, "delay": 0.0, "peds": 0, "pedwait": 0.0}

    def on_trip(s, v, travel, delay):
        acc["n"] += 1
        acc["delay"] += delay

    def on_hour(s, d, h, st):
        acc["peds"] += sum(st.peds)
        acc["pedwait"] += sum(st.pedwait)

    sim.hooks = {"trip": on_trip, "hour": on_hour}
    while sim.t < dur:
        sim.tick(0.5)
    on_hour(sim, "", 0, sim.stats)
    left = len(sim.vehicles)  # tugamagan safarlar jarimasi
    return {
        "delay": acc["delay"] / max(1, acc["n"]),
        "trips": acc["n"],
        "ped_wait": acc["pedwait"] / max(1, acc["peds"]),
        "left": left,
    }


def objective(weights: dict, seed: int) -> float:
    total = 0.0
    for tod, rush, weather, dur in TRAIN_SCENARIOS:
        r = evaluate("ai", weights, tod, rush, weather, dur, seed)
        total += r["delay"] + 0.4 * r["ped_wait"] + 0.05 * r["left"]
    return total / len(TRAIN_SCENARIOS)


def train(iters: int = 6, pop: int = 12, elite: int = 4, seed: int = 11) -> dict:
    rng = random.Random(seed)
    keys = list(TUNE)
    mu = {k: DEFAULT_WEIGHTS[k] for k in keys}
    sd = {k: (TUNE[k][1] - TUNE[k][0]) / 4 for k in keys}
    best_w, best_f = dict(DEFAULT_WEIGHTS), objective(dict(DEFAULT_WEIGHTS), seed)
    curve = [{"iter": 0, "best": round(best_f, 2), "mean": round(best_f, 2)}]
    print(f"boshlang'ich (qo'lda sozlangan) baho: {best_f:.2f}")
    for it in range(1, iters + 1):
        cands = []
        for _ in range(pop):
            w = dict(DEFAULT_WEIGHTS)
            for k in keys:
                lo, hi = TUNE[k]
                w[k] = min(hi, max(lo, rng.gauss(mu[k], sd[k])))
            f = objective(w, seed + it)
            cands.append((f, w))
        cands.sort(key=lambda x: x[0])
        top = cands[:elite]
        for k in keys:
            vals = [w[k] for _, w in top]
            mu[k] = statistics.mean(vals)
            sd[k] = max(statistics.pstdev(vals), (TUNE[k][1] - TUNE[k][0]) * 0.03)
        if top[0][0] < best_f:
            # g'olibni umumiy urug'da qayta tekshiramiz
            f_check = objective(top[0][1], seed)
            if f_check < best_f:
                best_f, best_w = f_check, dict(top[0][1])
        mean_f = statistics.mean(f for f, _ in cands)
        curve.append({"iter": it, "best": round(best_f, 2), "mean": round(mean_f, 2)})
        print(f"iter {it}: eng yaxshi {best_f:.2f}, o'rtacha {mean_f:.2f}")
    return {"weights": {k: round(v, 4) for k, v in best_w.items()}, "curve": curve,
            "objective": round(best_f, 2)}


def emergency_test(weights: dict, trials: int = 8, seed: int = 99) -> list[dict]:
    """Tez yordam: oddiy svetofor va AI bilan manzilga yetish vaqti."""
    rng = random.Random(seed)
    out = []
    pairs = []
    for i in range(3):
        pairs += [(f"TN{i}", f"TS{i}"), (f"TS{i}", f"TN{i}"), (f"TW{i}", f"TE{i}"), (f"TE{i}", f"TW{i}")]
    for k in range(trials):
        sim = Sim(seed=seed + k, mode="ai", tod=rng.choice([8.0, 13.0, 18.0]) * 3600, weights=weights)
        sim.rush = k % 2 == 1
        while sim.t < 600:
            sim.tick(0.5)
        o, d = rng.choice(pairs)
        vid = sim.spawn_vehicle(NET.code_to_node[o], NET.code_to_node[d], VTYPE_INDEX["tez"], "fon")
        blob = sim.dumps()
        t_fixed = run_shadow(blob, vid, "fixed")
        t_ai = run_shadow(blob, vid, "ai")
        if t_fixed and t_ai:
            out.append({"from": o, "to": d, "fixed": round(t_fixed, 1), "ai": round(t_ai, 1)})
    return out


def benchmark(weights: dict) -> dict:
    rows = []
    for name, tod, rush, weather, dur in TEST_SCENARIOS:
        res = {}
        for label, mode, w in (("oddiy", "fixed", None), ("ai_qolda", "ai", dict(DEFAULT_WEIGHTS)),
                               ("ai", "ai", weights)):
            rs = [evaluate(mode, w, tod, rush, weather, dur, seed) for seed in (101, 102)]
            res[label] = {
                "delay": round(statistics.mean(r["delay"] for r in rs), 1),
                "ped_wait": round(statistics.mean(r["ped_wait"] for r in rs), 1),
                "trips": round(statistics.mean(r["trips"] for r in rs)),
            }
        imp = 100 * (1 - res["ai"]["delay"] / res["oddiy"]["delay"]) if res["oddiy"]["delay"] else 0
        rows.append({"scenario": name, **res, "improvement": round(imp, 1)})
        print(f"{name}: oddiy {res['oddiy']['delay']} s, AI {res['ai']['delay']} s ({imp:.0f}% yaxshi)")
    em = emergency_test(weights)
    em_imp = 0.0
    if em:
        f = statistics.mean(e["fixed"] for e in em)
        a = statistics.mean(e["ai"] for e in em)
        em_imp = 100 * (1 - a / f)
        print(f"Tez yordam: oddiy {f:.0f} s, AI {a:.0f} s ({em_imp:.0f}% tezroq)")
    avg = statistics.mean(r["improvement"] for r in rows)
    return {"scenarios": rows, "emergency": em, "emergency_improvement": round(em_imp, 1),
            "avg_improvement": round(avg, 1)}


def main() -> None:
    t0 = time.time()
    print("AI svetofor modelini o'qitish boshlandi...")
    model = train()
    WEIGHTS_PATH.write_text(json.dumps({
        "version": datetime.now().strftime("v%Y.%m.%d-%H%M"),
        "trained_at": datetime.now().isoformat(timespec="seconds"),
        "method": "Cross-Entropy Method (simulyatsiyada o'z-o'zini o'qitish)",
        **model,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    print("Model saqlandi:", WEIGHTS_PATH)
    bench = benchmark(model["weights"])
    bench["measured_at"] = datetime.now().isoformat(timespec="seconds")
    BENCHMARK_PATH.write_text(json.dumps(bench, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Tayyor ({time.time() - t0:.0f} s). Benchmark: {BENCHMARK_PATH}")


if __name__ == "__main__":
    main()
