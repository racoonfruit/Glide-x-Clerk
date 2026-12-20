import express from "express";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { createClerkClient } from "@clerk/backend";
import {
  MagicalAuthClient,
  DesktopWaitError,
} from "@glideidentity/glide-be-node-magical-auth";
const { getCompletionPageHtml } = createRequire(import.meta.url)(
  "@glideidentity/glide-fe-sdk-web",
);
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import {
  acceptVerification,
  claimPrimary,
  authMiddleware,
  type Grant,
} from "./auth.ts";
import { provision } from "./identity.ts";
import type { RequestHandler, ErrorRequestHandler } from "express";
import type { PrepareResponse } from "@glideidentity/glide-be-node-magical-auth";
import {
  enrolledPhone,
  enroll,
  enrollmentState,
  matchesEnrollment,
} from "./enrollment.ts";
type Intent = Identity & { until: number; challengePhone?: string };
const intents = new Map<string, Intent>();
type Attempt = {
  owner?: Intent;
  phone: string;
  session: PrepareResponse["session"];
  opts: { correlationId: string };
  desktop: boolean;
  child?: PrepareResponse["session"];
  childStarted?: boolean;
  state: string;
  until: number;
  user?: string;
  issuedAt?: number;
};
type Identity = { userId: string; sessionId: string };
declare global {
  namespace Express {
    interface Request {
      attempt: Attempt;
      identity: Identity;
    }
  }
}

const origin = "http://localhost:3000";
const {
  CLERK_SECRET_KEY: secretKey,
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: publishableKey,
  GLIDE_CLIENT_ID: clientId,
  GLIDE_CLIENT_SECRET: clientSecret,
  GLIDE_BASE_URL: baseUrl,
} = process.env;
if (!publishableKey || !secretKey || !clientId || !clientSecret)
  throw Error("Missing development settings");
const host = Buffer.from(publishableKey.slice(8), "base64")
  .toString()
  .slice(0, -1);
if (
  !secretKey.startsWith("sk_test_") ||
  !publishableKey.startsWith("pk_test_") ||
  !/^[a-z0-9-]+\.clerk\.accounts\.dev$/.test(host) ||
  baseUrl !== "https://api-sandbox.glideidentity.app"
)
  throw Error("Development instances only");
const clerk = createClerkClient({ secretKey, publishableKey });
const glide = new MagicalAuthClient({
  clientId,
  clientSecret,
  baseUrl,
  timeout: 60000,
});
const app = express(),
  attempts = new Map<string, Attempt>(),
  grants = new Map<string, Grant>();
const root = "/api/magical-auth/";
const cookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 300000,
};
setInterval(() => {
  for (const map of [attempts, grants, intents])
    for (const [k, a] of map) if (a.until < Date.now()) map.delete(k);
}, 60000).unref();
app.use((req, res, next) => {
  res.set({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
  });
  if (
    req.get("host") !== "localhost:3000" ||
    (req.method === "POST" && req.get("origin") !== origin)
  )
    return res.sendStatus(403);
  next();
});
app.use(
  express.static("dist"),
  express.json({ limit: "64kb" }),
  cookieParser(),
);
app.get(
  ["/dashboard", "/email", "/email/signup", "/email/checkpoint"],
  (_, res) => res.sendFile("index.html", { root: "dist" }),
);
app.get("/glide/complete", (_, res) =>
  res.send(getCompletionPageHtml(root + "complete")),
);
app.get("/config", (_, res) => res.json({ host, publishableKey }));
app.post(
  [root + "prepare", "/api/enroll/prepare"],
  rateLimit({ windowMs: 60000, limit: 12 }),
  async (req, res) => {
    const parent = req.body.options?.parent_session_id;
    // The sandbox SDK simulates a mobile companion in the same browser.
    // Only the original desktop result may authorize a Clerk ticket.
    if (parent) {
      const a = attempts.get(req.cookies.attempt);
      if (
        !a?.desktop ||
        a.childStarted ||
        a.until < Date.now() ||
        parent !== a.session.session_key ||
        !["ready", "processing"].includes(a.state)
      )
        return res.sendStatus(403);
      a.childStarted = true;
      const child = await glide.prepare(
        {
          options: { parent_session_id: parent },
          client_info: {
            platform: "companion",
            user_agent: req.body.client_info?.user_agent,
          },
        },
        a.opts,
      );
      console.info("companion", child.request_id);
      a.child = child.session;
      delete child.feCode;
      for (const item of [child, child.fallback])
        if (item?.data && "fe_code" in item.data) delete item.data.fe_code;
      return res.json(child);
    }
    const enrollment = req.path === "/api/enroll/prepare";
    const owner = enrollment ? intents.get(req.cookies.enroll) : undefined;
    if (enrollment) {
      intents.delete(req.cookies.enroll);
      res.clearCookie("enroll");
      if (!owner || owner.until < Date.now()) return res.sendStatus(403);
    }
    // Only the server-side enrollment determines a returning challenge target.
    const phone = owner?.challengePhone ?? req.body.phone_number;
    if (
      !(
        enrollment
          ? /^\+121255501(01|10|20|44|50)$/
          : /^\+121255501(00|10|20|44|50)$/
      ).test(phone) ||
      typeof phone !== "string"
    )
      return res.sendStatus(400);
    const opts = { correlationId: randomUUID() };
    const p = await glide.prepare(
      {
        phone_number: phone,
        use_case: "VerifyPhoneNumber",
        client_info: {
          ...req.body.client_info,
          user_agent: req.get("user-agent"),
        },
      },
      opts,
    );
    console.info("prepare", p.request_id);
    const id = randomUUID(),
      session = p.session;
    let code = p.feCode;
    delete p.feCode;
    for (const x of [p, p.fallback])
      if (x?.data && "fe_code" in x.data) {
        code ??= x.data.fe_code;
        delete x.data.fe_code;
      }
    if (code) res.cookie("binding", code, cookie);
    else res.clearCookie("binding");
    attempts.delete(req.cookies.attempt);
    attempts.set(id, {
      owner,
      phone,
      session,
      opts,
      desktop: p.authentication_strategy === "desktop",
      state: "ready",
      until: Date.now() + 300000,
    });
    res.cookie("attempt", id, cookie).json(p);
  },
);
app.use("/api/magical-auth", (req, res, next) => {
  const a = attempts.get(req.cookies.attempt);
  if (!a || a.until < Date.now()) return res.sendStatus(410);
  req.attempt = a;
  next();
});
app.post(root + "cancel", (req, res) => {
  attempts.delete(req.cookies.attempt);
  res.clearCookie("attempt").clearCookie("binding").json({ ok: true });
});
app.post(root + "report-invocation", async (req, res) => {
  const a = req.attempt;
  if (req.body.session_id !== a.session.session_key) return res.sendStatus(403);
  const r = await glide.reportInvocation(a.session.session_key, a.opts);
  console.info("report", r.request_id);
  res.json(r);
});
app.post(root + "complete", async (req, res) => {
  const a = req.attempt;
  if (req.body.session_key !== a.session.session_key || !req.cookies.binding)
    return res.sendStatus(403);
  const r = await glide.complete(
    {
      session_key: a.session.session_key,
      agg_code: req.body.agg_code,
      fe_code: req.cookies.binding,
      user_agent: req.get("user-agent"),
    },
    a.opts,
  );
  console.info("complete", r.request_id);
  res.json(r);
});
app.post(root + "process", async (req, res) => {
  const a = req.attempt;
  if (a.child && req.body.session?.session_key === a.child.session_key) {
    const session = a.child;
    delete a.child;
    const child = await glide.verifyPhoneNumber(
      { session, credential: req.body.credential },
      a.opts,
    );
    console.info("child result", child.request_id);
    return res.json({ verified: child.verified === true });
  }
  if (
    a.state !== "ready" ||
    req.body.session?.session_key !== a.session.session_key
  )
    return res.sendStatus(409);
  a.state = "processing";
  try {
    const r = await glide.verifyPhoneNumber(
      {
        session: a.session,
        credential: req.body.credential,
        fe_code: req.cookies.binding,
      },
      a.opts,
    );
    console.info("verify", r.request_id, r.verified === true);
    if (!acceptVerification(a, r)) return res.json({ verified: false });
    res.json({ verified: true, session_key: a.session.session_key });
  } catch (e) {
    if (e instanceof DesktopWaitError) {
      a.state = "ready";
      return res.status(202).json(e.waitResponse);
    }
    if (e instanceof Error && "code" in e && e.code === "SESSION_NOT_READY")
      a.state = "ready";
    throw e;
  }
});
app.post(root + "ticket", async (req, res) => {
  const a = req.attempt;
  if (!claimPrimary(a)) return res.sendStatus(403);
  a.issuedAt = Date.now();
  const user = await provision(clerk, a.phone);
  const { token } = await clerk.signInTokens.createSignInToken({
    userId: user.id,
    expiresInSeconds: 60,
  });
  a.user = user.id;
  a.until = Date.now() + 60000;
  a.state = "issued";
  res.json({ ticket: token });
});
const { authenticate, requireGrant } = authMiddleware(clerk, grants, origin);
const passwordSession: RequestHandler = async (req, res, next) => {
  const client = await clerk.clients.getClient(res.locals.clientId);
  if (
    (req.path.startsWith("/api/enroll/") &&
      Date.now() - res.locals.created > 300000) ||
    client.lastAuthenticationStrategy !== "password"
  )
    return res.status(403).json({ code: "PASSWORD_REQUIRED" });
  next();
};
app.get("/api/enroll/status", authenticate, async (req, res) => {
  const { userId, sessionId } = req.identity;
  const user = await clerk.users.getUser(userId);
  const state = enrollmentState(user);
  const grant = grants.get(sessionId);
  const active =
    grant?.mfa &&
    grant.userId === userId &&
    grant.until > Date.now() &&
    matchesEnrollment(user, grant.phone);
  res.json({
    state: active ? "active" : state,
    masked:
      state === "enrolled"
        ? "+1 ••• ••• " + enrolledPhone(user).slice(-4)
        : undefined,
  });
});
app.post(
  ["/api/enroll/start", "/api/mfa/start"],
  authenticate,
  passwordSession,
  async (req, res) => {
    const user = await clerk.users.getUser(req.identity.userId);
    const challenge = req.path === "/api/mfa/start";
    if (enrollmentState(user) !== (challenge ? "enrolled" : "new"))
      return res.sendStatus(409);
    const id = randomUUID();
    intents.set(id, {
      ...req.identity,
      challengePhone: challenge ? enrolledPhone(user) : undefined,
      until: Date.now() + 60000,
    });
    res.cookie("enroll", id, { ...cookie, maxAge: 60000 }).json({ ok: true });
  },
);
app.post(
  ["/api/enroll/finish", "/api/mfa/finish"],
  authenticate,
  passwordSession,
  async (req, res) => {
    const a = attempts.get(req.cookies.attempt);
    const { userId, sessionId } = req.identity;
    const challenge = req.path === "/api/mfa/finish";
    if (
      !a?.owner ||
      a.state !== "verified" ||
      a.until <= Date.now() ||
      a.owner.userId !== userId ||
      a.owner.sessionId !== sessionId ||
      challenge !== Boolean(a.owner.challengePhone)
    )
      return res.sendStatus(403);
    attempts.delete(req.cookies.attempt);
    if (challenge) {
      if (enrolledPhone(await clerk.users.getUser(userId)) !== a.phone)
        return res.sendStatus(403);
    } else await enroll(clerk, userId, a.phone);
    grants.set(sessionId, {
      userId,
      phone: a.phone,
      mfa: true,
      until: Date.now() + 1800000,
    });
    res.clearCookie("attempt").clearCookie("binding").json({ ok: true });
  },
);
app.post("/confirm", authenticate, (req, res) => {
  const a = attempts.get(req.cookies.attempt);
  if (
    a?.state !== "issued" ||
    a.until < Date.now() ||
    !a.issuedAt ||
    res.locals.created < a.issuedAt - 5000 ||
    a.user !== req.identity.userId
  )
    return res.sendStatus(403);
  attempts.delete(req.cookies.attempt);

  grants.set(req.identity.sessionId, {
    userId: a.user,
    phone: a.phone,
    until: Date.now() + 1800000,
  });
  res.clearCookie("binding").clearCookie("attempt").json({ ok: true });
});
app.get("/api/me", authenticate, requireGrant, (_, res) =>
  res.json({
    phone: res.locals.phone,
    method: res.locals.mfa ? "Email and password" : "Glide Magic Auth",
    mfa: !!res.locals.mfa,
    provider: "Clerk",
  }),
);
app.get("/api/protected", authenticate, requireGrant, (_, res) =>
  res.json({ ok: true }),
);
app.get("/api/mfa-only", authenticate, requireGrant, (_, res) => {
  if (!res.locals.mfa) return res.sendStatus(403);
  res.json({ ok: true });
});
app.post("/logout", authenticate, async (req, res) => {
  grants.delete(req.identity.sessionId);
  await clerk.sessions.revokeSession(req.identity.sessionId);
  res.json({ ok: true });
});
const errors: ErrorRequestHandler = (err, req, res, next) => {
  const code = err.errors?.[0]?.code ?? err.code ?? "FAILED";
  console.warn(req.path, code, err.requestId);
  res
    .status(err.status >= 400 && err.status < 600 ? err.status : 502)
    .json({ code, message: "Request failed" });
};
app.use(errors);
app.listen(3000, "127.0.0.1", () => console.log(origin));
