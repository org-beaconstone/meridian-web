import { z } from 'zod';
import { type AccountApplication, isIsoDateTime } from './account-opening';

export const ACCOUNT_OPENING_STORAGE_KEY = 'meridian_account_opening';

const DiagnosticSchema = z
  .object({
    code: z.enum(['LANDING_TIMEOUT', 'IDENTITY_TIMEOUT', 'IDENTITY_REJECTED', 'IDENTITY_READY']),
    source: z.enum(['landing', 'identity']),
    applicationRef: z.string().uuid(),
    attempt: z.number().int().positive().max(100),
    occurredAt: z.string().refine(isIsoDateTime, 'Invalid timestamp'),
  })
  .strict();

export const AccountApplicationSchema = z
  .object({
    version: z.literal(1),
    id: z.string().uuid(),
    product: z.enum(['everyday', 'saver']),
    phase: z.enum(['draft', 'timed_out', 'rejected', 'verified']),
    attempt: z.number().int().nonnegative().max(100),
    updatedAt: z.string().refine(isIsoDateTime, 'Invalid timestamp'),
    lastDiagnostic: DiagnosticSchema.nullable(),
  })
  .strict()
  .refine(
    (application) =>
      application.lastDiagnostic === null ||
      application.lastDiagnostic.applicationRef === application.id,
    'Diagnostic reference must match the application',
  )
  .refine((application) => {
    const diagnostic = application.lastDiagnostic;
    if (application.phase === 'draft') return diagnostic === null && application.attempt === 0;
    if (!diagnostic || diagnostic.attempt !== application.attempt) return false;
    if (application.phase === 'timed_out') {
      return diagnostic.code === 'LANDING_TIMEOUT' || diagnostic.code === 'IDENTITY_TIMEOUT';
    }
    if (application.phase === 'rejected') return diagnostic.code === 'IDENTITY_REJECTED';
    return diagnostic.code === 'IDENTITY_READY';
  }, 'Outcome does not match the saved phase');

export interface LoadApplicationResult {
  application: AccountApplication | null;
  warning: string | null;
}

function clearStoredApplication(): void {
  localStorage.removeItem(ACCOUNT_OPENING_STORAGE_KEY);
}

export function loadAccountApplication(): LoadApplicationResult {
  try {
    const stored = localStorage.getItem(ACCOUNT_OPENING_STORAGE_KEY);
    if (!stored) return { application: null, warning: null };
    let data: unknown;
    try {
      data = JSON.parse(stored);
    } catch {
      clearStoredApplication();
      return {
        application: null,
        warning:
          'Saved application could not be read, so it was cleared. No identity details are stored.',
      };
    }
    const result = AccountApplicationSchema.safeParse(data);
    if (!result.success) {
      clearStoredApplication();
      return {
        application: null,
        warning:
          'Saved application could not be read, so it was cleared. No identity details are stored.',
      };
    }
    return { application: result.data, warning: null };
  } catch {
    return {
      application: null,
      warning: 'Saved application could not be read. No identity details are stored.',
    };
  }
}

export function saveAccountApplication(application: AccountApplication | null): boolean {
  try {
    if (application === null) {
      clearStoredApplication();
      return true;
    }
    const result = AccountApplicationSchema.safeParse(application);
    if (!result.success) return false;
    localStorage.setItem(ACCOUNT_OPENING_STORAGE_KEY, JSON.stringify(result.data));
    return true;
  } catch {
    return false;
  }
}
