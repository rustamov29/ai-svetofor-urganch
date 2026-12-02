import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Flag, Gauge, MapPin, Pause, RotateCcw, Route, Share2, Siren, Timer, TrafficCone } from "lucide-react";
import { api, fmtS, Meta, useLive, useMeta } from "../api";
import { LifeTimers, SimCanvas, useToast } from "../components";
import { Logo } from "../App";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

const KEY = "svetofor_token";
const RANDOM = "__random__";
const LIGHT_UZ: Record<string, { label: string; cls: string }> = {
  G: { label: "yashil", cls: "bg-[#7BC043]" },
  Y: { label: "sariq", cls: "bg-amber" },
  R: { label: "qizil", cls: "bg-danger" },
};

function VehicleTile({ icon, name, active, special, disabled, onClick }: {
  icon: string; name: string; active?: boolean; special?: boolean; disabled?: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex min-h-[84px] flex-col items-center justify-center gap-1 rounded-[18px] px-2 py-3 text-center text-xs font-medium transition-all active:scale-[.97] disabled:opacity-45",
        special ? "bg-orange-soft" : "bg-secondary",
        active && (special ? "bg-orange font-semibold text-ink" : "bg-lime font-semibold text-lime-ink ring-2 ring-lime-ink/15"),
      )}
    >
      <span className="text-[28px] leading-none">{icon}</span>
      <span className="leading-tight">{name}</span>
    </button>
  );
}

function Form({ meta, onJoined, show }: { meta: Meta; onJoined: (t: string) => void; show: (m: string) => void }) {
  const [name, setName] = useState(localStorage.getItem("svetofor_name") || "");
  const [vt, setVt] = useState("cobalt");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const normal = meta.vtypes.filter((v) => !v.special);
  const special = meta.vtypes.filter((v) => v.special);
  const go = async () => {
    setBusy(true);
    try {
      localStorage.setItem("svetofor_name", name);
      const r = await api("/api/join", { body: { name, vtype: vt, from: from || null, to: to || null } });
      localStorage.setItem(KEY, r.token);
      onJoined(r.token);
    } catch (e: any) { show(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="flex flex-col gap-3">
      <Card tone="lime" className="p-6">
        <div className="flex items-center gap-2.5">
          <Logo className="size-9 rounded-xl" />
          <span className="text-sm font-semibold">Aqlli svetofor · Urganch</span>
        </div>
        <h1 className="mt-5 text-[32px] font-bold leading-[1.05] tracking-[-0.03em]">Mashinangizni yo'lga chiqaring</h1>
        <p className="mt-2.5 text-[15px] leading-relaxed text-lime-ink/80">
          Mashinangiz katta ekrandagi Urganch ko'chalarida paydo bo'ladi. Oxirida AI sizga oddiy svetoforga nisbatan qancha vaqt tejaganini ko'rasiz.
        </p>
      </Card>

      <Card className="p-5">
        <Label htmlFor="player-name">Ismingiz (ekranda ko'rinadi)</Label>
        <Input id="player-name" className="mt-2 h-12 text-base" maxLength={18} placeholder="Masalan: Jasur" value={name} onChange={(e) => setName(e.target.value)} />
      </Card>

      <Card className="p-5">
        <CardTitle className="mb-3">Transport</CardTitle>
        <div className="grid grid-cols-3 gap-2">
          {normal.map((v) => <VehicleTile key={v.key} icon={v.icon} name={v.name} active={vt === v.key} onClick={() => setVt(v.key)} />)}
        </div>
        <Separator className="my-5" />
        <CardTitle><Siren className="size-[18px] text-orange" /> Maxsus xizmatlar</CardTitle>
        <CardDescription className="mb-3 mt-1">AI ular uchun yashil koridor ochadi. Bir telefondan {Math.round(meta.special_cooldown)} soniyada bir marta.</CardDescription>
        <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-4">
          {special.map((v) => <VehicleTile key={v.key} icon={v.icon} name={v.name} special active={vt === v.key} onClick={() => setVt(v.key)} />)}
        </div>
      </Card>

      <Card className="p-5">
        <CardTitle className="mb-3"><Route className="size-[18px]" /> Marshrut <span className="text-[13px] font-normal text-muted-foreground">(ixtiyoriy)</span></CardTitle>
        <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Qayerdan</Label>
            <Select value={from || RANDOM} onValueChange={(v) => setFrom(v === RANDOM ? "" : v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={RANDOM}>🎲 Tasodifiy</SelectItem>
                {meta.terminals.map((t) => <SelectItem key={t.code} value={t.code}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Qayerga</Label>
            <Select value={to || RANDOM} onValueChange={(v) => setTo(v === RANDOM ? "" : v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={RANDOM}>🎲 Tasodifiy</SelectItem>
                {meta.terminals.filter((t) => t.code !== from).map((t) => <SelectItem key={t.code} value={t.code}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      <div className="fixed inset-x-0 bottom-0 z-10 bg-gradient-to-t from-background from-60% to-transparent px-3.5 pb-[calc(14px+env(safe-area-inset-bottom))] pt-6">
        <Button size="lg" className="mx-auto flex h-14 w-full max-w-[492px] text-base" disabled={busy} onClick={go}>
          {busy ? "Yo'lga chiqilmoqda…" : <>Yo'lga chiqish <ArrowRight /></>}
        </Button>
      </div>
    </div>
  );
}

async function shareCard(p: any) {
  const c = document.createElement("canvas");
  c.width = 1080; c.height = 1350;
  const g = c.getContext("2d")!;
  g.fillStyle = "#111"; g.fillRect(0, 0, 1080, 1350);
  g.fillStyle = "#D4F25A"; g.beginPath(); g.arc(940, 160, 260, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#111"; g.font = "600 44px Onest, sans-serif"; g.textAlign = "right"; g.fillText("🚦 Aqlli svetofor", 1030, 150); g.textAlign = "left";
  g.fillStyle = "#fff"; g.font = "600 54px Onest, sans-serif"; g.fillText(p.name || "Mehmon", 80, 420);
  g.fillStyle = "#9a9a9a"; g.font = "500 36px Onest, sans-serif";
  g.fillText(`${p.from_name} → ${p.to_name}`.slice(0, 48), 80, 480);
  g.fillStyle = "#D4F25A"; g.font = "700 220px Onest, sans-serif"; g.fillText(fmtS(p.travel), 70, 760);
  g.fillStyle = "#fff"; g.font = "500 40px Onest, sans-serif"; g.fillText("Aqlli svetofor bilan safar vaqti", 80, 830);
  if (p.fixed) {
    g.fillStyle = "#9a9a9a"; g.fillText(`Oddiy svetofor bilan: ${fmtS(p.fixed)}`, 80, 920);
    if (p.saved > 0) {
      g.fillStyle = "#D4F25A"; g.beginPath(); (g as any).roundRect(70, 980, 940, 130, 65); g.fill();
      g.fillStyle = "#111"; g.font = "700 56px Onest, sans-serif"; g.fillText(`⏱ ${fmtS(p.saved)} tejaldi`, 120, 1065);
    }
  }
  g.fillStyle = "#666"; g.font = "500 30px Onest, sans-serif"; g.fillText("Urganch · AKHU Hackathon 2026", 80, 1260);
  const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
  const file = new File([blob], "ai-svetofor-natija.png", { type: "image/png" });
  const nav: any = navigator;
  if (nav.canShare && nav.canShare({ files: [file] })) { await nav.share({ files: [file], title: "Aqlli svetofor natijam" }); return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
}

function Driving({ meta, token, onReset, show }: { meta: Meta; token: string; onReset: () => void; show: (m: string) => void }) {
  const [p, setP] = useState<any>(null);
  const s = useLive(true, 500);
  useEffect(() => {
    let alive = true;
    const load = () => api(`/api/player/${token}`).then((x) => alive && setP(x)).catch((e) => { if (alive) { show(e.message); onReset(); } });
    load();
    const id = setInterval(load, 1000);
    return () => { alive = false; clearInterval(id); };
  }, [token]); // eslint-disable-line
  const opts = useMemo(() => ({ follow: p?.vid, highlight: p?.vid, followSpan: 150, showNames: true }), [p?.vid]);
  if (!p) return <Skeleton className="h-[70vh] rounded-[var(--radius)]" />;
  if (p.status === "bekor qilindi") {
    return (
      <Card className="flex flex-col items-center gap-3 px-6 py-10 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-secondary"><RotateCcw className="size-6" /></span>
        <h2 className="text-2xl font-semibold tracking-tight">Simulyatsiya qayta boshlandi</h2>
        <p className="max-w-sm text-sm text-muted-foreground">Katta ekranda yangi kun yoki reset boshlandi, shuning uchun mashinangiz yo'ldan olindi.</p>
        <Button size="lg" className="mt-2" onClick={onReset}>Yana o'ynash <ArrowRight /></Button>
      </Card>
    );
  }
  const done = p.status === "yetib keldi";
  const isSpecial = !!meta.vtypes.find((v) => v.key === p.vtype)?.special;
  const callSpecial = async (type: string) => {
    try { await api(`/api/player/${token}/special`, { body: { type } }); show("Chaqirildi — katta ekranda kuzating!"); } catch (e: any) { show(e.message); }
  };
  if (done) {
    return (
      <div className="flex flex-col gap-3">
        <Card tone="ink" className="relative overflow-hidden px-6 py-7">
          <div className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-lime/90" />
          <Badge variant="lime" className="relative"><Flag /> Manzilga yetib keldingiz</Badge>
          <div className="relative mt-5 text-sm text-white/60">{p.name} · {p.from_name} → {p.to_name}</div>
          <div className="tabular relative mt-2 text-[68px] font-semibold leading-none tracking-[-0.04em] text-lime">{fmtS(p.travel)}</div>
          <div className="mt-1.5 text-[15px]">Aqlli svetofor bilan safar vaqti</div>
          <Separator className="my-5 bg-white/10" />
          {p.fixed ? (
            <>
              <div className="flex items-center justify-between text-[15px]"><span className="text-white/60">Oddiy svetofor bilan</span><b className="tabular">{fmtS(p.fixed)}</b></div>
              {p.saved > 0
                ? <Badge variant="lime" className="mt-4 px-4 py-2.5 text-base"><Timer className="!size-5" /> AI sizga {fmtS(p.saved)} tejadi</Badge>
                : <p className="mt-3 text-[13px] leading-relaxed text-white/60">Bu safar AI boshqa yo'nalishlarga ko'proq yashil berdi, shuning uchun sizning yo'lingizda farq chiqmadi. AI butun shahar bo'yicha o'rtacha kutishni kamaytiradi.</p>}
            </>
          ) : <p className="text-[13px] text-white/60">{p.fixed_pending ? "Oddiy svetofor bilan vaqt hisoblanmoqda…" : "Taqqoslash hisoblanmadi (server band edi)."}</p>}
          <div className="mt-5 flex flex-wrap gap-2">
            <Badge variant="muted"><Pause /> kutish: {fmtS(p.wait)}</Badge>
            <Badge variant="muted"><TrafficCone /> to'xtashlar: {p.stops}</Badge>
          </div>
        </Card>
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" className="h-14" onClick={() => shareCard(p)}><Share2 /> Ulashish</Button>
          <Button size="lg" variant="secondary" className="h-14 bg-card" onClick={onReset}><RotateCcw /> Yana o'ynash</Button>
        </div>
      </div>
    );
  }
  const light = p.light ? LIGHT_UZ[p.light] : null;
  return (
    <div className="flex flex-col gap-3">
      <Card tone="ink" className="p-2.5">
        <SimCanvas meta={meta} lite opts={opts}>
          <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-1.5">
            <Badge variant="lime"><MapPin /> {p.name}</Badge>
            {s && <Badge variant="glass" className="tabular">{s.clock}</Badge>}
          </div>
        </SimCanvas>
      </Card>
      <Card className="p-5">
        <div className="flex items-center justify-between">
          <Badge>{p.status}</Badge>
          <span className="tabular text-sm text-muted-foreground">{fmtS(p.elapsed)}</span>
        </div>
        <h2 className="mt-3 text-[22px] font-semibold leading-tight tracking-tight">{p.street || p.from_name}</h2>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Badge><Gauge /> {p.speed ?? 0} km/soat</Badge>
          {light && <Badge><i className={cn("block size-2.5 rounded-full", light.cls)} /> {p.next_inter}: {light.label}</Badge>}
          <Badge><Pause /> {fmtS(p.wait)}</Badge>
        </div>
        <Progress className="mt-4" value={Math.round((p.progress || 0) * 100)} />
        <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><Flag className="size-3.5" /> Manzil: {p.to_name}</div>
      </Card>
      {isSpecial && (
        <Card className="p-5">
          <CardTitle className="mb-3"><Timer className="size-[18px]" /> Hayot taymeri</CardTitle>
          <LifeTimers s={s ? { ...s, life: s.life.filter((l) => l.vid === p.vid) } : null} />
        </Card>
      )}
      <Card className="p-5">
        <CardHeader className="mb-1"><CardTitle><Siren className="size-[18px] text-orange" /> Maxsus xizmat chaqirish</CardTitle></CardHeader>
        <CardDescription className="mb-3">{p.special_wait > 0 ? `Keyingi chaqiruvgacha ${Math.ceil(p.special_wait)} s` : "Katta ekranda yashil koridorni kuzating."}</CardDescription>
        <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-4">
          {meta.vtypes.filter((v) => v.special).map((v) => (
            <VehicleTile key={v.key} icon={v.icon} name={v.name} special disabled={p.special_wait > 0} onClick={() => callSpecial(v.key)} />
          ))}
        </div>
      </Card>
    </div>
  );
}

export default function Join() {
  const meta = useMeta();
  const [token, setToken] = useState<string | null>(localStorage.getItem(KEY));
  const [toast, show] = useToast();
  const reset = () => { localStorage.removeItem(KEY); setToken(null); };
  return (
    <div className="mx-auto max-w-[520px] px-3.5 pb-32 pt-4">
      {!meta ? <Skeleton className="h-[70vh] rounded-[var(--radius)]" />
        : token ? <Driving meta={meta} token={token} onReset={reset} show={show} />
          : <Form meta={meta} onJoined={setToken} show={show} />}
      {toast}
    </div>
  );
}
