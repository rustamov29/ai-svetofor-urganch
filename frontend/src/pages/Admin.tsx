import { useEffect, useState } from "react";
import { api, fmtN } from "../api";
import { Kpi, useToast } from "../components";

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
const INTER_COLS: [string, string][] = [
  ["min_green", "Min yashil"], ["max_green", "Max yashil"], ["yellow", "Sariq"], ["all_red", "Umumiy qizil"],
  ["max_red", "Max kutish"], ["scramble_threshold", "Piyoda chegarasi"], ["ped_ext_max", "Piyoda uzaytirish"],
];

function PinGate({ onOk }: { onOk: (p: string) => void }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const go = async () => {
    try { await api("/api/admin/overview", { pin }); sessionStorage.setItem("pin", pin); onOk(pin); }
    catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="card" style={{ maxWidth: 460, margin: "40px auto" }}>
      <span className="tag">🔒 Himoyalangan</span>
      <h2 style={{ marginTop: 12 }}>Boshqaruv paneli</h2>
      <p className="muted">Ma'lumotlar bazasi, chorraha sozlamalari va simulyatsiyani boshqarish. PIN kodni kiriting.</p>
      <div className="row">
        <input className="input" style={{ flex: 1 }} type="password" inputMode="numeric" placeholder="PIN" value={pin}
          onChange={(e) => setPin(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} />
        <button className="btn primary" onClick={go}>Kirish →</button>
      </div>
      {err && <div className="tag danger" style={{ marginTop: 10 }}>{err}</div>}
      <div className="tiny muted" style={{ marginTop: 10 }}>Standart PIN README faylida yozilgan; ADMIN_PIN muhit o'zgaruvchisi bilan almashtiriladi.</div>
    </div>
  );
}

function Overview({ pin, show }: { pin: string; show: (m: string) => void }) {
  const [o, setO] = useState<any>(null);
  const load = () => api("/api/admin/overview", { pin }).then(setO).catch((e) => show(e.message));
  useEffect(() => { load(); const id = setInterval(load, 3000); return () => clearInterval(id); }, []); // eslint-disable-line
  const act = async (a: string, body: any = {}, msg = "Bajarildi") => {
    if (a === "reset" && !confirm("Simulyatsiya qayta boshlansinmi? Yo'ldagi barcha mashinalar o'chadi (bazadagi ma'lumotlar saqlanadi).")) return;
    if (a === "regen_history" && !confirm("Sintetik tarix qayta yaratilsinmi? Eski sintetik yozuvlar, hisobotlar va prognozlar o'chiriladi.")) return;
    try { await api(`/api/admin/${a}`, { body, pin }); show(msg); load(); } catch (e: any) { show(e.message); }
  };
  if (!o) return <div className="card empty muted">Yuklanmoqda…</div>;
  return (
    <div className="grid g-12">
      <div className="s-3"><Kpi tone={o.paused ? "orange" : "lime"} label="Simulyatsiya" value={o.paused ? "Pauza" : "Ishlamoqda"} sub={`${o.date} · ${o.clock} · ×${o.speed}`} /></div>
      <div className="s-3"><Kpi label="Rejim" value={o.mode === "ai" ? "AI" : "Oddiy"} sub="svetoforlarni boshqarish" /></div>
      <div className="s-3"><Kpi label="Onlayn o'yinchilar" value={o.players_online} sub={`soya hisoblari: ${o.shadow_jobs}`} /></div>
      <div className="s-3"><Kpi tone="violet" label="Bazadagi yozuvlar" value={fmtN(Object.values(o.counts).reduce((a: any, b: any) => a + b, 0) as number)} sub="barcha jadvallar" /></div>
      <div className="card s-6">
        <div className="card-head"><h3>🛑 Boshqaruv</h3></div>
        <div className="btn-row">
          {o.paused ? <button className="btn primary" onClick={() => act("resume", {}, "▶ Davom etmoqda")}>▶ Davom ettirish</button>
            : <button className="btn dark" onClick={() => act("pause", {}, "⏸ To'xtatildi")}>⏸ To'xtatish</button>}
          <button className="btn danger" onClick={() => act("reset", {}, "🔄 Simulyatsiya qayta boshlandi")}>🔄 Reset</button>
          <button className="btn" onClick={() => act("clear_players", {}, "O'yinchilar tozalandi")}>👤 O'yinchilarni tozalash</button>
        </div>
        <div className="hr" />
        <div className="tiny muted" style={{ marginBottom: 6 }}>Svetofor rejimi (taqqoslash uchun)</div>
        <div className="seg">
          <button className={o.mode === "ai" ? "active" : ""} onClick={() => act("mode", { mode: "ai" }, "🧠 AI rejim")}>🧠 AI</button>
          <button className={o.mode === "fixed" ? "active" : ""} onClick={() => act("mode", { mode: "fixed" }, "⏲ Oddiy svetofor rejimi")}>⏲ Oddiy svetofor</button>
        </div>
      </div>
      <div className="card s-6">
        <div className="card-head"><h3>🗄 Ma'lumotlar</h3></div>
        <div className="btn-row">
          <button className="btn" onClick={() => act("recompute", {}, "Hisobot va prognozlar qayta hisoblandi")}>📈 Prognoz va hisobotlarni qayta hisoblash</button>
          <button className="btn" onClick={() => act("regen_history", {}, "Sintetik tarix qayta yaratildi")}>🧪 Sintetik tarixni qayta yaratish</button>
        </div>
        <div className="hr" />
        <div className="tiny muted">Telefonlar uchun lokal manzil: {o.lan_urls.join(", ") || "topilmadi"}</div>
      </div>
      <div className="card s-12">
        <div className="card-head"><h3>Jadvallar</h3></div>
        <div className="row">{Object.entries(o.counts).map(([k, v]: any) => <span className="tag" key={k}>{TABLE_UZ[k] || k}: <b>{fmtN(v)}</b></span>)}</div>
      </div>
    </div>
  );
}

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
    <div className="card">
      <div className="card-head"><div><h3>Chorrahalar sozlamalari</h3><div className="tiny muted">soniyalarda · xavfsizlik chegaralari: min yashil ≥ 5 s, sariq ≥ 3 s</div></div></div>
      <div className="table-wrap"><table className="t">
        <thead><tr><th>Chorraha</th>{INTER_COLS.map(([, l]) => <th key={l}>{l}</th>)}<th>Maktab</th><th /></tr></thead>
        <tbody>{rows.map((r) => {
          const e = edit[r.id] || {};
          return (
            <tr key={r.id}>
              <td><b>{r.id}</b><div className="tiny muted">{r.name}</div></td>
              {INTER_COLS.map(([k]) => (
                <td key={k}><input className="input" type="number" step="1" value={e[k] ?? r[k]}
                  onChange={(ev) => setEdit((x) => ({ ...x, [r.id]: { ...(x[r.id] || {}), [k]: parseFloat(ev.target.value) } }))} /></td>
              ))}
              <td><input type="checkbox" checked={!!(e.school ?? r.school)} onChange={(ev) => setEdit((x) => ({ ...x, [r.id]: { ...(x[r.id] || {}), school: ev.target.checked ? 1 : 0 } }))} /></td>
              <td>{edit[r.id] && <button className="btn primary sm" onClick={() => save(r.id)}>Saqlash</button>}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
    </div>
  );
}

function Settings({ pin, show }: { pin: string; show: (m: string) => void }) {
  const [st, setSt] = useState<Record<string, string>>({});
  useEffect(() => { api("/api/admin/overview", { pin }).then((o) => setSt(o.settings)); }, []); // eslint-disable-line
  const save = async () => {
    const body: Record<string, string> = {};
    Object.keys(SETTINGS_UZ).forEach((k) => { if (st[k] !== undefined) body[k] = st[k]; });
    try { setSt(await api("/api/admin/settings", { method: "PUT", body, pin })); show("Sozlamalar saqlandi"); } catch (e: any) { show(e.message); }
  };
  return (
    <div className="card">
      <div className="card-head"><h3>Umumiy sozlamalar</h3><button className="btn primary" onClick={save}>Saqlash →</button></div>
      <div className="grid g-12">
        {Object.entries(SETTINGS_UZ).map(([k, [l, h]]) => (
          <div className="field s-6" key={k}>
            <label>{l}</label>
            <input className="input" value={st[k] ?? ""} onChange={(e) => setSt({ ...st, [k]: e.target.value })} />
            <span className="tiny muted">{h}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Tables({ pin }: { pin: string }) {
  const [name, setName] = useState("decisions");
  const [off, setOff] = useState(0);
  const [data, setData] = useState<any>(null);
  useEffect(() => { setData(null); api(`/api/admin/table/${name}?limit=50&offset=${off}`, { pin }).then(setData); }, [name, off, pin]);
  const cols = data?.rows?.length ? Object.keys(data.rows[0]) : [];
  return (
    <div className="card">
      <div className="card-head">
        <div className="seg">{Object.keys(TABLE_UZ).map((t) => <button key={t} className={t === name ? "active" : ""} onClick={() => { setName(t); setOff(0); }}>{TABLE_UZ[t]}</button>)}</div>
        <a className="btn sm" href={`/api/admin/export/${name}.csv?pin=${encodeURIComponent(pin)}`}>⬇ CSV</a>
      </div>
      {!data ? <div className="muted">Yuklanmoqda…</div> : <>
        <div className="table-wrap" style={{ maxHeight: 520 }}>
          <table className="t"><thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{data.rows.map((r: any, i: number) => <tr key={i}>{cols.map((c) => <td key={c} style={{ maxWidth: c === "reason" ? 520 : 220 }}>{String(r[c] ?? "")}</td>)}</tr>)}</tbody></table>
        </div>
        <div className="row between" style={{ marginTop: 10 }}>
          <span className="tiny muted">{off + 1}–{Math.min(off + 50, data.total)} / {fmtN(data.total)}</span>
          <div className="row">
            <button className="btn sm" disabled={off === 0} onClick={() => setOff(Math.max(0, off - 50))}>← Oldingi</button>
            <button className="btn sm" disabled={off + 50 >= data.total} onClick={() => setOff(off + 50)}>Keyingi →</button>
          </div>
        </div>
      </>}
    </div>
  );
}

export default function Admin() {
  const [pin, setPin] = useState<string | null>(sessionStorage.getItem("pin"));
  const [tab, setTab] = useState("overview");
  const [toast, show] = useToast();
  if (!pin) return <PinGate onOk={setPin} />;
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="card" style={{ padding: "24px 28px" }}>
        <div className="row between">
          <div><span className="tag">⚙️ Ma'lumotlar bazasi · sozlamalar · nazorat</span><h1 style={{ marginTop: 10 }}>Boshqaruv <span className="m">paneli</span></h1></div>
          <div className="row">
            <div className="seg">
              {[["overview", "Umumiy"], ["inters", "Chorrahalar"], ["settings", "Sozlamalar"], ["tables", "Ma'lumotlar bazasi"]].map(([k, l]) => (
                <button key={k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{l}</button>))}
            </div>
            <button className="btn sm ghost" onClick={() => { sessionStorage.removeItem("pin"); setPin(null); }}>Chiqish</button>
          </div>
        </div>
      </div>
      {tab === "overview" && <Overview pin={pin} show={show} />}
      {tab === "inters" && <Intersections pin={pin} show={show} />}
      {tab === "settings" && <Settings pin={pin} show={show} />}
      {tab === "tables" && <Tables pin={pin} />}
      {toast}
    </div>
  );
}
