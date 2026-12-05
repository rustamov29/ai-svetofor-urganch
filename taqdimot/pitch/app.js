(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fmt1 = (v) => (v === null || v === undefined ? "—" : v.toFixed(1).replace(".", ","));

  /* ================= sahifalar ================= */
  const stage = $("#stage"), slides = $$(".slide", stage), dots = $("#dots");
  let cur = 0, scale = 1, flow = false;
  slides.forEach((s, i) => {
    const b = document.createElement("button");
    b.setAttribute("aria-label", `${i + 1}. ${s.dataset.title}`);
    b.title = s.dataset.title;
    b.addEventListener("click", () => go(i));
    dots.appendChild(b);
  });
  function go(i) {
    i = Math.max(0, Math.min(slides.length - 1, i));
    const changed = i !== cur;
    cur = i;
    if (!flow) slides.forEach((s, k) => { s.hidden = k !== i; });
    if (changed && !reduce) { slides[i].classList.remove("enter"); void slides[i].offsetWidth; slides[i].classList.add("enter"); }
    $$("button", dots).forEach((b, k) => b.setAttribute("aria-current", String(k === i)));
    $("#count").textContent = `${i + 1} / ${slides.length}`;
    $("#notes").innerHTML = slides[i].dataset.notes || "";
    try { history.replaceState(null, "", "#" + slides[i].id); } catch (e) { /* ixtiyoriy */ }
    if (changed && document.activeElement && document.activeElement.matches && document.activeElement.matches("input")) document.activeElement.blur();
    sizeAll();
  }
  function fit() {
    const w = innerWidth, h = innerHeight;
    const nf = w < 760 || (w < 1000 && h > w);
    if (nf !== flow) {
      flow = nf;
      document.body.classList.toggle("flow", flow);
      slides.forEach((s, k) => { s.hidden = !flow && k !== cur; });
    }
    if (!flow) {
      const avail = h - 64;
      scale = Math.min(w / 1600, avail / 900);
      stage.style.transform = `scale(${scale})`;
      stage.style.left = (w - 1600 * scale) / 2 + "px";
      stage.style.top = Math.max(0, (avail - 900 * scale) / 2) + "px";
    } else { scale = 1; stage.style.transform = ""; stage.style.left = stage.style.top = ""; }
    sizeAll();
  }
  addEventListener("resize", fit);
  addEventListener("hashchange", () => { const i = slides.findIndex((s) => "#" + s.id === location.hash); if (i >= 0 && i !== cur) go(i); });
  addEventListener("keydown", (e) => {
    const t = e.target;
    // slayder ichida strelkalar slayderni suradi; PageDown/PageUp (pult) baribir sahifani almashtiradi
    if (t && t.closest && t.closest("input, textarea") && e.key !== "PageDown" && e.key !== "PageUp") return;
    const onBtn = t && t.closest && t.closest("button, a");
    if (e.key === "ArrowRight" || e.key === "PageDown" || (e.key === " " && !onBtn)) { e.preventDefault(); go(cur + 1); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(cur - 1); }
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(slides.length - 1);
    else if (e.key === "f" || e.key === "F") toggleFs();
    else if (e.key === "n" || e.key === "N") toggleNotes();
  });
  $("#prev").addEventListener("click", () => go(cur - 1));
  $("#next").addEventListener("click", () => go(cur + 1));
  $("#noteBtn").addEventListener("click", toggleNotes);
  $("#fsBtn").addEventListener("click", toggleFs);
  function toggleNotes() { const n = $("#notes"); n.hidden = !n.hidden; }
  function toggleFs() {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else { const p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); if (p && p.catch) p.catch(() => {}); }
    } catch (e) { /* to'liq ekran bu oynada mavjud emas */ }
  }

  /* ================= kanvas o'lchami ================= */
  const sizers = [];
  function sizeSq(cv) {
    const p = cv.parentElement;
    if (!p.clientWidth) return;
    let size = Math.min(p.clientWidth, p.clientHeight || p.clientWidth);
    size = Math.max(140, Math.floor(size));
    cv.style.width = cv.style.height = size + "px";
    const dpr = Math.min(2.5, (window.devicePixelRatio || 1) * (flow ? 1 : Math.max(1, scale)));
    cv.width = cv.height = Math.round(size * dpr);
  }
  function sizeAll() { sizers.forEach((f) => f()); }

  /* ================= chorraha modeli ================= */
  const DIRS = ["N", "S", "E", "W"];
  const PH = { N: "NS", S: "NS", E: "EW", W: "EW" };
  const NAME = { NS: "Shimol–janub", EW: "Sharq–g'arb" };
  const SPEEDUP = 2;
  const P_STOP = 188, P_EXIT = 470, L = 16, GAP = 7, VMAX = 46, ACC = 38, DEC = 70, REACT = 0.55;
  const FIX_G = 18, YEL = 2, ALLRED = 1, AI_MIN = 6, AI_MAX = 30;
  const RATES = { teng: { N: .2, S: .2, E: .2, W: .2 }, ns: { N: .38, S: .38, E: .08, W: .08 }, ew: { N: .08, S: .08, E: .38, W: .38 } };
  const COLORS = ["#F5F5F2", "#C9CCD1", "#8E949C", "#D4F25A", "#9C8CFF", "#E8DDC7", "#F5F5F2", "#C9CCD1"];
  const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  class Crossing {
    constructor(ai) { this.ai = ai; this.onDecision = null; this.reset(); }
    reset() {
      this.cars = { N: [], S: [], E: [], W: [] }; this.pending = { N: [], S: [], E: [], W: [] };
      this.phase = "NS"; this.stage = "G"; this.t = 0; this.gapT = 0; this.waitSum = 0; this.passed = 0; this.decisions = 0;
    }
    other() { return this.phase === "NS" ? "EW" : "NS"; }
    light(d) { return PH[d] !== this.phase ? "R" : this.stage === "G" ? "G" : this.stage === "Y" ? "Y" : "R"; }
    demand(ph) {
      let n = 0;
      for (const d of DIRS) if (PH[d] === ph) { for (const c of this.cars[d]) if (!c.passed && c.p > P_STOP - 170) n++; n += this.pending[d].length; }
      return n;
    }
    queued() { let n = 0; for (const d of DIRS) { for (const c of this.cars[d]) if (!c.passed && c.v < 3) n++; n += this.pending[d].length; } return n; }
    toStage(s) { this.stage = s; this.t = 0; }
    control(dt) {
      this.t += dt;
      if (this.stage === "Y") { if (this.t >= YEL) this.toStage("AR"); return; }
      if (this.stage === "AR") { if (this.t >= ALLRED) { this.phase = this.other(); this.toStage("G"); this.gapT = 0; } return; }
      if (!this.ai) { if (this.t >= FIX_G) this.toStage("Y"); return; }
      const cur = this.demand(this.phase), oth = this.demand(this.other());
      let moving = false;
      for (const d of DIRS) if (PH[d] === this.phase) for (const c of this.cars[d]) if (!c.passed && c.p > P_STOP - 60) moving = true;
      this.gapT = moving ? 0 : this.gapT + dt;
      let why = null;
      if (this.t >= AI_MIN && oth > 0) {
        if (this.gapT > 1.2) why = "gap";
        else if (oth >= cur + 4) why = "press";
        else if (this.t >= AI_MAX) why = "max";
      }
      if (why) { this.decisions++; if (this.onDecision) this.onDecision(why, this.phase, this.other(), cur, oth); this.toStage("Y"); }
    }
    spawn(T) {
      for (const d of DIRS) {
        const q = this.pending[d];
        if (!q.length) continue;
        const lane = this.cars[d], last = lane[lane.length - 1];
        if (last && last.p - L - GAP < 0) continue;
        const a = q.shift();
        lane.push({ p: 0, v: VMAX * 0.7, react: 0, wait: T - a.at, passed: false, color: a.color });
      }
    }
    move(dt) {
      for (const d of DIRS) {
        const lane = this.cars[d];
        for (let i = 0; i < lane.length; i++) {
          const c = lane[i], lead = lane[i - 1];
          let limit = lead ? lead.p - L - GAP : Infinity;
          if (!c.passed) { const li = this.light(d); if (li === "R" || (li === "Y" && c.p < P_STOP - 12)) limit = Math.min(limit, P_STOP); }
          const room = limit - c.p;
          let go = room > 0.5;
          if (c.v < 1 && go) { c.react += dt; if (c.react < REACT) go = false; }
          if (go) {
            c.v = Math.min(VMAX, c.v + ACC * dt, Math.sqrt(2 * DEC * Math.max(0, room)));
            const np = Math.min(c.p + c.v * dt, limit);
            c.v = Math.max(0, (np - c.p) / dt); c.p = np;
            if (c.v >= 1) c.react = 0;
          } else c.v = 0;
          if (!c.passed && c.v < 3) c.wait += dt;
          if (!c.passed && c.p > P_STOP + 2) { c.passed = true; this.passed++; this.waitSum += c.wait; }
        }
        while (lane.length && lane[0].p > P_EXIT) lane.shift();
      }
    }
    step(dt, T) { this.spawn(T); this.control(dt); this.move(dt); }
    avgWait() { return this.passed ? this.waitSum / this.passed : null; }
    countdown() {
      if (this.stage === "G") return Math.max(0, FIX_G - this.t) + YEL + ALLRED;
      if (this.stage === "Y") return Math.max(0, YEL - this.t) + ALLRED;
      return Math.max(0, ALLRED - this.t);
    }
  }

  class World {
    constructor(xs, mode, seed) { this.xs = xs; this.mode = mode; this.seed = seed; this.blink = false; this.bAcc = 0; this.reset(); }
    reset() {
      this.rng = mulberry(this.seed); this.T = 0; this.xs.forEach((x) => x.reset());
      this.next = {}; for (const d of DIRS) this.next[d] = this.expo(RATES[this.mode][d]);
    }
    expo(r) { return -Math.log(1 - this.rng()) / r; }
    setMode(m) { this.mode = m; for (const d of DIRS) this.next[d] = this.T + this.expo(RATES[m][d]); }
    step(dt) {
      this.T += dt;
      for (const d of DIRS) while (this.T >= this.next[d]) {
        const a = { at: this.next[d], color: COLORS[Math.floor(this.rng() * COLORS.length)] };
        this.xs.forEach((x) => x.pending[d].push({ ...a }));
        this.next[d] += this.expo(RATES[this.mode][d]);
      }
      this.xs.forEach((x) => x.step(dt, this.T));
    }
    advance(sec) { for (let t = 0; t < sec; t += 0.05) this.step(0.05); }
    frame(real) {
      let s = Math.min(0.1, real) * SPEEDUP;
      while (s > 0) { const dt = Math.min(0.05, s); s -= dt; this.step(dt); }
      this.bAcc += real; if (this.bAcc > 0.35) { this.bAcc = 0; this.blink = !this.blink; }
    }
  }

  const SIG = { G: "#3DD68C", Y: "#F4B740", R: "#FF4D4F" };
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function carPose(d, p) {
    if (d === "N") return [186, -20 + p, Math.PI / 2];
    if (d === "S") return [214, 420 - p, -Math.PI / 2];
    if (d === "W") return [-20 + p, 214, 0];
    return [420 - p, 186, Math.PI];
  }
  function drawCrossing(cv, X) {
    const ctx = cv.getContext("2d"), s = cv.width / 400;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.fillStyle = "#161616"; ctx.fillRect(0, 0, 400, 400);
    ctx.fillStyle = "#1F1F1F";
    for (const [x, y] of [[0, 0], [228, 0], [0, 228], [228, 228]]) { rr(ctx, x + 10, y + 10, 152, 152, 14); ctx.fill(); }
    ctx.fillStyle = "#2C2C2C"; ctx.fillRect(172, 0, 56, 400); ctx.fillRect(0, 172, 400, 56);
    ctx.strokeStyle = "#5A5A5A"; ctx.lineWidth = 1.5; ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.moveTo(200, 0); ctx.lineTo(200, 166); ctx.moveTo(200, 234); ctx.lineTo(200, 400);
    ctx.moveTo(0, 200); ctx.lineTo(166, 200); ctx.moveTo(234, 200); ctx.lineTo(400, 200); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = "rgba(255,255,255,.28)";
    for (let i = 0; i < 7; i++) { const o = 175 + i * 8; ctx.fillRect(o, 156, 4, 12); ctx.fillRect(o, 232, 4, 12); ctx.fillRect(156, o, 12, 4); ctx.fillRect(232, o, 12, 4); }
    const bars = { N: [172, 166, 28, 5], S: [200, 229, 28, 5], W: [166, 200, 5, 28], E: [229, 172, 5, 28] };
    for (const d of DIRS) { const [x, y, w, h] = bars[d]; ctx.fillStyle = SIG[X.light(d)]; rr(ctx, x, y, w, h, 2.5); ctx.fill(); }
    const heads = { N: [160, 148], S: [240, 252], W: [148, 240], E: [252, 160] };
    for (const d of DIRS) {
      const [x, y] = heads[d], li = X.light(d);
      ctx.fillStyle = "#0C0C0C"; ctx.beginPath(); ctx.arc(x, y, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = SIG[li]; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = SIG[li] + "44"; ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill();
    }
    for (const d of DIRS) for (const c of X.cars[d]) {
      const [x, y, ang] = carPose(d, c.p);
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.fillStyle = c.color; rr(ctx, -L, -4.8, L, 9.6, 3); ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,.35)"; rr(ctx, -6.5, -3.6, 4.5, 7.2, 1.5); ctx.fill();
      if (!c.passed && c.v < 3) { ctx.fillStyle = "#FF4D4F"; ctx.fillRect(-L - 0.5, -4, 2, 2.5); ctx.fillRect(-L - 0.5, 1.5, 2, 2.5); }
      ctx.restore();
    }
    ctx.font = "600 12px Onest, Segoe UI, sans-serif"; ctx.textAlign = "center";
    const edge = { N: [186, 14], S: [214, 392], W: [18, 218], E: [382, 190] };
    for (const d of DIRS) {
      const n = X.pending[d].length; if (!n) continue;
      const [x, y] = edge[d];
      ctx.fillStyle = "#FF4D4F"; rr(ctx, x - 16, y - 10, 32, 18, 9); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillText("+" + n, x, y + 3.5);
    }
  }

  const W = {}; // sahifa id -> { frame(dt) }

  /* ================= 2: muammo ================= */
  {
    const cv = $("#cv-m"), call = $("#m-call"), tag = $("#m-tag");
    const world = new World([new Crossing(false)], "ns", 11);
    world.advance(70);
    sizers.push(() => sizeSq(cv));
    let acc = 0;
    W.muammo = {
      frame(dt) {
        world.frame(dt); const x = world.xs[0]; drawCrossing(cv, x);
        acc += dt; if (acc < 0.2) return; acc = 0;
        tag.textContent = `almashishga ${Math.ceil(x.countdown())} s`;
        const empty = x.stage === "G" && x.demand(x.phase) === 0, waiting = x.demand(x.other());
        call.classList.toggle("off", !(empty && waiting >= 2));
        if (empty && waiting >= 2) call.textContent = `Bo'sh yo'lga yashil · ${waiting} ta mashina qizilda kutyapti`;
      },
    };
  }

  /* ================= 3: tizim ================= */
  {
    const D = [
      ["1 · Ko'radi", "Kamera", "Chorrahadagi kamera har yo'nalishdagi mashina, avtobus, piyoda va tez yordamni ko'radi. Urganchda 4 ta chorrahada YHXB kameralari allaqachon bor (har birida 4 tadan). Qolganiga oddiy IP-kamera yetadi."],
      ["2 · O'ylaydi", "AI kompyuter", "Chorraha yonidagi qutida kichik kompyuter. U videodan har soniyada mashinalarni sanaydi, navbat uzunligini o'lchaydi va qaysi tomonga qancha yashil berishni hisoblaydi. Har bir qarorni o'zbek tilida tushuntiradi: «Nega yashil?»."],
      ["3 · Boshqaradi", "Svetofor", "AI svetofor kontrolleriga buyruq beradi: qaysi tomonga yashil, necha soniya. Xavfsizlik qoidalarini AI buza olmaydi: sariq va umumiy qizil oraliq, piyoda o'tib bo'lguncha kutish, hech kim 90 soniyadan ortiq kutmaydi."],
      ["4 · Kuzatadi", "Markaz va sayt", "Hamma raqamlar ma'lumotlar bazasiga yoziladi. Saytda — jonli xarita, har kungi hisobot va ertangi kun prognozi. Operator har bir chorrahani kuzatadi va sozlaydi."],
    ];
    const EX = [
      ["Shimoldan: 8 ta mashina", "Piyoda: 3 kishi", "103: 300 m da"],
      ["Har soniyada qaror", "«Nega yashil?» izohi", "O'zi o'rganadi"],
      ["Yashil: 24 s", "Sariq: 3 s", "Eng ko'p kutish: 90 s"],
      ["Jonli xarita", "Kunlik hisobot", "Prognoz: 91,5% aniq"],
    ];
    const nodes = $$("#tizim .node");
    const show = (k) => {
      nodes.forEach((n, i) => n.setAttribute("aria-pressed", String(i === k)));
      $("#t-k").textContent = D[k][0]; $("#t-h").textContent = D[k][1]; $("#t-p").textContent = D[k][2];
      $("#t-x").innerHTML = EX[k].map((t) => `<span class="pill">${t}</span>`).join("");
    };
    nodes.forEach((n, i) => n.addEventListener("click", () => show(i)));
    show(0);
  }

  /* ================= 4: AI qarori ================= */
  {
    const cf = $("#cv-qf"), ca = $("#cv-qa"), box = $("#q-steps");
    const fixX = new Crossing(false), aiX = new Crossing(true);
    const world = new World([fixX, aiX], "ns", 7);
    const ICONS = [`%%I_EYE%%`, `%%I_BULB%%`, `%%I_LIGHT%%`, `%%I_WIFI%%`];
    const TITLES = ["1. Ko'radi", "2. O'ylaydi", "3. Qaror qiladi", "4. Qo'shnisiga aytadi"];
    const DEF = ["Kamera har yo'nalishdagi mashinalarni sanaydi", "Qaysi tomonda navbat uzunroq — hisoblaydi", "Yashilni o'sha tomonga beradi", "Keyingi chorrahani oldindan ogohlantiradi"];
    const els = TITLES.map((t, i) => {
      const el = document.createElement("div"); el.className = "qstep";
      el.innerHTML = `<span class="ic">${ICONS[i]}</span><div><div class="t">${t}</div><div class="d">${DEF[i]}</div></div>`;
      box.appendChild(el); return el;
    });
    let timers = [];
    aiX.onDecision = (why, from, to, cur, oth) => {
      const ns = from === "NS" ? cur : oth, ew = from === "EW" ? cur : oth;
      const think = {
        gap: `${NAME[from]} bo'shab qoldi — yashil bekor yonib turmasin`,
        press: `${NAME[to]}da navbat uzunroq: ${oth} ta, ${NAME[from]}da ${cur} ta`,
        max: `${NAME[from]} ${AI_MAX} s yashil oldi — endi ${NAME[to]} navbati`,
      }[why];
      const txt = [`Shimol–janub: ${ns} ta · Sharq–g'arb: ${ew} ta`, think, `${NAME[to]}ga yashil yonadi`, `«Senga ${Math.max(1, oth)} ta mashina boradi, yashilni tayyorla»`];
      els.forEach((e, i) => { $(".d", e).textContent = txt[i]; });
      timers.forEach(clearTimeout); timers = [];
      els.forEach((e) => e.classList.remove("on"));
      if (reduce) return;
      els.forEach((e, i) => timers.push(setTimeout(() => { els.forEach((x) => x.classList.remove("on")); e.classList.add("on"); }, i * 600)));
      timers.push(setTimeout(() => els.forEach((x) => x.classList.remove("on")), 4 * 600 + 1200));
    };
    world.advance(90);
    sizers.push(() => { sizeSq(cf); sizeSq(ca); });
    $$("#q-mode button").forEach((b) => b.addEventListener("click", () => {
      world.setMode(b.dataset.m);
      $$("#q-mode button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    }));
    let acc = 0;
    W.qaror = {
      frame(dt) {
        world.frame(dt); drawCrossing(cf, fixX); drawCrossing(ca, aiX);
        acc += dt; if (acc < 0.25) return; acc = 0;
        $("#q-fq").textContent = fixX.queued(); $("#q-aq").textContent = aiX.queued();
        $("#q-fw").textContent = fmt1(fixX.avgWait()) + " s"; $("#q-aw").textContent = fmt1(aiX.avgWait()) + " s";
        $("#q-ftag").textContent = `almashishga ${Math.ceil(fixX.countdown())} s`;
        $("#q-atag").textContent = aiX.stage === "G" ? `yashil: ${NAME[aiX.phase]}` : "almashmoqda…";
        const a = aiX.avgWait(), f = fixX.avgWait();
        if (a !== null && f && fixX.passed >= 20 && aiX.passed >= 20) {
          const pct = Math.round((1 - a / f) * 100);
          $("#q-pct").textContent = pct > 3 ? `−${pct}%` : "≈";
          $("#q-pctt").textContent = pct > 3 ? "AI bilan kutish shuncha kam — mashinalar bir xil" : "Hozircha farq kichik — oqimni o'zgartiring";
        }
      },
    };
  }

  /* ================= 5: chorrahalar suhbati ================= */
  {
    const cv = $("#cv-g"), feedEl = $("#g-feed"), state = $("#g-state");
    const ROWS = ["A", "B", "C"], ROWN = ["Babajanov", "P. Mahmud", "I. Karimov"], COLN = ["Sheroziy", "Al-Xorazmiy", "O'zb. ovozi"];
    const nodes = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) nodes.push({ code: ROWS[r] + (c + 1), x: 120 + c * 190, y: 110 + r * 190 });
    const N = (code) => nodes.find((n) => n.code === code);
    const G = { t: 0, busy: false, scen: null, light: {}, dots: [], msgs: [], tl: [], amb: null, pulse: 0 };
    const LC = { idle: "#4A4A4A", green: "#3DD68C", red: "#FF4D4F", ready: "#F4B740", full: "#F47A2C" };
    const btns = $$("#suhbat [data-g]");
    const setBusy = (b) => { G.busy = b; btns.forEach((x) => { x.disabled = b; }); state.textContent = b ? "jarayonda…" : "tugmani bosing"; };
    function feed(html, cls) {
      if (feedEl.firstElementChild && !feedEl.firstElementChild.classList.contains("v") && !feedEl.firstElementChild.classList.contains("o") && !feedEl.firstElementChild.classList.contains("r")) feedEl.innerHTML = "";
      const el = document.createElement("div"); el.className = "msg " + cls; el.style.background = "#262626"; el.innerHTML = html;
      feedEl.prepend(el); while (feedEl.children.length > 6) feedEl.lastElementChild.remove();
    }
    const msg = (a, b, color) => G.msgs.push({ a: N(a), b: N(b), color, t: 0 });
    const resetLights = () => nodes.forEach((n) => { G.light[n.code] = "idle"; });
    resetLights();

    function startPlatoon() {
      setBusy(true); G.scen = "platoon"; G.t = 0; G.done = [false, false, false];
      ["B1", "B2", "B3"].forEach((c) => { G.light[c] = "red"; });
      const y = N("B1").y + 9;
      G.dots = Array.from({ length: 8 }, (_, i) => ({ x: -20 - i * 17, y, kind: "car" }));
      feed("<b>B1 kamerasi:</b> g'arbdan <b>8 ta mashina to'dasi</b> kelyapti", "v");
    }
    function startFull() {
      setBusy(true); G.scen = "full"; G.t = 0; G.light.C2 = "full";
      const c1 = N("C1"), c2 = N("C2"), b2 = N("B2");
      G.dots = [];
      for (let i = 0; i < 8; i++) G.dots.push({ x: c2.x - 40 - i * 17, y: c2.y + 9, kind: "car", q: 1 });
      for (let i = 0; i < 6; i++) G.dots.push({ x: b2.x - 9, y: c2.y - 40 - i * 17, kind: "car", q: 1, vert: true });
      feed("<b>C2:</b> ko'cha 80% dan ortiq to'ldi", "o");
      G.tl = [
        [0.8, () => { msg("C2", "C1", "#F47A2C"); G.light.C1 = "red"; feed("<b>C2 → C1:</b> «men to'ldim, menga mashina yubormang»", "o"); }],
        [1.6, () => { msg("C2", "B2", "#F47A2C"); G.light.B2 = "red"; feed("<b>C2 → B2:</b> «men to'ldim»", "o"); }],
        [2.4, () => { msg("C2", "C3", "#F47A2C"); G.light.C3 = "red"; feed("<b>C2 → C3:</b> «men to'ldim»", "o"); }],
        [3.4, () => feed("<b>C1, B2, C3</b> C2 tomonga yashilni qisqartirdi — tiqilin boshqa ko'chalarga tarqalmaydi", "o")],
        [7.6, () => { resetLights(); G.dots = []; feed("C2 bo'shadi — hammasi odatiy rejimga qaytdi", "o"); setBusy(false); G.scen = null; }],
      ];
    }
    function startAmb() {
      setBusy(true); G.scen = "amb"; G.t = 0;
      const route = ["A1", "A2", "A3", "B3", "C3"].map(N), a3 = N("A3");
      // A qatori bo'ylab sharqqa, keyin O'zbekiston ovozi ko'chasi bo'ylab janubga
      const pts = [{ x: 0, y: a3.y + 9 }, { x: a3.x + 9, y: a3.y + 9 }, { x: a3.x + 9, y: 600 }];
      G.amb = { pts, s: 0, route, passed: new Set() };
      route.forEach((n) => { G.light[n.code] = "red"; });
      feed("<b>103 tez yordam</b> A1 ga kirdi, manzil — C3 tomoni", "r");
      G.tl = [
        [0.4, () => { ["A2", "A3", "B3", "C3"].forEach((c, i) => setTimeout(() => { msg("A1", c, "#FF4D4F"); G.light[c] = "ready"; }, i * 220)); feed("<b>A1 → A2, A3, B3, C3:</b> «tez yordam yo'lda — marshrutni bo'shating»", "r"); }],
      ];
    }
    btns.forEach((b) => b.addEventListener("click", () => {
      if (G.busy) return;
      G.tl = []; G.msgs = []; resetLights();
      ({ platoon: startPlatoon, full: startFull, amb: startAmb })[b.dataset.g]();
    }));

    function polyAt(pts, s) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], len = Math.hypot(b.x - a.x, b.y - a.y);
        if (s <= len) return { x: a.x + (b.x - a.x) * s / len, y: a.y + (b.y - a.y) * s / len, end: false };
        s -= len;
      }
      const z = pts[pts.length - 1]; return { x: z.x, y: z.y, end: true };
    }

    function update(dt) {
      G.t += dt; G.pulse += dt;
      while (G.tl.length && G.t >= G.tl[0][0]) G.tl.shift()[1]();
      G.msgs.forEach((m) => { m.t += dt; }); G.msgs = G.msgs.filter((m) => m.t < 2.2);
      if (G.scen === "platoon") {
        G.dots.forEach((d) => { d.x += 95 * dt; });
        const head = G.dots[0].x, tail = G.dots[G.dots.length - 1].x;
        ["B1", "B2", "B3"].forEach((c, k) => {
          const n = N(c);
          if (!G.done[k] && head > n.x - 150) {
            G.done[k] = true; G.light[c] = "green";
            if (k < 2) {
              const nx = ["B1", "B2", "B3"][k + 1]; msg(c, nx, "#8F7BFF"); G.light[nx] = "ready";
              feed(`<b>${c} → ${nx}:</b> «senga 8 ta mashina kelyapti, ~${Math.round((N(nx).x - head) / 95)} s da yetadi»`, "v");
            }
          }
          if (G.done[k] && tail > n.x + 30 && G.light[c] === "green") G.light[c] = "idle";
        });
        if (tail > 640) {
          feed("To'da 3 ta chorrahadan <b>bir marta ham to'xtamay</b> o'tdi. Oddiy svetoforda har birida qizilga duch kelardi.", "v");
          G.dots = []; G.scen = null; resetLights(); setBusy(false);
        }
      } else if (G.scen === "full") {
        if (G.t > 4.4) {
          const k = Math.floor((G.t - 4.4) / 0.22);
          G.dots = G.dots.slice(0, Math.max(0, 14 - k));
        }
      } else if (G.scen === "amb" && G.amb) {
        G.amb.s += 125 * dt;
        const p = polyAt(G.amb.pts, G.amb.s); G.amb.pos = p;
        G.amb.route.forEach((n) => {
          if (G.amb.passed.has(n.code)) return;
          if (p.x > n.x + 40 || p.y > n.y + 40) { G.light[n.code] = "idle"; G.amb.passed.add(n.code); }
          else if (Math.hypot(n.x - p.x, n.y - p.y) < 130) G.light[n.code] = "green";
        });
        if (p.end) {
          feed("Tez yordam <b>5 ta chorrahadan to'xtamay</b> o'tdi. Simulyatsiyada tez yordam o'rtacha <b>43% tezroq</b> yetadi.", "r");
          G.amb = null; G.scen = null; resetLights(); setBusy(false);
        }
      }
    }

    function draw() {
      const ctx = cv.getContext("2d"), s = cv.width / 600;
      ctx.setTransform(s, 0, 0, s, 0, 0);
      ctx.fillStyle = "#161616"; rr(ctx, 0, 0, 600, 600, 26); ctx.fill();
      ctx.fillStyle = "#2C2C2C";
      for (let i = 0; i < 3; i++) { ctx.fillRect(0, 110 + i * 190 - 15, 600, 30); ctx.fillRect(120 + i * 190 - 15, 0, 30, 600); }
      ctx.font = "600 13px Onest, Segoe UI, sans-serif"; ctx.fillStyle = "#8E8E88"; ctx.textAlign = "left";
      ROWN.forEach((t, i) => ctx.fillText(t, 8, 110 + i * 190 - 22));
      ctx.textAlign = "center"; COLN.forEach((t, i) => ctx.fillText(t, 120 + i * 190, 588));
      // xabarlar
      G.msgs.forEach((m) => {
        const k = Math.min(1, m.t / 1.1), al = m.t > 1.6 ? Math.max(0, 1 - (m.t - 1.6) / 0.6) : 1;
        ctx.globalAlpha = al; ctx.strokeStyle = m.color; ctx.lineWidth = 3; ctx.setLineDash([6, 7]);
        const mx = (m.a.x + m.b.x) / 2 + (m.b.y - m.a.y) * 0.18, my = (m.a.y + m.b.y) / 2 - (m.b.x - m.a.x) * 0.18;
        ctx.beginPath(); ctx.moveTo(m.a.x, m.a.y); ctx.quadraticCurveTo(mx, my, m.b.x, m.b.y); ctx.stroke(); ctx.setLineDash([]);
        const q = (t) => ({ x: (1 - t) * (1 - t) * m.a.x + 2 * (1 - t) * t * mx + t * t * m.b.x, y: (1 - t) * (1 - t) * m.a.y + 2 * (1 - t) * t * my + t * t * m.b.y });
        const p = q(k); ctx.fillStyle = m.color; ctx.beginPath(); ctx.arc(p.x, p.y, 8, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      });
      // mashinalar
      G.dots.forEach((d) => { ctx.fillStyle = "#E8E8E4"; if (d.vert) rr(ctx, d.x - 5, d.y - 7, 10, 14, 3); else rr(ctx, d.x - 7, d.y - 5, 14, 10, 3); ctx.fill(); });
      if (G.amb && G.amb.pos) {
        const p = G.amb.pos, bl = Math.floor(G.pulse * 3) % 2 === 0;
        ctx.fillStyle = (bl ? "#FF4D4F" : "#3B82F6") + "55"; ctx.beginPath(); ctx.arc(p.x, p.y, 20, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff"; rr(ctx, p.x - 10, p.y - 7, 20, 14, 4); ctx.fill();
        ctx.fillStyle = "#E5484D"; ctx.fillRect(p.x - 1.5, p.y - 5, 3, 10); ctx.fillRect(p.x - 5, p.y - 1.5, 10, 3);
      }
      // chorrahalar
      nodes.forEach((n) => {
        const st = G.light[n.code], col = LC[st];
        const glow = st === "full" ? 0.5 + 0.5 * Math.sin(G.pulse * 6) : st === "idle" ? 0 : 0.6;
        if (glow) { ctx.fillStyle = col + "33"; ctx.beginPath(); ctx.arc(n.x, n.y, 44 + glow * 6, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = st === "full" ? "#3A2410" : "#0F0F0F"; rr(ctx, n.x - 30, n.y - 30, 60, 60, 16); ctx.fill();
        ctx.strokeStyle = col; ctx.lineWidth = 5; rr(ctx, n.x - 30, n.y - 30, 60, 60, 16); ctx.stroke();
        ctx.fillStyle = "#fff"; ctx.font = "700 18px Onest, Segoe UI, sans-serif"; ctx.textAlign = "center"; ctx.fillText(n.code, n.x, n.y + 6);
      });
    }
    sizers.push(() => sizeSq(cv));
    W.suhbat = { frame(dt) { update(Math.min(0.1, dt)); draw(); } };
  }

  /* ================= 6: tez yordam poygasi ================= */
  {
    const POS = [22, 44, 66, 88], OFF = [3, 0, 4, 0], SPEED = 10, FIN = 96;
    const tracks = { fix: $("#r-fix"), ai: $("#r-ai") };
    const R = { run: false, t: 0, fix: { p: 4, done: null }, ai: { p: 4, done: null } };
    const els = {};
    for (const k of ["fix", "ai"]) {
      els[k] = { lights: [], amb: null };
      POS.forEach((x) => {
        const tl = document.createElement("div"); tl.className = "tl"; tl.style.left = x + "%";
        tl.innerHTML = "<i></i><i></i><i></i>"; tracks[k].appendChild(tl); els[k].lights.push(tl);
      });
      const a = document.createElement("div"); a.className = "amb"; a.textContent = "103"; tracks[k].appendChild(a); els[k].amb = a;
    }
    const fixLight = (k, t) => { const m = (((t + OFF[k]) % 8) + 8) % 8; return m < 3.5 ? "G" : m < 4.5 ? "Y" : "R"; };
    const aiLight = (k, p) => (p >= POS[k] - 20 && p < POS[k] + 3 ? "G" : "R");
    function paint() {
      for (const k of ["fix", "ai"]) {
        els[k].amb.style.left = R[k].p + "%";
        els[k].lights.forEach((tl, i) => {
          const li = k === "fix" ? fixLight(i, R.t) : aiLight(i, R.ai.p);
          const [r, y, g] = tl.children;
          r.style.background = li === "R" ? "#FF4D4F" : "#333"; y.style.background = li === "Y" ? "#F4B740" : "#333"; g.style.background = li === "G" ? "#3DD68C" : "#333";
        });
      }
      $("#r-ft").textContent = fmt1(R.fix.done ?? (R.run ? R.t : 0)) + " s";
      $("#r-at").textContent = fmt1(R.ai.done ?? (R.run ? R.t : 0)) + " s";
    }
    $("#r-go").addEventListener("click", () => {
      R.run = true; R.t = 0; R.fix = { p: 4, done: null }; R.ai = { p: 4, done: null };
      $("#r-go").disabled = true;
    });
    paint();
    W.inson = {
      frame(dt) {
        if (R.run) {
          dt = Math.min(0.05, dt); R.t += dt;
          if (R.ai.done === null) { R.ai.p += SPEED * dt; if (R.ai.p >= FIN) { R.ai.p = FIN; R.ai.done = R.t; } }
          if (R.fix.done === null) {
            const k = POS.findIndex((x) => x > R.fix.p);
            const stopAt = k >= 0 ? POS[k] - 2.5 : Infinity;
            let np = R.fix.p + SPEED * dt;
            // to'xtash chizig'idan o'tmagan bo'lsa va chiroq yashil bo'lmasa — to'xtaydi
            if (k >= 0 && fixLight(k, R.t) !== "G" && R.fix.p <= stopAt + 0.001 && np >= stopAt) np = stopAt;
            R.fix.p = np;
            if (R.fix.p >= FIN) { R.fix.p = FIN; R.fix.done = R.t; }
          }
          if (R.fix.done !== null && R.ai.done !== null) {
            R.run = false; $("#r-go").disabled = false;
            const pct = Math.round((1 - R.ai.done / R.fix.done) * 100);
            $("#r-res").innerHTML = `Bu poygada AI <span style="background:var(--lime);padding:2px 8px;border-radius:8px">${pct}% tezroq</span>. Simulyatsiyada o'lchangan: oddiy svetofor bilan 63 s, AI bilan 36 s — 43% tezroq.`;
          }
        }
        paint();
      },
    };
  }

  /* ================= 7: natija ================= */
  {
    const DATA = [
      ["Ertalab", "Ertalabki cho'qqi · 08:00", 88.6, 51.3, "Ishga ketish payti. Har bir mashina chorrahalarda o'rtacha 88,6 s yo'qotardi — AI bilan 51,3 s."],
      ["Tushlik", "Tushlik · 13:00", 56.8, 29.6, "O'rtacha oqim: AI bo'sh yo'nalishga yashil bermaydi, kutish deyarli ikki baravar kamayadi."],
      ["Yomg'ir", "Yomg'irli ertalab", 119.4, 93.0, "Mashinalar sekin yuradi, oraliqlar uzunroq — AI baribir yutadi."],
      ["Kechki tirbandlik", "Kechki tirbandlik · 18:00", 146.2, 118.3, "Eng og'ir holat: yo'llar to'la, lekin AI kutishni baribir kamaytiradi."],
      ["Tez yordam", "Tez yordam · 8 ta sinov", 63, 36, "Yashil koridor: tez yordam manzilga ancha tez yetadi — hayot uchun muhim soniyalar."],
    ];
    const seg = $("#n-seg");
    const set = (i) => {
      const [, cap, f, a, desc] = DATA[i];
      $$("button", seg).forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
      $("#n-cap").textContent = cap; $("#n-desc").textContent = desc;
      $("#n-pct").textContent = `−${Math.round((1 - a / f) * 100)}%`;
      $("#n-bf").style.width = (f / 150) * 100 + "%"; $("#n-ba").style.width = (a / 150) * 100 + "%";
      $("#n-vf").textContent = fmt1(f) + " s"; $("#n-va").textContent = fmt1(a) + " s";
    };
    DATA.forEach((d, i) => { const b = document.createElement("button"); b.textContent = d[0]; b.addEventListener("click", () => set(i)); seg.appendChild(b); });
    set(0);
  }

  /* ================= 8: mahsulot ================= */
  {
    const IMGS = ["%%IMG_monitoring%%", "%%IMG_simulyatsiya%%", "%%IMG_tahlil%%"];
    const D = [
      ["Monitoring", "Urganchning 9 ta haqiqiy chorrahasi xaritada. Chorrahani bossangiz — AI nega shu qarorni qilgani o'zbek tilida chiqadi.", ["9 ta chorraha", "Nega yashil?", "jonli"], "Saytning Monitoring sahifasi: Urganch xaritasi va KPI kartochkalari"],
      ["Simulyatsiya", "Stsenariylar: tirbandlik, maktab tugadi, avariya, yomg'ir va qor. 101–104 maxsus xizmatlar. Zal QR orqali o'z mashinasini chiqaradi.", ["QR o'yin", "hayot taymeri", "1 kun = 2 daqiqa"], "Saytning Simulyatsiya sahifasi: chorrahalar animatsiyasi va QR kod"],
      ["Tahlil", "Har kuni AI hisobot tuzadi va ertangi oqimni bashorat qiladi — svetoforlar oldindan sozlanadi.", ["91,5% aniqlik", "kunlik va oylik", "prognoz"], "Saytning Tahlil sahifasi: AI xulosasi, grafik va reyting"],
    ];
    const img = $("#p-img"), PATHS = ["/", "/simulyatsiya", "/tahlil"];
    const set = (i) => {
      $$("#p-seg button").forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
      img.src = IMGS[i]; img.alt = D[i][3];
      $("#p-open").href = "http://localhost:8000" + PATHS[i];
      $("#p-open").textContent = `${D[i][0]} sahifasini saytda ochish ↗`;
      $("#p-h").textContent = D[i][0]; $("#p-p").textContent = D[i][1];
      $("#p-k").innerHTML = D[i][2].map((t, k) => `<span class="pill ${k === 0 ? "lime" : ""}">${t}</span>`).join("");
    };
    $$("#p-seg button").forEach((b, i) => b.addEventListener("click", () => set(i)));
    set(0);
  }

  /* ================= 9: biznes ================= */
  {
    const r = $("#b-range");
    const money = (v) => { const a = Math.abs(v), s = v < 0 ? "−" : ""; return a >= 1000 ? `${s}${(a / 1000).toFixed(1).replace(".", ",")} mlrd` : `${s}${Math.round(a)} mln`; };
    const upd = () => {
      const n = +r.value, team = n <= 50 ? 4 : n <= 150 ? 8 : 12, cost = team * 105, rev = n * 18, prof = rev - cost;
      $("#b-n").textContent = n;
      $("#b-rev").textContent = money(rev); $("#b-cost").textContent = money(cost);
      $("#b-team").textContent = `${team} kishilik jamoa, server`;
      const p = $("#b-prof"); p.textContent = (prof > 0 ? "+" : "") + money(prof); p.style.color = prof >= 0 ? "#D4F25A" : "#FF8A8A";
      $("#b-pnote").textContent = prof < 0 ? "pilot bosqichi — grant yoki investitsiya qoplaydi" : prof < 60 ? "xarajat qoplandi" : "loyiha o'zini oqladi";
      $("#b-city").textContent = money(n * 60);
    };
    r.addEventListener("input", upd); upd();
    r.addEventListener("pointerup", () => r.blur()); // sichqoncha bilan surilgandan keyin strelkalar yana sahifani almashtirsin
  }

  /* ================= ishga tushirish ================= */
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    for (const id in W) if (flow || slides[cur].id === id) W[id].frame(dt);
    requestAnimationFrame(loop);
  }
  const start = slides.findIndex((s) => "#" + s.id === location.hash);
  fit(); go(start >= 0 ? start : 0);
  slides[cur].classList.remove("enter");
  requestAnimationFrame(loop);
})();
