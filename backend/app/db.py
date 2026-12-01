"""SQLite ma'lumotlar bazasi (boshqaruv paneli shu yerdan o'qiydi va yozadi)."""
from __future__ import annotations

import sqlite3
import threading
from typing import Any

from .config import DB_PATH
from .controller import DEFAULT_PARAMS
from .network import INTERSECTION_DATA, NET

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS intersections (
    id TEXT PRIMARY KEY, name TEXT, lat REAL, lon REAL,
    min_green REAL, max_green REAL, yellow REAL, all_red REAL, max_red REAL,
    scramble_threshold INTEGER, ped_ext_max REAL, school INTEGER DEFAULT 0, note TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS hourly_stats (
    date TEXT, hour INTEGER, inter_id TEXT, source TEXT,
    vehicles INTEGER, ns_flow INTEGER, ew_flow INTEGER, avg_delay REAL, base_delay REAL,
    max_queue INTEGER, peds INTEGER, avg_ped_wait REAL, scrambles INTEGER, weather TEXT,
    PRIMARY KEY (date, hour, inter_id)
);
CREATE TABLE IF NOT EXISTS network_hourly (
    date TEXT, hour INTEGER, source TEXT, trips INTEGER, avg_travel REAL, avg_delay REAL,
    base_delay REAL, players INTEGER, bots INTEGER, emergencies INTEGER, weather TEXT,
    PRIMARY KEY (date, hour)
);
CREATE TABLE IF NOT EXISTS emergencies (
    id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, time TEXT, type TEXT, origin TEXT, dest TEXT,
    ai_time REAL, fixed_time REAL, source TEXT, caller TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS trips (
    id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, time TEXT, kind TEXT, vtype TEXT,
    origin TEXT, dest TEXT, travel REAL, delay REAL, stops INTEGER, player TEXT
);
CREATE TABLE IF NOT EXISTS decisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, time TEXT, inter_id TEXT, phase TEXT,
    kind TEXT, reason TEXT
);
CREATE TABLE IF NOT EXISTS players (
    token TEXT PRIMARY KEY, name TEXT, vtype TEXT, created_at TEXT, vehicle_id INTEGER,
    origin TEXT, dest TEXT, status TEXT, travel REAL, fixed_travel REAL, wait REAL, stops INTEGER
);
CREATE TABLE IF NOT EXISTS reports (kind TEXT, period TEXT, created_at TEXT, data TEXT,
    PRIMARY KEY (kind, period));
CREATE TABLE IF NOT EXISTS forecasts (date TEXT, hour INTEGER, inter_id TEXT, ns REAL, ew REAL,
    PRIMARY KEY (date, hour, inter_id));
CREATE INDEX IF NOT EXISTS idx_trips_date ON trips(date);
CREATE INDEX IF NOT EXISTS idx_dec_date ON decisions(date);
"""

DEFAULT_SETTINGS = {
    "public_url": "",
    "rush_target": "100",
    "special_cooldown": "60",
    "max_emergencies": "3",
    "demand_mult": "1.0",
    "school_inter": "B1",
    "max_players": "80",
}

TABLES = ["intersections", "settings", "hourly_stats", "network_hourly", "emergencies", "trips",
          "decisions", "players", "reports", "forecasts"]


class DB:
    def __init__(self, path=DB_PATH) -> None:
        self.conn = sqlite3.connect(str(path), check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.lock = threading.RLock()
        with self.lock:
            self.conn.execute("PRAGMA journal_mode=WAL")
            self.conn.execute("PRAGMA synchronous=NORMAL")
            self.conn.executescript(SCHEMA)
            for k, v in DEFAULT_SETTINGS.items():
                self.conn.execute("INSERT OR IGNORE INTO settings VALUES (?, ?)", (k, v))
            for code, _r, _c, name, lat, lon in INTERSECTION_DATA:
                p = DEFAULT_PARAMS
                self.conn.execute(
                    "INSERT OR IGNORE INTO intersections VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (code, name, lat, lon, p["min_green"], p["max_green"], p["yellow"], p["all_red"],
                     p["max_red"], p["scramble_threshold"], p["ped_ext_max"], 1 if code == "B1" else 0, ""))
            self.conn.commit()

    # -------------------------------------------------------------- basics
    def q(self, sql: str, args: tuple = ()) -> list[dict]:
        with self.lock:
            return [dict(r) for r in self.conn.execute(sql, args).fetchall()]

    def one(self, sql: str, args: tuple = ()) -> dict | None:
        rows = self.q(sql, args)
        return rows[0] if rows else None

    def x(self, sql: str, args: tuple = ()) -> None:
        with self.lock:
            self.conn.execute(sql, args)

    def many(self, sql: str, rows: list[tuple]) -> None:
        with self.lock:
            self.conn.executemany(sql, rows)

    def commit(self) -> None:
        with self.lock:
            self.conn.commit()

    # ------------------------------------------------------------ settings
    def settings(self) -> dict[str, str]:
        return {r["key"]: r["value"] for r in self.q("SELECT key, value FROM settings")}

    def set_setting(self, key: str, value: Any) -> None:
        self.x("INSERT OR REPLACE INTO settings VALUES (?, ?)", (key, str(value)))
        self.commit()

    def intersections(self) -> list[dict]:
        order = {n.code: n.idx for n in NET.nodes}
        rows = self.q("SELECT * FROM intersections")
        return sorted(rows, key=lambda r: order.get(r["id"], 99))

    def table_counts(self) -> dict[str, int]:
        return {t: self.one(f"SELECT COUNT(*) AS n FROM {t}")["n"] for t in TABLES}
