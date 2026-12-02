import { ReactNode, useEffect, useState } from "react";
import {
  Activity, Ambulance, ArrowRight, Brain, Car, Check, ChevronLeft, ChevronRight, CircleAlert, Database, Download,
  FlaskConical, Globe, LayoutGrid, Lock, LogOut, Pause, Play, RefreshCw, RotateCcw, Save, School, Settings2,
  ShieldCheck, SlidersHorizontal, Smartphone, Table2, Timer, TrafficCone, Users, UserX,
  type LucideIcon,
} from "lucide-react";
import { api, API_BASE, fmtN } from "../api";
import { Empty, Kpi, PageHeader, useToast } from "../components";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const TABLE_UZ: Record<string, string> = {
  intersections: "Chorrahalar", settings: "Sozlamalar", hourly_stats: "Soatlik statistika", network_hourly: "Tarmoq (soatlik)",
  emergencies: "Maxsus chaqiruvlar", trips: "Safarlar", decisions: "AI qarorlari", players: "O'yinchilar",
  reports: "Hisobotlar", forecasts: "Prognozlar",
};
const SETTINGS_UZ: Record<string, [string, string]> = {
  public_url: ["Ommaviy manzil (QR uchun)", "Cloudflare tunnel bergan https://... manzil. Bo'sh qolsa avtomatik aniqlanadi."],
  rush_target: ["Tirbandlikda mashinalar soni", "Mashinalar shundan kam bo'lsa botlar qo'shiladi."],
  special_cooldown: ["Maxsus xizmat chaqiruvi oralig'i (s)", "Bitta telefon qancha vaqtda bir chaqira oladi."],
  max_emergencies: ["Bir vaqtda maxsus mashinalar", "Yo'lda ko'pi bilan nechta bo'lishi mumkin."],
  demand_mult: ["Umumiy oqim koeffitsiyenti", "1.0 = odatiy. 1.2 = 20% ko'proq mashina."],
  max_players: ["Bir vaqtda o'yinchilar", "QR orqali kirganlar soni chegarasi."],
  school_inter: ["Maktab yaqinidagi chorraha", "\"Maktab tugadi\" stsenariysi shu yerda."],
};
// Sozlamalar formasi bo'limlari (faqat ko'rinish uchun; saqlash SETTINGS_UZ kalitlari bo'yicha)
const SETTINGS_GROUPS: { title: string; icon: LucideIcon; keys: string[] }[] = [
  { title: "Ulanish va o'yinchilar", icon: Globe, keys: ["public_url", "max_players"] },
  { title: "Transport oqimi", icon: Car, keys: ["rush_target", "demand_mult"] },
  { title: "Maxsus xizmatlar", icon: Ambulance, keys: ["special_cooldown", "max_emergencies"] },
  { title: "Stsenariylar", icon: School, keys: ["school_inter"] },
];
const NUMERIC_SETTINGS = new Set(["rush_target", "special_cooldown", "max_emergencies", "demand_mult", "max_players"]);
const INTER_COLS: [string, string][] = [
  ["min_green", "Min yashil"], ["max_green", "Max yashil"], ["yellow", "Sariq"], ["all_red", "Umumiy qizil"],
  ["max_red", "Max kutish"], ["scramble_threshold", "Piyoda chegarasi"], ["ped_ext_max", "Piyoda uzaytirish"],
];
const TABS: [string, string, LucideIcon][] = [
  ["overview", "Umumiy", LayoutGrid], ["inters", "Chorrahalar", TrafficCone],
  ["settings", "Sozlamalar", Settings2], ["tables", "Ma'lumotlar bazasi", Database],
];

/* ------------------------------------------------------------ pin gate */
function PinGate({ onOk }: { onOk: (p: string) => void }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const go = async () => {
    try { await api("/api/admin/overview", { pin }); sessionStorage.setItem("pin", pin); onOk(pin); }
    catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="flex justify-center pt-4 sm:pt-12">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <span className="grid size-14 place-items-center rounded-[20px] bg-lime text-lime-ink">
            <Lock className="size-6" />
          </span>
          <Badge><ShieldCheck /> Himoyalangan</Badge>
        </div>
        <h2 className="text-[28px] font-bold leading-tight tracking-[-0.02em]">Boshqaruv paneli</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Ma'lumotlar bazasi, chorraha sozlamalari va simulyatsiyani boshqarish. PIN kodni kiriting.
        </p>
        <div className="mt-6 grid gap-2">
          <Label htmlFor="admin-pin">PIN kod</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="admin-pin" className="flex-1" type="password" inputMode="numeric" autoComplete="off" autoFocus
              placeholder="PIN" value={pin}
              onChange={(e) => setPin(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()}
            />
            <Button className="h-11" onClick={go}>Kirish <ArrowRight /></Button>
          </div>
        </div>
        {err && (
          <div className="mt-3 flex items-start gap-2 rounded-2xl bg-danger/10 px-4 py-3 text-[13px] font-medium text-danger">
            <CircleAlert className="mt-px size-4 shrink-0" />{err}
          </div>
        )}
        <p className="mt-6 text-xs leading-snug text-muted-foreground">
          Standart PIN README faylida yozilgan; ADMIN_PIN muhit o'zgaruvchisi bilan almashtiriladi.
        </p>
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------- shared */
// Bitta amal: chapda nomi va izohi, o'ngda tugma (mobil ekranda ustma-ust)
function ActionRow({ title, caption, children }: { title: ReactNode; caption: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-[22px] bg-secondary/70 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="text-sm font-semibold">{title}</div>
        <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{caption}</p>
      </div>
      <div className="flex shrink-0 [&>*]:w-full sm:[&>*]:w-auto">{children}</div>
    </div>
  );
}

function CardIconTitle({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return <CardTitle><Icon className="size-[18px] text-muted-foreground" />{children}</CardTitle>;
}

/* ------------------------------------------------------------ overview */
function Overview({ pin, show }: { pin: string; show: (m: string) => void }) {
  const [o, setO] = useState<any>(null);
  const load = () => api("/api/admin/overview", { pin }).then(setO).catch((e) => show(e.message));
  useEffect(() => { load(); const id = setInterval(load, 3000); return () => clearInterval(id); }, []); // eslint-disable-line
  const act = async (a: string, body: any = {}, msg = "Bajarildi") => {
    if (a === "reset" && !confirm("Simulyatsiya qayta boshlansinmi? Yo'ldagi barcha mashinalar o'chadi (bazadagi ma'lumotlar saqlanadi).")) return;
    if (a === "regen_history" && !confirm("Sintetik tarix qayta yaratilsinmi? Eski sintetik yozuvlar, hisobotlar va prognozlar o'chiriladi.")) return;
    try { await api(`/api/admin/${a}`, { body, pin }); show(msg); load(); } catch (e: any) { show(e.message); }
  };
  if (!o) {
    return (
      <div className="grid grid-cols-12 gap-3.5">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="col-span-12 h-[136px] rounded-[28px] sm:col-span-6 lg:col-span-3" />)}
        <Skeleton className="col-span-12 h-80 rounded-[28px] lg:col-span-6" />
        <Skeleton className="col-span-12 h-80 rounded-[28px] lg:col-span-6" />
        <span className="sr-only">Yuklanmoqda…</span>
      </div>
    );
  }
  const total = Object.values(o.counts).reduce((a: any, b: any) => a + b, 0) as number;
  return (
    <div className="grid grid-cols-12 gap-3.5">
      <div className="col-span-12 sm:col-span-6 lg:col-span-3">
        <Kpi tone={o.paused ? "orange" : "lime"} label="Simulyatsiya" value={o.paused ? "Pauza" : "Ishlamoqda"}
          sub={`${o.date} · ${o.clock} · ×${o.speed}`} icon={o.paused ? <Pause /> : <Activity />} />
      </div>
      <div className="col-span-12 sm:col-span-6 lg:col-span-3">
        <Kpi label="Rejim" value={o.mode === "ai" ? "AI" : "Oddiy"} sub="svetoforlarni boshqarish"
          icon={o.mode === "ai" ? <Brain /> : <Timer />} />
      </div>
      <div className="col-span-12 sm:col-span-6 lg:col-span-3">
        <Kpi label="Onlayn o'yinchilar" value={o.players_online} sub={`soya hisoblari: ${o.shadow_jobs}`} icon={<Users />} />
      </div>
      <div className="col-span-12 sm:col-span-6 lg:col-span-3">
        <Kpi tone="violet" label="Bazadagi yozuvlar" value={fmtN(total)} sub="barcha jadvallar" icon={<Database />} />
      </div>

      <Card className="col-span-12 flex flex-col p-5 sm:p-6 lg:col-span-6">
        <CardHeader>
          <CardIconTitle icon={SlidersHorizontal}>Boshqaruv</CardIconTitle>
          <Badge variant={o.paused ? "orange" : "lime"}>{o.paused ? "Pauza" : "Ishlamoqda"}</Badge>
        </CardHeader>
        <div className="grid gap-2">
          {o.paused ? (
            <ActionRow title="Simulyatsiya pauzada" caption="Simulyatsiya to'xtagan joyidan davom etadi.">
              <Button onClick={() => act("resume", {}, "▶ Davom etmoqda")}><Play /> Davom ettirish</Button>
            </ActionRow>
          ) : (
            <ActionRow title="Simulyatsiya ishlamoqda" caption="Vaqt to'xtaydi, mashinalar joyida qoladi.">
              <Button variant="dark" onClick={() => act("pause", {}, "⏸ To'xtatildi")}><Pause /> To'xtatish</Button>
            </ActionRow>
          )}
          <ActionRow title="Qayta boshlash" caption="Yo'ldagi barcha mashinalar o'chadi, bazadagi ma'lumotlar saqlanadi.">
            <Button variant="destructive" onClick={() => act("reset", {}, "🔄 Simulyatsiya qayta boshlandi")}><RotateCcw /> Reset</Button>
          </ActionRow>
          <ActionRow title="O'yinchilar" caption="QR orqali kirgan barcha o'yinchilar yo'ldan olib tashlanadi.">
            <Button variant="outline" onClick={() => act("clear_players", {}, "O'yinchilar tozalandi")}><UserX /> O'yinchilarni tozalash</Button>
          </ActionRow>
        </div>
        <Separator className="my-5" />
        <div className="grid gap-3">
          <div>
            <div className="text-sm font-semibold">Svetofor rejimi (taqqoslash uchun)</div>
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
              AI — signallar transport oqimiga qarab moslashadi. Oddiy — qat'iy vaqt bo'yicha ishlaydi.
            </p>
          </div>
          <ToggleGroup
            type="single" value={o.mode} className="self-start"
            onValueChange={(v) => {
              if (v === "ai") act("mode", { mode: "ai" }, "🧠 AI rejim");
              else if (v === "fixed") act("mode", { mode: "fixed" }, "⏲ Oddiy svetofor rejimi");
            }}
          >
            <ToggleGroupItem value="ai" className="px-5"><Brain /> AI</ToggleGroupItem>
            <ToggleGroupItem value="fixed" className="px-5"><Timer /> Oddiy svetofor</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </Card>

      <Card className="col-span-12 flex flex-col p-5 sm:p-6 lg:col-span-6">
        <CardHeader>
          <CardIconTitle icon={Database}>Ma'lumotlar</CardIconTitle>
        </CardHeader>
        <div className="grid gap-2">
          <ActionRow title="Prognoz va hisobotlar" caption="Hisobotlar va prognozlar o'chirilib, qaytadan hisoblanadi.">
            <Button variant="outline" onClick={() => act("recompute", {}, "Hisobot va prognozlar qayta hisoblandi")}>
              <RefreshCw /> Qayta hisoblash
            </Button>
          </ActionRow>
          <ActionRow title="Sintetik tarix" caption="Eski sintetik yozuvlar, hisobotlar va prognozlar o'chiriladi va yangidan yaratiladi.">
            <Button variant="outline" onClick={() => act("regen_history", {}, "Sintetik tarix qayta yaratildi")}>
              <FlaskConical /> Qayta yaratish
            </Button>
          </ActionRow>
        </div>
        <Separator className="my-5" />
        <div className="grid gap-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Smartphone className="size-4 text-muted-foreground" /> Telefonlar uchun lokal manzil
          </div>
          {o.lan_urls.length ? (
            <div className="flex flex-wrap gap-1.5">
              {o.lan_urls.map((u: string) => (
                <Badge key={u} variant="outline" className="max-w-full whitespace-normal break-all font-mono text-[12px]">{u}</Badge>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">topilmadi</p>
          )}
        </div>
      </Card>

      <Card className="col-span-12 p-5 sm:p-6">
        <CardHeader>
          <div>
            <CardIconTitle icon={Table2}>Jadvallar</CardIconTitle>
            <CardDescription className="mt-1">har bir jadvaldagi yozuvlar soni</CardDescription>
          </div>
          <Badge variant="outline" className="tabular">jami: <b>{fmtN(total)}</b></Badge>
        </CardHeader>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {Object.entries(o.counts).map(([k, v]: any) => (
            <div key={k} className="min-w-0 rounded-2xl bg-secondary px-4 py-3">
              <div className="truncate text-xs text-muted-foreground">{TABLE_UZ[k] || k}</div>
              <div className="tabular mt-1 text-[22px] font-semibold leading-tight tracking-tight">{fmtN(v)}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------- intersections */
function Intersections({ pin, show }: { pin: string; show: (m: string) => void }) {
  const [rows, setRows] = useState<any[]>([]);
  const [edit, setEdit] = useState<Record<string, any>>({});
  const load = () => api("/api/admin/intersections", { pin }).then(setRows);
  useEffect(() => { load(); }, []); // eslint-disable-line
  const save = async (id: string) => {
    try { await api(`/api/admin/intersections/${id}`, { method: "PUT", body: edit[id], pin }); show(`${id} saqlandi — simulyatsiyaga darhol qo'llandi`); setEdit((e) => ({ ...e, [id]: undefined })); load(); }
    catch (e: any) { show(e.message); }
  };
  return (
    <Card className="p-5 sm:p-6">
      <CardHeader className="items-start">
        <div>
          <CardIconTitle icon={TrafficCone}>Chorrahalar sozlamalari</CardIconTitle>
          <CardDescription className="mt-1">soniyalarda · xavfsizlik chegaralari: min yashil ≥ 5 s, sariq ≥ 3 s</CardDescription>
        </div>
        <p className="max-w-xs text-xs leading-snug text-muted-foreground">
          Qiymatni o'zgartiring va qator oxiridagi «Saqlash» tugmasini bosing.
        </p>
      </CardHeader>
      {rows.length === 0 ? (
        <div className="grid gap-2">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border">
          <Table>
            <TableHeader className="[&_tr]:border-0">
              <TableRow className="bg-secondary hover:bg-secondary">
                <TableHead className="sticky left-0 z-10 bg-secondary">Chorraha</TableHead>
                {INTER_COLS.map(([, l]) => <TableHead key={l}>{l}</TableHead>)}
                <TableHead>Maktab</TableHead>
                <TableHead className="min-w-[120px]"><span className="sr-only">Saqlash</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const e = edit[r.id] || {};
                const dirty = !!edit[r.id];
                return (
                  <TableRow key={r.id} className={cn(dirty ? "bg-lime-soft hover:bg-lime-soft" : "hover:bg-transparent")}>
                    <TableCell className={cn("sticky left-0 z-10 min-w-[140px] max-w-[200px]", dirty ? "bg-lime-soft" : "bg-card")}>
                      <div className="font-semibold">{r.id}</div>
                      <div className="text-xs leading-snug text-muted-foreground">{r.name}</div>
                    </TableCell>
                    {INTER_COLS.map(([k, l]) => (
                      <TableCell key={k}>
                        <Input
                          type="number" step="1" aria-label={`${r.id} — ${l}`}
                          className={cn("tabular h-9 w-20 rounded-xl px-3 text-sm", dirty ? "bg-card" : "bg-secondary")}
                          value={e[k] ?? r[k]}
                          onChange={(ev) => setEdit((x) => ({ ...x, [r.id]: { ...(x[r.id] || {}), [k]: parseFloat(ev.target.value) } }))}
                        />
                      </TableCell>
                    ))}
                    <TableCell>
                      <Switch
                        aria-label={`${r.id} — maktab yaqinida`}
                        checked={!!(e.school ?? r.school)}
                        onCheckedChange={(c) => setEdit((x) => ({ ...x, [r.id]: { ...(x[r.id] || {}), school: c ? 1 : 0 } }))}
                      />
                    </TableCell>
                    <TableCell>
                      {edit[r.id] && <Button size="sm" onClick={() => save(r.id)}><Check /> Saqlash</Button>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------ settings */
function Settings({ pin, show }: { pin: string; show: (m: string) => void }) {
  const [st, setSt] = useState<Record<string, string>>({});
  useEffect(() => { api("/api/admin/overview", { pin }).then((o) => setSt(o.settings)); }, []); // eslint-disable-line
  const save = async () => {
    const body: Record<string, string> = {};
    Object.keys(SETTINGS_UZ).forEach((k) => { if (st[k] !== undefined) body[k] = st[k]; });
    try { setSt(await api("/api/admin/settings", { method: "PUT", body, pin })); show("Sozlamalar saqlandi"); } catch (e: any) { show(e.message); }
  };
  return (
    <Card className="p-5 sm:p-6">
      <CardHeader className="items-start">
        <div>
          <CardIconTitle icon={Settings2}>Umumiy sozlamalar</CardIconTitle>
          <CardDescription className="mt-1">Saqlangandan so'ng simulyatsiyaga darhol qo'llanadi.</CardDescription>
        </div>
      </CardHeader>
      <div className="grid gap-3.5 lg:grid-cols-2">
        {SETTINGS_GROUPS.map(({ title, icon: Icon, keys }) => (
          <section key={title} className="rounded-[22px] bg-secondary/60 p-5">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-full bg-lime text-lime-ink">
                <Icon className="size-4" />
              </span>
              <h4 className="text-[15px] font-semibold">{title}</h4>
            </div>
            <div className="grid gap-4">
              {keys.map((k) => {
                const [l, h] = SETTINGS_UZ[k];
                return (
                  <div key={k} className="grid gap-1.5">
                    <Label htmlFor={`set-${k}`} className="text-[13px] text-foreground">{l}</Label>
                    <Input
                      id={`set-${k}`} className="bg-card" value={st[k] ?? ""}
                      inputMode={NUMERIC_SETTINGS.has(k) ? "decimal" : undefined}
                      placeholder={k === "public_url" ? "https://…" : undefined}
                      onChange={(e) => setSt({ ...st, [k]: e.target.value })}
                    />
                    <p className="text-xs leading-snug text-muted-foreground">{h}</p>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <div className="mt-5 flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">Barcha bo'limlardagi qiymatlar birga saqlanadi.</p>
        <Button size="lg" className="w-full sm:w-auto" onClick={save}><Save /> Saqlash</Button>
      </div>
    </Card>
  );
}

/* -------------------------------------------------------------- tables */
function Tables({ pin }: { pin: string }) {
  const [name, setName] = useState("decisions");
  const [off, setOff] = useState(0);
  const [data, setData] = useState<any>(null);
  useEffect(() => { setData(null); api(`/api/admin/table/${name}?limit=50&offset=${off}`, { pin }).then(setData); }, [name, off, pin]);
  const cols = data?.rows?.length ? Object.keys(data.rows[0]) : [];
  return (
    <Card className="p-5 sm:p-6">
      <CardHeader className="items-start">
        <div className="min-w-0">
          <CardIconTitle icon={Database}>Ma'lumotlar bazasi</CardIconTitle>
          <CardDescription className="mt-1 flex flex-wrap items-center gap-1.5">
            <span>{TABLE_UZ[name]}</span>
            <Badge variant="outline" className="font-mono text-[11px]">{name}</Badge>
            {data && <span className="tabular">· {fmtN(data.total)} ta yozuv</span>}
          </CardDescription>
        </div>
        <Button asChild>
          <a href={`${API_BASE}/api/admin/export/${name}.csv?pin=${encodeURIComponent(pin)}`}><Download /> CSV</a>
        </Button>
      </CardHeader>

      <ToggleGroup
        type="single" value={name} aria-label="Jadval"
        className="mb-4 flex flex-wrap justify-start gap-1.5 rounded-none bg-transparent p-0"
        onValueChange={(t) => { if (t) { setName(t); setOff(0); } }}
      >
        {Object.keys(TABLE_UZ).map((t) => (
          <ToggleGroupItem
            key={t} value={t}
            className="bg-secondary px-3.5 data-[state=on]:bg-ink data-[state=on]:text-white data-[state=on]:shadow-none"
          >
            {TABLE_UZ[t]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {!data ? (
        <div className="grid gap-2">
          <Skeleton className="h-10" />
          {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-9 opacity-70" />)}
          <span className="sr-only">Yuklanmoqda…</span>
        </div>
      ) : !data.rows.length ? (
        <Empty icon={<Database />}>Bu jadvalda hali yozuv yo'q.</Empty>
      ) : (
        <>
          <div className="max-h-[520px] overflow-auto rounded-2xl border scrollbar-thin">
            <table className="w-full caption-bottom text-[13px]">
              <TableHeader className="[&_tr]:border-0">
                <TableRow className="hover:bg-transparent">
                  {cols.map((c) => (
                    <TableHead key={c} className="sticky top-0 z-10 bg-secondary shadow-[inset_0_-1px_0_hsl(var(--border))]">{c}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.map((r: any, i: number) => (
                  <TableRow key={i}>
                    {cols.map((c) => (
                      <TableCell key={c} className={cn("break-words align-top", c === "reason" ? "min-w-[260px] max-w-[520px]" : "max-w-[220px]")}>
                        {String(r[c] ?? "")}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="tabular text-xs text-muted-foreground">
              {off + 1}–{Math.min(off + 50, data.total)} / {fmtN(data.total)}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={off === 0} onClick={() => setOff(Math.max(0, off - 50))}>
                <ChevronLeft /> Oldingi
              </Button>
              <Button variant="outline" size="sm" disabled={off + 50 >= data.total} onClick={() => setOff(off + 50)}>
                Keyingi <ChevronRight />
              </Button>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

/* ---------------------------------------------------------------- page */
export default function Admin() {
  const [pin, setPin] = useState<string | null>(sessionStorage.getItem("pin"));
  const [tab, setTab] = useState("overview");
  const [toast, show] = useToast();
  if (!pin) return <PinGate onOk={setPin} />;
  return (
    <Tabs value={tab} onValueChange={setTab} className="grid grid-cols-12 gap-3.5">
      <div className="col-span-12">
        <PageHeader
          eyebrow={<><Settings2 /> Ma'lumotlar bazasi · sozlamalar · nazorat</>}
          title="Boshqaruv"
          muted="paneli"
          actions={
            <Button variant="outline" size="sm" onClick={() => { sessionStorage.removeItem("pin"); setPin(null); }}>
              <LogOut /> Chiqish
            </Button>
          }
        >
          <TabsList className="mt-5 flex w-full flex-wrap justify-start rounded-[22px] sm:inline-flex sm:w-auto sm:rounded-full">
            {TABS.map(([k, l, Icon]) => (
              <TabsTrigger key={k} value={k}><Icon /> {l}</TabsTrigger>
            ))}
          </TabsList>
        </PageHeader>
      </div>
      <TabsContent value="overview" className="col-span-12 mt-0"><Overview pin={pin} show={show} /></TabsContent>
      <TabsContent value="inters" className="col-span-12 mt-0"><Intersections pin={pin} show={show} /></TabsContent>
      <TabsContent value="settings" className="col-span-12 mt-0"><Settings pin={pin} show={show} /></TabsContent>
      <TabsContent value="tables" className="col-span-12 mt-0"><Tables pin={pin} /></TabsContent>
      {toast}
    </Tabs>
  );
}
