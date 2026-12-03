// Interactive admin flows, part 2 (Super Admin, 1440): raise-a-refund by booking code (four refusals, then one success),
// catalogue edit message, pay-weights SAVE (scratch database). Screenshots: ../admin/flow2-*.png.
import { chromium, BASE, OUT, login } from "./adm-lib.mjs";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await login(browser, "super_admin", ctx);
const page = await ctx.newPage();
const shot = (n) => page.screenshot({ path: `${OUT}/flow2-${n}.png` });
const dlg = async () => (await page.evaluate(() => (document.querySelector("[role=dialog]") ?? document.body).innerText)).replace(/\s+/g, " ");
const go = async (p) => { await page.goto(BASE + p, { waitUntil: "domcontentloaded" }); await page.waitForLoadState("networkidle", { timeout: 9000 }).catch(() => {}); };

await go("/queues/refunds");
const raise = async (name, code, amount) => {
  await page.getByRole("button", { name: "Raise a refund" }).first().click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Booking").fill(code);
  await d.getByLabel(/Amount/).fill(amount);
  await d.getByRole("button", { name: "Raise refund" }).click();
  await page.waitForTimeout(1500);
  const t = await dlg();
  console.log(name, "->", t.slice(t.indexOf("Note (optional)") > 0 ? 0 : 0).slice(0, 700));
  await shot(name);
  return d;
};
await raise("unknown-code", "ZZZZZZZZ", "100");
await page.keyboard.press("Escape");
await raise("unpaid", "ZWI83NQF", "100");
await page.keyboard.press("Escape");
await raise("already-open", "ZBF7NH4K", "100");
await page.keyboard.press("Escape");
await raise("too-much", "60LAA5H4", "99999999");
await page.keyboard.press("Escape");
await raise("ok", "60LAA5H4", "500");
await page.waitForTimeout(1000);
console.log("after raise list ->", (await page.evaluate(() => document.querySelector("main").innerText)).replace(/\s+/g, " ").slice(0, 500));
await shot("after-raise");

// catalogue: edit dialog with a bad price
await go("/packages/catalogue");
await page.locator("main button", { hasText: "Edit" }).first().click();
const d = page.getByRole("dialog");
await d.getByLabel(/Price each month/).fill("1");
await page.waitForTimeout(500);
console.log("catalogue price 1 ->", (await dlg()).slice(0, 600));
await shot("catalogue-bad-price");
await page.keyboard.press("Escape");

// pay weights SAVE
await go("/packages/pay-weights");
await page.fill("#w-carer", "1.2");
await page.waitForTimeout(1500);
await page.getByRole("button", { name: "Review and save" }).click();
await page.waitForTimeout(800);
console.log("pw review ->", (await dlg()).slice(0, 600));
await shot("pw-review-dialog");
await browser.close();
