// Interactive admin flows as Super Admin at 1440: inline range messages, dialogs, raise-by-code. Screenshots go to ../admin/flow-*.png.
// Nothing is saved except where the step name says "SAVE" (scratch database). usage: node adm-flows.mjs [role]
import { chromium, BASE, OUT, login } from "./adm-lib.mjs";
import { mkdirSync } from "node:fs";
mkdirSync(OUT, { recursive: true });
const role = process.argv[2] ?? "super_admin";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await login(browser, role, ctx);
const page = await ctx.newPage();
const shot = (n) => page.screenshot({ path: `${OUT}/flow-${role}-${n}.png` });
const say = (...a) => console.log(...a);
const visibleText = async () => (await page.evaluate(() => (document.querySelector('[role=dialog]') ?? document.querySelector("main")).innerText)).replace(/\s+/g, " ").slice(0, 400);
const press = async (label) => { const b = page.locator("button", { hasText: label }).first(); const on = await b.isEnabled(); say("  [" + label + "] enabled:", on); if (on) await b.click(); return on; };
const go = async (p) => { await page.goto(BASE + p, { waitUntil: "domcontentloaded" }); await page.waitForLoadState("networkidle", { timeout: 9000 }).catch(() => {}); };

// 1. pay weights: out of range, then in range -> review dialog
await go("/packages/pay-weights");
await page.fill("#w-carer", "0");
await press("Review and save"); 
await page.waitForTimeout(400);
say("pay-weights 0 ->", await visibleText());
await shot("pw-zero");
await page.fill("#w-carer", "100");
await press("Review and save"); 
await page.waitForTimeout(400);
say("pay-weights 100 ->", await visibleText());
await shot("pw-hundred");
await page.fill("#w-carer", "1.2");
await press("Review and save"); 
await page.waitForTimeout(800);
say("pay-weights 1.2 ->", await visibleText());
await shot("pw-review");
await page.keyboard.press("Escape");

// 2. prices: blank base fee, platform fee over 100
await go("/money/prices");
const inputs = page.locator("main input");
const base = inputs.nth(0);
await base.fill("");
await press("Review and save new version"); 
await page.waitForTimeout(400);
say("prices blank base ->", await visibleText());
await shot("prices-blank");
await base.fill("5000");
await inputs.nth(1).fill("150");
await press("Review and save new version"); 
await page.waitForTimeout(400);
say("prices fee 150 ->", await visibleText());
await shot("prices-fee150");

// 3. catalogue: first plan edit dialog, price out of range
await go("/packages/catalogue");
await page.locator("main button", { hasText: "Edit" }).first().click();
await page.waitForTimeout(500);
say("catalogue edit ->", await visibleText());
await shot("cat-edit");
await page.keyboard.press("Escape");

// 4. refunds: raise by booking code
await go("/queues/refunds");
await page.click("text=Raise a refund");
await page.waitForTimeout(500);
say("raise dialog ->", await visibleText());
await shot("raise-open");
await browser.close();
