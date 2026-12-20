import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
  p.setDefaultTimeout(9000);
  const home = "http://localhost:3000";
  await p.goto(home + "/dashboard");
  await p.waitForSelector("#phone");
  assert.equal((await p.request.get(home + "/api/me")).status(), 401);
  assert.equal((await p.request.get(home + "/api/protected")).status(), 401);
  await p.evaluate(() => document.fonts.ready);
  if (process.env.PREVIEW)
    await p.screenshot({ path: "../../work/screen.png" });
  await p.click("#action");
  await p.getByText("Verify phone", { exact: true }).waitFor();
  await p.getByText("Cancel").click();
  await p.setViewportSize({ width: 375, height: 740 });
  await p.waitForSelector("select");
  if (process.env.PREVIEW)
    await p.screenshot({ path: "../../work/mobile.png" });
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.fill("#phone", "12");
  await p.click("#action");
  await p.getByRole("alert").waitFor();
  for (const code of ["44", "50"]) {
    await p.selectOption("select", code);
    await p.click("#action");
    await p.getByRole("alert").waitFor();
    console.log(await p.getByRole("alert").innerText());
  }
} finally {
  await b.close();
}
