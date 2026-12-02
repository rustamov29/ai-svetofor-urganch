// Saytning barcha sahifalarini Playwright bilan ochib, skrinshot va xatolar ro'yxatini chiqaradi.
//   node scripts/ui-check.mjs [BASE_URL] [OUT_DIR]
// O'rnatilgan Google Chrome ishlatiladi (alohida brauzer yuklab olinmaydi).
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const BASE = process.argv[2] || "http://localhost:8000";
const OUT = process.argv[3] || "ui-shots";
const PIN = process.env.ADMIN_PIN || "2026";
mkdirSync(OUT, { recursive: true });

const PAGES = [
  ["monitoring", "/"],
  ["simulyatsiya", "/simulyatsiya"],
  ["tahlil", "/tahlil"],
  ["boshqaruv", "/boshqaruv"],
  ["join", "/join"],
];
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };

const browser = await chromium.launch({ channel: "chrome" });
const report = [];
for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: vpName === "phone", hasTouch: vpName === "phone" });
  for (const [name, path] of PAGES) {
    const page = await ctx.newPage();
    const errors = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(BASE + path, { waitUntil: "networkidle" }).catch((e) => errors.push(String(e)));
    if (name === "boshqaruv") {
      const pin = page.locator('input[type="password"]').first();
      if (await pin.count()) {
        await pin.fill(PIN);
        await pin.press("Enter");
      }
    }
    await page.waitForTimeout(2500);
    const info = await page.evaluate(() => {
      const doc = document.documentElement;
      const wide = [...document.querySelectorAll("body *")]
        .filter((el) => el.getBoundingClientRect().right > doc.clientWidth + 1 && getComputedStyle(el).position !== "fixed")
        .slice(0, 5)
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`);
      const tiny = [...document.querySelectorAll("button, a, input, select")]
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.height < 32 || r.width < 32); })
        .length;
      return { hScroll: doc.scrollWidth > doc.clientWidth, wide, tinyTargets: tiny, height: doc.scrollHeight };
    });
    const file = join(OUT, `${vpName}-${name}.png`);
    await page.screenshot({ path: file, fullPage: true });
    report.push({ page: `${vpName}/${name}`, ...info, errors: errors.slice(0, 3) });
    await page.close();
  }
  await ctx.close();
}
await browser.close();
for (const r of report) {
  console.log(`${r.page.padEnd(22)} gorizontal_scroll=${r.hScroll} kichik_tugma=${r.tinyTargets} balandlik=${r.height}` +
    (r.wide.length ? ` keng=[${r.wide.join("; ")}]` : "") + (r.errors.length ? ` XATO=[${r.errors.join(" | ")}]` : ""));
}
