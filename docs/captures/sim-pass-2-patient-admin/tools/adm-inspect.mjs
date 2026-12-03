// Lists the buttons, inputs and tab names of a few console pages (to plan the interactive walk) and the favicon/title per page.
import { chromium, BASE, login } from "./adm-lib.mjs";
const paths = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await login(browser, "super_admin", ctx);
const page = await ctx.newPage();
for (const p of paths) {
  await page.goto(BASE + p, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 9000 }).catch(() => {});
  const info = await page.evaluate(() => ({
    title: document.title,
    icon: [...document.querySelectorAll("link[rel~=icon]")].map((l) => l.getAttribute("href")),
    buttons: [...document.querySelectorAll("main button")].map((b) => (b.textContent || b.getAttribute("aria-label") || "").trim()).filter(Boolean).slice(0, 25),
    inputs: [...document.querySelectorAll("main input, main select, main textarea")].map((i) => `${i.tagName.toLowerCase()}#${i.id}[${i.getAttribute("aria-label") || ""}]`).slice(0, 25),
    tabs: [...document.querySelectorAll('[role=tab]')].map((t) => t.textContent.trim()),
  }));
  console.log(p, JSON.stringify(info));
}
await browser.close();
