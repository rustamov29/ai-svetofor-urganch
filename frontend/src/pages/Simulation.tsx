import { useMemo, useState } from "react";
import { api, PED_COLORS, useLive, useMeta, WEATHER_UZ } from "../api";
import { ExplainPanel, Feed, LifeTimers, QRCard, SimCanvas, useToast } from "../components";

const SPECIALS = [
  { key: "tez", label: "🚑 103", name: "Tez yordam", cls: "danger" },
  { key: "ot", label: "🚒 101", name: "O't o'chirish", cls: "orange" },
  { key: "militsiya", label: "🚓 102", name: "Politsiya", cls: "violet" },
  { key: "gaz", label: "🚨 104", name: "Gaz xizmati", cls: "" },
];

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
  if (!meta) return <div className="card empty">Yuklanmoqda…</div>;
  const fast = s?.fast;
  const legend = meta.vtypes.slice(0, 9);
  return (
    <div className="grid g-12">
      <div className="s-8 stack">
        <div className="card ink tight">
          <SimCanvas meta={meta} opts={opts} onPick={(c) => setSel(c)}
            onLink={(li) => { setAccMode(false); act("accident", { link: li }, "💥 Avariya qo'shildi — qo'shni chorrahalarga xabar ketdi"); }}>
            <div className="sim-overlay">
              <span className="tag lime">{s?.mode === "ai" ? "🧠 AI boshqaruv" : "⏲ Oddiy svetofor"}</span>
              {s?.rush && <span className="tag orange">🚗 Tirbandlik</span>}
              {s && <span className="tag">{WEATHER_UZ[s.weather]}</span>}
              {s && <span className="tag">×{s.speed}</span>}
              {s?.paused && <span className="tag orange">⏸ Pauza</span>}
            </div>
            <div className="sim-big-clock mono">{s?.clock ?? "--:--"}<small>{s?.date}</small></div>
            {fast && <div className="fast-banner">⏩ Bir kun 2 daqiqada — {s?.clock} · ma'lumotlar bazaga yozilmoqda</div>}
            {accMode && <div className="fast-banner" style={{ background: "#F47A2C", color: "#fff" }}>Avariya qo'yish uchun yo'lni bosing</div>}
          </SimCanvas>
          <div className="row between" style={{ marginTop: 10 }}>
            <div className="legend" style={{ color: "#aaa" }}>
              {legend.map((v) => <span key={v.key}><i style={{ background: v.color }} />{v.name}</span>)}
              {meta.ped_kinds.map((p, i) => <span key={p.key}><i style={{ background: PED_COLORS[i], borderRadius: 9, width: 7 }} />{p.name}</span>)}
            </div>
            <span className="tiny" style={{ color: "#888" }}>G'ildirak — yaqinlashtirish · sudrash — siljitish · 2× bosish — qaytarish</span>
          </div>
        </div>

        <div className="grid g-12">
          <div className="card s-6">
            <div className="card-head"><h3>Stsenariylar</h3><span className="tag">jonli</span></div>
            <div className="stack">
              <div className="row">
                <button className={`btn ${s?.rush ? "on" : "primary"}`} disabled={busy || fast} onClick={() => act("rush", { on: !s?.rush }, s?.rush ? "Tirbandlik o'chirildi" : "🚗 Tirbandlik yoqildi: mashinalar kam bo'lsa botlar qo'shiladi")}>
                  🚗 Tirbandlik {s?.rush ? "· yoqilgan" : ""}
                </button>
                <button className="btn" disabled={busy || fast} onClick={() => act("school", {}, "🏫 Maktab tugadi: 36 ta o'quvchi chiqmoqda")}>🏫 Maktab tugadi</button>
              </div>
              <div className="row">
                <button className={`btn ${accMode ? "orange" : ""}`} disabled={busy || fast} onClick={() => setAccMode(!accMode)}>💥 Avariya (yo'lni bosing)</button>
                <button className="btn sm ghost" disabled={busy || fast} onClick={() => act("accident", {}, "💥 Tasodifiy joyda avariya")}>tasodifiy</button>
                {s?.acc?.length ? <button className="btn sm ghost" onClick={() => act("clear_accidents", {}, "✅ Yo'llar ochildi")}>✅ tozalash</button> : null}
              </div>
              <div>
                <div className="tiny muted" style={{ marginBottom: 6 }}>Ob-havo</div>
                <div className="seg">
                  {Object.keys(WEATHER_UZ).map((w) => (
                    <button key={w} className={s?.weather === w ? "active" : ""} disabled={fast} onClick={() => act("weather", { w })}>{WEATHER_UZ[w]}</button>
                  ))}
                </div>
              </div>
              <div>
                <div className="tiny muted" style={{ marginBottom: 6 }}>Vaqt tezligi</div>
                <div className="row">
                  <div className="seg">
                    {[1, 2, 5, 10].map((x) => <button key={x} className={s?.speed === x ? "active" : ""} onClick={() => act("speed", { x })}>×{x}</button>)}
                  </div>
                  <button className="btn dark" disabled={busy || fast} onClick={() => act("fastday", {}, "⏩ Bir kun 2 daqiqada boshlandi")}>⏩ Bir kun 2 daqiqada</button>
                </div>
              </div>
            </div>
          </div>
          <div className="card s-6">
            <div className="card-head"><h3>🚨 Maxsus xizmatni chaqirish</h3><span className="tag orange">Hayot taymeri</span></div>
            <div className="btn-row" style={{ marginBottom: 12 }}>
              {SPECIALS.map((x) => (
                <button key={x.key} className={`btn ${x.cls}`} disabled={busy || fast} title={x.name}
                  onClick={() => act("emergency", { type: x.key }, `${x.label} chaqirildi — yashil koridor ochilmoqda`)}>{x.label}</button>
              ))}
            </div>
            <LifeTimers s={s} />
          </div>
        </div>
      </div>

      <div className="s-4 stack">
        <QRCard meta={meta} s={s} />
        <div className="card">
          <div className="card-head"><span className="tag lime">💬 Nega yashil?</span><span className="tiny muted">chorrahani bosing</span></div>
          {sel ? <ExplainPanel code={sel} onClose={() => setSel(null)} /> : <div className="muted small">Xaritadagi istalgan chorrahani bosing — AI hozir nima qilayotgani va nima uchun shunday qaror qilganini ko'rsatadi.</div>}
        </div>
        <div className="card">
          <div className="card-head"><h3>Kameralar suhbati</h3><span className="tiny muted">chorrahalar bir-biriga yuborayotgan xabarlar</span></div>
          <div className="row" style={{ marginBottom: 10 }}>
            <span className="tag violet">● Senga to'da kelyapti</span>
            <span className="tag orange">● Men to'ldim</span>
            <span className="tag danger">● Maxsus xizmat yo'lda</span>
          </div>
          <Feed items={(s?.feed || []).slice(0, 4)} />
        </div>
      </div>
      {toast}
    </div>
  );
}
