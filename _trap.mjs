import puppeteer from "puppeteer-core";
import { createHash } from "node:crypto";
const [IP, USER, PASS, OUT] = process.argv.slice(2);
const br = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-gpu", "--ignore-certificate-errors"], ignoreHTTPSErrors: true });
const page = await br.newPage(); await page.setViewport({ width: 1400, height: 1000 });
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto(`https://${IP}/grism-studio/`, { waitUntil: "networkidle0" });
await page.evaluate(async (u, p, h) => { await fetch("/direct_login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ Username: u, Password: p, PasswordHash: h }), credentials: "include" }); }, USER, PASS, createHash("sha256").update(PASS).digest("hex"));
await page.goto(`https://${IP}/grism-studio/`, { waitUntil: "networkidle0" }); await wait(2500);
const click = (sel, re) => page.evaluate((sel, src) => { const b = [...document.querySelectorAll(sel)].find((x) => new RegExp(src).test(x.textContent.trim()) && x.offsetParent && !x.disabled); b?.click(); return !!b; }, sel, re);
await click("button", "^系統"); await wait(500); await click("button", "^設定$"); await wait(2000);
await click("button", "^告警$"); await wait(2500);
console.log("add target:", await click("button", "^新增目標$")); await wait(300);
await page.evaluate(() => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  const inp = [...document.querySelectorAll("input.al-host")][0]; set.call(inp, "192.168.1.56"); inp.dispatchEvent(new Event("input", { bubbles: true }));
});
await wait(300);
console.log("test:", await click("button", "^送出測試 trap$"));
for (let i = 0; i < 20; i++) { await wait(500); const r = await page.evaluate(() => document.querySelector(".trap-results")?.innerText); if (r) { console.log("test result:", r.replace(/\n/g, " | ")); break; } }
const card = await page.$$(".set-forms .sys-card"); if (card[1]) await card[1].screenshot({ path: OUT });
console.log("apply:", await click(".set-actions button", "^套用$"));
for (let i = 0; i < 20; i++) { await wait(500); const t = await page.evaluate(() => document.querySelector(".set-toast")?.innerText); if (t && !/套用中/.test(t)) { console.log("toast:", t); break; } }
await br.close();
