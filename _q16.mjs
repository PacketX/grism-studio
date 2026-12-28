import puppeteer from "puppeteer-core";
import { createHash } from "node:crypto";
const br = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome",
  args: ["--no-sandbox", "--disable-gpu", "--ignore-certificate-errors"], ignoreHTTPSErrors: true });
const page = await br.newPage(); await page.setViewport({ width: 1500, height: 1000 });
const errs = [];
page.on("pageerror", (e) => errs.push("UNCAUGHT: " + e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const hash = createHash("sha256").update("packetx").digest("hex");
await page.goto("https://192.168.1.152/grism-studio/", { waitUntil: "networkidle0" });
await page.evaluate(async (h) => { await fetch("/direct_login", { method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ Username: "packetx", Password: "packetx", PasswordHash: h }), credentials: "include" }); }, hash);
await page.goto("https://192.168.1.152/grism-studio/", { waitUntil: "networkidle0" });
await wait(2500);
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /流量統計|Traffic/.test(b.textContent))?.click());
await wait(3000);
const p = await page.evaluate(() => {
  const svg = document.querySelector(".fp");
  if (!svg) return null;
  const cages = [...svg.querySelectorAll("[class*=fp-cage], .fp-port, g")].length;
  const labels = [...svg.querySelectorAll("text")].map((t) => t.textContent.trim());
  const box = svg.getBoundingClientRect();
  return { w: Math.round(box.width), h: Math.round(box.height), labels: labels.join(" "), cages };
});
console.log(p ? `面板 ${p.w}x${p.h}px` : "沒有畫出面板");
console.log("標籤:", p?.labels);
await page.evaluate(() => document.querySelector(".fp")?.scrollIntoView({ block: "center" }));
await wait(400);
await page.screenshot({ path: "/tmp/claude-0/-data-Grism/0ea6ada7-14b1-4044-b636-23139471d2e1/scratchpad/q16panel.png" });
console.log("errors:", errs.length ? errs : "none");
await br.close();
