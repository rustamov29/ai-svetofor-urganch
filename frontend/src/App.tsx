import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { BarChart3, Gamepad2, Map, Settings2 } from "lucide-react";
import { useLive, WEATHER_UZ } from "./api";
import Monitoring from "./pages/Monitoring";
import Simulation from "./pages/Simulation";
import Analytics from "./pages/Analytics";
import Admin from "./pages/Admin";
import Join from "./pages/Join";
import { cn } from "@/lib/utils";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

const NAV = [
  { to: "/", label: "Monitoring", icon: Map, end: true },
  { to: "/simulyatsiya", label: "Simulyatsiya", icon: Gamepad2 },
  { to: "/tahlil", label: "Tahlil", icon: BarChart3 },
  { to: "/boshqaruv", label: "Boshqaruv", icon: Settings2 },
];

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("grid size-10 shrink-0 place-items-center rounded-[14px] bg-ink", className)}>
      <span className="flex flex-col gap-[3px]">
        <i className="block size-[7px] rounded-full bg-danger" />
        <i className="block size-[7px] rounded-full bg-amber" />
        <i className="block size-[7px] rounded-full bg-lime" />
      </span>
    </span>
  );
}

function TopBar() {
  const s = useLive(true, 1000);
  return (
    <header className="mb-4 flex flex-wrap items-center gap-3">
      <NavLink to="/" className="flex items-center gap-2.5 no-underline">
        <Logo />
        <span className="leading-tight">
          <span className="block text-lg font-bold tracking-tight">Aqlli svetofor</span>
          <span className="block text-xs text-muted-foreground">Urganch · aqlli chorrahalar</span>
        </span>
      </NavLink>
      <nav className="order-3 flex w-full gap-1 overflow-x-auto rounded-full bg-card p-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] scrollbar-thin md:order-none md:w-auto">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                "flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-medium text-foreground/70 no-underline transition-colors hover:bg-secondary hover:text-foreground md:flex-none",
                isActive && "bg-lime font-semibold text-lime-ink hover:bg-lime hover:text-lime-ink",
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon className="size-4 shrink-0" />
                <span className={cn(!isActive && "max-[480px]:sr-only")}>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-2 rounded-full bg-card px-4 py-2 text-[13px] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <span className={cn("size-2 rounded-full", s ? "bg-lime ring-[3px] ring-lime/35" : "bg-danger ring-[3px] ring-danger/25")} />
        {s ? (
          <>
            <span className="hidden text-muted-foreground sm:inline">{s.date} ·</span>
            <b className="tabular">{s.clock}</b>
            <span className="text-muted-foreground">· {WEATHER_UZ[s.weather]} · {s.mode === "ai" ? "AI" : "Oddiy"}</span>
          </>
        ) : "Ulanmoqda…"}
      </div>
    </header>
  );
}

export default function App() {
  const loc = useLocation();
  return (
    <TooltipProvider delayDuration={200}>
      {loc.pathname.startsWith("/join") ? (
        <Join />
      ) : (
        <div className="mx-auto max-w-[1480px] px-3 pb-10 pt-4 sm:px-5">
          <TopBar />
          <Routes>
            <Route path="/" element={<Monitoring />} />
            <Route path="/simulyatsiya" element={<Simulation />} />
            <Route path="/tahlil" element={<Analytics />} />
            <Route path="/boshqaruv" element={<Admin />} />
            <Route path="*" element={<Monitoring />} />
          </Routes>
        </div>
      )}
      <Toaster />
    </TooltipProvider>
  );
}
