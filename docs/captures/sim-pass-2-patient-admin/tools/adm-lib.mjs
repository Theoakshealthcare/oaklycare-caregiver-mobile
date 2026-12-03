// Shared helpers for the admin pass 2 walk (2026-12-03). Credentials are read from a private file (ADM_CREDS) and typed into the page
// by this code; nothing secret is printed or written to a screenshot name. Placeholder data only.
import { createRequire } from "node:module";
import { createHmac } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";

const require = createRequire("/Users/adebayovictor/Documents/dev/oakly/wt-sim2-patient-admin/apps/admin/package.json");
import { homedir } from "node:os";
const pw = require("@playwright/test");
const EXE = `${homedir()}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
export const chromium = { launch: (o = {}) => pw.chromium.launch({ executablePath: EXE, ...o }) };

export const BASE = process.env.ADM_BASE ?? "http://127.0.0.1:3772";
export const SCRATCH = "/private/tmp/claude-501/s/650768409998/scratchpad/sim2";
export const OUT = "/Users/adebayovictor/Documents/dev/oakly/wt-sim2-patient-admin/docs/captures/sim-pass-2-patient-admin/admin";
export const creds = () => JSON.parse(readFileSync(`${SCRATCH}/admin-creds.json`, "utf8"));
export const statePath = (role) => `${SCRATCH}/state-${role}.json`;
export const hasState = (role) => existsSync(statePath(role));

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32(s) {
  let bits = "";
  for (const c of s.replace(/=+$/, "").toUpperCase()) bits += B32.indexOf(c).toString(2).padStart(5, "0");
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
export function totp(secret, at = Date.now()) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac("sha1", base32(secret)).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, "0");
}

/** Sign in as `role` (password then the 6-digit code) and save the browser state. Returns the landing path. */
export async function login(browser, role, existingCtx = null, viewport = { width: 1440, height: 900 }) {
  const c = creds()[role];
  const ctx = existingCtx ?? (await browser.newContext({ viewport }));
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.fill("#email", c.email);
  await page.fill("#password", c.password);
  await page.click('button[type="submit"]');
  await page.waitForSelector("#code", { timeout: 15000 });
  await page.fill("#code", totp(c.totp));
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  const landing = new URL(page.url()).pathname;
  if (existingCtx) { await page.close(); return landing; }
  await ctx.storageState({ path: statePath(role) });
  await ctx.close();
  return landing;
}
