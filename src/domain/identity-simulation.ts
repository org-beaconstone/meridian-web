import type { IdentityProviderResponse, IdentityVerificationPort } from './identity-port';

export type IdentitySimulationScenario = 'verified' | 'rejected' | 'timeout' | 'unavailable';

const SCENARIOS = new Set<IdentitySimulationScenario>([
  'verified',
  'rejected',
  'timeout',
  'unavailable',
]);

/**
 * Rehearsal-only identity result. Returns the scenario signal and nothing else.
 */
export function simulateIdentityProviderResponse(
  scenario: IdentitySimulationScenario,
): IdentityProviderResponse {
  if (!SCENARIOS.has(scenario)) {
    throw new Error('Unknown identity simulation scenario');
  }
  return { outcome: scenario };
}

/** In-memory port used by the rehearsal. It does not call an external identity service. */
export class SimulatedIdentityVerification implements IdentityVerificationPort {
  constructor(private readonly scenario: IdentitySimulationScenario) {}

  verify(_journeyId: string): IdentityProviderResponse {
    return simulateIdentityProviderResponse(this.scenario);
  }
}
