/**
 * Supabase Edge Function invoker for the runner app — the user-JWT variant,
 * copied from `apps/vendor-pwa/src/lib/edge.ts` (03-CONTRACT.md §4: the
 * three-tier rule puts a provider secret behind an Edge Function, never in the
 * app). The runner app holds no provider secret and no service-role key.
 * `bank-resolve` is the only function this app calls; it needs
 * `PAYSTACK_SECRET_KEY`, which lives in the function's own env.
 *
 *   const banks = await invokeEdgeFunction<BankListResult>('bank-resolve', undefined, { method: 'GET' });
 *   const r = await invokeEdgeFunction<ResolveResult>('bank-resolve', { bank_code, account_number });
 *
 * Throws `EdgeFunctionError`: `unauthenticated` (no session), `http` (non-2xx,
 * with `status`/`body`), `network`, `timeout`, `invalid_name`. A function that
 * answers `{ configured: false }` is the provider's own truthful "not
 * configured" state — render it, never fake success.
 */
import 'server-only';

import { createServerClient } from '@errand/api-client/server';

export type EdgeErrorCode = 'unauthenticated' | 'invalid_name' | 'http' | 'network' | 'timeout';

export class EdgeFunctionError extends Error {
  readonly code: EdgeErrorCode;
  readonly status: number | undefined;
  readonly body: unknown;

  constructor(
    message: string,
    code: EdgeErrorCode,
    extra: { status?: number; body?: unknown } = {},
  ) {
    super(message);
    this.name = 'EdgeFunctionError';
    this.code = code;
    this.status = extra.status;
    this.body = extra.body;
  }
}

export interface InvokeEdgeOptions {
  method?: 'POST' | 'GET';
  /** Abort after this many ms (default 15 000). */
  timeoutMs?: number;
  /** Extra request headers; `Authorization`, `apikey` and `Content-Type` are set for you. */
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

const NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

export async function invokeEdgeFunction<TResponse = unknown>(
  name: string,
  body: unknown = {},
  options: InvokeEdgeOptions = {},
): Promise<TResponse> {
  if (!NAME_RE.test(name)) {
    throw new EdgeFunctionError(`Invalid edge function name "${name}".`, 'invalid_name');
  }

  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!baseUrl || !anonKey) {
    throw new EdgeFunctionError('Supabase is not configured on this server.', 'network');
  }

  const sb = await createServerClient();
  const {
    data: { session },
  } = await sb.auth.getSession();
  const token = session?.access_token;
  if (!token) {
    throw new EdgeFunctionError('Your session has expired. Sign in again.', 'unauthenticated');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);
  const abortFromCaller = () => controller.abort();
  options.signal?.addEventListener('abort', abortFromCaller, { once: true });

  const method = options.method ?? 'POST';
  let response: Response;
  try {
    response = await fetch(`${baseUrl.replace(/\/+$/, '')}/functions/v1/${name}`, {
      method,
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${token}`,
        apikey: anonKey,
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      },
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
    });
  } catch {
    const aborted = controller.signal.aborted;
    throw new EdgeFunctionError(
      aborted ? `Edge function "${name}" timed out.` : `Could not reach edge function "${name}".`,
      aborted ? 'timeout' : 'network',
    );
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abortFromCaller);
  }

  const payload = await parseBody(response);
  if (!response.ok) {
    throw new EdgeFunctionError(
      `Edge function "${name}" failed with ${response.status}${messageFrom(payload)}.`,
      'http',
      { status: response.status, body: payload },
    );
  }
  return payload as TResponse;
}

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  const type = response.headers.get('content-type') ?? '';
  if (type.includes('application/json')) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  return text;
}

function messageFrom(payload: unknown): string {
  if (typeof payload === 'string' && payload.trim()) return `: ${payload.trim().slice(0, 200)}`;
  if (typeof payload === 'object' && payload !== null) {
    const p = payload as { error?: unknown; message?: unknown };
    // A function returns both a machine code (`error`) and a sentence (`message`).
    // The sentence is what a person needs — it carries the provider's own reason.
    const msg =
      typeof p.message === 'string' ? p.message : typeof p.error === 'string' ? p.error : '';
    if (msg) return `: ${msg.slice(0, 200)}`;
  }
  return '';
}
