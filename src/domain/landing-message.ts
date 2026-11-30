/**
 * Customer copy for the account-opening landing page (ADD-25).
 *
 * A landing-page timeout or an unavailable landing page is a temporary pause.
 * Those results must never select the rejection message.
 *
 * Spec open question 8 (exact wording and sign-off) is still open. This copy
 * is a delivery draft that says the problem is temporary and that the customer
 * can try again or resume later.
 *
 * Spec open question 1 (whether the timeout is the identity service or a
 * separate landing request) is also still open. These messages describe the
 * landing page request only. They do not claim an identity-service result.
 */

export const LANDING_REQUEST_RESULTS = ['ready', 'timeout', 'unavailable', 'rejected'] as const;

export type LandingRequestResult = (typeof LANDING_REQUEST_RESULTS)[number];

export type LandingCustomerOutcome = 'ready' | 'temporary_error' | 'rejected';

export interface LandingCustomerMessage {
  outcome: LandingCustomerOutcome;
  title: string;
  body: string;
  guidance: string | null;
  detail: string | null;
}

/** Existing declined-application outcome. Timeout and unavailable must not return this object. */
export const REJECTION_LANDING_MESSAGE: LandingCustomerMessage = {
  outcome: 'rejected',
  title: 'Application declined',
  body: 'This application was declined. That decision stands for this application.',
  guidance: null,
  detail: null,
};

export const TEMPORARY_ERROR_COPY = {
  outcome: 'temporary_error',
  title: 'This page is paused for a moment',
  body: 'This is a temporary problem. Your application is paused, and no decision has been made.',
  guidance: 'You can try again now, or resume later.',
} as const;

export const READY_LANDING_MESSAGE: LandingCustomerMessage = {
  outcome: 'ready',
  title: 'Landing page available',
  body: 'The landing page loaded. No application decision has been made.',
  guidance: null,
  detail: null,
};

const TIMEOUT_DETAIL = 'The landing page request timed out.';
const UNAVAILABLE_DETAIL = 'The landing page is temporarily unavailable.';

export function isLandingRequestResult(value: string): value is LandingRequestResult {
  return (LANDING_REQUEST_RESULTS as readonly string[]).includes(value);
}

function temporaryMessage(detail: string): LandingCustomerMessage {
  return { ...TEMPORARY_ERROR_COPY, detail };
}

/**
 * Choose the customer message for one landing-page request.
 * Timeout and unavailable always return the temporary-error copy.
 */
export function presentLandingRequest(result: LandingRequestResult): LandingCustomerMessage {
  switch (result) {
    case 'timeout':
      return temporaryMessage(TIMEOUT_DETAIL);
    case 'unavailable':
      return temporaryMessage(UNAVAILABLE_DETAIL);
    case 'rejected':
      return REJECTION_LANDING_MESSAGE;
    case 'ready':
      return READY_LANDING_MESSAGE;
    default: {
      const unexpected: never = result;
      return unexpected;
    }
  }
}
