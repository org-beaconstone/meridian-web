import { describe, expect, it } from 'vitest';
import {
  IDENTITY_PAUSE_DIAGNOSTIC_KEYS,
  IdentityVerificationBoundary,
  isSafeIdentityPauseDiagnostic,
  mapIdentityProviderResponse,
  mapIdentityTransportFailure,
} from './identity';
import type { IdentityVerificationPort } from './identity-port';
import {
  simulateIdentityProviderResponse,
  SimulatedIdentityVerification,
  type IdentitySimulationScenario,
} from './identity-simulation';

const SECRET = 'tok_synthetic_secret';
const APPLICANT = 'Jordan Hale';
const DOCUMENT = 'DOC-1001';
const EMAIL = 'jordan.hale@example.com';
const PROVIDER_BODY = 'provider-body-secret';

function poisoned(outcome: string) {
  return {
    outcome,
    applicantName: APPLICANT,
    documentNumber: DOCUMENT,
    email: EMAIL,
    token: SECRET,
    providerPayload: { raw: PROVIDER_BODY, authorization: SECRET },
    attributes: { dateOfBirth: '1990-01-01' },
  };
}

function expectNoSensitive(value: unknown) {
  const serialized = JSON.stringify(value);
  for (const sensitive of [SECRET, APPLICANT, DOCUMENT, EMAIL, PROVIDER_BODY, '1990-01-01']) {
    expect(serialized).not.toContain(sensitive);
  }
}

describe('identity verification boundary', () => {
  it('continues the verified path for a verified response', () => {
    expect(mapIdentityProviderResponse({ outcome: 'verified' }, 'journey-1')).toEqual({
      path: 'verified',
      state: 'verified',
      pending: false,
      recoverable: false,
    });
  });

  it('continues the rejection path for an explicit rejected response', () => {
    expect(mapIdentityProviderResponse({ status: 'Rejected' }, 'journey-1')).toEqual({
      path: 'rejected',
      state: 'rejected',
      pending: false,
      recoverable: false,
    });
  });

  it.each(['timeout', 'unavailable'] as const)(
    'maps %s to a recoverable paused/pending state',
    (outcome) => {
      const decision = mapIdentityProviderResponse(poisoned(outcome), 'journey-1');
      expect(decision).toEqual({
        path: 'paused',
        state: 'paused_pending',
        pending: true,
        recoverable: true,
        reason: outcome,
        diagnostic: {
          event: 'identity.verification.paused',
          reason: outcome,
          journeyId: 'journey-1',
          recoverable: true,
        },
      });
      expect(decision.path).not.toBe('rejected');
      if (decision.path === 'paused') {
        expect(isSafeIdentityPauseDiagnostic(decision.diagnostic)).toBe(true);
        expect(Object.keys(decision.diagnostic)).toEqual([...IDENTITY_PAUSE_DIAGNOSTIC_KEYS]);
      }
      expectNoSensitive(decision);
    },
  );

  it('pauses when the provider signal is missing or not an explicit decision', () => {
    for (const response of [
      null,
      undefined,
      {},
      { outcome: 503 },
      { outcome: 'error' },
      { status: 'declined' },
    ]) {
      const decision = mapIdentityProviderResponse(response, 'journey-1');
      expect(decision.path).toBe('paused');
      expect(decision).toMatchObject({
        state: 'paused_pending',
        pending: true,
        recoverable: true,
        reason: 'unavailable',
      });
    }
  });

  it('does not copy a malformed signal or transport message into the pause record', () => {
    const decision = mapIdentityProviderResponse(
      { outcome: `timeout ${SECRET}`, providerPayload: PROVIDER_BODY },
      EMAIL,
    );
    expect(decision).toMatchObject({ path: 'paused', reason: 'unavailable' });
    if (decision.path === 'paused') expect(decision.diagnostic.journeyId).toBe('redacted');
    expectNoSensitive(decision);

    const thrown = new Error(`Bearer ${SECRET} for ${EMAIL}`);
    const failed = mapIdentityTransportFailure(thrown, 'journey-1');
    expect(failed).toMatchObject({ path: 'paused', reason: 'unavailable', recoverable: true });
    expectNoSensitive(failed);
    expect(isSafeIdentityPauseDiagnostic(failed.diagnostic)).toBe(true);
  });

  it('classifies timeout failures without reading the error message', () => {
    const error = Object.assign(new Error(SECRET), { name: 'TimeoutError', code: 'ETIMEDOUT' });
    const decision = mapIdentityTransportFailure(error, 'journey-1');
    expect(decision.reason).toBe('timeout');
    expectNoSensitive(decision);
  });

  it('re-runs verification after a pause and keeps terminal paths', () => {
    const calls: string[] = [];
    let scenario: IdentitySimulationScenario = 'timeout';
    const port: IdentityVerificationPort = {
      verify: (journeyId) => {
        calls.push(journeyId);
        return simulateIdentityProviderResponse(scenario);
      },
    };
    const emitted: unknown[] = [];
    const boundary = new IdentityVerificationBoundary(port, (diagnostic) => {
      emitted.push(diagnostic);
    });

    const paused = boundary.verify('journey-a');
    expect(paused).toMatchObject({
      path: 'paused',
      state: 'paused_pending',
      pending: true,
      recoverable: true,
      reason: 'timeout',
    });

    scenario = 'unavailable';
    expect(boundary.verify('journey-a').path).toBe('paused');

    scenario = 'verified';
    expect(boundary.verify('journey-a')).toEqual({
      path: 'verified',
      state: 'verified',
      pending: false,
      recoverable: false,
    });
    scenario = 'rejected';
    expect(boundary.verify('journey-a').path).toBe('verified');

    scenario = 'rejected';
    expect(boundary.verify('journey-b')).toEqual({
      path: 'rejected',
      state: 'rejected',
      pending: false,
      recoverable: false,
    });
    scenario = 'verified';
    expect(boundary.verify('journey-b').path).toBe('rejected');

    expect(calls).toEqual(['journey-a', 'journey-a', 'journey-a', 'journey-b']);
    expect(emitted).toHaveLength(2);
    expect(emitted.every((item) => isSafeIdentityPauseDiagnostic(item))).toBe(true);
  });

  it('turns a paused journey into an explicit rejection and then leaves it rejected', () => {
    let outcome = 'unavailable';
    const boundary = new IdentityVerificationBoundary({
      verify: () => poisoned(outcome),
    });
    expect(boundary.verify('journey-c').path).toBe('paused');
    outcome = 'rejected';
    expect(boundary.verify('journey-c').path).toBe('rejected');
    outcome = 'verified';
    expect(boundary.verify('journey-c').path).toBe('rejected');
  });

  it('pauses when the provider throws and allows a later verified attempt', () => {
    let fail = true;
    const boundary = new IdentityVerificationBoundary({
      verify: () => {
        if (fail) throw Object.assign(new Error(PROVIDER_BODY), { name: 'AbortError' });
        return { outcome: 'verified', token: SECRET };
      },
    });
    const paused = boundary.verify('journey-d');
    expect(paused).toMatchObject({ path: 'paused', reason: 'timeout', recoverable: true });
    expectNoSensitive(paused);
    fail = false;
    expect(boundary.verify('journey-d').path).toBe('verified');
  });

  it('exposes verify as the only journey operation', () => {
    const names = Object.getOwnPropertyNames(IdentityVerificationBoundary.prototype);
    expect(names).toContain('verify');
    expect(names.filter((name) => /override|bypass|skip|force|approve|manual/i.test(name))).toEqual(
      [],
    );
  });

  it('requires a journey id and does not call the provider without one', () => {
    let calls = 0;
    const boundary = new IdentityVerificationBoundary({
      verify: () => {
        calls += 1;
        return { outcome: 'verified' };
      },
    });
    expect(() => boundary.verify('   ')).toThrow('Journey id is required');
    expect(calls).toBe(0);
  });

  it('keeps the rehearsal simulation separate and free of extra provider fields', () => {
    expect(simulateIdentityProviderResponse('verified')).toEqual({ outcome: 'verified' });
    expect(new SimulatedIdentityVerification('unavailable').verify('journey-1')).toEqual({
      outcome: 'unavailable',
    });
    expect(() => simulateIdentityProviderResponse(EMAIL as IdentitySimulationScenario)).toThrow(
      'Unknown identity simulation scenario',
    );
  });
});
