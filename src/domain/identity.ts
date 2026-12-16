import type { IdentityVerificationPort } from './identity-port';

// Service boundary for identity verification.
// Provider results map to three paths: verified, explicit rejection, or a recoverable
// paused/pending state. Timeout and unavailable stay on the paused path.
// A journey becomes verified only from a verified provider result.

export const IDENTITY_PAUSE_DIAGNOSTIC_EVENT = 'identity.verification.paused' as const;

export const IDENTITY_PAUSE_DIAGNOSTIC_KEYS = [
  'event',
  'reason',
  'journeyId',
  'recoverable',
] as const;

const SAFE_JOURNEY_ID = /^[A-Za-z0-9_-]{1,64}$/;
const TIMEOUT_NAMES = new Set(['TimeoutError', 'AbortError']);
const TIMEOUT_CODES = new Set(['ETIMEDOUT', 'timeout', 'ABORT_ERR']);

export interface IdentityPauseDiagnostic {
  event: typeof IDENTITY_PAUSE_DIAGNOSTIC_EVENT;
  reason: 'timeout' | 'unavailable';
  journeyId: string;
  recoverable: true;
}

export type VerifiedIdentityDecision = {
  path: 'verified';
  state: 'verified';
  pending: false;
  recoverable: false;
};

export type RejectedIdentityDecision = {
  path: 'rejected';
  state: 'rejected';
  pending: false;
  recoverable: false;
};

export type PausedIdentityDecision = {
  path: 'paused';
  state: 'paused_pending';
  pending: true;
  recoverable: true;
  reason: 'timeout' | 'unavailable';
  diagnostic: IdentityPauseDiagnostic;
};

export type IdentityVerificationDecision =
  VerifiedIdentityDecision | RejectedIdentityDecision | PausedIdentityDecision;

export type IdentityDiagnosticSink = (diagnostic: IdentityPauseDiagnostic) => void;

const VERIFIED_DECISION: VerifiedIdentityDecision = {
  path: 'verified',
  state: 'verified',
  pending: false,
  recoverable: false,
};

const REJECTED_DECISION: RejectedIdentityDecision = {
  path: 'rejected',
  state: 'rejected',
  pending: false,
  recoverable: false,
};

export function safeJourneyId(journeyId: string): string {
  return SAFE_JOURNEY_ID.test(journeyId) ? journeyId : 'redacted';
}

export function createIdentityPauseDiagnostic(
  reason: 'timeout' | 'unavailable',
  journeyId: string,
): IdentityPauseDiagnostic {
  return {
    event: IDENTITY_PAUSE_DIAGNOSTIC_EVENT,
    reason,
    journeyId: safeJourneyId(journeyId),
    recoverable: true,
  };
}

/** True only for the allowlisted pause diagnostic. Used by the evidence check. */
export function isSafeIdentityPauseDiagnostic(value: unknown): value is IdentityPauseDiagnostic {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== IDENTITY_PAUSE_DIAGNOSTIC_KEYS.length) return false;
  if (!IDENTITY_PAUSE_DIAGNOSTIC_KEYS.every((key) => Object.hasOwn(record, key))) return false;
  return (
    record.event === IDENTITY_PAUSE_DIAGNOSTIC_EVENT &&
    (record.reason === 'timeout' || record.reason === 'unavailable') &&
    typeof record.journeyId === 'string' &&
    SAFE_JOURNEY_ID.test(record.journeyId) &&
    record.recoverable === true
  );
}

function readSignal(response: unknown): string | undefined {
  if (!response || typeof response !== 'object' || Array.isArray(response)) return undefined;
  const record = response as Record<string, unknown>;
  const raw = Object.hasOwn(record, 'outcome') ? record.outcome : record.status;
  if (typeof raw !== 'string') return undefined;
  const signal = raw.trim().toLowerCase();
  return signal === '' ? undefined : signal;
}

function pausedDecision(
  reason: 'timeout' | 'unavailable',
  journeyId: string,
): PausedIdentityDecision {
  return {
    path: 'paused',
    state: 'paused_pending',
    pending: true,
    recoverable: true,
    reason,
    diagnostic: createIdentityPauseDiagnostic(reason, journeyId),
  };
}

/**
 * Map one identity provider response onto verified, rejected, or paused/pending.
 * Anything other than an explicit verified or rejected signal pauses the journey.
 */
export function mapIdentityProviderResponse(
  response: unknown,
  journeyId: string,
): IdentityVerificationDecision {
  const signal = readSignal(response);
  if (signal === 'verified') return { ...VERIFIED_DECISION };
  if (signal === 'rejected') return { ...REJECTED_DECISION };
  return pausedDecision(signal === 'timeout' ? 'timeout' : 'unavailable', journeyId);
}

function isTimeoutFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as { name?: unknown; code?: unknown };
  const name = typeof record.name === 'string' ? record.name : '';
  const code = typeof record.code === 'string' ? record.code : '';
  return TIMEOUT_NAMES.has(name) || TIMEOUT_CODES.has(code);
}

/** A thrown provider call is a pause. The error message is never copied into the decision. */
export function mapIdentityTransportFailure(
  error: unknown,
  journeyId: string,
): PausedIdentityDecision {
  return pausedDecision(isTimeoutFailure(error) ? 'timeout' : 'unavailable', journeyId);
}

/**
 * Holds identity journeys at the service boundary.
 * Verified and rejected journeys stay on those paths.
 * A paused/pending journey runs verification again on the next attempt.
 */
export class IdentityVerificationBoundary {
  private readonly terminal = new Map<string, 'verified' | 'rejected'>();

  constructor(
    private readonly port: IdentityVerificationPort,
    private readonly diagnostics: IdentityDiagnosticSink = () => {},
  ) {}

  verify(journeyId: string): IdentityVerificationDecision {
    if (typeof journeyId !== 'string' || journeyId.trim() === '') {
      throw new Error('Journey id is required');
    }

    const existing = this.terminal.get(journeyId);
    if (existing === 'verified') return { ...VERIFIED_DECISION };
    if (existing === 'rejected') return { ...REJECTED_DECISION };

    let decision: IdentityVerificationDecision;
    try {
      decision = mapIdentityProviderResponse(this.port.verify(journeyId), journeyId);
    } catch (error) {
      decision = mapIdentityTransportFailure(error, journeyId);
    }

    if (decision.path === 'verified' || decision.path === 'rejected') {
      this.terminal.set(journeyId, decision.path);
      return decision;
    }

    this.diagnostics(decision.diagnostic);
    return decision;
  }
}
