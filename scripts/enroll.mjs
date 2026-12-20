import { chromium } from "playwright-core";
import { createClerkClient } from "@clerk/backend";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const secretKey = process.env.CLERK_SECRET_KEY;
assert(secretKey?.startsWith("sk_test_"));
const clerk = createClerkClient({ secretKey });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
page.setDefaultTimeout(12000);
const email = "enroll-" + randomUUID() + "+clerk_test@example.com",
  password = randomUUID() + "aA8!";
let user;
page.on("response", async (r) => {
  const path = new URL(r.url()).pathname;
  if (path.startsWith("/api/"))
    console.log(
      path,
      r.status(),
      (await r.json().catch(() => ({}))).code ?? "",
    );
});
try {
  user = await clerk.users.createUser({
    emailAddress: [email],
    password,
    privateMetadata: { fixture: true },
  });
  await signIn(page);
  await page.waitForSelector("#phone");
  const denied = await page.evaluate(async () => {
    const token = await window.Clerk.session.getToken();
    const headers = { Authorization: "Bearer " + token };
    return Promise.all(
      ["/api/protected", "/api/enroll/finish"].map(
        async (path) =>
          (
            await fetch(path, {
              headers,
              method: path.endsWith("finish") ? "POST" : "GET",
            })
          ).status,
      ),
    );
  });
  assert.deepEqual(denied, [403, 403]);
  await page.click("#action");
  await page.getByText("Verify phone", { exact: true }).click();
  await page.waitForSelector("#status");
  await page.getByText("Test protected API access").click();
  await page.getByText("Access granted").waitFor();
  const saved = await clerk.users.getUser(user.id);
  assert(
    saved.privateMetadata.fixture &&
      saved.privateMetadata.glide?.authPolicy === "CLERK_PLUS_GLIDE" &&
      saved.emailAddresses[0].emailAddress === email &&
      !saved.phoneNumbers.length,
  );
  await page.reload();
  await page.waitForSelector("#status");
  const second = await browser.newPage();
  second.setDefaultTimeout(18000);
  await signIn(second);
  await second.waitForSelector("#challenge");
  assert.equal(await second.locator("#phone,select").count(), 0);
  async function statuses() {
    return second.evaluate(async () => {
      const headers = {
        Authorization: "Bearer " + (await window.Clerk.session.getToken()),
      };
      return Promise.all(
        ["me", "protected", "mfa-only", "mfa/finish"].map(
          async (endpoint) =>
            (
              await fetch("/api/" + endpoint, {
                headers,
                method: endpoint.endsWith("finish") ? "POST" : "GET",
              })
            ).status,
        ),
      );
    });
  }
  assert.deepEqual(await statuses(), [403, 403, 403, 403]);
  await second.click("#action");
  await second.getByText("Cancel", { exact: true }).click();
  assert.deepEqual(await statuses(), [403, 403, 403, 403]);
  await second.click("#action");
  await second.getByText("Verify phone", { exact: true }).click();
  await second.waitForSelector("#status");
  assert.deepEqual(await statuses(), [200, 200, 200, 403]);
  assert.deepEqual(
    (await clerk.users.getUser(user.id)).privateMetadata,
    saved.privateMetadata,
  );
  await second.getByText("Sign out", { exact: true }).click();
  await second.waitForURL("http://localhost:3000/");
  console.log(
    "Independent challenge, cancellation, access and replay checks passed",
  );
  await page.getByText("Sign out", { exact: true }).click();
  await page.waitForURL("http://localhost:3000/");
  console.log(
    "Enrollment, protected data, profile preservation, reload and logout passed",
  );
} catch (e) {
  console.log(
    e.name,
    e.errors?.[0]?.code,
    (await page.locator("body").innerText())
      .replace(/\S+@\S+/g, "[email]")
      .slice(0, 320),
  );
  process.exitCode = 1;
} finally {
  await browser.close();
  if (user) await clerk.users.deleteUser(user.id);
}

async function signIn(page) {
  await page.goto("http://localhost:3000");
  await page.getByText("Sign in with email").click();
  await page.locator("input[name=identifier]").fill(email);
  await page.locator("input[name=password]").fill(password);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.waitForTimeout(2800);
  if (await page.locator('input[autocomplete="one-time-code"]').count())
    await page
      .locator('input[autocomplete="one-time-code"]')
      .first()
      .fill("424242");
}
