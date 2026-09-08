/**
 * Paystack client for the Edge Functions. The secret lives ONLY in the
 * function environment (`supabase secrets set PAYSTACK_SECRET_KEY=sk_…`);
 * every function checks `paystackConfigured()` first and answers
 * `{ configured: false }` truthfully when it is not set.
 */
import { HttpError } from './http.ts';

const BASE = 'https://api.paystack.co';

export function paystackKey(): string | null {
  const key = Deno.env.get('PAYSTACK_SECRET_KEY')?.trim();
  return key ? key : null;
}

export function paystackConfigured(): boolean {
  return paystackKey() !== null;
}

export interface PaystackResponse<T> {
  status: boolean;
  message: string;
  data: T;
  meta?: Record<string, unknown>;
}

export async function paystack<T = unknown>(
  path: string,
  init: { method?: 'GET' | 'POST'; body?: unknown } = {},
): Promise<{ ok: boolean; status: number; body: PaystackResponse<T> }> {
  const key = paystackKey();
  if (!key) throw new HttpError(503, 'not_configured', 'PAYSTACK_SECRET_KEY is not set for this function.');
  const res = await fetch(`${BASE}${path}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  let body: PaystackResponse<T>;
  try {
    body = (await res.json()) as PaystackResponse<T>;
  } catch {
    body = { status: false, message: `Paystack returned ${res.status} without JSON`, data: null as unknown as T };
  }
  return { ok: res.ok && body.status === true, status: res.status, body };
}

/** Paystack signs webhooks with HMAC-SHA512 of the raw body, hex encoded. */
export async function verifyPaystackSignature(rawBody: string, signature: string | null, secret: string): Promise<boolean> {
  if (!signature) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  const expected = Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, '0')).join('');
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}
