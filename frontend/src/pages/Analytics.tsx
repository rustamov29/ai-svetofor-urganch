import { useEffect, useState } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, fmtN, fmtS } from "../api";
import { Kpi } from "../components";

const C = { lime: "#B7D93A", limeFill: "#D4F25A", orange: "#F47A2C", violet: "#6E56F5", ink: "#111", grid: "#E2E2E0", muted: "#9a9a9a" };
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const WEATHER: Record<string, string> = { quruq: "☀️ quruq", yomgir: "🌧 yomg'ir", qor: "❄️ qor" };
const tip = { contentStyle: { borderRadius: 14, border: "none", boxShadow: "0 4px 18px rgba(0,0,0,.08)", fontSize: 13 } };

function SourceTag({ src }: { src: string }) {
  if (src === "sintetik") return <span className="tag lilac" title="Haqiqiy ma'lumot ulangungacha Urganchga xos qonuniyatlar asosida yaratilgan namuna">🧪 Sintetik tarix (namuna)</span>;
  if (src === "simulyatsiya") return <span className="tag lime">🎮 Simulyatsiyadan</span>;
  return <span className="tag violet">aralash</span>;
}

function Daily({ avail }: { avail: any }) {
  const [d, setD] = useState<string>(avail.today);
  const [r, setR] = useState<any>(null);
  useEffect(() => {
    setR(null);
    api(`/api/analytics/daily?d=${d}`).then((x) => {
      // bugun hali to'liq soat yozilmagan bo'lsa — oxirgi to'liq kunni ko'rsatamiz
      if (x.empty && d === avail.today && avail.max && avail.max !== d) setD(avail.max);
      else setR(x);
    }).catch(() => setR({ empty: true }));
  }, [d]); // eslint-disable-line
  const dates: string[] = [];
  if (avail.min) {
    const a = new Date(avail.min), b = new Date(avail.today);
    for (let x = new Date(b); x >= a; x.setDate(x.getDate() - 1)) dates.push(x.toISOString().slice(0, 10));
  }
  return (
    <div className="grid g-12">
      <div className="card s-12 tight">
        <div className="row between">
          <div className="row">
            <select className="input" style={{ width: 200 }} value={d} onChange={(e) => setD(e.target.value)}>
              {dates.map((x) => <option key={x} value={x}>{x}{x === avail.today ? " (bugun)" : ""}</option>)}
            </select>
            {r && !r.empty && <SourceTag src={r.source} />}
            {r && !r.empty && !r.complete && <span className="tag orange">kun hali tugamagan ({r.series.length} soat)</span>}
            {r && !r.empty && <span className="tag">{WEATHER[r.kpi.weather]}</span>}
          </div>
          {r && !r.empty && <span className="muted small">{r.date_uz}</span>}
        </div>
      </div>
      {!r && <div className="card s-12 empty muted">Hisoblanmoqda…</div>}
      {r?.empty && <div className="card s-12 empty"><h3>Bu kun uchun ma'lumot hali yo'q</h3><p className="muted">Simulyatsiya ishlagan sari har soat ma'lumot yoziladi. "Bir kun 2 daqiqada" tugmasi bilan butun kunni tez yaratishingiz mumkin.</p></div>}
      {r && !r.empty && <>
        <div className="card ink s-12">
          <div className="row" style={{ marginBottom: 10 }}><span className="tag lime">🧠 AI xulosasi</span></div>
          <div style={{ fontSize: 17, lineHeight: 1.55 }}>{r.summary}</div>
        </div>
        <div className="s-3"><Kpi tone="lime" label="O'rtacha kechikish (AI)" value={r.kpi.avg_delay} unit="s" sub={`oddiy svetofor bilan ~${r.kpi.base_delay} s`} /></div>
        <div className="s-3"><Kpi label="Tejalgan vaqt" value={fmtN(r.kpi.saved_hours)} unit="soat" sub={`${r.kpi.improvement}% kam kechikish`} /></div>
        <div className="s-3"><Kpi label="Safarlar / o'tishlar" value={fmtN(r.kpi.trips)} sub={`${fmtN(r.kpi.vehicles)} marta chorrahadan o'tildi`} /></div>
        <div className="s-3"><Kpi tone={r.emergencies.count ? "orange" : ""} label="Maxsus xizmatlar" value={r.emergencies.count} sub={r.emergencies.avg_ai ? `AI: ${fmtS(r.emergencies.avg_ai)} · oddiy: ${fmtS(r.emergencies.avg_fixed)}` : "chaqiruv yo'q"} /></div>
        <div className="card s-8">
          <div className="card-head"><h3>Soatlik oqim va kechikish</h3><span className="tiny muted">ustun — mashinalar, chiziq — prognoz, maydon — kechikish</span></div>
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={r.series}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={1} />
              <YAxis yAxisId="v" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="d" orientation="right" tick={{ fontSize: 11 }} unit=" s" />
              <Tooltip {...tip} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar yAxisId="v" dataKey="vehicles" name="Mashinalar" fill={C.limeFill} radius={[6, 6, 0, 0]} />
              <Line yAxisId="v" dataKey="forecast" name="Prognoz" stroke={C.violet} strokeWidth={2} dot={false} strokeDasharray="5 4" />
              <Area yAxisId="d" dataKey="base_delay" name="Kechikish: oddiy" fill="#fde3d1" stroke={C.orange} />
              <Area yAxisId="d" dataKey="avg_delay" name="Kechikish: AI" fill="#e8f7b0" stroke={C.ink} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="card s-4">
          <div className="card-head"><h3>✅ AI tavsiyalari</h3></div>
          <div className="feed">{r.recommendations.map((x: string, i: number) => <div className="feed-item" key={i}>{x}</div>)}</div>
        </div>
        <div className="card s-8">
          <div className="card-head"><h3>Chorrahalar reytingi</h3></div>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Chorraha</th><th>Mashinalar</th><th>Kechikish (AI)</th><th>Oddiy bilan</th><th>Eng uzun navbat</th><th>Piyodalar</th><th>🚶 Hammaga yo'l</th></tr></thead>
              <tbody>{[...r.inters].sort((a: any, b: any) => b.avg_delay - a.avg_delay).map((x: any) => (
                <tr key={x.inter}><td><b>{x.inter}</b> <span className="muted">{x.name}</span></td><td className="mono">{fmtN(x.vehicles)}</td>
                  <td className="mono">{x.avg_delay} s</td><td className="mono muted">{x.base_delay} s</td><td className="mono">{x.max_queue}</td>
                  <td className="mono">{fmtN(x.peds)}</td><td className="mono">{x.scrambles}</td></tr>))}</tbody>
            </table>
          </div>
        </div>
        <div className="card s-4">
          <div className="card-head"><h3>🚑 Maxsus chaqiruvlar</h3></div>
          {r.emergencies.list.length ? (
            <div className="table-wrap"><table className="t"><thead><tr><th>Vaqt</th><th>Xizmat</th><th>AI</th><th>Oddiy</th></tr></thead>
              <tbody>{r.emergencies.list.map((e: any) => <tr key={e.id}><td>{e.time}</td><td>{e.type}</td><td className="mono">{fmtS(e.ai_time)}</td><td className="mono muted">{fmtS(e.fixed_time)}</td></tr>)}</tbody></table></div>
          ) : <div className="muted small">Bu kunda chaqiruv bo'lmagan.</div>}
        </div>
      </>}
    </div>
  );
}

function Monthly({ avail }: { avail: any }) {
  const months: string[] = Array.from(new Set([...(avail.months || []), avail.today.slice(0, 7)])).sort().reverse();
  const [m, setM] = useState(months[0]);
  const [r, setR] = useState<any>(null);
  useEffect(() => { setR(null); api(`/api/analytics/monthly?m=${m}`).then(setR); }, [m]);
  const label = (x: string) => `${x.slice(0, 4)}-yil ${MONTHS[parseInt(x.slice(5, 7)) - 1]}`;
  return (
    <div className="grid g-12">
      <div className="card s-12 tight"><div className="row">
        <div className="seg">{months.map((x) => <button key={x} className={x === m ? "active" : ""} onClick={() => setM(x)}>{label(x)}</button>)}</div>
        {r?.days?.length && <SourceTag src={r.days.some((d: any) => d.source === "simulyatsiya") ? "aralash" : "sintetik"} />}
      </div></div>
      {!r && <div className="card s-12 empty muted">Hisoblanmoqda…</div>}
      {r?.empty && <div className="card s-12 empty muted">Bu oy uchun ma'lumot yo'q.</div>}
      {r && !r.empty && <>
        <div className="card ink s-12"><div className="row" style={{ marginBottom: 10 }}><span className="tag lime">🧠 Oylik AI xulosasi</span></div><div style={{ fontSize: 17, lineHeight: 1.55 }}>{r.summary}</div></div>
        <div className="s-3"><Kpi tone="lime" label="Tejalgan vaqt (oy)" value={fmtN(r.kpi.saved_hours)} unit="soat" sub="haydovchilar uchun jami" /></div>
        <div className="s-3"><Kpi label="O'rtacha kechikish" value={r.kpi.avg_delay} unit="s" sub={`oddiy svetofor bilan ~${r.kpi.base_delay} s`} /></div>
        <div className="s-3"><Kpi label="Ish kuni / dam olish" value={`${r.kpi.weekday_delay ?? "—"} / ${r.kpi.weekend_delay ?? "—"}`} unit="s" sub={`${fmtN(r.kpi.weekday_vehicles)} / ${fmtN(r.kpi.weekend_vehicles)} o'tish kuniga`} /></div>
        <div className="s-3"><Kpi tone="orange" label="Maxsus chaqiruvlar" value={r.kpi.emergencies} sub={r.kpi.em_ai ? `AI ${fmtS(r.kpi.em_ai)} · oddiy ${fmtS(r.kpi.em_fixed)}` : ""} /></div>
        <div className="card s-8">
          <div className="card-head"><h3>Kunlik dinamika</h3><span className="tiny muted">yomg'irli/qorli kunlar binafsha nuqta bilan</span></div>
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={r.days}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="day" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="v" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="d" orientation="right" tick={{ fontSize: 11 }} unit=" s" />
              <Tooltip {...tip} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar yAxisId="v" dataKey="vehicles" name="O'tishlar" fill={C.limeFill} radius={[5, 5, 0, 0]} />
              <Line yAxisId="d" dataKey="base_delay" name="Oddiy svetofor" stroke={C.orange} dot={false} strokeWidth={2} />
              <Line yAxisId="d" dataKey="avg_delay" name="AI" stroke={C.ink} strokeWidth={2}
                dot={(p: any) => <circle key={p.index} cx={p.cx} cy={p.cy} r={p.payload.weather !== "quruq" ? 4 : 0} fill={C.violet} />} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="card s-4">
          <div className="card-head"><h3>Eng qiyin chorrahalar</h3></div>
          <div className="stack">{r.inters.slice(0, 6).map((x: any, i: number) => (
            <div key={x.inter} className="inner row between"><span><b>{String(i + 1).padStart(2, "0")} · {x.inter}</b> <span className="muted small">{x.name}</span></span><span className="mono">{x.avg_delay} s</span></div>))}</div>
          {r.kpi.wet_delay && <div className="tag violet" style={{ marginTop: 12 }}>🌧 Yomg'irli kunlar: {r.kpi.wet_delay} s · quruq: {r.kpi.dry_delay} s</div>}
        </div>
      </>}
    </div>
  );
}

function Forecast({ avail }: { avail: any }) {
  const [d, setD] = useState(avail.today);
  const [r, setR] = useState<any>(null);
  const next = (() => { const x = new Date(avail.today); x.setDate(x.getDate() + 1); return x.toISOString().slice(0, 10); })();
  useEffect(() => { setR(null); api(`/api/analytics/forecast?d=${d}`).then(setR); }, [d]);
  return (
    <div className="grid g-12">
      <div className="card s-12 tight"><div className="row">
        <div className="seg">
          <button className={d === avail.today ? "active" : ""} onClick={() => setD(avail.today)}>Bugun ({avail.today})</button>
          <button className={d === next ? "active" : ""} onClick={() => setD(next)}>Ertaga ({next})</button>
        </div>
        {r?.accuracy && <span className="tag lime">🎯 Model aniqligi: {r.accuracy}% (oxirgi 7 kun bo'yicha tekshirilgan)</span>}
      </div></div>
      {!r && <div className="card s-12 empty muted">Prognoz hisoblanmoqda…</div>}
      {r && <>
        <div className="card s-8">
          <div className="card-head"><h3>Soatlik prognoz: 9 chorrahadan o'tadigan mashinalar</h3><span className="tiny muted">ridge-regressiya: soat, hafta kuni, ob-havo, kecha va o'tgan hafta</span></div>
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={r.series}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={1} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip {...tip} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Area dataKey="forecast" name="Prognoz" fill="#ece8ff" stroke={C.violet} strokeWidth={2} />
              <Bar dataKey="actual" name="Haqiqiy (simulyatsiya)" fill={C.limeFill} radius={[5, 5, 0, 0]} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="card lime s-4">
          <span className="tag ink">🧠 AI prognoz asosida ishlaydi</span>
          <h2 style={{ marginTop: 12, fontSize: 24 }}>Cho'qqidan oldin tayyor turadi</h2>
          <p style={{ lineHeight: 1.55 }}>Har tun AI oxirgi 90 kunni o'rganib, ertangi har bir soat uchun oqimni bashorat qiladi. Simulyatsiyadagi svetoforlar shu prognozga qarab qaysi yo'nalishga ko'proq yashil berishni <b>oldindan</b> moslaydi — "Nega yashil?" panelida "Prognoz" satri shuni ko'rsatadi.</p>
        </div>
        <div className="card s-12">
          <div className="card-head"><h3>AI rejasi: har bir chorraha uchun</h3><span className="tiny muted">{d}</span></div>
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Chorraha</th><th>Cho'qqi soat</th><th>Oqim (soatiga)</th><th>Shimol–janub ulushi</th><th>Max yashil ↕</th><th>Max yashil ↔</th></tr></thead>
            <tbody>{r.plan.map((p: any) => (
              <tr key={p.inter}><td><b>{p.inter}</b> <span className="muted">{p.name}</span></td><td>{String(p.peak_hour).padStart(2, "0")}:00</td><td className="mono">{fmtN(p.peak_flow)}</td>
                <td><div className="row" style={{ flexWrap: "nowrap" }}><div className="bar violet" style={{ width: 120 }}><i style={{ width: `${p.ns_share}%` }} /></div><span className="mono tiny">{p.ns_share}%</span></div></td>
                <td className="mono">{p.max_green_ns} s</td><td className="mono">{p.max_green_ew} s</td></tr>))}</tbody>
          </table></div>
        </div>
      </>}
    </div>
  );
}

function Model() {
  const [r, setR] = useState<any>(null);
  useEffect(() => { api("/api/model").then(setR); }, []);
  if (!r) return <div className="card empty muted">Yuklanmoqda…</div>;
  const b = r.benchmark, m = r.model;
  const NAMES: Record<string, string> = { w_queue: "Navbatdagi mashina", w_wait: "Kutish vaqti", w_approach: "Yaqinlashayotgan", w_pred: "Qo'shni chorrahadan kelayotgan", w_block: "Oldingi ko'cha to'lgan (jarima)", w_ped: "Kutayotgan piyoda", w_pedwait: "Piyoda kutish vaqti", w_scramble: "Hammaga piyoda yo'li", hyst: "Barqarorlik (gisterezis)", margin: "Almashtirish chegarasi", min_press: "Eng qisqa yashil (bosim)", gap: "Bo'sh yashilni aniqlash (s)", w_forecast: "Prognoz ta'siri" };
  return (
    <div className="grid g-12">
      {b && <>
        <div className="s-4"><Kpi tone="lime" label="O'rtacha yaxshilanish (o'lchangan)" value={b.avg_improvement} unit="%" sub="4 stsenariy · oddiy svetofor bilan solishtirildi" /></div>
        <div className="s-4"><Kpi tone="orange" label="Tez yordam tezroq yetadi" value={b.emergency_improvement} unit="%" sub={`${b.emergency.length} ta sinov · yashil koridor`} /></div>
        <div className="s-4"><Kpi label="Model versiyasi" value={m?.version?.replace("v", "") ?? "—"} sub={m?.method} /></div>
        <div className="card s-7">
          <div className="card-head"><h3>Benchmark: oddiy svetofor va AI</h3><span className="tiny muted">o'rtacha kechikish, safar boshiga</span></div>
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Stsenariy</th><th>Oddiy</th><th>AI (qo'lda sozlangan)</th><th>AI (o'qitilgan)</th><th>Yaxshilanish</th><th>Piyoda kutishi</th></tr></thead>
            <tbody>{b.scenarios.map((x: any) => (
              <tr key={x.scenario}><td>{x.scenario}</td><td className="mono">{x.oddiy.delay} s</td><td className="mono">{x.ai_qolda.delay} s</td><td className="mono"><b>{x.ai.delay} s</b></td>
                <td><span className="tag lime">−{x.improvement}%</span></td><td className="mono muted">{x.oddiy.ped_wait} → {x.ai.ped_wait} s</td></tr>))}</tbody>
          </table></div>
          <div className="tiny muted" style={{ marginTop: 10 }}>O'lchangan vaqt: {b.measured_at}. Har bir stsenariy 2 ta tasodifiy urug' bilan 30 daqiqalik simulyatsiyada sinalgan.</div>
        </div>
        <div className="card s-5">
          <div className="card-head"><h3>O'qitish egri chizig'i</h3><span className="tiny muted">kichik = yaxshi</span></div>
          <ResponsiveContainer width="100%" height={220}>
            <ComposedChart data={m?.curve || []}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="iter" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} domain={["auto", "auto"]} />
              <Tooltip {...tip} />
              <Line dataKey="mean" name="Nomzodlar o'rtachasi" stroke={C.muted} dot={false} />
              <Line dataKey="best" name="Eng yaxshi" stroke={C.ink} strokeWidth={2} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </>}
      <div className="card s-12">
        <div className="card-head"><h3>Model og'irliklari (AI nimaga qancha e'tibor beradi)</h3><span className="tiny muted">Cross-Entropy Method bilan simulyatsiyada o'zi topgan</span></div>
        <div className="grid g-12">
          {m && Object.entries(m.weights).map(([k, v]: any) => (
            <div key={k} className="inner s-3"><div className="tiny muted">{NAMES[k] || k}</div><div className="mono" style={{ fontSize: 22, fontWeight: 600 }}>{Number(v).toFixed(2)}</div></div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Analytics() {
  const [tab, setTab] = useState("daily");
  const [avail, setAvail] = useState<any>(null);
  useEffect(() => { api("/api/analytics/available").then(setAvail); }, []);
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="card" style={{ padding: "24px 28px" }}>
        <div className="row between">
          <div><span className="tag">AI tahlil · ma'lumotlar bazasidan</span><h1 style={{ marginTop: 10 }}>Kunlik va oylik <span className="m">tahlil, prognoz</span></h1></div>
          <div className="seg">
            {[["daily", "📅 Kunlik"], ["monthly", "🗓 Oylik"], ["forecast", "📈 Prognoz va reja"], ["model", "🧠 Model"]].map(([k, l]) => (
              <button key={k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{l}</button>))}
          </div>
        </div>
      </div>
      {!avail ? <div className="card empty muted">Yuklanmoqda…</div> : <>
        {tab === "daily" && <Daily avail={avail} />}
        {tab === "monthly" && <Monthly avail={avail} />}
        {tab === "forecast" && <Forecast avail={avail} />}
        {tab === "model" && <Model />}
      </>}
    </div>
  );
}
