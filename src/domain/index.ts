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

export type {
  IdentityDiagnosticSink,
  IdentityPauseDiagnostic,
  IdentityVerificationDecision,
  PausedIdentityDecision,
  RejectedIdentityDecision,
  VerifiedIdentityDecision,
} from './identity';

export type { IdentityProviderResponse, IdentityVerificationPort } from './identity-port';
export type { IdentitySimulationScenario } from './identity-simulation';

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
  IDENTITY_PAUSE_DIAGNOSTIC_EVENT,
  IDENTITY_PAUSE_DIAGNOSTIC_KEYS,
  IdentityVerificationBoundary,
  createIdentityPauseDiagnostic,
  isSafeIdentityPauseDiagnostic,
  mapIdentityProviderResponse,
  mapIdentityTransportFailure,
  safeJourneyId,
} from './identity';
export {
  simulateIdentityProviderResponse,
  SimulatedIdentityVerification,
} from './identity-simulation';
