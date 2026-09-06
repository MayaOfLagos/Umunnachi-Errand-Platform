/**
 * Supabase Edge Function invoker — the ONLY place admin-web reads
 * `SUPABASE_SERVICE_ROLE_KEY`. Server only, never logged, never returned.
 *
 *   const result = await invokeEdgeFunction<{ dispatched: boolean }>('dispatch-order', { order_id });
 *
 * When the key is absent the call throws `EdgeFunctionError` with `code: 'not_configured'`
 * so the caller can degrade to a clear "not configured" state instead of faking success.
 * Check `isEdgeConfigured()` first if you want to render that state up front.
 */
import 'server-only';

export type EdgeErrorCode = 'not_configured' | 'invalid_name' | 'http' | 'network' | 'timeout';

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
  /** Abort after this many ms (default 15 000). */
  timeoutMs?: number;
  /** Extra request headers; `Authorization`, `apikey` and `Content-Type` are set for you. */
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

const NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function isEdgeConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export async function invokeEdgeFunction<TResponse = unknown>(
  name: string,
  body: unknown = {},
  options: InvokeEdgeOptions = {},
): Promise<TResponse> {
  if (!NAME_RE.test(name)) {
    throw new EdgeFunctionError(`Invalid edge function name "${name}".`, 'invalid_name');
  }

  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!baseUrl || !serviceKey) {
    throw new EdgeFunctionError(
      'Edge functions are not configured on this server (SUPABASE_SERVICE_ROLE_KEY is missing).',
      'not_configured',
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);
  const abortFromCaller = () => controller.abort();
  options.signal?.addEventListener('abort', abortFromCaller, { once: true });

  let response: Response;
  try {
    response = await fetch(`${baseUrl.replace(/\/+$/, '')}/functions/v1/${name}`, {
      method: 'POST',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body ?? {}),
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
    const msg =
      typeof p.error === 'string' ? p.error : typeof p.message === 'string' ? p.message : '';
    if (msg) return `: ${msg.slice(0, 200)}`;
  }
  return '';
}
