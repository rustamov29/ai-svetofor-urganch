import { ReactNode, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { api, fmtS, joinUrl, live, Meta, PHASE_UZ, Snapshot } from "./api";
import { RenderOpts, SimRenderer } from "./render";

/* ------------------------------------------------------------- canvas */
export function SimCanvas({ meta, lite = false, opts, onPick, onLink, className, children }: {
  meta: Meta; lite?: boolean; opts: RenderOpts; onPick?: (code: string | null) => void;
  onLink?: (link: number) => void; className?: string; children?: ReactNode;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const rr = useRef<SimRenderer | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  useEffect(() => {
    const r = new SimRenderer(ref.current!, meta);
    rr.current = r;
    r.opts = optsRef.current;
    const L = live(lite);
    if (L.last) r.setSnapshot(L.last, L.interval);
    const un = L.sub((s) => r.setSnapshot(s, L.interval));
    r.start();
    return () => { un(); r.stop(); };
  }, [meta, lite]);
  useEffect(() => { if (rr.current) rr.current.opts = opts; }, [opts]);
  useEffect(() => {
    if (lite) return;
    const cv = ref.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); // sahifa aylanmasin, faqat xarita yaqinlashsin
      rr.current?.zoom(e.clientX, e.clientY, e.deltaY > 0 ? 1.15 : 0.87);
    };
    cv.addEventListener("wheel", onWheel, { passive: false });
    return () => cv.removeEventListener("wheel", onWheel);
  }, [lite]);

  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  return (
    <div className={className || "sim-wrap"}>
      <canvas
        ref={ref}
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, moved: false }; }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || lite) return;
          const dx = e.clientX - d.x, dy = e.clientY - d.y;
          if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
          if (d.moved) { rr.current?.pan(dx, dy); d.x = e.clientX; d.y = e.clientY; }
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d?.moved || !rr.current) return;
          const p = rr.current.toWorld(e.clientX, e.clientY);
          if (optsRef.current.accidentMode && onLink) {
            const li = rr.current.pickLink(p.x, p.y);
            if (li !== null) onLink(li);
            return;
          }
          onPick?.(rr.current.pickInter(p.x, p.y));
        }}
        onDoubleClick={() => { if (rr.current) rr.current.userView = null; }}
      />
      {children}
    </div>
  );
}

/* ----------------------------------------------------------------- ui */
export function Kpi({ label, value, unit, sub, tone = "", icon }: { label: string; value: ReactNode; unit?: string; sub?: ReactNode; tone?: string; icon?: string }) {
  return (
    <div className={`card kpi ${tone}`}>
      <div className="row between"><span className="lbl">{label}</span>{icon && <span style={{ fontSize: 20 }}>{icon}</span>}</div>
      <div>
        <div className="val mono">{value}{unit && <small>{unit}</small>}</div>
        {sub && <div className="sub">{sub}</div>}
      </div>
    </div>
  );
}

export function useToast(): [ReactNode, (m: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  const tm = useRef<any>();
  const show = (m: string) => { setMsg(m); clearTimeout(tm.current); tm.current = setTimeout(() => setMsg(null), 3200); };
  return [msg ? <div className="toast">{msg}</div> : null, show];
}

/* ------------------------------------------------------------ explain */
export function ExplainPanel({ code, onClose, dark = false }: { code: string; onClose?: () => void; dark?: boolean }) {
  const [d, setD] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    const load = () => api(`/api/explain/${code}`).then((x) => alive && setD(x)).catch(() => {});
    load();
    const id = setInterval(load, 1500);
    return () => { alive = false; clearInterval(id); };
  }, [code]);
  if (!d) return <div className="muted small">Yuklanmoqda…</div>;
  const sc = d.scores || {};
  const vals = Object.values(sc).filter((x) => x !== null) as number[];
  const max = Math.max(1, ...vals);
  const ap = d.inputs?.ap || {};
  const stageCol = d.stage === "G" ? "lime" : d.stage === "Y" ? "orange" : "danger";
  return (
    <div className="stack">
      <div className="row between">
        <div>
          <span className="tag">{d.inter} · {d.mode === "ai" ? "AI rejim" : "Oddiy rejim"}</span>
          <h3 style={{ marginTop: 8 }}>{d.name}</h3>
        </div>
        {onClose && <button className="btn round" onClick={onClose} aria-label="Yopish">✕</button>}
      </div>
      <div className="row"><span className={`tag ${stageCol}`}>{d.summary}</span></div>
      <div className={dark ? "inner" : "inner"} style={{ lineHeight: 1.5, fontSize: 14 }}>
        <div className="tiny muted" style={{ marginBottom: 4 }}>💬 Nega shunday? (oxirgi qaror)</div>
        {d.reason}
      </div>
      {vals.length > 0 && (
        <div>
          <div className="tiny muted">AI ballari (qaysi faza muhimroq)</div>
          {(["NS", "EW", "PED"] as const).map((k) => (
            <div className="score-row" key={k}>
              <span>{PHASE_UZ[k]}</span>
              <div className={`bar ${k === "PED" ? "orange" : k === "EW" ? "" : "violet"}`}><i style={{ width: `${sc[k] === null ? 0 : Math.max(2, (100 * sc[k]) / max)}%` }} /></div>
              <span className="mono tiny">{sc[k] === null ? "—" : sc[k]}</span>
            </div>
          ))}
        </div>
      )}
      <div className="table-wrap">
        <table className="t">
          <thead><tr><th>Tomon</th><th>Navbat</th><th>Yaqinlashmoqda</th><th>Kutish</th><th>Qo'shnidan</th></tr></thead>
          <tbody>
            {(["N", "S", "E", "W"] as const).map((s) => ap[s] && (
              <tr key={s}>
                <td>{{ N: "Shimol", S: "Janub", E: "Sharq", W: "G'arb" }[s]}{ap[s].blocked ? " ⛔" : ""}</td>
                <td className="mono">{ap[s].q}</td><td className="mono">{ap[s].n}</td>
                <td className="mono">{ap[s].maxw ? `${Math.round(ap[s].maxw)} s` : "—"}</td>
                <td className="mono">{ap[s].pred || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row tiny muted">
        <span>🚶 Kutayotgan piyodalar: <b>{d.inputs?.ped_total ?? 0}</b></span>
        {d.forecast_ratio && d.forecast_ratio !== 0.5 && <span>📈 Prognoz (shimol–janub ulushi): <b>{Math.round(d.forecast_ratio * 100)}%</b></span>}
      </div>
      {d.recent?.length > 0 && (
        <div className="feed">
          {d.recent.slice(0, 3).map((r: any, i: number) => (
            <div className="feed-item" key={i}><div className="meta"><span className="tag">{r.clock}</span><span className="tag">{r.kind}</span></div>{r.reason}</div>
          ))}
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------- life timer */
export function LifeTimers({ s }: { s: Snapshot | null }) {
  const list = s?.life || [];
  if (!list.length) return <div className="muted small">Hozir yo'lda maxsus xizmat yo'q. Yuqoridagi tugmalar bilan chaqiring — AI yashil koridor ochadi.</div>;
  return (
    <div className="stack">
      {list.map((l) => {
        const done = l.actual !== null;
        const cur = done ? l.actual! : l.elapsed;
        const fixed = l.fixed;
        const saved = fixed && done ? fixed - l.actual! : null;
        const ref = Math.max(fixed || 0, l.ai_pred || 0, cur, 1);
        return (
          <div className="life" key={l.vid}>
            <div className="row between">
              <b>{l.icon} {l.name}</b>
              <span className={`tag ${done ? "lime" : "orange"}`}>{done ? "Yetib keldi" : "Yo'lda"}</span>
            </div>
            <div className="tiny muted">{l.from_name} → {l.to_name}</div>
            <div className="row between">
              <div><div className="tiny muted">AI bilan</div><div className="big mono">{fmtS(cur)}</div></div>
              <div style={{ textAlign: "right" }}><div className="tiny muted">Oddiy svetofor bilan</div><div className="big mono" style={{ color: "#b8b8b8" }}>{fixed ? fmtS(fixed) : "…"}</div></div>
            </div>
            <div className="bar"><i style={{ width: `${(100 * cur) / ref}%` }} /></div>
            <div className="bar orange"><i style={{ width: `${(100 * (fixed || 0)) / ref}%` }} /></div>
            {saved !== null && saved > 0 && <div className="tag lime" style={{ justifySelf: "start" }}>⏱ {fmtS(saved)} tejaldi — hayot uchun muhim soniyalar</div>}
            {!done && l.ai_pred && <div className="tiny muted">AI prognozi: ~{fmtS(l.ai_pred)} da yetib boradi</div>}
          </div>
        );
      })}
    </div>
  );
}

/* --------------------------------------------------------------- QR */
export function QRCard({ meta, s }: { meta: Meta; s: Snapshot | null }) {
  const { url, warn } = joinUrl(meta);
  const [img, setImg] = useState("");
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: "#111111", light: "#ffffff" } }).then(setImg); }, [url]);
  const c = s?.kpi?.counts || {};
  return (
    <div className="card lime">
      <div className="card-head"><span className="tag ink">📱 Simulyatsiyaga qo'shiling</span></div>
      <h2 style={{ fontSize: 24 }}>Skaner qiling — mashinangiz Urganch ko'chasida paydo bo'ladi</h2>
      <div className="qr-box" style={{ marginTop: 14 }}>{img && <img src={img} alt="QR kod" />}</div>
      <div className="url" style={{ color: "#1a1f00", marginTop: 8 }}>{url}</div>
      {warn && <div className="tiny" style={{ marginTop: 6 }}>⚠️ Telefonlar shu Wi-Fi tarmog'ida bo'lishi kerak. Internet orqali ulash uchun README'dagi Cloudflare tunnel bo'limiga qarang.</div>}
      <div className="row" style={{ marginTop: 12 }}>
        <span className="tag ink">👤 O'yinchilar: {c.player ?? 0}</span>
        <span className="tag ink">🤖 Botlar: {c.bot ?? 0}</span>
        <span className="tag ink">🚗 Fon: {c.fon ?? 0}</span>
      </div>
    </div>
  );
}

export function Feed({ items, dark = false }: { items: any[]; dark?: boolean }) {
  if (!items?.length) return <div className="muted small">Qarorlar shu yerda paydo bo'ladi…</div>;
  const tone: Record<string, string> = { favqulodda: "danger", piyoda: "orange", adolat: "violet", stsenariy: "lilac", chegara: "", oqim: "lime" };
  return (
    <div className="feed">
      {items.map((r: any, i: number) => (
        <div className="feed-item" key={i + r.t}>
          <div className="meta"><span className="tag">{r.clock}</span><span className="tag">{r.inter}</span><span className={`tag ${tone[r.kind] || ""}`}>{r.kind}</span></div>
          {r.reason}
        </div>
      ))}
    </div>
  );
}
