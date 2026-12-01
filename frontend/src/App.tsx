import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { useLive, WEATHER_UZ } from "./api";
import Monitoring from "./pages/Monitoring";
import Simulation from "./pages/Simulation";
import Analytics from "./pages/Analytics";
import Admin from "./pages/Admin";
import Join from "./pages/Join";

function TopBar() {
  const s = useLive(true, 1000);
  return (
    <div className="topbar">
      <NavLink to="/" className="brand">
        <span className="brand-dot"><span><i style={{ background: "#E5484D" }} /><i style={{ background: "#F4B740" }} /><i style={{ background: "#D4F25A" }} /></span></span>
        <span>AI svetofor<small>Urganch · aqlli chorrahalar</small></span>
      </NavLink>
      <nav className="nav">
        <NavLink to="/" end>🗺 Monitoring</NavLink>
        <NavLink to="/simulyatsiya">🎮 Simulyatsiya</NavLink>
        <NavLink to="/tahlil">📊 Tahlil</NavLink>
        <NavLink to="/boshqaruv">⚙️ Boshqaruv paneli</NavLink>
      </nav>
      <span className="spacer" />
      <span className="live-pill">
        <span className={`dot ${s ? "" : "off"}`} />
        {s ? <>{s.date} · <b className="mono">{s.clock}</b> · {WEATHER_UZ[s.weather]} · {s.mode === "ai" ? "AI" : "Oddiy"}</> : "Ulanmoqda…"}
      </span>
    </div>
  );
}

export default function App() {
  const loc = useLocation();
  if (loc.pathname.startsWith("/join")) return <Join />;
  return (
    <div className="shell">
      <TopBar />
      <Routes>
        <Route path="/" element={<Monitoring />} />
        <Route path="/simulyatsiya" element={<Simulation />} />
        <Route path="/tahlil" element={<Analytics />} />
        <Route path="/boshqaruv" element={<Admin />} />
        <Route path="*" element={<Monitoring />} />
      </Routes>
    </div>
  );
}
