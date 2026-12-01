import { useEffect, useMemo, useState } from "react";
import { api, fmtS, Meta, useLive, useMeta } from "../api";
import { LifeTimers, SimCanvas, useToast } from "../components";

const KEY = "svetofor_token";
const LIGHT_UZ: Record<string, string> = { G: "🟢 yashil", Y: "🟡 sariq", R: "🔴 qizil" };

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
    <div className="stack" style={{ gap: 14 }}>
      <div className="card lime">
        <span className="tag ink">🚦 AI svetofor · Urganch</span>
        <h1 style={{ fontSize: 34, marginTop: 12 }}>Mashinangizni yo'lga chiqaring</h1>
        <p style={{ margin: "8px 0 0", lineHeight: 1.5 }}>Mashinangiz katta ekrandagi Urganch ko'chalarida paydo bo'ladi. Oxirida AI sizga oddiy svetoforga nisbatan qancha vaqt tejaganini ko'rasiz.</p>
      </div>
      <div className="card">
        <div className="field"><label>Ismingiz (ekranda ko'rinadi)</label>
          <input className="input" maxLength={18} placeholder="Masalan: Jasur" value={name} onChange={(e) => setName(e.target.value)} /></div>
      </div>
      <div className="card">
        <h3 style={{ marginBottom: 10 }}>Transport</h3>
        <div className="vgrid">
          {normal.map((v) => (
            <button key={v.key} className={`vcard ${vt === v.key ? "active" : ""}`} onClick={() => setVt(v.key)}>
              <span className="ic">{v.icon}</span>{v.name}
            </button>
          ))}
        </div>
        <h3 style={{ margin: "16px 0 6px" }}>Maxsus xizmatlar</h3>
        <div className="tiny muted" style={{ marginBottom: 8 }}>AI ular uchun yashil koridor ochadi. Bir telefondan {Math.round(meta.special_cooldown)} soniyada bir marta.</div>
        <div className="vgrid">
          {special.map((v) => (
            <button key={v.key} className={`vcard sp ${vt === v.key ? "active" : ""}`} onClick={() => setVt(v.key)}>
              <span className="ic">{v.icon}</span>{v.name}
            </button>
          ))}
        </div>
      </div>
      <div className="card">
        <h3 style={{ marginBottom: 10 }}>Marshrut <span className="muted small">(ixtiyoriy)</span></h3>
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div className="field"><label>Qayerdan</label>
            <select className="input" value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">🎲 Tasodifiy</option>
              {meta.terminals.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
            </select></div>
          <div className="field"><label>Qayerga</label>
            <select className="input" value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">🎲 Tasodifiy</option>
              {meta.terminals.filter((t) => t.code !== from).map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
            </select></div>
        </div>
      </div>
      <div className="sticky-cta"><button className="btn primary big block" disabled={busy} onClick={go}>{busy ? "Yo'lga chiqilmoqda…" : "Yo'lga chiqish →"}</button></div>
    </div>
  );
}

async function shareCard(p: any) {
  const c = document.createElement("canvas");
  c.width = 1080; c.height = 1350;
  const g = c.getContext("2d")!;
  g.fillStyle = "#111"; g.fillRect(0, 0, 1080, 1350);
  g.fillStyle = "#D4F25A"; g.beginPath(); g.arc(940, 160, 260, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#111"; g.font = "600 44px Onest, sans-serif"; g.fillText("🚦 AI svetofor", 760, 150);
  g.fillStyle = "#fff"; g.font = "600 54px Onest, sans-serif"; g.fillText(p.name || "Mehmon", 80, 420);
  g.fillStyle = "#9a9a9a"; g.font = "500 36px Onest, sans-serif";
  g.fillText(`${p.from_name} → ${p.to_name}`.slice(0, 48), 80, 480);
  g.fillStyle = "#D4F25A"; g.font = "700 220px Onest, sans-serif"; g.fillText(fmtS(p.travel), 70, 760);
  g.fillStyle = "#fff"; g.font = "500 40px Onest, sans-serif"; g.fillText("AI svetofor bilan safar vaqti", 80, 830);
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
  if (nav.canShare && nav.canShare({ files: [file] })) { await nav.share({ files: [file], title: "AI svetofor natijam" }); return; }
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
  if (!p) return <div className="card empty muted">Yuklanmoqda…</div>;
  if (p.status === "bekor qilindi") {
    return (
      <div className="card empty">
        <h2>Simulyatsiya qayta boshlandi</h2>
        <p className="muted">Katta ekranda yangi kun yoki reset boshlandi, shuning uchun mashinangiz yo'ldan olindi.</p>
        <button className="btn primary big" onClick={onReset}>Yana o'ynash →</button>
      </div>
    );
  }
  const done = p.status === "yetib keldi";
  const isSpecial = !!meta.vtypes.find((v) => v.key === p.vtype)?.special;
  const callSpecial = async (type: string) => {
    try { await api(`/api/player/${token}/special`, { body: { type } }); show("Chaqirildi — katta ekranda kuzating!"); } catch (e: any) { show(e.message); }
  };
  if (done) {
    return (
      <div className="stack" style={{ gap: 14 }}>
        <div className="result">
          <span className="tag lime">🏁 Manzilga yetib keldingiz</span>
          <div style={{ marginTop: 18, color: "#aaa" }}>{p.name} · {p.from_name} → {p.to_name}</div>
          <div className="huge mono" style={{ marginTop: 10 }}>{fmtS(p.travel)}</div>
          <div style={{ marginTop: 6 }}>AI svetofor bilan safar vaqti</div>
          <div className="hr" style={{ background: "#2a2a2a" }} />
          {p.fixed ? (
            <>
              <div className="row between"><span style={{ color: "#aaa" }}>Oddiy svetofor bilan</span><b className="mono">{fmtS(p.fixed)}</b></div>
              {p.saved > 0 ? <div className="tag lime" style={{ marginTop: 12, fontSize: 16, padding: "10px 16px" }}>⏱ AI sizga {fmtS(p.saved)} tejadi</div>
                : <div className="tiny" style={{ marginTop: 10, color: "#aaa" }}>Bu safar yo'l bo'sh edi — farq sezilmadi.</div>}
            </>
          ) : <div className="tiny" style={{ color: "#aaa" }}>{p.fixed_pending ? "Oddiy svetofor bilan vaqt hisoblanmoqda…" : "Taqqoslash hisoblanmadi (server band edi)."}</div>}
          <div className="row" style={{ marginTop: 14 }}>
            <span className="tag">⏸ kutish: {fmtS(p.wait)}</span><span className="tag">🛑 to'xtashlar: {p.stops}</span>
          </div>
        </div>
        <div className="row">
          <button className="btn primary big" style={{ flex: 1 }} onClick={() => shareCard(p)}>Natijani ulashish ↗</button>
          <button className="btn big" style={{ flex: 1 }} onClick={onReset}>Yana o'ynash</button>
        </div>
      </div>
    );
  }
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="card ink tight">
        <SimCanvas meta={meta} lite opts={opts} className="sim-wrap">
          <div className="sim-overlay"><span className="tag lime">📍 {p.name}</span>{s && <span className="tag">{s.clock}</span>}</div>
        </SimCanvas>
      </div>
      <div className="card">
        <div className="row between"><span className="tag">{p.status}</span><span className="mono muted small">{fmtS(p.elapsed)}</span></div>
        <h2 style={{ fontSize: 22, marginTop: 10 }}>{p.street || p.from_name}</h2>
        <div className="row" style={{ marginTop: 10 }}>
          <span className="tag">🚀 {p.speed ?? 0} km/soat</span>
          {p.light && <span className="tag">{p.next_inter}: {LIGHT_UZ[p.light]}</span>}
          <span className="tag">⏸ {fmtS(p.wait)}</span>
        </div>
        <div className="bar" style={{ marginTop: 14 }}><i style={{ width: `${Math.round((p.progress || 0) * 100)}%` }} /></div>
        <div className="tiny muted" style={{ marginTop: 6 }}>Manzil: {p.to_name}</div>
      </div>
      {isSpecial && <div className="card"><h3 style={{ marginBottom: 10 }}>⏱ Hayot taymeri</h3><LifeTimers s={s ? { ...s, life: s.life.filter((l) => l.vid === p.vid) } : null} /></div>}
      <div className="card">
        <h3>🚨 Maxsus xizmat chaqirish</h3>
        <div className="tiny muted" style={{ margin: "4px 0 10px" }}>{p.special_wait > 0 ? `Keyingi chaqiruvgacha ${Math.ceil(p.special_wait)} s` : "Katta ekranda yashil koridorni kuzating."}</div>
        <div className="vgrid">
          {meta.vtypes.filter((v) => v.special).map((v) => (
            <button key={v.key} className="vcard sp" disabled={p.special_wait > 0} onClick={() => callSpecial(v.key)}><span className="ic">{v.icon}</span>{v.name}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Join() {
  const meta = useMeta();
  const [token, setToken] = useState<string | null>(localStorage.getItem(KEY));
  const [toast, show] = useToast();
  const reset = () => { localStorage.removeItem(KEY); setToken(null); };
  return (
    <div className="join">
      {!meta ? <div className="card empty muted">Ulanmoqda…</div>
        : token ? <Driving meta={meta} token={token} onReset={reset} show={show} />
          : <Form meta={meta} onJoined={setToken} show={show} />}
      {toast}
    </div>
  );
}
