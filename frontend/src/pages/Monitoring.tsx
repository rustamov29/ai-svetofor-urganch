import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Link } from "react-router-dom";
import { fmtN, Meta, PHASE_UZ, Snapshot, useLive, useMeta } from "../api";
import { ExplainPanel, Feed, Kpi } from "../components";

const PH_COLOR: Record<string, string> = { NS: "#6E56F5", EW: "#D4F25A", PED: "#F47A2C" };

function congestion(meta: Meta, s: Snapshot) {
  const inters = meta.nodes.filter((n) => n.kind === "inter");
  const q = inters.map(() => 0);
  const segs: { a: number; b: number; n: number }[] = [];
  const seen = new Set<string>();
  for (const l of meta.links) {
    if (l.entry || l.exit) continue;
    const k = [Math.min(l.frm, l.to), Math.max(l.frm, l.to)].join("-");
    if (seen.has(k)) continue;
    seen.add(k);
    segs.push({ a: l.frm, b: l.to, n: 0 });
  }
  for (const v of s.v) {
    if (!(v[5] & 8)) continue;
    const [, x, y] = v;
    inters.forEach((n, i) => { if (Math.abs(n.x - x) < 75 && Math.abs(n.y - y) < 75 && (Math.abs(n.x - x) < 6 || Math.abs(n.y - y) < 6)) q[i]++; });
    for (const sg of segs) {
      const A = meta.nodes[sg.a], B = meta.nodes[sg.b];
      if (A.x === B.x ? Math.abs(x - A.x) < 6 && y > Math.min(A.y, B.y) && y < Math.max(A.y, B.y)
        : Math.abs(y - A.y) < 6 && x > Math.min(A.x, B.x) && x < Math.max(A.x, B.x)) sg.n++;
    }
  }
  return { q, segs };
}

function MapCard({ meta, s, selected, onSelect }: { meta: Meta; s: Snapshot | null; selected: string | null; onSelect: (c: string) => void }) {
  const div = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef<Record<string, L.Marker>>({});
  const lines = useRef<L.Polyline[]>([]);
  const inters = useMemo(() => meta.nodes.filter((n) => n.kind === "inter"), [meta]);
  useEffect(() => {
    const m = L.map(div.current!, { zoomControl: true, attributionControl: true }).setView([41.5553, 60.6325], 16);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: "© OpenStreetMap contributors",
    }).addTo(m);
    map.current = m;
    const fit = L.latLngBounds(inters.map((n) => [n.lat, n.lon] as [number, number]));
    m.fitBounds(fit.pad(0.25));
    return () => { m.remove(); map.current = null; markers.current = {}; lines.current = []; };
  }, [inters]);
  useEffect(() => {
    const m = map.current;
    if (!m || !s) return;
    const { q, segs } = congestion(meta, s);
    lines.current.forEach((l) => l.remove());
    lines.current = segs.map((sg) => {
      const A = meta.nodes[sg.a], B = meta.nodes[sg.b];
      const col = sg.n >= 12 ? "#E5484D" : sg.n >= 5 ? "#F47A2C" : "#7BC043";
      return L.polyline([[A.lat, A.lon], [B.lat, B.lon]], { color: col, weight: 7, opacity: 0.75 }).addTo(m);
    });
    inters.forEach((n, i) => {
      const sig = s.sig[i];
      const ph = sig?.[0] || "NS";
      const st = sig?.[1] || "G";
      const border = st === "G" ? PH_COLOR[ph] : st === "Y" ? "#F4B740" : "#E5484D";
      const html = `<div class="inter-marker" style="border-color:${border};${selected === n.code ? "background:#D4F25A;color:#111" : ""}">${n.code} ${ph === "PED" ? "🚶" : ph === "NS" ? "↕" : "↔"} ${q[i]}</div>`;
      const icon = L.divIcon({ html, className: "", iconSize: [0, 0] });
      if (!markers.current[n.code]) {
        const mk = L.marker([n.lat, n.lon], { icon }).addTo(m);
        mk.on("click", () => onSelect(n.code));
        mk.bindTooltip(n.name, { direction: "top", offset: [0, -14] });
        markers.current[n.code] = mk;
      } else markers.current[n.code].setIcon(icon);
    });
  }, [s, meta, inters, selected, onSelect]);
  return <div ref={div} className="map" />;
}

export default function Monitoring() {
  const meta = useMeta();
  const s = useLive(false, 1000);
  const [sel, setSel] = useState<string | null>("B2");
  const k = s?.kpi;
  const bench = meta?.model?.benchmark;
  return (
    <div className="grid g-12">
      <div className="card s-12" style={{ padding: "26px 28px" }}>
        <div className="row between">
          <div>
            <span className="tag">Urganch markazi · 9 ta chorraha · real vaqt</span>
            <h1 style={{ marginTop: 10 }}>Aqlli svetoforlar <span className="m">o'zi o'ylaydi,</span> qo'shnisi bilan gaplashadi</h1>
          </div>
          <div className="row">
            <Link className="btn primary big" to="/simulyatsiya">Simulyatsiyani ochish →</Link>
            <Link className="btn big" to="/tahlil">AI tahlil ↗</Link>
          </div>
        </div>
      </div>
      <div className="s-3"><Kpi label="Hozir yo'lda" value={fmtN(k?.vehicles)} unit="mashina" sub={`${k?.stopped ?? 0} tasi to'xtab turibdi · o'rtacha ${k?.avg_speed ?? 0} km/soat`} icon="🚗" /></div>
      <div className="s-3"><Kpi tone="lime" label="O'rtacha kechikish (15 daq)" value={k?.avg_delay ?? "—"} unit="s" sub={bench ? `AI oddiy svetofordan o'rtacha ${bench.avg_improvement}% yaxshi (o'lchangan)` : "safar boshiga"} icon="⏱" /></div>
      <div className="s-3"><Kpi label="Piyodalar" value={k?.peds ?? 0} unit="kishi" sub={`${k?.peds_wait ?? 0} tasi kutmoqda`} icon="🚶" /></div>
      <div className="s-3"><Kpi tone={k?.emergencies ? "orange" : "violet"} label="Maxsus xizmatlar / kamera xabarlari" value={`${k?.emergencies ?? 0} / ${fmtN(k?.messages)}`} sub="yo'lda · chorrahalar orasida yuborilgan" icon="📡" /></div>

      <div className="card s-8">
        <div className="card-head">
          <div><h3>Urganch xaritasi</h3><div className="tiny muted">Chorrahani bosing — AI nega shu qarorni qilganini ko'rasiz. Chiziq rangi: yashil — erkin, to'q sariq — navbat, qizil — tirbandlik.</div></div>
          <div className="row"><span className="tag violet">↕ shimol–janub</span><span className="tag lime">↔ sharq–g'arb</span><span className="tag orange">🚶 piyoda</span></div>
        </div>
        {meta ? <MapCard meta={meta} s={s} selected={sel} onSelect={setSel} /> : <div className="map" />}
      </div>
      <div className="card s-4">
        <div className="card-head"><span className="tag lime">💬 Nega yashil?</span>{sel && <span className="tag">{PHASE_UZ[s?.sig?.[meta?.nodes.find((n) => n.code === sel)?.idx ?? 0]?.[0] ?? "NS"]}</span>}</div>
        {sel ? <ExplainPanel code={sel} /> : <div className="muted">Xaritadan chorraha tanlang.</div>}
      </div>
      <div className="card s-12">
        <div className="card-head"><h3>AI qarorlar lentasi</h3><span className="tiny muted">har bir qaror o'zbek tilida tushuntiriladi</span></div>
        <Feed items={s?.feed || []} />
      </div>
    </div>
  );
}
