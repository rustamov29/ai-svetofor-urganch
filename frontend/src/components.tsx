import { ReactNode, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Ambulance, Bot, Car, CheckCircle2, MessageCircleQuestion, Smartphone, Timer, TriangleAlert, User, X } from "lucide-react";
import { api, fmtS, getMeta, joinUrl, live, Meta, PHASE_UZ, Snapshot } from "./api";
import { RenderOpts, SimRenderer } from "./render";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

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
    <div className={cn("sim-canvas relative aspect-square w-full overflow-hidden rounded-[22px] bg-[#0d0d0d]", className)}>
      <canvas
        ref={ref}
        className="touch-none"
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
type Tone = "default" | "lime" | "orange" | "violet" | "ink" | "soft";

export function PageHeader({ eyebrow, title, muted, actions, children }: {
  eyebrow?: ReactNode; title: ReactNode; muted?: ReactNode; actions?: ReactNode; children?: ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-4 p-6 sm:p-7 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        {eyebrow && <Badge className="mb-3">{eyebrow}</Badge>}
        <h1 className="text-[32px] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[44px] lg:text-[52px]">
          {title} {muted && <span className="text-muted-foreground">{muted}</span>}
        </h1>
        {children}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </Card>
  );
}

export function Kpi({ label, value, unit, sub, tone = "default", icon, className }: {
  label: string; value: ReactNode; unit?: string; sub?: ReactNode; tone?: Tone; icon?: ReactNode; className?: string;
}) {
  const onDark = tone === "ink" || tone === "violet";
  const onColor = tone === "lime" || tone === "orange";
  return (
    <Card tone={tone} className={cn("flex min-h-[136px] flex-col justify-between gap-3 p-5 sm:p-6", className)}>
      <div className="flex items-start justify-between gap-3">
        <span className={cn("text-[13px] font-medium", onDark ? "text-white/80" : onColor ? "opacity-80" : "text-muted-foreground")}>{label}</span>
        {icon && (
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]",
            onDark ? "bg-white/15" : onColor ? "bg-black/10" : "bg-secondary")}>{icon}</span>
        )}
      </div>
      <div>
        <div className="tabular text-[40px] font-semibold leading-none tracking-[-0.03em] sm:text-[44px]">
          {value}{unit && <span className="ml-1.5 text-base font-medium tracking-normal opacity-70">{unit}</span>}
        </div>
        {sub && <div className={cn("mt-2 text-xs leading-snug", onDark ? "text-white/75" : "opacity-75")}>{sub}</div>}
      </div>
    </Card>
  );
}

/** Toast xabarlari endi sonner orqali (App ildizida <Toaster /> bor). */
export function useToast(): [ReactNode, (m: string) => void] {
  return [null, (m: string) => { toast(m); }];
}

export function Empty({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl bg-secondary/60 px-5 py-8 text-center text-[13px] text-muted-foreground [&_svg]:size-6 [&_svg]:opacity-60">
      {icon}
      <div className="max-w-sm">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------ explain */
const SIDE_UZ = { N: "Shimol", S: "Janub", E: "Sharq", W: "G'arb" } as const;

export function ExplainPanel({ code, onClose }: { code: string; onClose?: () => void; dark?: boolean }) {
  const [d, setD] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    const load = () => api(`/api/explain/${code}`).then((x) => alive && setD(x)).catch(() => {});
    load();
    const id = setInterval(load, 1500);
    return () => { alive = false; clearInterval(id); };
  }, [code]);
  if (!d) return <div className="text-sm text-muted-foreground">Yuklanmoqda…</div>;
  const sc = d.scores || {};
  const vals = Object.values(sc).filter((x) => x !== null) as number[];
  const max = Math.max(1, ...vals);
  const ap = d.inputs?.ap || {};
  const stageVariant = d.stage === "G" ? "lime" : d.stage === "Y" ? "orange" : "destructive";
  const barColor: Record<string, string> = { NS: "bg-violet", EW: "bg-lime", PED: "bg-orange" };
  return (
    <div className="flex flex-col gap-4 animate-fade-up">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Badge>{d.inter} · {d.mode === "ai" ? "AI rejim" : "Oddiy rejim"}</Badge>
          <h3 className="mt-2 text-lg font-semibold leading-tight">{d.name}</h3>
        </div>
        {onClose && <Button variant="secondary" size="icon" onClick={onClose} aria-label="Yopish"><X /></Button>}
      </div>
      <Badge variant={stageVariant} className="self-start px-3 py-1.5 text-[13px]">{d.summary}</Badge>
      <div className="rounded-2xl bg-secondary p-4 text-sm leading-relaxed">
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <MessageCircleQuestion className="size-3.5" /> Nega shunday? (oxirgi qaror)
        </div>
        {d.reason}
      </div>
      {vals.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-medium text-muted-foreground">AI ballari — qaysi yo'nalish muhimroq</div>
          {(["NS", "EW", "PED"] as const).map((k) => (
            <div key={k} className="grid grid-cols-[120px_1fr_40px] items-center gap-3 text-[13px]">
              <span>{PHASE_UZ[k]}</span>
              <Progress value={sc[k] === null ? 0 : Math.max(2, (100 * sc[k]) / max)} indicatorClassName={barColor[k]} />
              <span className="tabular text-right text-xs">{sc[k] === null ? "—" : sc[k]}</span>
            </div>
          ))}
        </div>
      )}
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Tomon</TableHead><TableHead>Navbat</TableHead><TableHead>Yaqinlashmoqda</TableHead>
            <TableHead>Kutish</TableHead><TableHead>Qo'shnidan</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(["N", "S", "E", "W"] as const).map((s) => ap[s] && (
            <TableRow key={s}>
              <TableCell className="font-medium">{SIDE_UZ[s]}{ap[s].blocked ? " ⛔" : ""}</TableCell>
              <TableCell>{ap[s].q}</TableCell><TableCell>{ap[s].n}</TableCell>
              <TableCell>{ap[s].maxw ? `${Math.round(ap[s].maxw)} s` : "—"}</TableCell>
              <TableCell>{ap[s].pred || "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">Kutayotgan piyodalar: <b className="text-foreground">{d.inputs?.ped_total ?? 0}</b></Badge>
        {d.forecast_ratio && d.forecast_ratio !== 0.5 && (
          <Badge variant="outline">Prognoz, shimol–janub ulushi: <b className="text-foreground">{Math.round(d.forecast_ratio * 100)}%</b></Badge>
        )}
      </div>
      {d.recent?.length > 0 && <Feed items={d.recent.slice(0, 3).map((r: any) => ({ ...r, inter: undefined }))} compact />}
    </div>
  );
}

/* --------------------------------------------------------- life timer */
export function LifeTimers({ s }: { s: Snapshot | null }) {
  const list = s?.life || [];
  if (!list.length)
    return <Empty icon={<Ambulance />}>Hozir yo'lda maxsus xizmat yo'q. Yuqoridagi tugmalar bilan chaqiring — AI yashil koridor ochadi.</Empty>;
  return (
    <div className="flex flex-col gap-3">
      {list.map((l) => {
        const done = l.actual !== null;
        const cur = done ? l.actual! : l.elapsed;
        const fixed = l.fixed;
        const saved = fixed && done ? fixed - l.actual! : null;
        const ref = Math.max(fixed || 0, l.ai_pred || 0, cur, 1);
        return (
          <div key={l.vid} className="grid gap-3 rounded-[22px] bg-orange-soft p-4 animate-fade-up">
            <div className="flex items-center justify-between gap-2">
              <b className="text-[15px]">{l.icon} {l.name}</b>
              <Badge variant={done ? "lime" : "orange"}>{done ? "Yetib keldi" : "Yo'lda"}</Badge>
            </div>
            <div className="text-xs text-muted-foreground">{l.from_name} → {l.to_name}</div>
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-xs text-muted-foreground">AI bilan</div>
                <div className="tabular text-[30px] font-semibold leading-none tracking-tight">{fmtS(cur)}</div>
              </div>
              <div className="text-right">
                <div className="text-xs text-muted-foreground">Oddiy svetofor bilan</div>
                <div className="tabular text-[30px] font-semibold leading-none tracking-tight text-[#b3a89f]">{fixed ? fmtS(fixed) : "…"}</div>
              </div>
            </div>
            <div className="space-y-1.5">
              <Progress value={(100 * cur) / ref} className="bg-white" />
              <Progress value={(100 * (fixed || 0)) / ref} className="bg-white" indicatorClassName="bg-orange" />
            </div>
            {saved !== null && saved > 0 && (
              <Badge variant="lime" className="self-start"><Timer /> {fmtS(saved)} tejaldi — hayot uchun muhim soniyalar</Badge>
            )}
            {!done && l.ai_pred && <div className="text-xs text-muted-foreground">AI prognozi: ~{fmtS(l.ai_pred)} da yetib boradi</div>}
          </div>
        );
      })}
    </div>
  );
}

/* --------------------------------------------------------------- QR */
export function QRCard({ meta, s }: { meta: Meta; s: Snapshot | null }) {
  // tunnel qayta ulansa manzil o'zgaradi — QR sahifani yangilamasdan ham yangilanib tursin
  const [pub, setPub] = useState(meta.public_url);
  useEffect(() => {
    const t = setInterval(() => getMeta(true).then((m) => setPub(m.public_url)).catch(() => {}), 15000);
    return () => clearInterval(t);
  }, []);
  const { url, warn } = joinUrl({ ...meta, public_url: pub });
  const [img, setImg] = useState("");
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: "#111111", light: "#ffffff" } }).then(setImg); }, [url]);
  const c = s?.kpi?.counts || {};
  return (
    <Card tone="lime" className="flex flex-col gap-4">
      <Badge variant="ink" className="self-start"><Smartphone /> Simulyatsiyaga qo'shiling</Badge>
      <h2 className="text-2xl font-semibold leading-tight tracking-tight">Skaner qiling — mashinangiz Urganch ko'chasida paydo bo'ladi</h2>
      <div className="grid place-items-center rounded-[22px] bg-white p-3">
        {img ? <img src={img} alt="Simulyatsiyaga qo'shilish uchun QR kod" className="qr-img w-full max-w-[230px]" /> : <div className="aspect-square w-full max-w-[230px]" />}
      </div>
      <div className="break-all text-xs font-medium text-lime-ink/80">{url}</div>
      {warn && (
        <div className="flex gap-2 rounded-2xl bg-lime-ink/10 p-3 text-xs leading-snug">
          <TriangleAlert className="size-4 shrink-0" />
          Telefonlar shu Wi-Fi tarmog'ida bo'lishi kerak. Internet orqali ulash uchun start_internet.bat ni ishga tushiring.
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Badge variant="ink"><User /> O'yinchilar: {c.player ?? 0}</Badge>
        <Badge variant="ink"><Bot /> Botlar: {c.bot ?? 0}</Badge>
        <Badge variant="ink"><Car /> Fon: {c.fon ?? 0}</Badge>
      </div>
    </Card>
  );
}

/* --------------------------------------------------------------- feed */
const FEED_TONE: Record<string, "destructive" | "orange" | "violet" | "lilac" | "default" | "lime"> = {
  favqulodda: "destructive", piyoda: "orange", adolat: "violet", stsenariy: "lilac", chegara: "default", oqim: "lime",
};

export function Feed({ items, compact = false }: { items: any[]; dark?: boolean; compact?: boolean }) {
  if (!items?.length) return <Empty icon={<CheckCircle2 />}>Qarorlar shu yerda paydo bo'ladi…</Empty>;
  return (
    <div className={cn("flex flex-col", compact ? "gap-2" : "gap-2.5")}>
      {items.map((r: any, i: number) => (
        <div key={i + String(r.t)} className="rounded-2xl bg-secondary px-4 py-3 text-[13px] leading-relaxed">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="tabular border-foreground/10 bg-card">{r.clock}</Badge>
            {r.inter && <Badge variant="outline" className="border-foreground/10 bg-card font-semibold">{r.inter}</Badge>}
            <Badge variant={FEED_TONE[r.kind] || "default"}>{r.kind}</Badge>
          </div>
          {r.reason}
        </div>
      ))}
    </div>
  );
}
