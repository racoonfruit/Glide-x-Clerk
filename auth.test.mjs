import test from "node:test";
import assert from "node:assert/strict";
import { acceptVerification, claimPrimary, authMiddleware } from "./auth.ts";

const phone = "+12125550100";
const attempt = () => ({
  state: "processing",
  phone,
  until: Date.now() + 60000,
});

test("verified Glide result permits a primary ticket", () => {
  const a = attempt();
  assert.equal(
    acceptVerification(a, { verified: true, phone_number: phone }),
    true,
  );
  assert.equal(claimPrimary(a), true);
});
test("failed Glide result cannot authorize a ticket", () => {
  const a = attempt();
  assert.equal(acceptVerification(a, { verified: false }), false);
  assert.equal(claimPrimary(a), false);
});
test("a second request cannot claim the same verification", () => {
  const a = attempt();
  acceptVerification(a, { verified: true });
  assert.equal(claimPrimary(a), true);
  assert.equal(claimPrimary(a), false);
});

// Exercise the actual Express guards with a stand-in for Clerk and no HTTP server.
const sessionId = "session-A",
  userId = "user-A",
  enrolled = "+12125550101";
const grant = () => ({
  userId,
  phone: enrolled,
  mfa: true,
  until: Date.now() + 60000,
});
async function access({ signedIn = true, entry, session = sessionId } = {}) {
  const clerk = {
    authenticateRequest: async () => ({
      isAuthenticated: signedIn,
      toAuth: () => ({ userId, sessionId: session }),
    }),
    sessions: { getSession: async () => ({ status: "active", userId }) },
    users: {
      getUser: async () => ({
        privateMetadata: {
          glide: {
            authPolicy: "CLERK_PLUS_GLIDE",
            phone: enrolled,
            enrolled: true,
          },
        },
      }),
    },
  };
  const grants = new Map(entry ? [[sessionId, entry]] : []);
  const { authenticate, requireGrant } = authMiddleware(
    clerk,
    grants,
    "http://localhost:3000",
  );
  const req = {
    path: "/api/protected",
    get: () => (signedIn ? "Bearer test" : undefined),
  };
  const res = { locals: {}, sendStatus: (code) => code };
  // next() advances to the following guard or the protected handler.
  const next = () => requireGrant(req, res, () => 200);
  return authenticate(req, res, next);
}
test("anonymous request returns 401", async () =>
  assert.equal(await access({ signedIn: false }), 401));
test("Clerk login alone returns 403 for an MFA account", async () =>
  assert.equal(await access(), 403));
test("matching session and current MFA grant allow access", async () =>
  assert.equal(await access({ entry: grant() }), 200));
test("another session for the same user cannot inherit MFA", async () =>
  assert.equal(await access({ session: "session-B", entry: grant() }), 403));
test("expired MFA grant denies access until verification is renewed", async () =>
  assert.equal(
    await access({ entry: { ...grant(), until: Date.now() - 1000 } }),
    403,
  ));
