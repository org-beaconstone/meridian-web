import type { BankState, Category, Scenario, Transaction } from './model';
import { BankStateSchema } from './storage';
export class ApiFailure extends Error {
  constructor(
    message: string,
    public code = 'NETWORK_ERROR',
    public status = 0,
  ) {
    super(message);
  }
}
export type PaymentReply =
  | { ok: true; state: BankState; transaction: Transaction }
  | { ok: false; error: string; code: string; paymentId?: string };

const REQUEST_TIMEOUT_MS = 15000;
const READ_TIMEOUT_MESSAGE = 'The request timed out before a response arrived. Try again.';
const PAYMENT_TIMEOUT_MESSAGE =
  'The payment request timed out. The outcome may be unknown. Retry the same payment, not a new one.';
const READ_CONNECTION_MESSAGE = 'API connection lost. Check connectivity and try again.';
const PAYMENT_CONNECTION_MESSAGE =
  'API connection lost. The payment outcome may be unknown. Retry the same payment, not a new one.';

function isTimeoutError(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== 'object' || depth > 4) return false;
  const record = error as { name?: unknown; message?: unknown; code?: unknown; cause?: unknown };
  const name = typeof record.name === 'string' ? record.name : '';
  const message = typeof record.message === 'string' ? record.message : '';
  const code = record.code;
  if (
    name === 'TimeoutError' ||
    name === 'ConnectTimeoutError' ||
    name === 'HeadersTimeoutError' ||
    name === 'BodyTimeoutError'
  )
    return true;
  if (
    code === 'TIMEOUT_ERR' ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    code === 'UND_ERR_HEADERS_TIMEOUT' ||
    code === 'UND_ERR_BODY_TIMEOUT'
  )
    return true;
  if ((name === 'AbortError' || name === 'DOMException') && /timeout/i.test(message)) return true;
  return isTimeoutError(record.cause, depth + 1);
}

function isPaymentPath(path: string): boolean {
  return path === '/payments' || path.startsWith('/payments/');
}

function transportFailure(path: string, kind: 'timeout' | 'offline', status: number): ApiFailure {
  const payment = isPaymentPath(path);
  if (kind === 'timeout') {
    return new ApiFailure(
      payment ? PAYMENT_TIMEOUT_MESSAGE : READ_TIMEOUT_MESSAGE,
      'TIMEOUT',
      status,
    );
  }
  return new ApiFailure(
    payment ? PAYMENT_CONNECTION_MESSAGE : READ_CONNECTION_MESSAGE,
    'NETWORK_ERROR',
    status,
  );
}

export class ApiClient {
  constructor(
    private baseUrl: string,
    private sessionId: string,
    private timeoutMs = REQUEST_TIMEOUT_MS,
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }
  private async request(
    method: string,
    path: string,
    body?: unknown,
    extra?: Record<string, string>,
  ): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-Rehearsal-Session': this.sessionId,
          ...extra,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (isTimeoutError(error)) throw transportFailure(path, 'timeout', 408);
      throw transportFailure(path, 'offline', 0);
    }
    const timedOut = response.status === 408 || response.status === 504;
    const gatewayDown = response.status === 502 || response.status === 503;
    let value: unknown;
    try {
      value = await response.json();
    } catch (error) {
      if (isTimeoutError(error))
        throw transportFailure(path, 'timeout', timedOut ? response.status : 408);
      if (timedOut) throw transportFailure(path, 'timeout', response.status);
      if (gatewayDown) throw transportFailure(path, 'offline', response.status);
      throw new ApiFailure(
        'Invalid API response. Check connectivity before retrying.',
        'INVALID_RESPONSE',
        response.status,
      );
    }
    if (!value || typeof value !== 'object') {
      if (timedOut) throw transportFailure(path, 'timeout', response.status);
      throw new ApiFailure('Invalid API response', 'INVALID_RESPONSE');
    }
    const result = value as Record<string, unknown>;
    if (!response.ok) {
      const serverError = typeof result.error === 'string' ? result.error : '';
      const serverCode = typeof result.code === 'string' ? result.code : '';
      if (timedOut || serverCode === 'TIMEOUT')
        throw transportFailure(path, 'timeout', response.status || 408);
      throw new ApiFailure(
        serverError || `API returned ${response.status}`,
        serverCode || 'HTTP_ERROR',
        response.status,
      );
    }
    return result;
  }
  async getState(): Promise<BankState> {
    const result = BankStateSchema.safeParse(await this.request('GET', '/state'));
    if (!result.success)
      throw new ApiFailure('API returned invalid bank state', 'INVALID_RESPONSE');
    return result.data;
  }
  async submitPayment(
    recipientId: string,
    amountMinor: number,
    method: 'card' | 'bank',
    note: string,
    scenario: Scenario,
    key: string,
  ): Promise<PaymentReply> {
    const result = await this.request(
      'POST',
      '/payments',
      { recipientId, amountMinor, method, note, scenario },
      { 'Idempotency-Key': key },
    );
    if (result.ok !== true)
      return {
        ok: false,
        error: String(result.error || 'Payment awaiting confirmation'),
        code: String(result.code || 'PAYMENT_PENDING'),
        paymentId: typeof result.paymentId === 'string' ? result.paymentId : undefined,
      };
    const state = BankStateSchema.parse(result.state);
    const candidate = result.transaction as Partial<Transaction> | undefined;
    const transaction = state.transactions.find((item) => item.id === candidate?.id);
    if (!transaction || transaction.status !== 'completed')
      throw new ApiFailure('Payment receipt missing from ledger', 'INVALID_RESPONSE');
    return { ok: true, state, transaction };
  }
  async updateBudget(category: Category, limitMinor: number) {
    return this.mutate('PATCH', '/budgets', { category, limitMinor });
  }
  async reset() {
    return this.mutate('POST', '/reset');
  }
  private async mutate(method: string, path: string, body?: unknown) {
    const value = await this.request(method, path, body);
    if (value.ok !== true) throw new ApiFailure('API mutation failed');
    return { ok: true as const, state: BankStateSchema.parse(value.state) };
  }
}
export function getApiBaseUrl(): string {
  return import.meta.env.VITE_API_BASE_URL || '';
}
export function isConnectedMode(): boolean {
  return Boolean(getApiBaseUrl());
}
