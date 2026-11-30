import { describe, expect, it } from 'vitest';
import {
  LANDING_REJECTION_MESSAGE,
  LANDING_TEMPORARY_MESSAGE,
  isLandingRequestResult,
  isTemporaryLandingResult,
  landingCustomerMessage,
  temporaryCopyIncludesRejection,
} from './landing-request';

const DECISION_WORDS = /\brejected\b|\brejection\b|\bdeclined\b|\bdecline\b|\bdenied\b|\bdenial\b/i;
const PAYMENT_REJECTION = /payment not completed|payment declined/i;

function visibleText(message: NonNullable<ReturnType<typeof landingCustomerMessage>>) {
  return `${message.title} ${message.body} ${message.guidance ?? ''}`;
}

describe('landingCustomerMessage', () => {
  it('shows nothing when the landing page loads', () => {
    expect(landingCustomerMessage('ready')).toBeNull();
  });

  it('uses one temporary message for timeout and unavailable, never the rejection', () => {
    const timeout = landingCustomerMessage('timeout');
    const unavailable = landingCustomerMessage('unavailable');

    expect(timeout).toBe(LANDING_TEMPORARY_MESSAGE);
    expect(unavailable).toBe(timeout);
    expect(timeout).not.toBe(LANDING_REJECTION_MESSAGE);
    expect(timeout?.kind).toBe('temporary');
    expect(visibleText(timeout!)).toContain('temporary problem');
    expect(visibleText(timeout!)).toContain('paused');
    expect(timeout?.guidance).toBe('Try again now, or resume later.');
    expect(visibleText(timeout!)).not.toMatch(DECISION_WORDS);
    expect(visibleText(timeout!)).not.toMatch(PAYMENT_REJECTION);
    expect(temporaryCopyIncludesRejection(timeout!)).toBe(false);
    expect(visibleText(timeout!)).not.toContain(LANDING_REJECTION_MESSAGE.title);
    expect(visibleText(timeout!)).not.toContain(LANDING_REJECTION_MESSAGE.body);
  });

  it('keeps the rejection outcome on its own message', () => {
    const rejected = landingCustomerMessage('rejected');
    expect(rejected).toBe(LANDING_REJECTION_MESSAGE);
    expect(rejected?.kind).toBe('rejected');
    expect(rejected?.guidance).toBeNull();
    expect(visibleText(rejected!)).toContain('Request declined');
    expect(visibleText(rejected!)).toContain('That decision stands');
    expect(visibleText(rejected!)).not.toContain(LANDING_TEMPORARY_MESSAGE.title);
    expect(visibleText(rejected!)).not.toContain('temporary problem');
    expect(visibleText(rejected!)).not.toContain('resume later');
    expect(visibleText(rejected!)).not.toMatch(PAYMENT_REJECTION);
  });

  it('treats only timeout and unavailable as the temporary path', () => {
    expect(isTemporaryLandingResult('timeout')).toBe(true);
    expect(isTemporaryLandingResult('unavailable')).toBe(true);
    expect(isTemporaryLandingResult('rejected')).toBe(false);
    expect(isTemporaryLandingResult('ready')).toBe(false);
    expect(isLandingRequestResult('timeout')).toBe(true);
    expect(isLandingRequestResult('unavailable')).toBe(true);
    expect(isLandingRequestResult('rejected')).toBe(true);
    expect(isLandingRequestResult('ready')).toBe(true);
    expect(isLandingRequestResult('declined')).toBe(false);
    expect(isLandingRequestResult('identity_timeout')).toBe(false);
  });
});
