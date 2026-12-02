import { useMemo, useState } from "react";
import {
  Ambulance, Brain, Car, Check, CloudRain, FastForward, Flame, Gauge, MessageCircleQuestion, MousePointerClick, Pause,
  Radio, School, Shield, Shuffle, Siren, Snowflake, Sun, Timer, TriangleAlert, Wrench,
} from "lucide-react";
import { api, PED_COLORS, useLive, useMeta } from "../api";
import { Empty, ExplainPanel, Feed, LifeTimers, QRCard, SimCanvas, useToast } from "../components";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const SPECIALS = [
  { key: "tez", code: "103", name: "Tez yordam", icon: Ambulance, cls: "bg-destructive text-white" },
  { key: "ot", code: "101", name: "O't o'chirish", icon: Flame, cls: "bg-orange text-ink" },
  { key: "militsiya", code: "102", name: "Politsiya", icon: Shield, cls: "bg-violet text-white" },
  { key: "gaz", code: "104", name: "Gaz xizmati", icon: Siren, cls: "bg-ink text-white" },
];
const WEATHERS = [
  { key: "quruq", label: "Quruq", icon: Sun },
  { key: "yomgir", label: "Yomg'ir", icon: CloudRain },
  { key: "qor", label: "Qor", icon: Snowflake },
];
const WEATHER_NAME: Record<string, string> = { quruq: "Quruq", yomgir: "Yomg'ir", qor: "Qor" };

function ScenarioTile({ icon: Icon, title, caption, active, tone = "lime", disabled, onClick }: {
  icon: React.ElementType; title: string; caption: string; active?: boolean; tone?: "lime" | "orange"; disabled?: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "group flex min-h-[92px] flex-col items-start justify-between gap-2 rounded-[20px] p-3.5 text-left transition-all hover:-translate-y-0.5 disabled:pointer-events-none disabled:opacity-45",
        active ? (tone === "lime" ? "bg-lime text-lime-ink" : "bg-orange text-ink") : "bg-secondary hover:bg-[#e1e1de]",
      )}
    >
      <span className="flex w-full items-center justify-between">
        <span className={cn("grid size-8 place-items-center rounded-full", active ? "bg-black/10" : "bg-card")}><Icon className="size-4" /></span>
        {active && <Check className="size-4" />}
      </span>
      <span>
        <span className="block text-sm font-semibold leading-tight">{title}</span>
        <span className={cn("block text-[11.5px] leading-snug", active ? "opacity-80" : "text-muted-foreground")}>{caption}</span>
      </span>
    </button>
  );
}

export default function Simulation() {
  const meta = useMeta();
  const s = useLive(false, 250);
  const [sel, setSel] = useState<string | null>(null);
  const [accMode, setAccMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, show] = useToast();
  const opts = useMemo(() => ({ selected: sel, showNames: true, accidentMode: accMode }), [sel, accMode]);

  const act = async (action: string, body: any = {}, ok?: string) => {
    setBusy(true);
    try { await api(`/api/control/${action}`, { body }); if (ok) show(ok); }
    catch (e: any) { show(e.message); }
    finally { setBusy(false); }
  };
  if (!meta) return <Skeleton className="h-[70vh] rounded-[var(--radius)]" />;
  const fast = s?.fast;
  const legend = meta.vtypes.slice(0, 9);
  return (
    <div className="grid grid-cols-12 gap-3.5">
      <div className="col-span-12 flex flex-col gap-3.5 lg:col-span-8">
        <Card tone="ink" className="p-3 sm:p-4">
          <SimCanvas meta={meta} opts={opts} onPick={(c) => setSel(c)} className="max-h-[calc(100vh-140px)]"
            onLink={(li) => { setAccMode(false); act("accident", { link: li }, "💥 Avariya qo'shildi — qo'shni chorrahalarga xabar ketdi"); }}>
            <div className="pointer-events-none absolute left-3 top-3 flex max-w-[calc(100%-120px)] flex-wrap gap-1.5 sm:left-4 sm:top-4 sm:max-w-[calc(100%-180px)]">
              <Badge variant="lime">{s?.mode === "ai" ? <><Brain /> AI boshqaruv</> : <><Timer /> Oddiy svetofor</>}</Badge>
              {s?.rush && <Badge variant="orange"><Car /> Tirbandlik</Badge>}
              {s && <Badge variant="glass">{WEATHER_NAME[s.weather] ?? s.weather}</Badge>}
              {s && <Badge variant="glass"><Gauge /> ×{s.speed}</Badge>}
              {s?.paused && <Badge variant="orange"><Pause /> Pauza</Badge>}
            </div>
            <div className="pointer-events-none absolute right-4 top-3 text-right text-white [text-shadow:0_2px_10px_rgba(0,0,0,.5)]">
              <div className="tabular text-[28px] font-semibold leading-none tracking-tight sm:text-[40px]">{s?.clock ?? "--:--"}</div>
              <div className="mt-1 text-xs font-medium opacity-70">{s?.date}</div>
            </div>
            {fast && (
              <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-lime px-4 py-2 text-sm font-semibold text-lime-ink">
                <FastForward className="size-4" /> Bir kun 2 daqiqada — {s?.clock}
              </div>
            )}
            {accMode && (
              <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-orange px-4 py-2 text-sm font-semibold text-ink">
                <MousePointerClick className="size-4" /> Avariya qo'yish uchun yo'lni bosing
              </div>
            )}
          </SimCanvas>
          <div className="mt-3 flex flex-col gap-2 px-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/60">
              {legend.map((v) => <span key={v.key} className="inline-flex items-center gap-1.5"><i className="block h-[7px] w-3 rounded-sm" style={{ background: v.color }} />{v.name}</span>)}
              {meta.ped_kinds.map((p, i) => <span key={p.key} className="inline-flex items-center gap-1.5"><i className="block size-[7px] rounded-full" style={{ background: PED_COLORS[i] }} />{p.name}</span>)}
            </div>
            <span className="shrink-0 text-[11px] text-white/45">G'ildirak — yaqinlashtirish · sudrash — siljitish · 2× bosish — qaytarish</span>
          </div>
        </Card>

        <div className="grid grid-cols-12 gap-3.5">
          <Card className="col-span-12 md:col-span-6">
            <CardHeader>
              <CardTitle>Stsenariylar</CardTitle>
              <Badge variant="outline"><span className="size-1.5 animate-pulse2 rounded-full bg-lime-ink" /> jonli</Badge>
            </CardHeader>
            <div className="grid grid-cols-3 gap-2">
              <ScenarioTile icon={Car} title="Tirbandlik" caption={s?.rush ? "yoqilgan" : "botlar qo'shiladi"} active={!!s?.rush} disabled={busy || fast}
                onClick={() => act("rush", { on: !s?.rush }, s?.rush ? "Tirbandlik o'chirildi" : "🚗 Tirbandlik yoqildi: mashinalar kam bo'lsa botlar qo'shiladi")} />
              <ScenarioTile icon={School} title="Maktab tugadi" caption="36 ta o'quvchi" disabled={busy || fast}
                onClick={() => act("school", {}, "🏫 Maktab tugadi: 36 ta o'quvchi chiqmoqda")} />
              <ScenarioTile icon={TriangleAlert} title="Avariya" caption={accMode ? "yo'lni bosing" : "joyini tanlang"} active={accMode} tone="orange" disabled={busy || fast}
                onClick={() => setAccMode(!accMode)} />
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={busy || fast} onClick={() => act("accident", {}, "💥 Tasodifiy joyda avariya")}><Shuffle /> Tasodifiy avariya</Button>
              {s?.acc?.length ? <Button size="sm" variant="outline" onClick={() => act("clear_accidents", {}, "✅ Yo'llar ochildi")}><Wrench /> Yo'llarni ochish</Button> : null}
            </div>
            <div className="mt-5 space-y-2">
              <Label>Ob-havo</Label>
              <ToggleGroup type="single" value={s?.weather ?? ""} disabled={!!fast}
                onValueChange={(w) => w && act("weather", { w })}>
                {WEATHERS.map(({ key, label, icon: Icon }) => (
                  <ToggleGroupItem key={key} value={key}><Icon /> {label}</ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <div className="mt-4 space-y-2">
              <Label>Vaqt tezligi</Label>
              <div className="flex flex-wrap items-center gap-2">
                <ToggleGroup type="single" value={String(s?.speed ?? 1)} onValueChange={(x) => x && act("speed", { x: Number(x) })}>
                  {[1, 2, 5, 10].map((x) => <ToggleGroupItem key={x} value={String(x)} className="tabular">×{x}</ToggleGroupItem>)}
                </ToggleGroup>
                <Button variant="dark" disabled={busy || fast} onClick={() => act("fastday", {}, "⏩ Bir kun 2 daqiqada boshlandi")}>
                  <FastForward /> Bir kun 2 daqiqada
                </Button>
              </div>
            </div>
          </Card>

          <Card className="col-span-12 md:col-span-6">
            <CardHeader>
              <CardTitle><Siren className="size-[18px] text-danger" /> Maxsus xizmatni chaqirish</CardTitle>
              <Badge variant="orange"><Timer /> Hayot taymeri</Badge>
            </CardHeader>
            <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SPECIALS.map(({ key, code, name, icon: Icon, cls }) => (
                <Tooltip key={key}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      disabled={busy || fast}
                      onClick={() => act("emergency", { type: key }, `${code} ${name} chaqirildi — yashil koridor ochilmoqda`)}
                      className={cn("flex flex-col items-start gap-1 rounded-[20px] px-3.5 py-3 text-left transition-all hover:-translate-y-0.5 hover:brightness-110 disabled:pointer-events-none disabled:opacity-45", cls)}
                    >
                      <Icon className="size-5" />
                      <span className="tabular text-lg font-bold leading-none">{code}</span>
                      <span className="text-[11px] leading-tight opacity-85">{name}</span>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{name}ni chaqirish — AI yashil koridor ochadi</TooltipContent>
                </Tooltip>
              ))}
            </div>
            <LifeTimers s={s} />
          </Card>
        </div>
      </div>

      <div className="col-span-12 flex flex-col gap-3.5 lg:col-span-4">
        <QRCard meta={meta} s={s} />
        <Card>
          <CardHeader>
            <Badge variant="lime" className="px-3 py-1.5 text-[13px]"><MessageCircleQuestion /> Nega yashil?</Badge>
            <CardDescription>chorrahani bosing</CardDescription>
          </CardHeader>
          {sel ? <ExplainPanel code={sel} onClose={() => setSel(null)} />
            : <Empty icon={<MousePointerClick />}>Xaritadagi istalgan chorrahani bosing — AI hozir nima qilayotgani va nima uchun shunday qaror qilganini ko'rsatadi.</Empty>}
        </Card>
        <Card>
          <CardHeader className="mb-3">
            <CardTitle><Radio className="size-[18px]" /> Kameralar suhbati</CardTitle>
          </CardHeader>
          <CardDescription className="mb-3">Chorrahalar bir-biriga yuborayotgan xabarlar</CardDescription>
          <div className="mb-3 flex flex-wrap gap-1.5">
            <Badge variant="violet">Senga to'da kelyapti</Badge>
            <Badge variant="orange">Men to'ldim</Badge>
            <Badge variant="destructive">Maxsus xizmat yo'lda</Badge>
          </div>
          <Feed items={(s?.feed || []).slice(0, 4)} compact />
        </Card>
      </div>
      {toast}
    </div>
  );
}
