# Glide Magic Auth × Clerk

A web sandbox demonstrating two ways to use carrier-based phone verification with Clerk. A new user can sign up with a phone number alone. An existing user can sign in with a password and use their enrolled phone as a second factor.

**The key design decision is who grants access.** Glide verifies the phone. Clerk owns the account and browser session. Express decides whether that session has completed the steps required for the requested resource.

> **Demo boundary** — The app creates real Clerk development accounts and sessions. Glide simulates the carrier. On desktop the QR code may disappear automatically when the simulated companion finishes. This demonstrates the integration and authorization decisions. It does not establish physical SIM possession, user approval on a second device, or live carrier coverage.

[Build process and prompts](BUILD_PROCESS.md) · [FDE playbook and sample pilot](FDE_PLAYBOOK.md)

## Run the demo

Use Node 24+, npm, Chrome, and a POSIX shell. Run from the repository root.

```sh
npm ci
npm test
npm run build
```

The 19 offline tests need no credentials or running server. To run the connected demo, use a dedicated Clerk development instance and Glide sandbox.

1. Enable email/password and phone identifiers in Clerk. Allow phone-only accounts without requiring an email. Check which identifiers and fields are mandatory before testing either path.
2. For a fresh setup, run `glide init` in the project and use the sandbox. Set the completion redirect to `http://localhost:3000/glide/complete`. Keep only the Glide settings for this app in `.env` — `GLIDE_CLIENT_ID`, `GLIDE_CLIENT_SECRET` and `GLIDE_BASE_URL`. The server requires `https://api-sandbox.glideidentity.app`.
3. Put `CLERK_SECRET_KEY` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` in `.env.local`. Both environment files stay out of Git. Vite environment file loading is disabled. The server sends only public Clerk configuration to the browser.
4. Run `npm start` and open [localhost:3000](http://localhost:3000). Use the hostname shown because the app checks the request origin.

| Journey | What to do | What to look for |
| --- | --- | --- |
| Phone signup and return | Use `+12125550100`. Continue, verify, sign out, then repeat. | One Clerk identity, a fresh session on return and access to the protected API. |
| First enrollment | Choose **Sign in with email**. Use a verified or unverified sandbox email with a password. Within five minutes, verify `+12125550101`. | The profile keeps its existing identifiers. The dashboard lists Glide as the second factor. |
| Returning MFA | Sign out and sign in again with the same email and password. Cancel once, then complete verification. | The target is masked and fixed. Cancellation leaves access blocked. Successful verification unlocks this session. |
| Negative cases | Choose declined (`0110`), high SIM swap risk (`0120`), unsupported carrier (`0144`) or unavailable carrier (`0150`) in the test selector. | No authenticated access from the failed attempt. |

If Clerk signup skips password creation, use Clerk's Security settings to add one, then sign out and sign in with that password. The email screen hides social options. The server separately checks the password strategy. The successful enrollment number can belong to only one account at a time. Use the same account for repeat demonstrations.

## Architecture

```mermaid
flowchart TD
  A["React · phone entry"] --> B["Glide Web SDK"]
  C["Clerk prebuilt email sign-in"] --> D["Active Clerk session"]
  D --> E["Express checks password session and enrollment"]
  E --> F{"Already enrolled?"}
  F -->|No| G["Enter enrollment number"]
  F -->|Yes| H["Use server-selected enrolled number"]
  G --> B
  H --> B
  B --> I["Express · prepare, report, complete, process"]
  I --> J["Glide Node SDK · verify phone"]
  J --> K{"Accepted parent result?"}
  K -->|No| X["Deny access"]
  K -->|Phone primary| L["Resolve or provision Clerk user"]
  L --> M["Issue ticket · browser redeems with Clerk REST"]
  M --> N["Confirm intended user and active session"]
  K -->|Enrollment or challenge| O["Recheck session and binding · save only on enrollment"]
  N --> P["Session grant in memory"]
  O --> P
  P --> Q["Protected API checks JWT, Clerk session, grant and current binding"]
  Q --> R{"Required factors satisfied?"}
  R -->|Yes| S["Return protected data"]
  R -->|No| X
```

### Why this stack

| Decision | Reason and trade-off |
| --- | --- |
| React, Vite, Express, TypeScript | A browser app and one server were enough to test the integration. The HTML shell is public. Express protects the data that populates it. |
| `@glideidentity/glide-fe-sdk-web` and `@glideidentity/glide-be-node-magical-auth` | The web SDK handles the carrier interaction. The server SDK verifies results. We used the package recommended by Glide's CLI integration guide because the [originally requested Node package](https://www.npmjs.com/package/@glideidentity/glide-be-sdk-node) is deprecated. |
| `@clerk/backend` plus direct Clerk Frontend REST calls for phone login | A custom phone UI avoids a second login screen. The app owns development-browser setup, ticket redemption and token renewal. |
| `@clerk/react` for email login | Clerk's prebuilt components handle standard sign-in and signup. Express adds the Glide checkpoint after Clerk authentication. |
| Clerk private metadata and in-memory grants | Enrollment survives restarts. Attempts and grants intentionally do not. This keeps the sandbox to one process without an application database. |

### Flow 1 · Phone-first sign-in and signup

1. Express prepares a browser-bound verification. The user invokes the web SDK from a click. The server relays invocation reporting, supports Link completion and handles desktop waiting responses. Only the parent result can authorize login.
2. Express requires an affirmative verification, checks any returned phone against the intended target, rejects high SIM swap risk and consumes the attempt before provisioning or issuing a ticket.
3. A new number gets a Clerk user with a private `PHONE_PRIMARY` binding. A returning user needs a matching approved binding and verified Clerk phone. An unrelated match, ambiguous account, locked user or MFA account cannot silently become a phone-primary identity.
4. The backend issues a [single-use Clerk sign-in token](https://clerk.com/docs/reference/backend/sign-in-tokens/create-sign-in-token) with a 60-second lifetime. The browser redeems it through the [Frontend API](https://clerk.com/docs/reference/frontend-api). Express checks the resulting identity and session before granting access.

**Why a browser exchange?** Creating a user does not sign a browser in. The spike demonstrated a real development session without the Account Portal or a headless Clerk frontend flow. Development browser state lives in tab-scoped session storage. Cookie behavior on a deployed domain remains a separate validation item.

### Flow 2 · Password plus Glide

Clerk's [MFA flow](https://clerk.com/docs/guides/development/custom-flows/authentication/multi-factor-authentication) uses factors supported by the instance. We found no documented way to register Glide as a native factor inside the [prebuilt sign-in component](https://clerk.com/docs/react/reference/components/authentication/sign-in). This integration therefore enforces MFA **inside the application**. A service that checks only the Clerk JWT cannot infer that Glide succeeded.

- **Enrollment** requires a recent password session. After verification the backend rechecks the initiating user and session, checks for conflicting ownership, and merges `glide.authPolicy`, `glide.enrolled` and `glide.phone` into private metadata. It preserves the existing Clerk phone and email fields. Successful enrollment satisfies the current session's challenge.
- **Returning login** uses the saved target. The server ignores a replacement number from the browser, rechecks the binding at completion and grants access only to that session. A new session needs a new challenge.
- **Sandbox exception** — An email must exist, but its Clerk verification status may be missing. We allowed this for password-authenticated test accounts. It neither verifies the email nor enables native Clerk MFA.

### Protected resources

| Request | No valid session | Clerk session only | Glide primary grant | Password + Glide grant |
| --- | --- | --- | --- | --- |
| `GET /api/me` | 401 | 403 | 200 | 200 |
| `GET /api/protected` | 401 | 403 | 200 | 200 |
| `GET /api/mfa-only` | 401 | 403 | 403 | 200 |

The browser sends a bearer token. Express checks Clerk authentication, active session ownership, grant lifetime and current account binding. The dashboard refreshes its data every 45 seconds. Each grant lasts 30 minutes at most and depends on a valid Clerk session. A short-lived HttpOnly attempt cookie binds the five-minute verification to the initiating browser. Cancellation removes the attempt. Preparation is limited to 12 requests per minute per IP, including companion requests.

## Test evidence and code map

| Command | Coverage |
| --- | --- |
| `npm test` | 11 identity and enrollment checks plus eight focused backend checks for accepted and rejected verification, repeat consumption, anonymous access, missing and valid grants, session isolation and expiry. Clerk is stubbed. |
| `npm run ui` | Anonymous access, cancellation, input errors and carrier failures. |
| `npm run carrier` | Desktop Chrome and mobile emulation, successful phone sign-in, MFA-only denial, declined and high-risk cases. |
| `npm run enroll` | Disposable Clerk user, metadata preservation, two browser contexts, cancellation, replay rejection and protected access. Requires the enrollment number to be free. |
| `npm run live` | Glide CLI simulator, ticket exchange, reload, renewal and sign-out. Uses port 3011 and the CLI in `~/.local/bin`. |

Run connected suites separately with the server running. They can create sandbox users. The enrollment suite removes its own temporary account. The latest offline run passed 19/19. Connected checks passed during development and have not been rerun together after the final middleware extraction. Natural Clerk expiry, physical devices and live carrier behavior remain unverified.

Start with `server.ts` for routes, `auth.ts` for access decisions, `identity.ts` for primary accounts, and `enrollment.ts` for bindings. The two browser journeys meet in `src/main.tsx`. Clerk integration lives in `src/session.ts` and `src/email.tsx`.

## Production integration considerations

The sandbox proves the two sign-in journeys. Before deployment, confirm who owns each identifier, which services enforce access and what happens when verification cannot finish.

### Identity and data contract

| Data | Decision to confirm with the client | Downstream dependency |
| --- | --- | --- |
| Internal customer ID and Clerk user ID | Choose the immutable customer key. Define ownership across tenants, merges and deletion. | Orders, entitlements, billing and audit history must stay attached to the right customer. |
| Primary identifier and phone | Confirm whether the phone is a login identifier, a second factor, a recovery method or a contact field. Normalize to E.164. Decide how to handle shared and recycled numbers. | Login and recovery may need different numbers. Changing an MFA phone should not silently reroute notifications. |
| Verification evidence | Record the subject, method, source, timestamp and scope. Distinguish email verification, carrier evidence and current session assurance. | [Clerk backend creation](https://clerk.com/docs/reference/backend/user/create-user) can mark supplied identifiers verified by default. Review every workflow that reacts to that flag, including welcome messages, account activation and recovery eligibility. |
| Account binding | For an existing match, require authenticated linking and explicit confirmation. Route ambiguous ownership to recovery. Require fresh proof and notify the prior channel for replacement. | Prevent duplicate profiles, unintended merges and a weaker login route for MFA users. |
| Authorization grant | Define the session, permitted action, verification age and invalidation events. | Services enforcing payouts, admin access or profile edits must check the required assurance themselves. |

**Example discovery question** — If we create a phone-only user today, what happens when the order service requires an email receipt? I would trace that dependency before pilot and agree whether to collect a verified email at checkout, offer another receipt channel or exclude that journey. Fabricating an email would hide the problem and contaminate customer records.

### Production scoping checklist

- **Fraud and step-up.** Agree when a recent SIM change, new device or sensitive transaction triggers a hold, stronger independent factor or review. Bind high-risk approvals to the intended action. Review false positives with risk and support.
- **Fallback and recovery.** Distinguish an unsupported carrier, temporary outage, cancellation and a negative verification. Offer an approved alternative with appropriate assurance. Never let an outage or support workflow silently remove required MFA. Define recovery for lost devices, changed numbers and inaccessible networks.
- **Device continuity.** Test real mobile redirects and cross-device QR completion, browser switching, private browsing, expired tabs and interrupted journeys. Ensure only the initiating desktop session receives access. Include accessibility and an alternative for users who cannot scan a code.
- **Abuse and reliability.** Set limits by account, phone, device and IP against measured traffic. Account for shared networks and companion calls. Replace process-local locks and account scans with durable, unique bindings and atomic consumption. Reconcile partial Clerk creation failures and handle provider timeouts without duplicate writes.
- **Privacy and observability.** Define retention, deletion and access responsibilities for phone data and fraud signals. Correlate application attempts and provider request IDs. Exclude raw numbers, credentials, tickets and tokens from logs. Track prepare → invoke → verify → Clerk session → protected access, with latency and failure reasons by cohort.
- **Rollout and rollback.** Establish acceptable completion, fraud, fallback, latency and support thresholds before launch. Compare eligible users separately from total traffic. Give the client an owner and a switch to pause new enrollments while preserving required checks for enrolled users. Rehearse recovery before expanding.

## Beyond the POC — Head of FDE perspective

I would start with one customer decision. What should a successful phone check authorize? For signup, I would measure how many eligible users reach their first protected action. For MFA, I would first confirm that every service protecting that action can enforce the additional check. That distinction determines whether this architecture fits the customer and what the pilot needs to prove.

- [Build process](BUILD_PROCESS.md) covers the five slices, reconstructed prompts and evidence behind the engineering decisions.
- [FDE playbook](FDE_PLAYBOOK.md) covers customer qualification, pilot economics, launch ownership and how to scale delivery.

## Reference material

- [Glide verification flow](https://docs.glideidentity.com/magic-auth/flow) and [sandbox scenarios](https://docs.glideidentity.com/magic-auth/testing) may require Glide access.
- [Clerk session verification](https://clerk.com/docs/guides/sessions/manual-jwt-verification) and [session lifetime settings](https://clerk.com/docs/guides/secure/session-options) describe the identity layer used by the app.
- [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) is a reference for client discussions about authenticator lifecycle, recovery and rate limiting. The sandbox makes no assurance-level claim.
