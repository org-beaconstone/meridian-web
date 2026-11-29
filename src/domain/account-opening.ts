/**
 * Online account opening landing identity check (ADD-24).
 *
 * Landing-page timeouts and identity-service timeouts or unavailability share
 * one customer recovery: a temporary outcome that can be resumed. Triage codes
 * stay distinct (`LANDING_TIMEOUT` vs `IDENTITY_TIMEOUT`). That is the
 * resolution of spec open question 1.
 *
 * Retry policy (spec open question 2): there are no automatic retries. Resume
 * is an explicit customer action that runs the identity check again, keeps the
 * same application id and account type, and increments the attempt count.
 * Nothing here can skip the check or turn a rejection into a timeout. A
 * genuine rejection stays on that application id until the customer starts a
 * new one. A safety bound of 100 attempts leaves the last temporary result in
 * place.
 *
 * Retention and consent (spec open question 2): one application record in this
 * browser, cleared on demo reset or when the customer starts a new application.
 * The record holds an application reference, account type, phase, attempt,
 * timestamp and outcome code. The start button is the request to run the check.
 * Names, contact details and identity documents are not accepted, so there is
 * no identity payload to retain.
 *
 * Customer wording is a delivery draft. Spec open question 8 still needs a
 * named approver; the copy states that a timeout is temporary, that the
 * application was not declined, and that the identity check still has to run.
 */

export const MAX_IDENTITY_ATTEMPTS = 100;

export const ACCOUNT_PRODUCTS = [
  {
    id: 'everyday',
    title: 'Everyday account',
    detail: 'For spending and regular payments.',
  },
  {
    id: 'saver',
    title: 'Saver account',
    detail: 'For money you want to set aside.',
  },
] as const;

export type AccountProduct = (typeof ACCOUNT_PRODUCTS)[number]['id'];

export type IdentityScenario = 'ready' | 'rejected' | 'landing_timeout' | 'identity_timeout';

export type DiagnosticCode =
  'LANDING_TIMEOUT' | 'IDENTITY_TIMEOUT' | 'IDENTITY_REJECTED' | 'IDENTITY_READY';

export type DiagnosticSource = 'landing' | 'identity';

export type RecoveryPhase = 'draft' | 'timed_out' | 'rejected' | 'verified';

export interface DiagnosticEvent {
  code: DiagnosticCode;
  source: DiagnosticSource;
  applicationRef: string;
  attempt: number;
  occurredAt: string;
}

export interface AccountApplication {
  version: 1;
  id: string;
  product: AccountProduct;
  phase: RecoveryPhase;
  attempt: number;
  updatedAt: string;
  lastDiagnostic: DiagnosticEvent | null;
}

export type IdentityCheckStatus = 'checked' | 'unchanged';

export type IdentityCheckReason =
  | 'rejection_stands'
  | 'verification_stands'
  | 'invalid_scenario'
  | 'invalid_time'
  | 'attempt_limit';

export interface IdentityCheckResult {
  application: AccountApplication;
  diagnostic: DiagnosticEvent | null;
  status: IdentityCheckStatus;
  reason?: IdentityCheckReason;
}

export const CUSTOMER_COPY = {
  timeoutTitle: "We couldn't finish the identity check",
  timeoutBody:
    'This is a temporary problem, and your application has not been declined. Your progress is saved in this browser. Resume to run the identity check again. The account stays unopened until that check succeeds.',
  rejectionTitle: "We can't open this account",
  rejectionBody:
    'The identity check did not accept this application. That result stands. Starting again creates a new application, and that application still has to pass an identity check.',
  readyTitle: 'Identity check completed',
  readyBody:
    'The identity check finished for this demo application. The account is not open yet. This screen cannot skip verification.',
  retention:
    'Saved in this browser only: an application reference and the account type. Name, address, date of birth and identity documents are not collected or stored on this page. Demo reset removes the saved application.',
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

const SCENARIOS: Record<
  IdentityScenario,
  { code: DiagnosticCode; source: DiagnosticSource; phase: Exclude<RecoveryPhase, 'draft'> }
> = {
  landing_timeout: { code: 'LANDING_TIMEOUT', source: 'landing', phase: 'timed_out' },
  identity_timeout: { code: 'IDENTITY_TIMEOUT', source: 'identity', phase: 'timed_out' },
  rejected: { code: 'IDENTITY_REJECTED', source: 'identity', phase: 'rejected' },
  ready: { code: 'IDENTITY_READY', source: 'identity', phase: 'verified' },
};

export function isIsoDateTime(value: string): boolean {
  return ISO_TIME.test(value) && Number.isFinite(Date.parse(value));
}

export function isTemporaryCode(code: DiagnosticCode): boolean {
  return code === 'LANDING_TIMEOUT' || code === 'IDENTITY_TIMEOUT';
}

export function customerRecovery(
  phase: RecoveryPhase,
): 'in_progress' | 'temporary' | 'rejected' | 'verified' {
  if (phase === 'timed_out') return 'temporary';
  if (phase === 'rejected') return 'rejected';
  if (phase === 'verified') return 'verified';
  return 'in_progress';
}

export function supportCause(code: DiagnosticCode): string {
  switch (code) {
    case 'LANDING_TIMEOUT':
      return 'Landing page request timed out';
    case 'IDENTITY_TIMEOUT':
      return 'Identity verification timed out or was unavailable';
    case 'IDENTITY_REJECTED':
      return 'Identity check declined the application';
    case 'IDENTITY_READY':
      return 'Identity check completed';
  }
}

export function createApplication(
  product: AccountProduct,
  id: string,
  now: string,
): AccountApplication | null {
  if (product !== 'everyday' && product !== 'saver') return null;
  if (!UUID.test(id) || !isIsoDateTime(now)) return null;
  return {
    version: 1,
    id,
    product,
    phase: 'draft',
    attempt: 0,
    updatedAt: now,
    lastDiagnostic: null,
  };
}

/**
 * Keep only the triage fields. Personal data and any other keys are dropped.
 * Returns null when the remaining fields are not a valid diagnostic.
 */
export function redactDiagnostic(input: unknown): DiagnosticEvent | null {
  if (!input || typeof input !== 'object') return null;
  const record = input as Record<string, unknown>;
  const code = record.code;
  const source = record.source;
  const applicationRef = record.applicationRef;
  const attempt = record.attempt;
  const occurredAt = record.occurredAt;
  if (
    code !== 'LANDING_TIMEOUT' &&
    code !== 'IDENTITY_TIMEOUT' &&
    code !== 'IDENTITY_REJECTED' &&
    code !== 'IDENTITY_READY'
  ) {
    return null;
  }
  if (source !== 'landing' && source !== 'identity') return null;
  if (typeof applicationRef !== 'string' || !UUID.test(applicationRef)) return null;
  if (
    typeof attempt !== 'number' ||
    !Number.isInteger(attempt) ||
    attempt < 1 ||
    attempt > MAX_IDENTITY_ATTEMPTS
  ) {
    return null;
  }
  if (typeof occurredAt !== 'string' || !isIsoDateTime(occurredAt)) return null;
  if (code === 'LANDING_TIMEOUT' && source !== 'landing') return null;
  if (code !== 'LANDING_TIMEOUT' && source !== 'identity') return null;
  return { code, source, applicationRef, attempt, occurredAt };
}

export function diagnosticPayload(event: DiagnosticEvent): string {
  return JSON.stringify(redactDiagnostic(event));
}

function unchanged(
  application: AccountApplication,
  reason: IdentityCheckReason,
): IdentityCheckResult {
  return {
    application,
    diagnostic: application.lastDiagnostic,
    status: 'unchanged',
    reason,
  };
}

/**
 * Apply one identity-check outcome.
 * Rejected and verified applications stay as they are. Timeout outcomes stay
 * temporary and keep the application id and account type.
 */
export function runIdentityCheck(
  application: AccountApplication,
  scenario: IdentityScenario,
  now: string,
): IdentityCheckResult {
  if (application.phase === 'rejected') return unchanged(application, 'rejection_stands');
  if (application.phase === 'verified') return unchanged(application, 'verification_stands');
  if (!Object.prototype.hasOwnProperty.call(SCENARIOS, scenario)) {
    return unchanged(application, 'invalid_scenario');
  }
  if (!isIsoDateTime(now)) return unchanged(application, 'invalid_time');
  if (application.attempt >= MAX_IDENTITY_ATTEMPTS) return unchanged(application, 'attempt_limit');

  const outcome = SCENARIOS[scenario];
  const attempt = application.attempt + 1;
  const diagnostic = redactDiagnostic({
    code: outcome.code,
    source: outcome.source,
    applicationRef: application.id,
    attempt,
    occurredAt: now,
  });
  if (!diagnostic) return unchanged(application, 'invalid_scenario');

  return {
    status: 'checked',
    diagnostic,
    application: {
      ...application,
      phase: outcome.phase,
      attempt,
      updatedAt: now,
      lastDiagnostic: diagnostic,
    },
  };
}
