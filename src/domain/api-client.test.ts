import http from 'node:http';
import type { Socket } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from './api-client';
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
    await expect(new ApiClient('/api/v1', 'room-a').reset()).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: 0,
      message: 'API connection lost. Check connectivity and try again.',
    });
  });
  it('reports a timed-out read as a timeout, not a lost payment', async () => {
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
      message: 'The request timed out before a response arrived. Try again.',
    });
  });
  it('follows a wrapped timeout cause', async () => {
    const cause = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    const wrapped = new TypeError('fetch failed', { cause });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(wrapped));
    await expect(
      new ApiClient('/api/v1', 'room-a').updateBudget('Shopping', 90000),
    ).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: 'The request timed out before a response arrived. Try again.',
    });
  });
  it('keeps the same payment retry guidance when a payment times out', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValue(
          new DOMException('The operation was aborted due to timeout', 'TimeoutError'),
        ),
    );
    await expect(
      new ApiClient('/api/v1', 'room-a').submitPayment(
        'birch-bloom',
        3500,
        'card',
        '',
        'success',
        'same-key',
      ),
    ).rejects.toMatchObject({
      code: 'TIMEOUT',
      message:
        'The payment request timed out. The outcome may be unknown. Retry the same payment, not a new one.',
    });
  });
  it('reads an HTML gateway timeout as a timeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<html>504 Gateway Time-out</html>', {
          status: 504,
          headers: { 'Content-Type': 'text/html' },
        }),
      ),
    );
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'TIMEOUT',
      status: 504,
      message: 'The request timed out before a response arrived. Try again.',
    });
  });
  it('rewrites a generic gateway timeout on a payment to the payment timeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: false,
            error: 'The request timed out before a response arrived. Try again.',
            code: 'TIMEOUT',
          }),
          { status: 504 },
        ),
      ),
    );
    await expect(
      new ApiClient('/api/v1', 'room-a').submitPayment(
        'birch-bloom',
        3500,
        'card',
        '',
        'success',
        'same-key',
      ),
    ).rejects.toMatchObject({
      code: 'TIMEOUT',
      status: 504,
      message:
        'The payment request timed out. The outcome may be unknown. Retry the same payment, not a new one.',
    });
  });
  it('preserves a timeout message supplied for a ledger read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: false,
            error: 'The service timed out before it could respond. Try again.',
            code: 'TIMEOUT',
          }),
          { status: 504 },
        ),
      ),
    );
    await expect(new ApiClient('/api/v1', 'room-a').reset()).rejects.toMatchObject({
      status: 504,
      code: 'TIMEOUT',
      message: 'The service timed out before it could respond. Try again.',
    });
  });
  it('reads a gateway connection failure as a lost connection', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response('Bad Gateway', { status: 502, headers: { 'Content-Type': 'text/plain' } }),
        ),
    );
    await expect(new ApiClient('/api/v1', 'room-a').getState()).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: 502,
      message: 'API connection lost. Check connectivity and try again.',
    });
  });
  it('keeps a dropped payment connection distinct from a timeout', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    await expect(
      new ApiClient('/api/v1', 'room-a').submitPayment(
        'birch-bloom',
        3500,
        'card',
        '',
        'success',
        'same-key',
      ),
    ).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: 0,
      message:
        'API connection lost. The payment outcome may be unknown. Retry the same payment, not a new one.',
    });
  });
  it('classifies a real client timeout without calling it a lost payment', async () => {
    const sockets = new Set<Socket>();
    const server = http.createServer(() => {});
    server.on('connection', (socket) => sockets.add(socket));
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind');
    try {
      await expect(
        new ApiClient(`http://127.0.0.1:${address.port}`, 'room-a', 40).getState(),
      ).rejects.toMatchObject({
        code: 'TIMEOUT',
        status: 408,
        message: 'The request timed out before a response arrived. Try again.',
      });
      await expect(
        new ApiClient(`http://127.0.0.1:${address.port}`, 'room-a', 40).submitPayment(
          'birch-bloom',
          3500,
          'card',
          '',
          'success',
          'same-key',
        ),
      ).rejects.toMatchObject({
        code: 'TIMEOUT',
        message:
          'The payment request timed out. The outcome may be unknown. Retry the same payment, not a new one.',
      });
    } finally {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });
  it('keeps a JSON service error that is not a timeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ ok: false, error: 'Provider unavailable', code: 'UNAVAILABLE' }),
          {
            status: 503,
          },
        ),
      ),
    );
    await expect(new ApiClient('/api/v1', 'room-a').reset()).rejects.toMatchObject({
      status: 503,
      code: 'UNAVAILABLE',
      message: 'Provider unavailable',
    });
  });
});
