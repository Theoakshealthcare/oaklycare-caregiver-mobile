// Pay weights SAVE end to end (scratch DB): save carer 1.2, check "Now 1.200" and the new pay, then put it back to 1.000.
import { chromium, BASE, OUT, login } from "./adm-lib.mjs";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await login(browser, "super_admin", ctx);
const page = await ctx.newPage();
const go = async (p) => { await page.goto(BASE + p, { waitUntil: "domcontentloaded" }); await page.waitForLoadState("networkidle", { timeout: 9000 }).catch(() => {}); };
const main = async () => (await page.evaluate(() => document.querySelector("main").innerText)).replace(/\s+/g, " ");
const setWeight = async (v) => {
  await go("/packages/pay-weights");
  await page.fill("#w-carer", v);
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Review and save" }).click();
  const d = page.getByRole("dialog");
  await d.waitFor();
  const buttons = await d.locator("button").allInnerTexts();
  console.log("dialog buttons:", buttons.join(" | "));
  await d.getByLabel("Why are the weights changing?").fill("Simulator pass 2 check (placeholder)");
  await d.getByRole("button", { name: "Save weights" }).click();
  await page.waitForTimeout(1500);
  const t = await main();
  console.log(`after save ${v} ->`, t.slice(t.indexOf("Never edited") >= 0 ? t.indexOf("Never edited") : t.indexOf("Last"), 400).slice(0, 300), "|", /Now (\d\.\d+)/.exec(t)?.[0]);
  await page.screenshot({ path: `${OUT}/flow3-pw-saved-${v}.png` });
};
await setWeight("1.2");
await setWeight("1");
await browser.close();
