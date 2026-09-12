/**
 * Who is calling an Edge Function.
 *
 * The API gateway verifies that the bearer token is *a* Supabase JWT (unless
 * the function was deployed with --no-verify-jwt) — the anon key passes that
 * check too, so every function must decide for itself:
 *
 *   const caller = await resolveCaller(req);   // null = no usable token
 *   const vendorId = requireVendor(caller);    // owner's vendor (403 otherwise)
 *
 * Service-role calls (server actions holding SUPABASE_SERVICE_ROLE_KEY, cron)
 * come back as { kind: 'service' }. User calls are validated against GoTrue
 * and resolved to the vendor they own (one owner = one vendor for now).
 */
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { HttpError } from './http.ts';

export type Caller =
  | { kind: 'service' }
  | {
      kind: 'user';
      userId: string;
      email: string | null;
      phone: string | null;
      vendorId: string | null;
      runnerId: string | null;
      isAdmin: boolean;
    };

let cachedAdmin: SupabaseClient | null = null;

/** Service-role client (bypasses RLS). Server-side only, obviously. */
export function adminClient(): SupabaseClient {
  if (cachedAdmin) return cachedAdmin;
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new HttpError(500, 'not_configured', 'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are missing.');
  cachedAdmin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cachedAdmin;
}

/**
 * A client that acts AS THE CALLER, not as the service role: the user's own
 * bearer token is forwarded, so `auth.uid()` inside an RPC is them and RLS
 * applies exactly as it would from the browser.
 *
 * `payments-checkout` needs this and `adminClient()` will not do. `place_order`
 * resolves the customer from the JWT and never from an argument (contract §5),
 * so calling it with the service key would place the order as nobody at all.
 * Additive: nothing that existed before this uses it.
 */
export function userClient(req: Request): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  const token = bearerToken(req);
  if (!url || !anon) throw new HttpError(500, 'not_configured', 'SUPABASE_URL / SUPABASE_ANON_KEY are missing.');
  if (!token) throw new HttpError(401, 'unauthenticated', 'Sign in and try again.');
  return createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

export function bearerToken(req: Request): string | null {
  const header = req.headers.get('authorization') ?? req.headers.get('Authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

/** Payload of a JWT, unverified — only meaningful behind the gateway's verify_jwt. */
export function jwtClaims(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(parts[1].length / 4) * 4, '=');
    return JSON.parse(atob(b64)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function resolveCaller(req: Request): Promise<Caller | null> {
  const token = bearerToken(req);
  if (!token) return null;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (serviceKey && token === serviceKey) return { kind: 'service' };
  // The gateway has verified the signature (verify_jwt on), so the role claim
  // can be trusted: service_role → service; anon → nobody; else a user token.
  const claims = jwtClaims(token);
  if (claims?.role === 'service_role') return { kind: 'service' };
  if (claims?.role === 'anon' || (claims && !claims.sub)) return null;

  const admin = adminClient();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return null;
  const user = data.user;

  const [{ data: vendor }, { data: runner }, { data: isAdmin }] = await Promise.all([
    admin.from('vendors').select('id').eq('owner_id', user.id).order('created_at', { ascending: true }).limit(1).maybeSingle(),
    admin.from('runners').select('user_id').eq('user_id', user.id).maybeSingle(),
    admin.rpc('has_role', { _user_id: user.id, _role: 'admin' }),
  ]);

  return {
    kind: 'user',
    userId: user.id,
    email: user.email ?? null,
    phone: user.phone ?? null,
    vendorId: (vendor as { id: string } | null)?.id ?? null,
    runnerId: (runner as { user_id: string } | null)?.user_id ?? null,
    isAdmin: Boolean(isAdmin),
  };
}

/** The caller must be signed in; returns the caller. */
export function requireCaller(caller: Caller | null): Caller {
  if (!caller) throw new HttpError(401, 'unauthenticated', 'Sign in and try again.');
  return caller;
}

/**
 * The vendor this call is about: the owner's own vendor, or — for service-role
 * and admin callers — an explicit `vendor_id` from the request body.
 */
export async function requireVendor(caller: Caller | null, explicitVendorId?: string | null): Promise<string> {
  const c = requireCaller(caller);
  if (c.kind === 'service' || c.isAdmin) {
    if (!explicitVendorId) {
      if (c.kind === 'user' && c.vendorId) return c.vendorId;
      throw new HttpError(400, 'vendor_id_required', 'Pass vendor_id when calling as service role or admin.');
    }
    const { data } = await adminClient().from('vendors').select('id').eq('id', explicitVendorId).maybeSingle();
    if (!data) throw new HttpError(404, 'vendor_not_found');
    return explicitVendorId;
  }
  if (!c.vendorId) throw new HttpError(403, 'no_vendor', 'This account does not own a vendor.');
  if (explicitVendorId && explicitVendorId !== c.vendorId) throw new HttpError(403, 'forbidden');
  return c.vendorId;
}

/**
 * The runner this call is about: the caller themselves, or — for service-role
 * and admin callers — an explicit `runner_id` from the request body.
 */
export async function requireRunner(caller: Caller | null, explicitRunnerId?: string | null): Promise<string> {
  const c = requireCaller(caller);
  if (c.kind === 'service' || c.isAdmin) {
    if (!explicitRunnerId) {
      if (c.kind === 'user' && c.runnerId) return c.runnerId;
      throw new HttpError(400, 'runner_id_required', 'Pass runner_id when calling as service role or admin.');
    }
    const { data } = await adminClient().from('runners').select('user_id').eq('user_id', explicitRunnerId).maybeSingle();
    if (!data) throw new HttpError(404, 'runner_not_found');
    return explicitRunnerId;
  }
  if (!c.runnerId) throw new HttpError(403, 'no_runner', 'This account is not a runner.');
  if (explicitRunnerId && explicitRunnerId !== c.runnerId) throw new HttpError(403, 'forbidden');
  return c.runnerId;
}

/** Vendor audit row written on behalf of a user by a function (service role). */
export async function vendorAudit(
  vendorId: string,
  actorId: string | null,
  action: string,
  entity: { type?: string; id?: string | null } = {},
  meta: Record<string, unknown> = {},
  req?: Request,
): Promise<void> {
  const ip = req?.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req?.headers.get('cf-connecting-ip') || null;
  const userAgent = req?.headers.get('user-agent') ?? null;
  const { error } = await adminClient().from('vendor_audit_log').insert({
    vendor_id: vendorId,
    actor_id: actorId,
    action,
    entity_type: entity.type ?? null,
    entity_id: entity.id ?? null,
    meta,
    ip: ip && /^[0-9a-f.:]+$/i.test(ip) ? ip : null,
    user_agent: userAgent ? userAgent.slice(0, 512) : null,
  });
  if (error) console.error('[edge] vendor_audit_log insert failed:', error.message);
}

/** Runner audit row written on behalf of a user by a function (service role). */
export async function runnerAudit(
  runnerId: string,
  actorId: string | null,
  action: string,
  entity: { type?: string; id?: string | null } = {},
  meta: Record<string, unknown> = {},
  req?: Request,
): Promise<void> {
  const ip = req?.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req?.headers.get('cf-connecting-ip') || null;
  const userAgent = req?.headers.get('user-agent') ?? null;
  const { error } = await adminClient().from('runner_audit_log').insert({
    runner_id: runnerId,
    actor_id: actorId,
    action,
    entity_type: entity.type ?? null,
    entity_id: entity.id ?? null,
    meta,
    ip: ip && /^[0-9a-f.:]+$/i.test(ip) ? ip : null,
    user_agent: userAgent ? userAgent.slice(0, 512) : null,
  });
  if (error) console.error('[edge] runner_audit_log insert failed:', error.message);
}
