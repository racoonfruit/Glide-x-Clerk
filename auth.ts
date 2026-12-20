import type { ClerkClient } from "@clerk/backend";
import type { RequestHandler } from "express";
import { primary } from "./identity.ts";
import { matchesEnrollment } from "./enrollment.ts";

type AttemptState = {
  state: string;
  phone: string;
  until: number;
  owner?: unknown;
};
type Verification = {
  verified?: boolean;
  phone_number?: string;
  sim_swap?: { risk_level?: string };
};
export function acceptVerification(a: AttemptState, r: Verification) {
  a.state = "spent";
  if (
    r.verified !== true ||
    r.sim_swap?.risk_level === "RISK_LEVEL_HIGH" ||
    (r.phone_number && r.phone_number !== a.phone) ||
    a.until < Date.now()
  )
    return false;
  a.state = "verified";
  return true;
}

// Claim the attempt synchronously before any account or ticket API call.
export function claimPrimary(a: AttemptState) {
  if (a.owner || a.state !== "verified") return false;
  a.state = "spent";
  return true;
}

export type Grant = {
  userId: string;
  phone: string;
  mfa?: boolean;
  until: number;
};
export function authMiddleware(
  clerk: ClerkClient,
  grants: Map<string, Grant>,
  origin: string,
) {
  const authenticate: RequestHandler = async (req, res, next) => {
    const headers = new Headers();
    if (req.get("Authorization"))
      headers.set("Authorization", req.get("Authorization")!);
    const auth = await clerk.authenticateRequest(
      new Request(origin + req.path, { headers }),
      { authorizedParties: [origin] },
    );
    if (!auth.isAuthenticated) return res.sendStatus(401);
    const { userId, sessionId } = auth.toAuth();
    if (!sessionId || !userId) return res.sendStatus(401);
    const session = await clerk.sessions.getSession(sessionId);
    if (session.status !== "active" || session.userId !== userId)
      return res.sendStatus(401);
    res.locals.created = session.createdAt;
    res.locals.clientId = session.clientId;
    req.identity = { userId, sessionId };
    return next();
  };

  const requireGrant: RequestHandler = async (req, res, next) => {
    const { sessionId, userId } = req.identity;
    const g = grants.get(sessionId);
    if (
      !g ||
      g.until < Date.now() ||
      g.userId !== userId ||
      !(g.mfa ? matchesEnrollment : primary)(
        await clerk.users.getUser(userId),
        g.phone,
      )
    )
      return res.sendStatus(403);
    res.locals.mfa = g.mfa;
    res.locals.phone = "+1 ••• ••• " + g.phone.slice(-4);
    return next();
  };
  return { authenticate, requireGrant };
}
