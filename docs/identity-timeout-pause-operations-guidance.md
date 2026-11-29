# Customer Operations guidance: identity timeout pause

Staff-facing FAQ and call script for [ADD-16](https://one-atlas-mesa.atlassian.net/browse/ADD-16). Fictional Alderbank demonstration. This file is a repository seed for Customer Operations. It is not a published Confluence page, a compliance attestation, or an approved live script.

Use it for one situation only: identity verification timed out, or identity verification was unavailable. In that situation the application is paused. It is not declined.

| Field | Record |
| --- | --- |
| Work item | [ADD-16](https://one-atlas-mesa.atlassian.net/browse/ADD-16) Customer Operations guidance: FAQ/script for explaining identity timeout pause |
| Parent | [ADD-14](https://one-atlas-mesa.atlassian.net/browse/ADD-14) Identity timeout recovery: pause (not reject) and resume applicant journey |
| Source spec | [Pause, not reject, when identity verification is unavailable](https://one-atlas-mesa.atlassian.net/wiki/spaces/ABDAO/pages/6258692/Spec+draft+Pause+not+reject+when+identity+verification+is+unavailable) |
| Audience | Customer Operations |
| Preparation date | 29 November 2026 |
| AC-04 wording review | **NOT REVIEWED** |
| Reviewer / authority | **NOT CONFIRMED** |
| Review date | None recorded |

The preparation date records when this draft was written. It is not a review timestamp.

## Paused, not declined

A timeout means the application is paused. Identity verification being unavailable means the application is paused. Both leave the application open. No decline decision has been made, because the identity check did not finish.

Say "paused". Describe the application as still open.

An explicit decline is a different outcome. This script does not explain a decline. Do not describe a timeout or an unavailable check as a decline.

## No manual override or bypass

There is no manual override of identity verification. There is no bypass.

Customer Operations cannot complete the check for the applicant, mark the check as passed, skip it, waive it, or move the application forward while it is paused because of a timeout or an unavailable check. A supervisor cannot do those things either. Do not offer to verify the applicant on the call.

## What staff can say

Use these lines. Do not add a wait time, a retry, or a notification.

- "Your application is paused. It has not been declined."
- "The identity check timed out, or it was unavailable, so it did not finish. No decision has been made."
- "Your application is still open."
- "Please resume later."
- "I can't override or bypass the identity check, and nobody on this team can."

Suggested order on a call:

1. "Your application is paused. It has not been declined."
2. "The identity check timed out or was unavailable, so it did not finish. No decision has been made, and the application is still open."
3. "I can't override or bypass identity verification."
4. "The next step is for you to resume later."

## What staff can't say

- That the application was declined, rejected, denied, or unsuccessful.
- That the identity check decided against the applicant.
- That staff, a supervisor, or another team can verify the applicant manually, override the result, or bypass the check.
- That the service will retry, is retrying, or will automatically retry.
- That the applicant will be notified, emailed, texted, or called when the check is available.
- A time, date, or waiting period after which the applicant should return.
- That the applicant must start a new application. The next step in this guidance is to resume later.
- That this script has already been human-approved. The AC-04 review below is still open.

If the applicant asks for a retry time or a notification, say: "I don't have a retry or a notification to give you. Please resume later." Do not fill the gap with a guess.

## FAQ

**The customer says the identity check timed out. Were they declined?**

No. A timeout pauses the application. The application is still open. It has not been declined. Ask them to resume later.

**The customer says identity verification was unavailable. Is that a rejection?**

No. An unavailable identity check pauses the application. It has not been declined. Ask them to resume later.

**Can we approve the identity check on the phone, or ask a supervisor to skip it?**

No. There is no manual override or bypass of identity verification.

**What should the applicant do next?**

Resume later. Do not open a replacement application for them. Do not promise that the check will be retried, and do not promise that a message will be sent.

**The customer wants a time to come back.**

No time is defined in this guidance. Say "resume later". Do not invent a wait.

**The customer wants an email or a text when the check is working again.**

Notification behaviour is not defined here. Do not say that a message will be sent. The step you can give is to resume later.

## AC-04 wording review

The source spec's AC-04 requires this wording to be human-reviewed before Customer Operations uses it as a live script. This page is the wording prepared for that review. It does not record a completed review.

| Field | Record |
| --- | --- |
| Requirement | AC-04: wording is human-reviewed |
| Disposition | **NOT REVIEWED** |
| Review date | None |
| Reviewer / authority | **NOT CONFIRMED** |
| Wording under review | The lines under "What staff can say", the call order, the list under "What staff can't say", and the FAQ answers |

No approval is recorded. Do not tell an applicant that this script has been approved. A confirmed reviewer records a disposition and the actual review date here before this draft is treated as approved live wording.

## Out of scope

This guidance does not describe payment declines, the Adyen card simulation, or the Worldpay bank-payment simulation. A payment that is declined or unavailable in the Meridian rehearsal is a different flow. It is not this identity pause. No third payment provider is named or implied.

Retry limits, automatic retry, notification channels, pause duration, and any staff bypass are omitted on purpose. They are not in the ADD-16 acceptance criteria, and this seed does not invent them.

## Sources and access limits

- Work item: https://one-atlas-mesa.atlassian.net/browse/ADD-16
- Parent: https://one-atlas-mesa.atlassian.net/browse/ADD-14
- Spec draft: https://one-atlas-mesa.atlassian.net/wiki/spaces/ABDAO/pages/6258692/Spec+draft+Pause+not+reject+when+identity+verification+is+unavailable

On 29 November 2026 the Confluence content API for page 6258692 returned HTTP 403, and the page URL redirected to login. The Jira browse URL for ADD-16 also redirected to login. The rules above come from the ADD-16 text supplied for this task, not from a fresh read of the spec page.
