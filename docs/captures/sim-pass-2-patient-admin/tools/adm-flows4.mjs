// Refund approval rules per role (scratch DB). Finance: open Approve on the 170,000 package refund, try above the 50,000 limit. Others: which buttons exist.
import { chromium, BASE, OUT, login } from "./adm-lib.mjs";
const REFUND_PKG = "0c709173-bb38-44ff-b02f-aa25da9c2106";
const browser = await chromium.launch();
const run = async (role, fn) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await login(browser, role, ctx);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/queues/refunds/${REFUND_PKG}`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 9000 }).catch(() => {});
  await fn(page);
  await ctx.close();
};
const buttons = (page) => page.evaluate(() => [...document.querySelectorAll("main button")].map((b) => b.textContent.trim()).filter(Boolean));
for (const role of ["support", "operations"]) {
  await run(role, async (page) => console.log(role, "buttons:", (await buttons(page)).join(" | "), "|", (await page.evaluate(() => document.querySelector("main").innerText)).replace(/\s+/g, " ").slice(120, 330)));
  await new Promise((r) => setTimeout(r, 31000));
}
await run("finance", async (page) => {
  console.log("finance buttons:", (await buttons(page)).join(" | "));
  await page.getByRole("button", { name: /^Approve/ }).first().click();
  const d = page.getByRole("dialog");
  await d.waitFor();
  console.log("dialog:", (await d.innerText()).replace(/\s+/g, " ").slice(0, 500));
  await page.screenshot({ path: `${OUT}/flow4-finance-approve-dialog.png` });
  const amount = d.getByLabel(/Amount/);
  if (await amount.count()) {
    await amount.fill("60000");
    await page.waitForTimeout(500);
    console.log("60000 ->", (await d.innerText()).replace(/\s+/g, " ").slice(-300), "| confirm enabled:", await d.getByRole("button", { name: /Approve/ }).last().isEnabled());
    await page.screenshot({ path: `${OUT}/flow4-finance-over-limit.png` });
  }
});
await browser.close();
