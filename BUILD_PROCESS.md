# How we planned and built Glide × Clerk

[Back to the README](README.md) · [FDE playbook](FDE_PLAYBOOK.md) · [Run the demo](README.md#run-the-demo)

The project started with a question that shaped every slice. **When does a successful phone check authorize access?** For a phone-first user, it can establish identity. For an existing password user, it can satisfy a second factor for one session. Treating those outcomes as interchangeable would undermine the second flow.

This is a retrospective for an FDE taking over the project or planning a similar integration. The prompts below are **reconstructed summaries** of the working conversations. They combine the initial requests and later refinements so a teammate can reuse them. The evidence records what we actually checked.

## How we chose the work

The supplied repository was empty. Before building screens, we mapped the two customer journeys to outcomes that someone could demonstrate. We paired each success with a case that had to be denied.

| Customer outcome | Evidence of success | What must stay blocked |
| --- | --- | --- |
| Sign up or return with a phone | A real Clerk session reaches protected data and a returning user keeps the same ID. | A failed verification cannot issue a ticket. A matching number alone cannot take over an existing account. |
| Add Glide to an existing account | Enrollment preserves the user's identifiers and unrelated metadata. | Another account cannot claim the same enrollment number. |
| Require Glide after password login | The verified session can reach an MFA-only endpoint. | A second browser, a canceled attempt and a phone-primary session cannot inherit that access. |

We ordered the work by dependency. First prove the Clerk session exchange. Then reuse the same Glide verification path for primary login and enrollment. Only after we had an enrolled identity could we test whether a second browser stayed blocked. We finished by making those decisions easy to check offline.

For each slice, the FDE set the scope, reviewed the proposed approach and decided whether the evidence justified continuing. Codex helped inspect provider contracts, implement the approved changes and run checks. When a result was surprising, we paused implementation to understand it before choosing a fix.

## The five build slices

### 0 · Prove the session handoff

> **Working prompt** — Validate whether Glide can be the only user-facing login step. Can Clerk create the account and establish a browser session using its Backend API alone? Avoid the Account Portal and a headless frontend authentication flow. Prove the smallest working exchange before building the application.

**Decision.** Separate account creation from browser authentication. Clerk's direct backend session creation was restricted to testing. We chose a short-lived, single-use sign-in ticket and browser redemption through Clerk's Frontend REST API. This preserved the custom experience and made our application responsible for development-browser session renewal.

**Evidence.** Chrome redeemed the ticket, accessed a protected endpoint, reloaded, renewed the token and signed out. A failed Glide result and a repeat ticket request were denied. This established feasibility in Clerk development. A deployed-domain session exchange remains untested.

### 1 · Deliver phone-first login

> **Working prompt** — Turn the spike into a web-only sandbox. Give new and returning users one phone form. Verify on the server, preserve existing accounts and demonstrate protected API access. Keep the stack small.

**Decision.** The initial plan included Next.js and PostgreSQL. The sandbox needed one process and no server-rendered private content. We kept Express, added React and TypeScript, stored durable bindings in Clerk private metadata and kept short-lived grants in memory. That choice means a restart clears grants and the HTML shell is public.

**Evidence.** Desktop Chrome and mobile emulation reached the dashboard. A second login reused the original identity. Declined and high-risk outcomes produced no ticket. See [identity resolution](identity.ts) and the [carrier scenarios](scripts/carrier.mjs).

**Review intervention.** The desktop QR disappeared before anyone scanned it. We traced the behavior to Glide's sandbox companion and accepted simulation for this demo. The customer-facing explanation must distinguish an automated carrier response from a physical-device approval.

### 2 · Enroll an existing Clerk user

> **Working prompt** — Use Clerk's prebuilt email and password components. Find a second successful sandbox number. Bind enrollment to the current user and session, then verify the original account fields are intact.

**Decision.** Reserve the number ending in 0100 for primary login. We confirmed 0101 worked independently for enrollment. The server merges only the Glide binding into private metadata. A recent password session and successful Glide verification are required.

**Evidence.** A temporary Clerk user retained its email, phone identifiers and unrelated metadata. Protected access failed before enrollment and succeeded afterward. See the [enrollment test](scripts/enroll.mjs).

**Review intervention.** A manually created account failed even though the automated fixture passed. A read-only check found missing email verification status. The fixture had a verified email. We explicitly allowed an existing email without a verified flag in this sandbox, kept the password and phone checks, and added a [regression test](enrollment.test.mjs). We did not mark the user's email verified. A client deployment needs an explicit policy for this case.

### 3 · Prove MFA belongs to one session

> **Working prompt** — Sign in again from a second browser while the first remains active. Challenge only the enrolled phone. Check access before verification, after cancellation, after success and after a repeated completion request.

**Decision.** We found no documented extension point for Glide inside Clerk's prebuilt native MFA step. Express checks a separate grant against the active Clerk user, session and binding. The server selects the phone from enrollment. A service accepting only a Clerk token has no evidence of this additional check.

**Evidence.** The second browser received 403 before verification and after cancellation. It received 200 after completing its own challenge. Repeated completion was rejected. A phone-primary session remained unable to access the MFA-only endpoint. See [server routes](server.ts) and [authorization checks](auth.ts).

### 4 · Make the result independently reviewable

> **Working prompt** — Keep the POC focused. Fix mobile clipping and hide Google on the email screens. Add a small offline suite covering the backend decisions that matter most. Avoid a redesign or new test infrastructure.

**Decision.** We extracted the verification and authorization checks used by Express and exercised them with Node's test runner. The eight [focused tests](auth.test.mjs) cover positive and negative Glide results, single-use authorization, missing authentication and missing, valid, unrelated or expired grants.

**Evidence.** All 19 offline tests passed and the TypeScript build succeeded from a clean copy of the committed files. We checked sign-in and signup at six widths. The connected suites passed during development. A combined rerun after the final middleware extraction, natural Clerk expiration and physical-device testing remain open.

## How I would reuse this process with an FDE team

One FDE owns the customer outcome and the decision record. Before each slice, I would ask them to complete this short brief with the customer or technical owner.

| Question | Example from this build |
| --- | --- |
| What must the customer be able to do? | Sign in with a phone without seeing a second login screen. |
| What assumption could change the design? | Whether provisioning a Clerk account also authenticates a browser. |
| What is the smallest decisive test? | Redeem a ticket and call a protected endpoint after a reload. |
| Which failure must we demonstrate? | A failed phone check cannot authorize a ticket. |
| What decision follows the result? | Keep the REST exchange for the sandbox and document its browser lifecycle obligations. |

For AI-assisted work, I would keep investigation and implementation separate when the answer could change account policy. Give the assistant the intended outcome, prohibited side effects and acceptance checks. Keep credentials out of prompts and logs. Ask for the observed result, the files changed and what remains untested. The FDE owns exceptions such as relaxing email verification and decides what a customer can safely infer from a demo.

At handoff, pair the [runnable checks](README.md#test-evidence-and-code-map) with the [customer delivery plan](FDE_PLAYBOOK.md#customer-delivery-plan). Carry forward the test cases and provider findings. Revisit the customer's identity, recovery and risk policies for each engagement.
