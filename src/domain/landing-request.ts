// Customer copy for the landing-page request (ADD-25, AC-07).
//
// Spec open question 8 (exact wording and sign-off) is still open. This draft
// says the problem is temporary, that the page is paused, and that the
// customer can try again or resume later.
//
// Spec open question 1 (whether the timeout belongs to the identity service
// or is a separate landing-page request) is still open. The customer message
// describes the landing-page request only and does not name a service.
//
// Timeout and unavailable share one temporary message. They never select the
// rejection message.

export const LANDING_REQUEST_RESULTS = ['ready', 'timeout', 'unavailable', 'rejected'] as const;

export type LandingRequestResult = (typeof LANDING_REQUEST_RESULTS)[number];

export type LandingCustomerKind = 'temporary' | 'rejected';

export interface LandingCustomerMessage {
  kind: LandingCustomerKind;
  title: string;
  body: string;
  guidance: string | null;
}

/** Rejection outcome. A timeout or unavailable result must never select this. */
export const LANDING_REJECTION_MESSAGE: LandingCustomerMessage = {
  kind: 'rejected',
  title: 'Request declined',
  body: 'This landing page request was declined. That decision stands, and this page will not continue from it.',
  guidance: null,
};

/** Temporary outcome for a landing-page timeout or an unavailable response. */
export const LANDING_TEMPORARY_MESSAGE: LandingCustomerMessage = {
  kind: 'temporary',
  title: 'This page is paused',
  body: 'There is a temporary problem loading this page. No decision has been made.',
  guidance: 'Try again now, or resume later.',
};

const REJECTION_COPY = [LANDING_REJECTION_MESSAGE.title, LANDING_REJECTION_MESSAGE.body];

export function isLandingRequestResult(value: string): value is LandingRequestResult {
  return (LANDING_REQUEST_RESULTS as readonly string[]).includes(value);
}

export function isTemporaryLandingResult(
  result: LandingRequestResult,
): result is 'timeout' | 'unavailable' {
  return result === 'timeout' || result === 'unavailable';
}

/**
 * Customer message for one landing-page request.
 * A ready page has no outcome message. Timeout and unavailable always return
 * the temporary message, never the rejection message.
 */
export function landingCustomerMessage(
  result: LandingRequestResult,
): LandingCustomerMessage | null {
  if (result === 'ready') return null;
  if (isTemporaryLandingResult(result)) return LANDING_TEMPORARY_MESSAGE;
  return LANDING_REJECTION_MESSAGE;
}

/** True when the rendered temporary copy contains the rejection message. */
export function temporaryCopyIncludesRejection(message: LandingCustomerMessage): boolean {
  const text = `${message.title} ${message.body} ${message.guidance ?? ''}`;
  return REJECTION_COPY.some((phrase) => text.includes(phrase));
}
