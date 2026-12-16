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

function timeoutException(message = 'The operation was aborted due to timeout') {
  return new DOMException(message, 'TimeoutError');
}

describe('portal timeout and connection errors', () => {
  it('reports a timed-out ledger read without mentioning a payment', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(timeoutException()));
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'TIMEOUT',
      status: 408,
      message: READ_TIMEOUT,
    });
  });

  it('reports a timed-out budget update as a read timeout', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(timeoutException()));
    await expect(
      new ApiClient('/api/v1', 'room-a').updateBudget('Shopping', 5000),
    ).rejects.toMatchObject({ code: 'TIMEOUT', message: READ_TIMEOUT });
  });

  it('reports a timed-out payment as an unknown outcome and keeps the same key', async () => {
    const state = createInitialState();
    const transaction = state.transactions[0];
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce(timeoutException())
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, state, transaction }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetcher);
    const client = new ApiClient('/api/v1', 'room-a');
    await expect(pay(client)).rejects.toMatchObject({ code: 'TIMEOUT', message: PAYMENT_TIMEOUT });
    const retry = await pay(client);
    expect(retry.ok).toBe(true);
    expect(fetcher.mock.calls[0][1].headers['Idempotency-Key']).toBe('same-key');
    expect(fetcher.mock.calls[1][1].headers['Idempotency-Key']).toBe('same-key');
  });

  it('reports a dropped read without mentioning a payment', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: 0,
      message: READ_OFFLINE,
    });
  });

  it('reports a dropped payment as an unknown outcome', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(pay(new ApiClient('/api/v1', 'room-a'))).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      message: PAYMENT_OFFLINE,
    });
  });

  it('treats an abort that is not a timeout as a lost connection', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('The operation was aborted', 'AbortError')),
    );
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      message: READ_OFFLINE,
    });
  });

  it('recognises a timeout wrapped as the cause of a fetch error', async () => {
    const wrapped = new TypeError('fetch failed');
    (wrapped as { cause?: unknown }).cause = timeoutException();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(wrapped));
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: READ_TIMEOUT,
    });
  });

  it('recognises undici header and body timeouts', async () => {
    const headers = new Error('headers timeout');
    (headers as { code?: string }).code = 'UND_ERR_HEADERS_TIMEOUT';
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(headers));
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: READ_TIMEOUT,
    });
    const body = new Error('body timeout');
    body.name = 'BodyTimeoutError';
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(body));
    await expect(pay(new ApiClient('/api/v1', 'room-a'))).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: PAYMENT_TIMEOUT,
    });
  });

  it('aborts a hung portal read with the client timeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: unknown, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          const signal = init?.signal;
          if (!signal) {
            reject(new Error('missing signal'));
            return;
          }
          const fail = () => reject(signal.reason);
          if (signal.aborted) fail();
          else signal.addEventListener('abort', fail, { once: true });
        });
      }),
    );
    await expect(new ApiClient('/api/v1', 'room-a', 30).getState()).rejects.toMatchObject({
      code: 'TIMEOUT',
      status: 408,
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
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<html>gateway timeout</html>', {
          status: 504,
          headers: { 'Content-Type': 'text/html' },
        }),
      ),
    );
    await expect(pay(new ApiClient('/api/v1', 'room-a'))).rejects.toMatchObject({
      code: 'TIMEOUT',
      status: 504,
      message: PAYMENT_TIMEOUT,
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
      json: () => Promise.reject(timeoutException()),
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

  it('uses the timeout copy when a JSON error code is TIMEOUT', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: false,
            error: 'gateway timed out',
            code: 'TIMEOUT',
          }),
          { status: 500 },
        ),
      ),
    );
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'TIMEOUT',
      status: 500,
      message: READ_TIMEOUT,
    });
  });
});
