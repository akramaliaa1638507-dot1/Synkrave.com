// Browser smoke test (CI job "Browser tests (advisory)"). Opens the built web app in a real headless Chromium,
// loads two pages and checks they answer, show text and throw no uncaught script errors.
// `playwright` is installed next to this file by the workflow (npm install --no-save), never into the app.
import { chromium } from "playwright";

const base = (process.env.BASE_URL ?? "http://localhost:3100").replace(/\/+$/, "");
const failures = [];
const browser = await chromium.launch();

async function check(path, mustContain) {
  const page = await browser.newPage();
  const scriptErrors = [];
  page.on("pageerror", (error) => scriptErrors.push(String(error).slice(0, 200)));
  const response = await page.goto(base + path, { waitUntil: "networkidle", timeout: 30_000 });
  const status = response?.status() ?? 0;
  const text = (await page.locator("body").innerText()).trim();
  console.log(`${path}: status ${status}, ${text.length} characters of text, ${scriptErrors.length} script error(s)`);
  if (status >= 400) failures.push(`${path} answered ${status}`);
  if (text.length === 0) failures.push(`${path} shows no text`);
  if (mustContain && !new RegExp(mustContain, "i").test(text)) failures.push(`${path} does not mention "${mustContain}"`);
  for (const error of scriptErrors) failures.push(`${path} script error: ${error}`);
  await page.close();
}

await check("/privacy", "privacy");
await check("/", null);
await browser.close();

if (failures.length > 0) {
  console.log("\nFAILED:\n- " + failures.join("\n- "));
  process.exit(1);
}
console.log("Browser smoke test passed.");
