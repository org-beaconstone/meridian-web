import { describe, it, expect, beforeEach } from 'vitest';
import {
  CUSTOMER_COPY,
  MAX_IDENTITY_ATTEMPTS,
  createApplication,
  customerRecovery,
  diagnosticPayload,
  isTemporaryCode,
  redactDiagnostic,
  runIdentityCheck,
  type AccountApplication,
} from './account-opening';
import {
  ACCOUNT_OPENING_STORAGE_KEY,
  loadAccountApplication,
  saveAccountApplication,
} from './account-opening-storage';

const NOW = '2026-09-18T09:00:00.000Z';
const LATER = '2026-09-18T09:05:00.000Z';
const ID = '6b9f1c2e-7a10-4d55-8e3a-1c2b3d4e5f60';

function draft(product: 'everyday' | 'saver' = 'everyday', id = ID) {
  const application = createApplication(product, id, NOW);
  if (!application) throw new Error('expected draft');
  return application;
}

let mockStorage: Record<string, string> = {};
const mockLocalStorage = {
  getItem: (key: string) => mockStorage[key] || null,
  setItem: (key: string, value: string) => {
    mockStorage[key] = value;
  },
  removeItem: (key: string) => {
    delete mockStorage[key];
  },
  clear: () => {
    mockStorage = {};
  },
  get length() {
    return Object.keys(mockStorage).length;
  },
  key: (index: number) => Object.keys(mockStorage)[index] || null,
};

describe('account opening identity recovery', () => {
  beforeEach(() => {
    mockStorage = {};
    global.localStorage = mockLocalStorage as unknown as Storage;
  });

  it('treats a landing-page timeout as temporary and keeps the application', () => {
    const result = runIdentityCheck(draft('saver'), 'landing_timeout', LATER);
    expect(result.status).toBe('checked');
    expect(result.application.phase).toBe('timed_out');
    expect(result.application.id).toBe(ID);
    expect(result.application.product).toBe('saver');
    expect(result.application.attempt).toBe(1);
    expect(result.diagnostic).toEqual({
      code: 'LANDING_TIMEOUT',
      source: 'landing',
      applicationRef: ID,
      attempt: 1,
      occurredAt: LATER,
    });
    expect(customerRecovery(result.application.phase)).toBe('temporary');
    expect(isTemporaryCode('LANDING_TIMEOUT')).toBe(true);
  });

  it('uses a distinct code when the identity service times out', () => {
    const landing = runIdentityCheck(draft(), 'landing_timeout', LATER);
    const identity = runIdentityCheck(draft(), 'identity_timeout', LATER);
    expect(landing.diagnostic?.code).toBe('LANDING_TIMEOUT');
    expect(identity.diagnostic?.code).toBe('IDENTITY_TIMEOUT');
    expect(identity.diagnostic?.source).toBe('identity');
    expect(customerRecovery(landing.application.phase)).toBe(
      customerRecovery(identity.application.phase),
    );
    expect(landing.diagnostic?.code).not.toBe(identity.diagnostic?.code);
  });

  it('resumes a timeout by running the check again on the same application', () => {
    const timedOut = runIdentityCheck(draft('saver'), 'identity_timeout', LATER).application;
    const resumed = runIdentityCheck(timedOut, 'ready', '2026-09-18T09:10:00.000Z');
    expect(resumed.status).toBe('checked');
    expect(resumed.application.id).toBe(timedOut.id);
    expect(resumed.application.product).toBe('saver');
    expect(resumed.application.phase).toBe('verified');
    expect(resumed.application.attempt).toBe(2);
    expect(resumed.diagnostic?.code).toBe('IDENTITY_READY');
  });

  it('keeps a genuine rejection terminal', () => {
    const rejected = runIdentityCheck(draft(), 'rejected', LATER).application;
    expect(rejected.phase).toBe('rejected');
    expect(customerRecovery(rejected.phase)).toBe('rejected');
    for (const scenario of ['ready', 'landing_timeout', 'identity_timeout', 'rejected'] as const) {
      const again = runIdentityCheck(rejected, scenario, '2026-09-18T09:10:00.000Z');
      expect(again).toMatchObject({ status: 'unchanged', reason: 'rejection_stands' });
      expect(again.application).toBe(rejected);
    }
  });

  it('does not turn a completed check back into a timeout or a rejection', () => {
    const verified = runIdentityCheck(draft(), 'ready', LATER).application;
    const again = runIdentityCheck(verified, 'landing_timeout', '2026-09-18T09:10:00.000Z');
    expect(again.reason).toBe('verification_stands');
    expect(again.application.phase).toBe('verified');
  });

  it('leaves the attempt count unchanged when the outcome is invalid', () => {
    const application = draft();
    const result = runIdentityCheck(application, 'skipped' as unknown as 'ready', LATER);
    expect(result.reason).toBe('invalid_scenario');
    expect(result.application).toBe(application);
  });

  it('stops at the attempt bound without converting a timeout into a rejection', () => {
    let application = draft();
    for (let attempt = 0; attempt < MAX_IDENTITY_ATTEMPTS; attempt += 1) {
      application = runIdentityCheck(application, 'landing_timeout', LATER).application;
    }
    expect(application.phase).toBe('timed_out');
    expect(application.attempt).toBe(MAX_IDENTITY_ATTEMPTS);
    const blocked = runIdentityCheck(application, 'rejected', '2026-09-18T10:00:00.000Z');
    expect(blocked.reason).toBe('attempt_limit');
    expect(blocked.application.phase).toBe('timed_out');
    expect(blocked.application.attempt).toBe(MAX_IDENTITY_ATTEMPTS);
  });

  it('drops identity and personal data from diagnostics', () => {
    const clean = redactDiagnostic({
      code: 'IDENTITY_TIMEOUT',
      source: 'identity',
      applicationRef: ID,
      attempt: 2,
      occurredAt: LATER,
      name: 'Alex Morgan',
      email: 'alex@example.com',
      documentNumber: 'AB123456',
      dateOfBirth: '1990-01-01',
      address: '1 Demo Street',
    });
    expect(clean).toEqual({
      code: 'IDENTITY_TIMEOUT',
      source: 'identity',
      applicationRef: ID,
      attempt: 2,
      occurredAt: LATER,
    });
    expect(diagnosticPayload(clean as NonNullable<typeof clean>)).not.toMatch(
      /Alex|example.com|AB123456|1990-01-01|Demo Street/,
    );
    expect(redactDiagnostic({ ...clean, applicationRef: 'alex@example.com' })).toBeNull();
    expect(redactDiagnostic({ ...clean, source: 'landing' })).toBeNull();
  });

  it('uses different customer copy for a timeout and a rejection', () => {
    expect(CUSTOMER_COPY.timeoutTitle).not.toBe(CUSTOMER_COPY.rejectionTitle);
    expect(CUSTOMER_COPY.timeoutBody.toLowerCase()).toContain('temporary');
    expect(CUSTOMER_COPY.timeoutBody.toLowerCase()).toContain('not been declined');
    expect(CUSTOMER_COPY.rejectionBody.toLowerCase()).toContain('result stands');
    expect(CUSTOMER_COPY.retention.toLowerCase()).not.toContain('passport');
  });

  it('round-trips a timeout and clears a record that contains personal data', () => {
    const application = runIdentityCheck(draft('saver'), 'landing_timeout', LATER).application;
    expect(saveAccountApplication(application)).toBe(true);
    expect(loadAccountApplication()).toEqual({ application, warning: null });

    const tainted = {
      ...application,
      email: 'alex@example.com',
      lastDiagnostic: { ...application.lastDiagnostic, name: 'Alex Morgan' },
    };
    mockStorage[ACCOUNT_OPENING_STORAGE_KEY] = JSON.stringify(tainted);
    const loaded = loadAccountApplication();
    expect(loaded.application).toBeNull();
    expect(loaded.warning).toMatch(/cleared/i);
    expect(mockStorage[ACCOUNT_OPENING_STORAGE_KEY]).toBeUndefined();
  });

  it('refuses to store a timeout labelled as a rejection', () => {
    const application = runIdentityCheck(draft(), 'landing_timeout', LATER).application;
    const mislabeled: AccountApplication = {
      ...application,
      phase: 'rejected',
    };
    expect(saveAccountApplication(mislabeled)).toBe(false);
  });
});
