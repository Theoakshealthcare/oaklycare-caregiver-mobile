import { chromium, login } from "./adm-lib.mjs";

const roles = process.argv.slice(2);
const browser = await chromium.launch();
for (const role of roles) {
  try {
    console.log(role, "->", await login(browser, role));
  } catch (e) {
    console.log(role, "FAILED", String(e.message).split("\n")[0]);
  }
  await new Promise((r) => setTimeout(r, 1500));
}
await browser.close();
