import { useEffect, useRef, useState } from "react";

export type VType = { idx: number; key: string; name: string; length: number; width: number; color: string; special: string; priority: number; icon: string };
export type NodeM = { idx: number; kind: "inter" | "term"; x: number; y: number; name: string; code: string; lat: number; lon: number; side: string; main: boolean };
export type LinkM = { idx: number; frm: number; to: number; heading: string; name: string; x0: number; y0: number; x1: number; y1: number; length: number; approach: string | null; entry: boolean; exit: boolean };
export type Meta = {
  world: number; lane: number; box: number; cw: number; stop: number;
  nodes: NodeM[]; links: LinkM[]; vtypes: VType[]; normal_types: number[];
  ped_kinds: { key: string; name: string }[];
  terminals: { idx: number; code: string; name: string; side: string }[];
  intersections: any[]; public_url: string; lan_urls: string[]; special_cooldown: number;
  school_inter: string; weathers: Record<string, string>; model: any;
};
// [phase, stage, t, walkMask, ext]
export type Sig = [string, string, number, number, number];
export type Life = { vid: number; vt: number; name: string; icon: string; special: string; from: string; to: string; from_name: string; to_name: string; fixed: number | null; ai_pred: number | null; actual: number | null; elapsed: number };
export type Snapshot = {
  t: number; clock: string; date: string; mode: string; weather: string; rush: boolean; paused: boolean;
  v: [number, number, number, number, number, number][]; names: Record<string, string>; sig: Sig[];
  acc: [number, number][]; msgs: [number, string, number, number, number][];
  p?: [number, number, number, number][]; kpi: any; life: Life[]; speed: number; fast: boolean; feed?: any[];
};

/** Bo'sh bo'lsa — backend sayt bilan bir manzilda (noutbukdagi rejim). */
export const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export async function api<T = any>(path: string, opts: { method?: string; body?: any; pin?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.pin) headers["X-Admin-Pin"] = opts.pin;
  const r = await fetch(API_BASE + path, {
    method: opts.method || (opts.body !== undefined ? "POST" : "GET"),
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (!r.ok) {
    let msg = `Xato ${r.status}`;
    try { const j = await r.json(); msg = j.detail || msg; } catch { /* matn emas */ }
    throw new Error(msg);
  }
  return r.json();
}

let metaCache: Promise<Meta> | null = null;
export function getMeta(force = false): Promise<Meta> {
  if (!metaCache || force) metaCache = api<Meta>("/api/meta");
  return metaCache;
}
export function useMeta(): Meta | null {
  const [m, setM] = useState<Meta | null>(null);
  useEffect(() => { getMeta().then(setM).catch(() => setTimeout(() => getMeta(true).then(setM), 2000)); }, []);
  return m;
}

/* ---------------------------------------------------------------- live */
type Listener = (s: Snapshot) => void;
class Live {
  ws: WebSocket | null = null;
  last: Snapshot | null = null;
  lastAt = 0;
  interval = 100;
  listeners = new Set<Listener>();
  connected = false;
  constructor(public lite: boolean) {}
  start() {
    if (this.ws) return;
    const base = API_BASE ? API_BASE.replace(/^http/, "ws") : `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}`;
    const ws = new WebSocket(`${base}/ws${this.lite ? "?lite=1" : ""}`);
    this.ws = ws;
    ws.onopen = () => { this.connected = true; };
    ws.onmessage = (e) => {
      const s = JSON.parse(e.data) as Snapshot;
      const now = performance.now();
      if (this.lastAt) this.interval = Math.min(600, Math.max(60, 0.7 * this.interval + 0.3 * (now - this.lastAt)));
      this.lastAt = now;
      this.last = s;
      this.listeners.forEach((l) => l(s));
    };
    ws.onclose = () => { this.connected = false; this.ws = null; setTimeout(() => this.start(), 1500); };
    ws.onerror = () => ws.close();
  }
  sub(l: Listener) { this.listeners.add(l); this.start(); return () => { this.listeners.delete(l); }; }
}
const lives: Record<string, Live> = {};
export function live(lite = false): Live {
  const k = lite ? "lite" : "full";
  if (!lives[k]) lives[k] = new Live(lite);
  return lives[k];
}

/** React state yangilanishi sekinlashtirilgan (UI panellar uchun). */
export function useLive(lite = false, everyMs = 300): Snapshot | null {
  const [s, setS] = useState<Snapshot | null>(live(lite).last);
  const t = useRef(0);
  useEffect(() => live(lite).sub((snap) => {
    const now = performance.now();
    if (now - t.current >= everyMs) { t.current = now; setS(snap); }
  }), [lite, everyMs]);
  return s;
}

export function useInterval(fn: () => void, ms: number, deps: any[] = []) {
  useEffect(() => { fn(); const id = setInterval(fn, ms); return () => clearInterval(id); }, deps); // eslint-disable-line
}

/* -------------------------------------------------------------- helpers */
export const PHASE_UZ: Record<string, string> = { NS: "Shimol–janub", EW: "Sharq–g'arb", PED: "Hammaga piyoda" };
export const WEATHER_UZ: Record<string, string> = { quruq: "☀️ Quruq", yomgir: "🌧 Yomg'ir", qor: "❄️ Qor" };
export const PED_COLORS = ["#ffffff", "#5ee0ff", "#f4b740", "#c9a5ff"];
export const fmtS = (s: number | null | undefined) => {
  if (s === null || s === undefined || isNaN(s)) return "—";
  const m = Math.floor(s / 60), r = Math.round(s % 60);
  return m ? `${m}:${String(r).padStart(2, "0")}` : `${r} s`;
};
export const fmtN = (n: number | null | undefined) => (n === null || n === undefined ? "—" : Math.round(n).toLocaleString("ru-RU").replace(/,/g, " "));

export function joinUrl(meta: Meta | null): { url: string; warn: boolean } {
  const local = ["localhost", "127.0.0.1", "::1"].includes(location.hostname);
  if (meta?.public_url) return { url: meta.public_url.replace(/\/$/, "") + "/join", warn: false };
  if (!local) return { url: location.origin + "/join", warn: false };
  if (meta?.lan_urls?.length) return { url: meta.lan_urls[0] + "/join", warn: true };
  return { url: location.origin + "/join", warn: true };
}
