import type { Meta, Snapshot } from "./api";
import { PED_COLORS } from "./api";

const OPP: Record<string, string> = { N: "S", S: "N", E: "W", W: "E" };
const HV: Record<string, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const PHASE_OF: Record<string, string> = { N: "NS", S: "NS", E: "EW", W: "EW" };
const SIDES = ["N", "E", "S", "W"];
const MSG_COLORS: Record<string, string> = { platoon: "#8f7bff", full: "#f47a2c", emerg: "#ff4d4f", accident: "#f4b740" };
const LIGHT: Record<string, string> = { G: "#7CFF6B", Y: "#F4B740", R: "#FF4D4F" };
const RES = 3; // statik qatlam: 1 metr = 3 piksel

type Pos = { x: number; y: number; a: number };
export type RenderOpts = {
  selected?: string | null;
  highlight?: number | null;
  follow?: number | null;
  followSpan?: number;
  showNames?: boolean;
  accidentMode?: boolean;
};

function approachState(sig: [string, string, number, number, number], ap: string): string {
  const [phase, stage] = sig;
  if (phase === "PED" || PHASE_OF[ap] !== phase) return "R";
  return stage;
}

export class SimRenderer {
  ctx: CanvasRenderingContext2D;
  staticLayer: HTMLCanvasElement;
  snap: Snapshot | null = null;
  from = new Map<number, Pos>();
  to = new Map<number, Pos>();
  recvAt = 0;
  interval = 100;
  view = { x: 0, y: 0, span: 500 };
  userView: { x: number; y: number; span: number } | null = null;
  opts: RenderOpts = {};
  raf = 0;
  drops: { x: number; y: number; s: number }[] = [];
  vtColor: string[];
  vtLen: number[];
  vtW: number[];
  vtSpecial: boolean[];
  linkGeo: { x0: number; y0: number; ux: number; uy: number }[];

  constructor(public canvas: HTMLCanvasElement, public meta: Meta) {
    this.ctx = canvas.getContext("2d")!;
    this.vtColor = meta.vtypes.map((v) => v.color);
    this.vtLen = meta.vtypes.map((v) => v.length);
    this.vtW = meta.vtypes.map((v) => v.width);
    this.vtSpecial = meta.vtypes.map((v) => !!v.special);
    this.linkGeo = meta.links.map((l) => ({ x0: l.x0, y0: l.y0, ux: (l.x1 - l.x0) / l.length, uy: (l.y1 - l.y0) / l.length }));
    this.staticLayer = this.buildStatic();
    for (let i = 0; i < 260; i++) this.drops.push({ x: Math.random() * meta.world, y: Math.random() * meta.world, s: 0.6 + Math.random() * 0.8 });
    this.view.span = meta.world;
  }

  /* ------------------------------------------------------------ static */
  buildStatic(): HTMLCanvasElement {
    const m = this.meta;
    const W = m.world;
    const c = document.createElement("canvas");
    c.width = c.height = Math.round(W * RES);
    const g = c.getContext("2d")!;
    g.scale(RES, RES);
    g.fillStyle = "#0f0f0f";
    g.fillRect(0, 0, W, W);
    // mahalla bloklari
    const inters = m.nodes.filter((n) => n.kind === "inter");
    g.fillStyle = "#161616";
    const xs = [...new Set(inters.map((n) => n.x))].sort((a, b) => a - b);
    const ys = [...new Set(inters.map((n) => n.y))].sort((a, b) => a - b);
    const bx = [0, ...xs, W], by = [0, ...ys, W];
    for (let i = 0; i < bx.length - 1; i++) for (let j = 0; j < by.length - 1; j++) {
      const pad = 9;
      roundRect(g, bx[i] + pad, by[j] + pad, bx[i + 1] - bx[i] - 2 * pad, by[j + 1] - by[j] - 2 * pad, 6);
      g.fill();
    }
    const HALF = m.lane * 2;
    const pairs = new Set<string>();
    const segs: [number, number, string][] = [];
    for (const l of m.links) {
      const k = [Math.min(l.frm, l.to), Math.max(l.frm, l.to)].join("-");
      if (pairs.has(k)) continue;
      pairs.add(k);
      segs.push([l.frm, l.to, l.name]);
    }
    // trotuar
    g.lineCap = "butt";
    for (const [a, b] of segs) {
      const A = m.nodes[a], B = m.nodes[b];
      g.strokeStyle = "#232323"; g.lineWidth = HALF * 2 + 4;
      g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
    }
    for (const n of inters) { g.fillStyle = "#232323"; g.fillRect(n.x - m.box - 2, n.y - m.box - 2, 2 * m.box + 4, 2 * m.box + 4); }
    // asfalt
    for (const [a, b] of segs) {
      const A = m.nodes[a], B = m.nodes[b];
      g.strokeStyle = "#2c2c2e"; g.lineWidth = HALF * 2;
      g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
    }
    for (const n of inters) { g.fillStyle = "#2c2c2e"; g.fillRect(n.x - m.box, n.y - m.box, 2 * m.box, 2 * m.box); }
    // o'rta chiziq
    g.setLineDash([3, 3]); g.strokeStyle = "#6b6b6b"; g.lineWidth = 0.35;
    for (const [a, b] of segs) {
      const A = m.nodes[a], B = m.nodes[b];
      const dx = Math.sign(B.x - A.x), dy = Math.sign(B.y - A.y);
      const oa = A.kind === "inter" ? m.stop : 0, ob = B.kind === "inter" ? m.stop : 0;
      g.beginPath(); g.moveTo(A.x + dx * oa, A.y + dy * oa); g.lineTo(B.x - dx * ob, B.y - dy * ob); g.stroke();
    }
    g.setLineDash([]);
    // to'xtash chiziqlari va piyoda o'tish joylari
    for (const n of inters) {
      for (const ap of SIDES) {
        const [ux, uy] = HV[OPP[ap]];
        const nx = -uy, ny = ux;
        const sx = n.x - ux * m.stop, sy = n.y - uy * m.stop;
        g.strokeStyle = "#d9d9d9"; g.lineWidth = 0.5;
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + nx * HALF, sy + ny * HALF); g.stroke();
        this.zebra(g, n.x, n.y, ap, "#bdbdbd");
      }
    }
    // ko'cha nomlari
    g.fillStyle = "#8a8a8a"; g.font = "500 4.3px Onest, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    const seen = new Set<string>();
    for (const [a, b, name] of segs) {
      const A = m.nodes[a], B = m.nodes[b];
      const key = name + (A.x === B.x ? "v" + A.x : "h" + A.y) + (A.kind + B.kind);
      if (seen.has(key)) continue;
      seen.add(key);
      const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
      g.save();
      g.translate(mx, my);
      if (A.x === B.x) { g.rotate(-Math.PI / 2); g.translate(0, -HALF - 5); } else g.translate(0, -HALF - 5);
      g.fillText(name.replace(" ko'chasi", ""), 0, 0);
      g.restore();
    }
    // chorraha kodi
    for (const n of inters) {
      g.fillStyle = "#e9e9e7";
      roundRect(g, n.x + m.box + 3, n.y - m.box - 11, 10, 6, 3); g.fill();
      g.fillStyle = "#111"; g.font = "700 4px Onest, sans-serif";
      g.fillText(n.code, n.x + m.box + 8, n.y - m.box - 8);
    }
    return c;
  }

  zebra(g: CanvasRenderingContext2D, cx: number, cy: number, side: string, color: string) {
    const m = this.meta;
    const h = m.box + 0.5, cw = m.cw;
    g.fillStyle = color;
    for (let k = -h + 0.6; k < h - 0.3; k += 1.3) {
      if (side === "N") g.fillRect(cx + k, cy - cw - 1.2, 0.7, 2.4);
      if (side === "S") g.fillRect(cx + k, cy + cw - 1.2, 0.7, 2.4);
      if (side === "E") g.fillRect(cx + cw - 1.2, cy + k, 2.4, 0.7);
      if (side === "W") g.fillRect(cx - cw - 1.2, cy + k, 2.4, 0.7);
    }
  }

  /* ---------------------------------------------------------- snapshot */
  setSnapshot(s: Snapshot, interval: number) {
    const now = performance.now();
    const a = this.alpha(now);
    const next = new Map<number, Pos>();
    const from = new Map<number, Pos>();
    for (const v of s.v) {
      const id = v[0];
      const tgt = { x: v[1], y: v[2], a: v[3] };
      const f0 = this.from.get(id), t0 = this.to.get(id);
      let cur = tgt;
      if (f0 && t0) cur = lerp(f0, t0, a);
      if (Math.hypot(cur.x - tgt.x, cur.y - tgt.y) > 40) cur = tgt;
      from.set(id, cur);
      next.set(id, tgt);
    }
    this.from = from;
    this.to = next;
    this.snap = s;
    this.recvAt = now;
    this.interval = interval;
  }

  alpha(now: number) { return Math.min(1, Math.max(0, (now - this.recvAt) / Math.max(60, this.interval))); }

  /* -------------------------------------------------------------- view */
  computeView(): { x: number; y: number; span: number } {
    const W = this.meta.world;
    if (this.opts.follow && this.to.has(this.opts.follow)) {
      const p = lerp(this.from.get(this.opts.follow) || this.to.get(this.opts.follow)!, this.to.get(this.opts.follow)!, this.alpha(performance.now()));
      const span = this.opts.followSpan || 170;
      const tx = Math.min(W - span / 2, Math.max(span / 2, p.x)) - span / 2;
      const ty = Math.min(W - span / 2, Math.max(span / 2, p.y)) - span / 2;
      this.view.x += (tx - this.view.x) * 0.12;
      this.view.y += (ty - this.view.y) * 0.12;
      this.view.span += (span - this.view.span) * 0.12;
      return this.view;
    }
    const v = this.userView || { x: 0, y: 0, span: W };
    this.view = { ...v };
    return this.view;
  }

  toWorld(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect();
    const k = Math.min(r.width, r.height) / this.view.span;
    const offX = (r.width - this.view.span * k) / 2, offY = (r.height - this.view.span * k) / 2;
    return { x: this.view.x + (clientX - r.left - offX) / k, y: this.view.y + (clientY - r.top - offY) / k };
  }

  pickInter(x: number, y: number): string | null {
    let best: string | null = null, bd = 22;
    for (const n of this.meta.nodes) {
      if (n.kind !== "inter") continue;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bd) { bd = d; best = n.code; }
    }
    return best;
  }

  pickLink(x: number, y: number): number | null {
    let best: number | null = null, bd = 14;
    for (const l of this.meta.links) {
      if (l.entry || l.exit) continue;
      const d = distSeg(x, y, l.x0, l.y0, l.x1, l.y1);
      if (d < bd) { bd = d; best = l.idx; }
    }
    return best;
  }

  zoom(clientX: number, clientY: number, factor: number) {
    const W = this.meta.world;
    const p = this.toWorld(clientX, clientY);
    const v = this.userView || { x: 0, y: 0, span: W };
    const span = Math.min(W, Math.max(80, v.span * factor));
    const fx = (p.x - v.x) / v.span, fy = (p.y - v.y) / v.span;
    let x = p.x - fx * span, y = p.y - fy * span;
    x = Math.min(W - span, Math.max(0, x)); y = Math.min(W - span, Math.max(0, y));
    this.userView = span >= W ? null : { x, y, span };
  }

  pan(dxPx: number, dyPx: number) {
    if (!this.userView) return;
    const r = this.canvas.getBoundingClientRect();
    const k = Math.min(r.width, r.height) / this.userView.span;
    const W = this.meta.world;
    this.userView.x = Math.min(W - this.userView.span, Math.max(0, this.userView.x - dxPx / k));
    this.userView.y = Math.min(W - this.userView.span, Math.max(0, this.userView.y - dyPx / k));
  }

  /* -------------------------------------------------------------- draw */
  start() {
    const loop = () => { this.draw(); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }
  stop() { cancelAnimationFrame(this.raf); }

  draw() {
    const cv = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rw = cv.clientWidth, rh = cv.clientHeight;
    if (!rw || !rh) return;
    if (cv.width !== Math.round(rw * dpr) || cv.height !== Math.round(rh * dpr)) {
      cv.width = Math.round(rw * dpr); cv.height = Math.round(rh * dpr);
    }
    const g = this.ctx;
    const m = this.meta;
    const view = this.computeView();
    const k = Math.min(rw, rh) / view.span;
    const offX = (rw - view.span * k) / 2, offY = (rh - view.span * k) / 2;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#0d0d0d";
    g.fillRect(0, 0, cv.width, cv.height);
    g.setTransform(k * dpr, 0, 0, k * dpr, (offX - view.x * k) * dpr, (offY - view.y * k) * dpr);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.staticLayer, 0, 0, m.world, m.world);
    const s = this.snap;
    if (!s) return;
    const now = performance.now();
    const t = now / 1000;
    const inters = m.nodes.filter((n) => n.kind === "inter");

    // piyoda yo'laklari (yashil bo'lsa lime) va signal chiroqlari
    inters.forEach((n, i) => {
      const sig = s.sig[i];
      if (!sig) return;
      const walk = sig[3];
      SIDES.forEach((side, b) => { if (walk & (1 << b)) this.zebra(g, n.x, n.y, side, "#D4F25A"); });
      if (walk & 16) {
        g.strokeStyle = "rgba(212,242,90,.55)"; g.lineWidth = 1.2; g.setLineDash([1, 1]);
        g.beginPath(); g.moveTo(n.x - m.cw, n.y - m.cw); g.lineTo(n.x + m.cw, n.y + m.cw);
        g.moveTo(n.x + m.cw, n.y - m.cw); g.lineTo(n.x - m.cw, n.y + m.cw); g.stroke(); g.setLineDash([]);
      }
      for (const ap of SIDES) {
        const [ux, uy] = HV[OPP[ap]];
        const nx = -uy, ny = ux;
        const st = approachState(sig, ap);
        const px = n.x - ux * (m.stop + 1.6) + nx * (m.lane * 2 + 2.2);
        const py = n.y - uy * (m.stop + 1.6) + ny * (m.lane * 2 + 2.2);
        g.fillStyle = "#050505";
        g.beginPath(); g.arc(px, py, 1.9, 0, Math.PI * 2); g.fill();
        g.fillStyle = LIGHT[st];
        g.shadowColor = LIGHT[st]; g.shadowBlur = 6;
        g.beginPath(); g.arc(px, py, 1.25, 0, Math.PI * 2); g.fill();
        g.shadowBlur = 0;
      }
      if (sig[4]) { // sekin piyoda uzaytirish
        g.strokeStyle = "rgba(244,183,64,.9)"; g.lineWidth = 0.8;
        g.beginPath(); g.arc(n.x, n.y, m.box + 4 + Math.sin(t * 6), 0, Math.PI * 2); g.stroke();
      }
      if (this.opts.selected === n.code) {
        g.strokeStyle = "#D4F25A"; g.lineWidth = 1.4;
        g.beginPath(); g.arc(n.x, n.y, m.box + 9, 0, Math.PI * 2); g.stroke();
      }
    });

    // kameralar orasidagi xabarlar
    for (const [age, kind, a, b] of s.msgs) {
      const A = m.nodes[a], B = m.nodes[b];
      if (!A || !B) continue;
      const ageNow = age + (now - this.recvAt) / 1000;
      const p = Math.min(1, ageNow / 1.4);
      if (p >= 1) continue;
      const col = MSG_COLORS[kind] || "#fff";
      g.strokeStyle = col; g.globalAlpha = 0.25 * (1 - p); g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
      g.globalAlpha = 1 - p * 0.3;
      g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 10;
      g.beginPath(); g.arc(A.x + (B.x - A.x) * p, A.y + (B.y - A.y) * p, 2.2, 0, Math.PI * 2); g.fill();
      g.shadowBlur = 0; g.globalAlpha = 1;
    }

    // piyodalar
    if (s.p) {
      for (const [x, y, kind, crossing] of s.p) {
        g.fillStyle = PED_COLORS[kind] || "#fff";
        g.globalAlpha = crossing ? 1 : 0.7;
        g.beginPath(); g.arc(x, y, kind === 3 ? 0.95 : 0.7, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
    }

    // mashinalar
    const a = this.alpha(now);
    let hl: Pos | null = null;
    const labels: [number, number, string][] = [];
    for (const v of s.v) {
      const [id, , , , vt, flags] = v;
      const p = lerp(this.from.get(id) || this.to.get(id)!, this.to.get(id)!, a);
      const L = this.vtLen[vt], Wd = this.vtW[vt];
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.a);
      g.fillStyle = this.vtColor[vt];
      if (flags & 2) g.globalAlpha = 0.9;
      roundRect(g, -L, -Wd / 2, L, Wd, 0.6); g.fill();
      g.globalAlpha = 1;
      g.fillStyle = "rgba(0,0,0,.35)";
      g.fillRect(-L * 0.55, -Wd / 2 + 0.25, L * 0.22, Wd - 0.5);
      if (flags & 4) {
        const on = Math.floor(t * 6) % 2 === 0;
        g.fillStyle = on ? "#ff3b3b" : "#3b7bff";
        g.fillRect(-L * 0.5, -Wd / 2, 0.8, Wd / 2);
        g.fillStyle = on ? "#3b7bff" : "#ff3b3b";
        g.fillRect(-L * 0.5, 0, 0.8, Wd / 2);
        g.shadowColor = on ? "#ff3b3b" : "#3b7bff"; g.shadowBlur = 14;
        g.fillRect(-L * 0.5, -0.1, 0.8, 0.2); g.shadowBlur = 0;
      }
      if (flags & 1) { g.strokeStyle = "#D4F25A"; g.lineWidth = 0.55; roundRect(g, -L - 0.4, -Wd / 2 - 0.4, L + 0.8, Wd + 0.8, 0.8); g.stroke(); }
      else if (flags & 2) { g.strokeStyle = "rgba(143,123,255,.9)"; g.lineWidth = 0.35; roundRect(g, -L - 0.3, -Wd / 2 - 0.3, L + 0.6, Wd + 0.6, 0.7); g.stroke(); }
      g.fillStyle = "#fff8c4";
      g.fillRect(-0.35, -Wd / 2 + 0.15, 0.35, 0.45); g.fillRect(-0.35, Wd / 2 - 0.6, 0.35, 0.45);
      g.restore();
      if (this.opts.highlight === id) hl = p;
      if ((flags & 1) && this.opts.showNames && s.names[id]) labels.push([p.x, p.y, s.names[id]]);
    }
    if (hl) {
      g.strokeStyle = "#D4F25A"; g.lineWidth = 0.9;
      g.beginPath(); g.arc(hl.x, hl.y, 5 + Math.sin(t * 5) * 1.2, 0, Math.PI * 2); g.stroke();
    }
    // o'yinchilar ismlari
    g.font = "600 3.4px Onest, sans-serif"; g.textAlign = "center"; g.textBaseline = "bottom";
    for (const [x, y, name] of labels) {
      const w = g.measureText(name).width + 2.4;
      g.fillStyle = "rgba(212,242,90,.95)";
      roundRect(g, x - w / 2, y - 8.2, w, 4.4, 2.2); g.fill();
      g.fillStyle = "#1a1f00"; g.fillText(name, x, y - 4.1);
    }

    // avariyalar
    for (const [li, pos] of s.acc) {
      const L = this.linkGeo[li];
      if (!L) continue;
      const x = L.x0 + L.ux * pos, y = L.y0 + L.uy * pos;
      const pul = 1 + Math.sin(t * 5) * 0.12;
      g.fillStyle = "rgba(244,122,44,.25)";
      g.beginPath(); g.arc(x, y, 8 * pul, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#F47A2C";
      g.beginPath(); g.moveTo(x, y - 4.2); g.lineTo(x + 4, y + 2.8); g.lineTo(x - 4, y + 2.8); g.closePath(); g.fill();
      g.fillStyle = "#111"; g.font = "800 4.4px Onest"; g.textBaseline = "middle"; g.fillText("!", x, y + 0.6);
    }

    // ob-havo
    if (s.weather !== "quruq") {
      const snow = s.weather === "qor";
      g.strokeStyle = "rgba(170,200,255,.35)"; g.fillStyle = "rgba(255,255,255,.75)"; g.lineWidth = 0.35;
      for (const d of this.drops) {
        const yy = (d.y + t * (snow ? 9 : 90) * d.s) % m.world;
        const xx = (d.x + (snow ? Math.sin(t + d.y) * 3 : t * 18 * d.s)) % m.world;
        if (snow) { g.beginPath(); g.arc(xx, yy, 0.6 * d.s, 0, Math.PI * 2); g.fill(); }
        else { g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx - 1.2, yy + 5); g.stroke(); }
      }
    }
    if (this.opts.accidentMode) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.strokeStyle = "#F47A2C"; g.lineWidth = 6 * dpr;
      g.strokeRect(0, 0, cv.width, cv.height);
    }
  }
}

function lerp(a: Pos, b: Pos, t: number): Pos {
  let da = b.a - a.a;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, a: a.a + da * t };
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function distSeg(px: number, py: number, x0: number, y0: number, x1: number, y1: number) {
  const dx = x1 - x0, dy = y1 - y0;
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
}
