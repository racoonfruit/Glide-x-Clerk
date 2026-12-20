import { chromium, devices } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const [code, mobile] of [
    ["00", false],
    ["00", true],
    ["10", false],
    ["20", false],
  ]) {
    const page = await browser.newPage(mobile ? devices["Pixel 7"] : {});
    page.setDefaultTimeout(25000);
    let tickets = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/ticket")) tickets++;
    });
    await page.goto("http://localhost:3000");
    await page.selectOption("select", code);
    const prepared = page.waitForResponse((r) => r.url().endsWith("/prepare"));
    await page.click("#action");
    const r = await prepared;
    if (r.status() === 429) {
      await page.waitForTimeout(
        (Number(r.headers()["retry-after"] || 60) + 1) * 1000,
      );
      await page.click("#action");
    } else assert.equal(r.status(), 200);
    await page.getByText("Verify phone", { exact: true }).click();
    if (code === "00") {
      await page.waitForSelector("#status");
      assert.equal(tickets, 1);
      await page.getByText("Test protected API access").click();
      await page.getByText("Access granted").waitFor();
      // Reuse the app's authenticated request to check the stricter endpoint.
      let deniedStatus;
      await page.route("**/api/protected", async (route) => {
        const response = await route.fetch({
          url: "http://localhost:3000/api/mfa-only",
        });
        deniedStatus = response.status();
        await route.continue();
      });
      const denied = page.waitForResponse((r) =>
        r.url().endsWith("/api/protected"),
      );
      await page.getByText("Access granted").click();
      await denied;
      assert.equal(deniedStatus, 403);
      await page.getByText("Sign out").click();
      await page.waitForSelector("#phone");
    } else {
      await page.getByRole("alert").waitFor();
      assert.equal(tickets, 0);
    }
    console.log(mobile ? "mobile emulation" : "desktop", code, "passed");
    await page.close();
  }
} finally {
  await browser.close();
}
