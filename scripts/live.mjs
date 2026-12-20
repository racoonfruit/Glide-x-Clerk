import { chromium } from "playwright-core";
import http from "node:http";
import { spawn } from "node:child_process";
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage();
const cdp = await p.context().newCDPSession(p);
p.on("response", (r) =>
  console.log(
    r.status(),
    new URL(r.url()).pathname.replace(/sess_[^/]+/g, "session"),
  ),
);
await p.goto("http://localhost:3000");
let success = false,
  rejected = 0,
  authorized = 0,
  signedOut = false;
p.on("response", (r) => {
  if (r.status() !== 200) return;
  const path = new URL(r.url()).pathname;
  if (path === "/api/me") authorized++;
  if (path === "/logout") signedOut = true;
});
const s = http.createServer(async (req, res) => {
  try {
    if (
      !["prepare", "report-invocation", "process"].some(
        (x) => req.url === "/api/magical-auth/" + x,
      )
    )
      return res.writeHead(400).end();
    let raw = "";
    for await (const b of req) raw += b;
    if (req.url.endsWith("prepare"))
      await cdp.send("Network.setUserAgentOverride", {
        userAgent: JSON.parse(raw).client_info.user_agent,
      });
    const { status, body } = await p.evaluate(
      async ([url, raw]) => {
        const r = await fetch(url, {
          method: "POST",
          body: raw,
          headers: { "content-type": "application/json" },
        });
        return { status: r.status, body: await r.text() };
      },
      [req.url, raw],
    );
    const result = JSON.parse(body);
    if (result.verified === true) {
      try {
        await p.evaluate(async () => {
          await (await import("/session.js")).finish();
        });
        success = true;
      } catch (e) {
        console.log(e.message.split("\n")[0].split("?")[0].slice(0, 120));
      }
    }
    if (result.verified === false || result.verified === true) {
      const denial = await p.evaluate(
        async () =>
          (await fetch("/api/magical-auth/ticket", { method: "POST" })).status,
      );
      if ([410, 403].includes(denial)) rejected++;
    }
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(body);
  } catch (e) {
    console.log(e.name);
    res.writeHead(500).end();
  }
});
s.listen(3011, "127.0.0.1");
const cli = spawn(
  process.env.HOME + "/.local/bin/glide",
  [
    "verify",
    "--app-url",
    "http://localhost:3011",
    "--origin",
    "http://localhost:3000",
    "--json",
  ],
  { stdio: "ignore" },
);
await new Promise((r) =>
  cli.on("exit", (c) => {
    console.log("Glide exit", c);
    if (c !== 0) process.exitCode = 1;
    r();
  }),
);
s.close();
if (success) {
  await p.goto("http://localhost:3000/dashboard");
  await p.waitForSelector("#status");
  await p.getByText("Test protected API access").click();
  await p.getByText("Access granted").waitFor();
  await p.reload();
  await p.waitForSelector("#status");
  console.log("reloaded", await p.locator("#status").innerText());
  await p.waitForTimeout(65000);
  console.log("refreshed", await p.locator("#status").innerText());
  await p.locator("#action").click();
  await p.waitForTimeout(2000);
  await p.waitForSelector("#phone");
  console.log("Signed out");
}
await browser.close();
if (!success || rejected !== 2 || authorized < 3 || !signedOut)
  throw Error("Browser spike failed");
