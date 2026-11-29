// Domain layer barrel exports
// Meridian banking demo - fictional data only

export type {
  BankState,
  Budget,
  Category,
  PaymentDraft,
  PaymentMethod,
  PaymentResult,
  ProviderId,
  Recipient,
  Scenario,
  Transaction,
  Provider,
} from './model';

export {
  DEMO_DATE,
  RECIPIENTS,
  PROVIDERS,
  createInitialState,
  executePayment,
  getProvider,
  money,
  monthlySpent,
  parseAmount,
  updateBudget,
  validatePayment,
} from './model';

export { STORAGE_KEY, loadState, saveState } from './storage';
export type { LoadStateResult } from './storage';

export {
  ACCOUNT_PRODUCTS,
  CUSTOMER_COPY,
  MAX_IDENTITY_ATTEMPTS,
  createApplication,
  customerRecovery,
  diagnosticPayload,
  isIsoDateTime,
  isTemporaryCode,
  redactDiagnostic,
  runIdentityCheck,
  supportCause,
} from './account-opening';
export type {
  AccountApplication,
  AccountProduct,
  DiagnosticCode,
  DiagnosticEvent,
  DiagnosticSource,
  IdentityCheckResult,
  IdentityScenario,
  RecoveryPhase,
} from './account-opening';
export {
  ACCOUNT_OPENING_STORAGE_KEY,
  AccountApplicationSchema,
  loadAccountApplication,
  saveAccountApplication,
} from './account-opening-storage';
export type { LoadApplicationResult } from './account-opening-storage';
