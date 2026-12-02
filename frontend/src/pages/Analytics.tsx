import { ReactNode, useEffect, useRef, useState } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Ambulance, Brain, CalendarDays, CalendarRange, CalendarX2, Car, ChartColumn, CloudRain, Cpu, Database, FlaskConical,
  Footprints, Gamepad2, Hourglass, Lightbulb, LineChart, ListChecks, Loader2, MessageCircleQuestion, Moon, Shuffle,
  SlidersHorizontal, Snowflake, Sun, Target, Timer, TrafficCone, TrendingUp, Trophy,
} from "lucide-react";
import { api, fmtN, fmtS } from "../api";
import { Empty, Kpi, PageHeader } from "../components";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

/* ------------------------------------------------------------ constants */
const C = {
  lime: "#D4F25A", limeSoft: "#EEF9C4", orange: "#F47A2C", orangeSoft: "#FFE3CF", violet: "#6E56F5", violetSoft: "#EEEBFE",
  ink: "#111", grid: "#E2E2E0", muted: "#6B6B67", faint: "#B5B5B0",
};
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const WEATHER: Record<string, { label: string; icon: ReactNode }> = {
  quruq: { label: "quruq", icon: <Sun /> },
  yomgir: { label: "yomg'ir", icon: <CloudRain /> },
  qor: { label: "qor", icon: <Snowflake /> },
};
// Kichik matn uchun AA kontrast: to'q-sariq fon ustida oq emas, to'q jigarrang matn
const ORANGE_SOFT = "bg-orange-soft text-[#A8430C]";

/* --------------------------------------------------------- chart styles */
const tip = {
  contentStyle: { borderRadius: 16, border: "none", boxShadow: "0 8px 24px rgba(0,0,0,.10)", fontSize: 13, padding: "10px 12px" },
  labelStyle: { fontWeight: 600, marginBottom: 4 },
  cursor: { fill: "rgba(17,17,17,.04)" },
};
const axis = { tick: { fontSize: 12, fill: C.muted }, axisLine: false, tickLine: false } as const;
// Legend matni seriya rangida emas (och lime o'qilmaydi), to'q kulrangda
const legend = {
  wrapperStyle: { fontSize: 12, paddingTop: 8 }, iconType: "circle" as const, iconSize: 8,
  formatter: (v: string) => <span style={{ color: C.muted }}>{v}</span>,
};
const chartMargin = { top: 8, right: 0, left: -6, bottom: 0 };

/* -------------------------------------------------------------- helpers */
/** Uzun AI xulosasini alohida gaplarga ajratadi (lookbehind'siz — eski brauzerlar uchun xavfsiz). */
function sentences(s: string): string[] {
  return (s || "").replace(/([.!?])\s+(?=[A-Z0-9"'«])/g, "$1\n").split("\n").map((x) => x.trim()).filter(Boolean);
}

function SectionTitle({ icon, title, desc, right, tone = "default" }: {
  icon?: ReactNode; title: ReactNode; desc?: ReactNode; right?: ReactNode; tone?: "default" | "lime" | "orange" | "violet";
}) {
  const chip = { default: "bg-secondary text-foreground", lime: "bg-lime text-lime-ink", orange: ORANGE_SOFT, violet: "bg-violet-soft text-violet" }[tone];
  return (
    <CardHeader className="flex-nowrap items-start">
      <div className="flex min-w-0 items-start gap-3">
        {icon && <span className={cn("grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]", chip)}>{icon}</span>}
        <div className="min-w-0 pt-0.5">
          <CardTitle className="text-[17px] sm:text-lg">{title}</CardTitle>
          {desc && <CardDescription className="mt-1 text-xs sm:text-[13px]">{desc}</CardDescription>}
        </div>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </CardHeader>
  );
}

function SourceTag({ src }: { src: string }) {
  if (src === "sintetik")
    return <Badge variant="lilac" title="Haqiqiy ma'lumot ulangungacha Urganchga xos qonuniyatlar asosida yaratilgan namuna"><FlaskConical /> Sintetik tarix (namuna)</Badge>;
  if (src === "simulyatsiya") return <Badge variant="lime"><Gamepad2 /> Simulyatsiyadan</Badge>;
  return <Badge variant="violet"><Shuffle /> aralash</Badge>;
}

/** Yuklanish holati — sahifa to'ri ichida joylashadi. */
function LoadingCells({ text }: { text: string }) {
  return (
    <>
      <Card className="col-span-12 p-5 sm:p-6">
        <Empty icon={<Loader2 className="animate-spin" />}>{text}</Empty>
      </Card>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="col-span-12 h-[136px] rounded-lg bg-card/70 sm:col-span-6 lg:col-span-3" />
      ))}
    </>
  );
}

/** AI xulosasi: birinchi gap — katta sarlavha, qolganlari — qisqa bloklar. */
function Summary({ title, text }: { title: string; text: string }) {
  const [lead, ...rest] = sentences(text);
  return (
    <Card tone="ink" className="col-span-12 flex flex-col gap-4 p-5 sm:p-7">
      <Badge variant="lime" className="self-start"><Brain /> {title}</Badge>
      {lead && <p className="max-w-4xl text-[19px] font-semibold leading-snug tracking-tight sm:text-[24px]">{lead}</p>}
      {rest.length > 0 && (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {rest.map((x, i) => (
            <div key={i} className="rounded-2xl bg-white/[.07] p-3.5 text-sm leading-relaxed text-white/85">{x}</div>
          ))}
        </div>
      )}
    </Card>
  );
}

/** Tavsiya: "A1 (Nom): matn" bo'lsa chorraha kodini alohida belgi qilib ko'rsatadi. */
function Rec({ text }: { text: string }) {
  const full = text.match(/^([A-Z]\d) \(([^)]+)\): (.*)$/);
  const short = !full ? text.match(/^([A-Z]\d) (.*)$/) : null;
  return (
    <div className="rounded-2xl bg-secondary p-3.5 text-[13px] leading-relaxed">
      {full ? (
        <>
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <Badge variant="ink">{full[1]}</Badge>
            <span className="font-semibold">{full[2]}</span>
          </div>
          {full[3]}
        </>
      ) : short ? (
        <><Badge variant="ink" className="mr-1.5 align-middle">{short[1]}</Badge>{short[2]}</>
      ) : text}
    </div>
  );
}

const toolbar = "col-span-12 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5";
const cardPad = "p-5 sm:p-6";

/* ================================================================ daily */
function Daily({ avail }: { avail: any }) {
  const [d, setD] = useState<string>(avail.today);
  const [r, setR] = useState<any>(null);
  const picked = useRef(false); // foydalanuvchi sanani o'zi tanlaganmi
  const back = useRef(0);
  useEffect(() => {
    setR(null);
    api(`/api/analytics/daily?d=${d}`).then((x) => {
      // kun hali yarmigacha ham yozilmagan bo'lsa — oxirgi to'liq kunni ko'rsatamiz (ko'pi bilan 7 kun orqaga)
      const prev = (() => { const t = new Date(d); t.setDate(t.getDate() - 1); return t.toISOString().slice(0, 10); })();
      const thin = x.empty || (x.series?.length ?? 0) < 12;
      if (!picked.current && thin && back.current < 7 && avail.min && prev >= avail.min) { back.current++; setD(prev); }
      else setR(x);
    }).catch(() => setR({ empty: true }));
  }, [d]); // eslint-disable-line
  const dates: string[] = [];
  if (avail.min) {
    const a = new Date(avail.min), b = new Date(avail.today);
    for (let x = new Date(b); x >= a; x.setDate(x.getDate() - 1)) dates.push(x.toISOString().slice(0, 10));
  }
  const options = dates.length ? dates : [d];
  const ok = r && !r.empty;
  const w = ok ? WEATHER[r.kpi.weather] : null;
  const em = ok ? r.emergencies : null;
  return (
    <div className="grid grid-cols-12 gap-3.5">
      <Card className={toolbar}>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={d} onValueChange={(v) => { picked.current = true; setD(v); }}>
            <SelectTrigger className="w-full sm:w-[230px]" aria-label="Sana">
              <div className="flex min-w-0 items-center gap-2">
                <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
                <SelectValue />
              </div>
            </SelectTrigger>
            <SelectContent className="max-h-[320px]">
              {options.map((x) => <SelectItem key={x} value={x}>{x}{x === avail.today ? " (bugun)" : ""}</SelectItem>)}
            </SelectContent>
          </Select>
          {ok && <SourceTag src={r.source} />}
          {ok && !r.complete && <Badge className={ORANGE_SOFT}><Hourglass /> kun hali tugamagan ({r.series.length} soat)</Badge>}
          {ok && <Badge>{w ? <>{w.icon} {w.label}</> : r.kpi.weather}</Badge>}
        </div>
        {ok && <span className="text-[13px] font-medium text-muted-foreground">{r.date_uz}</span>}
      </Card>

      {!r && <LoadingCells text="Hisoblanmoqda…" />}
      {r?.empty && (
        <Card className={cn("col-span-12", cardPad)}>
          <Empty icon={<CalendarX2 />}>
            <div className="text-[15px] font-semibold text-foreground">Bu kun uchun ma'lumot hali yo'q</div>
            <p className="mt-1.5 leading-relaxed">Simulyatsiya ishlagan sari har soat ma'lumot yoziladi. "Bir kun 2 daqiqada" tugmasi bilan butun kunni tez yaratishingiz mumkin.</p>
          </Empty>
        </Card>
      )}

      {ok && <>
        <Summary title="AI xulosasi" text={r.summary} />

        <Kpi className="col-span-12 sm:col-span-6 lg:col-span-3" tone="lime" icon={<Timer />}
          label="O'rtacha kechikish (AI)" value={r.kpi.avg_delay} unit="s" sub={`oddiy svetofor bilan ~${r.kpi.base_delay} s`} />
        <Kpi className="col-span-12 sm:col-span-6 lg:col-span-3" icon={<Hourglass />}
          label="Tejalgan vaqt" value={fmtN(r.kpi.saved_hours)} unit="soat" sub={`${r.kpi.improvement}% kam kechikish`} />
        <Kpi className="col-span-12 sm:col-span-6 lg:col-span-3" icon={<Car />}
          label="Safarlar / o'tishlar" value={fmtN(r.kpi.trips)} sub={`${fmtN(r.kpi.vehicles)} marta chorrahadan o'tildi`} />
        <Kpi className={cn("col-span-12 sm:col-span-6 lg:col-span-3", em.count ? "bg-orange-soft" : "")}
          icon={<Ambulance className={em.count ? "text-[#A8430C]" : ""} />}
          label="Maxsus xizmatlar" value={em.count}
          sub={em.avg_ai ? `AI: ${fmtS(em.avg_ai)} · oddiy: ${fmtS(em.avg_fixed)}` : "chaqiruv yo'q"} />

        <Card className={cn("col-span-12 lg:col-span-8", cardPad)}>
          <SectionTitle icon={<ChartColumn />} title="Soatlik oqim va kechikish" desc="ustun — mashinalar, chiziq — prognoz, maydon — kechikish" />
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={r.series} margin={chartMargin}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={14} />
                <YAxis yAxisId="v" {...axis} width={44} />
                <YAxis yAxisId="d" orientation="right" {...axis} width={44} unit=" s" />
                <Tooltip {...tip} />
                <Legend {...legend} />
                <Bar yAxisId="v" dataKey="vehicles" name="Mashinalar" fill={C.lime} radius={[6, 6, 0, 0]} maxBarSize={22} />
                <Line yAxisId="v" dataKey="forecast" name="Prognoz" stroke={C.violet} strokeWidth={2} dot={false} strokeDasharray="5 4" />
                <Area yAxisId="d" dataKey="base_delay" name="Kechikish: oddiy" fill={C.orangeSoft} fillOpacity={0.6} stroke={C.orange} strokeWidth={2} />
                <Area yAxisId="d" dataKey="avg_delay" name="Kechikish: AI" fill={C.limeSoft} fillOpacity={0.7} stroke={C.ink} strokeWidth={2} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className={cn("col-span-12 lg:col-span-4", cardPad)}>
          <SectionTitle icon={<Lightbulb />} tone="lime" title="AI tavsiyalari"
            right={r.recommendations.length > 0 && <Badge>{r.recommendations.length}</Badge>} />
          {r.recommendations.length ? (
            <div className="flex flex-col gap-2.5">{r.recommendations.map((x: string, i: number) => <Rec key={i} text={x} />)}</div>
          ) : <Empty icon={<ListChecks />}>Bu kun uchun tavsiya yo'q.</Empty>}
        </Card>

        <Card className={cn("col-span-12 lg:col-span-8", cardPad)}>
          <SectionTitle icon={<Trophy />} title="Chorrahalar reytingi" desc="kechikish bo'yicha saralangan" />
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Chorraha</TableHead>
                <TableHead className="text-right">Mashinalar</TableHead>
                <TableHead className="whitespace-normal text-right leading-tight">Kechikish (AI)</TableHead>
                <TableHead className="whitespace-normal text-right leading-tight">Oddiy bilan</TableHead>
                <TableHead className="whitespace-normal text-right leading-tight">Eng uzun navbat</TableHead>
                <TableHead className="text-right">Piyodalar</TableHead>
                <TableHead className="whitespace-normal text-right leading-tight"><Footprints className="mr-1 inline size-3.5 align-[-2px]" />Hammaga yo'l</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...r.inters].sort((a: any, b: any) => b.avg_delay - a.avg_delay).map((x: any) => (
                <TableRow key={x.inter}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-xs font-semibold">{x.inter}</span>
                      <span className="min-w-[150px] leading-snug text-muted-foreground">{x.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right">{fmtN(x.vehicles)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right font-semibold">{x.avg_delay} s</TableCell>
                  <TableCell className="whitespace-nowrap text-right text-muted-foreground">{x.base_delay} s</TableCell>
                  <TableCell className="whitespace-nowrap text-right">{x.max_queue}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">{fmtN(x.peds)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">{x.scrambles}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>

        <Card className={cn("col-span-12 lg:col-span-4", cardPad)}>
          <SectionTitle icon={<Ambulance />} tone="orange" title="Maxsus chaqiruvlar"
            right={em.list.length > 0 && <Badge>{em.list.length}</Badge>} />
          {em.list.length ? (
            <div className="flex max-h-[460px] flex-col gap-2 overflow-y-auto pr-0.5 scrollbar-thin">
              {em.list.map((e: any) => {
                const saved = e.ai_time != null && e.fixed_time != null ? e.fixed_time - e.ai_time : null;
                return (
                  <div key={e.id} className="rounded-2xl bg-secondary p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-[13px] font-semibold">{e.type}</span>
                      <Badge variant="outline" className="tabular border-foreground/10 bg-card">{e.time}</Badge>
                    </div>
                    <div className="mt-2.5 flex items-end justify-between gap-3">
                      <div>
                        <div className="text-xs text-muted-foreground">AI</div>
                        <div className="tabular text-xl font-semibold leading-none">{fmtS(e.ai_time)}</div>
                      </div>
                      {saved !== null && saved > 0 && <Badge variant="lime" className="tabular">−{fmtS(saved)}</Badge>}
                      <div className="text-right">
                        <div className="text-xs text-muted-foreground">Oddiy</div>
                        <div className="tabular text-xl font-semibold leading-none text-muted-foreground">{fmtS(e.fixed_time)}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : <Empty icon={<Ambulance />}>Bu kunda chaqiruv bo'lmagan.</Empty>}
        </Card>
      </>}
    </div>
  );
}

/* ============================================================== monthly */
function Monthly({ avail }: { avail: any }) {
  const months: string[] = Array.from(new Set([...(avail.months || []), avail.today.slice(0, 7)])).sort().reverse() as string[];
  const [m, setM] = useState(months[0]);
  const [r, setR] = useState<any>(null);
  useEffect(() => { setR(null); api(`/api/analytics/monthly?m=${m}`).then(setR); }, [m]);
  const label = (x: string) => `${x.slice(0, 4)}-yil ${MONTHS[parseInt(x.slice(5, 7)) - 1]}`;
  const top = r && !r.empty ? r.inters.slice(0, 6) : [];
  const maxDelay = Math.max(1, ...top.map((x: any) => x.avg_delay || 0));
  return (
    <div className="grid grid-cols-12 gap-3.5">
      <Card className={toolbar}>
        <ToggleGroup type="single" value={m} onValueChange={(v) => v && setM(v)} aria-label="Oy">
          {months.map((x) => <ToggleGroupItem key={x} value={x}>{label(x)}</ToggleGroupItem>)}
        </ToggleGroup>
        {r?.days?.length > 0 && <SourceTag src={r.days.some((d: any) => d.source === "simulyatsiya") ? "aralash" : "sintetik"} />}
      </Card>

      {!r && <LoadingCells text="Hisoblanmoqda…" />}
      {r?.empty && (
        <Card className={cn("col-span-12", cardPad)}>
          <Empty icon={<CalendarX2 />}>Bu oy uchun ma'lumot yo'q.</Empty>
        </Card>
      )}

      {r && !r.empty && <>
        <Summary title="Oylik AI xulosasi" text={r.summary} />

        <Kpi className="col-span-12 sm:col-span-6 lg:col-span-3" tone="lime" icon={<Hourglass />}
          label="Tejalgan vaqt (oy)" value={fmtN(r.kpi.saved_hours)} unit="soat" sub="haydovchilar uchun jami" />
        <Kpi className="col-span-12 sm:col-span-6 lg:col-span-3" icon={<Timer />}
          label="O'rtacha kechikish" value={r.kpi.avg_delay} unit="s" sub={`oddiy svetofor bilan ~${r.kpi.base_delay} s`} />
        <Kpi className="col-span-12 sm:col-span-6 lg:col-span-3" icon={<CalendarDays />}
          label="Ish kuni / dam olish"
          value={<span className="whitespace-nowrap text-[32px] sm:text-[36px]">{r.kpi.weekday_delay ?? "—"}<span className="text-muted-foreground/50"> / </span>{r.kpi.weekend_delay ?? "—"}</span>}
          unit="s" sub={`${fmtN(r.kpi.weekday_vehicles)} / ${fmtN(r.kpi.weekend_vehicles)} o'tish kuniga`} />
        <Kpi className="col-span-12 bg-orange-soft sm:col-span-6 lg:col-span-3" icon={<Ambulance className="text-[#A8430C]" />}
          label="Maxsus chaqiruvlar" value={r.kpi.emergencies}
          sub={r.kpi.em_ai ? `AI ${fmtS(r.kpi.em_ai)} · oddiy ${fmtS(r.kpi.em_fixed)}` : ""} />

        <Card className={cn("col-span-12 lg:col-span-8", cardPad)}>
          <SectionTitle icon={<ChartColumn />} title="Kunlik dinamika" desc="yomg'irli/qorli kunlar binafsha nuqta bilan" />
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={r.days} margin={chartMargin}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="day" {...axis} interval="preserveStartEnd" minTickGap={8} />
                <YAxis yAxisId="v" {...axis} width={48} />
                <YAxis yAxisId="d" orientation="right" {...axis} width={44} unit=" s" />
                <Tooltip {...tip} />
                <Legend {...legend} />
                <Bar yAxisId="v" dataKey="vehicles" name="O'tishlar" fill={C.lime} radius={[5, 5, 0, 0]} maxBarSize={18} />
                <Line yAxisId="d" dataKey="base_delay" name="Oddiy svetofor" stroke={C.orange} dot={false} strokeWidth={2} />
                <Line yAxisId="d" dataKey="avg_delay" name="AI" stroke={C.ink} strokeWidth={2}
                  dot={(p: any) => <circle key={p.index} cx={p.cx} cy={p.cy} r={p.payload.weather !== "quruq" ? 4 : 0} fill={C.violet} />} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className={cn("col-span-12 lg:col-span-4", cardPad)}>
          <SectionTitle icon={<Trophy />} title="Eng qiyin chorrahalar" desc="o'rtacha kechikish" />
          {top.length ? (
            <div className="flex flex-col gap-2">
              {top.map((x: any, i: number) => (
                <div key={x.inter} className="rounded-2xl bg-secondary p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="tabular text-xs font-semibold text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                      <b className="text-[13px]">{x.inter}</b>
                      <span className="truncate text-xs text-muted-foreground">{x.name}</span>
                    </div>
                    <span className="tabular shrink-0 text-[15px] font-semibold">{x.avg_delay} s</span>
                  </div>
                  <Progress value={(100 * x.avg_delay) / maxDelay} className="mt-2.5 h-1 bg-white" indicatorClassName={i === 0 ? "bg-orange" : "bg-ink/70"} />
                </div>
              ))}
            </div>
          ) : <Empty icon={<Trophy />}>Bu oy uchun ma'lumot yo'q.</Empty>}
          {r.kpi.wet_delay ? (
            <div className="mt-3 flex items-center gap-2.5 rounded-2xl bg-violet-soft p-3.5 text-[13px]">
              <CloudRain className="size-4 shrink-0 text-violet" />
              <span>Yomg'irli kunlar: <b className="tabular">{r.kpi.wet_delay} s</b> · quruq: <b className="tabular">{r.kpi.dry_delay} s</b></span>
            </div>
          ) : null}
        </Card>
      </>}
    </div>
  );
}

/* ============================================================= forecast */
function Forecast({ avail }: { avail: any }) {
  const [d, setD] = useState(avail.today);
  const [r, setR] = useState<any>(null);
  const next = (() => { const x = new Date(avail.today); x.setDate(x.getDate() + 1); return x.toISOString().slice(0, 10); })();
  useEffect(() => { setR(null); api(`/api/analytics/forecast?d=${d}`).then(setR); }, [d]);
  return (
    <div className="grid grid-cols-12 gap-3.5">
      <Card className={toolbar}>
        <ToggleGroup type="single" value={d} onValueChange={(v) => v && setD(v)} aria-label="Kun">
          <ToggleGroupItem value={avail.today}>Bugun ({avail.today})</ToggleGroupItem>
          <ToggleGroupItem value={next}>Ertaga ({next})</ToggleGroupItem>
        </ToggleGroup>
        {r?.accuracy && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="lime"><Target /> Model aniqligi: {r.accuracy}%</Badge>
            <span className="text-xs text-muted-foreground">oxirgi 7 kun bo'yicha tekshirilgan</span>
          </div>
        )}
      </Card>

      {!r && <LoadingCells text="Prognoz hisoblanmoqda…" />}
      {r && <>
        <Card className={cn("col-span-12 lg:col-span-8", cardPad)}>
          <SectionTitle icon={<TrendingUp />} tone="violet" title="Soatlik prognoz: 9 chorrahadan o'tadigan mashinalar"
            desc="ridge-regressiya: soat, hafta kuni, ob-havo, kecha va o'tgan hafta" />
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={r.series} margin={chartMargin}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={14} />
                <YAxis {...axis} width={48} />
                <Tooltip {...tip} />
                <Legend {...legend} />
                <Area dataKey="forecast" name="Prognoz" fill={C.violetSoft} fillOpacity={0.9} stroke={C.violet} strokeWidth={2} />
                <Bar dataKey="actual" name="Haqiqiy (simulyatsiya)" fill={C.lime} radius={[5, 5, 0, 0]} maxBarSize={22} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card tone="lime" className={cn("col-span-12 flex flex-col gap-4 lg:col-span-4", cardPad)}>
          <Badge variant="ink" className="self-start"><Brain /> AI prognoz asosida ishlaydi</Badge>
          <h2 className="text-2xl font-bold leading-tight tracking-tight sm:text-[28px]">Cho'qqidan oldin tayyor turadi</h2>
          <div className="flex flex-col gap-2">
            {([
              [<Moon key="i" />, <>Har tun AI oxirgi 90 kunni o'rganib, ertangi har bir soat uchun oqimni bashorat qiladi.</>],
              [<TrafficCone key="i" />, <>Simulyatsiyadagi svetoforlar shu prognozga qarab qaysi yo'nalishga ko'proq yashil berishni <b>oldindan</b> moslaydi.</>],
              [<MessageCircleQuestion key="i" />, <>"Nega yashil?" panelida "Prognoz" satri shuni ko'rsatadi.</>],
            ] as [ReactNode, ReactNode][]).map(([icon, text], i) => (
              <div key={i} className="flex gap-3 rounded-2xl bg-lime-ink/[.07] p-3.5 text-[13px] leading-relaxed [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0">
                {icon}<span>{text}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className={cn("col-span-12", cardPad)}>
          <SectionTitle icon={<CalendarRange />} title="AI rejasi: har bir chorraha uchun"
            right={<Badge className="tabular">{d}</Badge>} />
          {r.plan?.length ? (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Chorraha</TableHead>
                  <TableHead>Cho'qqi soat</TableHead>
                  <TableHead className="text-right">Oqim (soatiga)</TableHead>
                  <TableHead>Shimol–janub ulushi</TableHead>
                  <TableHead className="text-right">Max yashil ↕</TableHead>
                  <TableHead className="text-right">Max yashil ↔</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.plan.map((p: any) => (
                  <TableRow key={p.inter}>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-xs font-semibold">{p.inter}</span>
                        <span className="min-w-[150px] leading-snug text-muted-foreground">{p.name}</span>
                      </div>
                    </TableCell>
                    <TableCell><Badge variant="outline">{String(p.peak_hour).padStart(2, "0")}:00</Badge></TableCell>
                    <TableCell className="whitespace-nowrap text-right font-semibold">{fmtN(p.peak_flow)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Progress value={p.ns_share} className="w-[120px] shrink-0" indicatorClassName="bg-violet" />
                        <span className="tabular text-xs">{p.ns_share}%</span>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">{p.max_green_ns} s</TableCell>
                    <TableCell className="whitespace-nowrap text-right">{p.max_green_ew} s</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : <Empty icon={<CalendarX2 />}>Bu kun uchun reja hali yo'q.</Empty>}
        </Card>
      </>}
    </div>
  );
}

/* ================================================================ model */
function Model() {
  const [r, setR] = useState<any>(null);
  useEffect(() => { api("/api/model").then(setR); }, []);
  if (!r) return <div className="grid grid-cols-12 gap-3.5"><LoadingCells text="Yuklanmoqda…" /></div>;
  const b = r.benchmark, m = r.model;
  const NAMES: Record<string, string> = { w_queue: "Navbatdagi mashina", w_wait: "Kutish vaqti", w_approach: "Yaqinlashayotgan", w_pred: "Qo'shni chorrahadan kelayotgan", w_block: "Oldingi ko'cha to'lgan (jarima)", w_ped: "Kutayotgan piyoda", w_pedwait: "Piyoda kutish vaqti", w_scramble: "Hammaga piyoda yo'li", hyst: "Barqarorlik (gisterezis)", margin: "Almashtirish chegarasi", min_press: "Eng qisqa yashil (bosim)", gap: "Bo'sh yashilni aniqlash (s)", w_forecast: "Prognoz ta'siri" };
  const weights = m?.weights ? Object.entries(m.weights) : [];
  return (
    <div className="grid grid-cols-12 gap-3.5">
      {b && <>
        <Kpi className="col-span-12 md:col-span-4" tone="lime" icon={<TrendingUp />}
          label="O'rtacha yaxshilanish (o'lchangan)" value={b.avg_improvement} unit="%" sub="4 stsenariy · oddiy svetofor bilan solishtirildi" />
        <Kpi className="col-span-12 bg-orange-soft md:col-span-4" icon={<Ambulance className="text-[#A8430C]" />}
          label="Tez yordam tezroq yetadi" value={b.emergency_improvement} unit="%" sub={`${b.emergency.length} ta sinov · yashil koridor`} />
        <Kpi className="col-span-12 md:col-span-4" icon={<Cpu />}
          label="Model versiyasi"
          value={<span className="block break-all text-[26px] leading-tight sm:text-[28px]">{m?.version?.replace("v", "") ?? "—"}</span>}
          sub={m?.method} />

        <Card className={cn("col-span-12 lg:col-span-7", cardPad)}>
          <SectionTitle icon={<Trophy />} tone="lime" title="Benchmark: oddiy svetofor va AI" desc="o'rtacha kechikish, safar boshiga" />
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Stsenariy</TableHead>
                <TableHead className="text-right">Oddiy</TableHead>
                <TableHead className="whitespace-normal text-right leading-tight">AI (qo'lda sozlangan)</TableHead>
                <TableHead className="whitespace-normal text-right leading-tight">AI (o'qitilgan)</TableHead>
                <TableHead>Yaxshilanish</TableHead>
                <TableHead className="whitespace-normal text-right leading-tight">Piyoda kutishi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {b.scenarios.map((x: any) => (
                <TableRow key={x.scenario}>
                  <TableCell className="whitespace-nowrap font-medium">{x.scenario}</TableCell>
                  <TableCell className="whitespace-nowrap text-right text-muted-foreground">{x.oddiy.delay} s</TableCell>
                  <TableCell className="whitespace-nowrap text-right">{x.ai_qolda.delay} s</TableCell>
                  <TableCell className="whitespace-nowrap text-right font-semibold">{x.ai.delay} s</TableCell>
                  <TableCell><Badge variant="lime" className="tabular">−{x.improvement}%</Badge></TableCell>
                  <TableCell className="whitespace-nowrap text-right text-muted-foreground">{x.oddiy.ped_wait} → {x.ai.ped_wait} s</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            O'lchangan vaqt: {b.measured_at}. Har bir stsenariy 2 ta tasodifiy urug' bilan 30 daqiqalik simulyatsiyada sinalgan.
          </p>
        </Card>

        <Card className={cn("col-span-12 lg:col-span-5", cardPad)}>
          <SectionTitle icon={<LineChart />} title="O'qitish egri chizig'i" desc="kichik = yaxshi" />
          {m?.curve?.length ? (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={m.curve} margin={chartMargin}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="iter" {...axis} interval="preserveStartEnd" minTickGap={10} />
                  <YAxis {...axis} width={48} domain={["auto", "auto"]} />
                  <Tooltip {...tip} cursor={{ stroke: C.grid }} />
                  <Legend {...legend} />
                  <Line dataKey="mean" name="Nomzodlar o'rtachasi" stroke={C.faint} strokeWidth={2} dot={false} />
                  <Line dataKey="best" name="Eng yaxshi" stroke={C.ink} strokeWidth={2} dot={{ r: 2.5, fill: C.ink }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : <Empty icon={<LineChart />}>Ma'lumot yo'q.</Empty>}
        </Card>
      </>}

      <Card className={cn("col-span-12", cardPad)}>
        <SectionTitle icon={<SlidersHorizontal />} title="Model og'irliklari"
          desc="AI nimaga qancha e'tibor beradi · Cross-Entropy Method bilan simulyatsiyada o'zi topgan" />
        {weights.length ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {weights.map(([k, v]: any) => (
              <div key={k} className="flex flex-col justify-between gap-2 rounded-2xl bg-secondary p-3.5">
                <div className="text-xs leading-snug text-muted-foreground">{NAMES[k] || k}</div>
                <div className="tabular text-[22px] font-semibold leading-none tracking-tight">{Number(v).toFixed(2)}</div>
              </div>
            ))}
          </div>
        ) : <Empty icon={<Database />}>Ma'lumot yo'q.</Empty>}
      </Card>
    </div>
  );
}

/* ================================================================= page */
const TABS: [string, string, ReactNode][] = [
  ["daily", "Kunlik", <CalendarDays key="i" />],
  ["monthly", "Oylik", <CalendarRange key="i" />],
  ["forecast", "Prognoz va reja", <TrendingUp key="i" />],
  ["model", "Model", <Brain key="i" />],
];

export default function Analytics() {
  const [tab, setTab] = useState("daily");
  const [avail, setAvail] = useState<any>(null);
  useEffect(() => { api("/api/analytics/available").then(setAvail); }, []);
  return (
    <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-3.5">
      <PageHeader
        eyebrow={<><Database /> AI tahlil · ma'lumotlar bazasidan</>}
        title="Kunlik va oylik"
        muted="tahlil, prognoz"
        actions={
          <TabsList className="grid w-full grid-cols-2 rounded-[22px] sm:inline-flex sm:w-auto sm:rounded-full">
            {TABS.map(([k, l, icon]) => <TabsTrigger key={k} value={k}>{icon} {l}</TabsTrigger>)}
          </TabsList>
        }
      />
      {!avail ? (
        <div className="grid grid-cols-12 gap-3.5"><LoadingCells text="Yuklanmoqda…" /></div>
      ) : <>
        <TabsContent value="daily" className="mt-0"><Daily avail={avail} /></TabsContent>
        <TabsContent value="monthly" className="mt-0"><Monthly avail={avail} /></TabsContent>
        <TabsContent value="forecast" className="mt-0"><Forecast avail={avail} /></TabsContent>
        <TabsContent value="model" className="mt-0"><Model /></TabsContent>
      </>}
    </Tabs>
  );
}
