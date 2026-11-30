import { describe, expect, it } from 'vitest';
import {
  READY_LANDING_MESSAGE,
  REJECTION_LANDING_MESSAGE,
  TEMPORARY_ERROR_COPY,
  isLandingRequestResult,
  presentLandingRequest,
} from './landing-message';

const REJECTION_WORDS = /\brejected\b|\brejection\b|\bdeclined\b|\bdecline\b/i;
const PAYMENT_REJECTION = /Payment declined|Payment not completed|Provider declines payment/i;

function temporaryText(result: 'timeout' | 'unavailable') {
  const message = presentLandingRequest(result);
  return [message.title, message.body, message.guidance, message.detail].filter(Boolean).join(' ');
}

describe('presentLandingRequest', () => {
  it('keeps the declined application on its own message', () => {
    expect(presentLandingRequest('rejected')).toBe(REJECTION_LANDING_MESSAGE);
    expect(REJECTION_LANDING_MESSAGE).toEqual({
      outcome: 'rejected',
      title: 'Application declined',
      body: 'This application was declined. That decision stands for this application.',
      guidance: null,
      detail: null,
    });
    expect(REJECTION_LANDING_MESSAGE.guidance).toBeNull();
  });

  it('shows a temporary error for timeout and never the rejection message', () => {
    const message = presentLandingRequest('timeout');
    expect(message).not.toBe(REJECTION_LANDING_MESSAGE);
    expect(message.outcome).toBe('temporary_error');
    expect(message.title).toBe(TEMPORARY_ERROR_COPY.title);
    expect(message.body).toBe(TEMPORARY_ERROR_COPY.body);
    expect(message.guidance).toBe(TEMPORARY_ERROR_COPY.guidance);
    expect(message.detail).toBe('The landing page request timed out.');
    expect(temporaryText('timeout')).toContain('temporary problem');
    expect(temporaryText('timeout')).toContain('paused');
    expect(temporaryText('timeout')).toContain('try again now, or resume later');
    expect(temporaryText('timeout')).not.toMatch(REJECTION_WORDS);
    expect(temporaryText('timeout')).not.toMatch(PAYMENT_REJECTION);
    expect(message.title).not.toBe(REJECTION_LANDING_MESSAGE.title);
    expect(message.body).not.toBe(REJECTION_LANDING_MESSAGE.body);
  });

  it('uses the same temporary error when the landing page is unavailable', () => {
    const timeout = presentLandingRequest('timeout');
    const unavailable = presentLandingRequest('unavailable');
    expect(unavailable.outcome).toBe('temporary_error');
    expect(unavailable).not.toBe(REJECTION_LANDING_MESSAGE);
    expect(unavailable.title).toBe(timeout.title);
    expect(unavailable.body).toBe(timeout.body);
    expect(unavailable.guidance).toBe(timeout.guidance);
    expect(unavailable.detail).toBe('The landing page is temporarily unavailable.');
    expect(unavailable.detail).not.toBe(timeout.detail);
    expect(temporaryText('unavailable')).not.toMatch(REJECTION_WORDS);
    expect(temporaryText('unavailable')).not.toMatch(PAYMENT_REJECTION);
  });

  it('loads the landing page without an error or a decline', () => {
    expect(presentLandingRequest('ready')).toBe(READY_LANDING_MESSAGE);
    expect(READY_LANDING_MESSAGE.outcome).toBe('ready');
    expect(READY_LANDING_MESSAGE.title).not.toBe(REJECTION_LANDING_MESSAGE.title);
    expect(READY_LANDING_MESSAGE.title).not.toBe(TEMPORARY_ERROR_COPY.title);
  });

  it('does not treat a payment decline as a landing-page result', () => {
    expect(isLandingRequestResult('declined')).toBe(false);
    expect(isLandingRequestResult('rejected')).toBe(true);
    expect(isLandingRequestResult('timeout')).toBe(true);
    expect(isLandingRequestResult('unavailable')).toBe(true);
    expect(isLandingRequestResult('ready')).toBe(true);
  });
});
