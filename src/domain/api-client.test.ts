import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiFailure } from './api-client';
import { createInitialState } from './model';
afterEach(() => vi.unstubAllGlobals());
describe('connected API contract', () => {
  it('sends room and preserved idempotency key and validates receipt', async () => {
    const state = createInitialState(),
      transaction = state.transactions[0];
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true, state, transaction }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetcher);
    const result = await new ApiClient('/api/v1', 'room-a').submitPayment(
      'birch-bloom',
      3500,
      'card',
      '',
      'success',
      'same-key',
    );
    expect(result.ok).toBe(true);
    expect(fetcher.mock.calls[0][1].headers).toMatchObject({
      'X-Rehearsal-Session': 'room-a',
      'Idempotency-Key': 'same-key',
    });
  });
  it('preserves pending outcome instead of fabricating receipt', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: false,
            code: 'PAYMENT_PENDING',
            error: 'Pending',
            paymentId: 'intent-1',
          }),
          { status: 202 },
        ),
      ),
    );
    expect(
      await new ApiClient('/api/v1', 'room-a').submitPayment(
        'birch-bloom',
        3500,
        'card',
        '',
        'success',
        'same-key',
      ),
    ).toMatchObject({ ok: false, code: 'PAYMENT_PENDING', paymentId: 'intent-1' });
  });
  it('rejects invalid state and retains HTTP errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ state: createInitialState() }), { status: 200 }),
        ),
    );
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toThrow(
      'invalid bank state',
    );
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ ok: false, error: 'Different payload', code: 'HTTP_409' }),
            { status: 409 },
          ),
        ),
    );
    await expect(new ApiClient('/api/v1', 'room-a').reset()).rejects.toMatchObject({
      status: 409,
      code: 'HTTP_409',
    });
  });
  it('never fabricates local success on lost response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    const failure = await new ApiClient('/api/v1', 'room-a')
      .reset()
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiFailure);
    expect(failure).toMatchObject({
      code: 'NETWORK_ERROR',
      status: 0,
      message: 'API connection lost. Check connectivity and try again.',
    });
    expect((failure as ApiFailure).message).not.toMatch(/payment/i);
  });
});

const READ_TIMEOUT = 'The request timed out before a response arrived. Try again.';
const PAYMENT_TIMEOUT =
  'The payment request timed out. The outcome may be unknown. Retry the same payment, not a new one.';
const READ_OFFLINE = 'API connection lost. Check connectivity and try again.';
const PAYMENT_OFFLINE =
  'API connection lost. The payment outcome may be unknown. Retry the same payment, not a new one.';

function pay(client: ApiClient, key = 'same-key') {
  return client.submitPayment('birch-bloom', 3500, 'card', '', 'success', key);
}

describe('portal timeout and connection errors', () => {
  it('reports a timed-out ledger read without mentioning a payment', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValue(
          new DOMException('The operation was aborted due to timeout', 'TimeoutError'),
        ),
    );
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'TIMEOUT',
      status: 408,
      message: READ_TIMEOUT,
    });
  });

  it('reports a timed-out payment as an unknown outcome and keeps the same key', async () => {
    const state = createInitialState();
    const transaction = state.transactions[0];
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce(
        new DOMException('The operation was aborted due to timeout', 'TimeoutError'),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, state, transaction }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetcher);
    const client = new ApiClient('/api/v1', 'room-a');
    await expect(pay(client)).rejects.toMatchObject({ code: 'TIMEOUT', message: PAYMENT_TIMEOUT });
    const retry = await pay(client);
    expect(retry.ok).toBe(true);
    expect(fetcher.mock.calls.map((call) => call[1].headers['Idempotency-Key'])).toEqual([
      'same-key',
      'same-key',
    ]);
  });

  it('classifies a hung request aborted by the client timeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(init.signal?.reason);
          });
        });
      }),
    );
    await expect(
      new ApiClient('/api/v1', 'room-a', 20).updateBudget('Shopping', 90000),
    ).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: READ_TIMEOUT,
    });
  });

  it('reports a dropped connection as offline, and mentions a payment only for a payment', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      message: READ_OFFLINE,
    });
    await expect(pay(new ApiClient('/api/v1', 'room-a'))).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      message: PAYMENT_OFFLINE,
    });
  });

  it('does not treat a non-timeout abort as a timeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('The operation was aborted', 'AbortError')),
    );
    await expect(new ApiClient('/api/v1', 'room-a').reset()).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      message: READ_OFFLINE,
    });
  });

  it('follows a wrapped timeout cause', async () => {
    const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    const wrapped = new TypeError('fetch failed');
    (wrapped as { cause?: unknown }).cause = timeout;
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(wrapped));
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: READ_TIMEOUT,
    });
  });

  it('reads an HTML gateway timeout as a timeout, not an invalid response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<html>gateway timeout</html>', {
          status: 504,
          headers: { 'Content-Type': 'text/html' },
        }),
      ),
    );
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'TIMEOUT',
      status: 504,
      message: READ_TIMEOUT,
    });
  });

  it('does not report a JSON gateway timeout as a decline or a lost connection', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: false,
            error: 'Payment declined by provider',
            code: 'DECLINED',
          }),
          { status: 504 },
        ),
      ),
    );
    await expect(pay(new ApiClient('/api/v1', 'room-a'))).rejects.toMatchObject({
      code: 'TIMEOUT',
      status: 504,
      message: PAYMENT_TIMEOUT,
    });
  });

  it('uses the timeout copy when the body itself times out', async () => {
    const response = {
      ok: false,
      status: 200,
      json: () =>
        Promise.reject(
          new DOMException('The operation was aborted due to timeout', 'TimeoutError'),
        ),
    } as unknown as Response;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: READ_TIMEOUT,
    });
  });

  it('treats a non-JSON 502 or 503 as a lost connection', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>bad gateway</html>', { status: 502 })),
    );
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: 502,
      message: READ_OFFLINE,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>unavailable</html>', { status: 503 })),
    );
    await expect(pay(new ApiClient('/api/v1', 'room-a'))).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: 503,
      message: PAYMENT_OFFLINE,
    });
  });

  it('keeps a JSON gateway error that is not a timeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: false, error: 'Upstream reset', code: 'BAD_GATEWAY' }), {
          status: 502,
        }),
      ),
    );
    await expect(new ApiClient('/api/v1', 'room-a').reset()).rejects.toMatchObject({
      status: 502,
      code: 'BAD_GATEWAY',
      message: 'Upstream reset',
    });
  });
});
