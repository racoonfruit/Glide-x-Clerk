# FDE playbook · From first conversation to customer ownership

[Technical overview](README.md) · [Build decisions and prompts](BUILD_PROCESS.md) · [Run the demo](README.md#run-the-demo)

**My recommendation for Glide × Clerk is to scope a controlled pilot.** The sandbox demonstrated that a carrier verification result can establish a Clerk development session or satisfy an application-level second factor. A live pilot still needs evidence of device compatibility, carrier coverage, customer effort and business impact.

One Forward Deployed Engineer (FDE) owns the technical engagement from discovery through the first post-launch review. The customer names a business sponsor who can decide whether to expand and an engineering owner who can operate the integration. I would use one shared record for decisions, evidence, owners and open risks so the customer never has to repeat discovery during a handoff.

## 1. Qualify the customer journey

In presales, I would ask the customer to walk through a recent failed signup or recovery case. Start at the user's first action and follow it through the support ticket. That often reveals whether the problem is SMS delivery, a confusing retry screen, an identity mismatch or a business rule downstream.

| Discovery question | Evidence to bring to the first working session |
| --- | --- |
| Where does friction cost the business money? | Journey volume, abandonment by step, delivery costs and support contacts. |
| Who could benefit? | Device, country, network and carrier mix. Include users who would need fallback. |
| What does a successful check authorize? | Primary identifiers, account-linking rules and every service that consumes the authentication result. |
| Can we measure a change? | Baseline, comparison group, data owner and enough traffic to reach a useful decision. |
| Who can ship and support it? | Sponsor, engineering owner, support lead, risk approver and decision date. |

**Strong first use cases** include mobile signup with measurable drop-off at SMS verification and returning-user MFA where one application controls access to the protected resources. Pick one for the pilot. Changing both at once would make it harder to attribute the result.

**When to pause.** A customer may need every service that trusts Clerk to recognize Glide as a native factor. Our Express grant covers only services that enforce it. I would show that boundary during discovery and ask the identity owner whether shared application enforcement is acceptable. If native recognition is mandatory, resolve that dependency before committing engineering time or a launch date.

### Customer delivery plan

| Milestone | Who leads | Evidence needed to move forward |
| --- | --- | --- |
| Discovery | FDE and customer product owner | One journey, a measurable problem and a sponsor with a decision date. |
| Design | Customer identity owner and FDE | An agreed account-linking policy, data map and list of services responsible for access checks. |
| Technical proof | FDE | Demonstrate one successful journey and one denial. Identify which steps still depend on simulation. |
| Pilot | Customer sponsor, engineering and risk owners | Agreed scorecard, cohort, stop conditions and a rehearsed rollback. |
| Handoff | Customer engineering, support and customer success | Operators can resolve a failed journey and the sponsor has a date to review value. |

The FDE sends a weekly update covering the latest evidence, open risks and decisions due, with an owner and date for each. Escalate any provider limitation that changes scope as soon as it is confirmed.

## 2. Agree on value and pilot success up front

The FDE and sponsor write a one-page pilot agreement before implementation. Record the primary KPI, denominator, baseline, target, comparison method, minimum sample, observation window, decision date and owner. Product owns the conversion data, engineering owns latency and reliability, and risk owns the acceptable fraud and recovery outcomes.

### Illustrative pilot · Consumer fintech onboarding

A customer suspects users abandon signup while waiting for SMS. Compare the current SMS journey with Glide plus an approved fallback. Randomly assign eligible users before verification. Keep retries and fallback outcomes in their original group. Count each user's first signup start once and measure completion within the same agreed window. Also report what share of all starts was eligible.

**These examples are planning assumptions, not measured results or Glide performance commitments.**

| Measure | Example baseline | Pilot decision criterion |
| --- | --- | --- |
| Eligible users reaching their first protected action | 72% | At least 80%, with the agreed confidence threshold met |
| Median time from signup start to access | 35 seconds | 15 seconds or less |
| SMS sends per 1,000 eligible starts | 1,000 | 600 or fewer, including fallback and retries |
| Support contacts per 1,000 eligible starts | 10 | No increase |
| Tail latency and provider errors | Historical p95 and error rate | Stay within limits agreed with engineering before launch |
| Confirmed fraud losses and false declines | Mature historical cohorts | Stay within the risk team's approved limits after the reporting lag |

**Commercial test.** At 100,000 eligible starts per month, moving from 72% to 80% would yield 8,000 additional completions at full rollout. At an assumed $10 contribution per incremental completion, that is $80,000 in potential monthly contribution before program costs. Finance should validate the value of an incremental completion, add avoided SMS costs and subtract verification fees, implementation, support and incremental fraud costs. Count only benefits that are not already included in contribution.

### Decision at the end of the pilot

- **Expand** when the primary KPI meets the agreed threshold, risk and reliability stay within limits, and support can handle recovery independently.
- **Extend** when traffic or lagging fraud data is insufficient. Record the missing evidence and a new decision date.
- **Pause or roll back** when a safety limit is breached. Stop new exposure, preserve required checks for enrolled users and assign an incident owner.

For the executive readout, lead with the recommendation. Show the outcome versus baseline, eligible coverage, customer feedback, net value range, unresolved risks and the next decision with an owner and date.

## 3. Manage the customer experience through handoff

Before pilot traffic, walk through the [identity and data contract](README.md#identity-and-data-contract) and [production checklist](README.md#production-scoping-checklist). Test the real devices customers use. Include a user who cannot scan a QR code, one who switches browsers and one who loses access to an enrolled phone.

| Milestone | Owner and evidence |
| --- | --- |
| Before launch | The FDE observes support handling an unsupported carrier, a lost device and an outage. Customer engineering demonstrates rollback and verifies that enrolled users still require a second factor. |
| Launch and first week | Customer engineering monitors verification, session creation and protected access. The FDE reviews failures with support daily and communicates the impact, workaround and next update time. |
| Handoff | Support accepts the runbook, escalation contacts and recovery procedures. Engineering accepts alerts and rollback ownership. Customer success receives the scorecard, open issues and next review date. |
| Day 30 | Customer success and the FDE compare adoption, conversion and support effort against the baseline. Ask customers who used fallback what was confusing. |
| Days 60–90 | The sponsor reviews realized value and risk. Expand to another cohort or use case only if the original results hold. |

**Handoff is demonstrated.** Ask support to trace a failed attempt using a correlation ID, explain the customer's next safe action and route an unresolved incident without exposing phone numbers or credentials. If the team still needs the FDE to interpret every failure, improve the tools or runbook before closing the engagement.

## 4. Scale FDE capacity and AI-assisted delivery

I would assign the lightest engagement that can resolve the customer's uncertainty.

| Customer need | Delivery model | When FDE involvement changes |
| --- | --- | --- |
| Standard supported integration | Reference app, checklist and automated tests | Offer office hours when the customer can reproduce a blocker. |
| Bounded technical question | Shared office hours | Close with a documented answer or scope a time-boxed spike. |
| Qualified pilot | One assigned FDE | Exit on the pilot decision and operational handoff. |
| Strategic multi-service deployment | Named FDE with product and risk partners | Review scope, milestones and remaining effort with the sponsor. |
| Recurring customer-specific work | Product or SDK review | Decide whether a reusable capability would remove repeated custom work. |

At a weekly portfolio review, I would compare customer impact, commercial opportunity, technical uncertainty, expected FDE hours and reuse potential. If a pilot lacks an owner or decision date, return it to discovery. Track time to first successful verification, pilot-to-launch conversion, FDE hours per launch and the percentage of post-launch cases resolved without FDE help. Review those alongside customer effort and incident rates so speed does not conceal a poor handoff.

**AI-assisted delivery.** Use the [slice briefs](BUILD_PROCESS.md) to draft integration code, test cases and customer guides. Keep customer records and secrets out of prompts. The FDE validates provider behavior, reviews identity and recovery decisions, reproduces the acceptance checks and owns commitments to the customer. Measure time saved alongside rework and escaped defects.

## 5. Turn customer friction into product improvements

Capture the journey, reproduction steps, frequency, customer impact, workaround and owner. Separate a finding from this build from a pattern confirmed across customers. Prioritize by severity, reach and recurring engineering effort.

| Evidence from this POC | Proposed action | How to evaluate it |
| --- | --- | --- |
| The requested Node SDK was deprecated. | Update starter instructions and package references. | Track setup failures and time to the first successful verification. |
| The QR disappeared automatically in the sandbox. | Label simulated completion before the prompt appears. | Check whether evaluators can explain what the demo proved without assistance. |
| Clerk session creation and application MFA were separate decisions. | Publish an integration diagram and an example of allowed and denied routes. | Track repeated architecture questions and time to a correct authorization test. |
| A manually created account differed from the automated fixture. | Document email verification assumptions and include both account states in tests. | Track enrollment failures by reason without recording personal identifiers. |

Close the loop with the originating customer. Share the decision, workaround and next update date. When a fix ships, rerun the original journey with them and update the shared integration kit. The next FDE should inherit the evidence and the test that demonstrates it.
