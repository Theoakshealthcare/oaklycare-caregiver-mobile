// Walk every console route as one role at the given widths. usage: node adm-walk.mjs <role> <w1,w2,..> [shotsDir]
// Records per route: final path, HTTP status, first heading, horizontal overflow, console errors, failed /api calls, side-nav labels.
import { chromium, BASE, OUT, SCRATCH, login } from "./adm-lib.mjs";
import { mkdirSync, writeFileSync } from "node:fs";

const [role, widthsArg, shotsDirArg] = process.argv.slice(2);
const widths = widthsArg.split(",").map(Number);
const shotsDir = shotsDirArg ?? `${SCRATCH}/admin-role-shots`;
mkdirSync(shotsDir, { recursive: true });

const IDS = {
  order_unfilled: "dd200cb2-56c9-42ee-8e0b-5d3fb5581f05",
  order_partly: "cc114d2f-fe5c-40bb-818d-6390d3f140f7",
  order_cancelled: "2b3a1fe1-61a7-43f6-a241-caa0e1dcaf87",
  order_renewal: "11e31c8b-479d-41cb-9b85-604d9f295a73",
  order_pending: "e0c6be09-5f92-4e34-bfba-8e032f92a637",
  refund_pkg: "0c709173-bb38-44ff-b02f-aa25da9c2106",
  refund_booking: "09c1ffc9-2e8e-4d8a-9ecf-548fefef5521",
  booking_series: "66aa7a9f-f792-46e5-b9fc-66cbcb8a3f8d",
  plan: "bf796716-4607-4bc2-a431-848f9aead3ec",
  app: "6e966712-d3e3-4dae-b5a3-5baf3285dbf3",
};
const ROUTES = [
  ["overview", "/"],
  ["apps", "/caregivers/applications"],
  ["app-detail", `/caregivers/applications/${IDS.app}`],
  ["providers", "/caregivers/providers"],
  ["bookings", "/bookings"],
  ["booking-series", `/bookings/${IDS.booking_series}`],
  ["unmatched", "/queues/unmatched"],
  ["care-alerts", "/queues/care-alerts"],
  ["refunds", "/queues/refunds"],
  ["refunds-all", "/queues/refunds?status=all"],
  ["refund-pkg", `/queues/refunds/${IDS.refund_pkg}`],
  ["refund-booking", `/queues/refunds/${IDS.refund_booking}`],
  ["pkg-orders", "/packages/orders"],
  ["pkg-order-unfilled", `/packages/orders/${IDS.order_unfilled}`],
  ["pkg-order-partly", `/packages/orders/${IDS.order_partly}`],
  ["pkg-order-cancelled", `/packages/orders/${IDS.order_cancelled}`],
  ["pkg-order-renewal", `/packages/orders/${IDS.order_renewal}`],
  ["pkg-order-pending", `/packages/orders/${IDS.order_pending}`],
  ["pkg-staffing", "/packages/staffing"],
  ["pkg-catalogue", "/packages/catalogue"],
  ["pkg-pay-weights", "/packages/pay-weights"],
  ["prices", "/money/prices"],
  ["earnings", "/money/earnings"],
  ["payouts", "/money/payouts"],
  ["payouts-all", "/money/payouts/all"],
  ["payouts-attention", "/money/payouts/attention"],
  ["bank-reviews", "/money/payouts/bank-reviews"],
  ["care-plans", "/clinical/care-plans"],
  ["care-plan-detail", `/clinical/care-plans/${IDS.plan}`],
  ["documentation", "/clinical/documentation"],
  ["admin-users", "/admin/users"],
  ["booking-policy", "/settings/booking-policy"],
  ["not-found", "/no-such-page-xyz"],
];
const only = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;

const browser = await chromium.launch();
const report = [];
for (const width of widths) {
  const ctx = await browser.newContext({ viewport: { width, height: width >= 1000 ? 900 : width >= 800 ? 1000 : 812 } });
  await login(browser, role, ctx);
  const page = await ctx.newPage();
  let errors = [];
  let failed = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 140)));
  page.on("response", (r) => r.url().includes("/api/") && r.status() >= 400 && failed.push(`${r.status()} ${new URL(r.url()).pathname}`));
  for (const [name, path] of ROUTES) {
    if (only && !only.has(name)) continue;
    errors = [];
    failed = [];
    let status = 0;
    try {
      const resp = await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 20000 });
      status = resp ? resp.status() : 0;
      await page.waitForLoadState("networkidle", { timeout: 9000 }).catch(() => {});
      await page.waitForTimeout(500);
    } catch (e) {
      status = -1;
    }
    const info = await page.evaluate(() => ({
      path: location.pathname + location.search,
      h1: (document.querySelector("h1")?.textContent ?? "").trim().slice(0, 80),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      nav: [...document.querySelectorAll("nav a")].map((a) => a.textContent.trim()).filter(Boolean).slice(0, 40),
      body: ((document.querySelector("main") ?? document.body).innerText ?? "").replace(/\s+/g, " ").slice(0, 200),
    }));
    const file = `${shotsDir}/${role}-${width}_${name}.jpg`;
    await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 50 }).catch(() => {});
    report.push({ role, width, name, status, ...info, errors: [...new Set(errors)].slice(0, 3), failed: [...new Set(failed)].slice(0, 4) });
    process.stdout.write(`${role} ${width} ${name} ${status} ${info.path === path ? "" : "->" + info.path} ov=${info.overflow} h1="${info.h1}" err=${errors.length} fail=${[...new Set(failed)].join(",")}\n`);
  }
  await ctx.close();
}
await browser.close();
writeFileSync(`${SCRATCH}/admin-report-${role}-${widths.join("_")}.json`, JSON.stringify(report, null, 1));
