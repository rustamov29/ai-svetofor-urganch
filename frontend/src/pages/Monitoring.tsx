import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Car, Footprints, MessageCircleQuestion, MousePointerClick, Radio, ScrollText, Timer } from "lucide-react";
import { fmtN, Meta, PHASE_UZ, Snapshot, useLive, useMeta } from "../api";
import { Empty, ExplainPanel, Feed, Kpi, PageHeader } from "../components";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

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

function MapView({ meta, s, selected, onSelect }: { meta: Meta; s: Snapshot | null; selected: string | null; onSelect: (c: string) => void }) {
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
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(div.current!);
    return () => { ro.disconnect(); m.remove(); map.current = null; markers.current = {}; lines.current = []; };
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
  return <div ref={div} className="z-0 h-full min-h-[380px] w-full overflow-hidden rounded-[22px]" />;
}

function LegendDot({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <i className="block h-1.5 w-4 rounded-full" style={{ background: color }} />{children}
    </span>
  );
}

export default function Monitoring() {
  const meta = useMeta();
  const s = useLive(false, 1000);
  const [sel, setSel] = useState<string | null>("B2");
  const k = s?.kpi;
  const bench = meta?.model?.benchmark;
  const selPhase = sel && meta ? s?.sig?.[meta.nodes.find((n) => n.code === sel)?.idx ?? 0]?.[0] : null;
  return (
    <div className="grid grid-cols-12 gap-3.5">
      <div className="col-span-12">
        <PageHeader
          eyebrow={<><span className="size-1.5 animate-pulse2 rounded-full bg-lime-ink" /> Urganch markazi · 9 ta chorraha · jonli</>}
          title="Aqlli svetoforlar"
          muted="o'zi o'ylaydi, qo'shnisi bilan gaplashadi"
          actions={
            <>
              <Button asChild size="lg"><Link to="/simulyatsiya">Simulyatsiyani ochish <ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="secondary"><Link to="/tahlil">AI tahlil <ArrowUpRight /></Link></Button>
            </>
          }
        />
      </div>

      <Kpi className="col-span-12 sm:col-span-6 lg:col-span-3" label="Hozir yo'lda" value={fmtN(k?.vehicles)} unit="mashina"
        sub={`${k?.stopped ?? 0} tasi to'xtab turibdi · o'rtacha ${k?.avg_speed ?? 0} km/soat`} icon={<Car />} />
      <Kpi className="col-span-12 sm:col-span-6 lg:col-span-3" tone="lime" label="O'rtacha kechikish (15 daq)" value={k?.avg_delay ?? "—"} unit="s"
        sub={bench ? `AI oddiy svetofordan o'rtacha ${bench.avg_improvement}% yaxshi (simulyatsiyada o'lchangan)` : "safar boshiga"} icon={<Timer />} />
      <Kpi className="col-span-12 sm:col-span-6 lg:col-span-3" label="Piyodalar" value={k?.peds ?? 0} unit="kishi"
        sub={`${k?.peds_wait ?? 0} tasi kutmoqda`} icon={<Footprints />} />
      <Kpi className="col-span-12 sm:col-span-6 lg:col-span-3" tone={k?.emergencies ? "orange" : "violet"} label="Maxsus xizmatlar / kamera xabarlari"
        value={`${k?.emergencies ?? 0} / ${fmtN(k?.messages)}`} sub="yo'lda · chorrahalar orasida yuborilgan" icon={<Radio />} />

      <Card className="col-span-12 flex flex-col lg:col-span-8 lg:h-[700px]">
        <CardHeader className="items-start">
          <div className="min-w-0">
            <CardTitle>Urganch xaritasi</CardTitle>
            <CardDescription className="mt-1 flex items-center gap-1.5"><MousePointerClick className="size-3.5" /> Chorrahani bosing — AI nega shu qarorni qilganini ko'rasiz</CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="violet">↕ shimol–janub</Badge>
            <Badge variant="lime">↔ sharq–g'arb</Badge>
            <Badge variant="orange"><Footprints /> piyoda</Badge>
          </div>
        </CardHeader>
        <div className="min-h-0 flex-1">
          {meta ? <MapView meta={meta} s={s} selected={sel} onSelect={setSel} /> : <Skeleton className="h-full min-h-[380px] rounded-[22px]" />}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
          <LegendDot color="#7BC043">erkin</LegendDot>
          <LegendDot color="#F47A2C">navbat bor</LegendDot>
          <LegendDot color="#E5484D">tirbandlik</LegendDot>
          <span className="text-xs text-muted-foreground">· belgidagi raqam — chorrahada to'xtab turgan mashinalar</span>
        </div>
      </Card>

      <Card className="col-span-12 flex flex-col lg:col-span-4 lg:h-[700px]">
        <CardHeader>
          <Badge variant="lime" className="px-3 py-1.5 text-[13px]"><MessageCircleQuestion /> Nega yashil?</Badge>
          {selPhase && <Badge>{PHASE_UZ[selPhase]}</Badge>}
        </CardHeader>
        <div className="-mr-2 min-h-0 flex-1 overflow-y-auto pr-2 scrollbar-thin">
          {sel ? <ExplainPanel code={sel} /> : <Empty icon={<MousePointerClick />}>Xaritadan chorraha tanlang.</Empty>}
        </div>
      </Card>

      <Card className="col-span-12">
        <CardHeader>
          <CardTitle><ScrollText className="size-[18px]" /> AI qarorlar lentasi</CardTitle>
          <CardDescription>har bir qaror o'zbek tilida tushuntiriladi · oxirgi 8 tasi</CardDescription>
        </CardHeader>
        <div className="[&>div]:grid [&>div]:gap-2.5 md:[&>div]:grid-cols-2">
          <Feed items={(s?.feed || []).slice(0, 8)} />
        </div>
      </Card>
    </div>
  );
}
