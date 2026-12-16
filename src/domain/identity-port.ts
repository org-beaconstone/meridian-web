// Provider port for identity verification.
// The simulation that produces rehearsal responses lives in identity-simulation.ts.

export interface IdentityProviderResponse {
  outcome?: unknown;
  status?: unknown;
}

/**
 * Asks an identity verification provider for a result.
 * The journey id is an opaque correlation key. This port has no manual decision method.
 */
export interface IdentityVerificationPort {
  verify(journeyId: string): IdentityProviderResponse;
}
